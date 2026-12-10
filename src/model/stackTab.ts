// A fruit tray's stacking tab (STANDARD_LIBRARY_PLAN.md L9, the owner's list: FEFCO 0435, 0436), after pacxio's
// `tray_stack.py` (pacxio-dev/pacxio at 378fcc1, MIT): the end wall carried up past its top in the middle as a tab
// that stands straight up, not folded over with the roll; the roll (rim and liner) notched round it with a clearance;
// and a hole in the base at the crease under the wall, where the tab of the tray below comes up through it. pacxio's
// sizes: the tab 0.2 of the wall's length (20 to 45 mm) wide and max(3t, 8) tall, the notch 1.5 mm clear of it each
// side, the hole 2 mm wider each side than the tab and 2t + 1 deep. As built here, the hole is a notch cut in from the
// base's edge (a hole there would leave no web between it and the crease).
import type { Design, P2, Panel } from './types';
import { findEdge, segDir, segInward } from './edges';
import { toLocal, toWorld } from './frame';
import { tOf } from './materials';

export const STACK_CLEAR = 1.5;
const SLOT_WIDER = 2;

/** pacxio's stacking tab for a wall `L` long of board `t`. */
export function stackTabFor(L: number, t: number): { w: number; h: number } {
  return { w: Math.min(45, Math.max(20, 0.2 * L)), h: Math.max(3 * t, 8) };
}

/** The tab, in the wall's own coordinates (its top edge at y = h, the middle of its width): none when it does not fit. */
export function stackTabPolys(p: Pick<Panel, 'w' | 'h' | 'stackTab'>): P2[][] {
  const s = p.stackTab;
  if (!s || !(s.w > 0) || !(s.h > 0) || s.w + 2 * STACK_CLEAR > p.w - 2) return [];
  const x0 = (p.w - s.w) / 2, x1 = (p.w + s.w) / 2;
  return [[{ x: x0, y: p.h }, { x: x1, y: p.h }, { x: x1, y: p.h + s.h }, { x: x0, y: p.h + s.h }]];
}

/** The tab's stretch along an edge of the wall (its distance from the edge's start), for notching a fold-over on it. */
export function stackTabSpan(p: Panel, edge: string): [number, number] | null {
  const tab = stackTabPolys(p)[0];
  const e = findEdge(p, edge);
  if (!tab || !e) return null;
  const dir = segDir(e), inw = segInward(e);
  // the tab stands on this edge: its foot on the edge's line
  const off = (q: P2) => (q.x - e.a.x) * inw.x + (q.y - e.a.y) * inw.y;
  if (Math.abs(off(tab[0])) > 1e-6 || Math.abs(off(tab[1])) > 1e-6) return null;
  const s = (q: P2) => (q.x - e.a.x) * dir.x + (q.y - e.a.y) * dir.y;
  return [Math.min(s(tab[0]), s(tab[1])), Math.max(s(tab[0]), s(tab[1]))];
}

/** The notch in the base under a wall with a stacking tab, at the crease, in the base's coordinates; null for none. */
export function stackTabHole(d: Design, p: Panel): { panelId: string; poly: P2[] } | null {
  const s = p.stackTab;
  if (!s || !stackTabPolys(p).length) return null;
  const pc = Object.values(d.connections).find((c) => c.grown && c.b.panelId === p.id);
  const base = pc && d.panels[pc.a.panelId];
  const be = base && findEdge(base, pc!.a.edge);
  if (!base || !be) return null;
  const t = tOf(d, p.id);
  const bd = segDir(be), bi = segInward(be);
  // the wall's foot under the tab, where it meets the base, along the base's edge
  const along = (x: number) => {
    const q = toLocal(base.frame, toWorld(p.frame, x, 0, 0));
    return (q.x - be.a.x) * bd.x + (q.y - be.a.y) * bd.y;
  };
  const m = p.w / 2, half = s.w / 2 + SLOT_WIDER;
  const a0 = Math.min(along(m - half), along(m + half)), a1 = Math.max(along(m - half), along(m + half));
  const depth = 2 * t + 1;
  const at = (a: number, q: number): P2 => ({ x: be.a.x + bd.x * a + bi.x * q, y: be.a.y + bd.y * a + bi.y * q });
  // from a little past the edge, so the notch opens it cleanly
  return { panelId: base.id, poly: [at(a0, -1), at(a1, -1), at(a1, depth), at(a0, depth)] };
}
