import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, kernelNow } from '../src/sculpt/kernel';
import { buildSolid, meshArrays } from '../src/sculpt/build';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import {
  extractFeatures2D,
  extractSharpFeatures3D,
  longestCutPlanEdgeMm,
  measure2D,
  measure3D,
  snap2DTarget,
  snap3DTarget,
} from '../src/model/ruler';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, solve } from '../src/model/ops';

beforeAll(async () => {
  await kernel();
});

describe('3D sharp feature extraction & snapping', () => {
  it('extracts 8 vertices and 12 merged full-length edges for a box (no diagonal triangle edges)', () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(MATERIALS[3]);
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 40 }, 30));
    const ma = meshArrays(buildSolid(k, d.sculpt!));
    const f = extractSharpFeatures3D([{ pos: ma.pos, idx: ma.idx }], 25);
    expect(f.vertices).toHaveLength(8);
    expect(f.edges).toHaveLength(12);
    expect(f.centers).toHaveLength(0);
    const lens = f.edges.map((e) => Math.round(e.len)).sort((a, b) => a - b);
    expect(lens).toEqual([30, 30, 30, 30, 40, 40, 40, 40, 60, 60, 60, 60]);
  });

  it('filters smooth side tessellation on a cylinder and detects top & bottom circle centers', () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(MATERIALS[3]);
    addShape(d, primitiveShape('cylinder', { x: 0, z: 0, w: 60, d: 60 }, 50));
    const ma = meshArrays(buildSolid(k, d.sculpt!));
    const f = extractSharpFeatures3D([{ pos: ma.pos, idx: ma.idx }], 25);
    // All sharp edges should lie on top (y=50) or bottom (y=0) rims — no vertical tessellation edges
    const verticalEdges = f.edges.filter((e) => Math.abs(e.a[1] - e.b[1]) > 1);
    expect(verticalEdges).toHaveLength(0);
    expect(f.centers).toHaveLength(2);
    const ys = f.centers.map((c) => Math.round(c[1])).sort((a, b) => a - b);
    expect(ys).toEqual([0, 50]);
  });

  it('prioritizes vertex > center > midpoint > edge > free', () => {
    const features = {
      vertices: [[0, 0, 0] as [number, number, number]],
      centers: [[1, 0, 0] as [number, number, number]],
      edges: [
        {
          a: [0, 0, 0] as [number, number, number],
          b: [100, 0, 0] as [number, number, number],
          mid: [50, 0, 0] as [number, number, number],
          len: 100,
        },
      ],
    };
    const rV = snap3DTarget([0.5, 100, 0], [0, -1, 0], null, features, 5);
    expect(rV?.kind).toBe('vertex');

    const rC = snap3DTarget([1.2, 100, 0], [0, -1, 0], null, { ...features, vertices: [] }, 5);
    expect(rC?.kind).toBe('center');

    const rM = snap3DTarget([50.5, 100, 0], [0, -1, 0], null, features, 5);
    expect(rM?.kind).toBe('midpoint');

    const rE = snap3DTarget([25, 100, 0.5], [0, -1, 0], null, features, 5);
    expect(rE?.kind).toBe('edge');
    expect(rE?.edge?.len).toBe(100);

    const rF = snap3DTarget([200, 100, 200], [0, -1, 0], [200, 0, 200], features, 5);
    expect(rF?.kind).toBe('free');
  });
});

describe('2D Cut Plan snapping, measurements, and longest edge', () => {
  it('computes distance and delta components cleanly', () => {
    const m3 = measure3D([0, 0, 0], [30, 40, 120]);
    expect(m3.dist).toBeCloseTo(130, 4);
    expect(m3.dx).toBe(30);
    expect(m3.dy).toBe(40);
    expect(m3.dz).toBe(120);

    const m2 = measure2D({ x: 10, y: 20 }, { x: 13, y: 24 });
    expect(m2.dist).toBeCloseTo(5, 4);
    expect(m2.dx).toBe(3);
    expect(m2.dy).toBe(4);
  });

  it('snaps 2D points with priority vertex > center > midpoint > edge > free', () => {
    const f = extractFeatures2D(
      [{ a: { x: 0, y: 0 }, b: { x: 100, y: 0 } }],
      [{ x: 50, y: 50 }],
    );
    expect(snap2DTarget({ x: 1, y: 1 }, f, 5).kind).toBe('vertex');
    expect(snap2DTarget({ x: 51, y: 49 }, f, 5).kind).toBe('center');
    expect(snap2DTarget({ x: 50.5, y: 1 }, f, 5).kind).toBe('midpoint');
    expect(snap2DTarget({ x: 25, y: 1 }, f, 5).kind).toBe('edge');
    expect(snap2DTarget({ x: 200, y: 200 }, f, 5).kind).toBe('free');
  });

  it('finds the longest straight edge on a design Cut Plan', () => {
    const d = createDesign(MATERIALS[3]);
    addRootPanel(d, 0, 0, 140, 85);
    solve(d);
    expect(longestCutPlanEdgeMm(d)).toBeCloseTo(140, 1);
  });
});
