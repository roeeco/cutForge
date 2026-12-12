// Display trays (STANDARD_LIBRARY_PLAN.md L9, the owner's list: FEFCO 0802, 0803, 0817, 0826), after pacxio's
// `extend_display` and `_front_double` (pacxio-dev/pacxio at 378fcc1, engine/tray_rims.py, MIT): a tray's front
// lowered to 0.4 of its height and its end walls' tops sloping down from the back to it; which walls carry the glued
// corner flaps (the long pair or the end pair); and the back rolled over at its top into two layers, the inner one
// locked into the base with tabs. Each is a change of the tray's own walls; `solve` keeps them.
import { trayRing } from './cartons';
import { FACE } from './edges';
import { addFoldOver, connectSeams, deleteConnection, setCustomHeight, setPanelSize, setTrayKinds, setWallCorner, solve, updateFoldOver } from './ops';
import type { ConnectionKind, Design } from './types';

/** pacxio's display front: 0.4 of the tray's height (`LOW_FRONT_RATIO`). */
export const LOW_FRONT = 0.4;

/** A four-walled tray's walls by base edge (e0 the front, e1 the left, e2 the back, e3 the right), or null. */
function ringOf(d: Design, trayId: string): Record<string, string> | null {
  const t = d.trays?.[trayId];
  if (!t) return null;
  const ring = trayRing(d, t);
  if (ring.length !== 4) return null;
  const out = Object.fromEntries(ring.map((r) => [r.edge, r.wall]));
  return ['e0', 'e1', 'e2', 'e3'].every((e) => out[e] && d.panels[out[e]]) ? out : null;
}

/** Corner joints a change of walls made stale, joined again (as the magazine file's `reseam`). */
function rejoin(d: Design, kind: ConnectionKind) {
  for (let pass = 0; pass < 3; pass++) {
    solve(d);
    const stale = Object.values(d.connections).filter((c) => !c.grown && c.broken && c.trayId);
    if (!stale.length) return;
    const walls = new Set(stale.flatMap((c) => [c.a.panelId, c.b.panelId]));
    for (const c of stale) deleteConnection(d, c.id);
    solve(d);
    for (const w of walls) connectSeams(d, w, kind);
  }
  solve(d);
}

/**
 * The front lowered to `LOW_FRONT` of the height, the side walls' tops sloping from the back's height down to it
 * (their corner by the front lowered: e1 runs from the front, e3 towards it). The corners glued.
 */
export function setLowFront(d: Design, trayId: string, ratio: number = LOW_FRONT): boolean {
  const w = ringOf(d, trayId);
  if (!w) return false;
  const r = Math.max(0.15, Math.min(0.85, Number.isFinite(ratio) ? ratio : LOW_FRONT));
  setTrayKinds(d, trayId, { cornerKind: 'glue' });
  const H = d.panels[w.e1].h;
  const F = r * H;
  setWallCorner(d, w.e1, 'tl', { dx: 0, dy: -(H - F) });
  setWallCorner(d, w.e3, 'tr', { dx: 0, dy: -(H - F) });
  setCustomHeight(d, w.e0, true);
  setPanelSize(d, w.e0, undefined, F);
  rejoin(d, 'glue');
  return true;
}

/** Is the tray's front lowered, its side walls sloping down to it (`setLowFront`)? */
export function hasLowFront(d: Design, trayId: string): boolean {
  const w = ringOf(d, trayId);
  if (!w) return false;
  const F = d.panels[w.e0], S = d.panels[w.e1];
  return !!F.customHeight && F.h < S.h - 1 && S.sketch.kind === 'wall' && !!S.sketch.corners?.tl && S.sketch.corners.tl.dy < 0;
}

/** The long pair of walls (front and back, or the two sides), by their lengths; the front and back when equal. */
export function longWalls(d: Design, trayId: string): [string, string] | null {
  const w = ringOf(d, trayId);
  if (!w) return null;
  return d.panels[w.e1].w > d.panels[w.e0].w + 1e-6 ? [w.e1, w.e3] : [w.e0, w.e2];
}

/**
 * Glued corners whose flaps the long walls carry (`long`, glued to the end walls) or the end walls carry (`end`, glued
 * to the long walls). The flap is carried by a joint's `a` board.
 */
export function setFlapsOn(d: Design, trayId: string, on: 'long' | 'end', out = false): boolean {
  const w = ringOf(d, trayId);
  const long = longWalls(d, trayId);
  if (!w || !long) return false;
  setTrayKinds(d, trayId, { cornerKind: 'glue' });
  const carriers = on === 'long' ? long : Object.values(w).filter((id) => !long.includes(id));
  for (const c of Object.values(d.connections)) {
    if (c.grown || c.trayId !== trayId || c.kind !== 'glue' || c.b.edge === FACE) continue;
    if (!carriers.includes(c.a.panelId) && carriers.includes(c.b.panelId)) [c.a, c.b] = [c.b, c.a];
    // glued on the other walls' outside (FEFCO 0873)
    if (out) c.flapOut = true;
    else delete c.flapOut;
  }
  solve(d);
  return true;
}

/** Which walls carry a four-walled tray's glued corner flaps: `long`, `end`, or null (mixed, or not glued). */
export function flapsOn(d: Design, trayId: string): 'long' | 'end' | null {
  const long = longWalls(d, trayId);
  if (!long) return null;
  const cs = Object.values(d.connections).filter((c) => !c.grown && c.trayId === trayId && c.b.edge !== FACE && c.kind === 'glue');
  if (cs.length !== 4) return null;
  if (cs.every((c) => long.includes(c.a.panelId))) return 'long';
  if (cs.every((c) => !long.includes(c.a.panelId))) return 'end';
  return null;
}

/** The back rolled over at its top into two layers, the inner one down to the base and locked there with tabs. */
export function setDoubleBack(d: Design, trayId: string): boolean {
  const w = ringOf(d, trayId);
  if (!w) return false;
  const id = d.panels[w.e2].foldOvers?.find((f) => f.edge === 'e2')?.id ?? addFoldOver(d, w.e2, 'e2');
  if (!id) return false;
  updateFoldOver(d, w.e2, id, { lock: 'tabs', depth: null });
  solve(d);
  return true;
}

/** Is the back rolled into two layers, locked into the base (`setDoubleBack`)? */
export function hasDoubleBack(d: Design, trayId: string): boolean {
  const w = ringOf(d, trayId);
  return !!w && !!d.panels[w.e2].foldOvers?.some((f) => f.edge === 'e2' && f.lock === 'tabs' && f.depth === null);
}
