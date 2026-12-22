// The view cube and the orbit controls of both 3D stages (Workshop and Build from shapes). The owner, 22 December 2026:
// a click on one of the cube's faces shows the design square on from that side, in an orthographic view (no
// perspective), and turning the view by hand goes back to perspective. A corner or an edge of the cube turns the view
// as before, in perspective. A projection the student chose themselves (O, or the view button) is theirs: the cube
// and the turn leave it alone.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import * as THREE from 'three';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { GizmoViewcube, OrbitControls, useGizmoContext } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

type CubeSide = 'face' | 'corner';
const sideListeners = new Map<HTMLElement, Set<(side: CubeSide) => void>>();

/**
 * The orbit controls, kept the same across a change of camera (perspective ↔ orthographic): they take the new camera
 * over, so a turn under way goes on with it (drei's own made new controls for each camera, which dropped the drag).
 */
export function StageOrbit(props: Omit<ComponentProps<typeof OrbitControls>, 'camera' | 'ref'>) {
  const camera = useThree((s) => s.camera);
  const [first] = useState(camera);
  const ref = useRef<OrbitControlsImpl>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c || c.object === camera) return;
    c.object = camera;
    c.update();
  }, [camera]);
  return <OrbitControls ref={ref} camera={first} {...props} />;
}

/** The view cube: a face shows that side square on (and tells CubeOrtho), a corner or an edge turns the view there. */
export function ViewCube({ faces }: { faces: string[] }) {
  const { tweenCamera } = useGizmoContext();
  const el = useThree((s) => s.gl.domElement);
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    // the cube itself sits at the middle; its edges and corners are small boxes placed out on it
    const face = e.object.position.lengthSq() < 1e-9;
    const dir = face ? e.face?.normal?.clone() : e.object.position.clone();
    if (!dir) return null;
    tweenCamera(dir);
    sideListeners.get(el)?.forEach((f) => f(face ? 'face' : 'corner'));
    return null;
  };
  return (
    <GizmoViewcube
      faces={faces}
      font='600 26px "Rubik UI", system-ui, sans-serif'
      color="#ffffff"
      hoverColor="#bdeee8"
      textColor="#334155"
      strokeColor="#94a3b8"
      opacity={1}
      onClick={onClick}
    />
  );
}

/**
 * Calls `cb` once when a plain left drag on the stage starts to turn the view (a click, a drag of a handle, a pan or
 * a press on the view cube does not).
 */
export function useTurnStart(cb: () => void, on = true) {
  const controls = useThree((s) => s.controls) as unknown as THREE.EventDispatcher<{ start: object; end: object }> | null;
  const el = useThree((s) => s.gl.domElement);
  const call = useRef(cb);
  call.current = cb;
  useEffect(() => {
    if (!on || !controls) return;
    let press: { x: number; y: number } | null = null;
    let armed = false;
    const down = (e: PointerEvent) => {
      press = e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey ? { x: e.clientX, y: e.clientY } : null;
      armed = false;
    };
    // the controls took the press (they are off while a handle is dragged)
    const start = () => {
      armed = !!press;
    };
    const move = (e: PointerEvent) => {
      if (!armed || !press || Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return;
      armed = false;
      call.current();
    };
    const stop = () => {
      armed = false;
      press = null;
    };
    el.addEventListener('pointerdown', down, { capture: true });
    controls.addEventListener('start', start);
    controls.addEventListener('end', stop);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    return () => {
      el.removeEventListener('pointerdown', down, { capture: true });
      controls.removeEventListener('start', start);
      controls.removeEventListener('end', stop);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
  }, [controls, el, on]);
}

/**
 * The cube's orthographic view: a face of the cube turns it on (when the view was in perspective), and a turn of the
 * view by hand, or a corner or an edge of the cube, turns it off again. Changing the projection any other way makes it
 * the student's own choice.
 */
export function CubeOrtho({ ortho, setOrtho }: { ortho: boolean; setOrtho: (o: boolean) => void }) {
  const el = useThree((s) => s.gl.domElement);
  const auto = useRef(false);
  const ours = useRef(false);
  const now = useRef(ortho);
  now.current = ortho;
  const set = useRef(setOrtho);
  set.current = setOrtho;
  useEffect(() => {
    if (ours.current) ours.current = false;
    else auto.current = false;
  }, [ortho]);
  const back = () => {
    if (!auto.current || !now.current) return;
    auto.current = false;
    ours.current = true;
    set.current(false);
  };
  useEffect(() => {
    const f = (side: CubeSide) => {
      if (side === 'corner') return back();
      if (now.current) return;
      auto.current = true;
      ours.current = true;
      set.current(true);
    };
    const all = sideListeners.get(el) ?? new Set();
    all.add(f);
    sideListeners.set(el, all);
    return () => void all.delete(f);
  }, [el]);
  useTurnStart(back);
  return null;
}
