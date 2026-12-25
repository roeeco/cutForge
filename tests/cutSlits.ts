// Faults of a cut outline that show nowhere else: a slit of no width in it (it runs in along a line and straight back out,
// so the laser cuts there), and a part cut off that a fold or a flap should hold.
import { netGroups, buildPieces } from '../src/model/pieces';
import { compensatePiece } from '../src/export/prepare';
import { refitArcs } from '../src/geom/arcfit';
import { matOf } from '../src/model/materials';
import { flattenContour } from '../src/geom/vec';
import type { Design } from '../src/model/types';
import type { TaggedContour } from '../src/geom/types';

type P = { x: number; y: number };
/** Slits in the pieces' outlines: the length of each stretch cut twice, both ways, less than `gap` apart (mm). */
export function slitsIn(contours: TaggedContour[], gap = 0.01): number[] {
  const out: number[] = [];
  for (const t of contours) {
      if (t.op !== 'cut' || !t.contour.closed) continue;
      const q: P[] = flattenContour(t.contour, 0.05), n = q.length;
      for (let i = 0; i < n; i++) {
        const a = q[i], b = q[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y);
        if (l < 0.5) continue;
        const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
        const on = (p: P) => ({ s: (p.x - a.x) * u.x + (p.y - a.y) * u.y, o: Math.abs((p.y - a.y) * u.x - (p.x - a.x) * u.y) });
        for (let j = i + 1; j < n; j++) {
          const c = on(q[j]), e = on(q[(j + 1) % n]);
          if (c.s <= e.s) continue; // the same way round: not a slit
          const s0 = Math.max(0, e.s), s1 = Math.min(l, c.s);
          if (s1 - s0 < 0.5) continue;
          const at = (s: number) => c.o + ((e.o - c.o) * (s - c.s)) / (e.s - c.s);
          if (at(s0) < gap && at(s1) < gap) out.push(s1 - s0);
        }
      }
  }
  return out;
}
export const cutSlits = (d: Design): number[] => buildPieces(d).flatMap((p) => slitsIn(p.contours));
/** Pieces cut beyond one for each net: flaps or boards cut off. */
export const cutOff = (d: Design): number => buildPieces(d).length - netGroups(d).length;
/**
 * Lines the kerf compensation adds that no gap asks for (their lengths). Waste too narrow for the beam is rightly cut down
 * its middle, so a line is stray unless edges of the board face it from both sides.
 */
export function strayLines(d: Design): number[] {
  const out: number[] = [];
  for (const piece of buildPieces(d)) {
    const kerf = matOf(d, piece.panels[0].panelId).kerf;
    const drawn = piece.contours.map((c) => (c.op === 'cut' && c.contour.closed ? { ...c, contour: refitArcs(c.contour) } : c));
    const edges = drawn.filter((c) => c.op === 'cut' && c.contour.closed).flatMap((c) => {
      const q = flattenContour(c.contour, 0.001);
      return q.map((a, i) => [a, q[(i + 1) % q.length]] as const);
    });
    const open = (cs: TaggedContour[]) => cs.filter((c) => c.op === 'cut' && !c.contour.closed);
    // (the added lines come last)
    for (const c of open(compensatePiece(drawn, kerf).contours).slice(open(drawn).length)) {
      const [{ a, b }] = c.contour.segs, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, l = Math.hypot(b.x - a.x, b.y - a.y);
      const along = edges.flatMap(([p, q]) => {
        const dx = q.x - p.x, dy = q.y - p.y, e = Math.hypot(dx, dy), f = Math.max(0, Math.min(1, ((m.x - p.x) * dx + (m.y - p.y) * dy) / (e * e || 1)));
        return Math.hypot(m.x - p.x - f * dx, m.y - p.y - f * dy) < 0.6 * kerf ? [(dx * (b.x - a.x) + dy * (b.y - a.y)) / (e * l || 1)] : [];
      });
      if (!along.some((x) => x > 0.5) || !along.some((x) => x < -0.5)) out.push(l);
    }
  }
  return out;
}
