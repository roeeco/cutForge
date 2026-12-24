// Text labels on the GUIDE layer, centred on a piece and scaled to fit it
// (teacher batches name each piece's owner; a kiss-scored strip says which
// side is up, milestone 47).
import type { TaggedContour } from '../geom/types';
import { contourBBox, flattenContour, polygonContour } from '../geom/vec';
import { outlineText } from '../text/outline';
import { poleOfInaccessibility, signedDist } from '../waffle/labels';

/** The smallest label text worth drawing (mm); a piece too small for it gets none (BUGFIX_PLAN B21). */
const MIN_LABEL = 1;

/**
 * Name label, or (`short`: its initials, or the short text given) when it does
 * not fit the piece, scaled to fit it both ways (or none).
 */
export function pieceLabel(text: string, w: number, h: number, short?: string): TaggedContour[] {
  let size = Math.min(5, h / 4);
  if (size < MIN_LABEL) return [];
  let o = outlineText(text, 'rubik', size);
  // a long text that would shrink below 2 mm: the short one instead
  if (o && short !== undefined && (w * 0.8) / Math.max(1e-9, o.maxX - o.minX) * size < 2) {
    text = short;
    o = outlineText(text, 'rubik', size);
  } else if (o && short === undefined && o.maxX - o.minX > w * 0.8) {
    text = text.split(/\s+/).filter(Boolean).map((s) => [...s][0]).join('');
    o = outlineText(text, 'rubik', size);
  }
  if (!o) return [];
  const f = Math.min(1, (w * 0.8) / Math.max(1e-9, o.maxX - o.minX), (h * 0.8) / Math.max(1e-9, o.maxY - o.minY));
  if (f < 1) {
    size *= f;
    if (size < MIN_LABEL) return [];
    o = outlineText(text, 'rubik', size);
    if (!o) return [];
  }
  // centred on the piece
  const cx = (o.minX + o.maxX) / 2, cy = (o.minY + o.maxY) / 2;
  return o.polys.map((p) => ({ op: 'guide' as const, role: 'line' as const, contour: polygonContour(p.map((q) => ({ x: q.x - cx + w / 2, y: q.y - cy + h / 2 }))) }));
}


/**
 * Labels (one above another) kept on their piece (NESTING_PLAN.md N1). Where any part of them would lie off its
 * board, as at the middle of an L's box, where a nested neighbour may be, or in a window, they go together to the widest place on the
 * piece, no larger than they were; too small to read there, none.
 */
export function labelInside(labels: TaggedContour[][], piece: TaggedContour[]): TaggedContour[] {
  const drawn = labels.filter((l) => l.length);
  const all = drawn.flat();
  if (!all.length) return all;
  // (inside an outline and in none of its holes: the rings are read even-odd)
  const rings = piece.filter((c) => (c.role === 'outer' || (c.role === 'hole' && c.op === 'cut')) && c.contour.closed).map((c) => flattenContour(c.contour, 0.2).map((q): [number, number] => [q.x, q.y]));
  if (!rings.length || all.every((c) => flattenContour(c.contour, 0.2).every((q) => signedDist(rings, q.x, q.y) >= 0))) return all;
  const box = (l: TaggedContour[]) => {
    const b = l.map((c) => contourBBox(c.contour));
    const x0 = Math.min(...b.map((k) => k.minX)), x1 = Math.max(...b.map((k) => k.maxX)), y0 = Math.min(...b.map((k) => k.minY)), y1 = Math.max(...b.map((k) => k.maxY));
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  };
  const boxes = drawn.map(box), GAP = 1;
  const W = Math.max(...boxes.map((b) => b.w)), H = boxes.reduce((h, b) => h + b.h, 0) + GAP * (boxes.length - 1);
  const pole = poleOfInaccessibility(rings);
  const f = Math.min(1, (0.95 * pole.d) / (Math.hypot(W, H) / 2));
  if (pole.d <= 0 || Math.min(...boxes.map((b) => b.h)) * f < MIN_LABEL) return [];
  let top = pole.y + (H * f) / 2;
  // the first given is drawn highest
  return drawn.flatMap((l, i) => {
    const b = boxes[i], cy = top - (b.h * f) / 2;
    top -= (b.h + GAP) * f;
    return l.map((c) => ({ ...c, contour: polygonContour(flattenContour(c.contour, 0.05).map((q) => ({ x: pole.x + (q.x - b.cx) * f, y: cy + (q.y - b.cy) * f }))) }));
  });
}
