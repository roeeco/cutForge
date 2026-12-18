import { beforeAll, expect, it } from 'vitest';
import { kernel, kernelNow } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, intersectShapes, moveShapes, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { deriveWaffle } from '../src/waffle/derive';
import { sectionBounds, sectionPlaneValues } from '../src/sculpt/section';
import { GeoWorkerClient } from '../src/geo/geoWorkerClient';
import { useStore } from '../src/store/store';
import type { Design } from '../src/model/types';

beforeAll(async () => {
  await kernel();
});

it('tracks named Undo/Redo steps and jumps cleanly with jumpHistory', () => {
  const st = useStore.getState();
  st.setLang('en');
  st.replaceDesign(createWaffleDesign(), false);

  let boxId = '';
  let cylId = '';
  useStore.getState().apply((d) => {
    boxId = addShape(d as Design, primitiveShape('box', { x: 0, z: 0, w: 30, d: 30 }, 20));
  });
  useStore.getState().apply((d) => {
    moveShapes(d as Design, [boxId], [15, 0, 0]);
  });
  useStore.getState().apply((d) => {
    cylId = addShape(d as Design, primitiveShape('cylinder', { x: 15, z: 0, w: 20, d: 20 }, 20));
  });
  useStore.getState().apply((d) => {
    intersectShapes(d as Design, [boxId, cylId]);
  });

  const s1 = useStore.getState();
  expect(s1.pastLabels).toEqual(['Add Box', 'Move shape', 'Add Cylinder', 'Intersect shapes']);
  expect(s1.futureLabels).toEqual([]);
  expect(s1.past).toHaveLength(4);

  // Undo twice: futureLabels collects popped step names in redo order
  s1.undo();
  s1.undo();
  const s2 = useStore.getState();
  expect(s2.pastLabels).toEqual(['Add Box', 'Move shape']);
  expect(s2.futureLabels).toEqual(['Add Cylinder', 'Intersect shapes']);

  // Jump straight to step 4 (final intersected state), then back to step 1 (only Box at origin)
  s2.jumpHistory(4);
  const s3 = useStore.getState();
  expect(s3.pastLabels).toEqual(['Add Box', 'Move shape', 'Add Cylinder', 'Intersect shapes']);
  expect(s3.futureLabels).toEqual([]);
  expect(s3.design.sculpt!.order).toHaveLength(1);
  expect(s3.design.sculpt!.shapes[s3.design.sculpt!.order[0]].intersect).toBe(true);

  s3.jumpHistory(1);
  const s4 = useStore.getState();
  expect(s4.pastLabels).toEqual(['Add Box']);
  expect(s4.futureLabels).toEqual(['Move shape', 'Add Cylinder', 'Intersect shapes']);
  expect(s4.design.sculpt!.shapes[boxId].at[0]).toBeCloseTo(0, 6);
});

it('computes section view clipping planes and padded slider bounds accurately', () => {
  const unflipped = sectionPlaneValues({ axis: 'y', pos: 15, flip: false });
  expect(unflipped.normal).toEqual([0, -1, 0]);
  expect(unflipped.constant).toBe(15);
  // Point at y=10 is kept (>= 0), y=20 is clipped (< 0)
  expect(unflipped.normal[1] * 10 + unflipped.constant).toBeGreaterThanOrEqual(0);
  expect(unflipped.normal[1] * 20 + unflipped.constant).toBeLessThan(0);

  const flipped = sectionPlaneValues({ axis: 'x', pos: 12, flip: true });
  expect(flipped.normal).toEqual([1, 0, 0]);
  expect(flipped.constant).toBe(-12);
  expect(flipped.normal[0] * 18 + flipped.constant).toBeGreaterThanOrEqual(0);
  expect(flipped.normal[0] * 5 + flipped.constant).toBeLessThan(0);

  expect(sectionBounds({ min: [-10, 0, -20], max: [30, 40, 20] }, 'y')).toEqual({ min: -5, max: 45, mid: 20 });
  expect(sectionBounds(null, 'z')).toEqual({ min: -100, max: 100, mid: 0 });
});

it('cancels stale per-channel worker requests by sequence ID and matches local geometry parity', async () => {
  const resolvers: Record<number, (v: unknown) => void> = {};
  const client = new GeoWorkerClient({
    useWorker: false,
    runner: (req) =>
      new Promise((res) => {
        resolvers[req.seq] = res;
      }),
  });

  const d = createWaffleDesign();
  d.sculpt!.shapes = {};
  addShape(d, primitiveShape('box', { x: 0, z: 0, w: 40, d: 40 }, 30));

  const p1 = client.deriveWaffle(d);
  const p2 = client.deriveWaffle(d);
  const pStage = client.stagePoly(d.sculpt!);
  await Promise.resolve();

  // Resolve out-of-order: p2 finishes, p1 resolves later — p1 must stay cancelled, pStage unaffected
  resolvers[2]('fresh-waffle');
  resolvers[1]('stale-waffle');
  resolvers[3]('stage-poly');

  expect(await p1).toEqual({ cancelled: true });
  expect(await p2).toEqual({ cancelled: false, value: 'fresh-waffle' });
  expect(await pStage).toEqual({ cancelled: false, value: 'stage-poly' });

  // Local fallback parity check against synchronous kernel calls
  const local = new GeoWorkerClient({ useWorker: false });
  const k = kernelNow()!;
  const polyRes = await local.stagePoly(d.sculpt!);
  expect(polyRes.cancelled).toBe(false);
  if (!polyRes.cancelled) {
    const syncPoly = shapePolyhedron(k, d.sculpt!);
    expect(Object.keys(polyRes.value.faces).length).toBe(Object.keys(syncPoly.faces).length);
  }

  const wRes = await local.deriveWaffle(d);
  expect(wRes.cancelled).toBe(false);
  if (!wRes.cancelled) {
    const syncW = deriveWaffle(k, d);
    expect(wRes.value.parts.length).toBe(syncW.parts.length);
  }

  const boxRes = await local.solidBox(d.sculpt!);
  expect(boxRes).toEqual({
    cancelled: false,
    value: { min: [-20, 0, -20], max: [20, 30, 20] },
  });
});
