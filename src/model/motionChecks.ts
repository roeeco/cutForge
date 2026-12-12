// Checks shared by every mechanism (mech_and_optimise plan, *Clearance* and *Validation*): a pure sweep of a motion
// through its range against the other boards, and the issues a design's motions raise. Three outcomes are kept
// apart: clear within the tested resolution, blocked (with the pair and the first blocked interval), unverified.
import polygonClipping, { type Polygon } from 'polygon-clipping';
import type { Design, Frame, V3 } from './types';
import type { Motion, Slide } from './motionTypes';
import type { Issue } from './validate';
import { frameNormal, matDir, toWorld } from './frame';
import { tOf } from './materials';
import { ownOutline } from './outline';
import { constructionSet } from './place';
import { coaxial, resolveFeature } from './featureRefs';
import { pivotAxis } from './motionPose';
import { measuredLay, movingRefOf } from './mateFrame';
import { boreFits, motionGroup } from './motionOps';
import { boreDiameter, coupledValues, motionsOf, onHost, pivotPointOn, slotOf } from './motion';
import { meshGeometry } from './gears';
import { rackCouplingOf, rackEngaged, rackGeometry } from './rack';
import { hingeLimits } from './existingHinge';
import { crownPairOf, crownState } from './crownDrive';
import { v3cross, v3dot, v3norm, v3sub } from '../geom/v3';

export type Sweep =
  | { status: 'clear'; /** Largest step any point of the moving boards made between tested poses (mm). */ resolution: number }
  | { status: 'blocked'; mover: string; obstacle: string; /** The first blocked interval, degrees from rest (positive turn). */ from: number; to: number }
  | { status: 'unverified'; reason: 'noAxis' | 'budget' };

export type SweepOpts = {
  /** Largest linear step between tested poses, mm (default 0.5). */ step?: number;
  /** Most pose × obstacle tests (default 40000). */ budget?: number;
  /** Swept range, degrees (default a full turn). */ range?: number;
  /** Turn the other way (negative angles; `from` and `to` are then negative too). */ back?: boolean;
  /** Boards not tested as obstacles (a crease's own board: the hinge's limits stand for it). */ ignore?: string[];
};

type Piece = { poly: [number, number][]; box: [number, number, number, number] };
/**
 * A board in the projection: its outline (in the plane of the turn) or the hull of its slab (across it), its depth
 * along the axis, and for a board across the plane `slice`: its parts within a depth band, each a hull of its own, so
 * an opening cut at that depth (a notch a wheel's rim passes through) stays open.
 */
type Body = { id: string; poly: [number, number][]; z0: number; z1: number; box: [number, number, number, number]; slice?: (z0: number, z1: number) => Piece[] };

/** The smallest overlap (mm²) that counts as a collision: touching is not. */
const AREA_EPS = 1e-3;
/** How deep two slabs must interpenetrate along the axis (mm) before they can collide: resting on a face is not. */
const Z_EPS = 1e-6;

/**
 * Turn a pivot through its range and find the first pose where a moving board's material meets another board's.
 * Boards parallel to the turn are tested with their outlines; boards across it by the hull of their slab (a
 * conservative shape: it may block where a cut-out would have let the turn through). Holes are counted as material
 * (conservative). Poses are spaced so no point moves more than `step` mm between two of them.
 */
export function sweepPivot(d: Design, m: Motion, opts: SweepOpts = {}): Sweep {
  const ax = pivotAxis(d, m);
  if (!ax) return { status: 'unverified', reason: 'noAxis' };
  const n = v3norm(ax.n);
  const e1 = v3norm(Math.abs(n[0]) < 0.9 ? v3cross(n, [1, 0, 0]) : v3cross(n, [0, 1, 0]));
  const e2 = v3cross(n, e1);
  const group = motionGroup(d, m);
  const { movers, all } = bodies(d, group, { o: ax.p, e1, e2, n }, opts.ignore);
  if (!movers.length) return { status: 'clear', resolution: 0 };
  const R = Math.max(...movers.flatMap((b) => b.poly.map((q) => Math.hypot(q[0], q[1]))));
  const mz0 = Math.min(...movers.map((b) => b.z0)), mz1 = Math.max(...movers.map((b) => b.z1));
  // the swept disk and the moving boards' thickness: boards outside both cannot be met
  const obstacles = all.filter((b) => Math.min(b.z1, mz1) - Math.max(b.z0, mz0) > Z_EPS && boxDist(b.box) < R + 1e-6);
  const step = opts.step ?? 0.5, range = opts.range ?? 360;
  const dTheta = Math.min(5, ((step / Math.max(R, 1e-6)) * 180) / Math.PI);
  const N = Math.max(1, Math.ceil(range / dTheta));
  if (!obstacles.length) return { status: 'clear', resolution: round((((range / N) * Math.PI) / 180) * R) };
  if ((N + 1) * obstacles.length * movers.length > (opts.budget ?? 40000)) return { status: 'unverified', reason: 'budget' };
  const sign = opts.back ? -1 : 1;
  const hit = firstHit(N, (i) => {
    const deg = (sign * range * i) / N;
    const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    return { at: deg, hit: poseHit(movers, obstacles, ([x, y]) => [c * x - sn * y, sn * x + c * y]) };
  });
  return hit ?? { status: 'clear', resolution: round((((range / N) * Math.PI) / 180) * R) };
}

/**
 * Slide a slide along its travel (one way, `range` mm) and find the first place a moving board's material meets
 * another board's, in the fixed board's plane: boards lying in it by their outlines, boards across it by their slabs.
 */
export function sweepSlide(d: Design, m: Slide, opts: SweepOpts = {}): Sweep {
  const F = d.panels[m.fixed]?.frame;
  if (!F) return { status: 'unverified', reason: 'noAxis' };
  const group = motionGroup(d, m);
  const { movers, all } = bodies(d, group, { o: F.o, e1: F.u, e2: F.v, n: frameNormal(F) }, opts.ignore);
  const range = opts.range ?? 0, step = opts.step ?? 0.5;
  if (!movers.length || range <= 0) return { status: 'clear', resolution: 0 };
  const sign = opts.back ? -1 : 1;
  const dx = sign * m.axis.dir.x, dy = sign * m.axis.dir.y;
  const mz0 = Math.min(...movers.map((b) => b.z0)), mz1 = Math.max(...movers.map((b) => b.z1));
  // the box the moving boards sweep: boards outside it, or off their thickness, cannot be met
  const bx = [Math.min(...movers.map((b) => b.box[0])), Math.min(...movers.map((b) => b.box[1])), Math.max(...movers.map((b) => b.box[2])), Math.max(...movers.map((b) => b.box[3]))];
  const sw = [bx[0] + Math.min(0, dx * range), bx[1] + Math.min(0, dy * range), bx[2] + Math.max(0, dx * range), bx[3] + Math.max(0, dy * range)];
  const obstacles = all.filter((b) => Math.min(b.z1, mz1) - Math.max(b.z0, mz0) > Z_EPS && !(b.box[2] <= sw[0] || sw[2] <= b.box[0] || b.box[3] <= sw[1] || sw[3] <= b.box[1]));
  const N = Math.max(1, Math.ceil(range / step));
  if (!obstacles.length) return { status: 'clear', resolution: round(range / N) };
  if ((N + 1) * obstacles.length * movers.length > (opts.budget ?? 40000)) return { status: 'unverified', reason: 'budget' };
  const hit = firstHit(N, (i) => {
    const t = (range * i) / N;
    return { at: sign * t, hit: poseHit(movers, obstacles, ([x, y]) => [x + dx * t, y + dy * t]) };
  });
  return hit ?? { status: 'clear', resolution: round(range / N) };
}

/** Walk the poses 0…N; the first blocked interval, or null when none is. */
function firstHit(N: number, at: (i: number) => { at: number; hit: { mover: string; obstacle: string } | null }): Sweep | null {
  let first: { mover: string; obstacle: string; from: number } | null = null;
  let last = 0;
  for (let i = 0; i <= N; i++) {
    const p = at(i);
    if (p.hit && !first) first = { ...p.hit, from: p.at };
    if (first) {
      if (!p.hit) break;
      last = p.at;
    }
  }
  return first ? { status: 'blocked', mover: first.mover, obstacle: first.obstacle, from: round(first.from), to: round(last) } : null;
}

/**
 * Every board as a body in a projection (a point, two axes across `n`, and `n`): the moving group's and the rest
 * (guides and `ignore` left out).
 */
function bodies(d: Design, group: Set<string>, P: { o: V3; e1: V3; e2: V3; n: V3 }, ignore?: string[]): { movers: Body[]; all: Body[] } {
  const { e1, e2, n } = P;
  const to2 = (w: V3): [number, number, number] => {
    const q = v3sub(w, P.o);
    return [v3dot(q, e1), v3dot(q, e2), v3dot(q, n)];
  };
  const guides = constructionSet(d);
  const body = (id: string): Body | null => {
    const p = d.panels[id];
    if (!p) return null;
    const t = tOf(d, id), md = matDir(p.frame);
    const rings = ownOutline(p).rings.map((r) => r.map((e) => e.a));
    const parallel = Math.abs(v3dot(frameNormal(p.frame), n)) > 1 - 1e-6;
    const pts: [number, number, number][] = [];
    for (const r of rings) for (const q of r) for (const z of [0, t]) pts.push(to2(toWorld(p.frame, q.x, q.y, 0).map((v, i) => v + md[i] * z) as V3));
    if (!pts.length) return null;
    const zs = pts.map((q) => q[2]);
    // a board in the plane of the turn: its outline; across it: the hull of its slab
    const poly = parallel ? rings[0].map((q) => to2(toWorld(p.frame, q.x, q.y, 0))).map((q) => [q[0], q[1]] as [number, number]) : hull(pts.map((q) => [q[0], q[1]] as [number, number]));
    if (poly.length < 3) return null;
    const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
    const b: Body = { id, poly, z0: Math.min(...zs), z1: Math.max(...zs), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    if (!parallel) b.slice = slicer(p.frame, t, md, rings, to2);
    return b;
  };
  const movers = [...group].map(body).filter((b): b is Body => !!b);
  const all = d.order
    .filter((id) => !group.has(id) && !guides.has(id) && !ignore?.includes(id) && d.panels[id])
    .map(body)
    .filter((b): b is Body => !!b);
  return { movers, all };
}

/** A board across the plane cut to a depth band: its outline clipped to the strip of the band, each part's slab hulled. */
function slicer(f: Frame, t: number, md: V3, rings: { x: number; y: number }[][], to2: (w: V3) => [number, number, number]): (z0: number, z1: number) => Piece[] {
  // depth along the axis is linear on the board: z(q) = c + a x + b y, and its far face adds t k
  const c = to2(toWorld(f, 0, 0, 0))[2], a = to2(toWorld(f, 1, 0, 0))[2] - c, b = to2(toWorld(f, 0, 1, 0))[2] - c;
  const k = to2(toWorld(f, 0, 0, 0).map((v, i) => v + md[i] * t) as V3)[2] - c;
  const g = Math.hypot(a, b);
  const memo = new Map<string, Piece[]>();
  const shape: Polygon = rings.map((r) => [...r.map((q) => [q.x, q.y] as [number, number]), [r[0].x, r[0].y] as [number, number]]);
  const all = rings.flat();
  const reach = Math.max(...all.map((q) => Math.hypot(q.x, q.y))) * 2 + 10;
  return (z0, z1) => {
    const key = `${z0.toFixed(4)}:${z1.toFixed(4)}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let out: Piece[] = [];
    if (g < 1e-9) out = [];
    else {
      // the slab meets the band where c + a x + b y lies in (z0 − max(0, k), z1 − min(0, k))
      const lo = (z0 - Math.max(0, k) - c) / g, hi = (z1 - Math.min(0, k) - c) / g;
      const gx = a / g, gy = b / g, px = -gy, py = gx;
      const strip: Polygon = [[[gx * lo - px * reach, gy * lo - py * reach], [gx * hi - px * reach, gy * hi - py * reach], [gx * hi + px * reach, gy * hi + py * reach], [gx * lo + px * reach, gy * lo + py * reach], [gx * lo - px * reach, gy * lo - py * reach]]];
      let parts: [number, number][][][] = [];
      try {
        parts = polygonClipping.intersection(shape, strip);
      } catch {
        parts = [shape];
      }
      for (const part of parts) {
        const pts: [number, number][] = [];
        for (const [x, y] of part[0]) for (const z of [0, t]) {
          const w = toWorld(f, x, y, 0).map((v, i) => v + md[i] * z) as V3;
          const q = to2(w);
          pts.push([q[0], q[1]]);
        }
        const poly = hull(pts);
        if (poly.length < 3) continue;
        const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
        out.push({ poly, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
      }
    }
    memo.set(key, out);
    return out;
  };
}

/** The first moving board and obstacle that overlap with the moving boards moved by `X` (in the projection), or null. */
function poseHit(movers: Body[], obstacles: Body[], X: (q: [number, number]) => [number, number]): { mover: string; obstacle: string } | null {
  for (const mv of movers) {
    const poly = mv.poly.map(X);
    const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    for (const ob of obstacles) {
      if (Math.min(ob.z1, mv.z1) - Math.max(ob.z0, mv.z0) <= Z_EPS) continue;
      if (box[2] <= ob.box[0] || ob.box[2] <= box[0] || box[3] <= ob.box[1] || ob.box[3] <= box[1]) continue;
      const pieces = ob.slice ? ob.slice(mv.z0 + Z_EPS, mv.z1 - Z_EPS) : [ob];
      for (const pc of pieces) {
        if (box[2] <= pc.box[0] || pc.box[2] <= box[0] || box[3] <= pc.box[1] || pc.box[3] <= box[1]) continue;
        if (overlapArea([close(poly)], [close(pc.poly)]) > AREA_EPS) return { mover: mv.id, obstacle: ob.id };
      }
    }
  }
  return null;
}

function overlapArea(a: Polygon, b: Polygon): number {
  try {
    const r = polygonClipping.intersection(a, b);
    let sum = 0;
    for (const poly of r) poly.forEach((ring, i) => (sum += (i ? -1 : 1) * Math.abs(ringArea(ring))));
    return sum;
  } catch {
    // a degenerate pair the clipper cannot take: counted as meeting (never a false *clear*)
    return Infinity;
  }
}

const close = (r: [number, number][]): [number, number][] => [...r, r[0]];
function ringArea(r: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a / 2;
}
/** Distance from the axis (the origin) to a box. */
const boxDist = (b: [number, number, number, number]) => Math.hypot(Math.max(b[0], 0, -b[2]), Math.max(b[1], 0, -b[3]));

function hull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-12) lo.pop();
    lo.push(q);
  }
  for (const q of [...p].reverse()) {
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 1e-12) up.pop();
    up.push(q);
  }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

const round = (v: number) => Math.round(v * 1000) / 1000;

const sweeps = new WeakMap<Design, Map<string, Sweep>>();
/** A motion's sweep, worked out once per design (designs are not changed in place outside an edit). */
export function sweepOf(d: Design, m: Motion): Sweep {
  let map = sweeps.get(d);
  if (!map) sweeps.set(d, (map = new Map()));
  let s = map.get(m.id);
  if (!s) map.set(m.id, (s = sweepPivot(d, m, { ignore: partners(d, m.id) })));
  return s;
}

/**
 * The boards of the motions coupled to this one (gears in mesh, a rack and its pinion): they move with it, so their
 * meeting is the drive, not a collision. The mesh's own check stands for it (`val.meshOff`).
 */
function partners(d: Design, id: string): string[] {
  return [...coupledValues(d, id, 1).keys()].filter((x) => x !== id && d.motions?.[x]).flatMap((x) => [...motionGroup(d, d.motions![x])]);
}

/**
 * How far a swing opens each way from rest before something blocks it (degrees, up to a full turn), and the pair that
 * first blocks it (null when nothing does).
 */
export type SwingRange = { fwd: number; back: number; hit: { mover: string; obstacle: string } | null; unverified: boolean };
const ranges = new WeakMap<Design, Map<string, SwingRange>>();
export function swingRange(d: Design, m: Motion): SwingRange {
  let map = ranges.get(d);
  if (!map) ranges.set(d, (map = new Map()));
  let r = map.get(m.id);
  if (r) return r;
  // a hinge the design has: only as far as the crease or the lid's stop lets it, the crease's own board left to that
  const L = m.kind === 'hinge' ? hingeLimits(d, m) : { fwd: 360, back: 360 };
  const ignore = m.kind === 'hinge' && m.axis.via === 'crease' ? [m.fixed] : [];
  const sweep = (range: number, back: boolean): Sweep => (range > 0 ? sweepPivot(d, m, { range, back, ignore }) : { status: 'clear', resolution: 0 });
  const a = sweep(L.fwd, false), b = sweep(L.back, true);
  const lim = (s: Sweep, max: number) => (s.status === 'blocked' ? Math.max(0, Math.min(max, Math.abs(s.from) - 1)) : s.status === 'clear' ? max : 0);
  const hit = a.status === 'blocked' ? { mover: a.mover, obstacle: a.obstacle } : b.status === 'blocked' ? { mover: b.mover, obstacle: b.obstacle } : null;
  r = { fwd: lim(a, L.fwd), back: lim(b, L.back), hit, unverified: a.status === 'unverified' || b.status === 'unverified' };
  map.set(m.id, r);
  return r;
}

/** Does a slot (centre, overall length, width, turn) lie on its board, a web clear of the outline and other cuts? */
function slotFits(d: Design, panelId: string, sl: { cx: number; cy: number; w: number; h: number; rot: number }, ignore: string[]): boolean {
  const a = (sl.rot * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), half = (sl.w - sl.h) / 2;
  const n = Math.max(1, Math.ceil((2 * half) / 0.5));
  for (let i = 0; i <= n; i++) {
    const s = -half + (2 * half * i) / n;
    if (boreFits(d, panelId, { x: sl.cx + dx * s, y: sl.cy + dy * s }, sl.h, ignore) !== null) return false;
  }
  return true;
}

/** How far a slide travels each way from rest (mm): its slot's ends, cut short where a board is in the way. */
export type SlideRange = { fwd: number; back: number; hit: { mover: string; obstacle: string } | null; unverified: boolean };
const slideRanges = new WeakMap<Design, Map<string, SlideRange>>();
export function slideRange(d: Design, m: Slide): SlideRange {
  let map = slideRanges.get(d);
  if (!map) slideRanges.set(d, (map = new Map()));
  let r = map.get(m.id);
  if (r) return r;
  // the fixed board is what the board slides on (its slot is the guide): only other boards can be in the way
  const ignore = [m.fixed, ...partners(d, m.id)];
  const a = sweepSlide(d, m, { range: m.axis.fwd, ignore }), b = sweepSlide(d, m, { range: m.axis.back, back: true, ignore });
  const lim = (s: Sweep, max: number) => (s.status === 'blocked' ? Math.max(0, Math.min(max, Math.abs(s.from) - 0.5)) : s.status === 'clear' ? max : 0);
  const hit = a.status === 'blocked' ? { mover: a.mover, obstacle: a.obstacle } : b.status === 'blocked' ? { mover: b.mover, obstacle: b.obstacle } : null;
  r = { fwd: round(lim(a, m.axis.fwd)), back: round(lim(b, m.axis.back)), hit, unverified: a.status === 'unverified' || b.status === 'unverified' };
  // a rack driven by a pinion stops a tooth before it runs off its teeth
  const rk = rackCouplingOf(d, m);
  const eng = rk && rackEngaged(d, rk);
  if (eng) r = { ...r, fwd: round(Math.max(0, Math.min(r.fwd, eng.hi))), back: round(Math.max(0, Math.min(r.back, -eng.lo))) };
  map.set(m.id, r);
  return r;
}

/**
 * The issues a design's motions raise (kept editable and removable; never fixed by turning a moving joint into a
 * fixed one): a board that no longer lies on its pivot, a bore with no room, a turn something blocks.
 */
export function motionIssues(d: Design): Issue[] {
  const out: Issue[] = [];
  const name = (id: string) => d.panels[id]?.name ?? '?';
  // mates (A1): both features found, and lying as the mate says (a cycle or a lost hole leaves the board where it was)
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p?.mate) continue;
    const f = resolveFeature(d, p.mate.fixed), mv = resolveFeature(d, movingRefOf(p.mate));
    const lay = f && mv && measuredLay(f, mv, 0.05);
    const turnOff = lay ? Math.abs(((lay.turnDeg - p.mate.turnDeg + 540) % 360) - 180) : Infinity;
    if (!lay || turnOff > 0.01 || Math.abs(lay.gapMm - p.mate.gapMm) > 0.05 || Math.abs(lay.alongMm - (p.mate.fixed.kind === 'edge' ? (p.mate.alongMm ?? 0) : 0)) > 0.05)
      out.push({ key: 'val.mateBroken', vars: { a: name(id), b: name(p.mate.fixed.panel) }, target: { kind: 'panel', id } });
  }
  // gears in mesh (M4): still the spacing apart and a tooth facing a gap; a rack the same off its pinion (M5)
  for (const c of Object.values(d.couplings ?? {})) {
    if (c.kind === 'rack') {
      const pv = d.motions?.[c.a]?.moving, rk = d.motions?.[c.b]?.moving;
      const g = pv && rk ? rackGeometry(d, pv, rk) : null;
      if (pv && rk && (!g || Math.abs(g.distance - g.spacing) > 0.05 || g.phaseOff > 0.02)) out.push({ key: 'val.rackOff', vars: { a: name(pv), b: name(rk) }, target: { kind: 'panel', id: rk } });
      continue;
    }
    if (c.kind === 'crown') {
      const pr = crownPairOf(d, c), st = crownState(d, c);
      if (!st.ok) out.push({ key: 'val.crownOff', vars: { a: name(pr?.pinion ?? d.motions?.[c.a]?.moving ?? ''), b: name(pr?.wheel ?? d.motions?.[c.b]?.moving ?? '') }, target: { kind: 'panel', id: pr?.pinion ?? d.motions?.[c.a]?.moving ?? '' } });
      continue;
    }
    if (c.kind !== 'mesh') continue;
    const ga = d.motions?.[c.a]?.moving, gb = d.motions?.[c.b]?.moving;
    const g = ga && gb ? meshGeometry(d, ga, gb) : null;
    if (ga && gb && (!g || Math.abs(g.distance - g.spacing) > 0.05 || g.phaseOff > 0.02)) out.push({ key: 'val.meshOff', vars: { a: name(ga), b: name(gb) }, target: { kind: 'panel', id: gb } });
  }
  for (const m of motionsOf(d)) {
    const fx = d.panels[m.fixed], mv = d.panels[m.moving];
    const target = { kind: 'panel' as const, id: m.moving };
    if (!fx || !mv) continue;
    if (m.kind === 'slide') {
      // a slide: still lying flat on its board, its pins on the slot's centre line, room for both, some travel
      const pl = mv.place;
      if (!pl || pl.host !== m.fixed || pl.pose !== 'flat' || pl.roll || pl.tilt) {
        out.push({ key: 'val.motionOff', vars: { a: name(m.moving), b: name(m.fixed) }, target });
        continue;
      }
      const slot = m.bores.find((b) => b.panel === m.fixed);
      const dt = slot && fx.details.find((x) => x.id === slot.detail);
      if (slot?.ownership === 'reused' && !dt) {
        out.push({ key: 'val.motionHoleGone', vars: { panel: name(m.fixed) }, target: { kind: 'panel', id: m.fixed } });
        continue;
      }
      if (dt && slot?.ownership === 'reused') {
        // the student's own slot: the pins must still lie on its centre line, inside it
        const dir = { x: Math.cos(((dt.rot ?? 0) * Math.PI) / 180), y: Math.sin(((dt.rot ?? 0) * Math.PI) / 180) };
        const off = m.axis.pins.map((q) => onHost(d, m.moving, q)!).some((q) => {
          const rx = q.x - dt.cx, ry = q.y - dt.cy;
          return Math.abs(rx * dir.y - ry * dir.x) > 0.05 || Math.abs(rx * dir.x + ry * dir.y) > (dt.w - dt.h) / 2 + 1e-6;
        });
        if (off) {
          out.push({ key: 'val.motionOff', vars: { a: name(m.moving), b: name(m.fixed) }, target });
          continue;
        }
      }
      const pw = boreDiameter(m.pin, false);
      if (m.axis.pins.some((q) => boreFits(d, m.moving, q, pw, m.bores.map((b) => b.detail)) !== null)) out.push({ key: 'val.motionBore', vars: { panel: name(m.moving) }, target: { kind: 'panel', id: m.moving } });
      const sl = slotOf(d, m);
      if (sl && slot?.ownership === 'generated' && !slotFits(d, m.fixed, sl, [slot.detail])) out.push({ key: 'val.motionBore', vars: { panel: name(m.fixed) }, target: { kind: 'panel', id: m.fixed } });
      const r = slideRange(d, m);
      if (r.fwd < 0.5 && r.back < 0.5 && r.hit) out.push({ key: 'val.motionBlocked', vars: { a: name(r.hit.mover), b: name(r.hit.obstacle), deg: 0 }, target, pair: [r.hit.mover, r.hit.obstacle] });
      continue;
    }
    if (m.kind === 'swing' || m.kind === 'hinge') {
      // a hinge: its line found (from the mate, the crease or the lid's pin), and some opening one way or the other
      if (!pivotAxis(d, m)) {
        out.push({ key: 'val.motionOff', vars: { a: name(m.moving), b: name(m.fixed) }, target });
        continue;
      }
      const r = swingRange(d, m);
      if (r.fwd < 1 && r.back < 1 && r.hit) out.push({ key: 'val.motionBlocked', vars: { a: name(r.hit.mover), b: name(r.hit.obstacle), deg: 0 }, target, pair: [r.hit.mover, r.hit.obstacle] });
      continue;
    }
    // the pivot's two points on one line, along both boards' normals
    const a = resolveFeature(d, m.axis.fixedRef), b = resolveFeature(d, m.axis.movingRef);
    if (!a || !b || !coaxial(a, b, 0.05)) {
      out.push({ key: 'val.motionOff', vars: { a: name(m.moving), b: name(m.fixed) }, target });
      continue;
    }
    for (const bore of m.bores) {
      const at = pivotPointOn(m, bore.panel);
      if (!at) continue;
      if (bore.ownership === 'reused' && !d.panels[bore.panel]?.details.some((x) => x.id === bore.detail)) {
        out.push({ key: 'val.motionHoleGone', vars: { panel: name(bore.panel) }, target: { kind: 'panel', id: bore.panel } });
        continue;
      }
      const why = boreFits(d, bore.panel, at, boreDiameter(m.pin, bore.panel === m.moving), [bore.detail]);
      if (why) out.push({ key: 'val.motionBore', vars: { panel: name(bore.panel) }, target: { kind: 'panel', id: bore.panel } });
    }
    const s = sweepOf(d, m);
    if (s.status === 'blocked') out.push({ key: 'val.motionBlocked', vars: { a: name(s.mover), b: name(s.obstacle), deg: Math.round(s.from) }, target, pair: [s.mover, s.obstacle] });
  }
  return out;
}
