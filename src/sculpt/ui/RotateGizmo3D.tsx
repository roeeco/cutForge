// Layerling-inspired 3D local-axis protractor rotation gizmo for Build from shapes.
// Freezes pivot and local orthonormal basis on pointerdown so neither ever drifts mid-drag.
// Drag inside the dial to snap to ticks (15° default, Shift 5°); drag outside for 1° precision (Shift 45°).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Design, Sculpt, V3 } from '../../model/types';
import { noSmartSnap, turnStep, useStore, useT } from '../../store/store';
import { turnShapes, worldPose } from '../ops';
import { qRot } from '../xform';
import { snapTurn, type Features } from '../snap';
import { showSnap, snapSets } from './SnapMarks';
import { unionBox, worldBox } from './geom';
import { fmtNum } from '../../i18n';
import { HTML_Z, mmPerPx, priorityRaycast, StageHtml, useHandleDrag, useRayFromScreen } from '../../views/widgets';

type AxisId = 'x' | 'y' | 'z';
export type RotatePrecision = 'step' | 'fine';

export type LocalFrame = { axX: V3; axY: V3; axZ: V3 };

const AXIS_COLOR: Record<AxisId, string> = {
  x: '#d4543c',
  y: '#2e9d63',
  z: '#2f6feb',
};

const AXIS_TEST_ID: Record<AxisId, string> = {
  x: 'shape-lift-ring',
  y: 'shape-gizmo-ring',
  z: 'shape-turn-z-ring',
};

const EDGE_ON_SIN = Math.sin((15 * Math.PI) / 180);
const DIAL_OUTER_FACTOR = 1.35;
const DEAD_ZONE_FACTOR = 0.12;
const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a: V3): V3 => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Right-handed orthonormal axes for the rotation gizmo (local by default for 1 shape). */
export function localFrameOf(sc: Sculpt, ids: string[], worldSpace: boolean): LocalFrame {
  if (!worldSpace && ids.length === 1 && sc.shapes[ids[0]]) {
    const q = worldPose(sc, ids[0]).q;
    return {
      axX: norm3(qRot(q, [1, 0, 0])),
      axY: norm3(qRot(q, [0, 1, 0])),
      axZ: norm3(qRot(q, [0, 0, 1])),
    };
  }
  return { axX: [1, 0, 0], axY: [0, 1, 0], axZ: [0, 0, 1] };
}

function basisForAxis(frame: LocalFrame, axis: AxisId): { u: V3; v: V3; n: V3 } {
  if (axis === 'x') return { u: frame.axY, v: frame.axZ, n: frame.axX };
  if (axis === 'y') return { u: frame.axZ, v: frame.axX, n: frame.axY };
  return { u: frame.axX, v: frame.axY, n: frame.axZ };
}

export type RotateDragInput = {
  pivot: V3;
  axisU: V3;
  axisV: V3;
  axisN: V3;
  viewDir: V3;
  rayOrigin: V3;
  rayDir: V3;
  grabAngleRad: number;
  lastUnwrappedDeg: number;
  lastSnappedDeg: number;
  ringRadiusWorld: number;
  stepDeg: number;
  shiftKey: boolean;
  altKey: boolean;
  /** Used when the ring is seen nearly edge-on (|dot(n, viewDir)| < sin(15°)). */
  pointerDeltaPx?: { x: number; y: number };
  tangentScreenDir?: { x: number; y: number };
  ringRadiusPx?: number;
};

export type RotateDragOutput = {
  rawDeltaDeg: number;
  snappedDeg: number;
  unwrappedDeg: number;
  held: boolean;
  precision: RotatePrecision;
  curAngleRad: number;
};

function snapToStep(raw: number, step: number): number {
  return Math.round(Math.round(raw / step) * step * 10) / 10;
}

/**
 * Pure angle solver for the 3D protractor rotation dial:
 * - Plane ray intersection when not edge-on (linear, no ellipse wobble).
 * - Inside/on dial (r <= 1.45 * R): step snap (stepDeg default, Shift 5°, Alt 0.1°).
 * - Outside dial (r > 1.45 * R): fine 1° mode (Shift 45°, Alt 0.1°).
 * - Edge-on fallback: linear projection along the ring's screen tangent.
 */
export function solveRotateDrag(input: RotateDragInput): RotateDragOutput {
  const nDotV = Math.abs(dot3(input.axisN, input.viewDir));
  const grabDeg = input.grabAngleRad * RAD_TO_DEG;

  if (nDotV < EDGE_ON_SIN) {
    const dp = input.pointerDeltaPx ?? { x: 0, y: 0 };
    const td = input.tangentScreenDir ?? { x: 1, y: 0 };
    const tLen = Math.hypot(td.x, td.y) || 1;
    const along = (dp.x * td.x + dp.y * td.y) / tLen;
    const rPx = Math.max(48, input.ringRadiusPx ?? 72);
    const rawDeltaDeg = (along / rPx) * RAD_TO_DEG;
    const unwrappedDeg = grabDeg + rawDeltaDeg;
    const step = input.altKey ? 0.1 : input.shiftKey ? 45 : input.stepDeg;
    const snappedDeg = snapToStep(rawDeltaDeg, step);
    return {
      rawDeltaDeg,
      snappedDeg,
      unwrappedDeg,
      held: false,
      precision: input.altKey ? 'fine' : 'step',
      curAngleRad: input.grabAngleRad + snappedDeg * DEG_TO_RAD,
    };
  }

  const denom = dot3(input.rayDir, input.axisN);
  if (Math.abs(denom) < 1e-6) {
    return {
      rawDeltaDeg: input.lastUnwrappedDeg - grabDeg,
      snappedDeg: input.lastSnappedDeg,
      unwrappedDeg: input.lastUnwrappedDeg,
      held: true,
      precision: 'step',
      curAngleRad: input.grabAngleRad + input.lastSnappedDeg * DEG_TO_RAD,
    };
  }

  const t = dot3(sub3(input.pivot, input.rayOrigin), input.axisN) / denom;
  if (t <= 0) {
    return {
      rawDeltaDeg: input.lastUnwrappedDeg - grabDeg,
      snappedDeg: input.lastSnappedDeg,
      unwrappedDeg: input.lastUnwrappedDeg,
      held: true,
      precision: 'step',
      curAngleRad: input.grabAngleRad + input.lastSnappedDeg * DEG_TO_RAD,
    };
  }

  const hit = add3(input.rayOrigin, mul3(input.rayDir, t));
  const rel = sub3(hit, input.pivot);
  const u = dot3(rel, input.axisU);
  const w = dot3(rel, input.axisV);
  const r = Math.hypot(u, w);

  if (r < input.ringRadiusWorld * DEAD_ZONE_FACTOR) {
    return {
      rawDeltaDeg: input.lastUnwrappedDeg - grabDeg,
      snappedDeg: input.lastSnappedDeg,
      unwrappedDeg: input.lastUnwrappedDeg,
      held: true,
      precision: 'step',
      curAngleRad: input.grabAngleRad + input.lastSnappedDeg * DEG_TO_RAD,
    };
  }

  let angleDeg = Math.atan2(w, u) * RAD_TO_DEG;
  while (angleDeg - input.lastUnwrappedDeg > 180) angleDeg -= 360;
  while (angleDeg - input.lastUnwrappedDeg < -180) angleDeg += 360;

  const rawDeltaDeg = angleDeg - grabDeg;
  const insideDial = r <= input.ringRadiusWorld * DIAL_OUTER_FACTOR;
  const precision: RotatePrecision = insideDial ? 'step' : 'fine';
  const step = input.altKey
    ? 0.1
    : insideDial
      ? input.shiftKey
        ? 5
        : input.stepDeg
      : input.shiftKey
        ? 45
        : 1;
  const snappedDeg = snapToStep(rawDeltaDeg, step);
  return {
    rawDeltaDeg,
    snappedDeg,
    unwrappedDeg: angleDeg,
    held: false,
    precision,
    curAngleRad: input.grabAngleRad + snappedDeg * DEG_TO_RAD,
  };
}

const circlePoints = (radius: number, segs = 72): [number, number, number][] => {
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([Math.cos(a) * radius, Math.sin(a) * radius, 0]);
  }
  return pts;
};

const sectorGeometry = (radius: number, startRad: number, deltaRad: number): THREE.BufferGeometry => {
  const absDelta = Math.abs(deltaRad);
  const clamped = Math.min(Math.PI * 2, absDelta);
  const segs = Math.max(8, Math.ceil((clamped / (Math.PI * 2)) * 72));
  const verts: number[] = [];
  const sign = deltaRad >= 0 ? 1 : -1;
  for (let i = 0; i < segs; i++) {
    const a0 = startRad + sign * (i / segs) * clamped;
    const a1 = startRad + sign * ((i + 1) / segs) * clamped;
    verts.push(0, 0, 0);
    verts.push(Math.cos(a0) * radius, Math.sin(a0) * radius, 0);
    verts.push(Math.cos(a1) * radius, Math.sin(a1) * radius, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  return g;
};

const tickGeometry = (radius: number): THREE.BufferGeometry => {
  const pts: number[] = [];
  for (let deg = 0; deg < 360; deg += 15) {
    const a = deg * DEG_TO_RAD;
    const major = deg % 45 === 0;
    const inner = radius * (major ? 0.86 : 0.92);
    const outer = radius * (major ? 1.04 : 1.0);
    pts.push(Math.cos(a) * inner, Math.sin(a) * inner, 0);
    pts.push(Math.cos(a) * outer, Math.sin(a) * outer, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
};

/** Curved double-arrow grab badge drawn in the ring's XY plane at angle `ang`. */
function CurvedArrowHandle({ radius, ang, color, lit }: { radius: number; ang: number; color: string; lit: boolean }) {
  const r = radius;
  const span = 0.22;
  const headLen = radius * 0.085;
  const headW = radius * 0.05;
  const arcPts = useMemo(() => {
    const pts: [number, number, number][] = [];
    for (let i = -8; i <= 8; i++) {
      const a = ang + (i / 8) * span;
      pts.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
    }
    return pts;
  }, [r, ang]);
  const makeHead = (endAng: number, dir: 1 | -1) => {
    const tip: V3 = [Math.cos(endAng) * r, Math.sin(endAng) * r, 0];
    const tx = -Math.sin(endAng) * dir;
    const ty = Math.cos(endAng) * dir;
    const rx = Math.cos(endAng);
    const ry = Math.sin(endAng);
    return [
      [tip[0] - tx * headLen + rx * headW, tip[1] - ty * headLen + ry * headW, 0] as [number, number, number],
      [tip[0], tip[1], 0] as [number, number, number],
      [tip[0] - tx * headLen - rx * headW, tip[1] - ty * headLen - ry * headW, 0] as [number, number, number],
    ];
  };
  const h1 = makeHead(ang + span, 1);
  const h2 = makeHead(ang - span, -1);
  return (
    <group>
      <Line points={arcPts} color={lit ? '#0f5d59' : color} lineWidth={lit ? 3.2 : 2.2} depthTest={false} transparent raycast={() => null} renderOrder={24} />
      <Line points={h1} color={lit ? '#0f5d59' : color} lineWidth={lit ? 2.6 : 2.0} depthTest={false} transparent raycast={() => null} renderOrder={24} />
      <Line points={h2} color={lit ? '#0f5d59' : color} lineWidth={lit ? 2.6 : 2.0} depthTest={false} transparent raycast={() => null} renderOrder={24} />
    </group>
  );
}

type FrozenDrag = {
  axis: AxisId;
  pivot: V3;
  u: V3;
  v: V3;
  n: V3;
  frame: LocalFrame;
  startSets: { mov: Features; tgts: Features[] } | null;
  grabAngleRad: number;
  lastUnwrappedDeg: number;
  lastSnappedDeg: number;
  ringRadiusWorld: number;
  tangentScreenDir: { x: number; y: number };
  ringRadiusPx: number;
  startPointer: { x: number; y: number };
};

export function RotateGizmo3D({
  d,
  ids,
  unified = false,
  emphasized = false,
  hidden = false,
  onActiveChange,
}: {
  d: Design;
  ids: string[];
  unified?: boolean;
  emphasized?: boolean;
  hidden?: boolean;
  onActiveChange?: (active: boolean) => void;
}) {
  const t = useT();
  const { camera, gl, size } = useThree();
  const ray = useRayFromScreen();
  const rotateWorld = useStore((s) => !!s.sculpt.rotateWorld);
  const st = useStore.getState;
  const sc = d.sculpt!;

  const [hoverAxis, setHoverAxis] = useState<AxisId | null>(null);
  const [activeState, setActiveState] = useState<{
    axis: AxisId;
    deg: number;
    precision: RotatePrecision;
    snapped: boolean;
    grabRad: number;
    pivot: V3;
    frame: LocalFrame;
    radius: number;
  } | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const typedRef = useRef<string | null>(null);
  const setTypedBoth = (v: string | null) => {
    typedRef.current = v;
    setTyped(v);
  };

  const dragRef = useRef<FrozenDrag | null>(null);
  const [radius, setRadius] = useState(32);
  const [edgeOn, setEdgeOn] = useState<Record<AxisId, boolean>>({ x: false, y: false, z: false });
  const [handleAng, setHandleAng] = useState<Record<AxisId, number>>({ x: 0, y: 0, z: 0 });

  const box = unionBox(ids.map((id) => worldBox(sc, id)));
  const centre: V3 | null = box
    ? [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2]
    : null;
  const shapeRadius = box
    ? Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) * 0.5
    : 40;
  const liveFrame = localFrameOf(sc, ids, rotateWorld);

  // Dynamically size rings so they frame the shape nicely at any zoom level
  useFrame(() => {
    if (!centre || dragRef.current) return;
    const cVec = new THREE.Vector3(...centre);
    const mmpp = mmPerPx(camera, size.height, cVec);
    const nextR = unified
      ? Math.max(48 * mmpp, Math.min(Math.max(shapeRadius * 1.25, 96 * mmpp), shapeRadius * 1.16))
      : Math.max(40 * mmpp, Math.min(68 * mmpp, shapeRadius * 0.85));
    if (Math.abs(nextR - radius) > nextR * 0.03) setRadius(nextR);

    const viewDir: V3 = camera instanceof THREE.OrthographicCamera
      ? (() => {
          const vd = camera.getWorldDirection(new THREE.Vector3());
          return [vd.x, vd.y, vd.z];
        })()
      : norm3(sub3(centre, [camera.position.x, camera.position.y, camera.position.z]));
    const camOff = sub3([camera.position.x, camera.position.y, camera.position.z], centre);

    const nextEdge: Record<AxisId, boolean> = { x: false, y: false, z: false };
    const nextAng: Record<AxisId, number> = { x: 0, y: 0, z: 0 };
    for (const ax of ['x', 'y', 'z'] as AxisId[]) {
      const b = basisForAxis(liveFrame, ax);
      nextEdge[ax] = Math.abs(dot3(b.n, viewDir)) < EDGE_ON_SIN;
      const cu = dot3(camOff, b.u);
      const cv = dot3(camOff, b.v);
      if (Math.hypot(cu, cv) > 1e-4) nextAng[ax] = Math.atan2(cv, cu);
    }
    if (nextEdge.x !== edgeOn.x || nextEdge.y !== edgeOn.y || nextEdge.z !== edgeOn.z) {
      setEdgeOn(nextEdge);
    }
    if (
      Math.abs(nextAng.x - handleAng.x) > 0.08 ||
      Math.abs(nextAng.y - handleAng.y) > 0.08 ||
      Math.abs(nextAng.z - handleAng.z) > 0.08
    ) {
      setHandleAng(nextAng);
    }
  });

  const toScreen = (p: V3) => {
    const r = gl.domElement.getBoundingClientRect();
    const v = new THREE.Vector3(...p).project(camera);
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  };

  const getViewDir = (pivot: V3): V3 => {
    if (camera instanceof THREE.OrthographicCamera) {
      const vd = camera.getWorldDirection(new THREE.Vector3());
      return norm3([vd.x, vd.y, vd.z]);
    }
    return norm3(sub3(pivot, [camera.position.x, camera.position.y, camera.position.z]));
  };

  const drag = useHandleDrag({
    move: (ev) => {
      const fd = dragRef.current;
      if (!fd) return;
      const rObj = ray(ev.clientX, ev.clientY);
      const viewDir = getViewDir(fd.pivot);
      const out = solveRotateDrag({
        pivot: fd.pivot,
        axisU: fd.u,
        axisV: fd.v,
        axisN: fd.n,
        viewDir,
        rayOrigin: [rObj.origin.x, rObj.origin.y, rObj.origin.z],
        rayDir: [rObj.direction.x, rObj.direction.y, rObj.direction.z],
        grabAngleRad: fd.grabAngleRad,
        lastUnwrappedDeg: fd.lastUnwrappedDeg,
        lastSnappedDeg: fd.lastSnappedDeg,
        ringRadiusWorld: fd.ringRadiusWorld,
        stepDeg: turnStep(),
        shiftKey: ev.shiftKey,
        altKey: ev.altKey,
        pointerDeltaPx: { x: ev.clientX - fd.startPointer.x, y: ev.clientY - fd.startPointer.y },
        tangentScreenDir: fd.tangentScreenDir,
        ringRadiusPx: fd.ringRadiusPx,
      });
      if (out.held) return;
      fd.lastUnwrappedDeg = out.unwrappedDeg;
      let finalDeg = out.snappedDeg;
      let snapped = false;
      if (fd.startSets && !noSmartSnap(ev) && out.precision === 'step') {
        const snap = snapTurn(fd.startSets.mov, fd.startSets.tgts, fd.n, out.rawDeltaDeg, 4, { floor: true });
        if (snap) {
          finalDeg = snap.deg;
          snapped = true;
          showSnap([snap.mark]);
        } else {
          showSnap(null);
        }
      } else {
        showSnap(null);
      }
      if (Math.abs(finalDeg - fd.lastSnappedDeg) > 1e-6 || snapped) {
        fd.lastSnappedDeg = finalDeg;
        st().preview((dd) => turnShapes(dd as Design, ids, fd.n, finalDeg, fd.pivot));
      }
      setActiveState({
        axis: fd.axis,
        deg: finalDeg,
        precision: out.precision,
        snapped,
        grabRad: fd.grabAngleRad,
        pivot: fd.pivot,
        frame: fd.frame,
        radius: fd.ringRadiusWorld,
      });
    },
    end: (cancel) => {
      dragRef.current = null;
      setActiveState(null);
      setTypedBoth(null);
      showSnap(null);
      onActiveChange?.(false);
      if (cancel) st().cancel();
      else st().commit();
    },
  });

  // Keyboard degree typing while dragging (digits, '-', '.', Enter commits, Esc cancels)
  useEffect(() => {
    if (!activeState) return;
    const key = (ev: KeyboardEvent) => {
      const fd = dragRef.current;
      if (!fd) return;
      if (/^[0-9.,\-]$/.test(ev.key)) {
        ev.preventDefault();
        ev.stopPropagation();
        setTypedBoth((typedRef.current ?? '') + ev.key);
      } else if (ev.key === 'Backspace') {
        ev.preventDefault();
        ev.stopPropagation();
        setTypedBoth(typedRef.current ? typedRef.current.slice(0, -1) : null);
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        const v = Number((typedRef.current ?? '').replace(',', '.'));
        if (Number.isFinite(v)) {
          fd.lastSnappedDeg = v;
          st().preview((dd) => turnShapes(dd as Design, ids, fd.n, v, fd.pivot));
        }
        setTypedBoth(null);
        window.dispatchEvent(new PointerEvent('pointerup'));
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [!!activeState, ids.join(',')]);

  const startAxisDrag = (axis: AxisId) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || !centre) return;
    e.stopPropagation();
    const base = st().txnBase ?? st().design;
    const baseBox = unionBox(ids.map((id) => worldBox(base.sculpt!, id)));
    const pivot: V3 = baseBox
      ? [(baseBox.min[0] + baseBox.max[0]) / 2, (baseBox.min[1] + baseBox.max[1]) / 2, (baseBox.min[2] + baseBox.max[2]) / 2]
      : centre;
    const frame = localFrameOf(base.sculpt!, ids, rotateWorld);
    const { u, v, n } = basisForAxis(frame, axis);
    const viewDir = getViewDir(pivot);
    const rObj = ray(e.nativeEvent.clientX, e.nativeEvent.clientY);
    const denom = dot3([rObj.direction.x, rObj.direction.y, rObj.direction.z], n);
    let grabAngleRad = handleAng[axis];
    if (Math.abs(dot3(n, viewDir)) >= EDGE_ON_SIN && Math.abs(denom) > 1e-6) {
      const tHit = dot3(sub3(pivot, [rObj.origin.x, rObj.origin.y, rObj.origin.z]), n) / denom;
      if (tHit > 0) {
        const hit = add3([rObj.origin.x, rObj.origin.y, rObj.origin.z], mul3([rObj.direction.x, rObj.direction.y, rObj.direction.z], tHit));
        const rel = sub3(hit, pivot);
        grabAngleRad = Math.atan2(dot3(rel, v), dot3(rel, u));
      }
    }
    const grabPt = add3(pivot, add3(mul3(u, Math.cos(grabAngleRad) * radius), mul3(v, Math.sin(grabAngleRad) * radius)));
    const tangWorld = add3(mul3(u, -Math.sin(grabAngleRad)), mul3(v, Math.cos(grabAngleRad)));
    const s0 = toScreen(grabPt);
    const s1 = toScreen(add3(grabPt, mul3(tangWorld, 10)));
    const sC = toScreen(pivot);
    const ringRadiusPx = Math.max(48, Math.hypot(s0.x - sC.x, s0.y - sC.y));
    const tdx = s1.x - s0.x;
    const tdy = s1.y - s0.y;
    const tLen = Math.hypot(tdx, tdy) || 1;
    const startSets = snapSets(base.sculpt!, ids);

    dragRef.current = {
      axis,
      pivot,
      u,
      v,
      n,
      frame,
      startSets,
      grabAngleRad,
      lastUnwrappedDeg: grabAngleRad * RAD_TO_DEG,
      lastSnappedDeg: 0,
      ringRadiusWorld: radius,
      tangentScreenDir: { x: tdx / tLen, y: tdy / tLen },
      ringRadiusPx,
      startPointer: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY },
    };
    setActiveState({
      axis,
      deg: 0,
      precision: 'step',
      snapped: false,
      grabRad: grabAngleRad,
      pivot,
      frame,
      radius,
    });
    onActiveChange?.(true);
    drag(e);
  };

  if (!centre || (hidden && !activeState)) return null;

  const shownPivot = activeState?.pivot ?? centre;
  const shownFrame = activeState?.frame ?? liveFrame;
  const shownR = activeState?.radius ?? radius;
  const tubeR = Math.max(0.4, shownR * 0.016);
  const hitTubeR = Math.max(3.5, shownR * 0.14);

  const ringQuat = (axis: AxisId) => {
    const { u, v, n } = basisForAxis(shownFrame, axis);
    return new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(...u), new THREE.Vector3(...v), new THREE.Vector3(...n)),
    );
  };

  return (
    <group userData={{ noAO: true }}>
      {(['x', 'y', 'z'] as AxisId[]).map((axis) => {
        const isActive = activeState?.axis === axis;
        const otherActive = !!activeState && !isActive;
        const isHover = !activeState && hoverAxis === axis;
        const lit = isActive || isHover;
        const dimEdge = edgeOn[axis] && !lit;
        const ringOnlyHandle = unified && !emphasized && !lit;
        const color = lit ? '#16a34a' : AXIS_COLOR[axis];
        const opacity = otherActive
          ? (unified ? 0.08 : 0.15)
          : ringOnlyHandle
            ? (dimEdge ? 0.06 : 0.14)
            : dimEdge
              ? 0.22
              : lit
                ? 1
                : 0.85;
        const q = ringQuat(axis);
        const showDial = isActive || isHover;
        const handleAngle = isActive ? activeState!.grabRad + activeState!.deg * DEG_TO_RAD : handleAng[axis];
        const hitSpan = 0.22 * 3.0;
        return (
          <group key={axis} position={shownPivot} quaternion={q}>
            {/* Hit torus & resting ring */}
            <group
              onPointerOver={(e) => {
                e.stopPropagation();
                if (!dragRef.current) setHoverAxis(axis);
              }}
              onPointerOut={() => setHoverAxis((h) => (h === axis ? null : h))}
              onPointerDown={startAxisDrag(axis)}
              userData={{ testId: AXIS_TEST_ID[axis] }}
            >
              <mesh renderOrder={22} raycast={() => null}>
                <torusGeometry args={[shownR, lit ? tubeR * 1.45 : ringOnlyHandle ? tubeR * 0.75 : tubeR, 8, 72]} />
                <meshBasicMaterial color={color} opacity={opacity} transparent depthTest={false} depthWrite={false} />
              </mesh>
              <mesh renderOrder={20} raycast={ringOnlyHandle ? () => null : priorityRaycast}>
                <torusGeometry args={[shownR, hitTubeR, 8, 48]} />
                <meshBasicMaterial color="white" opacity={0} transparent depthTest={false} depthWrite={false} />
              </mesh>
              {/* In unified idle mode, only the curved double-arrow handle intercepts clicks */}
              {ringOnlyHandle && (
                <mesh rotation={[0, 0, handleAngle - hitSpan * 0.5]} renderOrder={23} raycast={priorityRaycast}>
                  <torusGeometry args={[shownR, hitTubeR * 1.25, 8, 16, hitSpan]} />
                  <meshBasicMaterial color="white" opacity={0} transparent depthTest={false} depthWrite={false} />
                </mesh>
              )}
            </group>

            {/* Layerling curved double-arrow handle on camera-facing side */}
            {!otherActive && (
              <CurvedArrowHandle radius={shownR} ang={handleAngle} color={AXIS_COLOR[axis]} lit={lit} />
            )}

            {/* Protractor dial shown while hovering or dragging this axis */}
            {showDial && <ProtractorDial radius={shownR} color={AXIS_COLOR[axis]} active={isActive ? activeState : null} />}
          </group>
        );
      })}

      {/* Floating readout pill */}
      {activeState && (
        <StageHtml position={shownPivot} zIndexRange={HTML_Z} style={{ pointerEvents: 'none' }}>
          <span className="w-dim ghost gizmo-readout rotate-readout" data-testid="rotate-readout">
            <b>
              {typed !== null
                ? `${typed}▏`
                : `${activeState.deg > 0 ? '+' : ''}${fmtNum(Math.round(activeState.deg * 10) / 10)}°`}
            </b>
            <small className="rot-mode-tag">
              {activeState.snapped
                ? t('sculpt.rotSnap')
                : activeState.precision === 'fine'
                  ? t('sculpt.rotFine')
                  : t('sculpt.rotStep', { n: fmtNum(turnStep(), 0) })}
            </small>
          </span>
        </StageHtml>
      )}
    </group>
  );
}

function ProtractorDial({
  radius,
  color,
  active,
}: {
  radius: number;
  color: string;
  active: { deg: number; grabRad: number; precision: RotatePrecision } | null;
}) {
  const ticks = useMemo(() => tickGeometry(radius), [radius]);
  const outerPts = useMemo(() => circlePoints(radius * DIAL_OUTER_FACTOR, 72), [radius]);
  const sector = useMemo(
    () => (active && Math.abs(active.deg) > 0.1 ? sectorGeometry(radius, active.grabRad, active.deg * DEG_TO_RAD) : null),
    [radius, active?.grabRad, active?.deg],
  );
  useEffect(() => () => ticks.dispose(), [ticks]);
  useEffect(() => () => sector?.dispose(), [sector]);

  const startLine: [number, number, number][] | null = active
    ? [
        [0, 0, 0],
        [Math.cos(active.grabRad) * radius, Math.sin(active.grabRad) * radius, 0],
      ]
    : null;
  const curRad = active ? active.grabRad + active.deg * DEG_TO_RAD : 0;
  const curLine: [number, number, number][] | null = active
    ? [
        [0, 0, 0],
        [Math.cos(curRad) * radius, Math.sin(curRad) * radius, 0],
      ]
    : null;

  return (
    <group>
      {/* Protractor tick marks (15° minor, 45° major) */}
      <lineSegments geometry={ticks} renderOrder={21} raycast={() => null}>
        <lineBasicMaterial color={color} opacity={active ? 0.78 : 0.45} transparent depthTest={false} depthWrite={false} />
      </lineSegments>

      {/* Local axis spindle line through the pivot (only while dragging) */}
      {active && (
        <Line
          points={[
            [0, 0, -radius * 0.9],
            [0, 0, radius * 0.9],
          ]}
          color={color}
          lineWidth={1.6}
          dashed
          dashSize={radius * 0.08}
          gapSize={radius * 0.06}
          transparent
          opacity={0.75}
          depthTest={false}
          raycast={() => null}
          renderOrder={21}
        />
      )}

      {/* Dashed outer precision boundary (inside snaps, outside = 1° free) */}
      {active && (
        <Line
          points={outerPts}
          color={active.precision === 'fine' ? '#0f5d59' : color}
          lineWidth={active.precision === 'fine' ? 1.8 : 1.1}
          dashed
          dashSize={radius * 0.1}
          gapSize={radius * 0.08}
          transparent
          opacity={active.precision === 'fine' ? 0.75 : 0.35}
          depthTest={false}
          raycast={() => null}
          renderOrder={20}
        />
      )}

      {/* Angle sweep wedge + start/current radials */}
      {sector && (
        <mesh geometry={sector} renderOrder={19} raycast={() => null}>
          <meshBasicMaterial color={color} opacity={0.18} transparent side={THREE.DoubleSide} depthTest={false} depthWrite={false} />
        </mesh>
      )}
      {startLine && <Line points={startLine} color={color} lineWidth={1.6} transparent opacity={0.65} depthTest={false} raycast={() => null} renderOrder={22} />}
      {curLine && <Line points={curLine} color="#0f5d59" lineWidth={2.4} transparent opacity={0.95} depthTest={false} raycast={() => null} renderOrder={23} />}
    </group>
  );
}
