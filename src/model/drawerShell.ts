// A drawer's sleeve follows its drawer (the bug hunt, 7 December 2026: resizing the drawer in the Workshop left its
// sleeve as it was, so the drawer no longer slid in and stood in it on the stage). The sleeve's tray names the drawer's
// (`Tray.shellOf`); on every solve its inside is made the drawer's outside and the play round it, as the drawer
// structure first made it (src/templates/structures/drawer.ts), and it is moved aside if the drawer grew into it.
import type { Design, Tray } from './types';
import type { BoxDims } from './boxSize';
import { boxSize, outsideFor } from './boxSize';
import { trayRing } from './cartons';
import { ownerOf } from './seams';
import { foldsAsCarton, slideFit, tOf } from './materials';
import { DRAWER_SLEEVE } from './cartonRules';
import { toWorld } from './frame';

/** The play round a drawer in its sleeve: pacxio's on a folded sleeve, the sliding fit on plywood. */
export const shellPlay = (d: Design) => (foldsAsCarton(d.material, 4) ? DRAWER_SLEEVE.clearance : slideFit(d.material));

/** The inside a sleeve needs for its drawer as the drawer is now (null: not a sleeve, or its drawer is gone). */
export function shellInside(d: Design, shell: Tray): BoxDims | null {
  const drawer = shell.shellOf ? d.trays?.[shell.shellOf] : undefined;
  if (!drawer || !d.panels[drawer.baseId] || !d.panels[shell.baseId]) return null;
  const o = boxSize(d, drawer.id, 'outside');
  if (!o) return null;
  const folded = foldsAsCarton(d.material, 4);
  const c = shellPlay(d);
  let w = folded ? o.w + c : o.w + 2 * c, dd = o.h + c;
  // a glue flap lies on its receiver's inner face: a board's thickness off the clear inside that way
  const ring = trayRing(d, shell);
  for (const k of Object.values(d.connections)) {
    if (k.trayId !== shell.id || k.grown || k.kind !== 'glue') continue;
    const along = ring.find((r) => r.wall === ownerOf(k).receiver)?.edge;
    if (along === 'e1' || along === 'e3') w += tOf(d, shell.baseId);
    else if (along) dd += tOf(d, shell.baseId);
  }
  // with a back (plywood), the fit's play longer than the drawer as well
  return { w, d: dd, h: shell.sleeve ? o.d + c : o.d };
}

/**
 * Fit every drawer's sleeve to its drawer (in `solve`, before the trays are reconciled): `resize` sets a root board's
 * bounding size. The sleeve is then moved along x so it stays clear of the drawer, if the drawer grew into it.
 */
export function reconcileShells(d: Design, resize: (panelId: string, w: number, h: number) => void) {
  for (const shell of Object.values(d.trays ?? {})) {
    if (!shell.shellOf) continue;
    const drawer = d.trays[shell.shellOf];
    if (!drawer || !d.panels[drawer.baseId]) {
      delete shell.shellOf;
      continue;
    }
    const want = shellInside(d, shell);
    if (!want) continue;
    const o = outsideFor(d, shell.id, want, 'inside') as BoxDims;
    const S = d.panels[shell.baseId];
    if (Math.abs(S.w - o.w) > 1e-6 || Math.abs(S.h - o.d) > 1e-6) resize(S.id, o.w, o.d);
    if (Math.abs(shell.height - o.h) > 1e-6) shell.height = o.h;
    // clear of the drawer on the floor, as it was made (40 mm beside it)
    const box = (id: string) => {
      const P = d.panels[id];
      const cs = [toWorld(P.frame, 0, 0), toWorld(P.frame, P.w, 0), toWorld(P.frame, P.w, P.h), toWorld(P.frame, 0, P.h)];
      return { x0: Math.min(...cs.map((q) => q[0])), x1: Math.max(...cs.map((q) => q[0])), z0: Math.min(...cs.map((q) => q[2])), z1: Math.max(...cs.map((q) => q[2])) };
    };
    const a = box(drawer.baseId), b = box(S.id);
    // (only a sleeve to the drawer's right, where it was made: one moved elsewhere is left where it was put)
    const GAP = 40;
    if (b.x0 + b.x1 > a.x0 + a.x1 && b.z0 < a.z1 && b.z1 > a.z0 && b.x0 < a.x1 + GAP) {
      const dx = a.x1 + GAP - b.x0;
      if (dx > 1e-6) S.frame = { ...S.frame, o: [S.frame.o[0] + dx, S.frame.o[1], S.frame.o[2]] };
    }
  }
}
