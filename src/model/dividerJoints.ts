// Divider joints that do not clash (DIVIDER_JOINTS_PLAN.md). A divider's foot and ends are planned before their
// joints are laid out: the stretches of each edge another board, a flap or a slot blocks are found first, and glue
// flaps and tabs go only on the clear stretches between them.
//
// - Foot (the divider's bottom edge on its base): the boards standing on the base (walls, other dividers, corner
//   bands) and the flaps lying on it or standing on it (a tray's corner flaps) block the strip a foot flap would
//   fold onto; the flap folds to the side with more room, and is split into one flap per clear stretch, each with
//   45° ends, so two flaps that meet at a crossing or a T meet on the diagonal (mitred), and a half-lap's slot stays
//   open. Tabs keep a web clear of every board that crosses the divider, so two dividers' slots never merge.
// - Ends (on a wall or another divider): a tray's corner flap on that face is stood on (the divider is cut back by
//   the flap's thickness, its end flap glued on the corner flap); an end flap starts a thickness and a clearance up
//   from the bottom, clear of the flaps that lie on the base there.
// - Crossed dividers on card and corrugated are glued at their ends only by default (`DesignJoints.dividerFeet`):
//   the half-lap slots hold them upright.
import type { Connection, Design, MaterialProfile, Notch, P2, Panel, V3 } from './types';
import { dividersOn, footprints, isDivider } from './dividers';
import { autoFlap, connectionGeom, edgePoint, hull, offsetConvex } from './seams';
import { FACE, findEdge, segInward, segLength, sketchRing } from './edges';
import { edgeWorld, matDir, toLocal, toWorld } from './frame';
import { matOf, minWeb, tOf } from './materials';
import { LOCK, lockFlapDepth } from './cartonRules';
import { v3add, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';

/** Why a divider's joint is laid out with less than it asked for: shown on its joint card. */
export type DividerNote = 'endsOnly' | 'noRoom' | 'cornerFlap';

/** The joint of a divider's foot (`foot`) or one of its ends, as owner edge and receiver. Null for any other joint. */
export type DividerRole = { O: Panel; edge: string; R: Panel; base: Panel; foot: boolean };

export function dividerRole(d: Design, c: Connection): DividerRole | null {
  if (c.grown || c.b.edge !== FACE || c.seam || c.bandEnd || c.wing) return null;
  const O = d.panels[c.a.panelId], R = d.panels[c.b.panelId];
  if (!isDivider(O) || !R || !O.place.host) return null;
  const base = d.panels[O.place.host];
  if (!base || !findEdge(O, c.a.edge)) return null;
  return { O, edge: c.a.edge, R, base, foot: R.id === base.id };
}

/** The smallest flap depth worth gluing (mm). */
const MIN_FLAP = 4;

/** Glued dividers that cross another are glued at their ends only (the default on card and corrugated), unless the design glues their feet too. */
export function feetGlued(d: Design, O: Panel): boolean {
  const m = matOf(d, O.id);
  if (m.kind !== 'card' && m.kind !== 'corrugated') return true;
  if (d.joints?.[m.kind]?.dividerFeet === 'glue') return true;
  return !crossesAnother(d, O.id);
}

/** Does a divider cross another (a half-lap between them)? */
export function crossesAnother(d: Design, id: string): boolean {
  return Object.values(d.connections).some((c) => c.kind === 'halflap' && (c.a.panelId === id || c.b.panelId === id));
}

// ---------------------------------------------------------------------------
// the base's plane, seen from a divider's foot

type Axes = { P0: P2; a: P2; n: P2; L: number; tO: number };

/** A divider's foot edge on its base, base-local: its start, its direction, the direction into its material. */
function footAxes(d: Design, O: Panel, edge: string, base: Panel): Axes | null {
  const e = findEdge(O, edge);
  if (!e) return null;
  const [w0, w1] = edgeWorld(O, edge);
  const P0 = toLocal(base.frame, w0), P1 = toLocal(base.frame, w1);
  const L = Math.hypot(P1.x - P0.x, P1.y - P0.y);
  if (L < 1e-6) return null;
  const a = { x: (P1.x - P0.x) / L, y: (P1.y - P0.y) / L };
  const md = matDir(O.frame);
  const n0 = { x: v3dot(md, base.frame.u), y: v3dot(md, base.frame.v) };
  const k = n0.x * a.x + n0.y * a.y;
  const nx = n0.x - a.x * k, ny = n0.y - a.y * k, nl = Math.hypot(nx, ny);
  if (nl < 1e-6) return null;
  // the edge's own length (s along it): its projection is as long for a divider standing square on its base
  return { P0, a, n: { x: nx / nl, y: ny / nl }, L: segLength(e), tO: tOf(d, O.id) };
}

const sw = (x: Axes, q: P2) => ({ s: (q.x - x.P0.x) * x.a.x + (q.y - x.P0.y) * x.a.y, w: (q.x - x.P0.x) * x.n.x + (q.y - x.P0.y) * x.n.y });

/** Clip a polygon (in s, w) to lo ≤ w ≤ hi; the s range of what is left, or null. */
function sRange(pts: { s: number; w: number }[], lo: number, hi: number): [number, number] | null {
  let poly = pts;
  for (const [f, keep] of [
    [(q: { s: number; w: number }) => q.w - lo, 1],
    [(q: { s: number; w: number }) => hi - q.w, 1],
  ] as const) {
    void keep;
    const out: { s: number; w: number }[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const fp = f(p), fq = f(q);
      if (fp >= 0) out.push(p);
      if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
        const t = fp / (fp - fq);
        out.push({ s: p.s + (q.s - p.s) * t, w: p.w + (q.w - p.w) * t });
      }
    }
    poly = out;
    if (!poly.length) return null;
  }
  const ss = poly.map((q) => q.s);
  return [Math.min(...ss), Math.max(...ss)];
}

/** A convex polygon counter-clockwise (offsetConvex grows a CCW one). */
function ccw(poly: P2[]): P2[] {
  const h = hull(poly);
  return h.length >= 3 ? h : poly;
}

type Obstacle = { poly: P2[]; grow: number; id: string; flap?: boolean; /** How high a flap reaches above the divider's foot. */ top?: number; /** A board the divider's end is joined to. */ end?: boolean };

/** Flaps of joints that are not a divider's, as their 3D corners (world). */
function otherFlaps(d: Design, near: Set<string>): { owner: string; on: string; inPlane: boolean; z: [number, number]; poly: P2[]; corners: V3[] }[] {
  const out: { owner: string; on: string; inPlane: boolean; z: [number, number]; poly: P2[]; corners: V3[] }[] = [];
  for (const c of Object.values(d.connections)) {
    // (a bottom of flaps lies under a divider as a glued foot does)
    if (c.kind === 'halflap' || (c.kind === 'closure' && !c.geom?.floor)) continue;
    if (isDivider(d.panels[c.a.panelId]) || isDivider(d.panels[c.b.panelId])) continue;
    if (!near.has(c.a.panelId) && !near.has(c.b.panelId)) continue;
    const g = connectionGeom(d, c);
    for (const f of g?.flaps3d ?? []) {
      const fr = f.frame ?? d.panels[f.panelId]?.frame;
      if (!fr || f.poly.length < 3) continue;
      const corners: V3[] = [];
      for (const q of f.poly) for (const z of [f.z0, f.z1]) corners.push(toWorld(fr, q.x, q.y, z));
      out.push({ owner: f.owner ?? c.a.panelId, on: f.panelId, inPlane: !f.frame, z: [f.z0, f.z1], poly: f.poly, corners });
    }
  }
  return out;
}

/** The boards a divider crosses in half-slots that lean on its base (`footprints` has only the upright ones). */
function leaningAcross(d: Design, O: Panel, base: Panel): string[] {
  const up = matDir(base.frame);
  return Object.values(d.connections)
    .filter((c) => c.kind === 'halflap' && (c.a.panelId === O.id || c.b.panelId === O.id))
    .map((c) => (c.a.panelId === O.id ? c.b.panelId : c.a.panelId))
    .filter((id) => d.panels[id] && Math.abs(v3dot(d.panels[id].frame.v, up)) < 0.999);
}

/**
 * Where a leaning board passes a divider's foot, base-local: its thickness from the base's top down, along its lean,
 * as far as a tab reaches. The two slide together that way, so a tab there would close the slot's mouth.
 */
function leanPath(d: Design, P: Panel, base: Panel): P2[] {
  const reach = (2 * tOf(d, base.id)) / Math.max(0.2, Math.abs(v3dot(P.frame.v, matDir(base.frame))));
  const pts: P2[] = [];
  for (const x of [0, P.w]) for (const y of [0, -reach]) for (const z of [0, tOf(d, P.id)]) pts.push(toLocal(base.frame, v3add(toWorld(P.frame, x, y, 0), v3mul(matDir(P.frame), z))));
  return ccw(pts);
}

/** What stands on or lies on a divider's base round it, base-local, each with how far to keep clear of it. */
function footObstacles(d: Design, O: Panel, edge: string, base: Panel, x: Axes): Obstacle[] {
  const cl = matOf(d, base.id).clearance, tO = x.tO;
  // boards its own ends are joined to: its end flaps lie on their faces there
  const ends = new Set<string>();
  for (const c of Object.values(d.connections)) if (c.a.panelId === O.id && c.a.edge !== edge && c.kind !== 'halflap') ends.add(c.b.panelId);
  const out: Obstacle[] = [];
  const feet = footprints(d, base.id, new Set(dividersOn(d, base.id)), O.id);
  for (const f of feet) out.push({ poly: ccw(f.quad), grow: cl + (ends.has(f.id) ? tO : 0), id: f.id, end: ends.has(f.id) });
  // a leaning board it crosses in half-slots (7a) is no footprint: its slot's mouth is kept open all the same
  for (const id of leaningAcross(d, O, base)) out.push({ poly: leanPath(d, d.panels[id], base), grow: cl, id });
  // flaps on the base, or standing on it (a tray's corner flaps), that are not a divider's
  const near = new Set([base.id, ...feet.map((f) => f.id)]);
  const [w0] = edgeWorld(O, edge);
  const inw = segInward(findEdge(O, edge)!);
  const up = v3norm(v3add(v3mul(O.frame.u, inw.x), v3mul(O.frame.v, inw.y)));
  for (const f of otherFlaps(d, near)) {
    const hs = f.corners.map((w) => v3dot(v3sub(w, w0), up));
    if (Math.min(...hs) > tO + 0.3 || Math.max(...hs) < 0.05) continue;
    const poly = ccw(f.corners.map((w) => toLocal(base.frame, w)));
    if (poly.length >= 3) out.push({ poly, grow: cl + tO, id: f.owner, flap: true, top: Math.max(...hs) });
  }
  // past the base's outline
  const ring = sketchRing(base).map((e) => e.a);
  let area = 0;
  for (let i = 0; i < ring.length; i++) area += ring[i].x * ring[(i + 1) % ring.length].y - ring[(i + 1) % ring.length].x * ring[i].y;
  const sgn = area >= 0 ? 1 : -1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 1e-6) continue;
    const o = { x: (sgn * (b.y - a.y)) / l, y: (sgn * -(b.x - a.x)) / l };
    const D = 60;
    out.push({ poly: ccw([a, b, { x: b.x + o.x * D, y: b.y + o.y * D }, { x: a.x + o.x * D, y: a.y + o.y * D }]), grow: 0, id: '' });
  }
  return out;
}

/** The stretches of [S0, S1] the obstacles block within lo ≤ w ≤ hi, merged, in order. */
function blocked(x: Axes, obs: Obstacle[], lo: number, hi: number, S0: number, S1: number, extra = 0): [number, number][] {
  const r: [number, number][] = [];
  for (const o of obs) {
    const poly = o.grow + extra > 0 ? offsetConvex(o.poly, o.grow + extra) : o.poly;
    const rg = sRange(poly.map((q) => sw(x, q)), lo, hi);
    if (!rg) continue;
    const a = Math.max(S0, rg[0]), b = Math.min(S1, rg[1]);
    if (b > a - 1e-9) r.push([a, b]);
  }
  r.sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  for (const [a, b] of r) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1e-9) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** [S0, S1] less the blocked stretches, keeping stretches at least `min` long. */
function clearRuns(S0: number, S1: number, block: [number, number][], min: number): [number, number][] {
  const out: [number, number][] = [];
  let cur = S0;
  for (const [a, b] of block) {
    if (a - cur >= min) out.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (S1 - cur >= min) out.push([cur, S1]);
  return out;
}

const total = (runs: [number, number][]) => runs.reduce((s, [a, b]) => s + b - a, 0);

/** The side a divider's foot flap folds to (1: its material side), how deep, and the clear stretches it is laid on. */
export type FootFlaps = { sign: 1 | -1; fh: number; runs: [number, number][]; note?: DividerNote };

/** A joint's kind as stored (a slit lock is laid out as a glue flap, handed here as one). */
const kindOf = (d: Design, c: Connection) => d.connections[c.id]?.kind ?? c.kind;

/** A divider flap's depth: a slit lock's on card is a locking corner's (`slitLock`, as the layout makes it). */
function flapDepth(d: Design, c: Connection | undefined, m: MaterialProfile, R: Panel): number {
  const lockCard = !!c && kindOf(d, c) === 'lock' && m.kind === 'card';
  return c?.flap ?? d.joints?.[m.kind]?.flap ?? (lockCard ? lockFlapDepth(Math.min(R.w, R.h)) : autoFlap(m));
}

/** How far a slit lock's tongues reach past its flap's far edge (0: no tongues). */
function tongue(d: Design, c: Connection | undefined, m: MaterialProfile, R: Panel): number {
  if (!c || kindOf(d, c) !== 'lock') return 0;
  return m.kind === 'card' ? LOCK.len : tOf(d, R.id) + 4;
}

/** The side and depth of a divider's foot flaps, from the boards and flaps round it (other dividers' flaps left out). */
function footSide(d: Design, O: Panel, edge: string, base: Panel, x: Axes, obs: Obstacle[], fh0: number, S0: number, S1: number, ext = 0): FootFlaps {
  const tO = x.tO;
  // toward the base's middle when both sides have the same room
  const cb = toLocal(base.frame, toWorld(base.frame, base.w / 2, base.h / 2));
  const toward: 1 | -1 = sw(x, cb).w >= 0 ? 1 : -1;
  const levels = [fh0, ...(fh0 * 0.6 >= MIN_FLAP ? [fh0 * 0.6] : []), ...(fh0 > MIN_FLAP && fh0 * 0.6 > MIN_FLAP ? [MIN_FLAP] : [])];
  let best: FootFlaps | null = null;
  for (const fh of levels) {
    let lvl: FootFlaps | null = null;
    for (const sign of [toward, (-toward) as 1 | -1]) {
      const [lo, hi] = sign > 0 ? [tO, tO + fh + ext] : [-fh - ext, 0];
      const runs = clearRuns(S0, S1, blocked(x, obs, lo, hi, S0, S1), 2 * Math.min(fh, MIN_FLAP));
      if (!lvl || total(runs) > total(lvl.runs) + 1) lvl = { sign, fh, runs };
    }
    if (lvl && (!best || total(lvl.runs) > total(best.runs) + 1)) best = lvl;
    if (best && total(best.runs) >= 0.5 * (S1 - S0)) break;
  }
  return best ?? { sign: toward, fh: fh0, runs: [] };
}

// Each divider's flaps are planned in the order the dividers were made: a later one keeps clear of the flaps of the
// ones before it (two neighbours do not fold into the same gap), except where two meet square (their flaps meet on
// the diagonal). Worked out once per solve (`resetDividerPlans`).
const PLANS = new WeakMap<Design, Map<string, unknown>>();
/** Forget the plans worked out for a design (its boards may have moved): `solve` calls it before laying out joints. */
export function resetDividerPlans(d: Design) {
  PLANS.delete(d);
}
function memo<T>(d: Design, key: string, f: () => T): T {
  let m = PLANS.get(d);
  if (!m) PLANS.set(d, (m = new Map()));
  if (m.has(key)) return m.get(key) as T;
  // a guard while it is worked out (a plan never needs its own)
  m.set(key, null);
  const v = f();
  m.set(key, v);
  return v;
}

const isSquare = (x: Axes, y: Axes) => Math.abs(x.a.x * y.a.x + x.a.y * y.a.y) < 0.05;

/** The side and depth of a divider's foot flaps (null: it has none), planned along its whole foot. */
function footPlan(d: Design, id: string): { sign: 1 | -1; fh: number; strip: P2[] } | null {
  return memo(d, `foot:${id}`, () => {
    const O = d.panels[id];
    const c = footJoint(d, id);
    // a slit lock is a glue flap with tongues: planned as one
    if (!isDivider(O) || !c || (c.kind !== 'glue' && c.kind !== 'lock') || !feetGlued(d, O)) return null;
    const role = dividerRole(d, c);
    const x = role && footAxes(d, O, role.edge, role.base);
    if (!role || !x) return null;
    const obs = [...footObstacles(d, O, role.edge, role.base, x), ...earlierFootFlaps(d, O, role.base, x)];
    const m = matOf(d, id), ext = tongue(d, c, m, role.base);
    const side = footSide(d, O, role.edge, role.base, x, obs, flapDepth(d, c, m, role.base), 0, x.L, ext);
    // its tongues too, for a slit lock
    const [lo, hi] = side.sign > 0 ? [0, x.tO + side.fh + ext] : [-side.fh - ext, x.tO];
    const q = (s: number, w: number) => ({ x: x.P0.x + x.a.x * s + x.n.x * w, y: x.P0.y + x.a.y * s + x.n.y * w });
    return { sign: side.sign, fh: side.fh, strip: ccw([q(0, lo), q(x.L, lo), q(x.L, hi), q(0, hi)]) };
  });
}

/** The foot flaps of the dividers on the base made before this one, except one it meets square: their whole strips. */
function earlierFootFlaps(d: Design, O: Panel, base: Panel, x: Axes): Obstacle[] {
  const cl = matOf(d, base.id).clearance;
  const joined = new Set(joinedDividers(d, O.id));
  const out: Obstacle[] = [];
  for (const other of dividersOn(d, base.id)) {
    if (other === O.id) break;
    const P = d.panels[other];
    const pc = footJoint(d, other);
    const px = pc && footAxes(d, P, pc.a.edge, base);
    if (!px || (joined.has(other) && isSquare(x, px))) continue;
    const plan = footPlan(d, other);
    if (plan) out.push({ poly: plan.strip, grow: cl, id: other, flap: true });
  }
  return out;
}

/** A divider's foot glue flaps: their side, depth and the clear stretches of [S0, S1] they are laid on. */
export function footFlaps(d: Design, c: Connection, role: DividerRole, S0: number, S1: number): FootFlaps {
  const { O, edge, base } = role;
  const m = matOf(d, O.id);
  const fh0 = flapDepth(d, c, m, base), ext = tongue(d, c, m, base);
  if (!feetGlued(d, O)) return { sign: 1, fh: fh0, runs: [], note: 'endsOnly' };
  const x = footAxes(d, O, edge, base);
  const plan = footPlan(d, O.id);
  if (!x || !plan) return { sign: 1, fh: fh0, runs: [[S0, S1]] };
  const obs = [...footObstacles(d, O, edge, base, x), ...earlierFootFlaps(d, O, base, x)];
  const [lo, hi] = plan.sign > 0 ? [x.tO, x.tO + plan.fh + ext] : [-plan.fh - ext, 0];
  const runs = clearRuns(S0, S1, blocked(x, obs, lo, hi, S0, S1), 2 * Math.min(plan.fh, MIN_FLAP));
  return { sign: plan.sign, fh: plan.fh, runs, ...(runs.length ? {} : { note: 'noRoom' as const }) };
}

/** A divider's tabs: the stretches of [S0, S1] clear of every board that crosses it (a web between their slots). */
export function footTabRuns(d: Design, role: DividerRole, S0: number, S1: number): [number, number][] {
  const { O, edge, base } = role;
  const x = footAxes(d, O, edge, base);
  if (!x) return [[S0, S1]];
  const web = minWeb(matOf(d, base.id));
  // the boards it crosses or that end on it (the boards at its own ends already start and end its tabs)
  const obs = footObstacles(d, O, edge, base, x).filter((o) => o.id && !o.flap && !o.end);
  const block = [...blocked(x, obs, 0, x.tO, S0, S1, web), ...footRelief(d, role, S0, S1).map((r): [number, number] => [r.s0 - web, r.s1 + web])].sort((p, q) => p[0] - q[0]);
  return clearRuns(S0, S1, block, 3 * Math.max(3, x.tO));
}

/**
 * Where a flap lies flat on the base under a divider's own board (a wall's foot flap, glued on the base along the
 * wall, where the divider's end stands): the stretches of its foot edge to cut up over it, and how deep from the
 * edge (the flap's top and a clearance), merged. The divider stands on the base beside the flap and over it.
 */
export function footRelief(d: Design, role: DividerRole, S0: number, S1: number): Notch[] {
  const { O, edge, base } = role;
  const x = footAxes(d, O, edge, base);
  if (!x) return [];
  const cl = matOf(d, base.id).clearance;
  const [w0] = edgeWorld(O, edge);
  const inw = segInward(findEdge(O, edge)!);
  const up = v3norm(v3add(v3mul(O.frame.u, inw.x), v3mul(O.frame.v, inw.y)));
  const feet = footprints(d, base.id, new Set(dividersOn(d, base.id)), O.id);
  const near = new Set([base.id, ...feet.map((f) => f.id)]);
  const out: Notch[] = [];
  for (const f of otherFlaps(d, near)) {
    const hs = f.corners.map((w) => v3dot(v3sub(w, w0), up));
    const lo = Math.min(...hs), hi = Math.max(...hs), t = f.z[1] - f.z[0];
    // lying on the base: as thin as the flap, at the base's top (the foot edge reaches the base's far face at most)
    if (hi - lo > 2 * t + 0.2 || hi < 0.05 || lo > tOf(d, base.id) + 0.5) continue;
    const poly = offsetConvex(ccw(f.corners.map((w) => toLocal(base.frame, w))), cl);
    const rg = sRange(poly.map((q) => sw(x, q)), 0, x.tO);
    if (!rg) continue;
    const a = Math.max(S0, rg[0]), b = Math.min(S1, rg[1]);
    if (b > a + 1e-6) out.push({ s0: a, s1: b, depth: hi + cl });
  }
  return out.sort((p, q) => p.s0 - q.s0);
}

/** Dividers a divider is joined to (crossed, or ending on one another). */
function joinedDividers(d: Design, id: string): string[] {
  const out = new Set<string>();
  for (const c of Object.values(d.connections)) {
    const o = c.a.panelId === id ? c.b.panelId : c.b.panelId === id ? c.a.panelId : null;
    if (o && isDivider(d.panels[o])) out.add(o);
  }
  return [...out];
}

/** A divider's joint with its base. */
export function footJoint(d: Design, id: string): Connection | undefined {
  const host = d.panels[id]?.place?.host;
  return Object.values(d.connections).find((c) => c.a.panelId === id && c.b.panelId === host && c.b.edge === FACE);
}

// ---------------------------------------------------------------------------
// a divider's end on a face

/** How a divider's end meets its board: cut back further (`extra`) to stand on a corner flap there, and the stretch of its end flap kept clear at the bottom. */
export type EndPlan = { extra: number; covered: boolean; relief: [number, number] | null; sign?: 1 | -1; fh?: number; note?: DividerNote };

export function endPlan(d: Design, c: Connection, role: DividerRole, fit: { s0: number; s1: number; d1: number; zE: number; k: number }): EndPlan {
  const { O, edge, R } = role;
  const tO = tOf(d, O.id), tR = tOf(d, R.id);
  const cl = Math.max(matOf(d, O.id).clearance, matOf(d, R.id).clearance);
  const e = findEdge(O, edge)!;
  const L = segLength(e);
  // the end's contact on the receiver's face, receiver-local: along the edge (s) and across its slab (z)
  const E = (s: number, z: number) => toLocal(R.frame, toWorld(O.frame, edgePoint(O, edge, s, fit.d1).x, edgePoint(O, edge, s, fit.d1).y, z));
  const E0 = E(0, 0), Es = E(L, 0), Ez = E(0, 1);
  const a = { x: (Es.x - E0.x) / L, y: (Es.y - E0.y) / L };
  const nz = { x: Ez.x - E0.x, y: Ez.y - E0.y };
  let extra = 0, covered = false;
  for (const f of otherFlaps(d, new Set([R.id]))) {
    if (f.on !== R.id || !f.inPlane) continue;
    // on the face the end stands against
    const onFace = fit.zE + fit.k * fit.d1 < tR / 2 ? f.z[1] <= 1e-6 : f.z[0] >= tR - 1e-6;
    if (!onFace) continue;
    const pts = f.poly.map((q) => {
      const dx = q.x - E0.x, dy = q.y - E0.y;
      // s along the edge; z across the end's slab (nz is a unit step through the board)
      const z = (dx * nz.x + dy * nz.y) / (nz.x * nz.x + nz.y * nz.y);
      return { s: dx * a.x + dy * a.y, w: z };
    });
    const rg = sRange(pts, -cl, tO + cl);
    if (!rg || rg[1] < fit.s0 + 1e-6 || rg[0] > fit.s1 - 1e-6) continue;
    extra = Math.max(extra, f.z[1] - f.z[0] + cl);
    covered = true;
  }
  // its end flap clear of the flaps on the base: up a thickness and a clearance from its foot
  const bottom = e.a.y <= e.b.y ? 0 : L;
  const r = tO + cl;
  const relief: [number, number] = bottom === 0 ? [0, r] : [L - r, L];
  const side = memo(d, `end:${c.id}`, () => endSide(d, c, role, bottom, fit.d1 + extra, cl, covered));
  const { quad: _q, ...rest } = side ?? {};
  void _q;
  return { extra, covered, relief, ...rest };
}

/**
 * The side a divider's end flap folds to, and how deep: to the side with room for it on the face it is glued to (the
 * boards standing beside it there, a neighbour 7 mm away, the wall round a corner), towards the receiver's middle
 * when both have; in a gap too narrow for a whole flap, half of it (a neighbour's flap may fold into it too).
 */
function endSide(d: Design, c: Connection, role: DividerRole, bottom: number, depth: number, cl: number, onFlap: boolean): EndSide {
  const { O, edge, R, base } = role;
  const foot = footJoint(d, O.id)?.a.edge ?? 'e0';
  const x = findEdge(O, foot) ? footAxes(d, O, foot, base) : null;
  if (!x) return {};
  const tO = x.tO;
  // in the base's plane: the end flap lies on the receiver's face (along `r`), a thickness deep off it towards the
  // divider (`q`), from where the divider's face meets it
  const pt = (dd: number, z: number) => {
    const lp = edgePoint(O, edge, bottom, dd);
    return toLocal(base.frame, toWorld(O.frame, lp.x, lp.y, z));
  };
  const md = matDir(O.frame), nR = matDir(R.frame);
  const al = v3sub(md, v3mul(nR, v3dot(md, nR)));
  const rl = Math.hypot(v3dot(al, base.frame.u), v3dot(al, base.frame.v));
  if (rl < 1e-6) return {};
  const r = { x: v3dot(al, base.frame.u) / rl, y: v3dot(al, base.frame.v) / rl };
  const p0 = pt(depth, 0), p1 = pt(depth + 1, 0);
  const di = { x: p1.x - p0.x, y: p1.y - p0.y };
  const k = di.x * r.x + di.y * r.y;
  const ql = Math.hypot(di.x - r.x * k, di.y - r.y * k) || 1;
  const q = { x: (di.x - r.x * k) / ql, y: (di.y - r.y * k) / ql };
  // a corner flap it stands on lies under its end flap; any other is in the way
  // (the receiver's own footprint is not in the way; its corner flap on the next wall is; a flap lying on the floor,
  // a bottom's or a wall's glued foot, ends below where the end flap starts)
  const obs = [...footObstacles(d, O, foot, base, x).filter((o) => !(o.id === R.id && !o.flap) && !(o.flap && (onFlap || o.top! <= tO + cl + 1e-6))), ...earlierEndFlaps(d, O, R, cl)];
  const room = (sign: 1 | -1) => {
    const P = pt(depth, sign > 0 ? tO : 0);
    let best = Infinity;
    for (const o of obs) {
      const poly = offsetConvex(o.poly, o.id ? cl : 0);
      // along the face away from the divider (s), off the face towards it (w)
      const rg = sRange(
        poly.map((c) => ({ s: sign * ((c.x - P.x) * r.x + (c.y - P.y) * r.y), w: (c.x - P.x) * q.x + (c.y - P.y) * q.y })),
        0,
        tO,
      );
      if (!rg || rg[1] <= 1e-6) continue;
      best = Math.min(best, Math.max(0, rg[0]));
    }
    return best;
  };
  const m = matOf(d, O.id);
  const fh = flapDepth(d, c, m, R), ext = tongue(d, c, m, R);
  // where the flap lies, base-local (for the dividers after this one), a slit lock's tongues with it
  const quad = (sign: 1 | -1, fh: number) => {
    const h = fh + ext;
    const P = pt(depth, sign > 0 ? tO : 0);
    const at = (u: number, w: number) => ({ x: P.x + r.x * sign * u + q.x * w, y: P.y + r.y * sign * u + q.y * w });
    return ccw([at(0, 0), at(h, 0), at(h, tO), at(0, tO)]);
  };
  const cR = toLocal(base.frame, toWorld(R.frame, R.w / 2, R.h / 2));
  const toward: 1 | -1 = sw(x, cR).w >= 0 ? 1 : -1;
  const sides = [toward, (-toward) as 1 | -1].map((sign) => ({ sign, room: room(sign) }));
  const whole = sides.find((sd) => sd.room >= fh + ext);
  if (whole) return { sign: whole.sign, fh, quad: quad(whole.sign, fh) };
  const most = sides[0].room >= sides[1].room ? sides[0] : sides[1];
  const half = (most.room - cl) / 2 - ext;
  if (half >= MIN_FLAP) return { sign: most.sign, fh: half, quad: quad(most.sign, half) };
  return { sign: most.sign, fh, note: 'noRoom' };
}

type EndSide = { sign?: 1 | -1; fh?: number; note?: DividerNote; quad?: P2[] };

/** The end flaps on `R` of the dividers made before this one, base-local. */
function earlierEndFlaps(d: Design, O: Panel, R: Panel, cl: number): Obstacle[] {
  const out: Obstacle[] = [];
  const base = O.place?.host;
  if (!base) return out;
  for (const other of dividersOn(d, base)) {
    if (other === O.id) break;
    for (const c of Object.values(d.connections)) {
      if (c.a.panelId !== other || c.b.panelId !== R.id || c.b.edge !== FACE || (c.kind !== 'glue' && c.kind !== 'lock')) continue;
      const key = `end:${c.id}`;
      let side = PLANS.get(d)?.get(key) as EndSide | null | undefined;
      // not worked out yet: its joint's layout works it out
      if (side === undefined) {
        connectionGeom(d, c);
        side = PLANS.get(d)?.get(key) as EndSide | null | undefined;
      }
      if (side?.quad) out.push({ poly: side.quad, grow: cl, id: other, flap: true });
    }
  }
  return out;
}
