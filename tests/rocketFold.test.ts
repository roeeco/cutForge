// S0's rocket (docs/shapes-review-2026-12-17): a cylinder with a cone typed onto it and a fin, *Fold it*, refused with
// "Panels 3 and 19 run into each other … and 14 more problems". The cause was a hair: a shape's size is measured on
// its faceted body, and a circle of a segment count that is no multiple of 4 is narrower than itself on one side, so
// the cylinder typed 60 wide was made 60.03 and moved 0.005 mm, the cone typed onto it 60.03 and moved 0.01. Where the
// two met, slivers a few thousandths of a millimetre wide were faces of their own, and the net ran into itself.
// Now sizes are exact (`circleSegments`) and Make lays each shape on a 0.05 mm grid first (`facetedCopy`), so designs
// saved with the hair make too.
import { beforeAll, describe, expect, it } from 'vitest';
import { circleSegments, kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { shapeSize } from '../src/sculpt/scale';
import { reassemble } from '../src/model/reassemble';
import { validate } from '../src/model/validate';
import { facetsFor } from '../src/make/run';
import { BREAKS } from '../src/easy/afterEdit';
import { MATERIALS } from '../src/model/materials';
import type { Design, MakeSpec, Shape3 } from '../src/model/types';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
beforeAll(async () => {
  await kernel();
});

describe('the S0 rocket folds', () => {
  it('a circle has a vertex at each quarter, so a cylinder measures as wide as it is, centred', () => {
    for (const r of [1, 5, 20, 30, 30.0147, 75, 400]) expect(circleSegments(r) % 4).toBe(0);
    const d = createWaffleDesign(CARD);
    const id = addShape(d, primitiveShape('cylinder', { x: 0, z: 0, y: 0, w: 60, d: 60 }, 140));
    const b = shapeSize(d.sculpt!, id)!;
    for (const i of [0, 2]) {
      expect(b.max[i] - b.min[i]).toBeCloseTo(60, 6);
      expect(b.max[i] + b.min[i]).toBeCloseTo(0, 6);
    }
  });

  it('as saved with the hair (sizes 60.03 and 60.01, centres 0.005 mm apart), with its fin: one piece, nothing to refuse', async () => {
    const d: Design = createWaffleDesign(CARD);
    d.id = 'rocket';
    const sh = (kind: Parameters<typeof primitiveShape>[0], at: [number, number, number], size: [number, number, number], extra: Partial<Shape3> = {}) => addShape(d, { ...primitiveShape(kind, { x: 0, z: 0, y: 0, w: 10, d: 10 }, 10), at, size, ...extra });
    groupShapes(d, [sh('cylinder', [-0.004901, 0, 0], [60.029378, 140, 60.009781]), sh('cone', [-0.009802, 140, 0], [60.029378, 60, 60.009781], { top: 0 }), sh('wedge', [0, 0, -45], [10, 50, 40])]);
    const spec = { as: 'fold' } as MakeSpec;
    const f = facetsFor(spec, d.material);
    const P = shapePolyhedron(await kernel(), d.sculpt!, f.n, f.byShape);
    const r = reassemble(d, P, spec);
    expect(r.issues.map((i) => (i.kind === 'unfold' || i.kind === 'poly' ? `${i.kind}:${i.issue.kind}` : i.kind))).toEqual([]);
    expect(validate(d).filter((i) => BREAKS.has(i.key)).map((i) => i.key)).toEqual([]);
  });
});
