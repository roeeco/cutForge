// An upright divider across a leaning one, in half-slots along the lean (PLYWOOD_ENGINE_PLAN.md 7a): the foot's tabs
// and flaps keep clear of the slot's mouth, so the two slide together. (The leaning board was missing from what a foot
// keeps clear of: a tab could lie across the mouth, closing the slot in the cut piece, with no message.)
// Where the stock is too thin for such slots, the edit runs the two into each other and is refused.
import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import * as ops from '../src/model/ops';
import { materialById, tOf } from '../src/model/materials';
import { buildPieces } from '../src/model/pieces';
import { validate } from '../src/model/validate';
import { lockedCrossings } from '../src/model/crossOrder';
import { checkEdit } from '../src/easy/afterEdit';
import { toWorld } from '../src/model/frame';
import { panelShape } from '../src/views/three-geom';
import { pointInPolygon } from '../src/geom/vec';
import { v3add, v3dot, v3mul, v3sub } from '../src/geom/v3';
import type { Design, V3 } from '../src/model/types';

/** A walled 160 × 110 base, a divider at `x` leaning `tilt`°, and an upright one across it. */
function crossed(mat: string, x: number, tilt: number, feet?: 'glue') {
  let base = '', lean = '', across = '';
  const before = produce(ops.createDesign(materialById(mat)!), (d: Design) => {
    base = ops.addRootPanel(d, -80, 55, 160, 110)!;
    ops.addTray(d, base, 45);
    if (feet) ops.setDividerFeet(d, feet);
    lean = ops.addDividerLine(d, base, { x, y: 10 }, { x, y: 100 }, 35)!;
    ops.setPlacedTurn(d, lean, { tilt });
  });
  const d = produce(before, (n: Design) => void (across = ops.addDividerLine(n, base, { x: 5, y: 55 }, { x: 155, y: 55 }, 35)!));
  return { before, d, lean, across };
}

/** Holes cut in a board's piece: a divider has none of its own, so one is a slot closed off. */
const holes = (d: Design, id: string) =>
  buildPieces(d).filter((p) => p.panels.some((q) => q.panelId === id)).flatMap((p) => p.contours.filter((c) => c.op === 'cut' && c.role === 'hole')).length;

/** Points of board `a`, moved by `mv`, inside board `b`. */
function inside(d: Design, a: string, b: string, mv: V3): number {
  const A = d.panels[a], B = d.panels[b], sa = panelShape(d, A), sb = panelShape(d, B);
  const n = (p: typeof A): V3 => v3sub(toWorld(p.frame, 0, 0, 1), toWorld(p.frame, 0, 0, 0));
  const all = sa.rings.flat(), xs = all.map((q) => q.x), ys = all.map((q) => q.y);
  const tA = tOf(d, a), tB = tOf(d, b), nA = n(A), nB = n(B);
  let hits = 0;
  for (let x = Math.min(...xs) + 0.25; x < Math.max(...xs); x += 0.5)
    for (let y = Math.min(...ys) + 0.25; y < Math.max(...ys); y += 0.5) {
      if (!sa.rings.some((r) => pointInPolygon({ x, y }, r)) || sa.holes.some((h) => pointInPolygon({ x, y }, h))) continue;
      for (const k of [0.1, 0.5, 0.9]) {
        const r = v3sub(v3add(v3add(toWorld(A.frame, x, y, 0), v3mul(nA, k * tA)), mv), B.frame.o);
        const z = v3dot(r, nB), q = { x: v3dot(r, B.frame.u), y: v3dot(r, B.frame.v) };
        if (z > 0.05 && z < tB - 0.05 && sb.rings.some((g) => pointInPolygon(q, g)) && !sb.holes.some((h) => pointInPolygon(q, h))) hits++;
      }
    }
  return hits;
}

describe('an upright divider across a leaning one', () => {
  for (const mat of ['ply-3', 'ply-6', 'corr-4'])
    for (const tilt of [5, 12, -12])
      it(`${mat}, ${tilt}°: half-slotted, neither slot closed by a tab, wherever they cross`, { timeout: 30_000 }, () => {
        for (const x of [30, 40, 50, 60, 75, 90, 120]) {
          const { d, lean, across } = crossed(mat, x, tilt);
          expect(Object.values(d.connections).filter((c) => c.kind === 'halflap' && c.geom), `${x}, ${tilt}°`).toHaveLength(1);
          expect(validate(d).map((i) => i.key), `${x}, ${tilt}°`).toEqual([]);
          expect([holes(d, lean), holes(d, across)], `${x}, ${tilt}°`).toEqual([0, 0]);
        }
      });

  it('corrugated 4 mm with its feet glued: the flaps leave the slot open', { timeout: 30_000 }, () => {
    for (const x of [30, 50, 60, 90]) {
      const { d, lean, across } = crossed('corr-4', x, 12, 'glue');
      expect([holes(d, lean), holes(d, across)], `${x}`).toEqual([0, 0]);
    }
  });

  it('the two slide together along the lean, touching nowhere on the way', { timeout: 30_000 }, () => {
    for (const x of [30, 50, 60]) {
      const { d, lean, across } = crossed('ply-3', x, 12);
      for (const s of [0, 1, 3, 10, 20]) expect(inside(d, across, lean, v3mul(d.panels[lean].frame.v, s)), `${x}, ${s} mm out`).toBe(0);
    }
  });

  it.each(['card-0.5', 'corr-1.6'])('%s: too thin to slot at an angle, so the edit is refused', (mat) => {
    const { before, d } = crossed(mat, 50, 12);
    expect(checkEdit(before, d).broke.map((i) => i.key)).toEqual(['val.collide']);
  });
});

/** A walled box with dividers along each way, upright, then leant by `ta` and `tc`. */
function grid(mat: string, xs: number[], ta: number[], ys: number[], tc: number[]) {
  const A: string[] = [], C: string[] = [];
  const before = produce(ops.createDesign(materialById(mat)!), (d: Design) => {
    const base = ops.addRootPanel(d, -80, 55, 160, 110)!;
    ops.addTray(d, base, 45);
    for (const x of xs) A.push(ops.addDividerLine(d, base, { x, y: 10 }, { x, y: 100 }, 35)!);
    for (const y of ys) C.push(ops.addDividerLine(d, base, { x: 10, y }, { x: 150, y }, 35)!);
  });
  const d = produce(before, (n: Design) => {
    A.forEach((id, i) => ta[i] && expect(ops.setPlacedTurn(n, id, { tilt: ta[i] })).toBe(true));
    C.forEach((id, i) => tc[i] && expect(ops.setPlacedTurn(n, id, { tilt: tc[i] })).toBe(true));
  });
  return { before, d, A, C };
}
const keys = (d: Design) => validate(d).map((i) => i.key);

describe('a divider leant after it crosses another (22 December 2026)', () => {
  for (const mat of ['ply-3', 'ply-6', 'corr-4'])
    it(`${mat}: either one, a little or a lot, either way: clean, clear of the other, slots open`, { timeout: 60_000 }, () => {
      for (const [ta, tc] of [[1, 0], [-2, 0], [12, 0], [22, 0], [-22, 0], [0, 2], [0, -12], [0, 30], [12, -12]]) {
        const { d, A, C } = grid(mat, [80], [ta], [55], [tc]);
        const at = `${ta}°, ${tc}°`;
        expect(keys(d), at).toEqual([]);
        expect([holes(d, A[0]), holes(d, C[0])], at).toEqual([0, 0]);
        expect(inside(d, A[0], C[0], [0, 0, 0]), at).toBe(0);
      }
    });

  it('stood upright again, it is as it was', () => {
    const { before, d, A } = grid('ply-3', [80], [12], [55], [0]);
    const back = produce(d, (n: Design) => void ops.setPlacedTurn(n, A[0], { tilt: 0 }));
    const geom = (x: Design) => Object.values(x.connections).find((c) => c.kind === 'halflap')!.geom;
    expect(geom(back)).toEqual(geom(before));
  });

  it('a grid leaning one way goes together, each row at its own lean', () => {
    expect(lockedCrossings(grid('ply-3', [50, 110], [0, 0], [35, 75], [0, 0]).d)).toEqual([]);
    for (const [ta, tc] of [[[12, 12], [0, 0]], [[12, -12], [0, 0]], [[0, 0], [10, -15]], [[12, 12], [12, 12]]]) expect(keys(grid('ply-3', [50, 110], ta, [35, 75], tc).d), `${ta} / ${tc}`).toEqual([]);
  });

  it('a grid with one leaning each way cannot be slid together: refused', () => {
    const { before, d, A, C } = grid('ply-3', [50, 110], [12, 0], [35, 75], [12, 0]);
    expect(lockedCrossings(d).map((g) => [...g].sort())).toEqual([[...A, ...C].sort()]);
    expect(checkEdit(before, d).broke.map((i) => i.key)).toEqual(['val.crossLocked']);
  });

  it('two crossing only each other, both leaning, still go together', () => {
    expect(lockedCrossings(grid('ply-3', [80], [12], [55], [12]).d)).toEqual([]);
  });
});
