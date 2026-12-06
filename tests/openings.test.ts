// Milestone 130 (Shapes R11): openings, and a lid by a cut.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron, splitPolyhedra } from '../src/sculpt/polyhedron';
import { mergePoly, movePoly, polyBounds } from '../src/model/polyhedron';
import { reassemble } from '../src/model/reassemble';
import { buildPieces, netOverlaps } from '../src/model/pieces';
import { MATERIALS } from '../src/model/materials';
import { setMaterial } from '../src/model/ops';
import { toWorld } from '../src/model/frame';
import type { Design } from '../src/model/types';

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

function cube(s = 60, m = MATERIALS[0]): { d: Design; id: string } {
  const d = createWaffleDesign(m);
  const id = addShape(d, primitiveShape('box', { x: 0, z: 0, w: s, d: s }, s));
  return { d, id };
}

/** Each board's extent in world y. */
const ys = (d: Design, id: string) => {
  const p = d.panels[id];
  const pts = [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]].map(([u, v]) => toWorld(p.frame, u, v)[1]);
  return [Math.min(...pts), Math.max(...pts)];
};

describe('openings', () => {
  it('a cube with its top open folds as an open box: five boards, one piece, no flap round the opening', () => {
    const { d, id } = cube();
    const P = shapePolyhedron(k, d.sculpt!);
    reassemble(d, P, { as: 'fold', open: [`${id}:top`] });
    expect(d.order).toHaveLength(5);
    expect(d.panels[`f:${id}:top`]).toBeUndefined();
    expect(buildPieces(d)).toHaveLength(1);
    expect(Object.values(d.connections).filter((c) => c.kind === 'glue' || c.kind === 'lock')).toHaveLength(4);
    expect(netOverlaps(d, 1, undefined, true)).toEqual([]);
  });

  it('in plywood, an open top takes its four corners with it', () => {
    const { d, id } = cube(60, MATERIALS[3]);
    reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'boards', open: [`${id}:top`] });
    expect(d.order).toHaveLength(5);
    expect(Object.keys(d.connections)).toHaveLength(8);
  });
});

describe('a lid by a cut', () => {
  const lidded = (m = MATERIALS[0], as: 'fold' | 'boards' = 'fold') => {
    const { d } = cube(60, m);
    const P0 = shapePolyhedron(k, d.sculpt!);
    const b = polyBounds(P0);
    const parts = splitPolyhedra(k, d.sculpt!, b.max[1] - 20)!;
    const P = mergePoly(parts.box, movePoly(parts.lid, [b.max[0] - b.min[0] + 20, -(b.max[1] - 20), 0]));
    reassemble(d, P, { as, open: ['cut', 'lid/cut'], lid: 20 });
    return { d, P };
  };

  it('splits a cube 20 mm below its top into a box and a lid, each open at the cut', () => {
    const { P } = lidded();
    expect(P.faces.cut).toBeTruthy();
    expect(P.faces['lid/cut']).toBeTruthy();
    // 5 faces and the cut each
    expect(Object.keys(P.faces).filter((x) => !x.startsWith('lid/'))).toHaveLength(6);
    expect(Object.keys(P.faces).filter((x) => x.startsWith('lid/'))).toHaveLength(6);
  });

  it('card: a 40 mm box and a 20 mm lid beside it, the same outside size (they fit within 0.5 mm), a hem round the lid', () => {
    const { d } = lidded();
    const box = d.order.filter((id) => !id.startsWith('f:lid/')), lid = d.order.filter((id) => id.startsWith('f:lid/'));
    expect(box).toHaveLength(5);
    expect(lid).toHaveLength(5);
    const boxTop = Math.max(...box.map((id) => ys(d, id)[1])), lidTop = Math.max(...lid.map((id) => ys(d, id)[1]));
    expect(boxTop).toBeCloseTo(40, 6);
    expect(lidTop).toBeCloseTo(20, 6);
    // the same outline at the cut
    const w = (ids: string[]) => {
      const xs = ids.flatMap((id) => { const p = d.panels[id]; return [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]].map(([u, v]) => toWorld(p.frame, u, v)[0]); });
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(Math.abs(w(box) - w(lid))).toBeLessThan(0.5);
    // four hems round the lid's rim
    expect(lid.reduce((n, id) => n + (d.panels[id].edgeFlaps?.length ?? 0), 0)).toBe(4);
    expect(buildPieces(d).length).toBe(2);
  });

  it('plywood: a box and a lid, each with its corners joined', () => {
    const { d } = lidded(MATERIALS[3], 'boards');
    expect(d.order).toHaveLength(10);
    expect(Object.values(d.connections).every((c) => !c.broken)).toBe(true);
    expect(Object.keys(d.connections)).toHaveLength(16);
  });
});

// ONE_FRAME_PLAN.md U1: trust fixes on the shapes route
describe('a remake keeps what the student did (U1)', () => {
  const withLid = (d: Design, depth = 20) => {
    const P0 = shapePolyhedron(k, d.sculpt!);
    const b = polyBounds(P0);
    const parts = splitPolyhedra(k, d.sculpt!, b.max[1] - depth)!;
    return mergePoly(parts.box, movePoly(parts.lid, [b.max[0] - b.min[0] + 20, -(b.max[1] - depth), 0]));
  };

  it('T5: a lid by a cut ticked and unticked, nothing else changed, loses nothing', () => {
    for (const m of [MATERIALS[0], MATERIALS[3]]) {
      const { d } = cube(60, m);
      const as = m.kind === 'plywood' ? 'boards' : 'fold';
      reassemble(d, shapePolyhedron(k, d.sculpt!), { as });
      reassemble(d, withLid(d), { as, open: ['cut', 'lid/cut'], lid: 20 });
      const r = reassemble(d, shapePolyhedron(k, d.sculpt!), { as });
      expect(r.lost).toEqual({ faces: [], edges: [], boards: [] });
      expect(d.order).toHaveLength(6);
    }
  });

  it("T5: a lid's hems are Make's own, but the student's own flap on the lid is still counted when the lid goes", () => {
    const { d } = cube();
    reassemble(d, withLid(d), { as: 'fold', open: ['cut', 'lid/cut'], lid: 20 });
    const lidWall = d.order.find((id) => id.startsWith('f:lid/') && d.panels[id].edgeFlaps?.length)!;
    d.panels[lidWall].details.push({ id: 'mine', kind: 'circle', cx: 10, cy: 8, d: 4, op: 'cut' } as never);
    const r = reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'fold' });
    expect(r.lost!.faces).toEqual([d.order.length ? lidWall.slice(2) : '']);
  });

  /** An open box from a cube in plywood, a board grown by hand off its front wall's free top edge. */
  const grownOff = async () => {
    const { growPanel, parentConnection } = await import('../src/model/ops');
    const { panelEdges } = await import('../src/model/edges');
    const { d, id } = cube(60, MATERIALS[3]);
    reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'boards', open: [`${id}:top`] });
    const front = d.order.find((x) => d.panels[x].src?.face === `${id}:+z`)!;
    const used = (key: string) => Object.values(d.connections).some((c) => (c.a.panelId === front && c.a.edge === key) || (c.b.panelId === front && c.b.edge === key));
    const free = panelEdges(d.panels[front]).map((e) => e.key).find((key) => !used(key))!;
    const g = growPanel(d, front, free, { height: 30, angle: 90, dir: 'up', kind: 'finger' })!;
    expect(parentConnection(d, g.panelId)?.a.panelId).toBe(front);
    return { d, id, front, child: g.panelId, parentConnection };
  };

  it('T9: a board grown by hand off a made board is joined to it again after a remake', async () => {
    const { d, id, front, child, parentConnection } = await grownOff();
    // made 20 mm taller: the front wall is made again under the same key, and the board follows its top edge
    d.sculpt!.shapes[id].size![1] = 80;
    const r = reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'boards', open: [`${id}:top`] });
    expect(d.panels[child]).toBeTruthy();
    expect(parentConnection(d, child)?.a.panelId).toBe(front);
    expect(r.lost!.boards).toEqual([]);
    // it lies on the new top edge (it stood at 60 before)
    expect(Math.max(...ys(d, child))).toBeGreaterThan(76);
  });

  it('T9: one whose parent face is gone is listed once, and left where it was', async () => {
    const { d, id, child, parentConnection } = await grownOff();
    const r = reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'boards', open: [`${id}:top`, `${id}:+z`] });
    expect(d.panels[child]).toBeTruthy();
    expect(parentConnection(d, child)).toBeUndefined();
    expect(r.lost!.boards).toEqual([child]);
  });
});

describe('a lid that does not fit, and a closed model’s walls (U1, T7 and T8)', () => {
  it('a lid deeper than the shape is tall says so, with the deepest that would fit and one to offer', async () => {
    const { polyFor } = await import('../src/make/run');
    const { d } = cube();
    expect(polyFor(d, { as: 'fold', lid: 20 }).lidMiss).toBeUndefined();
    const r = polyFor(d, { as: 'fold', lid: 80 });
    expect(r.lidMiss).toEqual({ max: 58, fit: 20 });
    // the whole shape is still made
    expect(Object.keys(r.P!.faces)).toHaveLength(6);
  });

  it('a wall of a closed made model offers no Extrude walls; a free board does', async () => {
    const { canExtrude } = await import('../src/ui/TrayUI');
    const { d } = cube(60, MATERIALS[3]);
    reassemble(d, shapePolyhedron(k, d.sculpt!), { as: 'boards' });
    expect(d.order.filter((id) => canExtrude(d, id))).toEqual([]);
    const free = createWaffleDesign(MATERIALS[3]);
    const { addRootPanel } = await import('../src/model/ops');
    const id = addRootPanel(free, -50, 30, 100, 60)!;
    expect(canExtrude(free, id)).toBe(true);
  });
});
