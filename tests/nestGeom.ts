// Independent geometry for checking layouts (NESTING_PLAN.md N1).
import { segDistPoint } from '../src/geom/vec';
import type { P2 } from '../src/model/types';

export function segSeg(a: P2, b: P2, c: P2, e: P2): number {
  const cross = (o: P2, p: P2, q: P2) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(c, e, a), d2 = cross(c, e, b), d3 = cross(a, b, c), d4 = cross(a, b, e);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(segDistPoint(a, c, e), segDistPoint(b, c, e), segDistPoint(c, a, b), segDistPoint(e, a, b));
}

export function inside(q: P2, poly: P2[]): boolean {
  let n = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) n = !n;
  }
  return n;
}

/** The gap between two pieces' outlines (0: they touch, cross or lie on each other). */
export function gapBetween(A: P2[][], B: P2[][]): number {
  let g = Infinity;
  for (const a of A)
    for (const b of B) {
      if (inside(a[0], b) || inside(b[0], a)) return 0;
      for (let i = 0; i < a.length; i++)
        for (let j = 0; j < b.length; j++) g = Math.min(g, segSeg(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length]));
    }
  return g;
}
