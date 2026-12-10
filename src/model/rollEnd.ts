// The roll-end mailer's body (PACXIO_PORT_PLAN.md §3.3.4, after pacxio's `fefco_0427`, `styles/fefco_0427.py`): a
// tray's two side walls folded over at the top (a roll), their inner layer locked into the base with lugs through
// slots, and the front's and the back's ears (their corner flaps) held between a side wall's two layers: no glue. The
// front and the back carry every corner's flap, 0.4 of the inside width deep.
import { trayRing } from './cartons';
import { earDepth, HEADER } from './cartonRules';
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

/**
 * A tray whose side walls are rolled (`setRollEnds`) rolled on its front and back too (after pacxio's 0425, all four
 * walls double): each folded over at its top, its liner locked into the base with tabs, stopping clear of the side
 * walls' liners (`linerRect`). The front's and back's corner flaps stay in the sides' pockets.
 */
export function rollFrontBack(d: Design, trayId: string): boolean {
  const ends = rollSides(d, trayId, true);
  if (!ends) return false;
  for (const s of ends) {
    const id = d.panels[s].foldOvers?.find((f) => f.edge === 'e2')?.id ?? addFoldOver(d, s, 'e2');
    if (!id) return false;
    updateFoldOver(d, s, id, { lock: 'tabs', depth: null });
  }
  solve(d);
  return true;
}

/**
 * The front's and back's liners with ears (after pacxio's 0425 `inner_ears`, on a tray rolled on all four walls:
 * `rollFrontBack`): at each end an ear as deep as the corner flaps, folded square into the side wall's pocket behind
 * its liner, so the side walls' pockets hold four layers in all. False when the front and back are not rolled.
 */
export function setInnerEars(d: Design, trayId: string): boolean {
  const ends = rollSides(d, trayId, true);
  if (!ends || !hasRollEnds(d, trayId, true)) return false;
  // as deep as the ears the front and back carry outside (their corner flaps)
  const flaps = Object.values(d.connections).filter((c) => !c.grown && c.trayId === trayId && c.kind === 'glue' && ends.includes(c.a.panelId));
  const ed = Math.min(...flaps.map((c) => c.flap ?? Infinity));
  if (!Number.isFinite(ed)) return false;
  for (const s of ends) {
    const f = d.panels[s].foldOvers?.find((x) => x.edge === 'e2');
    if (!f) return false;
    updateFoldOver(d, s, f.id, { ears: ed });
  }
  return true;
}

/** Do a tray's front and back liners carry ears into the side walls' pockets (`setInnerEars`)? */
export function hasInnerEars(d: Design, trayId: string): boolean {
  const ends = rollSides(d, trayId, true);
  return !!ends && ends.every((id) => (d.panels[id].foldOvers?.find((f) => f.edge === 'e2')?.ears ?? 0) > 0);
}

/**
 * After pacxio's counter display: a tray's back carried up `h` past its other walls into a header card, folded over at
 * its top and down its inner face to the base, locked there with tabs (a fold-over): the header two layers thick, its
 * face the same on both sides. The side walls' rims stop short of it (`linerRect`).
 */
export function setHeaderCard(d: Design, trayId: string, h: number): boolean {
  const t = d.trays?.[trayId];
  const back = t ? trayRing(d, t).find((r) => r.edge === 'e2')?.wall : undefined;
  const P = back ? d.panels[back] : undefined;
  if (!back || !P) return false;
  P.customHeight = true;
  P.h += h;
  solve(d);
  const id = P.foldOvers?.find((f) => f.edge === 'e2')?.id ?? addFoldOver(d, back, 'e2');
  if (!id) return false;
  updateFoldOver(d, back, id, { lock: 'tabs', depth: null });
  return true;
}

/** Does a tray's back stand up past its side walls as a header card, folded over down to the base (`setHeaderCard`)? */
export function hasHeaderCard(d: Design, trayId: string): boolean {
  const t = d.trays?.[trayId];
  if (!t) return false;
  const ring = trayRing(d, t);
  const at = (e: string) => d.panels[ring.find((r) => r.edge === e)?.wall ?? ''];
  const B = at('e2'), S = at('e1');
  if (!B || !S || !B.foldOvers?.some((f) => f.lock === 'tabs' && f.depth === null && f.edge === 'e2')) return false;
  return B.h > S.h + HEADER.min / 2;
}
