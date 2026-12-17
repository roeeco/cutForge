// SHAPES_STUDIO_PLAN.md E1: a boss (a shape standing on another's face) on boards. Its walls used to be left out as if
// they were a hole's (the host board got a hole, the boss's top floated, and the cut step said Ready to cut). Now its
// walls are boards standing on the host board's outer face, held there by tabs through slots in it (plywood, and
// corrugated where the foot is long enough) or glued edge to face, and the host is whole under it but for those slots.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { reassemble, rimRings } from '../src/model/reassemble';
import { FACE } from '../src/model/edges';
import { boardId } from '../src/model/seamNet';
import { validate } from '../src/model/validate';
import { jointWorks } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import type { Design, Shape3 } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CORR4 = MATERIALS.find((m) => m.id === 'corr-4')!;
let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

type S = Omit<Shape3, 'id' | 'name'>;
const P = (kind: Parameters<typeof primitiveShape>[0], w: number, h: number, d: number, at: [number, number, number] = [0, 0, 0], extra: Partial<S> = {}): S => ({ ...primitiveShape(kind, { x: at[0], z: at[2], y: at[1], w, d }, h), ...extra });

function boards(shapes: S[], m = PLY, group = false) {
  const d: Design = createWaffleDesign(m);
  d.id = 'boss-test';
  const ids = shapes.map((s) => addShape(d, s));
  if (group) groupShapes(d, ids);
  const poly = shapePolyhedron(k, d.sculpt!, 8);
  const r = reassemble(d, poly, { as: 'boards' });
  return { d, poly, r };
}

/** How many cut-outs a face's board has (its holes). */
const cutOuts = (d: Design, face: string) => d.panels[boardId(face)].details.filter((x) => x.op === 'cut').length;

/** The boards in one piece: every board reached from the first through the joints. */
function joinedAll(d: Design): boolean {
  const ids = d.order.filter((id) => d.panels[id]?.src);
  const seen = new Set([ids[0]]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const c of Object.values(d.connections)) {
      const a = c.a.panelId, b = c.b.panelId;
      if (seen.has(a) !== seen.has(b)) (seen.add(a), seen.add(b), (grew = true));
    }
  }
  return ids.every((id) => seen.has(id));
}

const CASES: [string, S[]][] = [
  // a Ø50 cylinder standing in a 120 × 80 × 70 box, rising 40 mm above its top (the case seen in the app)
  ['box + cylinder', [P('box', 120, 70, 80), P('cylinder', 50, 110, 50, [30, 0, 0])]],
  ['box + box', [P('box', 120, 60, 100), P('box', 40, 50, 40, [10, 30, 0])]],
  // a stepped tower: a cone on a cylinder's top, narrower than it
  ['cylinder + cone', [P('cylinder', 90, 60, 90), P('cone', 50, 50, 50, [0, 60, 0])]],
  // a box standing up through a wedge's slope
  ['a boss on a slope', [P('wedge', 140, 70, 100), P('box', 30, 90, 30, [-10, 0, 0])]],
];

describe('bosses on boards (E1)', () => {
  for (const m of [PLY, CORR4])
    for (const [name, shapes] of CASES)
      it(`${name} in ${m.id}: every face a board, every board joined, the boss held on its host`, () => {
        const { d, poly, r } = boards(shapes, m);
        const rr = rimRings(poly);
        expect(rr.boss.length).toBeGreaterThan(0);
        expect(rr.holeWalls.size).toBe(0);
        expect(r.issues.filter((i) => i.kind === 'holeWall')).toEqual([]);
        // every face of the shape has its board
        const made = new Set(d.order.map((id) => d.panels[id]?.src?.face));
        expect(Object.keys(poly.faces).filter((f) => !made.has(f))).toEqual([]);
        // each foot on the host board, edge to face: tabs through slots in it on plywood (each slot in the host), glued
        // where the material or the foot's length holds no tab, the host whole under it but for its slots
        const keys = new Set(rr.boss.map((e) => e.key));
        const feet = Object.values(d.connections).filter((c) => c.src && keys.has(c.src));
        expect(feet.length).toBe(rr.boss.length);
        for (const c of feet) {
          expect(c.b.edge).toBe(FACE);
          expect(c.kind === 'tabslot' ? 'joint.why.bossTabs' : 'joint.why.boss').toBe(c.why);
          if (c.kind === 'tabslot') {
            expect(jointWorks(d, c)).toBe(true);
            expect(c.geom!.holes.length).toBeGreaterThan(0);
            expect(c.geom!.holes.every((h) => h.panelId === c.b.panelId)).toBe(true);
          } else expect(c.kind).toBe('butt');
        }
        if (m === PLY) expect(feet.every((c) => c.kind === 'tabslot')).toBe(true);
        // (a face's holes are cut-outs on its board)
        for (const [host] of rr.feet) expect(cutOuts(d, host)).toBe(0);
        expect(joinedAll(d)).toBe(true);
        // no problem the host shape alone does not have (a wedge's ends on corrugated: its flaps, before E1 too)
        const alone = boards(shapes.slice(0, 1), m).d;
        expect(validate(d).map((i) => i.key)).toEqual(validate(alone).map((i) => i.key));
      });

  it('a real hole is still a hole: its walls left out and listed, the cut-out kept', () => {
    const { d, poly, r } = boards([P('box', 100, 60, 100), P('cylinder', 40, 60, 40, [0, 0, 0], { hole: true })], PLY, true);
    const rr = rimRings(poly);
    // the hole goes through: no boss, only a hole's walls (as before E1)
    expect(rr.boss).toEqual([]);
    expect(rr.holeWalls.size).toBeGreaterThan(0);
    expect(r.issues.some((i) => i.kind === 'holeWall')).toBe(true);
    const top = Object.values(poly.faces).find((f) => f.n[1] > 0.99)!;
    expect(cutOuts(d, top.key)).toBe(1);
  });
});
