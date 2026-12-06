// The roll-end mailer's body (PACXIO_PORT_PLAN.md §3.3.4, after pacxio's `fefco_0427`, `styles/fefco_0427.py`): a
// tray's two side walls folded over at the top (a roll), their inner layer locked into the base with lugs through
// slots, and the front's and the back's ears (their corner flaps) held between a side wall's two layers: no glue. The
// front and the back carry every corner's flap, 0.4 of the inside width deep.
import { trayRing } from './cartons';
import { earDepth } from './cartonRules';
import { FACE } from './edges';
import { tOf } from './materials';
import { addFoldOver, setTrayKinds, solve, updateFoldOver } from './ops';
import type { Design } from './types';

/**
 * A tray's side walls (left and right, standing on the base's e1 and e3 edges), or with `ends` its front and back (on
 * e0 and e2: a drawer's, rolled in the direction it pulls, after pacxio's `drawer`), or null when it is not a
 * four-walled tray.
 */
export function rollSides(d: Design, trayId: string, ends = false): [string, string] | null {
  const t = d.trays?.[trayId];
  if (!t) return null;
  const ring = trayRing(d, t);
  const at = (e: string) => ring.find((r) => r.edge === e)?.wall;
  const a = at(ends ? 'e0' : 'e1'), b = at(ends ? 'e2' : 'e3');
  return ring.length === 4 && a && b && d.panels[a] && d.panels[b] ? [a, b] : null;
}

/** Are a tray's side walls (with `ends`, its front and back) rolled: each folded over at its top, locked into the base with tabs? */
export function hasRollEnds(d: Design, trayId: string, ends = false): boolean {
  const s = rollSides(d, trayId, ends);
  return !!s && s.every((id) => d.panels[id].foldOvers?.some((f) => f.lock === 'tabs' && f.depth === null && f.edge === 'e2'));
}

/**
 * Roll a tray's side walls (with `ends`, its front and back): glue flaps at every corner, carried by the other two
 * walls as ears pacxio's size and lying on the rolled walls' inner faces; then each rolled wall folded over at its top
 * edge, its inner layer down to the base and locked there with tabs, the ears in its pocket. False when the tray has no
 * such two walls or one cannot fold over.
 */
export function setRollEnds(d: Design, trayId: string, ends = false): boolean {
  const sides = rollSides(d, trayId, ends);
  if (!sides) return false;
  setTrayKinds(d, trayId, { cornerKind: 'glue' });
  for (const c of Object.values(d.connections)) {
    if (c.grown || c.trayId !== trayId || c.kind !== 'glue' || c.b.edge === FACE) continue;
    if (sides.includes(c.a.panelId)) [c.a, c.b] = [c.b, c.a];
    if (!sides.includes(c.b.panelId)) continue;
    // the inside width along the side wall: its width less the front's and the back's thickness
    const S = d.panels[c.b.panelId];
    c.flap = Math.round(earDepth(S.w - 2 * tOf(d, c.a.panelId)) * 10) / 10;
  }
  solve(d);
  for (const s of sides) {
    const ex = d.panels[s].foldOvers?.find((f) => f.edge === 'e2');
    const id = ex?.id ?? addFoldOver(d, s, 'e2');
    if (!id) return false;
    updateFoldOver(d, s, id, { lock: 'tabs', depth: null });
  }
  return true;
}
