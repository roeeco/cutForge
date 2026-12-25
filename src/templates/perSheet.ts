// How many of a design one sheet holds (OPTIMISE_PLAN.md §4): what tells an efficient dieline from a wasteful one, as a
// sheet is nearly always cut full, of one design or of several.
import type { Design } from '../model/types';
import { contourArea } from '../geom/vec';
import { matOf } from '../model/materials';
import { nest } from '../model/nest';
import { pieceCopies, sheetCount, type PieceCopy } from '../model/pack';

/** More than this are not counted: tags and labels. */
export const MOST_PER_SHEET = 40;

const area = (c: PieceCopy) => c.contours.reduce((a, t) => a + (t.role === 'outer' ? Math.abs(contourArea(t.contour)) : 0), 0);

/** The same for one part of it alone: the one `panel` is cut in. Quick: a single layout. */
export function partPerSheet(d: Design, panel: string): number {
  const c = pieceCopies(d).find((x) => x.copy === 0 && x.panels.some((p) => p.panelId === panel));
  return c ? fill(d, [c]) : 0;
}

const done = new WeakMap<Design, number>();

/** Whole sets of a design's parts on one sheet, nested by their true shapes; 0 where one does not fit (or it is cut from several boards). */
export function perSheet(d: Design): number {
  const hit = done.get(d);
  if (hit !== undefined) return hit;
  const n = count(d);
  if (Object.isFrozen(d)) done.set(d, n);
  return n;
}

const count = (d: Design) => fill(d, pieceCopies(d).filter((c) => c.copy === 0));

function fill(d: Design, one: PieceCopy[]): number {
  if (!one.length || new Set(one.map((c) => c.mat)).size > 1) return 0;
  const m = matOf(d, one[0].panels[0].panelId), room = (m.sheetW - 2 * d.sheetMargin) * (m.sheetH - 2 * d.sheetMargin);
  const x: Design = { ...d, placements: {}, leftovers: undefined };
  const set = one.reduce((s, c) => s + area(c), 0);
  const most = Math.min(MOST_PER_SHEET, Math.floor(room / Math.max(1, set)));
  if (most < 1) return 0;
  const lay = (n: number) => nest(x, Array.from({ length: n }, (_, i) => one.map((c): PieceCopy => ({ ...c, copy: i, key: `${c.pieceKey}#${i}` }))).flat());
  // one part: a layout of too many fills its first sheet as well as it can
  if (one.length === 1) {
    const pl = lay(most + 1);
    return Object.values(pl).filter((p) => p.sheet === 0).length;
  }
  let lo = 0, hi = most;
  while (lo < hi) {
    const n = Math.ceil((lo + hi) / 2);
    if (sheetCount(lay(n)) <= 1) lo = n;
    else hi = n - 1;
  }
  return lo;
}
