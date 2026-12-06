// ONE_FRAME_PLAN.md U4: a made board is named by where it faces, its edges by where they lie, and a student's own name
// is carried across a remake by the face's key.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron, splitPolyhedra } from '../src/sculpt/polyhedron';
import { mergePoly, movePoly, polyBounds } from '../src/model/polyhedron';
import { reassemble } from '../src/model/reassemble';
import { MATERIALS } from '../src/model/materials';
import { edgeLabel, panelLabel } from '../src/model/names';
import { panelEdges } from '../src/model/edges';
import { translate } from '../src/i18n';
import type { Design } from '../src/model/types';

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});
const en = (key: any, vars?: any) => translate('en', key, vars);
const he = (key: any, vars?: any) => translate('he', key, vars);

function made(kind: string, as: 'fold' | 'boards' = 'fold', size = { w: 60, d: 40, h: 50 }): { d: Design; id: string } {
  const d = createWaffleDesign(as === 'fold' ? MATERIALS[0] : MATERIALS[3]);
  const id = addShape(d, primitiveShape(kind as any, { x: 0, z: 0, w: size.w, d: size.d }, size.h));
  reassemble(d, shapePolyhedron(k, d.sculpt!), { as });
  return { d, id };
}
const names = (d: Design, t = en) => d.order.map((id) => panelLabel(d, id, t));
const byRole = (d: Design, id: string, role: string, t = en) => panelLabel(d, `f:${id}:${role}`, t);

describe('made boards are named by where they face', () => {
  it('a box: top, base and four walls by side, in both languages', () => {
    const { d, id } = made('box');
    expect(byRole(d, id, '+z')).toBe('Front wall');
    expect(byRole(d, id, '-z')).toBe('Back wall');
    expect(byRole(d, id, '+x')).toBe('Right wall');
    expect(byRole(d, id, '-x')).toBe('Left wall');
    expect(byRole(d, id, 'top')).toBe('Top');
    expect(byRole(d, id, 'bottom')).toBe('Base');
    expect(byRole(d, id, '+z', he)).toBe('דופן קדמית');
    expect(byRole(d, id, 'top', he)).toBe('חלק עליון');
  });

  it('in boards too, with no name twice', () => {
    const { d } = made('box', 'boards');
    expect(new Set(names(d)).size).toBe(d.order.length);
    expect(names(d)).toContain('Front wall');
  });

  it('a roof: its slopes by side, its gables as walls', () => {
    const { d, id } = made('roof');
    expect(byRole(d, id, 'slopeFront')).toBe('Roof, front slope');
    expect(byRole(d, id, 'slopeBack')).toBe('Roof, back slope');
    expect(byRole(d, id, '+x')).toBe('Right wall');
    expect(byRole(d, id, 'bottom')).toBe('Base');
    expect(byRole(d, id, 'slopeFront', he)).toBe('גג, שיפוע קדמי');
  });

  it('a cylinder: its sides numbered round from the front, each once, of how many there are', () => {
    const { d } = made('cylinder');
    const sides = names(d).filter((n) => n.startsWith('Side '));
    const total = sides.length;
    expect(total).toBeGreaterThan(5);
    expect(new Set(sides).size).toBe(total);
    for (let i = 1; i <= total; i++) expect(sides).toContain(`Side ${i} of ${total}`);
    expect(names(d)).toContain('Top');
    expect(names(d)).toContain('Base');
    // side 1 faces the front
    const first = d.order.find((id) => panelLabel(d, id, en) === `Side 1 of ${total}`)!;
    const p = d.panels[first];
    const n = [p.frame.u[1] * p.frame.v[2] - p.frame.u[2] * p.frame.v[1], 0, p.frame.u[0] * p.frame.v[1] - p.frame.u[1] * p.frame.v[0]];
    expect(-n[2]).toBeGreaterThan(0.8);
  });

  it('two boxes side by side: the merged front is still the front wall', () => {
    const d = createWaffleDesign(MATERIALS[3]);
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 40 }, 40));
    addShape(d, primitiveShape('box', { x: 60, z: 0, w: 60, d: 40 }, 40));
    reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'boards' });
    const front = d.order.find((id) => d.panels[id].src!.face.includes('+') && d.panels[id].src!.face.includes(':+z'));
    expect(front).toBeTruthy();
    expect(panelLabel(d, front!, en)).toBe('Front wall');
  });

  it('a lid by a cut: Lid, and its walls inside it', () => {
    const d = createWaffleDesign(MATERIALS[0]);
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 60));
    const P0 = shapePolyhedron(k, d.sculpt!);
    const b = polyBounds(P0);
    const parts = splitPolyhedra(k, d.sculpt!, b.max[1] - 20)!;
    const P = mergePoly(parts.box, movePoly(parts.lid, [b.max[0] - b.min[0] + 20, -(b.max[1] - 20), 0]));
    reassemble(d, P, { as: 'fold', open: ['cut', 'lid/cut'], lid: 20 });
    const all = names(d);
    expect(all).toContain('Lid');
    expect(all).toContain('Lid · Front wall');
    expect(all).toContain('Front wall');
    expect(all).toContain('Base');
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('a hole’s walls', () => {
  it('a square hole through a box: its four walls are the hole’s sides; the box keeps its own names', () => {
    const d = createWaffleDesign(MATERIALS[0]);
    groupShapes(d, [addShape(d, primitiveShape('box', { x: 0, z: 0, w: 80, d: 80 }, 40)), addShape(d, { ...primitiveShape('box', { x: 0, z: 0, w: 30, d: 30 }, 40), hole: true })]);
    reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'fold' });
    const all = names(d);
    for (let i = 1; i <= 4; i++) expect(all).toContain(`Hole, side ${i} of 4`);
    expect(all).toContain('Front wall');
    expect(all).toContain('Top');
  });
});

describe('made boards’ edges are named by where they lie', () => {
  it('a wall’s edges: top, bottom, left, right as seen from outside; the base’s: front, right, back, left', () => {
    const { d, id } = made('box', 'boards');
    const front = `f:${id}:+z`;
    const labels = (pid: string, t = en) => panelEdges(d.panels[pid]).map((e) => edgeLabel(d, pid, e.key, t));
    expect(labels(front).sort()).toEqual(['bottom', 'left', 'right', 'top']);
    expect(labels(`f:${id}:bottom`).sort()).toEqual(['back', 'front', 'left', 'right']);
    expect(labels(front, he).sort()).toEqual(['ימני', 'עליון', 'שמאלי', 'תחתון'].sort());
    // the front wall's right edge meets the right wall
    const right = panelEdges(d.panels[front]).find((e) => edgeLabel(d, front, e.key, en) === 'right')!;
    const mid = { x: (right.a.x + right.b.x) / 2, y: (right.a.y + right.b.y) / 2 };
    const f = d.panels[front].frame;
    expect(f.o[0] + f.u[0] * mid.x + f.v[0] * mid.y).toBeGreaterThan(25);
  });
});

describe('a student’s name is carried across a remake', () => {
  it('a wall renamed keeps its name when the box is made taller, and a top renamed then opened is listed', () => {
    const { d, id } = made('box');
    d.panels[`f:${id}:+z`].name = 'Door';
    d.panels[`f:${id}:top`].name = 'Roof';
    d.sculpt!.shapes[id].size![1] = 80;
    const r = reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'fold', open: [`${id}:top`] });
    expect(panelLabel(d, `f:${id}:+z`, en)).toBe('Door');
    expect(r.lost!.faces).toEqual([`${id}:top`]);
  });
});
