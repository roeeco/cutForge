// S6 (SHAPES_STUDIO_PLAN.md): a Make problem names the shapes and boards it is about, and they can be lit.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { reassemble } from '../src/model/reassemble';
import { boardsOfFaces, edgeFaces, issueFaces, shapesOfBoards, whereWords } from '../src/make/where';
import { MATERIALS } from '../src/model/materials';
import { translate } from '../src/i18n';
import type { Design, Shape3 } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});
type S = Omit<Shape3, 'id' | 'name'>;
const P = (kind: Parameters<typeof primitiveShape>[0], w: number, h: number, d: number, at: [number, number, number] = [0, 0, 0]): S => primitiveShape(kind, { x: at[0], z: at[2], y: at[1], w, d }, h);

/** An L of two boxes, built from boards: the inside of the L is a 270° corner (as the S0 run's table had). */
function table() {
  const d: Design = createWaffleDesign(PLY);
  d.id = 's6-ell';
  const ids = [addShape(d, P('box', 120, 40, 60, [0, 0, 0])), addShape(d, P('box', 40, 110, 60, [40, 0, 0]))];
  groupShapes(d, ids);
  const poly = shapePolyhedron(k, d.sculpt!, 8);
  const r = reassemble(d, poly, { as: 'boards' });
  return { d, r, poly };
}

describe('where a Make problem is', () => {
  it('an edge key is its two faces', () => {
    expect(edgeFaces('a:+y|b:-x#2')).toEqual(['a:+y', 'b:-x']);
  });
  it("an L's inside corner names both boxes, and lights the boards on either side", () => {
    const { d, poly } = table();
    // an edge where a face of one box meets a face of the other: a corner problem there names it
    const [a, b] = Object.keys(d.sculpt!.shapes).filter((id) => !d.sculpt!.shapes[id].children);
    const edge = Object.keys(poly.edges).find((e) => {
      const [f, g] = edgeFaces(e);
      return f.startsWith(`${a}:`) !== g.startsWith(`${a}:`) && (f.startsWith(`${b}:`) || g.startsWith(`${b}:`)) && !f.includes('+') && !g.includes('+');
    });
    expect(edge).toBeTruthy();
    const boards = boardsOfFaces(d, issueFaces({ kind: 'corner', edge: edge!, dihedral: 270 }));
    expect(boards.length).toBeGreaterThanOrEqual(2);
    for (const id of boards) expect(d.panels[id]?.src).toBeTruthy();
    const shapes = shapesOfBoards(d, boards);
    expect(shapes.length).toBe(2);
    const t = (key: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate('en', key, v);
    const words = whereWords(d, boards, t);
    expect(words).toMatch(/^On Box \d and Box \d: .+/);
    const he = whereWords(d, boards, (key, v) => translate('he', key, v));
    expect(he.startsWith('ב־')).toBe(true);
  });
  it('a problem about the whole model names no board', () => {
    const { d } = table();
    expect(boardsOfFaces(d, issueFaces({ kind: 'empty' }))).toEqual([]);
    expect(whereWords(d, [], (key) => key)).toBe('');
  });
});
