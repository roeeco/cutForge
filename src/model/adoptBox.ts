// A box whose walls were added one by one (the owner, 6 December 2026: "make boxes that their walls are joined one by
// one recognised"). A board with a wall standing up on every straight edge, all at one height, is the box *Add walls
// all around* would have made: once its last wall goes on it is made one (a tray), so its base's card has the box's
// height, joints and lid, its net folds up as a box's, and a packaging style is offered for it. Its boards keep their
// ids, names and shapes; only the box record is added and its joints marked as the box's. *Keep as boards* takes the
// record away again, the boards staying as they are.
import type { ConnectionKind, Design } from './types';
import { findEdge, isCurveKey, panelEdges, segLength } from './edges';
import { matOf, tOf } from './materials';
import { jointsOf, newTrayKinds } from './jointDefaults';
import { setSlotCorners } from './slotCorners';
import { defaultOffset, newId, parentConnection, solve } from './ops';
import { MIN_EDGE } from './trays';

/** How far apart the walls' heights may be and still make one box (mm). */
export const SAME_HEIGHT = 0.5;

export type Ring = {
  baseId: string;
  height: number;
  walls: string[];
  wallConns: string[];
  corners: string[];
  wallKind: ConnectionKind;
  cornerKind: ConnectionKind;
};

/** The kind most of these have (ties: the first). */
function most(ks: ConnectionKind[]): ConnectionKind | undefined {
  const n = new Map<ConnectionKind, number>();
  for (const k of ks) n.set(k, (n.get(k) ?? 0) + 1);
  let best: ConnectionKind | undefined;
  for (const [k, c] of n) if (!best || c > n.get(best)!) best = k;
  return best;
}

/**
 * The walls all around a board, as a box would have them: one wall standing straight up on each straight edge long
 * enough for one, the whole edge long, joined at the edge, all at one outer height. Null when it is not so, when the
 * board stands on another (a wall or a lid itself), or is a divider. Walls a box already has count as its own.
 * `uneven`: walls of different heights will do; `height` is the tallest's.
 */
export function wallRing(d: Design, baseId: string, uneven = false): Ring | null {
  const B = d.panels[baseId];
  if (!B || B.divider || parentConnection(d, baseId)) return null;
  const tray = Object.values(d.trays ?? {}).find((t) => t.baseId === baseId);
  if (tray?.lidOf || tray?.openEdges.length) return null;
  const edges = panelEdges(B).filter((e) => segLength(e) >= MIN_EDGE && !isCurveKey(e.key));
  if (edges.length < 3) return null;
  const grown = Object.values(d.connections).filter((c) => c.grown && c.a.panelId === baseId);
  const t = tOf(d, baseId);
  const walls: string[] = [],
    wallConns: string[] = [],
    heights: number[] = [],
    kinds: ConnectionKind[] = [];
  for (const e of edges) {
    const on = grown.filter((c) => c.a.edge === e.key || findEdge(B, c.a.edge)?.key === e.key);
    if (on.length !== 1) return null;
    const c = on[0];
    const W = d.panels[c.b.panelId];
    if (!W || W.divider || c.dir !== 'up' || Math.abs(c.angle - 90) > 1e-6) return null;
    if (c.trayId ? c.trayId !== tray?.id : c.span || c.offset > defaultOffset(d, c.kind, baseId) + 1e-6) return null;
    walls.push(W.id);
    wallConns.push(c.id);
    kinds.push(c.kind);
    heights.push(c.kind === 'finger' ? W.h : W.h + t);
  }
  // the other way round: no wall standing on an edge of the base that is not one of these (a wall set's piece, a curve)
  if (grown.some((c) => !wallConns.includes(c.id) && !c.offset && d.panels[c.b.panelId] && !d.panels[c.b.panelId].divider && c.dir === 'up')) return null;
  const lo = Math.min(...heights),
    hi = Math.max(...heights);
  if (hi - lo > SAME_HEIGHT && !uneven) return null;
  const set = new Set(walls);
  const corners = Object.values(d.connections)
    .filter((c) => !c.grown && set.has(c.a.panelId) && set.has(c.b.panelId) && c.a.panelId !== c.b.panelId)
    .map((c) => c.id);
  const def = newTrayKinds(d, baseId);
  return {
    baseId,
    height: Math.round((hi - lo > SAME_HEIGHT ? hi : (lo + hi) / 2) * 100) / 100,
    walls,
    wallConns,
    corners,
    wallKind: most(kinds) ?? def.wallKind,
    cornerKind: most(corners.map((id) => d.connections[id].kind)) ?? def.cornerKind,
  };
}

/** The boards that have walls all around in `after` that they had not in `before`, and are not a box yet. */
export function newlyWalled(before: Design, after: Design): Ring[] {
  const out: Ring[] = [];
  for (const id of after.order) {
    if (Object.values(after.trays ?? {}).some((t) => t.baseId === id)) continue;
    const r = wallRing(after, id);
    if (r && !(before.panels[id] && wallRing(before, id))) out.push(r);
  }
  return out;
}

/** Make the walls all around a board one box (a tray): its record, and its joints marked as its own. */
export function adoptBox(d: Design, r: Ring): string {
  const id = newId('tr');
  d.trays ??= {};
  d.trays[id] = { id, baseId: r.baseId, height: r.height, wallKind: r.wallKind, cornerKind: r.cornerKind, openEdges: [] };
  for (const c of [...r.wallConns, ...r.corners]) if (d.connections[c]) d.connections[c].trayId = id;
  solve(d);
  // slit slots are the design's choice for corners: they wait for the last wall, as a box's corners take them together
  if (jointsOf(d, matOf(d, r.baseId).kind)?.corner === 'halflap' && !r.corners.some((c) => d.connections[c]?.picked)) setSlotCorners(d, id, {});
  return id;
}

/** Take a box's record away, its boards staying as they are (*Keep as boards*). */
export function releaseBox(d: Design, trayId: string) {
  const t = d.trays?.[trayId];
  if (!t) return;
  for (const c of Object.values(d.connections)) if (c.trayId === trayId) delete c.trayId;
  delete d.trays[trayId];
  solve(d);
}
