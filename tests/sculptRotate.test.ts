import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import {
  addShape,
  createWaffleDesign,
  primitiveShape,
  restack,
  setShapeRotationEuler,
  turnShapes,
  worldPose,
} from '../src/sculpt/ops';
import { turnQuarter } from '../src/sculpt/arrange';
import { worldBox } from '../src/sculpt/box';
import { eulerDegToQuat, qRot, quatToEulerDeg } from '../src/sculpt/xform';
import { localFrameOf } from '../src/sculpt/ui/RotateGizmo3D';
import { solveRotateDrag } from '../src/views/hoop';
import { sculptKey } from '../src/sculpt/ui/commands';
import { shapeSel, useStore } from '../src/store/store';
import type { V3 } from '../src/model/types';

beforeAll(async () => {
  await kernel();
}, 60_000);

const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function fakeKey(key: string, shiftKey = false): KeyboardEvent {
  return {
    key,
    shiftKey,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    preventDefault: () => {},
  } as KeyboardEvent;
}

describe('Sculpt rotation math and Layerling-inspired RotateGizmo3D', () => {
  it('round-trips eulerDegToQuat and quatToEulerDeg across 3D angles', () => {
    const cases: V3[] = [
      [0, 0, 0],
      [35, 0, 0],
      [0, -45, 0],
      [0, 0, 60],
      [25, 40, -15],
      [-30, 55, 70],
    ];
    for (const deg of cases) {
      const q = eulerDegToQuat(deg);
      const back = quatToEulerDeg(q);
      expect(back[0]).toBeCloseTo(deg[0], 4);
      expect(back[1]).toBeCloseTo(deg[1], 4);
      expect(back[2]).toBeCloseTo(deg[2], 4);
    }
  });

  it('rotates strictly about the shape local X axis after a 45° Y turn while pinning the 3D center', () => {
    const d = createWaffleDesign();
    const id = addShape(d, primitiveShape('box', { x: 20, z: -10, w: 60, d: 30 }, 40));
    const b0 = worldBox(d.sculpt!, id)!;
    const pivot: V3 = [
      (b0.min[0] + b0.max[0]) / 2,
      (b0.min[1] + b0.max[1]) / 2,
      (b0.min[2] + b0.max[2]) / 2,
    ];

    turnShapes(d, [id], [0, 1, 0], 45, pivot);
    const frame = localFrameOf(d.sculpt!, [id], false);
    const oldLocalX = frame.axX;
    const oldLocalY = frame.axY;

    turnShapes(d, [id], oldLocalX, 30, pivot);
    const qAfter = worldPose(d.sculpt!, id).q;
    const newLocalX = qRot(qAfter, [1, 0, 0]);
    const newLocalY = qRot(qAfter, [0, 1, 0]);
    expect(dot3(newLocalX, oldLocalX)).toBeCloseTo(1, 5);
    expect(dot3(newLocalY, oldLocalY)).toBeCloseTo(Math.cos((30 * Math.PI) / 180), 5);

    const bAfter = worldBox(d.sculpt!, id)!;
    const cAfter: V3 = [
      (bAfter.min[0] + bAfter.max[0]) / 2,
      (bAfter.min[1] + bAfter.max[1]) / 2,
      (bAfter.min[2] + bAfter.max[2]) / 2,
    ];
    expect(cAfter[0]).toBeCloseTo(pivot[0], 3);
    expect(cAfter[1]).toBeCloseTo(pivot[1], 3);
    expect(cAfter[2]).toBeCloseTo(pivot[2], 3);
  });

  it('clears s.on when tilting a stacked shape so restack() does not yank it back', () => {
    const d = createWaffleDesign();
    const base = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 40));
    const top = addShape(d, { ...primitiveShape('box', { x: 0, z: 0, w: 30, d: 30 }, 40), on: base });
    expect(d.sculpt!.shapes[top].on).toBe(base);

    const b = worldBox(d.sculpt!, top)!;
    const pivot: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
    turnShapes(d, [top], [1, 0, 0], 45, pivot);
    expect(d.sculpt!.shapes[top].on).toBeUndefined();

    const yBefore = d.sculpt!.shapes[top].at[1];
    restack(d.sculpt!);
    expect(d.sculpt!.shapes[top].at[1]).toBeCloseTo(yBefore, 5);
  });

  it('has zero drift across a multi-step preview drag with frozen pivot and local axis', () => {
    const d = createWaffleDesign();
    const id = addShape(d, primitiveShape('box', { x: 15, z: 10, w: 50, d: 30 }, 40));
    const b0 = worldBox(d.sculpt!, id)!;
    const pivot: V3 = [(b0.min[0] + b0.max[0]) / 2, (b0.min[1] + b0.max[1]) / 2, (b0.min[2] + b0.max[2]) / 2];
    turnShapes(d, [id], [0, 1, 0], 35, pivot);
    const axis = localFrameOf(d.sculpt!, [id], false).axX;

    useStore.getState().replaceDesign(d, false);
    const st = useStore.getState();
    const baseQ = worldPose(st.design.sculpt!, id).q;
    const baseAt = [...st.design.sculpt!.shapes[id].at] as V3;

    for (const deg of [0, 30, 90, 180, 0]) {
      useStore.getState().preview((dd) => turnShapes(dd, [id], axis, deg, pivot));
    }
    const endAt = useStore.getState().design.sculpt!.shapes[id].at;
    const endQ = worldPose(useStore.getState().design.sculpt!, id).q;
    expect(endAt[0]).toBeCloseTo(baseAt[0], 4);
    expect(endAt[1]).toBeCloseTo(baseAt[1], 4);
    expect(endAt[2]).toBeCloseTo(baseAt[2], 4);
    expect(Math.abs(endQ[0] * baseQ[0] + endQ[1] * baseQ[1] + endQ[2] * baseQ[2] + endQ[3] * baseQ[3])).toBeCloseTo(1, 5);
    useStore.getState().cancel();
  });

  it('solveRotateDrag handles oblique planes, unwrapping, inside vs outside dial precision, and edge-on fallback', () => {
    const pivot: V3 = [0, 0, 0];
    const axisU: V3 = [1, 0, 0];
    const axisV: V3 = [0, 0, 1];
    const axisN: V3 = [0, 1, 0];
    const viewDir = norm3([0.3, -0.8, 0.5]);
    const R = 50;

    // Helper: cast a ray straight down onto a point (x, 0, z) on the XZ plane
    const solveAt = (x: number, z: number, lastUnwrappedDeg: number, shiftKey = false, altKey = false) =>
      solveRotateDrag({
        pivot,
        axisU,
        axisV,
        axisN,
        viewDir,
        rayOrigin: [x, 100, z],
        rayDir: [0, -1, 0],
        grabAngleRad: 0,
        lastUnwrappedDeg,
        lastSnappedDeg: 0,
        ringRadiusWorld: R,
        stepDeg: 15,
        shiftKey,
        altKey,
      });

    // Inside dial (r = 50 <= 1.45*50): snaps to 15° default (or 5° with Shift)
    const rInside = solveAt(Math.cos((32 * Math.PI) / 180) * R, Math.sin((32 * Math.PI) / 180) * R, 0);
    expect(rInside.precision).toBe('step');
    expect(rInside.snappedDeg).toBe(30);

    const rInsideShift = solveAt(Math.cos((32 * Math.PI) / 180) * R, Math.sin((32 * Math.PI) / 180) * R, 0, true);
    expect(rInsideShift.snappedDeg).toBe(30);

    // Outside dial (r = 100 > 1.45*50): fine 1° mode (or 45° with Shift)
    const rOut = solveAt(Math.cos((32.4 * Math.PI) / 180) * 100, Math.sin((32.4 * Math.PI) / 180) * 100, 0);
    expect(rOut.precision).toBe('fine');
    expect(rOut.snappedDeg).toBe(32);

    const rOutShift = solveAt(Math.cos((32.4 * Math.PI) / 180) * 100, Math.sin((32.4 * Math.PI) / 180) * 100, 0, true);
    expect(rOutShift.snappedDeg).toBe(45);

    // Continuous unwrapping across +180° -> -170° should read +190°, never -170°
    const rWrap = solveAt(Math.cos((-170 * Math.PI) / 180) * 100, Math.sin((-170 * Math.PI) / 180) * 100, 175);
    expect(rWrap.unwrappedDeg).toBeCloseTo(190, 4);
    expect(rWrap.snappedDeg).toBe(190);

    // Edge-on fallback: linear tangent projection
    const rEdge = solveRotateDrag({
      pivot,
      axisU,
      axisV,
      axisN,
      viewDir: [1, 0, 0], // perpendicular to Y normal
      rayOrigin: [100, 0, 0],
      rayDir: [-1, 0, 0],
      grabAngleRad: 0,
      lastUnwrappedDeg: 0,
      lastSnappedDeg: 0,
      ringRadiusWorld: R,
      stepDeg: 15,
      shiftKey: false,
      altKey: false,
      pointerDeltaPx: { x: 60, y: 0 },
      tangentScreenDir: { x: 1, y: 0 },
      ringRadiusPx: 60,
    });
    expect(rEdge.held).toBe(false);
    expect(rEdge.rawDeltaDeg).toBeCloseTo(180 / Math.PI, 3);
    expect(rEdge.snappedDeg).toBe(60);
  });

  it('setShapeRotationEuler, local turnQuarter, and R / Shift+R shortcuts work cleanly', () => {
    const d = createWaffleDesign();
    const id = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 30 }, 40));
    const b = worldBox(d.sculpt!, id)!;
    const pivot: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];

    setShapeRotationEuler(d, id, [0, 45, 0], pivot);
    expect(quatToEulerDeg(worldPose(d.sculpt!, id).q)[1]).toBeCloseTo(45, 3);

    const oldLocalX = localFrameOf(d.sculpt!, [id], false).axX;
    turnQuarter(d, [id], 0, 90, { local: true });
    expect(dot3(qRot(worldPose(d.sculpt!, id).q, [1, 0, 0]), oldLocalX)).toBeCloseTo(1, 5);

    useStore.getState().replaceDesign(d, false);
    useStore.getState().enterBlank();
    useStore.setState({ selection: shapeSel([id]), tool: 'select' });
    useStore.getState().setSculpt({ stage: 'shape', rotateWorld: true });

    const beforeY = localFrameOf(useStore.getState().design.sculpt!, [id], false).axX;
    expect(sculptKey(fakeKey('r', false))).toBe(true);
    const afterY = localFrameOf(useStore.getState().design.sculpt!, [id], false).axX;
    expect(Math.hypot(afterY[0] - beforeY[0], afterY[1] - beforeY[1], afterY[2] - beforeY[2])).toBeGreaterThan(0.1);

    expect(sculptKey(fakeKey('r', true))).toBe(true);
    const backY = localFrameOf(useStore.getState().design.sculpt!, [id], false).axX;
    expect(dot3(backY, beforeY)).toBeCloseTo(1, 4);
  });
});
