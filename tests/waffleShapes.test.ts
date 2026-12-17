// SHAPES_STUDIO_PLAN.md W0: brought over to main, a sphere, a torus and a house slice clean (every part held, no slot
// splitting a part, nothing too thin or too big) on plywood 3 mm, corrugated 4 mm and card, and every part is cut.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { waffleParts } from '../src/waffle/pieces';
import { waffleChecks } from '../src/waffle/checks';
import { MATERIALS } from '../src/model/materials';
import { pieceCopies } from '../src/model/pack';
import type { Design } from '../src/model/types';

beforeAll(async () => {
  await kernel();
});

const FORMS: [string, (d: Design) => void][] = [
  ['sphere', (d) => void addShape(d, primitiveShape('sphere', { x: 0, z: 0, w: 140, d: 140 }, 140))],
  ['torus', (d) => void addShape(d, primitiveShape('torus', { x: 0, z: 0, w: 160, d: 160 }, 40))],
  [
    'house',
    (d) => {
      const walls = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 140, d: 100 }, 80));
      const roof = addShape(d, primitiveShape('wedge', { x: 0, y: 80, z: 0, w: 140, d: 100 }, 60));
      groupShapes(d, [walls, roof]);
    },
  ],
];

describe('W0: the waffle on main', () => {
  for (const mid of ['ply-3', 'corr-4', 'card-0.5'])
    for (const [name, add] of FORMS)
      it(`a ${name} slices clean in ${mid}`, () => {
        const d: Design = { ...createWaffleDesign(MATERIALS.find((m) => m.id === mid)!), outcome: 'waffle' };
        add(d);
        const r = waffleParts(d);
        expect(r.parts.length).toBeGreaterThanOrEqual(6);
        expect(waffleChecks(d, r).map((i) => i.key)).toEqual([]);
        expect(pieceCopies(d)).toHaveLength(r.parts.length);
      });

  it('a sculpture not sliced cuts no waffle', () => {
    const d = createWaffleDesign(MATERIALS[0]);
    FORMS[0][1](d);
    expect(pieceCopies(d)).toHaveLength(0);
  });
});
