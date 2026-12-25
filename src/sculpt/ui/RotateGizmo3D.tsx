// The turn gizmo of Build from shapes: a fine hoop round the shape for each direction, as tight as the shape allows
// there and passing behind it, with a small bent arrow on the viewer's side (the owner chose it from three sketches,
// 22 December 2026: the rings of before were one big size and drawn over the shape, back and all). The hoop in use
// thickens and shows its degrees; the other two go.
// Freezes pivot and local orthonormal basis on pointerdown so neither ever drifts mid-drag.
// Drag near the hoop to snap to ticks (15° default, Shift 5°); drag well outside it for 1° precision (Shift 45°).
import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Design, Sculpt, V3 } from '../../model/types';
import { noSmartSnap, turnStep, useStore, useT } from '../../store/store';
import { turnShapes, worldPose } from '../ops';
import { snapTurn, type Features } from '../snap';
import { showSnap, snapSets } from './SnapMarks';
import { selectionFrame } from './ScaleFrame';
import { m4Apply, qRot } from '../xform';
import { unionBox, worldBox, type Box3 } from './geom';
import { fmtNum } from '../../i18n';
import { add3, ArrowHandle, DEG_TO_RAD, dot3, EDGE_ON_SIN, len3, mul3, norm3, ProtractorDial, RAD_TO_DEG, solveRotateDrag, sub3, type RotatePrecision } from '../../views/hoop';
import { HTML_Z, mmPerPx, StageHtml, useHandleDrag, useRayFromScreen } from '../../views/widgets';

export type AxisId = 'x' | 'y' | 'z';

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

const AXES: AxisId[] = ['x', 'y', 'z'];
const AXIS_WORD = { x: 'insp.tilt', y: 'xform.turn', z: 'insp.roll' } as const;

/** What the hoops go round: the selection's reach from the pivot along each of the gizmo's axes. */
export function hoopReach(d: Design, ids: string[], frame: LocalFrame, pivot: V3): Record<AxisId, number> {
  const fr = selectionFrame(d, ids);
  const out: Record<AxisId, number> = { x: 0, y: 0, z: 0 };
  if (!fr) return out;
  const b: Box3 = fr.box;
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) {
    const rel = sub3(m4Apply(fr.M, [x, y, z]), pivot);
    out.x = Math.max(out.x, Math.abs(dot3(rel, frame.axX)));
    out.y = Math.max(out.y, Math.abs(dot3(rel, frame.axY)));
    out.z = Math.max(out.z, Math.abs(dot3(rel, frame.axZ)));
  }
  return out;
}

/** Each hoop's radius: round the corners of the shape seen along its axis, `px` mm to a screen pixel; never too small to use. */
export function hoopRadii(reach: Record<AxisId, number>, px: number): Record<AxisId, number> {
  const round = (a: number, b: number, nest: number) => Math.max(34 * px, Math.hypot(a, b) + (11 + nest) * px);
  return { x: round(reach.y, reach.z, 0), y: round(reach.z, reach.x, 4), z: round(reach.x, reach.y, 2) };
}

/** Arrows keep this far apart on screen (px). */
const ARROW_APART = 56;
/** The arrows' places: each where its hoop comes nearest the viewer, moved along the hoop where two would meet. */
export function spreadArrows(near: Record<AxisId, number>, screen: (axis: AxisId, ang: number) => { x: number; y: number }): Record<AxisId, number> {
  const out = { ...near };
  const taken: { x: number; y: number }[] = [];
  for (const axis of ['y', 'x', 'z'] as AxisId[]) {
    for (const off of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) {
      const p = screen(axis, near[axis] + off);
      if (taken.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < ARROW_APART)) continue;
      out[axis] = near[axis] + off;
      break;
    }
    taken.push(screen(axis, out[axis]));
  }
  return out;
}

/** Does the shape stand between the viewer and a point (its box in the gizmo's axes, a little smaller: most shapes do not fill theirs)? */
export function behindShape(origin: V3, dir: V3, dist: number, pivot: V3, frame: LocalFrame, reach: Record<AxisId, number>): boolean {
  const o = sub3(origin, pivot);
  let lo = 0, hi = dist;
  for (const [ax, h] of [[frame.axX, reach.x], [frame.axY, reach.y], [frame.axZ, reach.z]] as [V3, number][]) {
    const p = dot3(o, ax), v = dot3(dir, ax), e = h * 0.85;
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(p) > e) return false;
      continue;
    }
    const a = (-e - p) / v, b = (e - p) / v;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  return hi > lo;
}

type FrozenDrag = {
  axis: AxisId;
  pivot: V3;
  u: V3;
  v: V3;
  n: V3;
  frame: LocalFrame;
  radii: Record<AxisId, number>;
  px: number;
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
}: {
  d: Design;
  ids: string[];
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
    radii: Record<AxisId, number>;
    px: number;
  } | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const typedRef = useRef<string | null>(null);
  const setTypedBoth = (v: string | null) => {
    typedRef.current = v;
    setTyped(v);
  };

  const dragRef = useRef<FrozenDrag | null>(null);
  // mm to a screen pixel at the shape: the arrows and lines keep their size on screen
  const [px, setPx] = useState(0.5);
  const [flat, setFlat] = useState<Record<AxisId, boolean>>({ x: true, y: true, z: true });
  const [handleAng, setHandleAng] = useState<Record<AxisId, number>>({ x: 0, y: 0, z: 0 });

  const box = unionBox(ids.map((id) => worldBox(sc, id)));
  const centre: V3 | null = box
    ? [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2]
    : null;
  const liveFrame = localFrameOf(sc, ids, rotateWorld);
  const reach = hoopReach(d, ids, liveFrame, centre ?? [0, 0, 0]);
  const radii = hoopRadii(reach, px);

  // the lines and arrows for this zoom, and each arrow on the side of its hoop toward the viewer
  useFrame(() => {
    if (!centre || dragRef.current) return;
    const mmpp = mmPerPx(camera, size.height, new THREE.Vector3(...centre));
    if (Math.abs(mmpp - px) > px * 0.03) setPx(mmpp);
    const viewDir = getViewDir(centre);
    const camOff = camera instanceof THREE.OrthographicCamera ? mul3(viewDir, -1) : sub3([camera.position.x, camera.position.y, camera.position.z], centre);
    const nextFlat = { ...flat };
    const near = { ...handleAng };
    for (const ax of AXES) {
      const b = basisForAxis(liveFrame, ax);
      // (a little play, so it does not flicker between the two)
      const side = Math.abs(dot3(b.n, viewDir));
      nextFlat[ax] = flat[ax] ? side > 0.38 : side > 0.44;
      const cu = dot3(camOff, b.u), cv = dot3(camOff, b.v);
      if (Math.hypot(cu, cv) > 1e-4 * len3(camOff)) near[ax] = Math.atan2(cv, cu);
    }
    if (AXES.some((ax) => nextFlat[ax] !== flat[ax])) setFlat(nextFlat);
    const at = (ax: AxisId, ang: number) => {
      const b = basisForAxis(liveFrame, ax);
      return toScreen(add3(centre, add3(mul3(b.u, Math.cos(ang) * radii[ax]), mul3(b.v, Math.sin(ang) * radii[ax]))));
    };
    const next = spreadArrows(near, at);
    if (AXES.some((ax) => Math.abs(next[ax] - handleAng[ax]) > 0.04)) setHandleAng(next);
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
        radii: fd.radii,
        px: fd.px,
      });
    },
    end: (cancel) => {
      dragRef.current = null;
      setActiveState(null);
      setTypedBoth(null);
      showSnap(null);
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
    const radius = radii[axis];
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
    // (not from the arrow to the middle: seen edge-on, the arrow stands over the middle)
    const ringRadiusPx = Math.max(48, radius / px);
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
      radii,
      px,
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
      radii,
      px,
    });
    drag(e);
  };

  if (!centre) return null;

  const shownPivot = activeState?.pivot ?? centre;
  const shownFrame = activeState?.frame ?? liveFrame;
  const shownRadii = activeState?.radii ?? radii;
  const shownPx = activeState?.px ?? px;

  /** A hoop is grabbed where it is seen, not through the shape. */
  const hoopRaycast = function (this: THREE.Mesh, rc: THREE.Raycaster, out: THREE.Intersection[]) {
    const hits: THREE.Intersection[] = [];
    THREE.Mesh.prototype.raycast.call(this, rc, hits);
    const o = rc.ray.origin, v = rc.ray.direction;
    for (const h of hits) if (!behindShape([o.x, o.y, o.z], [v.x, v.y, v.z], h.distance, shownPivot, shownFrame, reach)) out.push({ ...h, distance: 1e-3 * (out.length + 1) });
  };

  const ringQuat = (axis: AxisId) => {
    const { u, v, n } = basisForAxis(shownFrame, axis);
    return new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(...u), new THREE.Vector3(...v), new THREE.Vector3(...n)),
    );
  };

  return (
    <group userData={{ noAO: true }}>
      {AXES.map((axis) => {
        const isActive = activeState?.axis === axis;
        if (activeState && !isActive) return null;
        const lit = isActive || hoverAxis === axis;
        const color = AXIS_COLOR[axis];
        const R = shownRadii[axis];
        const handleAngle = isActive ? activeState!.grabRad + activeState!.deg * DEG_TO_RAD : handleAng[axis];
        return (
          <group key={axis} position={shownPivot} quaternion={ringQuat(axis)}>
            <group
              onPointerOver={(e) => {
                e.stopPropagation();
                if (!dragRef.current) setHoverAxis(axis);
              }}
              onPointerOut={() => setHoverAxis((h) => (h === axis ? null : h))}
              onPointerDown={startAxisDrag(axis)}
              userData={{ testId: AXIS_TEST_ID[axis] }}
            >
              {/* in front of the shape */}
              <mesh renderOrder={22} raycast={() => null}>
                <torusGeometry args={[R, (lit ? 2.2 : 1) * shownPx, 8, 96]} />
                <meshBasicMaterial color={color} opacity={lit ? 0.95 : 0.55} transparent depthWrite={false} />
              </mesh>
              {/* behind it: a hint of the way round */}
              <mesh renderOrder={21} raycast={() => null}>
                <torusGeometry args={[R, 0.9 * shownPx, 6, 96]} />
                <meshBasicMaterial color={color} opacity={lit ? 0.35 : 0.14} transparent depthWrite={false} depthFunc={THREE.GreaterDepth} />
              </mesh>
              <mesh renderOrder={20} raycast={hoopRaycast}>
                <torusGeometry args={[R, 8 * shownPx, 6, 48]} />
                <meshBasicMaterial opacity={0} transparent depthTest={false} depthWrite={false} />
              </mesh>
              <ArrowHandle radius={R} px={shownPx} ang={handleAngle} color={color} flat={flat[axis]} lit={lit} testId={AXIS_TEST_ID[axis]} />
              {/* pointed at: which way this one turns, in the words of the piece's own card */}
              {hoverAxis === axis && !activeState && (
                <StageHtml position={[Math.cos(handleAngle) * (R + 46 * shownPx), Math.sin(handleAngle) * (R + 46 * shownPx), 0]} zIndexRange={HTML_Z} style={{ pointerEvents: 'none' }}>
                  <span className="w-dim ghost" style={{ borderColor: color }} data-testid="turn-hint">{t(AXIS_WORD[axis])} · {axis.toUpperCase()}</span>
                </StageHtml>
              )}
            </group>
            {isActive && <ProtractorDial radius={R} color={color} active={activeState!} />}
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
