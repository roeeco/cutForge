// What an export adds to a sheet for its leftovers (NESTING_PLAN.md N6): the lines that cut them free, on a layer of
// their own that is cut last, and each one's size and grain engraved in its bottom-right corner, the last to be covered
// when it is used (pieces are laid from the top left).
import type { P2, MaterialProfile } from '../model/types';
import type { TaggedContour } from '../geom/types';
import { L, polygonContour } from '../geom/vec';
import { leftoverLines, type FreeRect } from '../model/leftovers';
import { outlineText } from '../text/outline';

/** A leftover's size as it is written on it and kept in the list: whole millimetres, never more than it is. */
export const leftoverSize = (r: Pick<FreeRect, 'w' | 'h'>) => ({ w: Math.floor(r.w + 1e-6), h: Math.floor(r.h + 1e-6) });

const TEXT = 5, INSET = 5, ARROW = 14;

/** A double-headed arrow along x, centred on (0, 0). */
function arrow(len: number): P2[] {
  const a = len / 2, head = 3.2, wide = 1.6, thin = 0.35;
  return [
    { x: -a, y: 0 }, { x: -a + head, y: -wide }, { x: -a + head, y: -thin }, { x: a - head, y: -thin }, { x: a - head, y: -wide },
    { x: a, y: 0 }, { x: a - head, y: wide }, { x: a - head, y: thin }, { x: -a + head, y: thin }, { x: -a + head, y: wide },
  ];
}

/** The lines and marks for one sheet's leftovers. */
export function leftoverContours(rects: FreeRect[], W: number, H: number, m: MaterialProfile): TaggedContour[] {
  const cuts = leftoverLines(rects, W, H).map(([a, b]): TaggedContour => ({ op: 'leftover', role: 'line', contour: { closed: false, segs: [L(a, b)] } }));
  const marks = rects.flatMap((r, i): TaggedContour[] => {
    const { w, h } = leftoverSize(r);
    const o = outlineText(`${w} × ${h} × ${Math.round(m.thickness * 100) / 100} mm`, 'rubik', TEXT);
    const right = r.x + r.w - INSET, low = r.y + INSET;
    const polys: P2[][] = o ? o.polys.map((p) => p.map((q) => ({ x: q.x - o.maxX + right, y: q.y - o.minY + low }))) : [];
    if (m.grain !== 'none') {
      const x = right - (o ? o.maxX - o.minX : 0) - 3;
      polys.push(arrow(ARROW).map((q) => (m.grain === 'x' ? { x: x - ARROW / 2 + q.x, y: low + TEXT / 2 + q.y } : { x: x - 1.6 + q.y, y: low + ARROW / 2 + q.x })));
    }
    return polys.map((p) => ({ op: 'engrave' as const, role: 'fill' as const, contour: polygonContour(p), ref: { detailId: `leftover-${i + 1}` } }));
  });
  return [...marks, ...cuts];
}
