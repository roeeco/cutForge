// S1 (SHAPES_STUDIO_PLAN.md): a quarter turn from the card keeps the shape on the floor.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { turnQuarter } from '../src/sculpt/arrange';
import { worldBox } from '../src/sculpt/box';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';

beforeAll(async () => {
  await kernel();
}, 60_000);

describe('turnQuarter', () => {
  it('stands a torus on its side, on the floor', () => {
    const d = createWaffleDesign();
    const id = addShape(d, primitiveShape('torus', { x: 0, z: 0, w: 60, d: 60 }, 10));
    const before = worldBox(d.sculpt!, id)!;
    turnQuarter(d, [id], 0);
    const after = worldBox(d.sculpt!, id)!;
    expect(after.min[1]).toBeCloseTo(before.min[1], 4);
    expect(after.max[1] - after.min[1]).toBeCloseTo(before.max[0] - before.min[0], 1);
    expect(after.max[2] - after.min[2]).toBeCloseTo(before.max[1] - before.min[1], 1);
  });
  it('spins about the middle without leaving the spot', () => {
    const d = createWaffleDesign();
    const id = addShape(d, primitiveShape('box', { x: 30, z: 0, w: 80, d: 40 }, 20));
    const b = worldBox(d.sculpt!, id)!;
    turnQuarter(d, [id], 1);
    const a = worldBox(d.sculpt!, id)!;
    expect((a.min[0] + a.max[0]) / 2).toBeCloseTo((b.min[0] + b.max[0]) / 2, 4);
    expect(a.max[0] - a.min[0]).toBeCloseTo(40, 3);
    expect(a.max[2] - a.min[2]).toBeCloseTo(80, 3);
  });
});
