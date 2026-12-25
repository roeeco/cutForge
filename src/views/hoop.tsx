// The parts of the turn hoop, shared by Build from shapes (RotateGizmo3D: a hoop for each direction round a shape) and
// the Workshop's grown walls (HingeHoop: one hoop round the edge a wall stands on): the drag round a hoop, the bent
// arrow to hold it by, and the dial that opens while it is turned.
import { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { V3 } from '../model/types';

export type RotatePrecision = 'step' | 'fine';

export const EDGE_ON_SIN = Math.sin((15 * Math.PI) / 180);
export const DIAL_OUTER_FACTOR = 1.35;
const DEAD_ZONE_FACTOR = 0.12;
export const RAD_TO_DEG = 180 / Math.PI;
export const DEG_TO_RAD = Math.PI / 180;

export const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul3 = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm3 = (a: V3): V3 => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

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
  /** The step the turn went by (degrees). */
  step: number;
  curAngleRad: number;
};

export function snapToStep(raw: number, step: number): number {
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
      step,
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
      step: input.stepDeg,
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
      step: input.stepDeg,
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
      step: input.stepDeg,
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
    step,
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

export const sectorGeometry = (radius: number, startRad: number, deltaRad: number): THREE.BufferGeometry => {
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

/** The 15° marks round a hoop; `at`: only the ones it says yes to. */
export const tickGeometry = (radius: number, at?: (deg: number) => boolean): THREE.BufferGeometry => {
  const pts: number[] = [];
  for (let deg = 0; deg < 360; deg += 15) {
    if (at && !at(deg)) continue;
    const a = deg * DEG_TO_RAD;
    const major = deg % 45 === 0;
    // outside the hoop, clear of the shape
    const inner = radius * 1.03;
    const outer = radius * (major ? 1.12 : 1.07);
    pts.push(Math.cos(a) * inner, Math.sin(a) * inner, 0);
    pts.push(Math.cos(a) * outer, Math.sin(a) * outer, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
};

/** Outline of the two-headed arrow, bent round radius R about angle 0 (sizes in screen px, `px` mm each): `flat` in the hoop's plane, or on edge (wrapped round it) for a hoop seen side-on. */
function bentArrow(R: number, px: number, flat: boolean, grow: number): THREE.BufferGeometry {
  const len = Math.min(54 * px, R * 1.7), k = len / (54 * px);
  const head = 18 * px * k, half = len / 2 + grow * px, L = 2 * half;
  const n = 48, pos: number[] = [], idx: number[] = [];
  const f = (head + grow * px) / L;
  for (let i = 0; i <= n; i++) {
    const t = i / n, e = Math.min(t, 1 - t);
    const w = ((e < f ? (e / f) * 10.5 : 3) * k + grow) * px;
    const a = (-half + t * L) / R, c = Math.cos(a), s = Math.sin(a);
    if (flat) pos.push(c * (R - w), s * (R - w), 0, c * (R + w), s * (R + w), 0);
    else pos.push(c * R, s * R, -w, c * R, s * R, w);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** The arrow to grab, over everything, with a white rim. */
export function ArrowHandle({ radius, px, ang, color, flat, lit, testId }: { radius: number; px: number; ang: number; color: string; flat: boolean; lit: boolean; testId: string }) {
  const [body, rim, grab] = useMemo(() => [bentArrow(radius, px, flat, lit ? 1 : 0), bentArrow(radius, px, flat, lit ? 3.5 : 2.5), bentArrow(radius, px, flat, 9)], [radius, px, flat, lit]);
  useEffect(() => () => [body, rim, grab].forEach((g) => g.dispose()), [body, rim, grab]);
  const over = { transparent: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false } as const;
  return (
    <group rotation={[0, 0, ang]}>
      <mesh geometry={grab} raycast={nearRaycast} renderOrder={20}>
        <meshBasicMaterial opacity={0} {...over} />
      </mesh>
      <mesh geometry={rim} raycast={() => null} renderOrder={25}>
        <meshBasicMaterial color="white" opacity={0.95} {...over} />
      </mesh>
      <mesh geometry={body} raycast={() => null} renderOrder={26}>
        <meshBasicMaterial color={color} {...over} />
      </mesh>
      <group position={[radius, 0, 0]} userData={{ testId: `${testId}-arrow` }} />
    </group>
  );
}

/** The arrows come before the hoops, and both before the shape. */
export function nearRaycast(this: THREE.Mesh, rc: THREE.Raycaster, out: THREE.Intersection[]) {
  const n = out.length;
  THREE.Mesh.prototype.raycast.call(this, rc, out);
  for (let i = n; i < out.length; i++) out[i].distance = 1e-4 * (i - n + 1);
}

export function ProtractorDial({
  radius,
  color,
  active,
}: {
  radius: number;
  color: string;
  active: { deg: number; grabRad: number; precision: RotatePrecision };
}) {
  const ticks = useMemo(() => tickGeometry(radius), [radius]);
  const outerPts = useMemo(() => circlePoints(radius * DIAL_OUTER_FACTOR, 72), [radius]);
  const sector = useMemo(
    () => (Math.abs(active.deg) > 0.1 ? sectorGeometry(radius, active.grabRad, active.deg * DEG_TO_RAD) : null),
    [radius, active.grabRad, active.deg],
  );
  useEffect(() => () => ticks.dispose(), [ticks]);
  useEffect(() => () => sector?.dispose(), [sector]);

  const ray = (a: number): [number, number, number][] => [[0, 0, 0], [Math.cos(a) * radius, Math.sin(a) * radius, 0]];
  const startLine = ray(active.grabRad), curLine = ray(active.grabRad + active.deg * DEG_TO_RAD);

  return (
    <group>
      {/* Protractor tick marks (15° minor, 45° major) */}
      <lineSegments geometry={ticks} renderOrder={21} raycast={() => null}>
        <lineBasicMaterial color={color} opacity={0.78} transparent depthTest={false} depthWrite={false} />
      </lineSegments>

      {/* Dashed: past here it turns by single degrees */}
      {active.precision === 'fine' && (
        <Line
          points={outerPts}
          color="#0f5d59"
          lineWidth={1.8}
          dashed
          dashSize={radius * 0.1}
          gapSize={radius * 0.08}
          transparent
          opacity={0.75}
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
      <Line points={startLine} color={color} lineWidth={1.6} transparent opacity={0.65} depthTest={false} raycast={() => null} renderOrder={22} />
      <Line points={curLine} color="#0f5d59" lineWidth={2} transparent opacity={0.95} depthTest={false} raycast={() => null} renderOrder={23} />
    </group>
  );
}
