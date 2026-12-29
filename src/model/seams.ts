// Seam geometry: how two panels meet in 3D, and what each connection kind
import { bandCrossings, bandOf } from './bands';
import { wingGeom } from './wings';
import { bandEndGeom } from './dividers';
import { dividerRole, endPlan, footFlaps, footRelief, footTabRuns } from './dividerJoints';
import { closureCovers, closureGeom } from './closures';
import { pinHosts } from './pinJoint';
// cuts into them. Everything here is derived from panel frames and sizes, so
// joints follow dimension, thickness, clearance, count, spacing and angle
// changes automatically.
// shapes feed the edge layer: make sure the own-outline hook is installed
import './outline';
import type { ConnGeom, Connection, ConnectionKind, Design, Flap3d, MaterialProfile, Notch, P2, Panel, TabLock, V3 } from './types';
import { edgeInwardLocal, edgeLength, edgeLocal, edgeWorld, frameNormal, matDir, toLocal, toWorld } from './frame';
import { edgeNeighbours, edgePieces, FACE, findEdge, isCurveKey, panelEdges, segDir, segInward, segLength, sketchRing, withEdgeMemo, type EdgeArg, type EdgeSeg } from './edges';
import { gluesByDefault, matOf, minWeb, pairFilter, tOf } from './materials';
import { throughHits, throughRegions } from './through';
import { pointInPolygon } from '../geom/vec';
import { v3add, v3cross, v3dot, v3len, v3mul, v3norm, v3sub } from '../geom/v3';
import { constructionSet, flatOnHost, movingPartOf } from './place';
import { rimGlue, seamFit, seamGlue } from './seamFold';
import { laminateFit, laminateGeom } from './laminate';
import { isStripBand, stripTrimmed } from './stripTrim';
import { linerCover } from './foldover';
import { tearBand } from './cartons';
import { LOCK, lockFlapDepth, lockTongue, perfRuns, tubeJoint } from './cartonRules';

const TOL = 0.02; // mm, for "meets" tests
const PERP = 0.02; // |cos| below this counts as perpendicular

export function inwardWorld(p: Panel, e: EdgeArg): V3 {
  const i = edgeInwardLocal(p, e);
  return v3norm(v3add(v3mul(p.frame.u, i.x), v3mul(p.frame.v, i.y)));
}

/** Local point at parameter s along edge e, `depth` mm inward from it. */
export function edgePoint(p: Pick<Panel, 'w' | 'h' | 'sketch'>, e: EdgeArg, s: number, depth: number): P2 {
  const [a, b] = edgeLocal(p, e);
  const L = edgeLength(p, e);
  const dx = (b.x - a.x) / L, dy = (b.y - a.y) / L;
  const i = edgeInwardLocal(p, e);
  return { x: a.x + dx * s + i.x * depth, y: a.y + dy * s + i.y * depth };
}

export type CornerFit = {
  s0: number;
  s1: number;
  mapB: (s: number) => number;
  /** sin and cos of the corner (dihedral) angle α, measured inside between the two panels. */
  sin: number;
  cos: number;
};

/** Corner angles that joints are laid out for (POLYGONS_AND_CUTS.md §7). */
export const MIN_CORNER = 30, MAX_CORNER = 150;
const SIN_MIN = Math.sin((MIN_CORNER * Math.PI) / 180) - 1e-6;

/** Corner angle α in degrees from a fit. */
export const cornerAngle = (f: { sin: number; cos: number }) => (Math.atan2(f.sin, f.cos) * 180) / Math.PI;

/**
 * Two edges that coincide along a line, each panel's material overlapping the
 * other's slab (an outer corner, outer dimensions), at a corner angle between
 * 30° and 150°. Milestone 180: given the boards' thicknesses (`inner`), two tray
 * walls that both reach on past an inside corner (`Tray.insideCorners`, each with
 * an `ext`) also fit where their inner faces meet: a corner seen from inside.
 */
export function cornerFit(A: Panel, eA: EdgeArg, B: Panel, eB: EdgeArg, minLen = 1, range?: [number, number], inner?: { tA: number; tB: number }): CornerFit | null {
  // a rigid outside corner: each wall's end reaches past it, so the corner is where its end would be without the reach
  const out = faceCornerFit(A, eA, B, eB, minLen, range, 0, 0, reachAt(A, eA) ?? 0, reachAt(B, eB) ?? 0);
  if (out || !inner || !A.ext || !B.ext) return out;
  return faceCornerFit(A, eA, B, eB, minLen, range, inner.tA, inner.tB);
}

/**
 * The corner a grown board makes with its parent (`c.a`, `c.b`): where their outer faces meet, which for one grown
 * down (hinge angles over 180°) is the parent's other face. (Until 25 December 2026 that face was not looked at, so
 * fingers on a plywood board hanging at 270° were always broken.)
 */
export function grownFit(d: Design, c: Connection, minLen = 1, range?: [number, number]): CornerFit | null {
  const P = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!P || !B) return null;
  return c.dir === 'down' ? faceCornerFit(P, c.a.edge, B, c.b.edge, minLen, range, tOf(d, P.id), 0) : cornerFit(P, c.a.edge, B, c.b.edge, minLen, range, { tA: tOf(d, P.id), tB: tOf(d, B.id) });
}

/**
 * How far a wall's end reaches past a rigid outside corner (`Tray.outsideCorners`): its end edges (e3 its start, e1 its
 * end), or undefined where it is not one. 0 at an acute corner (only its end left whole).
 */
export function reachAt(P: Panel, e: EdgeArg): number | undefined {
  if (typeof e !== 'string' || !P.reach) return undefined;
  return e === 'e1' ? P.reach.e : e === 'e3' ? P.reach.s : undefined;
}

/**
 * `cornerFit` on one face of each board: their outer faces (z = 0), or both inner faces (z = t; material the other way);
 * each edge taken `shA` / `shB` back into its board (a rigid corner's reach).
 */
function faceCornerFit(A: Panel, eA: EdgeArg, B: Panel, eB: EdgeArg, minLen: number, range: [number, number] | undefined, zA: number, zB: number, shA = 0, shB = 0): CornerFit | null {
  const perp = Math.abs(v3dot(frameNormal(A.frame), frameNormal(B.frame))) <= PERP;
  const mA = v3mul(matDir(A.frame), zA > 0 ? -1 : 1), mB = v3mul(matDir(B.frame), zB > 0 ? -1 : 1);
  const inA = shA ? v3mul(inwardWorld(A, eA), shA) : null, inB = shB ? v3mul(inwardWorld(B, eB), shB) : null;
  const [a0, a1] = edgeWorld(A, eA).map((p) => v3add(v3add(p, v3mul(matDir(A.frame), zA)), inA ?? [0, 0, 0])), [b0, b1] = edgeWorld(B, eB).map((p) => v3add(v3add(p, v3mul(matDir(B.frame), zB)), inB ?? [0, 0, 0]));
  const La = v3len(v3sub(a1, a0)), dirA = v3norm(v3sub(a1, a0));
  const off = (p: V3) => {
    const r = v3sub(p, a0);
    return v3len(v3sub(r, v3mul(dirA, v3dot(r, dirA))));
  };
  if (off(b0) > TOL || off(b1) > TOL) return null;
  const ka = v3dot(inwardWorld(A, eA), mB), kb = v3dot(inwardWorld(B, eB), mA);
  if (perp ? ka < 0.9 || kb < 0.9 : ka < SIN_MIN || kb < SIN_MIN) return null;
  const sb0 = v3dot(v3sub(b0, a0), dirA), sb1 = v3dot(v3sub(b1, a0), dirA);
  let s0 = Math.max(0, Math.min(sb0, sb1)), s1 = Math.min(La, Math.max(sb0, sb1));
  if (range) {
    s0 = Math.max(s0, range[0]);
    s1 = Math.min(s1, range[1]);
  }
  if (s1 - s0 < minLen) return null;
  const dirB = v3norm(v3sub(b1, b0));
  // cos α = −(material direction A · material direction B)
  const cos = perp ? 0 : -v3dot(mA, mB);
  return { s0, s1, mapB: (s) => v3dot(v3sub(v3add(a0, v3mul(dirA, s)), b0), dirB), sin: perp ? 1 : (ka + kb) / 2, cos };
}

/**
 * Corner of two panels at angle α (outer faces flush, square-cut ends): how
 * far the panel that gives way is cut back so it clears the other's slab
 * (t / sin α, or t·cot(α/2) when acute). At 90° it is t. (The owner's end is no
 * longer trimmed to keep the outer faces flush: `fingerReach`.)
 */
export function cornerDepths(t: number, f: { sin: number; cos: number }, tOwn = t): { depth: number } {
  // t: the other board's thickness (to clear), tOwn: the board's own (its square end)
  if (f.sin === 1 && f.cos === 0) return { depth: t };
  return { depth: (t + Math.max(0, tOwn * f.cos)) / f.sin };
}

/**
 * How far a finger reaches past its board's edge (FINGER_CONTACT_PLAN.md): at a corner wider than 90° the board's
 * square-cut end meets the other's outer face at one corner only; t·|cot α| more fills the joint. 0 at 90° and under,
 * where its end already reaches past the other's outer face.
 */
export function fingerReach(f: { sin: number; cos: number }, tOwn: number): number {
  return f.cos < -1e-9 ? (tOwn * -f.cos) / f.sin : 0;
}

export type FaceFit = {
  s0: number;
  s1: number;
  /** Receiver slab along the owner's inward direction: [d0, d1]. */
  d0: number;
  d1: number;
  /** Owner inward · receiver material direction (±1). */
  k: number;
  /** Receiver depth of the owner edge (0 or t). */
  zE: number;
  /** Owner material direction · receiver material direction (0 when perpendicular). */
  m: number;
  /** Owner trim that keeps its end inside the receiver's outer face (acute corners). */
  trim: number;
  /** Every stretch of the owner edge on the receiver's outline (a notched receiver gives several), [s0, s1] each. */
  runs: [number, number][];
};

/**
 * An edge of panel A lying on a face plane of panel B (A ⟂ B). Covers an
 * edge standing on a face (tabs protrude through B), and an edge that runs
 * into B's slab (A is cut back by B's thickness), at any angle within B.
 */
export function faceFit(A: Panel, eA: EdgeArg, B: Panel, tB: number, angled = false, minLen = 2, range?: [number, number], inside = false, tA = tB, outside = 0): FaceFit | null {
  const perp = Math.abs(v3dot(frameNormal(A.frame), frameNormal(B.frame))) <= PERP;
  if (!perp && !angled) return null;
  const [p0, p1] = edgeWorld(A, eA);
  const mB = matDir(B.frame);
  const z0 = v3dot(v3sub(p0, B.frame.o), mB), z1 = v3dot(v3sub(p1, B.frame.o), mB);
  if (Math.abs(z0 - z1) > TOL) return null;
  let zE: number;
  if (Math.abs(z0) < TOL) zE = 0;
  else if (Math.abs(z0 - tB) < TOL) zE = tB;
  // closing seams: an edge that lies inside the other's slab (an overlap of up to t) is joined at the contact
  else if (inside && z0 > 0 && z0 < tB) zE = (z0 + z1) / 2;
  // an edge up to `outside` beyond one of the other's faces, its board running in through the other's slab
  // (`standIn`): joined there, cut back to that face at the tabs and to the far one between them (d0, d1)
  else if (outside > 0 && (z0 < 0 || z0 > tB) && (z0 < 0 ? -z0 : z0 - tB) <= outside + TOL) zE = (z0 + z1) / 2;
  else return null;
  const k = v3dot(inwardWorld(A, eA), mB);
  if (Math.abs(k) < (perp ? 0.99 : SIN_MIN)) return null;
  // beyond a face, the board must run in towards the slab, not away from it
  if ((zE < 0 && k <= 0) || (zE > tB && k >= 0)) return null;
  let d0: number, d1: number, kk: number, m = 0, trim = 0;
  if (perp) {
    kk = Math.sign(k);
    const da = (0 - zE) / kk, db = (tB - zE) / kk;
    d0 = Math.min(da, db);
    d1 = Math.max(da, db);
  } else {
    // receiver depth of the owner point at inward distance d, owner depth z: zE + d·k + z·m
    kk = k;
    m = v3dot(matDir(A.frame), mB);
    const at = (target: number, z: number) => (target - zE - z * m) / k;
    const ds = [at(0, 0), at(0, tA), at(tB, 0), at(tB, tA)];
    d0 = Math.min(...ds);
    d1 = Math.max(...ds);
    // the owner's square end must not poke out past the face its edge lies on (acute corners)
    trim = Math.max(0, at(zE, 0), at(zE, tA));
  }
  const q0 = toLocal(B.frame, p0), q1 = toLocal(B.frame, p1);
  const spans = clipToOutline(B, q0, q1);
  if (!spans.length) return null;
  const L = edgeLength(A, eA);
  // every run on the receiver's outline (a notch splits it); the longest is the fit, or the one inside `range`
  const runs = spans
    .map(([t0, t1]) => [range ? Math.max(t0 * L, range[0]) : t0 * L, range ? Math.min(t1 * L, range[1]) : t1 * L] as [number, number])
    .filter(([a, b]) => b - a >= minLen);
  if (!runs.length) return null;
  const [s0, s1] = runs.reduce((x, y) => (y[1] - y[0] > x[1] - x[0] ? y : x));
  return { s0, s1, d0, d1, k: kk, zE, m, trim, runs };
}

/**
 * How far a board stood in from the edge it grows from (a wall on tabs and slots, by the web its slots leave): a
 * board made to meet it at that edge (a wall kept leaning at 70° on its base's edge beside walls changed to tabs and
 * slots) runs that far past its face, and is still joined to it there, cut back (`faceFit`'s `outside`). 0 for a
 * board standing at its edge, a divider (standing well in) and any board not grown.
 */
export function standIn(d: Design, id: string): number {
  const c = Object.values(d.connections).find((x) => x.grown && x.b.panelId === id);
  if (!c || !(c.offset > 0)) return 0;
  const m = matOf(d, c.a.panelId);
  return c.offset > 2 * m.thickness + minWeb(m) ? 0 : c.offset;
}

/** `faceFit` for a closing seam (an edge on a face, not grown): as it is, else beyond a receiver that stood in. */
function closingFaceFit(d: Design, A: Panel, eA: EdgeArg, B: Panel, minLen: number, range?: [number, number]): FaceFit | null {
  const tA = tOf(d, A.id), tB = tOf(d, B.id);
  const f = faceFit(A, eA, B, tB, true, minLen, range, true, tA);
  if (f) return f;
  const out = standIn(d, B.id);
  return out > 0 ? faceFit(A, eA, B, tB, true, minLen, range, true, tA, out) : null;
}

/**
 * Parameter ranges [t0, t1] of segment q0 → q1 (B-local) that lie on B's
 * outline polygon, with a small tolerance: one for a convex outline, one per
 * inside run for a non-convex one.
 */
function clipToOutline(B: Panel, q0: P2, q1: P2): [number, number][] {
  const ring = panelEdges(B);
  const dx = q1.x - q0.x, dy = q1.y - q0.y;
  const rect =
    ring.length === 4 &&
    ring.every((e, i) => e.key === `e${i}`) &&
    ring[0].a.x === 0 && ring[0].a.y === 0 && ring[1].a.x === B.w && ring[1].a.y === 0 && ring[2].a.x === B.w && ring[2].a.y === B.h && ring[3].a.x === 0 && ring[3].a.y === B.h;
  if (rect) {
    // Liang–Barsky against the rectangle
    let t0 = 0, t1 = 1;
    const clip = (pp: number, qq: number) => {
      if (Math.abs(pp) < 1e-12) return qq >= -TOL;
      const r = qq / pp;
      if (pp < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      return true;
    };
    if (!clip(-dx, q0.x + TOL) || !clip(dx, B.w + TOL - q0.x) || !clip(-dy, q0.y + TOL) || !clip(dy, B.h + TOL - q0.y)) return [];
    return t1 > t0 ? [[t0, t1]] : [];
  }
  // general polygon: split at every crossing with an edge, keep runs whose midpoints are inside (or on) the outline
  const poly = ring.map((e) => e.a);
  const ts = [0, 1];
  for (const e of ring) {
    const ex = e.b.x - e.a.x, ey = e.b.y - e.a.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((e.a.x - q0.x) * ey - (e.a.y - q0.y) * ex) / den;
    const u = ((e.a.x - q0.x) * dy - (e.a.y - q0.y) * dx) / den;
    if (t > 0 && t < 1 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
  }
  ts.sort((a, b) => a - b);
  const inside = (t: number) => {
    const q = { x: q0.x + dx * t, y: q0.y + dy * t };
    if (pointInPolygon(q, poly)) return true;
    return ring.some((e) => distToSeg(q, e.a, e.b) <= TOL);
  };
  const out: [number, number][] = [];
  let cur: [number, number] | null = null;
  for (let i = 0; i + 1 < ts.length; i++) {
    const a = ts[i], b = ts[i + 1];
    if (b - a < 1e-12) continue;
    if (inside((a + b) / 2)) {
      if (cur && Math.abs(cur[1] - a) < 1e-12) cur[1] = b;
      else out.push((cur = [a, b]));
    } else cur = null;
  }
  return out;
}

function distToSeg(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 < 1e-18 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/**
 * How near parallel two boards' v axes are for straight slots (their cosine, about a quarter of a degree): past it the
 * boards would run into each other over a slot's length (2° is 0.6 mm over half of a 35 mm divider), so the slots
 * follow the lean (`crossAny`).
 */
const UPRIGHT = 0.99999;

export type CrossFit = { xA: number; xB: number; widthA: number; widthB: number; depthA: number; depthB: number };

/**
 * Two upright panels crossing each other in their interiors (dividers), square
 * or at an angle α down to MIN_CORNER (milestone 44). Each slot clears the
 * other board's slab where it passes obliquely through this one:
 * t_other / sin α + t_own · |cot α| wide (at 90°: t_other, as before).
 */
export function crossFit(A: Panel, B: Panel, t: number, tB = t): CrossFit | null {
  const tA = t;
  if (v3dot(A.frame.v, B.frame.v) < UPRIGHT) return null;
  const mA = matDir(A.frame), mB = matDir(B.frame);
  const ka = v3dot(A.frame.u, mB), kb = v3dot(B.frame.u, mA);
  if (Math.abs(ka) < SIN_MIN || Math.abs(kb) < SIN_MIN) return null;
  const cot = (k: number) => Math.sqrt(Math.max(0, 1 - k * k)) / Math.abs(k);
  const widthA = tB / Math.abs(ka) + tA * cot(ka), widthB = tA / Math.abs(kb) + tB * cot(kb);
  const midA = v3add(A.frame.o, v3mul(mA, tA / 2)), midB = v3add(B.frame.o, v3mul(mB, tB / 2));
  const xA = v3dot(v3sub(midB, midA), mB) / ka; // where B's mid-plane crosses A
  const xB = v3dot(v3sub(midA, midB), mA) / kb;
  const hA = widthA / 2 + 0.5, hB = widthB / 2 + 0.5;
  // G2: walls running past a slotted corner cross in what they reach past it (`Tray.slotCorners`)
  const sl = A.ext?.slot && B.ext?.slot;
  const [a0, a1] = sl ? [-A.ext!.s, A.w + A.ext!.e] : [0, A.w], [b0, b1] = sl ? [-B.ext!.s, B.w + B.ext!.e] : [0, B.w];
  if (xA < a0 + hA || xA > a1 - hA || xB < b0 + hB || xB > b1 - hB) return null;
  // vertical overlap along the shared v axis
  const yA0 = v3dot(A.frame.o, A.frame.v), yB0 = v3dot(B.frame.o, A.frame.v);
  const lo = Math.max(yA0, yB0), hi = Math.min(yA0 + A.h, yB0 + B.h);
  if (hi - lo < 2) return null;
  const mid = (lo + hi) / 2;
  return { xA, xB, widthA, widthB, depthA: yA0 + A.h - mid, depthB: mid - yB0 };
}

/**
 * PLYWOOD_ENGINE_PLAN.md 7a: two boards whose slots would not run the same way (an upright fin through a level ring),
 * crossing in half-slots along the line where their mid-planes cross. The second branch beside `crossFit`: taken only
 * where that one is not (the boards' v axes not parallel), so every crossing made before is made as before.
 *
 * Along the line, each board spans runs inside its outline and outside its round holes; the two must overlap in one
 * run, which reaches one board's edge at one end and the other's at the other end: each is slotted from that edge to
 * the overlap's middle, so they slide together along the line. Each slot is the other board's thickness over the
 * sine of the angle between them, and its own times the cotangent, wide (as `crossFit`'s). Null where they do not
 * cross so (see `crossWhy` for why).
 */
/** `dir`: the way B slides off A (world). */
export type CrossAny = { slotA: P2[]; slotB: P2[]; sin: number; dir: V3 };

/** How a pair of boards crossing at an angle cannot be half-slotted (7b), or null where `crossAny` makes them. */
export type CrossWhy = 'parallel' | 'apart' | 'twice' | 'locked';

/** Boards stiff enough to cross in half-slots at an angle: plywood, and corrugated of 3 mm or more (the owner, 12 December 2026). */
export const rigidStock = (m: { kind: string; thickness: number }) => m.kind === 'plywood' || (m.kind === 'corrugated' && m.thickness >= 3 - 1e-9);

export function crossAny(A: Panel, B: Panel, tA: number, tB: number, cl = 0): CrossAny | null {
  const r = crossPlan(A, B, tA, tB, cl);
  return 'why' in r ? null : r;
}

export function crossWhy(A: Panel, B: Panel, tA: number, tB: number): CrossWhy | null {
  const r = crossPlan(A, B, tA, tB, 0);
  return 'why' in r ? r.why : null;
}

/** A board's runs along a line in its own plane (point p, unit direction q): inside its outline, outside its round holes. */
function runsAlong(X: Panel, p: P2, q: P2): [number, number][] {
  const BIG = 4 * (X.w + X.h) + 1000;
  const q0 = { x: p.x - q.x * BIG, y: p.y - q.y * BIG }, q1 = { x: p.x + q.x * BIG, y: p.y + q.y * BIG };
  let runs = clipToOutline(X, q0, q1).map(([a, b]): [number, number] => [-BIG + 2 * BIG * a, -BIG + 2 * BIG * b]);
  const minus = (h0: number, h1: number) =>
    (runs = runs.flatMap(([a, b]): [number, number][] => (h1 <= a || h0 >= b ? [[a, b]] : [...(h0 > a ? [[a, h0] as [number, number]] : []), ...(h1 < b ? [[h1, b] as [number, number]] : [])])));
  for (const h of X.details) {
    if (h.op !== 'cut' || h.through || (h.rot ?? 0) !== 0 || h.array) continue;
    // the line's run through each hole, taken out of every run: a circle exactly, a polygon or a rectangle by its outline
    if (h.shape === 'circle') {
      const cx = h.cx - p.x, cy = h.cy - p.y, R = h.w / 2;
      const along = cx * q.x + cy * q.y, off = Math.abs(cx * q.y - cy * q.x);
      if (off < R) minus(along - Math.sqrt(R * R - off * off), along + Math.sqrt(R * R - off * off));
      continue;
    }
    const polys = h.path?.polys.length
      ? h.path.polys.map((poly) => poly.map((r) => ({ x: h.cx + r.x * h.w, y: h.cy + r.y * h.h })))
      : h.shape === 'rect' || h.shape === 'roundrect'
        ? [[{ x: h.cx - h.w / 2, y: h.cy - h.h / 2 }, { x: h.cx + h.w / 2, y: h.cy - h.h / 2 }, { x: h.cx + h.w / 2, y: h.cy + h.h / 2 }, { x: h.cx - h.w / 2, y: h.cy + h.h / 2 }]]
        : [];
    for (const poly of polys) for (const [a, b] of lineInPolygon(poly, p, q)) minus(a, b);
  }
  return runs.filter(([a, b]) => b - a > 1e-6);
}

/** The runs (along the line p + s·q) inside a closed polygon: split at its edges, kept where the midpoint is inside. */
function lineInPolygon(poly: P2[], p: P2, q: P2): [number, number][] {
  const ss: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b.x - a.x, ey = b.y - a.y, den = q.x * ey - q.y * ex;
    if (Math.abs(den) < 1e-12) continue;
    const s = ((a.x - p.x) * ey - (a.y - p.y) * ex) / den, u = ((a.x - p.x) * q.y - (a.y - p.y) * q.x) / den;
    if (u >= -1e-9 && u <= 1 + 1e-9) ss.push(s);
  }
  ss.sort((x, y) => x - y);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < ss.length; i++) {
    const m = (ss[i] + ss[i + 1]) / 2;
    if (ss[i + 1] - ss[i] > 1e-9 && pointInPolygon({ x: p.x + q.x * m, y: p.y + q.y * m }, poly)) out.push([ss[i], ss[i + 1]]);
  }
  return out;
}

function crossPlan(A: Panel, B: Panel, tA: number, tB: number, cl: number): CrossAny | { why: CrossWhy } {
  if (v3dot(A.frame.v, B.frame.v) >= UPRIGHT) return { why: 'parallel' };
  const nA = matDir(A.frame), nB = matDir(B.frame);
  const u = v3cross(nA, nB), sin = v3len(u);
  if (sin < SIN_MIN) return { why: 'parallel' };
  const dir = v3mul(u, 1 / sin);
  // a point on both mid-planes
  const pA = v3add(A.frame.o, v3mul(nA, tA / 2)), pB = v3add(B.frame.o, v3mul(nB, tB / 2));
  const dA = v3dot(nA, pA), dB = v3dot(nB, pB);
  const P = v3mul(v3add(v3mul(v3cross(nB, u), dA), v3mul(v3cross(u, nA), dB)), 1 / (sin * sin));
  const local = (X: Panel) => {
    const r = v3sub(P, X.frame.o);
    return { p: { x: v3dot(r, X.frame.u), y: v3dot(r, X.frame.v) }, q: { x: v3dot(dir, X.frame.u), y: v3dot(dir, X.frame.v) } };
  };
  const la = local(A), lb = local(B);
  const ra = runsAlong(A, la.p, la.q), rb = runsAlong(B, lb.p, lb.q);
  const both: { a: [number, number]; b: [number, number]; lo: number; hi: number }[] = [];
  for (const a of ra) for (const b of rb) {
    const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
    if (hi - lo >= 2) both.push({ a, b, lo, hi });
  }
  if (!both.length) return { why: 'apart' };
  if (both.length > 1) return { why: 'twice' };
  const { a, b, lo, hi } = both[0];
  // (a leaning board's mid-plane ends half a thickness's rise short of the edge it stands on)
  const TOLE = 0.5 + (tA / 2) * Math.abs(lb.q.x) + (tB / 2) * Math.abs(la.q.x);
  // A slotted from the end where it stops, B from the other: they slide together along the line
  const aHi = Math.abs(a[1] - hi) < TOLE && Math.abs(b[0] - lo) < TOLE;
  const aLo = Math.abs(a[0] - lo) < TOLE && Math.abs(b[1] - hi) < TOLE;
  if (!aHi && !aLo) return { why: 'locked' };
  // either way would do: A slotted from its top, as in straight slots
  const top = aHi && aLo ? v3dot(dir, A.frame.v) >= 0 : aHi;
  const mid = (lo + hi) / 2;
  const cot = Math.sqrt(Math.max(0, 1 - sin * sin)) / sin;
  const wA = tB / sin + tA * cot + cl, wB = tA / sin + tB * cot + cl;
  // open at its mouth: a slot meeting the board's edge obliquely runs on until both its sides have left the board (a
  // wedge left on one side would stand in the other board's way: the easel stand's legs, whose backs slope)
  const mouth = (X: Panel, l: { p: P2; q: P2 }, w: number, end: number): number => {
    const up = end > mid;
    let far = end;
    for (const k of [-0.5, 0.5]) {
      const run = runsAlong(X, { x: l.p.x - l.q.y * w * k, y: l.p.y + l.q.x * w * k }, l.q).find(([r0, r1]) => r0 < mid && r1 > mid);
      if (run) far = up ? Math.max(far, run[1]) : Math.min(far, run[0]);
    }
    // (1 mm past the middle is enough for most; a sliver under 0.2 mm is let be, so a ring's fins keep their slots)
    const more = Math.abs(far - end) > (A.divider && B.divider ? 0 : 1.2) ? far : end;
    return more + (up ? 1 : -1);
  };
  const slot = (l: { p: P2; q: P2 }, s0: number, s1: number, w: number): P2[] => {
    const n = { x: -l.q.y, y: l.q.x };
    const at = (s: number, k: number) => ({ x: l.p.x + l.q.x * s + (n.x * w * k) / 2, y: l.p.y + l.q.y * s + (n.y * w * k) / 2 });
    const poly = [at(s0, -1), at(s1, -1), at(s1, 1), at(s0, 1)];
    // counter-clockwise
    const area = poly.reduce((acc, p0, i) => { const p1 = poly[(i + 1) % 4]; return acc + p0.x * p1.y - p1.x * p0.y; }, 0);
    return area < 0 ? poly.reverse() : poly;
  };
  return top
    ? { slotA: slot(la, mid, mouth(A, la, wA, a[1]), wA), slotB: slot(lb, mouth(B, lb, wB, b[0]), mid, wB), sin, dir }
    : { slotA: slot(la, mouth(A, la, wA, a[0]), mid, wA), slotB: slot(lb, mid, mouth(B, lb, wB, b[1]), wB), sin, dir: v3mul(dir, -1) };
}

/** Normalise notches on one edge: cuts win over protrusions where they overlap. */
export function normalizeNotches(list: Notch[], L: number): Notch[] {
  if (!list.length) return [];
  const xs = new Set<number>([0, L]);
  for (const n of list) {
    xs.add(Math.max(0, Math.min(L, n.s0)));
    xs.add(Math.max(0, Math.min(L, n.s1)));
  }
  const pts = [...xs].sort((a, b) => a - b);
  const out: Notch[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (b - a < 1e-9) continue;
    const m = (a + b) / 2;
    const cov = list.filter((n) => n.s0 <= m && n.s1 >= m).map((n) => n.depth);
    if (!cov.length) continue;
    const pos = cov.filter((x) => x >= 0);
    const depth = pos.length ? Math.max(...pos) : Math.min(...cov);
    if (Math.abs(depth) < 1e-9) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last.s1 - a) < 1e-9 && Math.abs(last.depth - depth) < 1e-9) last.s1 = b;
    else out.push({ s0: a, s1: b, depth });
  }
  return out;
}

export function hull(pts: P2[]): P2[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cr = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: P2[] = [], up: P2[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-12) lo.pop();
    lo.push(q);
  }
  for (const q of [...p].reverse()) {
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 1e-12) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Offset a convex CCW polygon outward by r. */
export function offsetConvex(poly: P2[], r: number): P2[] {
  if (r === 0) return poly;
  const n = poly.length;
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = (b.y - a.y) / l, ny = -(b.x - a.x) / l; // outward for CCW
    return { a: { x: a.x + nx * r, y: a.y + ny * r }, d: { x: (b.x - a.x) / l, y: (b.y - a.y) / l } };
  });
  return lines.map((L1, i) => {
    const L0 = lines[(i + n - 1) % n];
    const den = L0.d.x * L1.d.y - L0.d.y * L1.d.x;
    if (Math.abs(den) < 1e-12) return L1.a;
    const t = ((L1.a.x - L0.a.x) * L1.d.y - (L1.a.y - L0.a.y) * L1.d.x) / den;
    return { x: L0.a.x + L0.d.x * t, y: L0.a.y + L0.d.y * t };
  });
}

export function autoTabs(len: number): number {
  return Math.max(1, Math.round(len / 40));
}
/** A square flap's ends (`Connection.flapSquare`): set in clear of what lies `clear` thick across them, then 5° off square so it slides in. */
const squareEnds = (clear: number) => ({ inset: clear + 0.5, taper: (depth: number) => depth * Math.tan((5 * Math.PI) / 180) });
/** Where along an edge the line `depth` in from it starts and ends inside the board: short of the edge's ends at corners under 90°. */
function sharpEnds(p: Panel, edge: string, depth: number): [number, number] {
  const e = findEdge(p, edge), nb = edgeNeighbours(p, edge);
  if (!e || !nb) return [0, Infinity];
  const back = (n: EdgeSeg) => {
    const u = segDir(e), v = segDir(n), cos = u.x * v.x + u.y * v.y, sin = Math.abs(u.x * v.y - u.y * v.x);
    // (the board's angle there: 90° where the two run square)
    return cos < -1e-9 && sin > 1e-3 ? (depth * -cos) / sin : 0;
  };
  return [back(nb[0]), segLength(e) - back(nb[1])];
}
type FlapEnds = { inset: number; taper: (depth: number) => number };
/** How far one end of a glue flap is set in, and cut back over its depth `fh`: `k` 0 its start, 1 its end, 2 the next flap's start …; `len` its crease's. */
const endAt = (c: Connection, ends: FlapEnds | null, k: number, fh: number, len: number) => {
  const e = ends && (c.flapEnds?.[k] ?? true) ? ends : null;
  return { inset: e ? Math.min(e.inset, len / 6) : 0, taper: Math.min(e ? e.taper(fh) : fh, len / 3) };
};
export function autoFlap(m: MaterialProfile): number {
  return m.kind === 'card' ? 10 : m.kind === 'corrugated' ? Math.max(15, 4 * m.thickness) : 12;
}

/**
 * A tube's glued side seam (an open-based tray's glued corner: a carton's or a sleeve's manufacturer's joint), after
 * pacxio (`tubeJoint`): its flap's depth unless given, its ends' inset and taper, and the rule's reason for the joint
 * card; null for any other seam.
 */
export function tubeSeam(d: Design, c: Connection): { depth: number; inset: number; taper: (depth: number) => number; why: string } | null {
  if (c.kind !== 'glue' || c.grown || !c.trayId) return null;
  const t = d.trays?.[c.trayId];
  if (t?.base !== 'open') return null;
  const { owner, receiver } = ownerOf(c);
  const m = matOf(d, owner), R = d.panels[receiver];
  if (!R || !d.panels[owner] || (m.kind !== 'card' && m.kind !== 'corrugated')) return null;
  const ends = !!(t.top || t.bottom || t.ends?.top || t.ends?.bottom);
  const r = tubeJoint(m.kind, m.thickness, acrossEdge(R, c.b.edge), ends);
  return { ...r, why: m.kind === 'corrugated' ? 'conn.flapWhy.corr' : ends ? 'conn.flapWhy.carton' : 'conn.flapWhy.sleeve' };
}

/**
 * The most fingers a seam of this length takes: the largest odd n whose
 * fingers are at least as wide as the boards are thick (narrower fingers make
 * the boards overlap at the corner, BUGFIX_PLAN B6). At least 3.
 */
export function maxFingers(length: number, t: number): number {
  let n = Math.floor(length / Math.max(t, 1e-6) + 1e-9);
  if (n % 2 === 0) n -= 1;
  return Math.max(3, n);
}

/**
 * Odd finger count for a seam: explicit (up to `maxFingers`), the count whose fingers are nearest the width the box asks
 * for (`want`, `Tray.tabWidth`), or automatic (target ≈ max(3t, 10 mm)).
 */
export function fingerCountFor(c: Pick<Connection, 'fingers'>, length: number, t: number, want?: number): number {
  if (c.fingers && c.fingers >= 3) return Math.min(c.fingers % 2 ? c.fingers : c.fingers + 1, maxFingers(length, t));
  if (want) return Math.min(maxFingers(length, t), Math.max(3, 2 * Math.round((length / want - 1) / 2) + 1));
  const target = Math.max(3 * t, 10);
  let n = Math.max(3, Math.round(length / target));
  if (n % 2 === 0) n += n * target < length ? 1 : -1;
  return Math.max(3, n);
}

/** Shortest contact a joint can be laid out on: three fingers or tab segments. */
export function minContact(d: Design, c: Pick<Connection, 'kind'> & Partial<Pick<Connection, 'a' | 'b' | 'grown'>>): number {
  const ids = c.a && c.b ? [c.a.panelId, c.b.panelId] : null;
  const t = ids ? Math.max(tOf(d, ids[0]), tOf(d, ids[1])) : d.material.thickness;
  if (c.kind === 'finger') return 3 * Math.max(t, 3);
  const m = c.a && c.b ? matOf(d, ownerOf(c as Connection).owner) : d.material;
  if (c.kind === 'tabslot') return 3 * (m.kind === 'corrugated' ? minTabWidth(m) : 2);
  return 0;
}

/** Raw length two panels of a seam share (ignoring the minimum a joint needs), or 0. */
export function seamContact(d: Design, c: Connection): number {
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!A || !B) return 0;
  if ((c.a.edge !== FACE && !findEdge(A, c.a.edge)) || (c.b.edge !== FACE && !findEdge(B, c.b.edge))) return 0;
  if (c.kind === 'halflap' || c.kind === 'laminate') return 0;
  if (c.b.edge !== FACE && !c.grown) {
    const f = c.grown ? grownFit(d, c, 1e-6) : cornerFit(A, c.a.edge, B, c.b.edge, 1e-6, undefined, { tA: tOf(d, A.id), tB: tOf(d, B.id) });
    if (f) return f.s1 - f.s0;
  }
  const o = ownerOf(c);
  const f = c.grown ? faceFit(d.panels[o.owner], o.edge, d.panels[o.receiver], tOf(d, o.receiver), slantTabs(c), 1e-6, undefined, false, tOf(d, o.owner)) : closingFaceFit(d, d.panels[o.owner], o.edge, d.panels[o.receiver], 1e-6);
  return f ? f.s1 - f.s0 : 0;
}

export const slantTabs = (c: Connection) => !!c.grown && c.kind === 'tabslot' && Math.abs(c.angle - 90) > 1e-6;

/** Owner (feature-carrying edge) and receiver of an edge-on-face connection. */
export function ownerOf(c: Connection): { owner: string; edge: string; receiver: string } {
  return c.grown ? { owner: c.b.panelId, edge: c.b.edge, receiver: c.a.panelId } : { owner: c.a.panelId, edge: c.a.edge, receiver: c.b.panelId };
}

const empty = (): ConnGeom => ({ edges: [], holes: [], adds: [], scores: [], flaps3d: [] });

/**
 * Past the ends of a corner's shared edge, a panel whose outline turns back
 * into the other's slab (a wall lowered at the corner) would overlap it: that
 * sliver is cut away (a strip `depth` deep along the edge line, beyond the edge). Given the other board (`R`), only as
 * far as it goes: past its end there is nothing to clear (a wall beside a lower leaning one had a notch in its top corner).
 */
function cornerSlivers(P: Panel, key: string, depth: number, R: Panel | null): { panelId: string; poly: P2[] }[] {
  const e = findEdge(P, key);
  const nb = edgeNeighbours(P, key);
  if (!e || !nb || depth <= 0) return [];
  const out: { panelId: string; poly: P2[] }[] = [];
  const dir = segDir(e), inw = segInward(e), L = segLength(e);
  // how far R reaches along this edge's line
  const line = [e.a, e.b].map((q) => toWorld(P.frame, q.x, q.y)), along = v3norm(v3sub(line[1], line[0]));
  const reach = R && panelEdges(R).map((x) => v3dot(v3sub(toWorld(R.frame, x.a.x, x.a.y), line[0]), along));
  const past = reach ? Math.max(...reach) - L : 10000, before = reach ? -Math.min(...reach) : 10000;
  const strip = (s0: number, s1: number) => [0, 1, 2, 3].map((i) => {
    const s = i === 0 || i === 3 ? s0 : s1, dd = i < 2 ? -0.001 : depth;
    return { x: e.a.x + dir.x * s + inw.x * dd, y: e.a.y + dir.y * s + inw.y * dd };
  });
  // material runs on past the edge's end (the next edge carries on forward and inward: a corner over 90°), or before its start
  const nd = segDir(nb[1]), pd = segDir(nb[0]);
  if (past > TOL && nd.x * dir.x + nd.y * dir.y > 1e-6 && nd.x * inw.x + nd.y * inw.y > 1e-6) out.push({ panelId: P.id, poly: strip(L, L + past) });
  if (before > TOL && pd.x * dir.x + pd.y * dir.y > 1e-6 && pd.x * inw.x + pd.y * inw.y < -1e-6) out.push({ panelId: P.id, poly: strip(-before, 0) });
  return out;
}

/**
 * How much of a corner's edge has no board behind it at each of its ends, `depth` in from the edge (where a finger there
 * is rooted): what the joint on the next edge takes away (a wall's foot, over the base), and the edge's own slope.
 */
function rootless(d: Design, c: Connection, P: Panel, key: string, depth: number): [number, number] {
  const e = findEdge(P, key), nb = edgeNeighbours(P, key);
  if (!e || !nb) return [0, 0];
  const dir = segDir(e), inw = segInward(e);
  const at = (other: EdgeSeg, start: boolean) => {
    const o = segDir(other), k = start ? -1 : 1;
    const sin = k * (o.x * inw.x + o.y * inw.y), cos = -(o.x * dir.x + o.y * dir.y);
    if (sin < 0.1) return 0;
    let cut = 0;
    for (const x of Object.values(d.connections)) {
      if (x === c || x.id === c.id || (x.kind !== 'finger' && x.kind !== 'tabslot')) continue;
      const own = x.a.panelId === P.id && x.a.edge === other.key ? x.b.panelId : x.b.panelId === P.id && x.b.edge === other.key ? x.a.panelId : null;
      if (!own || !d.panels[own] || x.b.edge === FACE) continue;
      const f = x.grown ? grownFit(d, x) : cornerFit(d.panels[x.a.panelId], x.a.edge, d.panels[x.b.panelId], x.b.edge);
      if (f) cut = Math.max(cut, cornerDepths(tOf(d, own), f, tOf(d, P.id)).depth);
    }
    return (cut + depth * Math.max(0, cos)) / sin;
  };
  return [at(nb[0], true), at(nb[1], false)];
}

/**
 * Geometry for one connection, or null when its panels no longer meet. A
 * joint between boards one of which a fold's band cuts back (milestone 63:
 * a radiused lid's hinge wall) keeps only what lies on the board that is left
 * (milestone 71): its flaps, slots and scores past the cut go.
 */
export function connectionGeom(d: Design, c: Connection): ConnGeom | null {
  const g = connectionGeomRaw(d, c);
  if (!g || c.grown || c.wing || c.bandEnd || c.kind === 'closure' || c.kind === 'laminate') return g;
  let out = g;
  for (const x of Object.values(d.connections)) {
    if (!x.grown || x.kind !== 'fold' || !((x.radius ?? 0) > 0) || (x.a.panelId !== c.a.panelId && x.a.panelId !== c.b.panelId)) continue;
    const b = bandOf(d, x);
    if (b) out = clipToBand(d, out, b.parent, b.edge, b.trimP, b.span);
  }
  // milestone 174: a strip's band cuts its child back too (stripTrim.ts): what lies on the cut part goes
  for (const x of Object.values(d.connections)) {
    if (!x.grown || x.kind !== 'fold' || (x.b.panelId !== c.a.panelId && x.b.panelId !== c.b.panelId) || !isStripBand(d, x)) continue;
    const b = bandOf(d, x);
    const e0 = b && findEdge(d.panels[b.child], 'e0');
    if (b && e0) out = clipToBand(d, out, b.child, 'e0', b.trimC, [0, segLength(e0)]);
  }
  return out;
}

/** Where a horizontal line at `y` crosses a convex polygon: its one run across it (empty when it misses). */
function polyAcross(poly: P2[], y: number): [number, number][] {
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((a.y - y) * (b.y - y) > 0 || Math.abs(b.y - a.y) < 1e-12) continue;
    xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
  }
  if (xs.length < 2) return [];
  const lo = Math.min(...xs), hi = Math.max(...xs);
  return hi - lo > 1e-6 ? [[lo, hi]] : [];
}

/** Keep a joint's geometry on panel `pid` to the part a band leaves: at least `trim` in from `edge` (only for a band along the whole edge). */
function clipToBand(d: Design, g: ConnGeom, pid: string, edge: string, trim: number, span: [number, number]): ConnGeom {
  const P = d.panels[pid];
  if (!P || !findEdge(P, edge) || trim <= 1e-6) return g;
  const [a, bb] = edgeLocal(P, edge);
  const L = Math.hypot(bb.x - a.x, bb.y - a.y);
  if (span[0] > 1e-3 || span[1] < L - 1e-3) return g;
  const inw = edgeInwardLocal(P, edge);
  const f = (q: P2) => (q.x - a.x) * inw.x + (q.y - a.y) * inw.y - trim;
  const touches = (pts: P2[]) => pts.some((q) => f(q) < -1e-6);
  // the same rule in another panel's coordinates, through 3D
  const Aw = toWorld(P.frame, a.x, a.y, 0);
  const iw: V3 = v3add(v3mul(P.frame.u, inw.x), v3mul(P.frame.v, inw.y));
  const fOn = (Q: Panel) => (q: P2) => v3dot(v3sub(toWorld(Q.frame, q.x, q.y, 0), Aw), iw) - trim;
  const clipPoly = (pts: P2[], h: (q: P2) => number): P2[] => {
    const o: P2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const fp = h(p), fq = h(q);
      if (fp >= 0) o.push(p);
      if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
        const k = fp / (fp - fq);
        o.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
      }
    }
    return o;
  };
  const clipSeg = (s: { a: P2; b: P2 }, h: (q: P2) => number) => {
    const fa = h(s.a), fb = h(s.b);
    if (fa >= 0 && fb >= 0) return s;
    if (fa < 0 && fb < 0) return null;
    const k = fa / (fa - fb), m = { x: s.a.x + (s.b.x - s.a.x) * k, y: s.a.y + (s.b.y - s.a.y) * k };
    return fa < 0 ? { a: m, b: s.b } : { a: s.a, b: m };
  };
  // the rule on each panel the joint touches: in its own coordinates (the other board's flaps and slots against the cut-away part go too)
  const rules = new Map<string, (q: P2) => number>();
  const rule = (id: string) => {
    let h = rules.get(id);
    if (!h) {
      const Q = d.panels[id];
      h = id === pid ? f : Q ? fOn(Q) : () => 0;
      rules.set(id, h);
    }
    return h;
  };
  // a flap lying in another board's plane is clipped by that board's rule (none for a plane of its own)
  const flapOn = (x: { panelId: string; frame?: unknown; planeOf?: string }) => x.planeOf ?? (x.frame ? '' : x.panelId);
  const anyCut = [...g.adds, ...g.holes, ...(g.cuts ?? [])].some((x) => x.poly.some((q) => rule(x.panelId)(q) < -1e-6)) || g.flaps3d.some((x) => x.poly.some((q) => rule(flapOn(x))(q) < -1e-6)) || g.scores.some((x) => rule(x.panelId)(x.a) < -1e-6 || rule(x.panelId)(x.b) < -1e-6);
  if (!anyCut || !touches) return g;
  const polys = <T extends { panelId: string; poly: P2[] }>(xs: T[]) => xs.map((x) => ({ ...x, poly: clipPoly(x.poly, rule(x.panelId)) })).filter((x) => x.poly.length >= 3);
  const segs = <T extends { panelId: string; a: P2; b: P2 }>(xs: T[]) =>
    xs.flatMap((x) => {
      const r = clipSeg(x, rule(x.panelId));
      return r ? [{ ...x, ...r }] : [];
    });
  const flaps = g.flaps3d.map((x) => ({ ...x, poly: clipPoly(x.poly, rule(flapOn(x))) })).filter((x) => x.poly.length >= 3);
  return { ...g, adds: polys(g.adds), holes: polys(g.holes), scores: segs(g.scores), ...(g.cuts ? { cuts: polys(g.cuts) } : {}), ...(g.lines ? { lines: segs(g.lines) } : {}), flaps3d: flaps };
}

function connectionGeomRaw(d: Design, c: Connection): ConnGeom | null {
  // a tray's rounded corner (milestone 64)
  if (c.wing) return wingGeom(d, c);
  if (c.bandEnd) return bandEndGeom(d, c);
  // a lid's closure (milestone 67)
  if (c.kind === 'closure') return closureGeom(d, c);
  // two boards glued face to face (milestone 173): nothing cut, only where the glue goes
  if (c.kind === 'laminate') return laminateGeom(d, c);
  // a pin hinge: its pins and their holes are part of the boards' outlines (`cutPinJoints`)
  if (c.kind === 'pins') return pinHosts(d, c) ? { edges: [], holes: [], adds: [], scores: [], flaps3d: [] } : null;
  // a closing seam on an edge a cut split into pieces: one joint per pair of pieces that meet
  if (!c.grown && c.kind !== 'halflap') {
    const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
    if (!A || !B) return null;
    const pa = pieceKeys(A, c.a.edge), pb = c.b.edge === FACE ? [FACE] : pieceKeys(B, c.b.edge);
    if (pa.length > 1 || pb.length > 1 || pa[0] !== c.a.edge || pb[0] !== c.b.edge) {
      const g = empty();
      let any = false;
      for (const ka of pa)
        for (const kb of pb) {
          const cc = { ...c, a: { ...c.a, edge: ka }, b: { ...c.b, edge: kb } };
          const one = connectionGeomOne(d, cc);
          if (one) {
            any = true;
            g.edges.push(...one.edges);
            g.holes.push(...one.holes);
            g.adds.push(...one.adds);
            g.scores.push(...one.scores);
            g.flaps3d.push(...one.flaps3d);
            if (one.cuts?.length) g.cuts = [...(g.cuts ?? []), ...one.cuts];
          } else if (c.kind === 'finger' && kb !== FACE) {
            // pieces that still meet but too briefly for fingers: the second panel gives way there
            const f = cornerFit(A, ka, B, kb, 1e-6, undefined, { tA: tOf(d, A.id), tB: tOf(d, B.id) });
            if (f) {
              const b0 = f.mapB(f.s0), b1 = f.mapB(f.s1);
              g.edges.push({ panelId: B.id, edge: kb, notches: [{ s0: Math.min(b0, b1), s1: Math.max(b0, b1), depth: cornerDepths(tOf(d, A.id), f, tOf(d, B.id)).depth }] });
            }
          }
        }
      return any ? g : null;
    }
  }
  return connectionGeomOne(d, c);
}

/** Keys of the pieces of an edge (the edge itself when it is whole). */
export function pieceKeys(p: Panel, key: string): string[] {
  const ps = edgePieces(p, key);
  return ps.length ? ps.map((e) => e.key) : [key];
}

/** The edge a piece key belongs to (`e2#1` → `e2`). */
export const baseKey = (k: string) => k.replace(/#\d+$/, '');

/**
 * Contact left between the two panels of a seam along the owner edge after
 * through-cuts (layer 5), as intervals of [s0, s1]; null when nothing was cut.
 */
function survivingContact(d: Design, A: Panel, eA: string, B: Panel, eB: string, s0: number, s1: number): [number, number][] | null {
  const hits = throughHits(d);
  if (!hits.has(A.id) && !hits.has(B.id)) return null;
  const ea = findEdge(A, eA);
  if (!ea) return null;
  const rA = throughRegions(d, A.id), rB = throughRegions(d, B.id);
  const L = segLength(ea);
  const dx = (ea.b.x - ea.a.x) / L, dy = (ea.b.y - ea.a.y) / L;
  const eb = eB !== FACE ? findEdge(B, eB) : undefined;
  const ib = eb ? segInward(eb) : null;
  const gone = (s: number) => {
    const q = { x: ea.a.x + dx * s - dy * 0.05, y: ea.a.y + dy * s + dx * 0.05 };
    if (rA.some((r) => pointInPolygon(q, r))) return true;
    if (!rB.length) return false;
    const w = toWorld(A.frame, ea.a.x + dx * s, ea.a.y + dy * s, tOf(d, A.id) / 2);
    let qb = toLocal(B.frame, w);
    if (ib) qb = { x: qb.x + ib.x * 0.05, y: qb.y + ib.y * 0.05 };
    return rB.some((r) => pointInPolygon(qb, r));
  };
  const out: [number, number][] = [];
  let start: number | null = null, any = false;
  const step = 0.25;
  for (let s = s0; s <= s1 + 1e-9; s += step) {
    const g = gone(Math.min(s, s1));
    if (g) any = true;
    if (!g && start === null) start = Math.max(s0, s - step / 2);
    if (g && start !== null) {
      out.push([start, s - step / 2]);
      start = null;
    }
  }
  if (start !== null) out.push([start, s1]);
  return any ? out : null;
}

function mergeGeoms(parts: (ConnGeom | null)[]): ConnGeom | null {
  const g = empty();
  let any = false;
  for (const one of parts) {
    if (!one) continue;
    any = true;
    g.edges.push(...one.edges);
    g.holes.push(...one.holes);
    g.adds.push(...one.adds);
    g.scores.push(...one.scores);
    g.flaps3d.push(...one.flaps3d);
    if (one.cuts?.length) g.cuts = [...(g.cuts ?? []), ...one.cuts];
    if (one.lines?.length) g.lines = [...(g.lines ?? []), ...one.lines];
    if (one.throughLiner?.length) g.throughLiner = [...(g.throughLiner ?? []), ...one.throughLiner];
    if (one.linesOnLiner?.length) g.linesOnLiner = [...(g.linesOnLiner ?? []), ...one.linesOnLiner];
    if (one.bolts) g.bolts = (g.bolts ?? 0) + one.bolts;
    if (one.dividerNote) g.dividerNote = one.dividerNote;
  }
  return any ? g : null;
}

/**
 * The stretches of an edge's contact s0..s1 that a fold-over's liner covers (`runs`) and the ones it does not, in
 * order: each long enough for a joint of its own (2 mm), a shorter one joined to the next, covered when either was
 * (cut back past the liner a little further than needed rather than into it).
 */
function linerParts(runs: [number, number][], s0: number, s1: number): [number, number][] {
  const pieces: { a: number; b: number; on: boolean }[] = [];
  let cur = s0;
  for (const [a0, b0] of runs) {
    const a = Math.max(s0, a0), b = Math.min(s1, b0);
    if (b - Math.max(a, cur) < 1e-9) continue;
    if (a > cur + 1e-9) pieces.push({ a: cur, b: a, on: false });
    pieces.push({ a: Math.max(a, cur), b, on: true });
    cur = b;
  }
  if (s1 > cur + 1e-9) pieces.push({ a: cur, b: s1, on: false });
  for (let i = pieces.findIndex((x) => x.b - x.a < 2); i >= 0 && pieces.length > 1; i = pieces.findIndex((x) => x.b - x.a < 2)) {
    const j = i === 0 ? 1 : i === pieces.length - 1 ? i - 1 : pieces[i - 1].b - pieces[i - 1].a <= pieces[i + 1].b - pieces[i + 1].a ? i - 1 : i + 1;
    const [x, y] = i < j ? [pieces[i], pieces[j]] : [pieces[j], pieces[i]];
    pieces.splice(Math.min(i, j), 2, { a: x.a, b: y.b, on: x.on || y.on });
  }
  const out: { a: number; b: number; on: boolean }[] = [];
  for (const p of pieces) {
    const last = out[out.length - 1];
    if (last && last.on === p.on) last.b = p.b;
    else out.push({ ...p });
  }
  return out.map((p) => [p.a, p.b]);
}

/** The glue flaps a slit lock is laid out on (`connectionGeomOne`): on card, shaped and sized as pacxio's locking corners. */
const LOCK_FLAPS = new WeakSet<Connection>();

/** A board's extent across one of its edges (its width for an upright edge, its height for a level one). */
function acrossEdge(P: Panel, key: string): number {
  const e = findEdge(P, key);
  if (!e) return Math.min(P.w, P.h);
  return Math.abs(e.b.y - e.a.y) >= Math.abs(e.b.x - e.a.x) ? P.w : P.h;
}

function connectionGeomOne(d: Design, c: Connection, rng?: [number, number]): ConnGeom | null {
  // a slit lock (milestone 68): the glue flap, with tongues through slits instead of glue
  if (c.kind === 'lock') {
    const flap: Connection = { ...c, kind: 'glue' };
    LOCK_FLAPS.add(flap);
    const glue = connectionGeomOne(d, flap, rng);
    return glue ? slitLock(d, c, glue) : null;
  }
  // a made model's seam (milestone 123): a fold or a glue flap at any angle
  if (c.seam) return seamGeom(d, c);
  const g = empty();
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!A || !B) return null;
  // each board's own thickness (one material: both are the design's)
  const tA = tOf(d, A.id), tB = tOf(d, B.id);
  const t = Math.max(tA, tB), cl = Math.max(matOf(d, A.id).clearance, matOf(d, B.id).clearance);
  // an edge that no longer exists (a deleted vertex): the joint is broken
  if ((c.a.edge !== FACE && !findEdge(A, c.a.edge)) || (c.b.edge !== FACE && !findEdge(B, c.b.edge))) return null;

  if (c.kind === 'fold' && !c.grown) {
    // a tray corner made a fold (milestone 35): the wall folded off its neighbour gives way at the corner
    const fit = cornerFit(A, c.a.edge, B, c.b.edge, 1e-6);
    if (!fit) return null;
    const childA = c.hingeOf === A.id;
    const cut = childA ? cornerDepths(tB, fit, tA).depth : cornerDepths(tA, fit, tB).depth;
    if (childA) g.edges.push({ panelId: A.id, edge: c.a.edge, notches: [{ s0: fit.s0, s1: fit.s1, depth: cut }] });
    else {
      const b0 = fit.mapB(fit.s0), b1 = fit.mapB(fit.s1);
      g.edges.push({ panelId: B.id, edge: c.b.edge, notches: [{ s0: Math.min(b0, b1), s1: Math.max(b0, b1), depth: cut }] });
    }
    return g;
  }
  if (c.kind === 'fold' && c.grown) {
    // a fold with a radius (milestone 63): both panels cut back to where the band's arc meets their outer faces
    const b = bandOf(d, c);
    if (b) {
      const eC = findEdge(B, 'e0');
      g.edges.push({ panelId: A.id, edge: c.a.edge, notches: [{ s0: b.span[0], s1: b.span[1], depth: b.trimP }] });
      if (eC && b.trimC > 1e-9) g.edges.push({ panelId: B.id, edge: 'e0', notches: [{ s0: 0, s1: segLength(eC), depth: b.trimC }] });
      // boards standing across it (side walls at a hinged lid) are cut back to its inner face
      const across = bandCrossings(d, b);
      if (across.length) g.cuts = across;
    }
    return g;
  }
  if (c.kind === 'fold' || c.kind === 'lean' || (c.kind === 'butt' && c.grown)) return g;

  if (c.kind === 'finger') {
    const fit = c.grown ? grownFit(d, c, 1, rng) : cornerFit(A, c.a.edge, B, c.b.edge, 1, rng, { tA, tB });
    if (!fit) return null;
    if (!rng) {
      // a through-cut took part of the contact: lay fingers out on what is left
      const parts = survivingContact(d, A, c.a.edge, B, c.b.edge, fit.s0, fit.s1);
      if (parts) return mergeGeoms(parts.map((r) => (r[1] - r[0] >= minContact(d, c) ? connectionGeomOne(d, c, r) : null)));
    }
    const L = fit.s1 - fit.s0;
    // three fingers need some room: less contact than that (a notch in the edge) flags the seam
    if (L < minContact(d, c)) return null;
    // angled fingers: depth across the other slab along this panel's plane (t / sin α)
    const dA = cornerDepths(tB, fit, tA), dB = cornerDepths(tA, fit, tB);
    let [from, to] = [fit.s0, fit.s1];
    // B's own ends, along A's edge; where it has next to nothing past the joint, its notch runs on to its end
    let [endB0, endB1] = [fit.s0, fit.s1];
    if (!rng && !c.grown && (A.mitre || B.mitre)) {
      // walls cut to a slope: a finger at the end that would hang on by less than half its width starts where both
      // boards have something behind it (at 45°, the first one above the base was a tooth on a 2 mm neck)
      const eB = findEdge(B, c.b.edge)!, turned = fit.mapB(1) < fit.mapB(0), LA = segLength(findEdge(A, c.a.edge)!), LB = segLength(eB);
      const onA = (b: number) => (turned ? fit.mapB(0) - b : b - fit.mapB(0));
      const a = rootless(d, c, A, c.a.edge, dA.depth), b0 = rootless(d, c, B, c.b.edge, dB.depth), b = turned ? [b0[1], b0[0]] : b0;
      const B0 = onA(turned ? LB : 0), B1 = onA(turned ? 0 : LB);
      const half = L / fingerCountFor(c, L, t, tabWidthOf(d, c)) / 2;
      const lo = Math.max(a[0], B0 + b[0]), hi = Math.min(LA - a[1], B1 - b[1]);
      const s0 = lo - from > half ? lo : from, s1 = to - hi > half ? hi : to;
      if (s1 - s0 >= minContact(d, c)) (from = s0), (to = s1);
      if (fit.s0 - (B0 + b[0]) < t) endB0 = Math.min(endB0, B0);
      if (B1 - b[1] - fit.s1 < t) endB1 = Math.max(endB1, B1);
    }
    const n = fingerCountFor(c, to - from, t, tabWidthOf(d, c));
    const seg = (to - from) / n;
    // a rigid outside corner (`Tray.outsideCorners`): each board's notch also takes away its reach past the corner, and
    // the finger's owner keeps its whole end: the corner is filled
    const rA = reachAt(A, c.a.edge), rB = reachAt(B, c.b.edge);
    const rigid = rA !== undefined || rB !== undefined;
    const depth = dA.depth + (rA ?? 0), depthB = dB.depth + (rB ?? 0);
    // the fingers fill the whole joint (FINGER_CONTACT_PLAN.md, the owner, 10 December 2026): none is cut back to keep
    // the outer faces flush, and at a corner wider than 90° each reaches on past its board's edge until its end meets
    // the other board's outer face; their ends stand proud of the corner, to be sanded flush or left
    const proudA = rigid ? 0 : fingerReach(fit, tA), proudB = rigid ? 0 : fingerReach(fit, tB);
    const na: Notch[] = [], nb: Notch[] = [];
    const onB = (s0: number, s1: number, dd: number) => {
      const b0 = fit.mapB(s0), b1 = fit.mapB(s1);
      nb.push({ s0: Math.min(b0, b1), s1: Math.max(b0, b1), depth: dd });
    };
    for (let k = 0; k < n; k++) {
      // (the fingers at the ends take what is left there)
      const s0 = k ? from + k * seg : fit.s0, s1 = k < n - 1 ? from + (k + 1) * seg : fit.s1;
      if (k % 2 === 1) {
        na.push({ s0: Math.max(fit.s0, s0 - cl / 2), s1: Math.min(fit.s1, s1 + cl / 2), depth });
        if (proudB > 0) onB(s0, s1, -proudB);
      } else {
        onB(k ? s0 : endB0, k < n - 1 ? s1 : endB1, depthB);
        if (proudA > 0) na.push({ s0, s1, depth: -proudA });
      }
    }
    // a wall reaching past its parent edge (an inside corner of a tray) sits on the parent's face there
    // (a reach past a rigid outside corner too: part of it lies over the base's corner, so it stands on the base; the
    // nub past the outline is left that far off the floor)
    // (G2: a wall running past a slotted corner runs on past the base, down to the floor)
    if (c.grown && B.ext && !B.ext.slot) {
      const L = segLength(findEdge(B, c.b.edge)!);
      if (B.ext.s > 0) nb.push({ s0: 0, s1: B.ext.s, depth: tA });
      if (B.ext.e > 0) nb.push({ s0: L - B.ext.e, s1: L, depth: tA });
    }
    g.edges.push({ panelId: A.id, edge: c.a.edge, notches: na }, { panelId: B.id, edge: c.b.edge, notches: nb });
    if (!c.grown) {
      // (walls cut to a slope only: the presets keep the outlines they are stored with)
      const near = !!(A.mitre || B.mitre);
      const sl = [...cornerSlivers(A, c.a.edge, depth, near ? B : null), ...cornerSlivers(B, c.b.edge, depthB, near ? A : null)];
      if (sl.length) g.cuts = sl;
    }
    return g;
  }

  if (c.kind === 'halflap') {
    const fit = crossFit(A, B, tA, tB);
    if (!fit) {
      // 7a: boards crossing whose slots do not run the same way, slotted along the line their mid-planes cross on
      const any = crossAny(A, B, tA, tB, cl);
      if (!any) return null;
      g.cuts = [{ panelId: A.id, poly: any.slotA }, { panelId: B.id, poly: any.slotB }];
      return g;
    }
    const wA = fit.widthA + cl, wB = fit.widthB + cl;
    // A (the earlier panel) is slotted from its top edge, B from its bottom edge.
    // (G2: a wall running past a slotted corner has its top and bottom edges that much longer)
    const eA = A.ext?.slot ? A.ext.e : 0, sB = B.ext?.slot ? B.ext.s : 0;
    g.edges.push({ panelId: A.id, edge: 'e2', notches: [{ s0: A.w + eA - fit.xA - wA / 2, s1: A.w + eA - fit.xA + wA / 2, depth: fit.depthA }] });
    g.edges.push({ panelId: B.id, edge: 'e0', notches: [{ s0: sB + fit.xB - wB / 2, s1: sB + fit.xB + wB / 2, depth: fit.depthB }] });
    return g;
  }

  // a butt corner is cut back below like a slide corner, with no clearance; on a face it is plain edges
  const buttCorner = c.kind === 'butt' && !c.grown && c.b.edge !== FACE;
  if (c.kind === 'butt' && !buttCorner) {
    // a closing seam left as plain edges: valid while the panels still meet
    return faceFit(A, c.a.edge, B, tB, false, 2, undefined, false, tA) ? g : null;
  }

  if (c.kind === 'glue' && c.grown) return grownGlue(d, c, A, B);
  if (c.kind === 'gusset') return c.grown || c.b.edge === FACE ? null : gussetGeom(d, c, A, B);

  // edge-on-face kinds: tabslot, slide, glue
  const { owner, edge, receiver } = ownerOf(c);
  const O = d.panels[owner], R = d.panels[receiver];
  // a grown board off square on tabs: at the parent's edge, as a corner between two boards
  const slant = slantTabs(c);
  const corner = slant || (!c.grown && c.b.edge !== FACE);
  // tabs and flaps are the owner's material; slots and fit the receiver's
  const mO = matOf(d, owner), tO = mO.thickness, clR = matOf(d, receiver).clearance;
  let tR = tOf(d, receiver);
  let fit = c.grown ? faceFit(O, edge, R, tR, slant, 2, rng, false, tO) : closingFaceFit(d, O, edge, R, 2, rng);
  // a butt corner the owner's edge does not stand against (edge to edge only): plain edges while they meet
  if (!fit) return buttCorner && !rng && cornerFit(A, c.a.edge, B, c.b.edge, 1, undefined, { tA, tB }) ? g : null;
  // a notched receiver: the joint is laid out on every stretch the owner edge still meets
  if (!rng && fit.runs.length > 1) return mergeGeoms(fit.runs.map((r) => connectionGeomOne(d, c, r)));
  if (!rng) {
    const parts = survivingContact(d, O, edge, R, c.grown ? FACE : c.b.edge === FACE ? FACE : c.b.edge, fit.s0, fit.s1);
    if (parts) return mergeGeoms(parts.map((r) => (r[1] - r[0] >= 2 ? connectionGeomOne(d, c, r) : null)));
  }
  // a fold-over's liner on the receiver's face (a double wall, 5 December 2026): where it covers the contact the
  // owner meets the liner, and the joint goes through both layers and the pocket between them (the receiver is that
  // deep there): cut back to the liner's face, tabs through both, a flap on the liner; a part it does not cover (below
  // a hem) is joined to the wall alone
  let lined = false;
  if (c.b.edge === FACE && !c.grown) {
    const cov = linerCover(d, O, edge, R, fit.s0, fit.s1);
    if (cov && cov.runs.some((r) => r[1] - r[0] > 1e-6)) {
      const parts = linerParts(cov.runs, fit.s0, fit.s1);
      if (!rng && parts.length > 1) return mergeGeoms(parts.map((r) => connectionGeomOne(d, c, r)));
      const deep = faceFit(O, edge, R, cov.depth, true, 2, [fit.s0, fit.s1], true, tO);
      if (deep) {
        fit = deep;
        tR = cov.depth;
        lined = true;
      }
    }
  }
  const len = fit.s1 - fit.s0;
  // a divider's foot or end (DIVIDER_JOINTS_PLAN.md): laid out round the boards and flaps it meets
  const dv = !c.grown && c.b.edge === FACE && !lined && (c.kind === 'glue' || c.kind === 'tabslot' || c.kind === 'slide') ? dividerRole(d, c) : null;
  const ep = dv && !dv.foot ? endPlan(d, c, dv, fit) : null;
  // a foot over a flap lying on the base (a wall's foot flap where the divider's end stands): cut up over it
  if (dv?.foot) {
    const rel = footRelief(d, dv, fit.s0, fit.s1);
    if (rel.length) g.edges.push({ panelId: O.id, edge, notches: rel.map((r) => ({ ...r, depth: Math.max(r.depth, fit!.d1) })) });
  }
  // an end on a tray's corner flap stands on it: cut back by the flap's thickness more
  if (ep && ep.extra > 0) fit = { ...fit, d1: fit.d1 + ep.extra };
  if (ep?.covered && c.kind === 'tabslot') {
    // no tabs through the flap: the end stands on it, held by its foot and the flap
    g.edges.push({ panelId: O.id, edge, notches: [{ s0: fit.s0, s1: fit.s1, depth: fit.d1 + clR }] });
    g.dividerNote = 'cornerFlap';
    return g;
  }
  if (corner && c.kind === 'tabslot') return cornerTabs(d, c, O, edge, R, slant ? c.a.edge : c.b.edge, fit);
  if (corner && c.kind === 'glue' && fit.m !== 0) return cornerGlue(d, c, O, edge, R, c.b.edge, fit);

  if (c.kind === 'slide' || c.kind === 'butt') {
    // the owner's wall stops at the other's face: a slide fit leaves the clearance, a butt joint none (BUGFIX_PLAN B7)
    g.edges.push({ panelId: O.id, edge, notches: [{ s0: fit.s0, s1: fit.s1, depth: fit.d1 + (c.kind === 'slide' ? clR : 0) }] });
    return g;
  }

  if (c.kind === 'tabslot') {
    const notches: Notch[] = [];
    const lock = throughLock(d, c, mO);
    // a divider's foot: tabs only on the stretches clear of the boards that cross it, a web from their slots
    const runs: [number, number][] = dv?.foot ? footTabRuns(d, dv, fit.s0, fit.s1) : [[fit.s0, fit.s1]];
    if (!runs.length) g.dividerNote = 'noRoom';
    let at = fit.s0;
    for (const [r0, r1] of runs) {
      if (r0 > at + 1e-9 && fit.d1 > 1e-9) notches.push({ s0: at, s1: r0, depth: fit.d1 });
      at = r1;
      tabsOn(r0, r1);
    }
    if (fit.s1 > at + 1e-9 && fit.d1 > 1e-9) notches.push({ s0: at, s1: fit.s1, depth: fit.d1 });
    g.edges.push({ panelId: O.id, edge, notches });
    // through a liner too: every hole in the receiver (slots, a bolt's) goes on through it
    if (lined) g.throughLiner = g.holes.filter((h) => h.panelId === R.id).map((h) => ({ panelId: R.id, poly: h.poly }));
    return g;

    function tabsOn(r0: number, r1: number) {
    const fx = fit!;
    const len = r1 - r0;
    const n = mO.kind === 'corrugated' ? tabCount(d, c, len, mO) : Math.max(1, Math.min(c.tabs ?? autoTabs(len), Math.floor((len / 6 - 1) / 2) || 1));
    const T = tabSpans(d, c, len, n, mO);
    for (let k = 0; k < 2 * T.n + 1; k++) {
      const s0 = r0 + T.at(k), s1 = r0 + T.at(k + 1);
      notches.push({ s0, s1, depth: k % 2 ? fx.d0 - lock : fx.d1 });
      // a through tab folds under where it leaves the slot
      if (k % 2 && lock > 0 && c.tabLen === 'through') g.scores.push({ panelId: O.id, a: edgePoint(O, edge, s0, fx.d0), b: edgePoint(O, edge, s1, fx.d0) });
      // a self-locking tab: barbs behind the far face, a slit so it flexes
      if (k % 2 && c.tabLen === 'snap') snapTab(g, O, edge, s0, s1, fx.d0, fx.d1, lock, mO, tR, clR);
      // bolts: at the two end gaps, a T-slot for the nut in the tab panel and a hole in the other
      if (c.tabLen === 'bolt' && (k === 0 || k === 2 * T.n)) boltSite(g, O, edge, R, s0, s1, fx.d0, fx.d1, tO, tR, mO, clR);
      if (k % 2) {
        const corners: P2[] = [];
        for (const s of [s0, s1])
          for (const dd of [fx.d0, fx.d1])
            for (const z of [0, tO]) {
              const lp = edgePoint(O, edge, s, dd);
              corners.push(toLocal(R.frame, toWorld(O.frame, lp.x, lp.y, z)));
            }
        g.holes.push({ panelId: R.id, poly: offsetConvex(hull(corners), clR / 2) });
      }
    }
    }
  }

  if (c.kind === 'glue') {
    // a card lock's flap (pacxio's tray_lock): 20 deep or 0.3 of the wall it lies on, nearly square (in 1 at each end
    // of the corner and chamfered 2), so its far edge is long enough for the tongue's shoulders
    const lockCard = LOCK_FLAPS.has(c) && mO.kind === 'card';
    // a tube's side seam: pacxio's manufacturer's joint, its ends set in and bevelled (`tubeSeam`)
    const tube = lockCard ? null : tubeSeam(d, c);
    const fh = c.flap ?? d.joints?.[mO.kind]?.flap ?? (lockCard ? lockFlapDepth(acrossEdge(R, c.a.panelId === receiver ? c.a.edge : c.b.edge)) : tube ? tube.depth : autoFlap(mO));
    const ends = tube ?? (c.flapSquare && !lockCard ? squareEnds(tO) : null);
    const at = (k: number, depth = fh, l = len) => endAt(c, ends, k, depth, l);
    const t0 = lockCard ? Math.min(LOCK.relief + LOCK.bevel, len / 3) : at(0).taper, t1 = lockCard ? t0 : at(1).taper;
    // (the last flap's end: a divider's foot or end may be two flaps or more)
    // (nor past the board's own corners: cut back by the joint, a sloped side is shorter at a sharp corner)
    const [c0, c1] = fit.d1 > 1e-9 && !c.flapOut ? sharpEnds(O, edge, fit.d1) : [0, Infinity];
    const f0 = Math.max(fit.s0 + at(0).inset, c0), f1 = Math.min(fit.s1 - at((c.flapEnds?.length ?? 2) - 1).inset, c1);
    // outside (`flapOut`, a corner only): the owner to the receiver's outer face, the receiver cut back to the owner's
    // inner face, the flap from there round the corner
    const outFlap = !!c.flapOut && corner;
    const dE = outFlap ? fit.d0 : fit.d1;
    if (dE > 1e-9) g.edges.push({ panelId: O.id, edge, notches: [{ s0: fit.s0, s1: fit.s1, depth: dE }] });
    if (outFlap) {
      const eR = c.a.panelId === receiver ? c.a.edge : c.b.edge;
      const cf = cornerFit(O, edge, R, eR);
      if (!cf) return null;
      const r0 = cf.mapB(fit.s0), r1 = cf.mapB(fit.s1);
      g.edges.push({ panelId: R.id, edge: eR, notches: [{ s0: Math.min(r0, r1), s1: Math.max(r0, r1), depth: tO }] });
    }
    const p = (s: number, u: number) => edgePoint(O, edge, s, dE - u);
    // the flaps: one along the contact; a divider's foot, one on each stretch clear of what stands or lies beside it
    // (45° ends, so two that meet at a crossing or a T meet on the diagonal), folded to the side with more room; a
    // divider's end, clear of the flaps on the base at its foot (DIVIDER_JOINTS_PLAN.md)
    type Piece = { f0: number; f1: number; fh: number; t0: number; t1: number };
    const fh0 = fh;
    let pieces: Piece[] = [{ f0, f1, fh, t0, t1 }];
    let planned: 1 | -1 | null = null;
    if (dv?.foot) {
      const plan = footFlaps(d, c, dv, f0, f1);
      if (plan.note) g.dividerNote = plan.note;
      planned = plan.sign;
      const footTaper = (k: number, h: number, l: number) => (ends && (c.flapEnds?.[k] ?? true) ? at(k, h, l).taper : h);
      pieces = plan.runs.map(([a, b], i) => {
        const h = Math.min(plan.fh, (b - a) / 2);
        return { f0: a, f1: b, fh: h, t0: footTaper(2 * i, h, b - a), t1: footTaper(2 * i + 1, h, b - a) };
      });
    } else if (ep?.relief) {
      const [r0, r1] = ep.relief;
      pieces = [];
      planned = ep.sign ?? null;
      const fh = ep.fh ?? fh0;
      if (ep.note) g.dividerNote = ep.note;
      for (const [a, b] of [
        [f0, Math.min(f1, r0)],
        [Math.max(f0, r1), f1],
      ]) {
        if (ep.note || b - a < 2 * MIN_PIECE) continue;
        const k = 2 * pieces.length;
        pieces.push({ f0: a, f1: b, fh, t0: at(k, fh, b - a).taper, t1: at(k + 1, fh, b - a).taper });
      }
    }
    if (!pieces.length) return g;
    // 3D: the flap folds along the receiver's face, towards the receiver's centre; the other way when only that way
    // keeps it on the receiver (PACXIO_PORT_PLAN.md §3 step 4, the fold check's val.flapPast: a board leaning on a wall
    // at under 45°, its flap folded into the sharp corner at the wall's foot, poked out under it, and lay on the next
    // board's flap, folded the other way: the card stand's supports at 30°)
    const mdO = matDir(O.frame);
    const centre = toWorld(R.frame, R.w / 2, R.h / 2, tR / 2);
    const [e0] = edgeWorld(O, edge);
    // it lies on the receiver's face: along the owner's normal for a board standing square on it, and for a board
    // leaning on it (a ramp, a slat) along that normal laid into the receiver's plane (26 November: drawn standing
    // off the face before, its area short by the lean, when glue became the default on card and 1.6 mm board)
    const nR = matDir(R.frame);
    const lean = v3dot(mdO, nR);
    const along = Math.abs(lean) > 1e-9 ? v3norm(v3sub(mdO, v3mul(nR, lean))) : mdO;
    const laid = (pc: Piece, sign: number) =>
      [
        [pc.f0, 0],
        [pc.f0 + pc.t0, pc.fh],
        [pc.f1 - pc.t1, pc.fh],
        [pc.f1, 0],
      ].map(([s, u]) => {
        const lp = edgePoint(O, edge, s, dE);
        const w = v3add(toWorld(O.frame, lp.x, lp.y, sign > 0 ? tO : 0), v3mul(along, sign * u));
        return toLocal(R.frame, w);
      });
    const ring = sketchRing(R).map((e) => e.a);
    // the crease in the middle of the corner the owner's end and the folded flap share: half a thickness into the owner
    // (outside: in the middle of the corner beyond the owner's end, round which the flap wraps)
    const cr = outFlap ? tO / 2 : -tO / 2;
    const zFace = fit.zE + fit.k * dE;
    // an end standing on a corner flap: its flap lies on that flap
    const lift = ep?.extra ?? 0;
    const [z0, z1] = zFace < tR / 2 ? [-tO - lift, -lift] : [tR + lift, tR + lift + tO];
    for (const pc of pieces) {
      const flat = [p(pc.f0, 0), p(pc.f0 + pc.t0, pc.fh), p(pc.f1 - pc.t1, pc.fh), p(pc.f1, 0)];
      g.adds.push({ panelId: O.id, poly: flat });
      // a carton's tear strip goes on across its glue flap (pacxio's `_tear_strip`), so the strip tears off through both layers
      const tt = c.trayId ? d.trays?.[c.trayId] : undefined;
      const band = tt && tearBand(d, tt);
      if (band) for (const y of [band.lo, band.hi]) for (const [x0, x1] of polyAcross(flat, y)) for (const [a, b] of perfRuns(x0, x1)) (g.lines ??= []).push({ panelId: O.id, a: { x: a, y }, b: { x: b, y } });
      let sign: 1 | -1 = planned ?? (v3dot(v3sub(centre, e0), mdO) >= 0 ? 1 : -1);
      let poly3 = laid(pc, sign);
      const out = planned ? 0 : pastOutline(poly3, ring);
      if (out > PAST) {
        const other = laid(pc, -sign);
        if (pastOutline(other, ring) < out - PAST) {
          sign = sign > 0 ? -1 : 1;
          poly3 = other;
        }
      }
      g.scores.push({ panelId: O.id, a: p(pc.f0, cr), b: p(pc.f1, cr), toward: sign });
      g.flaps3d.push(withFold(tO, O, flat, { panelId: R.id, poly: poly3, z0, z1 }, R));
    }
    return g;
  }
  return null;
}

/** A divider end flap's shortest piece (half of it, mm). */
const MIN_PIECE = 3;

/** Less than this (mm) past a board's outline is on it (a flap ends on the board's edge). */
const PAST = 0.05;
/** How far the farthest of `q` lies outside the outline `ring` (mm; 0: all inside). */
function pastOutline(q: P2[], ring: P2[]): number {
  let worst = 0;
  for (const p of q) {
    if (pointInPolygon(p, ring)) continue;
    let near = Infinity;
    for (let i = 0; i < ring.length; i++) near = Math.min(near, distToSeg(p, ring[i], ring[(i + 1) % ring.length]));
    worst = Math.max(worst, near);
  }
  return worst;
}

/**
 * Tab-and-slot at a corner where two edges meet (any corner angle): the owner
 * is cut back to the receiver's inner face except at its tabs, which run
 * through the receiver's thickness. Slots are each tab's volume projected onto
 * the receiver, grown by c/2 (clearance once). The receiver's end is extended
 * past the corner by a web so the slots are closed holes.
 */
/**
 * How deep the joint on the edge next to each end of `eO` cuts into O (the
 * other board's thickness; 0 for none, a fold or a butt): the bottom joint of
 * a tray wall, at the corner where the wall's side edge meets it.
 */
function endJointDepths(d: Design, c: Connection, O: Panel, eO: string): [number, number] {
  const nb = edgeNeighbours(O, eO);
  if (!nb) return [0, 0];
  const depth = (key: string) => {
    let out = 0;
    for (const x of Object.values(d.connections)) {
      if (x.id === c.id || x.kind === 'fold' || x.kind === 'butt' || x.kind === 'lean') continue;
      const other = x.a.panelId === O.id && (findEdge(O, x.a.edge)?.key === key) ? x.b.panelId : x.b.panelId === O.id && x.b.edge !== FACE && findEdge(O, x.b.edge)?.key === key ? x.a.panelId : null;
      if (other && d.panels[other]) out = Math.max(out, tOf(d, other));
    }
    return out;
  };
  return [depth(nb[0].key), depth(nb[1].key)];
}

function cornerTabs(d: Design, c: Connection, O: Panel, eO: string, R: Panel, eR: string, fit0: FaceFit): ConnGeom {
  const mO = matOf(d, O.id), mR = matOf(d, R.id);
  const t = mO.thickness, cl = mR.clearance;
  const g = empty();
  let fit = fit0;
  // boards of another thickness (BUGFIX_PLAN B8): the corner's notches would meet the joint on the next
  // edge (a wall's bottom fingers) at a different depth, and the outline would cross itself; they stop
  // that joint's depth plus the web short of each end instead
  if (Math.abs(mR.thickness - t) > 1e-6) {
    const L = edgeLength(O, eO), [dA, dB] = endJointDepths(d, c, O, eO), web = minWeb(mO);
    const s0 = dA > 0 ? Math.max(fit.s0, dA + web) : fit.s0, s1 = dB > 0 ? Math.min(fit.s1, L - dB - web) : fit.s1;
    if (s1 - s0 >= 3 * Math.max(2, mO.kind === 'corrugated' ? minTabWidth(mO) : 2)) fit = { ...fit, s0, s1 };
  }
  const len = fit.s1 - fit.s0;
  const T = tabSpans(d, c, len, tabCount(d, c, len, mO), mO), n = T.n;
  const notches: Notch[] = [];
  const slots: P2[][] = [];
  const lock = throughLock(d, c, mO);
  for (let k = 0; k < 2 * n + 1; k++) {
    const s0 = fit.s0 + T.at(k), s1 = fit.s0 + T.at(k + 1);
    notches.push({ s0, s1, depth: k % 2 ? fit.trim - lock : fit.d1 });
    if (k % 2 && lock > 0 && c.tabLen === 'through') g.scores.push({ panelId: O.id, a: edgePoint(O, eO, s0, fit.trim), b: edgePoint(O, eO, s1, fit.trim) });
    if (k % 2 && c.tabLen === 'snap') snapTab(g, O, eO, s0, s1, fit.trim, fit.d1, lock, mO, mR.thickness, cl);
    if (c.tabLen === 'bolt' && (k === 0 || k === 2 * n)) boltSite(g, O, eO, R, s0, s1, fit.trim, fit.d1, t, mR.thickness, mO, cl);
    if (k % 2) {
      const corners: P2[] = [];
      for (const s of [s0, s1])
        for (const dd of [fit.trim, fit.d1])
          for (const z of [0, t]) {
            const lp = edgePoint(O, eO, s, dd);
            corners.push(toLocal(R.frame, toWorld(O.frame, lp.x, lp.y, z)));
          }
      slots.push(offsetConvex(hull(corners), cl / 2));
    }
  }
  g.edges.push({ panelId: O.id, edge: eO, notches });
  // the corner stays flush (the overhaul of 19 November): the receiver's end is not carried past the
  // owner's outer face for a web; where a slot reaches its end it is an open notch there (a box joint)
  const re = findEdge(R, eR);
  const cf = c.grown ? grownFit(d, c) : cornerFit(O, eO, R, eR);
  const L = re ? segLength(re) : 0;
  const rn: Notch[] = [];
  for (const poly of slots) {
    if (!re || !cf) {
      g.holes.push({ panelId: R.id, poly });
      continue;
    }
    const dir = segDir(re), inw = segInward(re);
    const depth = (q: P2) => (q.x - re.a.x) * inw.x + (q.y - re.a.y) * inw.y;
    const along = (q: P2) => (q.x - re.a.x) * dir.x + (q.y - re.a.y) * dir.y;
    if (Math.min(...poly.map(depth)) > minWeb(mR)) {
      // a slot clear of the end (the owner meets the receiver further in): a closed hole as before
      g.holes.push({ panelId: R.id, poly });
      continue;
    }
    const a0 = Math.max(0, Math.min(...poly.map(along))), a1 = Math.min(L, Math.max(...poly.map(along)));
    if (a1 - a0 > 1e-6) rn.push({ s0: a0, s1: a1, depth: Math.max(...poly.map(depth)) });
  }
  if (rn.length) g.edges.push({ panelId: R.id, edge: eR, notches: rn });
  return g;
}

/** Default length a through tab reaches past the receiver's far face, before it folds under. */
export function autoLockDepth(m: MaterialProfile): number {
  return Math.max(4, 1.5 * m.thickness);
}

/** How far a tab-and-slot joint's tabs reach past the receiver (0 for flush tabs and for bolts). */
export function throughLock(d: Design, c: Pick<Connection, 'tabLen' | 'lockDepth'>, m: MaterialProfile = d.material): number {
  if (c.tabLen === 'through') return c.lockDepth ?? autoLockDepth(m);
  if (c.tabLen === 'snap') return c.lockDepth ?? snapDepth(m);
  return 0;
}

// ---- self-locking tabs and bolts (more ways for tabs to hold) ----

/** How far a self-locking tab reaches past the far face: room for its barbs to spring out. */
export function snapDepth(m: MaterialProfile): number {
  return Math.max(3, 1.2 * m.thickness);
}

/** A barb's reach past the tab's side (each side), by the tab panel's material. */
export function barbHeight(m: MaterialProfile): number {
  return m.kind === 'corrugated' ? 0.8 : 0.5;
}

/**
 * A self-locking tab between s0 and s1 (dFar: the receiver's far face, dNear:
 * its near face, both as depths on the owner's edge): a barb on each side
 * just past the far face, square on the face side and tapering to the tip,
 * and a slit down the tab's middle, open at the tip and running back into the
 * panel, so its two halves spring together to pass the slot. A tab too narrow
 * for two halves of the material's web keeps half-height barbs and no slit.
 */
function snapTab(g: ConnGeom, O: Panel, edge: string, s0: number, s1: number, dFar: number, dNear: number, lock: number, mO: MaterialProfile, tR: number, clR: number) {
  const w = s1 - s0;
  const web = minWeb(mO);
  let hb = barbHeight(mO);
  const slit = Math.max(2 * hb + 0.2, 0.8);
  const split = w - slit >= 2 * web;
  if (!split) hb /= 2;
  const dF = dFar - clR, ramp = dF - Math.max(1, lock * 0.8);
  const P = (s: number, dd: number) => edgePoint(O, edge, s, dd);
  g.adds.push({ panelId: O.id, poly: [P(s0, dF), P(s0, ramp), P(s0 - hb, dF)], flat: true });
  g.adds.push({ panelId: O.id, poly: [P(s1, dF), P(s1 + hb, dF), P(s1, ramp)], flat: true });
  if (split) {
    const m = (s0 + s1) / 2, tip = dFar - lock - 1, back = dNear + tR + 2 * mO.thickness;
    (g.cuts ??= []).push({ panelId: O.id, poly: [P(m - slit / 2, tip), P(m + slit / 2, tip), P(m + slit / 2, back), P(m - slit / 2, back)] });
  }
}

/**
 * The ways a tab panel's tabs can hold, by its material: plywood flush,
 * self-locking or bolted (it does not fold); card and corrugated flush,
 * through and folded under, or self-locking. A value already set stays offered.
 */
export function tabLocks(m: MaterialProfile, current?: TabLock): TabLock[] {
  const out: TabLock[] = m.kind === 'plywood' ? ['flush', 'snap', ...(m.thickness >= 3 ? (['bolt'] as TabLock[]) : [])] : ['flush', 'through', 'snap'];
  return current && !out.includes(current) ? [...out, current] : out;
}

/** Bolt and nut (mm): an M3 screw 12 long, its nut across flats and thick. */
export const BOLT = { d: 3, len: 12, nutW: 5.5, nutT: 2.4 };

/** Can a gap of this width on an edge take a bolt (its nut with a web either side)? */
export const boltFits = (gap: number, mO: MaterialProfile) => mO.kind === 'plywood' && mO.thickness >= 3 && gap >= BOLT.nutW + 2 * minWeb(mO) + 1;

/**
 * A bolt between two tabs (the gap s0–s1): a T-slot in the tab panel's edge
 * (the screw's stem, then the nut's pocket across it) and a hole for the screw
 * in the other panel, on the same line.
 */
function boltSite(g: ConnGeom, O: Panel, edge: string, R: Panel, s0: number, s1: number, dFar: number, dNear: number, tO: number, tR: number, mO: MaterialProfile, clR: number) {
  if (!boltFits(s1 - s0, mO)) return;
  const m = (s0 + s1) / 2, cl = mO.clearance;
  const stem = (BOLT.d + cl) / 2, nut = (BOLT.nutW + cl) / 2;
  // the screw passes the other panel (dFar..dNear) and reaches len − tR into this one
  const reach = BOLT.len - tR;
  const nut0 = dNear + Math.max(2, reach - BOLT.nutT - 2), nut1 = nut0 + BOLT.nutT + cl;
  const P = (s: number, dd: number) => edgePoint(O, edge, s, dd);
  const open = dNear - 0.5;
  (g.cuts ??= []).push({
    panelId: O.id,
    poly: [P(m - stem, open), P(m + stem, open), P(m + stem, nut0), P(m + nut, nut0), P(m + nut, nut1), P(m + stem, nut1), P(m + stem, dNear + reach + 0.5), P(m - stem, dNear + reach + 0.5), P(m - stem, nut1), P(m - nut, nut1), P(m - nut, nut0), P(m - stem, nut0)],
  });
  // the hole in the other panel, where the screw's axis crosses it
  const at = P(m, (dFar + dNear) / 2);
  const centre = toLocal(R.frame, toWorld(O.frame, at.x, at.y, tO / 2));
  const r = (BOLT.d + clR) / 2;
  g.bolts = (g.bolts ?? 0) + 1;
  g.holes.push({ panelId: R.id, poly: Array.from({ length: 20 }, (_, i) => ({ x: centre.x + r * Math.cos((2 * Math.PI * i) / 20), y: centre.y + r * Math.sin((2 * Math.PI * i) / 20) })) });
}

/** Bolts a connection uses (each needs a screw and a nut). */
export function boltCount(c: Pick<Connection, 'geom' | 'tabLen'>): number {
  return c.tabLen === 'bolt' ? (c.geom?.bolts ?? 0) : 0;
}

/** Tab count for a tab-and-slot seam of this length (explicit or automatic), keeping tabs at least the material's minimum width. */
export function tabCount(d: Design, c: Pick<Connection, 'tabs'>, len: number, m: MaterialProfile = d.material): number {
  const minW = minTabWidth(m);
  const most = Math.max(1, Math.floor((len / minW - 1) / 2));
  return Math.max(1, Math.min(c.tabs ?? autoTabs(len), Math.floor((len / 6 - 1) / 2) || 1, most));
}

/** The width asked for a joint's tabs (mm): its own, else its box's; undefined: shared out. */
export const tabWidthOf = (d: Design, c: Pick<Connection, 'tabWidth' | 'trayId'>): number | undefined => c.tabWidth ?? (c.trayId ? d.trays?.[c.trayId]?.tabWidth : undefined);

/**
 * Where a joint's gaps and tabs start along `len` mm (gap, tab, gap … gap: `at(k)`, k from 0 to 2n + 1). Shared out,
 * all are as wide as each other, `n` tabs. With a width asked for (29 December 2026) the tabs are that wide, or as
 * near as leaves a gap of the least tab's width at each end and between them; as many as `n` or as fit.
 */
export function tabSpans(d: Design, c: Pick<Connection, 'tabWidth' | 'trayId'>, len: number, n: number, m: MaterialProfile): { n: number; at: (k: number) => number; w: number } {
  const min = minTabWidth(m), want = tabWidthOf(d, c);
  if (!want || len < 3 * min) {
    const seg = len / (2 * n + 1);
    return { n, at: (k) => k * seg, w: seg };
  }
  const w = Math.min(Math.max(want, min), len - 2 * min);
  const k = Math.max(1, Math.min(n, Math.floor((len - min + 1e-6) / (w + min))));
  const gap = (len - k * w) / (k + 1);
  return { n: k, at: (i) => Math.ceil(i / 2) * gap + Math.floor(i / 2) * w, w };
}

/** Smallest tab width: 6 mm segments generally; on corrugated at least max(4 mm, 3t) so a tab spans several flutes. */
export function minTabWidth(m: MaterialProfile): number {
  return m.kind === 'corrugated' ? Math.max(4, 3 * m.thickness) : 6;
}

/**
 * Glue flap at a corner that is not square: the owner is cut back to the
 * receiver's inner face and its flap folds by the corner angle onto that face.
 */
function cornerGlue(d: Design, c: Connection, O: Panel, eO: string, R: Panel, eR: string, fit: FaceFit): ConnGeom {
  const mO = matOf(d, O.id);
  const t = mO.thickness, tR = tOf(d, R.id);
  const g = empty();
  const len = fit.s1 - fit.s0;
  // a tube's side seam: pacxio's manufacturer's joint (`tubeSeam`)
  const tube = tubeSeam(d, c);
  const fh = (c.flap ?? d.joints?.[mO.kind]?.flap ?? tube?.depth ?? autoFlap(mO));
  const ends = tube ?? (c.flapSquare ? squareEnds(t) : null);
  const e0 = endAt(c, ends, 0, fh, len), e1 = endAt(c, ends, 1, fh, len), t0 = e0.taper, t1 = e1.taper;
  const f0 = fit.s0 + e0.inset, f1 = fit.s1 - e1.inset;
  g.edges.push({ panelId: O.id, edge: eO, notches: [{ s0: fit.s0, s1: fit.s1, depth: fit.d1 }] });
  const p = (s: number, u: number) => edgePoint(O, eO, s, fit.d1 - u);
  const flat = [p(f0, 0), p(f0 + t0, fh), p(f1 - t1, fh), p(f1, 0)];
  g.adds.push({ panelId: O.id, poly: flat });
  const centre = toWorld(R.frame, R.w / 2, R.h / 2, tR / 2);
  const toward = v3dot(v3sub(centre, edgeWorld(O, eO)[0]), matDir(O.frame)) >= 0 ? 1 : -1;
  g.scores.push({ panelId: O.id, a: p(f0, -t / 2), b: p(f1, -t / 2), toward });
  const cf = cornerFit(O, eO, R, eR);
  if (cf) {
    // on the receiver's inner face, starting where the owner's inner face meets it
    const x0 = (t + tR * cf.cos) / cf.sin;
    const q = (s: number, u: number) => edgePoint(R, eR, cf.mapB(s), x0 + u);
    g.flaps3d.push(withFold(t, O, flat, { panelId: R.id, poly: [q(f0, 0), q(f0 + t0, fh), q(f1 - t1, fh), q(f1, 0)], z0: tR, z1: tR + t }, R));
  }
  return g;
}

/**
 * A gusset corner (milestone 154, DIELINE_GENERATOR_ANALYSIS.md §3.3; FEFCO 0309): the square between two walls
 * folded off one base, left uncut. In the flat each wall carries half of it, a triangle on its side edge from the
 * base's corner; the two meet along the square's diagonal, so the net is one piece with the corner closed. Creased
 * along both side edges and the diagonal, it folds in half and lies flat against the second wall's outside (two
 * layers). Only where it can be: both walls grown off the same board at 90°, square to each other, the same height.
 */
/** Can this corner be a gusset (milestone 154): two walls grown off the same board at 90°, square to each other, the same height? */
export function gussetFits(d: Design, c: Pick<Connection, 'a' | 'b' | 'grown'>): boolean {
  if (c.grown || c.b.edge === FACE) return false;
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!A || !B) return false;
  const grownOf = (id: string) => Object.values(d.connections).find((x) => x.grown && x.b.panelId === id);
  const pa = grownOf(A.id), pb = grownOf(B.id);
  if (!pa || !pb || pa.a.panelId !== pb.a.panelId || Math.abs(pa.angle - 90) > 1e-6 || Math.abs(pb.angle - 90) > 1e-6) return false;
  // an edge a cut took away first (cornerFit needs both)
  const eA = findEdge(A, c.a.edge), eB = findEdge(B, c.b.edge);
  if (!eA || !eB || Math.abs(segLength(eB) - segLength(eA)) > 0.5) return false;
  const fit = cornerFit(A, c.a.edge, B, c.b.edge, 1);
  return !!fit && Math.abs(fit.cos) <= 1e-3;
}

function gussetGeom(d: Design, c: Connection, A: Panel, B: Panel): ConnGeom | null {
  const g = empty();
  if (!gussetFits(d, c)) return null;
  const eA = findEdge(A, c.a.edge)!, eB = findEdge(B, c.b.edge)!;
  const L = segLength(eA);
  // along each side edge from the base's corner (the end at the wall's foot) to its top
  const sA = eA.a.y <= eA.b.y ? 0 : L, sB = eB.a.y <= eB.b.y ? 0 : segLength(eB);
  const top = (s: number) => (s === 0 ? L : 0);
  const pA = (s: number, u: number) => edgePoint(A, c.a.edge, s, -u);
  const pB = (s: number, u: number) => edgePoint(B, c.b.edge, s, -u);
  g.adds.push({ panelId: A.id, poly: [pA(sA, 0), pA(top(sA), 0), pA(top(sA), L)] });
  g.adds.push({ panelId: B.id, poly: [pB(sB, 0), pB(top(sB), 0), pB(top(sB), L)] });
  // the creases: both side edges, and the diagonal (on A's half: drawn once)
  g.scores.push({ panelId: A.id, a: pA(sA, 0), b: pA(top(sA), 0) });
  g.scores.push({ panelId: B.id, a: pB(sB, 0), b: pB(top(sB), 0) });
  g.scores.push({ panelId: A.id, a: pA(sA, 0), b: pA(top(sA), L) });
  // folded: a doubled triangle on B's outside, from B's corner up its side and along its foot
  const tB = tOf(d, B.id), tA = tOf(d, A.id);
  const centreA = toWorld(A.frame, A.w / 2, A.h / 2, tA / 2);
  const inward = v3dot(v3sub(centreA, edgeWorld(B, c.b.edge)[0]), matDir(B.frame)) >= 0;
  const [z0, z1] = inward ? [-2 * tA, 0] : [tB, tB + 2 * tA];
  g.flaps3d.push({ panelId: B.id, poly: [edgePoint(B, c.b.edge, sB, 0), edgePoint(B, c.b.edge, top(sB), 0), edgePoint(B, c.b.edge, sB, L)], z0, z1, owner: A.id });
  return g;
}

/**
 * Glue flap on a grown child's bottom edge, folded onto the parent's face
 * towards the parent's interior. Works at any angle.
 */
function grownGlue(d: Design, c: Connection, P: Panel, C: Panel): ConnGeom {
  const mC = matOf(d, C.id);
  const t = mC.thickness, tP = tOf(d, P.id);
  const g = empty();
  const L = C.w;
  const fh = (c.flap ?? d.joints?.[mC.kind]?.flap ?? autoFlap(mC));
  // square: clear of the walls beside it and the flaps lying on them
  const ends = c.flapSquare ? squareEnds(2 * t) : null;
  const e0 = endAt(c, ends, 0, fh, L), e1 = endAt(c, ends, 1, fh, L), t0 = e0.taper, t1 = e1.taper;
  // (a wall that folds off its neighbour lies beside the base in the flat: its foot's flap starts clear of the base's corner)
  const beside = c.trayId && d.trays[c.trayId]?.net ? t + mC.clearance : 0;
  const f0 = Math.min(Math.max(e0.inset, beside), L / 6), f1 = L - Math.min(Math.max(e1.inset, beside), L / 6);
  const p = (s: number, u: number) => edgePoint(C, 'e0', s, -u);
  const flat = [p(f0, 0), p(f0 + t0, fh), p(f1 - t1, fh), p(f1, 0)];
  g.adds.push({ panelId: C.id, poly: flat });
  const centre = toWorld(P.frame, P.w / 2, P.h / 2, tP / 2);
  const toward = v3dot(v3sub(centre, toWorld(C.frame, 0, 0)), matDir(C.frame)) >= 0 ? 1 : -1;
  g.scores.push({ panelId: C.id, a: p(f0, -t / 2), b: p(f1, -t / 2), toward });
  // on the parent: along the parent edge (from where the child stands on it), from the child's position inwards
  const s0 = c.span && !c.trayId ? Math.min(c.span[0], c.span[1]) : 0;
  const q = (s: number, u: number) => edgePoint(P, c.a.edge, s0 + s, c.offset + u);
  const [z0, z1] = c.dir === 'up' ? [tP, tP + t] : [-t, 0];
  g.flaps3d.push(withFold(t, C, flat, { panelId: P.id, poly: [q(f0, 0), q(f0 + t0, fh), q(f1 - t1, fh), q(f1, 0)], z0, z1 }, P));
  return g;
}

/**
 * A made model's seam (milestone 123): a seam fold is one creased board (no cut-back);
 * a cut seam carries a glue flap (a slit lock is made from it).
 */
function seamGeom(d: Design, c: Connection): ConnGeom | null {
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!A || !B) return null;
  // a hole's wall glued round its rim (milestone 186); a trimmed board glued edge to face where a corner takes no
  // joint (milestone 187): nothing is cut
  if (c.b.edge === FACE) return c.kind === 'glue' ? rimGlue(d, c) : c.kind === 'butt' ? empty() : null;
  const f = seamFit(A, c.a.edge, B, c.b.edge);
  if (!f) return null;
  if (c.kind === 'glue') return seamGlue(d, c, f);
  // a seam fold is one creased board: nothing is cut back (the crease's place takes up the thickness)
  if (c.kind === 'fold' || c.kind === 'butt') return empty();
  // tabs and slots, fingers: an ordinary corner between the two boards (30–150°)
  return connectionGeomOne(d, { ...c, seam: undefined });
}

/** Local coords of a world point (x, y on the plane, z into the material). */
function local3(p: Panel, w: V3): V3 {
  const d = v3sub(w, p.frame.o);
  return [v3dot(d, p.frame.u), v3dot(d, p.frame.v), v3dot(d, matDir(p.frame))];
}

/**
 * Records how a glue flap folds off its own panel (for the fold view). `flat`
 * is the flap as cut (owner-local, base corners first and last, on the score
 * line), lying in the owner's slab; `f` the flap as folded on R. The hinge is
 * the line the flat slab turns about to land on the folded one: along the
 * score line, through the point the two slabs' base mid-lines turn about (half
 * a thickness out from the fold, as for folded nets).
 */
function withFold(t: number, O: Panel, flat: P2[], f: Flap3d, R: Panel): Flap3d {
  const n = flat.length, m = f.poly.length;
  if (n < 3 || m < 3) return f;
  const mid = (a: P2, b: P2): P2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const sa = toWorld(O.frame, flat[0].x, flat[0].y), sb = toWorld(O.frame, flat[n - 1].x, flat[n - 1].y);
  const a = v3norm(v3sub(sb, sa));
  const perp = (v: V3) => v3norm(v3sub(v, v3mul(a, v3dot(v, a))));
  const fb = mid(flat[0], flat[n - 1]), ft = mid(flat[1], flat[n - 2]);
  const X = toWorld(O.frame, fb.x, fb.y, t / 2);
  const nf = perp(v3sub(toWorld(O.frame, ft.x, ft.y, t / 2), X));
  const zc = (f.z0 + f.z1) / 2;
  const gb = mid(f.poly[0], f.poly[m - 1]), gt = mid(f.poly[1], f.poly[m - 2]);
  const Y = toWorld(R.frame, gb.x, gb.y, zc);
  const ng = perp(v3sub(toWorld(R.frame, gt.x, gt.y, zc), Y));
  const th = Math.atan2(v3dot(v3cross(nf, ng), a), v3dot(nf, ng));
  if (!Number.isFinite(th) || Math.abs(th) < 1e-6) return { ...f, owner: O.id, hinge: [local3(O, sa), local3(O, sb)], angle: 0 };
  // pivot P (in the plane across the hinge, from X): rotating X about P by θ lands on Y
  const e1 = nf, e2 = v3cross(a, nf);
  const y1 = v3dot(v3sub(Y, X), e1), y2 = v3dot(v3sub(Y, X), e2);
  const c = Math.cos(th), s = Math.sin(th), det = 2 - 2 * c;
  const p1 = ((1 - c) * y1 - s * y2) / det, p2 = (s * y1 + (1 - c) * y2) / det;
  const P = v3add(X, v3add(v3mul(e1, p1), v3mul(e2, p2)));
  const len = v3len(v3sub(sb, sa)) || 1;
  return { ...f, owner: O.id, hinge: [local3(O, P), local3(O, v3add(P, v3mul(a, len)))], angle: (th * 180) / Math.PI };
}

export type SeamType = 'corner' | 'face' | 'cross' | 'laminate';
export type OpenSeam = { type: SeamType; a: { panelId: string; edge: string }; b: { panelId: string; edge: string }; overlapping: boolean; /** Corner angle (degrees). */ angle?: number };

/** World segment where a seam's panels meet (along its owner edge), or null. */
function seamSegment(d: Design, s: { type: SeamType; a: EdgeRef2; b: EdgeRef2 }): [V3, V3] | null {
  const A = d.panels[s.a.panelId], B = d.panels[s.b.panelId];
  if (!A || !B || s.type === 'cross' || s.type === 'laminate') return null;
  if (s.a.edge === FACE || !findEdge(A, s.a.edge)) return null;
  const f = s.type === 'corner' && s.b.edge !== FACE && findEdge(B, s.b.edge) ? cornerFit(A, s.a.edge, B, s.b.edge, 1e-6, undefined, { tA: tOf(d, A.id), tB: tOf(d, B.id) }) : closingFaceFit(d, A, s.a.edge, B, 1e-6);
  if (!f) return null;
  const [p0, p1] = edgeWorld(A, s.a.edge);
  const L = v3len(v3sub(p1, p0)) || 1;
  const at = (x: number) => v3add(p0, v3mul(v3sub(p1, p0), x / L));
  return [at(f.s0), at(f.s1)];
}
type EdgeRef2 = { panelId: string; edge: string };

/** Do two contact segments describe the same place (mostly within reach of each other)? */
function sameContact(x: [V3, V3], y: [V3, V3], reach: number): boolean {
  const near = (p: V3, q: [V3, V3]) => {
    const d = v3sub(q[1], q[0]);
    const l2 = v3dot(d, d);
    const k = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, v3dot(v3sub(p, q[0]), d) / l2));
    return v3len(v3sub(p, v3add(q[0], v3mul(d, k)))) <= reach;
  };
  let n = 0;
  for (let i = 0; i <= 4; i++) if (near(v3add(x[0], v3mul(v3sub(x[1], x[0]), i / 4)), y)) n++;
  let m = 0;
  for (let i = 0; i <= 4; i++) if (near(v3add(y[0], v3mul(v3sub(y[1], y[0]), i / 4)), x)) m++;
  return n >= 3 || m >= 3;
}

/**
 * Every distinct place two panels meet (ignoring any connection between
 * them), best first: corners, then edges on a face (straight or angled, also
 * an edge up to t inside the other's slab), then crossing panels. Two
 * candidates on the same edge, or touching in the same place, are one seam.
 */
export function seamsBetween(d: Design, A0: Panel, B0: Panel): OpenSeam[] {
  // milestone 183: each board's edges worked out once per search
  return withEdgeMemo(() => seamsBetweenNow(d, A0, B0));
}

function seamsBetweenNow(d: Design, A0: Panel, B0: Panel): OpenSeam[] {
  // milestone 174: a strip's boards meet others only where their bands leave them material (stripTrim.ts)
  const A = stripTrimmed(d, A0), B = stripTrimmed(d, B0);
  const tA = tOf(d, A.id), tB = tOf(d, B.id);
  // a curve's flattened segments are never joined
  const ka = panelEdges(A).map((e) => e.key).filter((k) => !isCurveKey(k)), kb = panelEdges(B).map((e) => e.key).filter((k) => !isCurveKey(k));
  const cand: OpenSeam[] = [];
  // milestone 183: two edges meet at a corner only within a board's thickness or two of each other (each is moved
  // to a face, then must lie on the other's line): pairs whose boxes stand further apart are not tried
  const reach = tA + tB + 1;
  // (and a wall's end reaching past a rigid outside corner stands that much further off: `reachAt`)
  const boxOf = (P: Panel, k: string) => {
    const [p, q] = edgeWorld(P, k);
    const pad = reach / 2 + (reachAt(P, k) ?? 0);
    return [0, 1, 2].map((i) => [Math.min(p[i], q[i]) - pad, Math.max(p[i], q[i]) + pad]);
  };
  const ba = ka.map((k) => boxOf(A, k)), bb = kb.map((k) => boxOf(B, k));
  for (let i = 0; i < ka.length; i++)
    for (let j = 0; j < kb.length; j++) {
      const ea = ka[i], eb = kb[j];
      if (ba[i].some((r, x) => r[0] > bb[j][x][1] || bb[j][x][0] > r[1])) continue;
      const f = cornerFit(A, ea, B, eb, 1, undefined, { tA, tB });
      if (f) cand.push({ type: 'corner', a: { panelId: A.id, edge: ea }, b: { panelId: B.id, edge: eb }, overlapping: true, angle: cornerAngle(f) });
    }
  // an edge on the other's face; at a tray's inside corner the wall reaching across the corner is the one received
  const faceB = kb.map((e) => ({ e, f: faceFit(B, e, A, tA, true, 2, undefined, true, tB) })).filter((x) => x.f);
  const faceA = ka.map((e) => ({ e, f: faceFit(A, e, B, tB, true, 2, undefined, true, tA) })).filter((x) => x.f);
  const preferA = faceA.length && faceB.length && (B.ext?.s || B.ext?.e) && !(A.ext?.s || A.ext?.e);
  const fb = faceB.map((x) => ({ type: 'face' as const, a: { panelId: B.id, edge: x.e }, b: { panelId: A.id, edge: FACE }, overlapping: x.f!.d1 > 1e-6 }));
  const fa = faceA.map((x) => ({ type: 'face' as const, a: { panelId: A.id, edge: x.e }, b: { panelId: B.id, edge: FACE }, overlapping: x.f!.d1 > 1e-6 }));
  cand.push(...(preferA ? [...fa, ...fb] : [...fb, ...fa]));
  // milestone 176: a pin hinge's knuckles never cross a board in half-slots (their outlines are not their bounds)
  if (!A.knuckle && !B.knuckle && crossFit(A, B, tA, tB)) cand.push({ type: 'cross', a: { panelId: A.id, edge: FACE }, b: { panelId: B.id, edge: FACE }, overlapping: true });
  // 7a: two plywood boards crossing at an angle their slots would not share, with nothing else to join them (before:
  // reported as running into each other); every pair joined before is joined as before
  // (not on boards made from a shape's faces: those meet at their faces' edges, joined by the make's own seams)
  else if (!cand.length && !A.knuckle && !B.knuckle && !A.src && !B.src && rigidStock(matOf(d, A.id)) && rigidStock(matOf(d, B.id)) && crossAny(A, B, tA, tB))
    cand.push({ type: 'cross', a: { panelId: A.id, edge: FACE }, b: { panelId: B.id, edge: FACE }, overlapping: true });
  // nothing else joins them: an edge running past the face of a board that stood in from its edge (`standIn`), as a
  // wall kept on its base's edge beside walls changed to tabs and slots
  if (!cand.length) {
    const oA = standIn(d, A.id), oB = standIn(d, B.id);
    if (oA > 0) for (const e of kb) if (faceFit(B, e, A, tA, true, 2, undefined, true, tB, oA)) cand.push({ type: 'face', a: { panelId: B.id, edge: e }, b: { panelId: A.id, edge: FACE }, overlapping: true });
    if (oB > 0) for (const e of ka) if (faceFit(A, e, B, tB, true, 2, undefined, true, tA, oB)) cand.push({ type: 'face', a: { panelId: A.id, edge: e }, b: { panelId: B.id, edge: FACE }, overlapping: true });
  }
  // milestone 173 (E1): two boards lying face to face, glued
  if (!cand.length && laminateFit(d, A, B)) cand.push({ type: 'laminate', a: { panelId: A.id, edge: FACE }, b: { panelId: B.id, edge: FACE }, overlapping: false });
  return dedupeSeams(d, cand, []);
}

/** Keep candidates that use no edge and no place already taken (by an earlier candidate or an existing connection). */
function dedupeSeams(d: Design, cand: OpenSeam[], taken: { type: SeamType; a: EdgeRef2; b: EdgeRef2 }[]): OpenSeam[] {
  const out: OpenSeam[] = [];
  const segs = taken.map((x) => seamSegment(d, x));
  for (const c of cand) {
    const all = [...taken, ...out];
    if (c.type === 'cross' || c.type === 'laminate') {
      if (!all.some((x) => x.type === c.type)) out.push(c);
      continue;
    }
    // the same two edges, or the same place reached from different edges, is one seam
    if (all.some((x) => seamKey(x) === seamKey(c))) continue;
    const seg = seamSegment(d, c);
    const segAll = [...segs, ...out.map((x) => seamSegment(d, x))];
    const t = Math.max(tOf(d, c.a.panelId), tOf(d, c.b.panelId));
    if (seg && segAll.some((x) => x && sameContact(seg, x, 2 * t + 0.05))) continue;
    out.push(c);
  }
  return out;
}

/** How two panels meet, if they do (ignoring any connection between them): the best of `seamsBetween`. */
export function seamBetween(d: Design, A: Panel, B: Panel): OpenSeam | null {
  return seamsBetween(d, A, B)[0] ?? null;
}

/** World boxes of two panels overlap (with a margin): a cheap test before looking for seams. */
function nearEachOther(d: Design, A: Panel, B: Panel): boolean {
  const box = (p: Panel) => {
    const t = tOf(d, p.id);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const e of panelEdges(p))
      for (const z of [0, t]) {
        const w = toWorld(p.frame, e.a.x, e.a.y, z);
        for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], w[k])), (hi[k] = Math.max(hi[k], w[k]));
      }
    return { lo, hi };
  };
  const a = box(A), b = box(B);
  return [0, 1, 2].every((k) => a.lo[k] <= b.hi[k] + 0.5 && b.lo[k] <= a.hi[k] + 0.5);
}

/**
 * Places where panels meet without a connection ("closing seams"). A pair can
 * have several (an L-shaped outline on a face, a wall touching along two
 * edges): a seam is identified by both its edges. Parent and child panels
 * (a grown connection) are joined by that connection alone.
 */
export function findOpenSeams(d: Design, only?: string): OpenSeam[] {
  return withEdgeMemo(() => findOpenSeamsNow(d, only));
}

function findOpenSeamsNow(d: Design, only?: string): OpenSeam[] {
  const out: OpenSeam[] = [];
  // construction guides are never joined (milestone 28)
  const guides = constructionSet(d);
  const ids = d.order.filter((id) => d.panels[id] && !guides.has(id));
  const conns = Object.values(d.connections);
  const covered = closureCovers(d);
  const partOf = movingPartOf(d);
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const A = d.panels[ids[i]], B = d.panels[ids[j]];
      if (only && A.id !== only && B.id !== only) continue;
      const mine = conns.filter((c) => (c.a.panelId === A.id && c.b.panelId === B.id) || (c.a.panelId === B.id && c.b.panelId === A.id));
      if (mine.some((c) => c.grown)) continue;
      // a lid's closure covers its joints with these walls (milestone 67)
      if (covered.has(A.id < B.id ? `${A.id}|${B.id}` : `${B.id}|${A.id}`)) continue;
      // a flat panel placed on a face is a separate part, not joined to it
      if (flatOnHost(d, A.id, B.id)) continue;
      // two boards of a folded made model: the face graph chose every fold and seam between them; a contact found
      // here (an edge on a face at an inside corner, a wall along a hole's rim) is one of those seams seen another
      // way, and a second joint on it lays a flap over the net
      if (d.make?.as === 'fold' && A.src && B.src) continue;
      // a board that turns or slides on another lies against it, and joined to it it would not move
      if (partOf(A.id) !== partOf(B.id)) continue;
      if (!nearEachOther(d, A, B)) continue;
      const found = seamsBetween(d, A, B);
      if (!found.length) continue;
      if (!mine.length) {
        out.push(...found);
        continue;
      }
      out.push(...dedupeSeams(d, found, mine.map((c) => ({ type: seamTypeOf(c), a: c.a, b: c.b }))));
    }
  return out;
}

/** Does connection `c` still describe a way its panels meet (same type and edges)? */
export function seamStillFits(d: Design, c: Connection): boolean {
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!A || !B) return false;
  const type = seamTypeOf(c);
  const key = (r: { panelId: string; edge: string }) => `${r.panelId}:${baseKey(r.edge)}`;
  const have = [key(c.a), key(c.b)].sort().join();
  // findOpenSeams looks from the earlier panel (design order); the joint's a may be the other one, and
  // what seamsBetween finds depends on the order: look both ways, or a seam found one way is removed
  // and found again on every edit (BUGFIX_PLAN B23)
  const [P, Q] = d.order.indexOf(A.id) <= d.order.indexOf(B.id) ? [A, B] : [B, A];
  return [...seamsBetween(d, P, Q), ...seamsBetween(d, Q, P)].some((s) => s.type === type && [key(s.a), key(s.b)].sort().join() === have);
}

/** Key of a seam: its two panels and edges. */
export const seamKey = (s: { a: EdgeRef2; b: EdgeRef2 }) =>
  [`${s.a.panelId}:${baseKey(s.a.edge)}`, `${s.b.panelId}:${baseKey(s.b.edge)}`].sort().join('|');

/** What kind of meeting a closing seam is. */
export function seamTypeOf(c: Pick<Connection, 'kind' | 'b'>): SeamType {
  return c.kind === 'halflap' ? 'cross' : c.kind === 'laminate' ? 'laminate' : c.b.edge !== FACE ? 'corner' : 'face';
}

/** Connection kinds offered for a closing seam. */
export function seamKinds(m: MaterialProfile, type: SeamType, other?: MaterialProfile): ConnectionKind[] {
  if (other && other !== m) {
    const k = pairFilter(seamKinds(m, type), m, other);
    return k.length ? k : ['butt'];
  }
  if (type === 'cross') return ['halflap'];
  // milestone 173: boards face to face are glued over the area they share, whatever they are
  if (type === 'laminate') return ['laminate'];
  const ply = m.kind === 'plywood';
  // corners: tab-and-slot for every material at any corner angle; the default of 4 mm board
  // a slit lock (milestone 68) wherever a glue flap is offered, just after it
  // milestone 154: a gusset (the corner left uncut) on card and corrugated, after the joints that are cut
  // card and corrugated board start with a glue flap (the owner, 26 November and 6 December: `gluesByDefault`)
  const glues = gluesByDefault(m);
  if (type === 'corner') return ply ? ['finger', 'tabslot', 'butt'] : glues ? ['glue', 'lock', 'gusset', 'tabslot', 'slide', 'butt'] : ['tabslot', 'glue', 'lock', 'gusset', 'slide', 'butt'];
  // an edge on a face: tabs and slots where they can be made (a glue flap first on thin board), a slide fit last
  return ply ? ['tabslot', 'slide', 'butt'] : glues ? ['glue', 'tabslot', 'lock', 'slide', 'butt'] : ['tabslot', 'glue', 'lock', 'slide', 'butt'];
}

/**
 * A slit lock (milestone 68, PACKAGING_PLAN.md §8.1) from a glue flap's
 * geometry: on each flap's far edge one tongue (two on a flap 60 mm or more),
 * a neck as wide as its slit and a head a little wider each side, so it
 * flexes through and stays; in the other panel, where the folded flap's far
 * edge lies, a slit (card: one cut line, the kerf is the gap) or a slot
 * (corrugated: as thick as the flap and the clearance).
 */
/** The affine map taking triangle (a, b, c) onto (a2, b2, c2), or null when the first is degenerate. */
export function affine2(a: P2, b: P2, c: P2, a2: P2, b2: P2, c2: P2): ((q: P2) => P2) | null {
  const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
  if (Math.abs(det) < 1e-12) return null;
  return (q) => {
    const u = ((q.x - a.x) * (c.y - a.y) - (c.x - a.x) * (q.y - a.y)) / det;
    const v = ((b.x - a.x) * (q.y - a.y) - (q.x - a.x) * (b.y - a.y)) / det;
    return { x: a2.x + (b2.x - a2.x) * u + (c2.x - a2.x) * v, y: a2.y + (b2.y - a2.y) * u + (c2.y - a2.y) * v };
  };
}

function slitLock(d: Design, c: Connection, glue: ConnGeom): ConnGeom {
  const g: ConnGeom = { ...glue, adds: [...glue.adds], holes: [...glue.holes], lines: [...(glue.lines ?? [])], flaps3d: [...glue.flaps3d], throughLiner: [...(glue.throughLiner ?? [])], linesOnLiner: [...(glue.linesOnLiner ?? [])] };
  const flaps = glue.flaps3d;
  glue.adds.forEach((a, i) => {
    const f = flaps[i];
    if (!f || a.poly.length !== 4 || f.poly.length !== 4) return;
    const mO = matOf(d, a.panelId), mR = matOf(d, f.panelId);
    const [n0, A1, A2, n3] = a.poly, [, F1, F2] = f.poly;
    const L = Math.hypot(A2.x - A1.x, A2.y - A1.y);
    if (L < 6) return;
    const ux = (A2.x - A1.x) / L, uy = (A2.y - A1.y) / L;
    // outwards: square to the flap's far edge, away from its fold (the fold's middle need not lie under the edge's)
    const out = (A1.x + A2.x - n0.x - n3.x) * -uy + (A1.y + A2.y - n0.y - n3.y) * ux < 0 ? -1 : 1, ox = -uy * out, oy = ux * out;
    const card = mO.kind === 'card';
    // a flap on a fold-over's liner (5 December 2026): its tongues go through the liner, the pocket and the wall
    const layers = f.z0 > 1e-9 ? f.z0 : mR.thickness;
    const onLiner = f.z0 > mR.thickness + 1e-6;
    // on card, pacxio's tray_lock: an arrow tongue 8 long, shoulders 1.5 at 0.6 of it, its neck from the flap's base, through a slot
    const k = lockTongue(Math.hypot(n3.x - n0.x, n3.y - n0.y), mO.thickness);
    const neck = card ? Math.min(k.neck, L - 2 * k.hook - 1) : Math.min(14, 0.35 * L), barb = card ? k.hook : 3, depth = card ? k.len : layers + 4;
    if (neck < 3) return;
    const at = (f0: number, along: number, out: number) => ({ x: A1.x + ux * (f0 * L + along) + ox * out, y: A1.y + uy * (f0 * L + along) + oy * out });
    const FL = Math.hypot(F2.x - F1.x, F2.y - F1.y) || 1;
    const fx = (F2.x - F1.x) / FL, fy = (F2.y - F1.y) / FL;
    // the flap as cut onto the flap as folded: its tongues fold with it (they were cut but never drawn in 3D)
    const fold = affine2(n0, A1, n3, f.poly[0], F1, f.poly[3]);
    for (const f0 of L >= 60 ? [0.25, 0.75] : [0.5]) {
      const tongue = card
        ? [at(f0, -neck / 2, -0.01), at(f0, neck / 2, -0.01), at(f0, neck / 2 + barb, depth * k.at), at(f0, neck / 2, depth), at(f0, -neck / 2, depth), at(f0, -neck / 2 - barb, depth * k.at)]
        : [at(f0, -neck / 2, -0.01), at(f0, neck / 2, -0.01), at(f0, neck / 2 + barb, depth * 0.45), at(f0, neck * 0.35, depth), at(f0, -neck * 0.35, depth), at(f0, -neck / 2 - barb, depth * 0.45)];
      g.adds.push({ panelId: a.panelId, poly: tongue });
      if (fold) g.flaps3d.push({ ...f, poly: tongue.map(fold) });
      // where the folded flap's far edge lies on the other panel
      const cx = F1.x + (F2.x - F1.x) * f0, cy = F1.y + (F2.y - F1.y) * f0;
      const half = card ? (neck + LOCK.clearance) / 2 : (neck + mR.clearance) / 2;
      {
        // a slot as thick as the tongue goes through (pacxio's 2t + 0.5 on card)
        const w = card ? k.slotW / 2 : (mO.thickness + mR.clearance) / 2, nx = -fy, ny = fx;
        const slot = { panelId: f.panelId, poly: [-1, 1, 1, -1].map((q, j) => ({ x: cx + fx * half * q + nx * w * (j < 2 ? -1 : 1), y: cy + fy * half * q + ny * w * (j < 2 ? -1 : 1) })) };
        g.holes.push(slot);
        if (onLiner) g.throughLiner!.push(slot);
      }
    }
  });
  if (!g.lines?.length) delete g.lines;
  if (!g.throughLiner?.length) delete g.throughLiner;
  if (!g.linesOnLiner?.length) delete g.linesOnLiner;
  return g;
}
