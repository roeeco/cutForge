// SHAPES_STUDIO_PLAN.md P5–P7: what a shape snaps to (corners, edges, faces), and where a move, a turn and a size
// handle land near them.
import { beforeAll, describe, expect, it } from 'vitest';
import { addShape, createWaffleDesign, primitiveShape, turnShapes } from '../src/sculpt/ops';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { MATERIALS } from '../src/model/materials';
import { faceAtHit, featuresOf, meshFeatures, snapAxis, snapOnFace, snapTranslate, snapTurn } from '../src/sculpt/snap';
import type { Design, V3 } from '../src/model/types';

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function scene(): { d: Design; a: string; b: string } {
  const d = createWaffleDesign(MATERIALS[3]);
  // a: 40 × 40 × 20 at the origin; b: 60 × 60 × 30, its left side at x = 50
  const a = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 40, d: 40 }, 20));
  const b = addShape(d, primitiveShape('box', { x: 80, z: 0, w: 60, d: 60 }, 30));
  return { d, a, b };
}

describe('features of a shape', () => {
  it('a box: 8 corners, 12 edges and their middles, 6 faces', () => {
    const { d, a } = scene();
    const f = featuresOf(k, d.sculpt!, a)!;
    expect(f.corners.length).toBe(8);
    expect(f.edges.length).toBe(12);
    expect(f.mids.length).toBe(12);
    expect(f.faces.length).toBe(6);
    const top = f.faces.find((x) => x.n[1] > 0.99)!;
    expect(top.c[1]).toBeCloseTo(20);
    expect(top.segs.length).toBe(4);
    expect(top.corners.length).toBe(4);
  });
  it('a round cylinder: its two ends are faces, its rim has no corners', () => {
    const d = createWaffleDesign(MATERIALS[3]);
    const c = addShape(d, primitiveShape('cylinder', { x: 0, z: 0, w: 40, d: 40 }, 30));
    const f = featuresOf(k, d.sculpt!, c)!;
    expect(f.faces.filter((x) => Math.abs(x.n[1]) > 0.99).length).toBe(2);
    expect(f.corners.length).toBe(0);
    expect(f.edges.length).toBeGreaterThan(8);
  });
  it('a mesh without face ids is grouped by plane', () => {
    // a unit square in two triangles, and a fold down at x = 1
    const pos = [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, -1, 0, 1, -1, 1];
    const tri = [0, 2, 1, 0, 3, 2, 1, 2, 5, 1, 5, 4];
    const f = meshFeatures(pos, 3, tri, null, I);
    expect(f.faces.length).toBe(2);
    expect(f.edges.length).toBe(1);
  });
});

describe('snapping a move', () => {
  it("on the floor: a's right side comes flush against b's left side, and lines up with its middle", () => {
    const { d, a, b } = scene();
    const fa = featuresOf(k, d.sculpt!, a)!, fb = featuresOf(k, d.sculpt!, b)!;
    // a's right side is at x = 20; b's left at 50: moved 28.5 right, 1.2 forward
    const r = snapTranslate(fa, [fb], [28.5, 0, 1.2], [X, Z], 3, { floor: true });
    expect(r.t[0]).toBeCloseTo(30);
    expect(r.t[2]).toBeCloseTo(0);
    expect(r.marks.map((m) => m.kind)).toContain('flush');
  });
  it('corner on corner beats a face', () => {
    const { d, a, b } = scene();
    const fa = featuresOf(k, d.sculpt!, a)!, fb = featuresOf(k, d.sculpt!, b)!;
    // a's corner (20, 0, 20) towards b's (50, 0, -30): offset (30, 0, -50)
    const r = snapTranslate(fa, [fb], [29.2, 0, -49.1], [X, Z], 3, { floor: true });
    expect(r.t[0]).toBeCloseTo(30);
    expect(r.t[2]).toBeCloseTo(-50);
    expect(r.marks[0].kind).toBe('vertex');
  });
  it("a lift lands on b's top, and nothing snaps far off", () => {
    const { d, a, b } = scene();
    const fa = featuresOf(k, d.sculpt!, a)!, fb = featuresOf(k, d.sculpt!, b)!;
    const over = snapTranslate(fa, [fb], [70, 29, 0], [Y], 3, { floor: true });
    expect(over.t[1]).toBeCloseTo(30);
    const far = snapTranslate(fa, [fb], [-200, 0, 300], [X, Z], 3, { floor: true });
    expect(far.t).toEqual([-200, 0, 300]);
  });
  it('a turned shape: a sloped face slides flush onto a parallel sloped face', () => {
    const { d, a, b } = scene();
    turnShapes(d, [a], Y, 30, [0, 0, 0]);
    turnShapes(d, [b], Y, 30, [80, 0, 0]);
    const fa = featuresOf(k, d.sculpt!, a)!, fb = featuresOf(k, d.sculpt!, b)!;
    // along x only: some offset puts a's turned side on b's
    const side = fa.faces.find((f) => f.n[0] > 0.8)!;
    const other = fb.faces.find((f) => f.n[0] < -0.8)!;
    const gap = ((other.c[0] - side.c[0]) * side.n[0] + (other.c[2] - side.c[2]) * side.n[2]) / side.n[0];
    const r = snapTranslate(fa, [fb], [gap - 1.5, 0, 0], [X], 3);
    expect(r.t[0]).toBeCloseTo(gap, 3);
    expect(r.marks[0].kind).toBe('flush');
  });
});

describe('snapping a turn', () => {
  it("a face turns parallel to a turned shape's face near the step", () => {
    const { d, a, b } = scene();
    turnShapes(d, [b], Y, 37, [80, 0, 0]);
    const fa = featuresOf(k, d.sculpt!, a)!, fb = featuresOf(k, d.sculpt!, b)!;
    const r = snapTurn(fa, [fb], Y, 35, 4)!;
    expect(r).toBeTruthy();
    expect(r.deg).toBeCloseTo(37, 1);
    expect(r.mark.kind).toBe('parallel');
    // the result: a turned by it is parallel
    turnShapes(d, [a], Y, r.deg, [0, 0, 0]);
    const fa2 = featuresOf(k, d.sculpt!, a)!;
    const n = fb.faces.find((f) => Math.abs(f.n[1]) < 0.1)!.n;
    expect(fa2.faces.some((f) => Math.abs(f.n[0] * n[0] + f.n[1] * n[1] + f.n[2] * n[2]) > 0.9999)).toBe(true);
    expect(snapTurn(fa, [fb], Y, 15, 4)).toBeNull();
  });
});

describe('snapping a size handle and a point on a face', () => {
  it("a width handle stops at b's left side", () => {
    const { d, a, b } = scene();
    const fb = featuresOf(k, d.sculpt!, b)!;
    const r = snapAxis([fb], I, 0, 48.6, 3, I, [48.6, 0, 0])!;
    expect(r.x).toBeCloseTo(50);
    void a;
  });
  it("on b's top: its middle, an edge's middle, a corner", () => {
    const { d, b } = scene();
    const fb = featuresOf(k, d.sculpt!, b)!;
    const top = faceAtHit(fb, [81, 30, 2], [0, 1, 0])!;
    expect(top).toBeTruthy();
    expect(snapOnFace(top, [81, 30, 2], 4)!.mark.kind).toBe('centre');
    expect(snapOnFace(top, [108.5, 30, 1], 4)!.p[0]).toBeCloseTo(110);
    expect(snapOnFace(top, [109, 30, 29], 4)!.mark.kind).toBe('vertex');
    expect(snapOnFace(top, [95, 30, 15], 4)).toBeNull();
  });
});
