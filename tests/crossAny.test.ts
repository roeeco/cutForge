// PLYWOOD_ENGINE_PLAN.md 7a, 7b: two plywood boards crossing at an angle their slots would not share (an upright fin
// through a level ring) are half-slotted along the line their mid-planes cross on, each from its own edge to the
// middle, so they slide together; a pair that could not slide together is refused with its reason. The crossings made
// before are made as before (tests/fingerprints).
import { describe, expect, it } from 'vitest';
import { materialById } from '../src/model/materials';
import { addFreePanel, connectSeams, createDesign, solve } from '../src/model/ops';
import { validate } from '../src/model/validate';
import { crossAny, crossWhy } from '../src/model/seams';
import type { Design, V3 } from '../src/model/types';

const PLY = materialById('ply-3')!;
const t = PLY.thickness;

/** A level plate 160 mm square at y = 50 with a round hole 100 across (as a polygon), centred on the origin. */
function ring(d: Design) {
  const hole = Array.from({ length: 48 }, (_, i) => ({ x: 80 + 50 * Math.cos((2 * Math.PI * i) / 48), y: 80 + 50 * Math.sin((2 * Math.PI * i) / 48) }));
  return addFreePanel(d, { frame: { o: [-80, 50, 80], u: [1, 0, 0], v: [0, 0, -1] }, side: 1, outer: [{ x: 0, y: 0 }, { x: 160, y: 0 }, { x: 160, y: 160 }, { x: 0, y: 160 }], holes: [hole] })!;
}

/** An upright fin turned `deg` off the x axis about the y axis, its mid-plane through the origin, from r0 to r1 along it. */
function fin(d: Design, deg: number, r0: number, r1: number) {
  const a = (deg * Math.PI) / 180;
  const u: V3 = [Math.cos(a), 0, -Math.sin(a)];
  const n: V3 = [Math.sin(a), 0, Math.cos(a)];
  const o: V3 = [u[0] * r0 - (n[0] * t) / 2, 0, u[2] * r0 - (n[2] * t) / 2];
  return addFreePanel(d, { frame: { o, u, v: [0, 1, 0] }, side: 1, outer: [{ x: 0, y: 0 }, { x: r1 - r0, y: 0 }, { x: r1 - r0, y: 100 }, { x: 0, y: 100 }] })!;
}

describe('crossing at any pair of planes (7a)', () => {
  for (const deg of [0, 30]) {
    it(`a fin ending at the plate's edge, ${90 - deg}° to it: half-slotted, clean`, () => {
      const d = createDesign(PLY);
      const R = ring(d);
      // the fin ends where the plate does along its line (its outer edge, or the square's side at an angle)
      const end = 80 / Math.cos((deg * Math.PI) / 180);
      const F = fin(d, deg, 30, end);
      solve(d);
      connectSeams(d, F);
      solve(d);
      const c = Object.values(d.connections).find((x) => x.kind === 'halflap');
      expect(c).toBeTruthy();
      expect(c!.geom?.cuts).toHaveLength(2);
      expect(validate(d).map((i) => i.key)).toEqual([]);
      expect(crossAny(d.panels[F], d.panels[R], t, t)!.sin).toBeCloseTo(1, 6);
    });
  }

  it('the slot is wider at an angle between the planes (t / sin + t · cot)', () => {
    const d = createDesign(PLY);
    const R = ring(d);
    // a fin leaning 60° from level, so the planes meet at 60°
    const F = addFreePanel(d, { frame: { o: [30, 0, -t / 2], u: [1, 0, 0], v: [0, Math.sin(Math.PI / 3), Math.cos(Math.PI / 3)] }, side: 1, outer: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 100 }, { x: 0, y: 100 }] })!;
    solve(d);
    const any = crossAny(d.panels[F], d.panels[R], t, t);
    expect(crossWhy(d.panels[F], d.panels[R], t, t)).toBeNull();
    expect(any!.sin).toBeCloseTo(Math.sin(Math.PI / 3), 3);
  });
});

describe('refused, with a reason (7b)', () => {
  it('a fin running through the plate both ways cannot slide in: locked', () => {
    const d = createDesign(PLY);
    const R = ring(d);
    const F = fin(d, 0, 30, 120);
    solve(d);
    expect(crossAny(d.panels[F], d.panels[R], t, t)).toBeNull();
    expect(crossWhy(d.panels[F], d.panels[R], t, t)).toBe('locked');
  });

  it('boards apart do not cross', () => {
    const d = createDesign(PLY);
    const R = ring(d);
    const F = fin(d, 0, 200, 260);
    solve(d);
    expect(crossWhy(d.panels[F], d.panels[R], t, t)).toBe('apart');
  });
});
