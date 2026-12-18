import { beforeAll, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, duplicateShapes, primitiveShape } from '../src/sculpt/ops';
import { alignFaces, alignShapesExtended, carryShapesOntoFace, distributeGaps, vecToVec } from '../src/sculpt/arrange';
import { worldBox } from '../src/sculpt/box';
import { qRot } from '../src/sculpt/xform';
import { sculptKey } from '../src/sculpt/ui/commands';
import { shapeSel, useStore } from '../src/store/store';

beforeAll(async () => {
  await kernel();
});

it('supports extended 3D alignment (centerOnEdge, matchSize, union) and equal-gap distribution', () => {
  const d = createWaffleDesign();
  const a = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 40, d: 20 }, 20));
  const b = addShape(d, primitiveShape('box', { x: 100, z: 0, w: 10, d: 20 }, 10));
  const c = addShape(d, primitiveShape('box', { x: 200, z: 0, w: 20, d: 20 }, 20));

  // Ctrl-click on a's max X edge (+20) centers b's middle on X=20.
  alignShapesExtended(d, [a, b], a, 0, 'max', { centerOnEdge: true });
  const bAfterCtrl = worldBox(d.sculpt!, b)!;
  expect((bAfterCtrl.min[0] + bAfterCtrl.max[0]) / 2).toBeCloseTo(20, 4);

  // Alt-click matches b's X span to a's (40) and aligns max X.
  alignShapesExtended(d, [a, b], a, 0, 'max', { matchSize: true });
  const bAfterAlt = worldBox(d.sculpt!, b)!;
  expect(bAfterAlt.max[0] - bAfterAlt.min[0]).toBeCloseTo(40, 4);
  expect(bAfterAlt.max[0]).toBeCloseTo(20, 4);

  // Null anchor aligns all items to the union box minimum X (-20).
  alignShapesExtended(d, [a, b], null, 0, 'min');
  expect(worldBox(d.sculpt!, b)!.min[0]).toBeCloseTo(-20, 4);

  // Equal gaps across 3 unequally spaced shapes keeps ends fixed and balances inner gap.
  const d2 = createWaffleDesign();
  const s1 = addShape(d2, primitiveShape('box', { x: 0, z: 0, w: 20, d: 20 }, 20));    // [-10, 10]
  const s2 = addShape(d2, primitiveShape('box', { x: 80, z: 0, w: 20, d: 20 }, 20));   // [70, 90]
  const s3 = addShape(d2, primitiveShape('box', { x: 100, z: 0, w: 20, d: 20 }, 20));  // [90, 110]
  distributeGaps(d2, [s1, s2, s3], 0);
  const b1 = worldBox(d2.sculpt!, s1)!;
  const b2 = worldBox(d2.sculpt!, s2)!;
  const b3 = worldBox(d2.sculpt!, s3)!;
  expect(b2.min[0] - b1.max[0]).toBeCloseTo(b3.min[0] - b2.max[0], 4);
  expect(b2.min[0] - b1.max[0]).toBeCloseTo(30, 4);
});

it('aligns two faces (touching, flush, with gap) and carries existing shapes onto sloped or vertical faces', () => {
  const d = createWaffleDesign();
  const host = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 40));
  const mover = addShape(d, primitiveShape('box', { x: 120, z: 0, w: 20, d: 20 }, 20));

  // Align mover's top (+y) face to touch host's right (+x, p=[30, 20, 0]) face.
  alignFaces(d, { id: host, p: [30, 20, 0], n: [1, 0, 0] }, { id: mover, p: [120, 20, 0], n: [0, 1, 0] }, { mode: 'touch', gap: 5 });
  const mBox = worldBox(d.sculpt!, mover)!;
  expect(mBox.min[0]).toBeCloseTo(35, 3);

  // Flush mode aligns normals same-side so mover's face lies coplanar at x = 30.
  alignFaces(d, { id: host, p: [30, 20, 0], n: [1, 0, 0] }, { id: mover, p: [35, 20, 0], n: [-1, 0, 0] }, { mode: 'flush' });
  const fBox = worldBox(d.sculpt!, mover)!;
  expect(fBox.max[0]).toBeCloseTo(30, 3);

  // Carry a shape onto a 45-degree sloped face; with Shift/sink it recesses halfway.
  const cyl = addShape(d, primitiveShape('cylinder', { x: -80, z: 0, w: 16, d: 16 }, 20));
  const s2 = Math.SQRT1_2;
  carryShapesOntoFace(d, [cyl], { p: [0, 30, 0], n: [s2, s2, 0] });
  const up = qRot(d.sculpt!.shapes[cyl].q, [0, 1, 0]);
  expect(up[0]).toBeCloseTo(s2, 3);
  expect(up[1]).toBeCloseTo(s2, 3);

  const dSink = createWaffleDesign();
  const c2 = addShape(dSink, primitiveShape('box', { x: 50, z: 0, w: 20, d: 20 }, 20));
  carryShapesOntoFace(dSink, [c2], { p: [0, 40, 0], n: [0, 1, 0] }, { sink: true });
  const sb = worldBox(dSink.sculpt!, c2)!;
  expect(sb.min[1]).toBeCloseTo(30, 3);
  expect(sb.max[1]).toBeCloseTo(50, 3);
});

it('preserves preset IDs when duplicating and routes Phase A keyboard shortcuts cleanly', () => {
  const q180 = vecToVec([0, 1, 0], [0, -1, 0]);
  expect(qRot(q180, [0, 1, 0])[1]).toBeCloseTo(-1, 5);

  const d = createWaffleDesign();
  const a = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 20, d: 20 }, 20));
  const b = addShape(d, primitiveShape('box', { x: 40, z: 0, w: 20, d: 20 }, 20));
  const created = duplicateShapes(d, [a], [15, 0, 0], ['clone-fixed-1']);
  expect(created).toEqual(['clone-fixed-1']);
  expect(d.sculpt!.shapes['clone-fixed-1'].at[0]).toBeCloseTo(15, 5);

  const st = useStore.getState();
  st.replaceDesign(d);
  st.setSculpt({ stage: 'shape', ortho: false, alignMode: false, carrying: false, localAxes: false, picking: false });
  st.select(shapeSel([a, b]));

  const ev = (key: string, shiftKey = false) =>
    ({ key, shiftKey, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} } as unknown as KeyboardEvent);

  expect(sculptKey(ev('o'))).toBe(true);
  expect(useStore.getState().sculpt.ortho).toBe(true);

  expect(sculptKey(ev('W', true))).toBe(true);
  expect(useStore.getState().sculpt.picking).toBe(false);
  expect((useStore.getState().sculpt.lookPlane ?? 0) > 0).toBe(true);

  expect(sculptKey(ev('l'))).toBe(true);
  expect(useStore.getState().sculpt.alignMode).toBe(true);

  expect(sculptKey(ev('c'))).toBe(true);
  expect(useStore.getState().sculpt.carrying).toBe(true);
  expect(useStore.getState().sculpt.alignMode).toBe(false);

  expect(sculptKey(ev('j'))).toBe(true);
  expect(useStore.getState().sculpt.localAxes).toBe(true);

  expect(sculptKey(ev('Escape'))).toBe(true);
  expect(useStore.getState().sculpt.carrying).toBe(false);
});
