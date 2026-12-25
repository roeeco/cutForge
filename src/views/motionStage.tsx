// A moving board on the stage, with the same three jobs as any board (the owner, 25 December 2026: "drag and rotate the
// mechanisms to relocate it freely with the main transform tools; resize tool can control slide length"):
//   Move   its arrows, or dragging the board itself, put it elsewhere on the other board, with its pin or its slot
//   Turn   its ring, or dragging the board round, turns it there, a slider with its slot
//   Size   a slot's two ends set how far it slides, beside the board's own size arrows; and dragging the board tries
//          the movement (nothing is changed), as it does where there are no jobs to choose
// The pin's handle (Turn and Size) puts the pin through another place, the boards staying where they are.
import * as THREE from 'three';
import type { Design, MotionSpec, P2, V3 } from '../model/types';
import type { SlideMotion } from '../model/motionTypes';
import { matDir, toLocal, toWorld } from '../model/frame';
import { tOf } from '../model/materials';
import { slotFit } from '../model/motion';
import { moveKindOf, moveMount, movePin, mountPoint, setSlotEnd, snapMount, turnMount } from '../model/moving';
import { clampMotionValue } from '../model/trialValues';
import { v3add, v3cross, v3mul, v3norm } from '../geom/v3';
import { useStore } from '../store/store';
import type { Job } from '../ui/jobs';
import { Gizmo, ScreenSized, snapAngle, topRaycast, useHandleDrag, useRayFromScreen, type GizmoMode } from './widgets';
import { STAGE } from './palette';

const IDM = new THREE.Matrix4();
const W = (m: THREE.Matrix4, p: V3) => new THREE.Vector3(...p).applyMatrix4(m);
const Wdir = (m: THREE.Matrix4, v: V3) => new THREE.Vector3(...v).transformDirection(m).normalize();

/** A drag of the board itself, from where it was taken: trying its movement, or moving or turning it for good. */
export type MotionTry = { id: string; job: 'try' | 'move' | 'turn'; tol: number; plane: THREE.Plane; from: THREE.Vector3; pivot: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; v0: number; turned: number; last: number };

export function beginMotionTry(d: Design, m: MotionSpec, xf: Map<string, THREE.Matrix4>, point: THREE.Vector3, job: Job | null, tol: number): MotionTry | null {
  const A = d.panels[m.anchorId];
  const at = A && mountPoint(d, m, tOf(d, A.id));
  if (!A || !at || m.kind === 'swing') return null;
  const as = !moveKindOf(m) || (job !== 'move' && job !== 'turn') ? 'try' : job;
  const M = xf.get(A.id) ?? IDM;
  const n = v3norm(matDir(A.frame));
  const x: V3 = m.kind === 'spin' ? v3norm(A.frame.u) : v3norm(v3add(v3mul(A.frame.u, m.axis.x), v3mul(A.frame.v, m.axis.y)));
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(Wdir(M, n), point);
  const g: MotionTry = { id: m.id, job: as, tol, plane, from: point.clone(), pivot: W(M, at), x: Wdir(M, x), y: Wdir(M, v3cross(n, x)), u: Wdir(M, A.frame.u), v: Wdir(M, A.frame.v), v0: useStore.getState().motionTrial[m.id] ?? 0, turned: 0, last: 0 };
  g.last = angleOf(g, point);
  return g;
}

const angleOf = (g: Pick<MotionTry, 'pivot' | 'x' | 'y'>, p: THREE.Vector3) => {
  const v = p.clone().sub(g.pivot);
  return (Math.atan2(v.dot(g.y), v.dot(g.x)) * 180) / Math.PI;
};

/** The movement's new value with the pointer at `p` (mm, or degrees in half a turn each way). */
function tryValue(m: MotionSpec, g: MotionTry, p: THREE.Vector3): number {
  if (m.kind !== 'spin') return Math.round(clampMotionValue(m, g.v0 + p.clone().sub(g.from).dot(g.x)) * 10) / 10;
  const v = g.v0 + turnedBy(g, p);
  return Math.round(clampMotionValue(m, m.limits ? v : ((v % 360) + 540) % 360 - 180) * 10) / 10;
}

function turnedBy(g: MotionTry, p: THREE.Vector3): number {
  const a = angleOf(g, p);
  g.turned += ((a - g.last + 540) % 360) - 180;
  g.last = a;
  return g.turned;
}

/** Where a movement goes on the other board, from where it was, drawn to that board's middle and holes. */
function putAt(id: string, du: number, dv: number, tol: number, ev: { altKey: boolean } | null) {
  const st = useStore.getState();
  const b = st.txnBase ?? st.design, m = b.motions?.[id];
  const A = m && b.panels[m.anchorId];
  if (!m || !A || m.kind === 'swing') return { du: 0, dv: 0 };
  const o = m.kind === 'spin' ? m.at : m.origin;
  const s = !ev || ev.altKey ? { x: o.x + du, y: o.y + dv } : snapMount(A, { x: o.x + du, y: o.y + dv }, tol);
  // (an arrow moves it along itself only)
  st.preview((x) => moveMount(x, id, { x: du ? s.x : o.x, y: dv ? s.y : o.y }));
  const now = useStore.getState().design.motions?.[id];
  const q = !now || now.kind === 'swing' ? o : now.kind === 'spin' ? now.at : now.origin;
  return { du: q.x - o.x, dv: q.y - o.y };
}

/** The pointer at `p` while the board is dragged; what to say beside it. */
export function dragMotion(g: MotionTry, p: THREE.Vector3, ev: PointerEvent): string | null {
  const st = useStore.getState();
  const d = st.txnBase ?? st.design, m = d.motions?.[g.id];
  const A = m && d.panels[m.anchorId];
  if (!m || !A) return null;
  if (g.job === 'try') {
    const v = tryValue(m, g, p);
    st.setMotionTrial(m.id, v);
    return m.kind === 'spin' ? `${v}°` : `${v}`;
  }
  // a press that has not moved yet is a click
  if (!st.txnBase && p.distanceTo(g.from) < g.tol / 3) return null;
  if (st.motionTrial[m.id]) st.resetMotionTrial();
  if (g.job === 'turn') {
    const deg = snapAngle(turnedBy(g, p), ev);
    st.preview((x) => turnMount(x, m.id, deg));
    return `${deg}°`;
  }
  const v = p.clone().sub(g.from);
  const used = putAt(m.id, v.dot(g.u), v.dot(g.v), g.tol, ev);
  return `${Math.round(used.du * 10) / 10}, ${Math.round(used.dv * 10) / 10}`;
}

function Dot({ at, onStart, onDrag, testId }: { at: V3; onStart: () => void; onDrag: (ev: PointerEvent) => void; testId: string }) {
  const st = useStore.getState;
  const down = useHandleDrag({ move: onDrag, end: (cancel) => (cancel ? st().cancel() : st().commit()) });
  return (
    <ScreenSized position={at}>
      <mesh
        onPointerDown={(e) => {
          onStart();
          down(e);
        }}
        renderOrder={31}
        raycast={topRaycast}
        userData={{ noAO: true, testId }}
      >
        <sphereGeometry args={[7, 18, 12]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} transparent opacity={0.97} />
      </mesh>
      <mesh renderOrder={30} raycast={() => null} userData={{ noAO: true }}>
        <sphereGeometry args={[9.5, 18, 12]} />
        <meshBasicMaterial color={STAGE.motion} depthTest={false} transparent opacity={0.95} />
      </mesh>
    </ScreenSized>
  );
}

const JOB_MODES: Record<Job, GizmoMode[]> = { move: ['pad', 'x', 'y'], turn: ['ring'], size: [] };

export function MotionHandles({ d, m, xf, tolAt, job }: { d: Design; m: MotionSpec; xf: Map<string, THREE.Matrix4>; tolAt: (p: V3) => number; job: Job | null }) {
  const st = useStore.getState;
  const ray = useRayFromScreen();
  const kind = moveKindOf(m);
  const A = d.panels[m.anchorId], B = d.panels[m.moverId];
  if (!kind || !A || !B || m.kind === 'swing') return null;
  const M = xf.get(A.id) ?? IDM;
  const top = tOf(d, A.id) + tOf(d, B.id);
  const n = v3norm(matDir(A.frame));
  const place = (q: P2): V3 => W(M, toWorld(A.frame, q.x, q.y, top)).toArray() as V3;
  const at = m.kind === 'spin' ? m.at : m.origin;
  /** The pointer on the other board, in its own millimetres. */
  const under = (ev: PointerEvent): P2 | null => {
    const hit = ray(ev.clientX, ev.clientY).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(Wdir(M, n), new THREE.Vector3(...place(at))), new THREE.Vector3());
    return hit && toLocal(A.frame, hit.applyMatrix4(M.clone().invert()).toArray() as V3);
  };
  // what is tried is put back first: the handles are about where the board rests
  const rest = () => st().resetMotionTrial();
  const snapTo = (q: P2, ev: PointerEvent | null): P2 => (!ev || ev.altKey ? q : snapMount(A, q, tolAt(place(at))));
  const modes = JOB_MODES[job ?? 'move'];
  return (
    <>
      {modes.length > 0 && (
        <Gizmo
          at={place(at)}
          ax={Wdir(M, A.frame.u).toArray() as V3}
          ay={Wdir(M, A.frame.v).toArray() as V3}
          n={Wdir(M, n).toArray() as V3}
          modes={modes}
          onMove={(du, dv, ev) => {
            rest();
            return putAt(m.id, du, dv, tolAt(place(at)), ev);
          }}
          onRotate={(deg) => {
            rest();
            st().preview((x) => turnMount(x, m.id, deg));
          }}
          onEnd={(cancel) => (cancel ? st().cancel() : st().commit())}
          testId="motion-gizmo"
        />
      )}
      {m.kind === 'spin' && job !== 'move' && (
        <Dot
          at={place(m.at)}
          onStart={rest}
          onDrag={(ev) => {
            const q = under(ev);
            if (q) st().preview((x) => movePin(x, m.id, snapTo(q, ev)));
          }}
          testId="motion-pin"
        />
      )}
      {m.kind === 'slide' && kind === 'slide' && (!job || job === 'size') && ([0, 1] as const).map((end) => {
        const s = m as SlideMotion;
        // the handle is on the slot's own end, past the pin that gets there
        const past = slotFit(d, s).spacing / 2 * (end ? 1 : -1);
        const k = s.travel[end] + past;
        return (
          <Dot
            key={end}
            at={W(M, toWorld(A.frame, s.origin.x + s.axis.x * k, s.origin.y + s.axis.y * k, tOf(d, A.id))).toArray() as V3}
            onStart={rest}
            onDrag={(ev) => {
              const q = under(ev);
              if (q) st().preview((x) => setSlotEnd(x, m.id, end, Math.round((q.x - s.origin.x) * s.axis.x + (q.y - s.origin.y) * s.axis.y - past)));
            }}
            testId={`motion-slot-${end}`}
          />
        );
      })}
    </>
  );
}
