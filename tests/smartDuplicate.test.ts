// Smart duplicate (src/sculpt/repeat.ts): duplicate, change the copy, and duplicating again repeats that change.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Design, V3 } from '../src/model/types';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, duplicateShapes, groupShapes, moveShapes, primitiveShape, turnShapes, worldPose } from '../src/sculpt/ops';
import { worldBox } from '../src/sculpt/box';
import { scaleShape, scaleShapes } from '../src/sculpt/scale';
import { copyStep, repeatStep, type CopyStep } from '../src/sculpt/repeat';

beforeAll(async () => void (await kernel()));

const box = (d: Design, x = 0, w = 20, h = 20, dd = 20) => addShape(d, primitiveShape('box', { x, z: 0, w, d: dd }, h));
/** Duplicate in place, change the copy, then repeat `n` times: every top shape's ids, the first ones first. */
function run(d: Design, ids: string[], change: (copies: string[]) => void, n: number): string[][] {
  const out = [ids];
  let to = duplicateShapes(d, ids, [0, 0, 0]);
  let step = copyStep(d.sculpt!, ids, to) as CopyStep;
  change(to);
  out.push(to);
  for (let i = 0; i < n; i++) {
    const next = repeatStep(d, step);
    step = copyStep(d.sculpt!, to, next) as CopyStep;
    out.push((to = next));
  }
  return out;
}
const mid = (d: Design, id: string): V3 => {
  const b = worldBox(d.sculpt!, id)!;
  return [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) as V3;
};
const near = (a: number[], b: number[], tol = 1) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], tol === 1 ? 3 : 2));

describe('smart duplicate', () => {
  it('a move repeats: an even row', () => {
    const d = createWaffleDesign();
    const r = run(d, [box(d)], (c) => moveShapes(d, c, [30, 0, 5]), 5);
    r.forEach(([id], i) => near(mid(d, id), [30 * i, 10, 5 * i]));
    expect(d.sculpt!.order.length).toBe(7);
  });

  it('a turn repeats about the same middle: a fan', () => {
    const d = createWaffleDesign();
    const r = run(d, [box(d, 0, 60, 20, 10)], (c) => turnShapes(d, c, [0, 1, 0], 30, [0, 0, 0]), 4);
    r.forEach(([id], i) => {
      near(mid(d, id), [0, 10, 0]);
      const q = worldPose(d.sculpt!, id).q;
      expect((2 * Math.atan2(q[1], q[3]) * 180) / Math.PI).toBeCloseTo(30 * i, 3);
    });
  });

  it('a move with a turn goes round: twelve steps of 30° close the ring', () => {
    const d = createWaffleDesign();
    const r = run(d, [box(d, 100)], (c) => turnShapes(d, c, [0, 1, 0], 30, [0, 0, 0]), 11);
    r.forEach(([id], i) => near(mid(d, id), [100 * Math.cos((i * Math.PI) / 6), 10, -100 * Math.sin((i * Math.PI) / 6)], 2));
  });

  it('a smaller block on top repeats as a tower whose blocks touch', () => {
    const d = createWaffleDesign();
    const r = run(d, [box(d, 0, 40, 40, 40)], ([c]) => {
      scaleShape(d, c, [0.8, 0.8, 0.8], [0, 0, 0]);
      moveShapes(d, [c], [0, 40, 0]);
    }, 3);
    const b = r.map(([id]) => worldBox(d.sculpt!, id)!);
    b.forEach((x, i) => expect(x.max[0] - x.min[0]).toBeCloseTo(40 * 0.8 ** i, 3));
    for (let i = 1; i < b.length; i++) expect(b[i].min[1]).toBeCloseTo(b[i - 1].max[1], 3);
  });

  it('one side made longer repeats on that side only, a turned shape too', () => {
    const d = createWaffleDesign();
    const id = box(d);
    turnShapes(d, [id], [0, 1, 0], 40, [0, 0, 0]);
    const r = run(d, [id], ([c]) => scaleShape(d, c, [1, 1.5, 1], [0, 0, 0]), 2);
    expect(r.map(([x]) => d.sculpt!.shapes[x].size)).toEqual([[20, 20, 20], [20, 30, 20], [20, 45, 20], [20, 67.5, 20]]);
    r.forEach(([x]) => expect(worldBox(d.sculpt!, x)!.min[1]).toBeCloseTo(0, 3));
  });

  it('several shapes repeat together, scaled about one point', () => {
    const d = createWaffleDesign();
    const r = run(d, [box(d, 100, 10), box(d, 200, 10)], (c) => scaleShapes(d, c, [0.5, 0.5, 0.5], [0, 0, 0]), 2);
    r.forEach(([a, b], i) => {
      expect(mid(d, a)[0]).toBeCloseTo(100 * 0.5 ** i, 3);
      expect(mid(d, b)[0]).toBeCloseTo(200 * 0.5 ** i, 3);
    });
  });

  it('a group, members and all; and shapes inside a turned group', () => {
    const d = createWaffleDesign();
    const g = groupShapes(d, [box(d), box(d, 30)])!;
    const r = run(d, [g], (c) => turnShapes(d, c, [0, 1, 0], 90, [100, 0, 0]), 2);
    r.forEach(([id]) => expect(d.sculpt!.shapes[id].children!.length).toBe(2));
    near(mid(d, r[2][0]), [185, 10, 0]);
    turnShapes(d, [g], [0, 1, 0], 90, [0, 0, 0]);
    const inside = run(d, [d.sculpt!.shapes[g].children![0]], (c) => moveShapes(d, c, [0, 0, 7]), 3);
    const z = inside.map(([id]) => mid(d, id)[2]);
    z.slice(1).forEach((x, i) => expect(x - z[i]).toBeCloseTo(7, 3));
  });

  it('a copy that was not changed has no step, and makes no hidden copies', () => {
    const d = createWaffleDesign();
    const a = box(d);
    const to = duplicateShapes(d, [a], [0, 0, 0]);
    expect(repeatStep(d, copyStep(d.sculpt!, [a], to)!)).toEqual([]);
    expect(d.sculpt!.order.length).toBe(2);
  });
});
