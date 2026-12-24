// The sheet meter (milestone 39) and the one-sheet goals of missions (milestone 40).
import { placedRect, sheetCount } from '../model/pack';
import { layoutOf, type Laid } from '../model/layout';
import { contourArea } from '../geom/vec';
import { sheetAt } from '../model/sheets';
import type { Design } from '../model/types';

/** Sheets the pieces take and how much of them they use (the working material's sheets, for the thumbnail). */
export function sheetUse(d: Design, { copies, placements: pl }: Laid = layoutOf(d)) {
  const n = sheetCount(pl);
  let used = 0, total = 0;
  const seen = new Set<string>();
  for (const c of copies) {
    const p = pl[c.key];
    if (!p) continue;
    used += c.contours.filter((x) => x.role === 'outer').reduce((s, x) => s + Math.abs(contourArea(x.contour)), 0);
    const k = `${p.mat ?? ''}#${p.sheet}`;
    if (!seen.has(k)) {
      seen.add(k);
      const m = sheetAt(d, p.mat, p.sheet);
      total += m.w * m.h;
    }
  }
  const first = copies.filter((c) => pl[c.key] && pl[c.key].sheet === 0 && !pl[c.key].mat).map((c) => placedRect(pl[c.key], c.w, c.h));
  // (a leftover chosen may have no room for any piece)
  const { w: W, h: H } = sheetAt(d, undefined, 0);
  return { sheets: d.leftovers ? Math.max(1, seen.size) : Math.max(n, seen.size), pct: total ? Math.round((100 * used) / total) : 0, first, W, H };
}

