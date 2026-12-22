// A ring built from boards (the owner, 22 December 2026): its round tube cut to six faces left boards leaning in round
// the hole that ran into each other at every size, so Make refused it. It is made as a square-sectioned frame instead.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { boardsSculpt, shapePolyhedron } from '../src/sculpt/polyhedron';
import { facetsFor } from '../src/make/run';
import { coverage } from '../src/make/coverage';
import { reassemble } from '../src/model/reassemble';
import { validate } from '../src/model/validate';
import { MATERIALS } from '../src/model/materials';

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

describe('a ring from boards', () => {
  for (const mat of ['ply-3', 'corr-4'])
    for (const [w, tube] of [[80, 25], [100, 20], [140, 40], [200, 40], [300, 60]])
      it(`${mat}, ${w} mm across, ${tube} mm thick: every face made, nothing in the way`, () => {
        const m = MATERIALS.find((x) => x.id === mat)!;
        const d = createWaffleDesign(m);
        d.id = 'ring';
        addShape(d, primitiveShape('torus', { x: 0, z: 0, w, d: w }, tube));
        const f = facetsFor({ as: 'boards' }, m);
        const P = shapePolyhedron(k, boardsSculpt(d.sculpt!), f.n, f.byShape);
        reassemble(d, P, { as: 'boards' });
        // a top, a bottom, and as many walls inside as out
        expect(d.order.length % 2).toBe(0);
        expect(d.order.length).toBeGreaterThanOrEqual(14);
        expect(coverage(d, P, d.make ?? {}).pct).toBe(1);
        expect(validate(d).map((i) => i.key)).toEqual([]);
      });

  it('a design with no ring is left as it is', () => {
    const d = createWaffleDesign(MATERIALS.find((x) => x.id === 'ply-3')!);
    addShape(d, primitiveShape('cylinder', { x: 0, z: 0, w: 60, d: 60 }, 40));
    expect(boardsSculpt(d.sculpt!)).toBe(d.sculpt);
  });
});
