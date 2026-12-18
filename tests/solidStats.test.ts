import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, kernelNow, liveCount } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, moveShapes, primitiveShape, setHole } from '../src/sculpt/ops';
import { computeSculptStats } from '../src/sculpt/stats';
import { defaultDensity, densityOf, MATERIALS } from '../src/model/materials';
import { BOARD_GRADES } from '../src/model/boards';
import { GeoWorkerClient } from '../src/geo/geoWorkerClient';
import { parseProject, serializeProject } from '../src/model/serialize';

beforeAll(async () => {
  await kernel();
});

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;

describe('material density defaults & overrides', () => {
  it('assigns realistic defaults across built-in materials and greyboard grades', () => {
    expect(densityOf(mat('card-0.5'))).toBeCloseTo(0.7, 3);
    expect(densityOf(mat('corr-1.6'))).toBeCloseTo(0.25, 3);
    expect(densityOf(mat('corr-4'))).toBeCloseTo(0.18, 3);
    expect(densityOf(mat('ply-3'))).toBeCloseTo(0.65, 3);

    const grey15 = BOARD_GRADES.find((g) => g.id === 'grey-1.5')!;
    expect(densityOf(grey15)).toBeCloseTo(0.75, 3);

    expect(defaultDensity({ id: 'custom-ply', kind: 'plywood', thickness: 6 })).toBeCloseTo(0.65, 3);
    expect(defaultDensity({ id: 'custom-c', kind: 'corrugated', thickness: 3 })).toBeCloseTo(0.18, 3);
    expect(densityOf({ id: 'custom', kind: 'plywood', thickness: 3, density: 0.92 })).toBeCloseTo(0.92, 3);
  });
});

describe('computeSculptStats & GeoWorker parity', () => {
  it('returns null metrics on an empty sculpture', () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(mat('ply-3'));
    const stats = computeSculptStats(k, d);
    expect(stats.total).toBeNull();
    expect(stats.selection).toBeNull();
    expect(stats.solidOnlyVolumeCm3).toBe(0);
    expect(stats.density).toBeCloseTo(0.65, 3);
  });

  it('computes exact volume, surface area, mass, and bbox for a box', () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(mat('ply-3'));
    // 100 x 50 x 40 mm -> 200 cm³, SA = 2*(50+40+20) = 220 cm², mass = 200*0.65 = 130 g
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 100, d: 50 }, 40));
    const stats = computeSculptStats(k, d);
    expect(stats.total).not.toBeNull();
    expect(stats.total!.volumeCm3).toBeCloseTo(200, 1);
    expect(stats.total!.surfaceAreaCm2).toBeCloseTo(220, 1);
    expect(stats.total!.massG).toBeCloseTo(130, 1);
    expect(stats.total!.bbox.w).toBeCloseTo(100, 1);
    expect(stats.total!.bbox.d).toBeCloseTo(50, 1);
    expect(stats.total!.bbox.h).toBeCloseTo(40, 1);
  });

  it('computes accurate cylinder volume and surface area', () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(mat('card-0.5'));
    // r = 30 mm (3 cm), h = 50 mm (5 cm) -> V = pi*9*5 = 141.37 cm³, SA = 2*pi*9 + 2*pi*3*5 = 150.80 cm²
    addShape(d, primitiveShape('cylinder', { x: 0, z: 0, w: 60, d: 60 }, 50));
    const stats = computeSculptStats(k, d);
    expect(stats.total!.volumeCm3).toBeCloseTo(Math.PI * 9 * 5, 0);
    expect(stats.total!.surfaceAreaCm2).toBeCloseTo(2 * Math.PI * 9 + 2 * Math.PI * 3 * 5, 0);
  });

  it('separates solid-only volume from net volume with a grouped hole and measures selection', () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(mat('ply-3'));
    const outer = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 100, d: 100 }, 50)); // 500 cm³
    const hole = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 50, d: 50 }, 80));
    moveShapes(d, [hole], [0, -10, 0]);
    setHole(d, [hole], true);

    // Measure single selected hole as its solid volume (50x50x80 = 200 cm³)
    const holeStats = computeSculptStats(k, d, [hole]);
    expect(holeStats.selection!.volumeCm3).toBeCloseTo(200, 1);

    groupShapes(d, [outer, hole]);
    const stats = computeSculptStats(k, d);
    // Removed = 50*50*50 = 125 cm³, net = 375 cm³
    expect(stats.total!.volumeCm3).toBeCloseTo(375, 1);
    expect(stats.solidOnlyVolumeCm3).toBeCloseTo(500, 0);
  });

  it('does not leak WASM objects across repeated calls', () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(mat('ply-3'));
    const a = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 80, d: 80 }, 40));
    const b = addShape(d, primitiveShape('cylinder', { x: 10, z: 0, w: 40, d: 40 }, 60));
    setHole(d, [b], true);
    groupShapes(d, [a, b]);
    computeSculptStats(k, d, [a]);
    const before = liveCount();
    for (let i = 0; i < 10; i++) {
      computeSculptStats(k, d, [a, b]);
    }
    expect(liveCount()).toBe(before);
  });

  it('matches GeoWorkerClient local fallback parity', async () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(mat('corr-1.6'));
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 50));
    const sync = computeSculptStats(k, d);
    const client = new GeoWorkerClient({ useWorker: false });
    const res = await client.solidStats(d);
    expect(res.cancelled).toBe(false);
    if (!res.cancelled) {
      expect(res.value.total!.volumeCm3).toBeCloseTo(sync.total!.volumeCm3, 3);
      expect(res.value.total!.massG).toBeCloseTo(sync.total!.massG, 3);
    }
  });

  it('roundtrips material.density and mission progress through serializeProject/parseProject', () => {
    const d = createWaffleDesign({ ...mat('ply-3'), density: 0.88 });
    d.mission = {
      id: 'shapes-space-diagonal',
      version: 1,
      answers: { math: '124.9' },
      solved: ['math'],
      ruler: {
        max3d: 124.9,
        readings3d: [{ dist: 124.9, a: [0, 0, 0], b: [50, 70, 90] }],
      },
    };
    const parsed = parseProject(serializeProject(d));
    expect(parsed.material.density).toBeCloseTo(0.88, 3);
    expect(parsed.mission?.id).toBe('shapes-space-diagonal');
    expect(parsed.mission?.answers?.math).toBe('124.9');
    expect(parsed.mission?.solved).toEqual(['math']);
    expect(parsed.mission?.ruler?.max3d).toBeCloseTo(124.9, 1);
    expect(parsed.mission?.ruler?.readings3d).toHaveLength(1);
  });
});
