import { beforeAll, expect, it } from 'vitest';
import { kernel, kernelNow } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape, ungroupShape } from '../src/sculpt/ops';
import { intersectShapes } from '../src/sculpt/ops';
import { area2, buildShape, buildSolid, volumeOf } from '../src/sculpt/build';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { faceSketchGraph, pushPullFace } from '../src/sculpt/faceOps';
import { shapeFrame, writeSketch } from '../src/sculpt/session';
import { splitPlaneOf, splitShape } from '../src/sculpt/split';
import { patternShapes } from '../src/sculpt/pattern';
import { worldBox } from '../src/sculpt/box';
import { parsePolar } from '../src/sketch/dims';
import { addPt, addSeg } from '../src/sketch/model';
import { addLine, strokeWall } from '../src/sketch/ops';
import { openEnds, sketchRegion } from '../src/sketch/regions';
import type { SketchGraph } from '../src/model/types';

beforeAll(async () => {
  await kernel();
});

it('combines overlapping shapes with boolean Intersection and restores on Ungroup', () => {
  const k = kernelNow()!;
  const d = createWaffleDesign();
  // Two 20x20x20 boxes overlapping across [5, 15] x [0, 20] x [-10, 10] => 10x20x20 = 4000 mm^3
  const a = addShape(d, primitiveShape('box', { x: 5, z: 0, w: 20, d: 20 }, 20));
  const b = addShape(d, primitiveShape('box', { x: 15, z: 0, w: 20, d: 20 }, 20));

  const g = intersectShapes(d, [a, b])!;
  expect(g).toBeTruthy();
  expect(d.sculpt!.shapes[g].intersect).toBe(true);
  expect(volumeOf(buildShape(k, d.sculpt!, g))).toBeCloseTo(4000, 1);

  const kids = ungroupShape(d, g);
  expect(kids.sort()).toEqual([a, b].sort());
  expect(d.sculpt!.shapes[g]).toBeUndefined();
});

it('pushes Out and pulls In a picked face parametrically, including on a sloped wedge face', () => {
  const k = kernelNow()!;
  const d = createWaffleDesign();
  const wedge = addShape(d, primitiveShape('wedge', { x: 0, z: 0, w: 40, d: 40 }, 30));
  const baseVol = volumeOf(buildSolid(k, d.sculpt!));

  const P = shapePolyhedron(k, d.sculpt!);
  // Pick the sloped face (normal has +y > 0.1 and -z > 0.1)
  const slope = Object.values(P.faces).find((f) => f.n[1] > 0.1 && Math.abs(f.n[2]) > 0.1)!;
  expect(slope).toBeTruthy();

  const outGroup = pushPullFace(d, wedge, slope, 10, 'out')!;
  expect(outGroup).toBeTruthy();
  const afterOutVol = volumeOf(buildSolid(k, d.sculpt!));
  expect(afterOutVol).toBeGreaterThan(baseVol + 5000);

  // Pull In on a fresh box's +x face: subtracts a pocket without moving the box
  const d2 = createWaffleDesign();
  const box = addShape(d2, primitiveShape('box', { x: 0, z: 0, w: 40, d: 40 }, 40));
  const P2 = shapePolyhedron(k, d2.sculpt!);
  const right = Object.values(P2.faces).find((f) => f.n[0] > 0.99)!;
  const inGroup = pushPullFace(d2, box, right, 10, 'in')!;
  expect(inGroup).toBeTruthy();
  // Pocket removes 40 * 40 * 10 = 16000 mm^3 from 64000 mm^3 -> ~48000 mm^3
  expect(volumeOf(buildSolid(k, d2.sculpt!))).toBeCloseTo(48000, 0);
});

it('builds locked face guides for Sketch on Face and keeps the extrusion anchored on the face', () => {
  const k = kernelNow()!;
  const d = createWaffleDesign();
  const wedge = addShape(d, primitiveShape('wedge', { x: 0, z: 0, w: 40, d: 40 }, 30));
  const P = shapePolyhedron(k, d.sculpt!);
  const slope = Object.values(P.faces).find((f) => f.n[1] > 0.1 && Math.abs(f.n[2]) > 0.1)!;

  const guides = faceSketchGraph(slope.outer, slope.holes, { cons: true, lock: true });
  expect(Object.values(guides.pts).every((p) => p.lock === true)).toBe(true);
  expect(Object.values(guides.segs).every((s) => s.cons === true)).toBe(true);

  // Draw a small square inside the face plane without disturbing the locked guides
  const p1 = addPt(guides, { x: -5, y: -5 });
  const p2 = addPt(guides, { x: 5, y: -5 });
  const p3 = addPt(guides, { x: 5, y: 5 });
  const p4 = addPt(guides, { x: -5, y: 5 });
  for (const [a, b] of [[p1, p2], [p2, p3], [p3, p4], [p4, p1]]) addSeg(guides, { a, b, k: 'line' });

  const id = writeSketch(d, {
    shapeId: null,
    plane: { kind: 'face', o: [...slope.frame.o], u: [...slope.frame.u], v: [...slope.frame.v], n: [...slope.n], hostId: wedge },
    mode: 'extrude',
    draft: guides,
    heights: { extrude: 12 },
    into: null,
  });
  expect(d.sculpt!.shapes[id].at).toEqual(slope.frame.o);
  const fr = shapeFrame(d.sculpt!, id)!;
  expect(fr.plane.kind).toBe('face');
  if (fr.plane.kind === 'face') {
    expect(fr.plane.n[1]).toBeCloseTo(slope.n[1], 4);
    expect(fr.plane.n[2]).toBeCloseTo(slope.n[2], 4);
  }
});

it('parses polar <, @, and angle symbols and converts open chains into closed walls via strokeWall', () => {
  expect(parsePolar('50<30')).toEqual({ len: 50, angle: 30 });
  expect(parsePolar('50@30')).toEqual({ len: 50, angle: 30 });
  expect(parsePolar('40+10∠45')).toEqual({ len: 50, angle: 45 });

  const sk: SketchGraph = { pts: {}, segs: {}, order: [] };
  const s1 = addLine(sk, { x: 0, y: 0 }, { x: 30, y: 0 });
  const s2 = addLine(sk, s1.b, { x: 30, y: 30 });
  expect(openEnds(sk).length).toBe(2);

  const made = strokeWall(sk, [s1.seg, s2.seg], 4)!;
  expect(made).toBeTruthy();
  expect(openEnds(sk)).toEqual([]);
  const reg = sketchRegion(sk);
  expect(reg.length).toBe(1);
  // Width 4 mm along L of length 30 + 30 -> area ~ 4 * 60 = 240 mm^2
  expect(Math.abs(area2(reg[0][0]))).toBeCloseTo(240, 1);

  // Refuses already-closed loops
  expect(strokeWall(sk, made.segs, 4)).toBeNull();
});

it('splits a shape across an arbitrary plane while conserving total volume', () => {
  const k = kernelNow()!;
  const d = createWaffleDesign();
  const box = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 40 }, 30));
  const origVol = volumeOf(buildShape(k, d.sculpt!, box));
  const plane = splitPlaneOf(d, box, 'x', 0)!;

  const halves = splitShape(d, box, plane, 10)!;
  expect(halves).toHaveLength(2);
  const v0 = volumeOf(buildShape(k, d.sculpt!, halves[0]));
  const v1 = volumeOf(buildShape(k, d.sculpt!, halves[1]));
  expect(v0).toBeCloseTo(origVol / 2, 1);
  expect(v1).toBeCloseTo(origVol / 2, 1);

  const b0 = worldBox(d.sculpt!, halves[0])!;
  const b1 = worldBox(d.sculpt!, halves[1])!;
  expect(b1.min[0] - b0.max[0]).toBeCloseTo(10, 2);
});

it('creates Linear, Grid, and rotated Circular arrays cleanly with patternShapes', () => {
  const d = createWaffleDesign();
  const box = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 10, d: 20 }, 10));

  const lin = patternShapes(d, [box], { kind: 'linear', count: 4, axis: 0, spacing: 25 });
  expect(lin).toHaveLength(3);
  expect(d.sculpt!.shapes[lin[2]].at[0]).toBeCloseTo(75, 4);

  const dGrid = createWaffleDesign();
  const g0 = addShape(dGrid, primitiveShape('box', { x: 0, z: 0, w: 10, d: 10 }, 10));
  const grid = patternShapes(dGrid, [g0], { kind: 'grid', nx: 3, nz: 2, dx: 20, dz: 30 });
  expect(grid).toHaveLength(5);

  const dCirc = createWaffleDesign();
  const c0 = addShape(dCirc, primitiveShape('box', { x: 40, z: 0, w: 10, d: 10 }, 10));
  const circ = patternShapes(dCirc, [c0], { kind: 'circle', count: 4, radius: 40, axis: 1, rotateCopies: true });
  expect(circ).toHaveLength(3);
  // 2nd copy (180 deg around origin) should land at x = -40
  expect(dCirc.sculpt!.shapes[circ[1]].at[0]).toBeCloseTo(-40, 2);
  expect(dCirc.sculpt!.shapes[circ[1]].at[2]).toBeCloseTo(0, 2);
});
