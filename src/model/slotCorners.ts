// Slit slots at a box's corners (the owner, 29 December 2026: "bring back the slit slot option for plywood", first in
// a blank design and in the custom preset). The walls run on past each corner and cross there in slots cut halfway down
// each board: `Tray.slotCorners` (PLYWOOD_ENGINE_PLAN.md G2), which only the box sentence could ask for. Here it is a
// corner choice like any other: `halflap` in a box's *Corners* list, for all its corners at once, since a wall can only
// slide down over its neighbours if both its ends are slotted.
import type { Connection, ConnectionKind, Design, Panel, Tray } from './types';
import { matOf, minWeb, tOf } from './materials';
import { trayRing } from './cartons';
import { seamKinds } from './seams';
import { FACE, panelEdges, segDir } from './edges';
import { connectSeams, defaultOffset, solve } from './ops';

/** How far the walls run on past a slotted corner where they stand at the base's edge: wood enough for the half-lap. */
export const slotCornerReach = (t: number) => Math.max(12, t + 4);

/** The least a wall may run on past the other's outer face (mm): a web of board beside the slot. */
export const slotReachMin = (d: Design, baseId: string) => Math.max(2, minWeb(matOf(d, baseId)));

/**
 * The reach a box's slotted corners start with: walls standing in on tabs run on to the base's own edge, so the box is
 * flush with its base all round; walls fingered on the base's edge run on past it.
 */
export function slotReachFor(d: Design, tray: Tray): number {
  const off = defaultOffset(d, tray.wallKind, tray.baseId);
  return off > 0 ? Math.max(off, slotReachMin(d, tray.baseId)) : slotCornerReach(tOf(d, tray.baseId));
}

/** A base with four straight sides, square to each other, named or drawn in any way. */
function squareBase(B: Panel): boolean {
  if (B.sketch.kind === 'poly' && (B.sketch.round || B.sketch.pts.some((q) => q.curve))) return false;
  const ring = panelEdges(B);
  return ring.length === 4 && ring.every((e, i) => {
    const a = segDir(e), b = segDir(ring[(i + 1) % 4]);
    return Math.abs(a.x * b.x + a.y * b.y) < 1e-6;
  });
}

export type SlotWhy = 'joints.why.slotPly' | 'joints.why.slotShape' | 'joints.why.slotLow' | 'joints.why.slotLid' | 'joints.why.slotStack';
/** Reasons a box's board or shape gives (its corners never offer slit slots); the others grey the choice and say why. */
const NEVER = new Set<SlotWhy | null>(['joints.why.slotPly', 'joints.why.slotShape']);

/**
 * A lid the walls' ends, standing past the box, would stop: one that comes down over the walls (a cap, a brim, an
 * integrated hinge) or is made onto their tops (a living hinge, an arch, a top fixed on).
 */
function lidInWay(d: Design, t: Tray): boolean {
  if (t.top || Object.values(d.trays).some((x) => x.lidOf === t.id)) return true;
  if (d.order.some((id) => d.panels[id]?.lidOf?.tray === t.id && d.panels[id].lidOf!.kind === 'brim')) return true;
  const walls = new Set(trayRing(d, t).map((r) => r.wall));
  return Object.values(d.connections).some((c) => c.grown && walls.has(c.a.panelId));
}

/** Why this box's corners cannot be slit slots by its board and its shape (null when they can). */
export function slotCornersWhy(d: Design, trayId: string): SlotWhy | null {
  const t = d.trays?.[trayId];
  const B = t && d.panels[t.baseId];
  if (!t || !B) return 'joints.why.slotShape';
  if (matOf(d, B.id).kind !== 'plywood') return 'joints.why.slotPly';
  if (t.lidOf || t.sleeve || t.base === 'open' || !squareBase(B)) return 'joints.why.slotShape';
  const m = matOf(d, B.id);
  if (t.height < 4 * m.thickness + 12 - 1e-6) return 'joints.why.slotLow';
  if (lidInWay(d, t)) return 'joints.why.slotLid';
  return trayRing(d, t).some((r) => d.panels[r.wall]?.stack) ? 'joints.why.slotStack' : null;
}

/** The box whose slotted corner this joint is, if it is one. */
export function slotTrayOf(d: Design, c: Pick<Connection, 'kind' | 'grown' | 'trayId'>): Tray | undefined {
  if (c.kind !== 'halflap' || c.grown || !c.trayId) return undefined;
  const t = d.trays?.[c.trayId];
  return t?.slotCorners ? t : undefined;
}

/** The box whose corner this joint is, where that corner is or can be slit slots. */
export function slottableCorner(d: Design, c: Connection): Tray | undefined {
  if (c.grown || c.wing || !c.trayId) return undefined;
  const t = d.trays?.[c.trayId];
  if (!t) return undefined;
  if (t.slotCorners) return c.kind === 'halflap' ? t : undefined;
  return c.b.edge !== FACE && !NEVER.has(slotCornersWhy(d, t.id)) ? t : undefined;
}

/** The kinds a box's corners can take, slit slots among them where its board and shape allow. */
export function cornerKindsOf(d: Design, trayId: string): ConnectionKind[] {
  const t = d.trays?.[trayId];
  if (!t) return [];
  const ks = seamKinds(matOf(d, t.baseId), 'corner');
  return t.slotCorners || !NEVER.has(slotCornersWhy(d, trayId)) ? [...ks, 'halflap'] : ks;
}

/** Make a box's corners again after its walls' reach changed: their joints go, and what now meets there is joined. */
function rejoin(d: Design, trayId: string) {
  const walls = trayRing(d, d.trays[trayId]).map((r) => r.wall);
  for (const c of Object.values(d.connections)) if (!c.grown && walls.includes(c.a.panelId) && walls.includes(c.b.panelId)) delete d.connections[c.id];
  solve(d);
  for (const w of walls) connectSeams(d, w);
  solve(d);
}

/**
 * Slit slots at a box's corners, or back to the corner joint `kind`. `reach`: how far the walls run on past each other
 * (its own start when not said).
 */
export function setSlotCorners(d: Design, trayId: string, on: { reach?: number } | null, kind?: ConnectionKind) {
  const t = d.trays?.[trayId];
  if (!t) return;
  if (on) {
    if (slotCornersWhy(d, trayId)) return;
    t.slotCorners = on.reach ?? slotReachFor(d, t);
  } else {
    delete t.slotCorners;
    if (kind && seamKinds(matOf(d, t.baseId), 'corner').includes(kind)) t.cornerKind = kind;
  }
  rejoin(d, trayId);
}

/** How far a slotted box's walls run on past each other (mm), changed on its card. */
export function setSlotReach(d: Design, trayId: string, reach: number) {
  const t = d.trays?.[trayId];
  if (!t?.slotCorners) return;
  t.slotCorners = Math.min(100, Math.max(slotReachMin(d, t.baseId), reach));
  solve(d);
}

/** A box whose board or outline no longer takes slit slots goes back to its corner joint (`solve`, before its walls are placed). */
export function fitSlotCorners(d: Design) {
  for (const t of Object.values(d.trays ?? {})) {
    if (!t.slotCorners) continue;
    if (NEVER.has(slotCornersWhy(d, t.id))) delete t.slotCorners;
  }
}

/**
 * The front and the back are slotted from their tops and the sides from their bottoms, on every slotted box and
 * whichever wall was made first, so the two sides always slide down over the front and the back together.
 */
export function orderSlotCorners(d: Design) {
  for (const t of Object.values(d.trays ?? {})) {
    if (!t.slotCorners || !d.panels[t.baseId]) continue;
    const ring = panelEdges(d.panels[t.baseId]);
    const across = new Set(trayRing(d, t).filter((r) => ring.findIndex((e) => e.key === r.edge) % 2 === 0).map((r) => r.wall));
    for (const c of Object.values(d.connections)) if (slotTrayOf(d, c) === t && !across.has(c.a.panelId) && across.has(c.b.panelId)) [c.a, c.b] = [c.b, c.a];
  }
}
