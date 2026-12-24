// The easel stand (plywood and 4 mm board): its plate slides down onto two legs, in half-slots along the lean. Each
// slot is open to the leg's sloping back, so nothing of a leg stands in the plate's way.
import { describe, expect, it } from 'vitest';
import { materialById, tOf } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { buildPieces } from '../src/model/pieces';
import { toWorld } from '../src/model/frame';
import { panelShape } from '../src/views/three-geom';
import { pointInPolygon } from '../src/geom/vec';
import { v3add, v3dot, v3mul, v3sub } from '../src/geom/v3';
import type { Design, V3 } from '../src/model/types';

/** Area of `a`'s middle plane inside `b` (mm²), with `a` moved by `mv`. */
function inside(d: Design, a: string, b: string, mv: V3 = [0, 0, 0]): number {
  const A = d.panels[a], B = d.panels[b], sa = panelShape(d, A), sb = panelShape(d, B);
  const n = (p: typeof A): V3 => v3sub(toWorld(p.frame, 0, 0, 1), toWorld(p.frame, 0, 0, 0));
  const nA = n(A), nB = n(B), all = sa.rings.flat(), xs = all.map((q) => q.x), ys = all.map((q) => q.y), st = 0.5;
  let hits = 0;
  for (let x = Math.min(...xs) + st / 2; x < Math.max(...xs); x += st)
    for (let y = Math.min(...ys) + st / 2; y < Math.max(...ys); y += st) {
      if (!sa.rings.some((r) => pointInPolygon({ x, y }, r)) || sa.holes.some((h) => pointInPolygon({ x, y }, h))) continue;
      const r = v3sub(v3add(v3add(toWorld(A.frame, x, y, 0), v3mul(nA, tOf(d, a) / 2)), mv), B.frame.o);
      const z = v3dot(r, nB), q = { x: v3dot(r, B.frame.u), y: v3dot(r, B.frame.v) };
      if (z > 0.1 && z < tOf(d, b) - 0.1 && sb.rings.some((g) => pointInPolygon(q, g)) && !sb.holes.some((h) => pointInPolygon(q, h))) hits++;
    }
  return hits * st * st;
}

describe('the easel stand', () => {
  const t = templateById('stand')!;
  for (const mat of ['ply-3', 'ply-6', 'corr-4'])
    for (const angle of [30, 45, 60])
      it(`${mat}, ${angle}°: the plate slides onto its legs and rests clear of them`, { timeout: 30_000 }, () => {
        const m = materialById(mat)!;
        const d = generate(t, m, { ...defaults(t), angle } as never);
        expect(validate(d).map((i) => i.key)).toEqual([]);
        const [plate, ...legs] = ['t:plate', 't:leg-1', 't:leg-2'];
        const up = d.panels[plate].frame.v;
        for (const leg of legs) for (const s of [0, 1, 4, 12, 30, 60]) expect(inside(d, leg, plate, v3mul(up, -s)), `${leg}, ${s} mm up`).toBe(0);
        // each leg is still one piece
        expect(buildPieces(d)).toHaveLength(3);
      });
});
