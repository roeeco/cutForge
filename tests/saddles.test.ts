// SHAPES_STUDIO_PLAN.md E9: at a saddle vertex the faces fan past 360°, so a net that keeps them all together around
// it overlaps itself. Lamina tests a net by union area for this, because shapely's predicates miss it; the unfolder here
// already measures each pair's shared area exactly (separating axes for convex pairs, polygon clipping otherwise), which
// sees the fan. These shapes hold it to that: the union of each piece's faces is the sum of their areas, and the made
// model passes the export's overlap check.
import { beforeAll, describe, expect, it } from 'vitest';
import polygonClipping from 'polygon-clipping';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { unfold } from '../src/model/unfold';
import { reassemble } from '../src/model/reassemble';
import { netOverlaps } from '../src/model/pieces';
import { facetsFor } from '../src/make/run';
import { MATERIALS } from '../src/model/materials';
import { applyX } from '../src/geom/vec';
import type { Polyhedron } from '../src/model/polyhedron';
import type { Design, P2, Shape3 } from '../src/model/types';

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

type S = Omit<Shape3, 'id' | 'name'>;
const s45 = Math.SQRT1_2;
const P = (kind: Parameters<typeof primitiveShape>[0], w: number, h: number, d: number, at: [number, number, number] = [0, 0, 0], extra: Partial<S> = {}): S => ({ ...primitiveShape(kind, { x: at[0], z: at[2], y: at[1], w, d }, h), ...extra });
const SHAPES: [string, S[]][] = [
  ['L', [P('box', 100, 40, 40), P('box', 40, 100, 40, [-30, 0, 0])]],
  ['plus', [P('box', 120, 30, 40), P('box', 40, 30, 120)]],
  ['T-pipe', [P('cylinder', 40, 100, 40), P('cylinder', 30, 90, 30, [0, 60, -45], { q: [s45, 0, 0, s45] })]],
  ['cross-pipe', [P('cylinder', 40, 100, 40), P('cylinder', 40, 120, 40, [0, 50, -60], { q: [s45, 0, 0, s45] })]],
];

function design(mid: string, shapes: S[]) {
  const m = MATERIALS.find((x) => x.id === mid)!;
  const d: Design = createWaffleDesign(m);
  d.id = 'saddle';
  groupShapes(d, shapes.map((s) => addShape(d, s)));
  const f = facetsFor({ as: 'fold' }, m);
  return { d, m, poly: shapePolyhedron(k, d.sculpt!, f.n, f.byShape) };
}

/** The vertices whose faces' corners add up past 360°. */
function saddles(poly: Polyhedron): number {
  const sum = new Map<string, number>();
  for (const f of Object.values(poly.faces)) {
    const r = f.outer, n = r.length;
    let a2 = 0;
    for (let i = 0; i < n; i++) a2 += r[i].x * r[(i + 1) % n].y - r[(i + 1) % n].x * r[i].y;
    for (let i = 0; i < n; i++) {
      const a = r[(i + n - 1) % n], b = r[i], c = r[(i + 1) % n];
      const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
      const corner = Math.PI - Math.atan2(Math.sign(a2) * (ux * vy - uy * vx), ux * vx + uy * vy);
      const key = [0, 1, 2].map((j) => (f.frame.o[j] + f.frame.u[j] * b.x + f.frame.v[j] * b.y).toFixed(2)).join(',');
      sum.set(key, (sum.get(key) ?? 0) + corner);
    }
  }
  return [...sum.values()].filter((s) => s > 2 * Math.PI + 1e-3).length;
}

const ringArea = (r: [number, number][]) => {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return Math.abs(a / 2);
};
/** What a piece's faces cover twice: the sum of their areas less the area of their union. */
function doubled(rings: P2[][]): number {
  const sum = rings.reduce((s, r) => s + ringArea([...r.map((p) => [p.x, p.y] as [number, number]), [r[0].x, r[0].y]]), 0);
  for (const g of [1e-6, 1e-5, 1e-4]) {
    const sn = (v: number) => Math.round(v / g) * g;
    try {
      const u = polygonClipping.union(...(rings.map((r) => [[...r.map((p) => [sn(p.x), sn(p.y)] as [number, number]), [sn(r[0].x), sn(r[0].y)]]]) as [polygonClipping.Polygon]));
      return sum - u.reduce((s, poly) => s + poly.reduce((s2, r, i) => s2 + (i ? -1 : 1) * ringArea(r as [number, number][]), 0), 0);
    } catch {
      /* the next grid */
    }
  }
  throw new Error('union failed');
}

describe('E9: saddle vertices', () => {
  for (const mid of ['card-0.5', 'corr-1.6'])
    for (const [name, shapes] of SHAPES)
      it(`${name} in ${mid}: no piece of the net covers any place twice`, () => {
        const { d, m, poly } = design(mid, shapes);
        expect(saddles(poly)).toBeGreaterThan(0);
        const u = unfold(poly, { sheet: { w: m.sheetW - 20, h: m.sheetH - 20 }, flap: () => 0, seed: d.id });
        for (const I of u.islands) expect(doubled(I.map((f) => poly.faces[f].outer.map((p) => applyX(u.place[f], p))))).toBeLessThan(1e-3);
        reassemble(d, poly, { as: 'fold' });
        expect(netOverlaps(d)).toEqual([]);
      });
});
