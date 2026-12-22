// The lines of a folded shape's net, read from the finished pieces (tests/netLines.ts): every two boards of a net are
// parted by a line, and every fold line has two joined parts beside it. Found with a cube cut at a corner: the notch's
// face unfolds into the empty corner of the L-shaped face it hangs from, and the edge it then lies along was not cut.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Design } from '../src/model/types';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, combineAs, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { reassemble } from '../src/model/reassemble';
import { buildPieces } from '../src/model/pieces';
import { facetsFor } from '../src/make/run';
import { MATERIALS } from '../src/model/materials';
import { kerfRead, looseEnds, netFaults } from './netLines';
import { compensatePiece } from '../src/export/prepare';
import { flattenContour, L, polygonContour } from '../src/geom/vec';
import type { TaggedContour } from '../src/geom/types';

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

type S = [kind: string, w: number, h: number, d: number, at?: [x: number, y: number, z: number], turn?: [axis: number, deg: number]];
/** `id` seeds the net: a shape has several, and each test reads the same ones every time. */
function made(mat: string, solids: S[], holes: S[], id = 'a'): Design {
  const m = MATERIALS.find((x) => x.id === mat)!;
  const d = createWaffleDesign(m);
  d.id = id;
  const add = ([kind, w, h, dd, at = [0, 0, 0], turn]: S, i: number) => {
    const s = { ...primitiveShape(kind as never, { x: at[0], z: at[2], y: at[1], w, d: dd } as never, h), id: `s${i}` } as Parameters<typeof addShape>[1];
    if (turn) {
      const q: [number, number, number, number] = [0, 0, 0, Math.cos((turn[1] * Math.PI) / 360)];
      q[turn[0]] = Math.sin((turn[1] * Math.PI) / 360);
      (s as { q?: number[] }).q = q;
    }
    return addShape(d, s);
  };
  const a = solids.map(add), b = holes.map((s, i) => add(s, i + solids.length));
  combineAs(d, a, b);
  const f = facetsFor({ as: 'fold' }, m);
  reassemble(d, shapePolyhedron(k, d.sculpt!, f.n, f.byShape), { as: 'fold' });
  return d;
}

const cube: S[] = [['box', 80, 80, 80]];
const CASES: [string, S[], S[]][] = [
  ['a cube with a corner cut out', cube, [['box', 40, 40, 40, [20, 40, 20]]]],
  ['a cube with a flat corner cut out', cube, [['box', 50, 20, 30, [20, 65, 30]]]],
  ['a cube with two corners cut out', cube, [['box', 40, 40, 40, [20, 40, 20]], ['box', 40, 40, 40, [-20, 0, -20]]]],
  ['a cube with an edge cut out', cube, [['box', 90, 30, 30, [0, 55, 30]]]],
  ['a cube with a slot', cube, [['box', 30, 40, 90, [0, 50, 0]]]],
  ['a cube with a pocket', cube, [['box', 40, 40, 40, [0, 50, 0]]]],
  ['a cube less a cylinder at a corner', cube, [['cylinder', 60, 40, 60, [40, 50, 40]]]],
  ['a cube cut by a turned box', cube, [['box', 60, 60, 60, [40, 50, 40], [1, 45]]]],
  ['a cube with a sloped cut', cube, [['box', 60, 60, 100, [45, 50, 0], [2, 30]]]],
  ['an L of two boxes', [['box', 100, 40, 40], ['box', 40, 100, 40, [-30, 0, 0]]], []],
  ['stairs', [['box', 90, 30, 60], ['box', 60, 60, 60, [-15, 0, 0]], ['box', 30, 90, 60, [-30, 0, 0]]], []],
  ['a plus', [['box', 120, 30, 40], ['box', 40, 30, 120]], []],
  ['a tower on a corner', [['box', 90, 40, 90], ['box', 45, 80, 45, [22.5, 0, 22.5]]], []],
  ['a roof with a corner cut out', [['roof', 80, 60, 80]], [['box', 40, 40, 40, [20, 30, 20]]]],
  // the owner's file (22 December 2026): a face's narrow leg beside a flap
  ['a small cube with a long corner cut out', [['box', 40, 40, 40]], [['box', 34, 20, 20, [3, 20, 10]]]],
  ['a cylinder with a notch', [['cylinder', 80, 80, 80]], [['box', 50, 40, 50, [25, 45, 25]]]],
];

/** Shapes whose net's outline touches itself, or nearly: found by cutting random ones, each refused or left joined before. */
const TIGHT: typeof CASES = [
  ['a roof with a box out of its side', [['roof', 58, 87, 83]], [['box', 50, 38, 20, [39, 38, -44], [1, 42]]]],
  ['a roof with a cylinder out of its slope', [['roof', 81, 73, 51]], [['cylinder', 38, 44, 18, [29, 46, -12], [0, 48]]]],
  ['a cylinder with a cylinder out of its edge', [['cylinder', 74, 99, 75]], [['cylinder', 44, 36, 24, [-44, 54, -42]]]],
  ['a box with two turned boxes cut out', [['box', 93, 91, 98]], [['box', 40, 38, 50, [35, 46, -14], [0, 23]], ['box', 53, 44, 41, [32, 35, 13], [1, 13]]]],
];

describe('the lines of a net', () => {
  for (const mat of ['card-0.5', 'corr-1.6'])
    it.each(CASES)(`${mat}: %s has every cut and fold it needs`, (_, solids, holes) => {
      expect(netFaults(made(mat, solids, holes))).toEqual([]);
    }, 20000);

  for (const mat of ['card-0.5', 'corr-1.6', 'corr-4'])
    it.each(CASES)(`${mat}: %s, each cut runs to the next line, with the kerf taken off too`, (_, solids, holes) => {
      for (const id of ['a', 'b', 'c']) {
        const d = made(mat, solids, holes, id);
        expect(looseEnds(d)).toEqual([]);
        expect(looseEnds(d, d.material.kerf, 0.15)).toEqual([]);
      }
    }, 20000);

  for (const mat of ['card-0.5', 'corr-1.6', 'corr-4'])
    it.each([...CASES, ...TIGHT])(`${mat}: %s can be cut with the kerf taken off, its outline true and no two parts left joined`, (_, solids, holes) => {
      for (const id of ['a', 'b', 'c']) {
        const r = kerfRead(made(mat, solids, holes, id));
        expect(r.ok).toBe(true);
        expect(r.size).toBeLessThan(0.002);
        expect(r.joined).toBeLessThan(1.55);
      }
    }, 20000);

  it('a face laid out in flat parts stays whole: no cut where they join', () => {
    // the slope with a hole in it comes as three flat parts; the net was cut between them, right across the face
    const [, solids, holes] = TIGHT[1];
    for (const mat of ['card-0.5', 'corr-1.6', 'corr-4'])
      for (const id of ['a', 'b', 'c']) {
        const d = made(mat, solids, holes, id);
        const flat = Object.values(d.connections).filter((c) => c.kind === 'fold' && Math.abs(c.angle - 180) < 0.1 && /slopeFront.*slopeFront/.test(c.id)).length;
        if (mat === 'card-0.5' && id === 'a') expect(flat).toBe(2);
        expect(netFaults(d).filter((f) => f.kind === 'cutJoin')).toEqual([]);
        expect(buildPieces(d).filter((q) => q.frag)).toEqual([]);
      }
  }, 20000);

  it('a flat board whose outline touches itself is still refused, with a cut line drawn on it too', () => {
    // a slot 0.05 mm wide, less than the kerf
    const pts = [[0, 0], [20, 0], [20, 20], [10.05, 20], [10.05, 5], [10, 5], [10, 20], [0, 20]].map(([x, y]) => ({ x, y }));
    const board: TaggedContour = { op: 'cut', role: 'outer', contour: polygonContour(pts) };
    const line: TaggedContour = { op: 'cut', role: 'line', contour: { closed: false, segs: [L({ x: 2, y: 2 }, { x: 8, y: 2 })] } };
    const fold: TaggedContour = { ...line, op: 'score' };
    expect(compensatePiece([board], 0.1).ok).toBe(false);
    expect(compensatePiece([board, line], 0.1).ok).toBe(false);
    // the same outline on a net: one cut down the gap
    const net = compensatePiece([board, fold], 0.1);
    expect(net.ok).toBe(true);
    const gap = net.contours.filter((c) => c.op === 'cut' && c.role === 'line').map((c) => flattenContour(c.contour));
    expect(gap.length).toBeGreaterThan(0);
    for (const l of gap) for (const q of l) expect(Math.abs(q.x - 10.025)).toBeLessThan(0.03);
  });

  it('a flap beside a face the crease slid over it starts where that face ends, and is cut free to its fold', () => {
    for (const mat of ['card-0.5', 'corr-1.6']) {
      const d = made(mat, [['box', 40, 40, 40]], [['box', 34, 20, 20, [3, 20, 10]]]);
      const kerf = d.material.kerf;
      for (const p of buildPieces(d)) {
        const outer = flattenContour(p.contours.find((c) => c.role === 'outer')!.contour, 0.05);
        const folds = p.contours.filter((c) => c.op === 'score').map((c) => flattenContour(c.contour));
        // no short cut under a face's end: a flap's corner lying there needed one (corrugated's own corners still may)
        const cuts = p.contours.filter((c) => c.op === 'cut' && c.role === 'line').map((c) => flattenContour(c.contour));
        if (mat === 'card-0.5') for (const [a, b] of cuts) expect(Math.hypot(b.x - a.x, b.y - a.y), `${mat}: a cut of ${JSON.stringify([a, b])}`).toBeGreaterThan(4);
        // a narrow wedge that ends on a fold is cut on to it when the outline moves out by half the kerf
        const cut = compensatePiece(p.contours, kerf).contours.filter((c) => c.op === 'cut').map((c) => { const q = flattenContour(c.contour, 0.05); return c.contour.closed ? [...q, q[0]] : q; });
        const reach = (q: { x: number; y: number }) => Math.min(...cut.flatMap((l) => l.slice(1).map((b, i) => {
          const a = l[i], dx = b.x - a.x, dy = b.y - a.y, s = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          return Math.hypot(q.x - a.x - s * dx, q.y - a.y - s * dy);
        })));
        for (const v of outer) if (folds.some((f) => f.some((q) => Math.hypot(q.x - v.x, q.y - v.y) < 1e-3))) expect(reach(v)).toBeLessThan(1.5 * kerf);
      }
    }
  });

  it('a flap set in on a sloped edge leaves no slit at its fold for the kerf to trip on', () => {
    const [, solids, holes] = CASES.find(([n]) => n === 'a roof with a corner cut out')!;
    for (const p of buildPieces(made('card-0.5', solids, holes))) expect(compensatePiece(p.contours, 0.1).ok).toBe(true);
  });

  it('a cube with a corner cut out: each notch face is cut from the face it unfolds into, along its whole edge', () => {
    const d = made('card-0.5', cube, [['box', 40, 40, 40, [20, 40, 20]]]);
    const slits = buildPieces(d).flatMap((p) => p.contours).filter((c) => c.op === 'cut' && c.role === 'line').map((c) => {
      const s = c.contour.segs[0];
      return Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    });
    expect(slits.filter((l) => l > 39 && l < 41).length).toBeGreaterThan(0);
  });

  it('a flap on a sloped edge stays on its board', () => {
    // its fold missed the board by 4e-7 mm: the flap was cut off, its fold drawn on the cut
    for (const mat of ['card-0.5', 'corr-1.6']) expect(buildPieces(made(mat, cube, [['box', 60, 60, 100, [45, 50, 0], [2, 30]]])).filter((p) => p.frag)).toEqual([]);
  });
});
