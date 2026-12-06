// A fruit tray's stacking tabs (the owner's list: FEFCO 0435, 0436; after pacxio's `tray_stack.py`, `stack: center`):
// one in the middle of each end wall's top (the walls that are not the long pair), and a hole under it at the base's
// crease for the tab of the tray below (`stackTab.ts` draws them).
import { trayRing } from './cartons';
import { longWalls } from './displayTray';
import { tOf } from './materials';
import { solve } from './ops';
import { stackTabFor, stackTabPolys } from './stackTab';
import type { Design } from './types';

/** The end walls of a four-walled tray: the two that are not the long pair. */
export function endWalls(d: Design, trayId: string): string[] {
  const t = d.trays?.[trayId];
  const long = longWalls(d, trayId);
  if (!t || !long) return [];
  return trayRing(d, t).map((r) => r.wall).filter((id) => !long.includes(id) && d.panels[id]);
}

/** A stacking tab in the middle of each end wall's top. False when the tray has no end walls or a tab does not fit. */
export function setStackTabs(d: Design, trayId: string): boolean {
  const ends = endWalls(d, trayId);
  if (ends.length !== 2) return false;
  for (const id of ends) {
    const p = d.panels[id];
    p.stackTab = stackTabFor(p.w, tOf(d, id));
    if (!stackTabPolys(p).length) return false;
  }
  solve(d);
  return true;
}

/** Does the tray stack on its end walls' tabs? */
export const hasStackTabs = (d: Design, trayId: string) => {
  const ends = endWalls(d, trayId);
  return ends.length === 2 && ends.every((id) => stackTabPolys(d.panels[id]).length > 0);
};
