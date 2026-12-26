// The size of a material's whole sheets, set from the bar over the cut plan and the material drawer.
import type { Design } from './types';
import { profileOf } from './materials';
import { editMaterial } from './ops';
import { pieceCopies } from './pack';
import { leftoversFor } from './sheets';

/** The smallest and largest side a sheet may have (mm). */
export const SHEET_SIDE = { min: 50, max: 3000 };

/**
 * Give a material's whole sheets a size. The design itself stays as it is. A piece placed by hand stays where it is while
 * the new sheet still holds it there; the others are laid again. Leftovers keep their own sizes.
 */
export function setSheetSize(d: Design, matId: string, size: { w: number; h: number }) {
  const m = profileOf(d, matId);
  if (m.sheetW === size.w && m.sheetH === size.h) return;
  editMaterial(d, matId, { sheetW: size.w, sheetH: size.h });
  const mine = Object.entries(d.placements).filter(([, p]) => (p.mat ?? d.material.id) === matId && p.sheet >= leftoversFor(d, matId).length);
  if (!mine.length) return;
  const copies = new Map(pieceCopies(d).map((c) => [c.key, c]));
  const right = size.w - d.sheetMargin + 1e-6, top = size.h - d.sheetMargin + 1e-6;
  for (const [key, p] of mine) {
    const c = copies.get(key);
    const [w, h] = !c ? [0, 0] : p.rot === 90 || p.rot === 270 ? [c.h, c.w] : [c.w, c.h];
    if (p.nested || p.x + w > right || p.y + h > top) delete d.placements[key];
  }
}
