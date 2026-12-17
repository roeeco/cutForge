// SHAPES_STUDIO_PLAN.md E2: the made model must cover the shape.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { reassemble } from '../src/model/reassemble';
import { deletePanel } from '../src/model/ops';
import { boardId } from '../src/model/seamNet';
import { coverage, holeOnly, uncoveredOf, COVER_MIN } from '../src/make/coverage';
import { MATERIALS } from '../src/model/materials';
import type { Design, Shape3 } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.kind === 'card')!;
let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

type S = Omit<Shape3, 'id' | 'name'>;
const P = (kind: Parameters<typeof primitiveShape>[0], w: number, h: number, d: number, at: [number, number, number] = [0, 0, 0], extra: Partial<S> = {}): S => ({ ...primitiveShape(kind, { x: at[0], z: at[2], y: at[1], w, d }, h), ...extra });

function made(shapes: S[], as: 'fold' | 'boards', m = as === 'fold' ? CARD : PLY, group = false) {
  const d: Design = createWaffleDesign(m);
  d.id = 'cover-test';
  const ids = shapes.map((s) => addShape(d, s));
  if (group) groupShapes(d, ids);
  const poly = shapePolyhedron(k, d.sculpt!, 8);
  reassemble(d, poly, { as });
  return { d, poly };
}

const SHAPES: [string, S[]][] = [
  ['box', [P('box', 120, 70, 80)]],
  ['cylinder', [P('cylinder', 60, 90, 60)]],
  ['box + cylinder', [P('box', 120, 70, 80), P('cylinder', 50, 110, 50, [30, 0, 0])]],
  ['cylinder + cone', [P('cylinder', 90, 60, 90), P('cone', 50, 50, 50, [0, 60, 0])]],
  ['wedge', [P('wedge', 140, 70, 100)]],
];

describe('coverage', () => {
  for (const as of ['boards', 'fold'] as const)
    for (const [name, shapes] of SHAPES)
      it(`${name}, ${as}: the made model covers the shape`, () => {
        const { d, poly } = made(shapes, as);
        const c = coverage(d, poly, d.make ?? {});
        const low = c.faces.filter((f) => f.covered < 1).map((f) => `${f.key} ${f.covered.toFixed(2)}`);
        expect(low, low.join('; ')).toEqual([]);
        expect(c.pct).toBeGreaterThanOrEqual(COVER_MIN);
        expect(uncoveredOf(poly, c)).toBeNull();
      });

  it('a board taken away is a face left out, lit by its outline', () => {
    const { d, poly } = made(SHAPES[0][1], 'boards');
    const side = Object.keys(poly.faces).find((f) => f.endsWith(':+x'))!;
    deletePanel(d, boardId(side));
    const c = coverage(d, poly, d.make ?? {});
    expect(c.pct).toBeLessThan(COVER_MIN);
    const u = uncoveredOf(poly, c)!;
    expect(u.faces.map((f) => f.key)).toEqual([side]);
    expect(u.faces[0].pts).toHaveLength(4);
    expect(u.pct).toBeGreaterThan(70);
  });

  it('an open face is not asked for', () => {
    const d: Design = createWaffleDesign(PLY);
    addShape(d, P('box', 120, 70, 80));
    const poly = shapePolyhedron(k, d.sculpt!, 8);
    const top = Object.keys(poly.faces).find((f) => f.endsWith(':top'))!;
    reassemble(d, poly, { as: 'boards', open: [top] });
    expect(coverage(d, poly, d.make ?? {}).faces.map((f) => f.key)).not.toContain(top);
    expect(coverage(d, poly, d.make ?? {}).pct).toBe(1);
  });

  it("a hole's walls are left out on purpose (its rim is cut out)", () => {
    const { d, poly } = made([P('box', 120, 70, 80), P('cylinder', 30, 70, 30, [0, 0, 0], { hole: true })], 'boards', PLY, true);
    const walls = Object.keys(poly.faces).filter(holeOnly);
    expect(walls.length).toBeGreaterThan(0);
    const c = coverage(d, poly, d.make ?? {});
    expect(c.faces.some((f) => holeOnly(f.key))).toBe(false);
    expect(c.pct).toBeGreaterThanOrEqual(COVER_MIN);
  });
});
