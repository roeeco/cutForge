import { beforeAll, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import {
  addShape, createWaffleDesign, deleteShapes, groupShapes, moveShapes, primitiveShape,
  resetTurn, setHole, setLocked, turnShapes,
} from '../src/sculpt/ops';
import { alignShapes, alignShapesExtended } from '../src/sculpt/arrange';
import { scaleShape } from '../src/sculpt/scale';
import { worldBox } from '../src/sculpt/box';

beforeAll(async () => {
  await kernel();
});

it('guards locked shapes from move, turn, scale, resetTurn, and delete, and prefers locked shapes as Align anchors', () => {
  const d = createWaffleDesign();
  const a = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 30, d: 30 }, 20));
  const b = addShape(d, primitiveShape('box', { x: 70, z: 0, w: 20, d: 20 }, 20));

  setLocked(d, [a], true);
  expect(d.sculpt!.shapes[a].locked).toBe(true);

  moveShapes(d, [a], [25, 0, 0]);
  turnShapes(d, [a], [0, 1, 0], 45, [0, 0, 0]);
  scaleShape(d, a, [2, 1, 1], [0, 0, 0]);
  resetTurn(d, [a]);
  deleteShapes(d, [a]);
  expect(d.sculpt!.shapes[a]).toBeTruthy();
  expect(d.sculpt!.shapes[a].at[0]).toBe(0);
  expect(d.sculpt!.shapes[a].size![0]).toBe(30);

  // Even when `b` is passed as the anchor, `alignShapes` and `alignShapesExtended` prefer locked `a` and never move `a`.
  alignShapes(d, [a, b], b, 0, 'min');
  expect(worldBox(d.sculpt!, a)!.min[0]).toBeCloseTo(-15, 4);
  expect(worldBox(d.sculpt!, b)!.min[0]).toBeCloseTo(-15, 4);

  moveShapes(d, [b], [40, 0, 0]);
  alignShapesExtended(d, [a, b], b, 0, 'max', { matchSize: true });
  expect(worldBox(d.sculpt!, a)!.max[0]).toBeCloseTo(15, 4);
  expect(worldBox(d.sculpt!, b)!.max[0]).toBeCloseTo(15, 4);
  expect(worldBox(d.sculpt!, b)!.max[0] - worldBox(d.sculpt!, b)!.min[0]).toBeCloseTo(30, 4);

  setLocked(d, [a], false);
  expect(d.sculpt!.shapes[a].locked).toBeUndefined();
});

it('preserves hole sizes and edge offsets during Smart Group Resize while keeping default stretch backwards-compatible', () => {
  const d = createWaffleDesign();
  const body = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 100, d: 60 }, 40));
  const edgeHole = addShape(d, { ...primitiveShape('cylinder', { x: 38, z: 0, w: 10, d: 10 }, 42), hole: true });
  const centerHole = addShape(d, { ...primitiveShape('cylinder', { x: 0, z: 0, w: 10, d: 10 }, 42), hole: true });
  setHole(d, [edgeHole, centerHole], true);

  const gid = groupShapes(d, [body, edgeHole, centerHole])!;
  expect(gid).toBeTruthy();

  // Stretch X by 2.0 (width 100 -> 200) about [0, 0, 0] with Smart Group Resize enabled.
  scaleShape(d, gid, [2, 1, 1], [0, 0, 0], { smartGroup: true });
  const gBox = worldBox(d.sculpt!, gid)!;
  expect(gBox.max[0] - gBox.min[0]).toBeCloseTo(200, 3);

  const bodyAfter = d.sculpt!.shapes[body];
  const edgeHoleAfter = d.sculpt!.shapes[edgeHole];
  const centerHoleAfter = d.sculpt!.shapes[centerHole];

  // Main body stretched to 200; both holes kept exact diameter 10.
  expect(bodyAfter.size![0]).toBeCloseTo(200, 3);
  expect(edgeHoleAfter.size![0]).toBeCloseTo(10, 4);
  expect(centerHoleAfter.size![0]).toBeCloseTo(10, 4);
  // Edge hole stayed 12 mm inset from right edge (x = +100 - 12 = +88); center hole stayed at x = 0.
  expect(edgeHoleAfter.at[0]).toBeCloseTo(88, 3);
  expect(centerHoleAfter.at[0]).toBeCloseTo(0, 3);
  expect(d.sculpt!.shapes[gid].stretch).toBeUndefined();

  // With smartGroup omitted/false, group scales via `stretch` as before.
  const d2 = createWaffleDesign();
  const b2 = addShape(d2, primitiveShape('box', { x: 0, z: 0, w: 100, d: 60 }, 40));
  const h2 = addShape(d2, { ...primitiveShape('cylinder', { x: 38, z: 0, w: 10, d: 10 }, 42), hole: true });
  const gid2 = groupShapes(d2, [b2, h2])!;
  scaleShape(d2, gid2, [2, 1, 1], [0, 0, 0]);
  expect(d2.sculpt!.shapes[gid2].stretch).toEqual([2, 1, 1]);
  expect(d2.sculpt!.shapes[h2].size![0]).toBe(10);
});
