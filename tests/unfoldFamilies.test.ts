// SHAPES_STUDIO_PLAN.md E4: the unfolder's restarts also try band, gore and area orders. On corrugated 1.6 a cylinder
// and a cone used to lie in two pieces after all 40 restarts; a band order lays each in one, on its second pass.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { unfoldFlaps, unfoldSpecOf } from '../src/model/reassemble';
import { mainAxes, unfold, weightFamilies } from '../src/model/unfold';
import { facetsFor } from '../src/make/run';
import { MATERIALS } from '../src/model/materials';
import type { ShapeKind } from '../src/model/types';

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

function laid(mid: string, kind: ShapeKind, w: number, h: number) {
  const m = MATERIALS.find((x) => x.id === mid)!;
  const d = createWaffleDesign(m);
  d.id = 'test-' + kind;
  addShape(d, primitiveShape(kind as never, { x: 0, z: 0, w, d: w }, h));
  const f = facetsFor({ as: 'fold' }, m);
  const P = shapePolyhedron(k, d.sculpt!, f.n, f.byShape);
  const spec = { as: 'fold' as const };
  const flaps = unfoldFlaps(P, m, spec);
  return { P, u: unfold(P, { ...unfoldSpecOf(d, m, spec, P), flap: (e) => flaps[e.key] ?? 0 }) };
}

describe('E4: band, gore and area orders', () => {
  it("a tall cylinder's first main axis is its own", () => {
    const { P } = laid('card-0.5', 'cylinder', 40, 160);
    const [a] = mainAxes(Object.values(P.edges));
    expect(Math.abs(a[1])).toBeGreaterThan(0.99);
  });

  it('eight orders: the plain one, a band and a gore for each axis, and area', () => {
    const { P } = laid('card-0.5', 'box', 60, 40);
    expect(weightFamilies(P, Object.values(P.edges))).toHaveLength(8);
  });

  for (const kind of ['cylinder', 'cone'] as const)
    it(`a ${kind} on corrugated 1.6 lies in one piece, found early`, () => {
      const { u } = laid('corr-1.6', kind, 80, 100);
      expect(u.islands).toHaveLength(1);
      expect(u.restarts).toBeLessThanOrEqual(8);
    });

  it('a net found before is still found (the jittered restarts are the same): a ring on corrugated 1.6 in two', () => {
    const { u } = laid('corr-1.6', 'torus', 120, 20);
    expect(u.islands.length).toBeLessThanOrEqual(2);
  });
});
