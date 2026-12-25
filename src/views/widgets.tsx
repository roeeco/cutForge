// Stage widgets: handles drawn on top of the model at a constant screen size.
//  - PushPull: an arrow you drag along an axis (panel width/height, ghost height)
//  - AngleArc: the hinge ring, a full circle with a rotate handle
//  - Dimension: a measure drawn from the edge it is of; DimLabel: its figure; click to type an exact value
import { GRAZING_DEG, RING_DEAD_PX } from './grazing';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Edges, Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import type { V3 } from '../model/types';
import { evalNumber } from '../ui/NumField';
import { fmtNum, type MsgKey } from '../i18n';
import { snapHinge } from '../model/hinge';
import { noSmartSnap, turnStep, uiDir, useT } from '../store/store';

export const HTML_Z: [number, number] = [5, 0];

/**
 * DOM overlay for stage labels and buttons. It lives outside the canvas's
 * event area, so clicking a pill or a badge never also clicks the scene.
 */
export const OverlayContext = createContext<React.RefObject<HTMLDivElement | null> | null>(null);

/**
 * Keep an element on the stage where it can be clicked: `ref` is the element,
 * `place` how it sits on its anchor point (its CSS transform): centred on it,
 * above it, or below it (the ghost bar's `below`, 38px down).
 */
/** `far`: above, clear of a height arrow that points up from the anchor. */
/** How far above its anchor a `far` bar stands (px): past a push-pull arrow (src/styles.css, .ghost-bar.far). */
export const FAR = 56;

export type KeepInStage = { ref: React.RefObject<HTMLElement | null>; place: 'center' | 'above' | 'below' | 'far' };

/** `floors`: the bottom chrome, each over its own span (the dock and the parts list sit in the corners, the hint in the middle). */
type Free = { x0: number; x1: number; y1: number; left: number; top: number; floors: { l: number; r: number; t: number }[] };
const freeCache: { t: number; el: HTMLCanvasElement | null; r: Free | null } = { t: -1, el: null, r: null };
/**
 * The part of the 3D stage that the rail, the contextual card and the bottom
 * bars leave free, in canvas pixels; measured once a frame (the stage draws on
 * demand, so its last frame must see the cards as they are).
 */
export function freeStage(canvas: HTMLCanvasElement): Free {
  const now = performance.now();
  if (freeCache.r && freeCache.el === canvas && now - freeCache.t < 8) return freeCache.r;
  const c = canvas.getBoundingClientRect();
  let x0 = 0, x1 = c.width, y1 = c.height;
  // the tall chrome at the sides (the rail, the card): either side, as the language puts them
  for (const el of document.querySelectorAll('.rail, .rail-fly, .card-dock .card')) {
    const b = el.getBoundingClientRect();
    if (!b.width || b.bottom < c.top || b.top > c.bottom) continue;
    if ((b.left + b.right) / 2 - c.left < c.width / 2) x0 = Math.max(x0, b.right - c.left);
    else x1 = Math.min(x1, b.left - c.left);
  }
  const floors: Free['floors'] = [];
  for (const el of document.querySelectorAll('.view-dock, .stage-bottom, .stage-corner > *')) {
    const b = el.getBoundingClientRect();
    if (!b.width || b.top >= c.bottom) continue;
    floors.push({ l: b.left - c.left, r: b.right - c.left, t: b.top - c.top });
    if (!el.matches('.stage-corner > *')) y1 = Math.min(y1, b.top - c.top);
  }
  freeCache.t = now;
  freeCache.el = canvas;
  freeCache.r = { x0, x1, y1, left: c.left, top: c.top, floors };
  return freeCache.r;
}

/** The top of the bottom chrome under the span l..r (canvas pixels): the stage's bottom where none is under it. */
function floorUnder(f: Free, l: number, r: number, bottom: number): number {
  let y = bottom;
  for (const q of f.floors) if (q.l < r && q.r > l) y = Math.min(y, q.t);
  return y;
}

const projV = new THREE.Vector3();
/**
 * A label on the stage: `keepInStage` keeps a control where it can be clicked
 * (clamped clear of the cards); `hideUnderChrome` hides a label while its point
 * is under the rail, the card or the bottom bars, rather than leaving a sliver
 * of it showing at the card's edge.
 */
export function StageHtml({ keepInStage, hideUnderChrome, ...props }: ComponentProps<typeof Html> & { keepInStage?: KeepInStage; hideUnderChrome?: React.RefObject<HTMLElement | null> | false }) {
  const portal = useContext(OverlayContext);
  const canvas = useThree((s) => s.gl.domElement);
  const invalidate = useThree((s) => s.invalidate);
  const keep = useRef(keepInStage);
  keep.current = keepInStage;
  const hide = useRef(hideUnderChrome);
  hide.current = hideUnderChrome;
  // where the label was put last, to find its box's offset from its point (whatever its CSS transform)
  const last = useRef<[number, number] | null>(null);
  // a control (a ghost's ✓ bar, a flip badge) follows its point but stays clear of the cards,
  // the rail and the bottom bars: under them it could be seen but not clicked
  const calculatePosition = useMemo(
    () =>
      keepInStage || hideUnderChrome
        ? (el: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }) => {
            const p = projV.setFromMatrixPosition(el.matrixWorld).project(camera);
            let x = ((p.x + 1) / 2) * size.width, y = ((1 - p.y) / 2) * size.height;
            if (!keep.current) {
              const f = freeStage(canvas);
              const box = hide.current ? hide.current.current : null;
              let l = x, r = x, b = y;
              // its first frame: its box is not known yet, so look again on the next one
              if (hide.current && (!box || !box.offsetWidth || !last.current)) invalidate();
              if (box && box.offsetWidth && last.current) {
                const br = box.getBoundingClientRect();
                l = x + br.left - f.left - last.current[0];
                r = l + br.width;
                b = y + br.bottom - f.top - last.current[1];
              }
              // under the bottom chrome only where it is under the label: the dock with the view cube is tall, but in its
              // corner, and a dimension below the board in the middle is not under it
              const out: [number, number] = l < f.x0 || r > f.x1 || b > floorUnder(f, l, r, size.height) ? [-10000, -10000] : [x, y];
              last.current = out;
              return out;
            }
            const k = keep.current;
            const box = k?.ref.current;
            if (!k) return [x, y];
            // not laid out yet (its first frame): place it again on the next one
            if (!box || !box.offsetWidth) {
              invalidate();
              return [x, y];
            }
            const w = box.offsetWidth, h = box.offsetHeight, m = 8;
            const f = freeStage(canvas);
            const lo = f.x0 + w / 2 + m, hi = f.x1 - w / 2 - m;
            if (lo <= hi) x = Math.min(hi, Math.max(lo, x));
            // the box's top and bottom relative to the anchor
            const [top, bottom] = k.place === 'above' ? [-h, 0] : k.place === 'far' ? [-h - FAR, -FAR] : k.place === 'below' ? [38, 38 + h] : [-h / 2, h / 2];
            const ylo = m - top, yhi = f.y1 - m - bottom;
            if (ylo <= yhi) y = Math.min(yhi, Math.max(ylo, y));
            return [x, y];
          }
        : undefined,
    [!!keepInStage, !!hideUnderChrome, canvas, invalidate],
  );
  return <Html zIndexRange={HTML_Z} {...props} calculatePosition={calculatePosition} portal={portal && portal.current ? (portal as React.RefObject<HTMLElement>) : undefined} />;
}

/**
 * drei's Edges for one geometry, made again whenever the geometry is a new
 * one. Edges keeps one fat-line buffer and three.js sizes its draw once, so
 * reusing it for a new outline (a joint changed, a ghost resized) kept drawing
 * the old outline, or stray segments across the stage.
 */
export function MeshEdges({ geometry, ...props }: { geometry: THREE.BufferGeometry } & Omit<ComponentProps<typeof Edges>, 'geometry' | 'ref'>) {
  return <Edges key={geometry.uuid} geometry={geometry} {...props} />;
}

/** World size of one screen pixel at a point. */
export function mmPerPx(camera: THREE.Camera, heightPx: number, p: THREE.Vector3): number {
  if (camera instanceof THREE.OrthographicCamera) return (camera.top - camera.bottom) / camera.zoom / heightPx;
  const pc = camera as THREE.PerspectiveCamera;
  return (2 * pc.position.distanceTo(p) * Math.tan((pc.fov * Math.PI) / 360)) / heightPx;
}

export function useRayFromScreen() {
  const { camera, gl } = useThree();
  const rc = useMemo(() => new THREE.Raycaster(), []);
  return (clientX: number, clientY: number) => {
    const r = gl.domElement.getBoundingClientRect();
    rc.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    return rc.ray.clone();
  };
}

/** Parameter s of the point base + s·dir closest to the ray. */
export function closestOnLine(ray: THREE.Ray, base: THREE.Vector3, dir: THREE.Vector3): number {
  const w0 = base.clone().sub(ray.origin);
  const b = dir.dot(ray.direction);
  const d = dir.dot(w0), e = ray.direction.dot(w0);
  const den = 1 - b * b;
  if (Math.abs(den) < 1e-6) return d * -1;
  return (b * e - d) / den;
}

/** Window-level drag that started on a handle; the orbit controls are paused meanwhile. */
export function useHandleDrag(handlers: { move: (ev: PointerEvent) => void; end: (cancel: boolean) => void }) {
  const { controls } = useThree() as unknown as { controls: { enabled: boolean } | null };
  const h = useRef(handlers);
  h.current = handlers;
  return (e: ThreeEvent<PointerEvent> | React.PointerEvent) => {
    if ('button' in e && e.button !== 0) return;
    e.stopPropagation();
    if (controls) controls.enabled = false;
    const move = (ev: PointerEvent) => h.current.move(ev);
    const finish = (cancel: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key, true);
      if (controls) controls.enabled = true;
      h.current.end(cancel);
    };
    const up = () => finish(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        finish(true);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key, true);
  };
}

/** Group scaled every frame so one local unit is one screen pixel. */
export function ScreenSized({ position, children, quaternion }: { position: V3; children: React.ReactNode; quaternion?: THREE.Quaternion }) {
  const ref = useRef<THREE.Group>(null);
  const { camera, size } = useThree();
  const p = useMemo(() => new THREE.Vector3(...position), [position[0], position[1], position[2]]);
  useFrame(() => {
    if (!ref.current) return;
    ref.current.scale.setScalar(mmPerPx(camera, size.height, p));
  });
  return (
    <group ref={ref} position={p} quaternion={quaternion}>
      {children}
    </group>
  );
}

/** Children turned to face the camera every frame (a screen-facing ring). */
function CameraFacing({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const { camera } = useThree();
  useFrame(() => {
    const g = ref.current;
    if (!g?.parent) return;
    // world orientation = the camera's; undo the parent's turn (ScreenSized has none, but be safe)
    g.quaternion.copy(g.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(camera.quaternion));
  });
  return <group ref={ref}>{children}</group>;
}

const onTop = { depthTest: false, depthWrite: false, transparent: true } as const;

/**
 * Raycast for handles drawn on top: their hits count as nearest, so a handle
 * always wins over the model (and an edge's hit target) behind it.
 */
export function priorityRaycast(this: THREE.Mesh, rc: THREE.Raycaster, out: THREE.Intersection[]) {
  const n = out.length;
  THREE.Mesh.prototype.raycast.call(this, rc, out);
  for (let i = n; i < out.length; i++) out[i].distance = 1e-3 * (i - n + 1);
}

/** The same for a small handle that may lie over another: it is taken before that one. */
export function topRaycast(this: THREE.Mesh, rc: THREE.Raycaster, out: THREE.Intersection[]) {
  const n = out.length;
  THREE.Mesh.prototype.raycast.call(this, rc, out);
  for (let i = n; i < out.length; i++) out[i].distance = 1e-5;
}

/** Arrow handle at `at`, pointing along `axis`; dragging changes `value` (the distance from at − axis·value). */
/** The size arrow, flat, along +y in screen pixels: a head each way and a stem; and the same a little larger (its rim). */
const arrowShape = (k: number) => {
  // k: how much wider than the arrow itself (0 for the arrow, ~2.5 for its white rim)
  const w = 9 + k, s = 3 + k;
  const pts: [number, number][] = [[0, 2 - k * 1.6], [w, 14], [s, 14], [s, 30], [w, 30], [0, 42 + k * 1.6], [-w, 30], [-s, 30], [-s, 14], [-w, 14]];
  return new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
};
const ARROW = arrowShape(0);
const ARROW_RIM = arrowShape(2.6);
const ARROW_HALO = new THREE.CircleGeometry(26, 24).translate(0, 22, 0);
/**
 * Where a press takes the arrow, beside the arrow itself: back over the edge it stands on (its foot is a couple of
 * pixels past the edge's middle, and the edge is drawn with the board's thickness), so a press on the edge at its
 * middle takes the arrow (milestone 15), not the board behind it.
 */
const ARROW_GRAB = new THREE.CircleGeometry(12, 16);

/** A push-pull arrow being dragged: Shift down (no snapping), and the millimetres a screen pixel covers at the arrow. */
export type PushDrag = { shift: boolean; mmPerPx: number };

export function PushPull(props: {
  at: V3;
  axis: V3;
  value: number;
  /** The arrow sits this far past the value along the axis (a gable's apex above the wall height). */
  offset?: number;
  min?: number;
  max?: number;
  color?: string;
  /** `drag`: while dragged (not typed), whether Shift is down and the millimetres a pixel covers at the arrow (for snapping). */
  onPreview: (v: number, drag?: PushDrag) => void;
  onCommit: () => void;
  onCancel: () => void;
  testId?: string;
  /** The drag snaps (the hint says so, and that Shift does not). */
  snaps?: boolean;
}) {
  // A double-headed arrow (out and in) with a white rim, so it reads as "drag to resize" on wood and on the grey
  // stage alike (the editor review, 20 November: a 14 px cone was not clear). A click without a drag opens a field
  // with the size: type it, or ↑/↓ for a millimetre (Shift: ten), the model following; Enter or leaving keeps it,
  // Esc puts it back.
  const t = useT();
  const ray = useRayFromScreen();
  const [hover, setHover] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const axis = useMemo(() => new THREE.Vector3(...props.axis).normalize(), [props.axis[0], props.axis[1], props.axis[2]]);
  const start = useRef<{ base: THREE.Vector3; grab: number; x: number; y: number; moved: boolean } | null>(null);
  // drawn flat, facing the camera and turned to where the axis goes on screen: seen nearly end-on (a wall's
  // height from above) a 3D arrow flattened into a diamond
  const g = useRef<THREE.Group>(null);
  const angle = useRef(0);
  const pxmm = useRef(1);
  const { size: viewSize } = useThree();
  useFrame(({ camera }) => {
    const grp = g.current;
    if (!grp) return;
    const P = new THREE.Vector3(...props.at);
    const a = P.clone().project(camera), b = P.clone().add(axis).project(camera);
    const dx = (b.x - a.x) * viewSize.width, dy = (b.y - a.y) * viewSize.height;
    // straight at the camera: keep the last direction
    if (Math.hypot(dx, dy) > 1e-6) angle.current = Math.atan2(dy, dx) - Math.PI / 2;
    grp.position.copy(P);
    grp.quaternion.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle.current));
    grp.scale.setScalar((pxmm.current = mmPerPx(camera, viewSize.height, P)));
  });
  // the field changed the size (a preview to commit or put back)
  const previewed = useRef(false);
  const clamp = (v: number) => Math.min(props.max ?? Infinity, Math.max(props.min ?? 5, v));
  const down = useHandleDrag({
    move: (ev) => {
      const s = start.current;
      if (!s) return;
      // a few pixels of wobble is still a click
      if (!s.moved && Math.hypot(ev.clientX - s.x, ev.clientY - s.y) < 4) return;
      s.moved = true;
      const v = closestOnLine(ray(ev.clientX, ev.clientY), s.base, axis) - s.grab;
      props.onPreview(clamp(Math.round(v)), { shift: ev.shiftKey, mmPerPx: pxmm.current });
    },
    end: (cancel) => {
      const clicked = !!start.current && !start.current.moved;
      start.current = null;
      if (cancel) props.onCancel();
      else props.onCommit();
      if (clicked && !cancel) {
        previewed.current = false;
        setTyping(fmtNum(props.value));
      }
    },
  });
  const typingOpen = useRef(false);
  typingOpen.current = typing !== null;
  const close = (keep: boolean, raw?: string) => {
    // once: Enter closes the field, and its blur as it goes must not close it again
    if (!typingOpen.current) return;
    typingOpen.current = false;
    setTyping(null);
    if (keep && raw !== undefined) {
      const v = evalNumber(raw, props.value);
      if (v !== null && Math.abs(clamp(v) - props.value) > 1e-9) {
        props.onPreview(clamp(Math.round(v * 10) / 10));
        previewed.current = true;
      }
    }
    if (!previewed.current) return;
    previewed.current = false;
    if (keep) props.onCommit();
    else props.onCancel();
  };
  const color = hover || typing !== null ? '#0f5d59' : (props.color ?? '#1fb8ac');
  return (
    <>
      <group ref={g}>
        <group
          onPointerOver={(e) => (e.stopPropagation(), setHover(true))}
          onPointerOut={() => setHover(false)}
          onPointerDown={(e) => {
            const base = new THREE.Vector3(...props.at).addScaledVector(axis, -props.value - (props.offset ?? 0));
            const grab = closestOnLine(e.ray, base, axis) - props.value;
            start.current = { base, grab, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, moved: false };
            down(e);
          }}
          userData={{ noAO: true, testId: props.testId }}
        >
          {/* the arrow on a white rim, and a soft halo while hovered */}
          <mesh geometry={ARROW_GRAB} visible={false} raycast={priorityRaycast} />
          <mesh geometry={ARROW_HALO} renderOrder={18} raycast={priorityRaycast}>
            <meshBasicMaterial color="white" opacity={hover ? 0.5 : 0} side={THREE.DoubleSide} {...onTop} />
          </mesh>
          <mesh geometry={ARROW_RIM} renderOrder={19} raycast={priorityRaycast}>
            <meshBasicMaterial color="white" side={THREE.DoubleSide} {...onTop} />
          </mesh>
          <mesh geometry={ARROW} renderOrder={20} raycast={priorityRaycast}>
            <meshBasicMaterial color={color} side={THREE.DoubleSide} {...onTop} />
          </mesh>
        </group>
      </group>
      {(hover || typing !== null) && (
        <StageHtml position={props.at} zIndexRange={HTML_Z}>
          {typing === null ? (
            <span className="pp-hint" data-testid={props.testId ? `${props.testId}-hint` : undefined}>
              {t(props.snaps ? 'stage.ppHintSnap' : 'stage.ppHint')}
            </span>
          ) : (
            <span className="w-dim pp-field" dir="ltr">
              <input
                autoFocus
                inputMode="decimal"
                value={typing}
                aria-label={t('stage.ppField')}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setTyping(e.target.value)}
                onBlur={(e) => close(true, e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') close(true, e.currentTarget.value);
                  else if (e.key === 'Escape') close(false);
                  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    const cur = evalNumber(e.currentTarget.value, props.value) ?? props.value;
                    const v = clamp(Math.round(cur) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
                    setTyping(fmtNum(v));
                    props.onPreview(v);
                    previewed.current = true;
                  }
                }}
                data-testid={props.testId ? `${props.testId}-input` : undefined}
              />
              <span className="unit">mm</span>
            </span>
          )}
        </StageHtml>
      )}
    </>
  );
}

const ZONE_COLOR = { ok: '#1fb8ac', support: '#e0a21b', bad: '#d4543c' } as const;
type Zone = keyof typeof ZONE_COLOR;

/** Line segments through pointAt(a) for a in [a0, a1], coloured by zone. */
function arcLine(pointAt: (a: number) => V3, zoneAt: (a: number) => Zone, a0: number, a1: number, opacity: number) {
  const pos: number[] = [], col: number[] = [];
  const c = new THREE.Color();
  for (let a = a0; a < a1 - 1e-9; a += 2.5) {
    const b = Math.min(a1, a + 2.5);
    c.set(ZONE_COLOR[zoneAt((((a + b) / 2) % 360 + 360) % 360)]);
    pos.push(...pointAt(a), ...pointAt(b));
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, ...onTop, opacity }));
  l.renderOrder = 18;
  return l;
}

/**
 * Hinge handle: a small knob at the panel's far side with a short arc around
 * the current angle. While it is dragged the whole circle shows, coloured by
 * what can be built (green fine, amber a note, red impossible), with the
 * reason next to the angle. 5° steps, Alt for 1°. `pointAt(a)` is the knob
 * position for hinge angle a; `hinge` the hinge point with its 0° and 90° axes.
 */
export function AngleArc(props: {
  pointAt: (a: number) => V3;
  hinge: { o: V3; x: V3; y: V3 };
  value: number;
  zoneAt: (a: number) => Zone;
  onChange: (a: number) => void;
  onEnd?: (cancel: boolean) => void;
  label: string;
  message?: string;
  testId?: string;
  /** Angles the knob snaps to within 3° (where the panel would rest on another one); Alt turns them off. */
  targets?: number[];
  /** Its whole circle shows without the pointer on it: the angle is what is being changed (the *Turn* job). */
  open?: boolean;
}) {
  const angleLabel = useRef<HTMLSpanElement>(null);
  const [hover, setHover] = useState(false);
  const [dragging, setDragging] = useState(false);
  const show = hover || dragging;
  const ring = useMemo(() => (show || props.open ? arcLine(props.pointAt, props.zoneAt, 0, 360, dragging ? 0.9 : 0.5) : null), [show, props.open, dragging, props.pointAt, props.zoneAt]);
  const near = useMemo(() => arcLine(props.pointAt, props.zoneAt, props.value - 40, props.value + 40, 0.85), [props.pointAt, props.zoneAt, props.value]);
  useEffect(() => () => void (ring && (ring.geometry.dispose(), (ring.material as THREE.Material).dispose())), [ring]);
  useEffect(() => () => (near.geometry.dispose(), (near.material as THREE.Material).dispose()), [near]);
  const { camera, gl } = useThree();
  // Dragging works in screen space: where the hinge circle is seen well, the
  // knob follows the pointer around it; seen nearly edge-on (where a plane
  // intersection would jump), movement along the knob's path turns it, and
  // dragging up or down always works as a fallback.
  const drag = useRef<{ raw: number; x: number; y: number } | null>(null);
  const toScreen = (p: THREE.Vector3) => {
    const r = gl.domElement.getBoundingClientRect();
    const v = p.clone().project(camera);
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  };
  const down = useHandleDrag({
    move: (ev) => {
      const st = drag.current;
      if (!st) return;
      const o = new THREE.Vector3(...props.hinge.o);
      const R = Math.max(1, o.distanceTo(new THREE.Vector3(...props.pointAt(st.raw))));
      const C = toScreen(o);
      const sx = toScreen(o.clone().addScaledVector(new THREE.Vector3(...props.hinge.x), R));
      const sy = toScreen(o.clone().addScaledVector(new THREE.Vector3(...props.hinge.y), R));
      const X = { x: sx.x - C.x, y: sx.y - C.y }, Y = { x: sy.x - C.x, y: sy.y - C.y };
      const det = X.x * Y.y - X.y * Y.x;
      const lx = Math.hypot(X.x, X.y), ly = Math.hypot(Y.x, Y.y);
      let raw: number;
      if (Math.abs(det) > 0.35 * lx * ly && lx > 4 && ly > 4) {
        const p = { x: ev.clientX - C.x, y: ev.clientY - C.y };
        const c = (p.x * Y.y - p.y * Y.x) / det, sn = (X.x * p.y - X.y * p.x) / det;
        raw = (Math.atan2(sn, c) * 180) / Math.PI;
      } else {
        const th = (st.raw * Math.PI) / 180;
        const T = { x: -Math.sin(th) * X.x + Math.cos(th) * Y.x, y: -Math.sin(th) * X.y + Math.cos(th) * Y.y };
        const dp = { x: ev.clientX - st.x, y: ev.clientY - st.y };
        const lt = Math.hypot(T.x, T.y);
        const dRad = lt > 20 ? (dp.x * T.x + dp.y * T.y) / Math.max(lt * lt, 3600) : -dp.y * 0.012;
        raw = st.raw + (dRad * 180) / Math.PI;
      }
      drag.current = { raw, x: ev.clientX, y: ev.clientY };
      const norm = ((raw % 360) + 360) % 360;
      // rest angles on other panels are smart targets; the 5° steps (and the pull to 45° multiples) stay unless Alt is held
      const near = noSmartSnap(ev) ? undefined : props.targets?.find((x) => Math.abs(((x - norm + 540) % 360) - 180) < 3);
      const a = near !== undefined ? near : snapHinge(raw, ev.altKey);
      if (a !== props.value) props.onChange(a);
    },
    end: (cancel) => {
      drag.current = null;
      setDragging(false);
      props.onEnd?.(cancel);
    },
  });
  const cur = props.pointAt(props.value);
  const zone = props.zoneAt(props.value);
  const showWhy = show && zone !== 'ok' && props.message;
  return (
    <group userData={{ noAO: true }}>
      {ring && <primitive object={ring} raycast={() => null} />}
      <primitive object={near} raycast={() => null} />
      <ScreenSized position={cur}>
        <group
          onPointerOver={(e) => (e.stopPropagation(), setHover(true))}
          onPointerOut={() => setHover(false)}
          onPointerDown={(e) => {
            drag.current = { raw: props.value, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
            setDragging(true);
            down(e);
          }}
          userData={{ testId: props.testId }}
        >
          <mesh renderOrder={21}>
            <sphereGeometry args={[show ? 12 : 10, 16, 12]} />
            <meshBasicMaterial color={hover ? '#0f5d59' : ZONE_COLOR[zone]} {...onTop} />
          </mesh>
          <mesh renderOrder={22} raycast={() => null}>
            <torusGeometry args={[5, 1.4, 6, 18, Math.PI * 1.5]} />
            <meshBasicMaterial color="white" {...onTop} />
          </mesh>
          {/* larger invisible grab area */}
          <mesh renderOrder={17}>
            <sphereGeometry args={[20, 8, 6]} />
            <meshBasicMaterial color="white" opacity={0} {...onTop} />
          </mesh>
        </group>
      </ScreenSized>
      <StageHtml position={cur} zIndexRange={HTML_Z} style={{ pointerEvents: 'none' }} hideUnderChrome={angleLabel}>
        <span ref={angleLabel} className={`w-dim ghost hinge-label zone-${zone}`} style={{ transform: 'translate(18px, -125%)' }}>
          {props.label}
          {showWhy && <span className="why">{props.message}</span>}
        </span>
      </StageHtml>
    </group>
  );
}

/** Dimension label at a world point; click to type an exact value. */
export function DimLabel(props: { at: V3; k: string; value: number; unit: string; onCommit?: (v: number) => void; ghost?: boolean; testId?: string; min?: number; onLine?: boolean; title?: string; onHover?: (on: boolean) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const label = useRef<HTMLSpanElement>(null);
  const hover = props.onHover;
  useEffect(() => hover?.(edit !== null), [edit !== null]);
  const commit = (raw: string) => {
    setEdit(null);
    const v = evalNumber(raw);
    if (v === null || !props.onCommit) return;
    const c = Math.max(props.min ?? 5, v);
    if (Math.abs(c - props.value) > 1e-9) props.onCommit(c);
  };
  return (
    <StageHtml position={props.at} zIndexRange={HTML_Z} hideUnderChrome={edit === null && label}>
      <span ref={label} className={`w-dim${props.ghost ? ' ghost' : ''}${props.onLine ? ' on-line' : ''}${props.onCommit ? '' : ' fixed'}`} title={props.title} dir="ltr" onPointerEnter={() => hover?.(true)} onPointerLeave={() => edit === null && hover?.(false)} onClick={() => props.onCommit && edit === null && setEdit(fmtNum(props.value))} data-testid={props.testId}>
        {props.k && <span className="k">{props.k}</span>}
        {edit === null ? (
          <span>
            {fmtNum(props.value)} {props.unit}
          </span>
        ) : (
          <input
            autoFocus
            value={edit}
            onChange={(e) => setEdit(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commit(e.currentTarget.value);
              if (e.key === 'Escape') setEdit(null);
            }}
            data-testid={props.testId ? `${props.testId}-input` : undefined}
          />
        )}
      </span>
    </StageHtml>
  );
}

/** The sketch's blue for measurements (`.sk-pill`). */
const DIM_BLUE = '#2f6feb';

/**
 * A dimension as a drawing has it: two thin lines out from the ends of the edge it measures, the measure between their
 * arrows, and its figure on the line. `a` to `b` is what is measured, `out` the way its line stands out from it,
 * `px` how far on screen, `along` how far from `a` to `b` its figure is (the middle). With the pointer
 * on the figure the edge itself is lit. Drawn on top, in the sketch's blue.
 */
export function Dimension({ a, b, out: way, px: far, along: part = 0.5, ...label }: { a: V3; b: V3; out: V3; px: number; along?: number } & Omit<ComponentProps<typeof DimLabel>, 'at' | 'onLine' | 'onHover'>) {
  const [lit, setLit] = useState(false);
  const v = (p: V3) => new THREE.Vector3(...p);
  const k = useMmPerPx([0, 1, 2].map((i) => (a[i] + b[i]) / 2) as V3);
  const { lines, at } = useMemo(() => {
    const A = v(a), B = v(b), out = v(way).normalize(), O = out.clone().multiplyScalar(far * k), along = B.clone().sub(A), L = along.length();
    const mid = A.clone().lerp(B, part).add(O);
    if (!k || L < 1e-6) return { lines: [], at: mid.toArray() as V3 };
    along.divideScalar(L);
    const p = A.clone().add(O), q = B.clone().add(O), px = L / k;
    const pts: THREE.Vector3[] = [];
    // from just clear of the edge to just past the line
    for (const [e, end] of [[A, p], [B, q]] as const) pts.push(e.clone().addScaledVector(out, 4 * k), end.clone().addScaledVector(out, 5 * k));
    // arrows between the lines; a short measure has them outside, pointing in
    const inside = px > 34, s = inside ? 1 : -1;
    pts.push(p, q);
    if (!inside) pts.push(p, p.clone().addScaledVector(along, -14 * k), q, q.clone().addScaledVector(along, 14 * k));
    for (const [end, dir] of [[p, s], [q, -s]] as const) for (const side of [1, -1]) pts.push(end, end.clone().addScaledVector(along, dir * 8 * k).addScaledVector(out, side * 3 * k));
    // a figure wider than its measure stands out past the line
    const w = 7 * (label.k.length + fmtNum(label.value).length + label.unit.length) + 22;
    return { lines: pts, at: (px > w + 24 ? mid : mid.addScaledVector(out, 15 * k)).toArray() as V3 };
  }, [a.join(), b.join(), way.join(), far, part, k, label.k, label.value, label.unit]);
  return (
    <group userData={{ noAO: true, testId: label.testId ? `${label.testId}-line` : undefined }}>
      {lit && <Line points={[v(a), v(b)]} color={DIM_BLUE} lineWidth={4} depthTest={false} transparent opacity={0.9} renderOrder={16} raycast={() => null} />}
      {lines.length > 0 && (
        <>
          <Line points={lines} segments color="#ffffff" lineWidth={3.5} depthTest={false} transparent opacity={0.7} renderOrder={14} raycast={() => null} />
          <Line points={lines} segments color={DIM_BLUE} lineWidth={1.25} depthTest={false} transparent renderOrder={15} raycast={() => null} />
        </>
      )}
      <DimLabel {...label} at={at} onLine onHover={setLit} />
    </group>
  );
}

/** Which side of a plane the camera is on: 1 the way its normal points, -1 the other. Follows the view as it turns. */
export function useTowardCamera(n: V3, at: V3): 1 | -1 {
  const camera = useThree((s) => s.camera);
  const side = () => ((camera.position.x - at[0]) * n[0] + (camera.position.y - at[1]) * n[1] + (camera.position.z - at[2]) * n[2] >= 0 ? 1 : -1);
  const [k, setK] = useState<1 | -1>(side);
  useFrame(() => {
    const now = side();
    if (now !== k) setK(now);
  });
  return k;
}

/** A dimension line with end ticks, drawn on top. */
export function DimLine({ a, b, tick }: { a: V3; b: V3; tick: V3 }) {
  const obj = useMemo(() => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), T = new THREE.Vector3(...tick);
    const pts = [A, B, A.clone().add(T), A.clone().sub(T), B.clone().add(T), B.clone().sub(T)];
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#6e655b', ...onTop, opacity: 0.85 }));
    l.renderOrder = 15;
    l.userData.noAO = true;
    return l;
  }, [a.join(), b.join(), tick.join()]);
  useEffect(() => () => (obj.geometry.dispose(), (obj.material as THREE.Material).dispose()), [obj]);
  return <primitive object={obj} raycast={() => null} />;
}

// ---------------------------------------------------------------------------
// Move and rotate gizmo (milestone 17), for shapes (in their panel's plane)
// and floor panels (on the floor). A centre pad moves freely in the plane, two
// arrows move along one axis, the ring turns. Rotation snaps to 15° steps,
// Shift gives 1°, Alt turns snapping off. While dragging, the angle or offset
// shows next to the gizmo and can be typed (digits, then Enter).

export type GizmoMode = 'pad' | 'x' | 'y' | 'ring';

/** The pad wins over the arrows' hit zones where they overlap (an axis seen end-on). */
function padRaycast(this: THREE.Mesh, rc: THREE.Raycaster, out: THREE.Intersection[]) {
  const n = out.length;
  THREE.Mesh.prototype.raycast.call(this, rc, out);
  for (let i = n; i < out.length; i++) out[i].distance = 1e-4 * (i - n + 1);
}

export { GRAZING_DEG } from './grazing';

/** Whether a plane (normal n, through p) is seen within GRAZING_DEG of edge-on; updated as the camera moves. */
export function useGrazing(n: V3, p: V3): boolean {
  const { camera } = useThree();
  const [g, setG] = useState(false);
  const N = useMemo(() => new THREE.Vector3(...n).normalize(), [n[0], n[1], n[2]]);
  const P = useMemo(() => new THREE.Vector3(...p), [p[0], p[1], p[2]]);
  const sinG = Math.sin((GRAZING_DEG * Math.PI) / 180);
  useFrame(() => {
    const view = camera instanceof THREE.OrthographicCamera ? camera.getWorldDirection(new THREE.Vector3()) : P.clone().sub(camera.position).normalize();
    const now = Math.abs(N.dot(view)) < sinG;
    if (now !== g) setG(now);
  });
  return g;
}

/** The millimetres a screen pixel covers at p, followed as the camera moves (a new value only when it changes by a tenth). */
export function useMmPerPx(p: V3): number {
  const { camera, size } = useThree();
  const [k, setK] = useState(0);
  const P = useMemo(() => new THREE.Vector3(...p), [p[0], p[1], p[2]]);
  useFrame(() => {
    const now = mmPerPx(camera, size.height, P);
    if (Math.abs(now - k) > 0.1 * k) setK(now);
  });
  return k;
}

/** A drag mapped from pointer pixels to a display-space move. */
export interface ScreenMap {
  move: (dxPx: number, dyPx: number) => THREE.Vector3;
}

/**
 * For a grazing view, how pointer travel maps to movement (null when the plane
 * or axis is seen well enough to intersect the pointer ray with it). One pixel
 * is one pixel's worth of millimetres at the gizmo, whatever the angle:
 * - pad: along the plane's in-screen direction (N × view) as seen, and the
 *   other way along the plane's depth direction (up the screen = away);
 * - arrow: along the axis's direction on screen (or up the screen = away,
 *   when it points straight at the viewer).
 */
export function grazingMap(
  mode: GizmoMode,
  _p: THREE.Vector3,
  ax: { AX: THREE.Vector3; AY: THREE.Vector3; N: THREE.Vector3 },
  view: THREE.Vector3,
  screenDir: (d: THREE.Vector3) => { x: number; y: number; k: number },
  mmpp: number,
): ScreenMap | null {
  const sinG = Math.sin((GRAZING_DEG * Math.PI) / 180);
  if (mode === 'ring') return null;
  if (mode === 'pad') {
    if (Math.abs(ax.N.dot(view)) >= sinG) return null;
    const e1 = ax.N.clone().cross(view);
    if (e1.lengthSq() < 1e-12) return null;
    e1.normalize();
    const e2 = ax.N.clone().cross(e1).normalize();
    if (e2.dot(view) < 0) e2.negate();
    const s1 = screenDir(e1);
    // the screen direction perpendicular to e1's, on the side e2 is drawn (up when unclear)
    let s2 = { x: s1.y, y: -s1.x };
    const p2 = screenDir(e2);
    const along = s2.x * p2.x + s2.y * p2.y;
    const flip = p2.k >= 0.02 ? along <= 0 : s2.y >= 0;
    if (flip) s2 = { x: -s2.x, y: -s2.y };
    return { move: (dx, dy) => e1.clone().multiplyScalar((dx * s1.x + dy * s1.y) * mmpp).addScaledVector(e2, (dx * s2.x + dy * s2.y) * mmpp) };
  }
  const A = mode === 'x' ? ax.AX : ax.AY;
  if (Math.abs(A.dot(view)) <= Math.cos((GRAZING_DEG * Math.PI) / 180)) return null;
  const sd = screenDir(A);
  // straight at the viewer: up the screen moves it away
  const s = sd.k > 0.02 ? sd : A.dot(view) > 0 ? { x: 0, y: -1 } : { x: 0, y: 1 };
  return { move: (dx, dy) => A.clone().multiplyScalar((dx * s.x + dy * s.y) * mmpp) };
}

/** Snap a raw angle (degrees): the turn step from the settings (15° by default), Shift 1°, Alt free (0.1°). */
export function snapAngle(raw: number, ev: { shiftKey: boolean; altKey: boolean }): number {
  const step = ev.altKey ? 0.1 : ev.shiftKey ? 1 : turnStep();
  return Math.round(Math.round(raw / step) * step * 10) / 10;
}

export function Gizmo(props: {
  at: V3;
  /** In-plane unit axes (display space) and the plane normal. */
  ax: V3;
  ay: V3;
  n: V3;
  /** Which handles to show (default: all). */
  modes?: GizmoMode[];
  /** Live move: offsets along ax and ay (mm, unsnapped); return the offsets actually used (after snapping). */
  onMove?: (du: number, dv: number, ev: PointerEvent | null) => { du: number; dv: number } | void;
  /** Live turn by `deg` (snapped) from where the drag started. */
  onRotate?: (deg: number) => void;
  /** A turn's own snap (SHAPES_STUDIO_PLAN.md P5: to a parallel face): the angle to use, given the step-snapped and the raw one. */
  turnSnap?: (deg: number, raw: number, ev: PointerEvent) => number;
  onEnd: (cancel: boolean) => void;
  testId?: string;
  /** The turn ring's colour: the axis it turns about (milestone 141, REPORT.md #4: three rings in one yellow). */
  ringColor?: string;
  /** Seen nearly edge-on, the ring is not shown (no screen-facing ring in its place): one of several rings at one centre. */
  hideEdgeOn?: boolean;
  /** The ring's radius on screen (px; default 64): rings about different axes at one centre nest, each one grabbed alone. */
  ringRadius?: number;
  /** What this ring does, said while the pointer is over it (default: it turns). */
  ringHint?: MsgKey;
}) {
  const t = useT();
  const { camera, gl } = useThree();
  const [hover, setHover] = useState<GizmoMode | null>(null);
  const [active, setActive] = useState<GizmoMode | null>(null);
  const [readout, setReadout] = useState<string>('');
  const [typed, setTyped] = useState<string | null>(null);
  const modes = props.modes ?? ['pad', 'x', 'y', 'ring'];
  const center = useMemo(() => new THREE.Vector3(...props.at), [props.at[0], props.at[1], props.at[2]]);
  const AX = useMemo(() => new THREE.Vector3(...props.ax).normalize(), [props.ax[0], props.ax[1], props.ax[2]]);
  const AY = useMemo(() => new THREE.Vector3(...props.ay).normalize(), [props.ay[0], props.ay[1], props.ay[2]]);
  const N = useMemo(() => new THREE.Vector3(...props.n).normalize(), [props.n[0], props.n[1], props.n[2]]);
  const quat = useMemo(() => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(AX, AY, N)), [AX, AY, N]);
  const ray = useRayFromScreen();
  const [frozenAt, setFrozenAt] = useState<V3 | null>(null);
  const st = useRef<{
    mode: GizmoMode;
    base: THREE.Vector3;
    grab: number;
    a0: number;
    last: number;
    du: number;
    dv: number;
    deg: number;
    /** The gizmo centre and pointer when the drag started. */
    c0: THREE.Vector3;
    p0: { x: number; y: number };
    facing: number;
    /** Grazing view: pointer pixels map to millimetres along these display directions (null: plane / axis hits). */
    screen: ScreenMap | null;
    /** Turning: the pointer is within RING_DEAD_PX of the centre (the angle is held until it leaves). */
    inDead?: boolean;
  } | null>(null);
  // the ring seen nearly edge-on: a screen-facing ring of the same size takes its place (milestone 25)
  const grazing = useGrazing(props.n, props.at);
  const toScreen = (p: THREE.Vector3) => {
    const r = gl.domElement.getBoundingClientRect();
    const v = p.clone().project(camera);
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  };
  // turning sense on screen: the ring seen from its normal's side turns counter-clockwise for positive angles;
  // measured from where the gizmo was when the turn started, so a pivot that moves on screen does not change it
  const screenAngle = (ev: { clientX: number; clientY: number }, from: THREE.Vector3, facing: number) => {
    const c = toScreen(from);
    return (facing * Math.atan2(-(ev.clientY - c.y), ev.clientX - c.x) * 180) / Math.PI;
  };
  const viewDir = (p: THREE.Vector3) => (camera instanceof THREE.OrthographicCamera ? camera.getWorldDirection(new THREE.Vector3()) : p.clone().sub(camera.position).normalize());
  /** Screen direction (unit, px) of a display direction at p, and its foreshortening (1 = seen side-on). */
  const screenDir = (p: THREE.Vector3, dir: THREE.Vector3) => {
    const L = mmPerPx(camera, gl.domElement.clientHeight || 1, p) * 50;
    const a = toScreen(p), b = toScreen(p.clone().addScaledVector(dir, L));
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    return { x: len ? dx / len : 0, y: len ? dy / len : 0, k: len / 50 };
  };
  const screenMap = (mode: GizmoMode, p: THREE.Vector3): ScreenMap | null =>
    grazingMap(mode, p, { AX, AY, N }, viewDir(p), (d) => screenDir(p, d), mmPerPx(camera, gl.domElement.clientHeight || 1, p));
  const planeHit = (ev: { clientX: number; clientY: number }) => ray(ev.clientX, ev.clientY).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(N, center), new THREE.Vector3());
  const fmt = (x: number) => fmtNum(Math.round(x * 10) / 10);
  const show = (s: NonNullable<typeof st.current>) => setReadout(s.mode === 'ring' ? `${fmt(s.deg)}°` : s.mode === 'pad' ? `${fmt(s.du)}, ${fmt(s.dv)}` : fmt(s.mode === 'x' ? s.du : s.dv));
  const drag = useHandleDrag({
    move: (ev) => {
      const s = st.current;
      if (!s) return;
      if (s.mode === 'ring') {
        // near the centre the screen angle is meaningless: hold the turn, and carry on from where the pointer
        // comes out (passing over the centre does not flip it by 180°)
        const c = toScreen(s.c0);
        if (Math.hypot(ev.clientX - c.x, ev.clientY - c.y) < RING_DEAD_PX) {
          s.inDead = true;
          return;
        }
        if (s.inDead) {
          const out = screenAngle(ev, s.c0, s.facing);
          s.a0 += out - s.last;
          s.last = out;
          s.inDead = false;
          return;
        }
        let a = screenAngle(ev, s.c0, s.facing);
        // unwrap so a drag past ±180° keeps turning
        while (a - s.last > 180) a -= 360;
        while (a - s.last < -180) a += 360;
        s.last = a;
        let deg = snapAngle(a - s.a0, ev);
        if (props.turnSnap) deg = props.turnSnap(deg, a - s.a0, ev);
        if (deg !== s.deg) {
          s.deg = deg;
          props.onRotate?.(deg);
        }
      } else {
        let du = 0, dv = 0;
        if (s.screen) {
          const m = s.screen.move(ev.clientX - s.p0.x, ev.clientY - s.p0.y);
          du = m.dot(AX);
          dv = m.dot(AY);
          if (s.mode === 'x') dv = 0;
          if (s.mode === 'y') du = 0;
        } else if (s.mode === 'pad') {
          const hit = planeHit(ev);
          if (!hit) return;
          const dvec = hit.sub(s.base);
          du = dvec.dot(AX);
          dv = dvec.dot(AY);
        } else {
          const axis = s.mode === 'x' ? AX : AY;
          const t = closestOnLine(ray(ev.clientX, ev.clientY), s.base, axis) - s.grab;
          if (s.mode === 'x') du = t;
          else dv = t;
        }
        const used = props.onMove?.(du, dv, ev) || { du, dv };
        s.du = used.du;
        s.dv = used.dv;
      }
      show(s);
    },
    end: (cancel) => {
      st.current = null;
      setActive(null);
      setFrozenAt(null);
      setTypedBoth(null);
      props.onEnd(cancel);
    },
  });
  // typed values while dragging: digits (and . , - space), Enter applies and ends the drag
  const typedRef = useRef<string | null>(null);
  const setTypedBoth = (x: string | null) => {
    typedRef.current = x;
    setTyped(x);
  };
  useEffect(() => {
    if (!active) return;
    const key = (ev: KeyboardEvent) => {
      const s = st.current;
      if (!s) return;
      if (/^[0-9.,\- ]$/.test(ev.key)) {
        ev.preventDefault();
        ev.stopPropagation();
        setTypedBoth((typedRef.current ?? '') + ev.key);
      } else if (ev.key === 'Backspace') {
        ev.preventDefault();
        setTypedBoth(typedRef.current ? typedRef.current.slice(0, -1) : typedRef.current);
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        const nums = (typedRef.current ?? '').split(/[ ,]+/).filter(Boolean).map(Number);
        if (nums.length && nums.every(Number.isFinite)) {
          if (s.mode === 'ring') props.onRotate?.(nums[0]);
          else if (s.mode === 'pad') props.onMove?.(nums[0], nums[1] ?? 0, null);
          else if (s.mode === 'x') props.onMove?.(nums[0], 0, null);
          else props.onMove?.(0, nums[0], null);
        }
        setTypedBoth(null);
        // finish as if the pointer was released
        window.dispatchEvent(new PointerEvent('pointerup'));
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [active]);
  const begin = (mode: GizmoMode) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const base = center.clone();
    const ne = e.nativeEvent;
    let grab = 0;
    if (mode === 'pad') {
      const hit = planeHit(ne);
      if (hit) base.copy(hit);
    } else if (mode === 'x' || mode === 'y') grab = closestOnLine(e.ray, base, mode === 'x' ? AX : AY);
    const facing = N.dot(camera.position.clone().sub(center)) >= 0 ? 1 : -1;
    const a0 = screenAngle(ne, center, facing);
    st.current = { mode, base, grab, a0, last: a0, du: 0, dv: 0, deg: 0, c0: center.clone(), p0: { x: ne.clientX, y: ne.clientY }, facing, screen: screenMap(mode, center) };
    setActive(mode);
    // a turn keeps the gizmo where it started (several shapes' centre moves as they turn)
    if (mode === 'ring') setFrozenAt([center.x, center.y, center.z]);
    show(st.current);
    drag(e);
  };
  const lit = (m: GizmoMode) => active === m || (!active && hover === m);
  const col = (m: GizmoMode, c: string) => (lit(m) ? '#0f5d59' : c);
  const handlers = (m: GizmoMode) => ({
    onPointerOver: (e: ThreeEvent<PointerEvent>) => (e.stopPropagation(), setHover(m)),
    onPointerOut: () => setHover((h) => (h === m ? null : h)),
    onPointerDown: begin(m),
  });
  const R = props.ringRadius ?? 64;
  const shownAt = frozenAt ?? props.at;
  // what the handle under the pointer does, as the size arrows say theirs: past an arrow's tip, under the pad or the ring
  const pxmm = useMmPerPx(props.at);
  const hint = hover && !active ? { key: hover === 'ring' ? (props.ringHint ?? 'stage.gizmo.turn') : hover === 'pad' ? ('stage.gizmo.move' as const) : ('stage.gizmo.slide' as const), at: hover === 'x' || hover === 'y' ? (new THREE.Vector3(...shownAt).addScaledVector(hover === 'x' ? AX : AY, 60 * pxmm).toArray() as V3) : shownAt, under: hover === 'ring' ? R + 14 : hover === 'pad' ? 22 : null } : null;
  return (
    <group userData={{ noAO: true }}>
      {hint && (
        <StageHtml position={hint.at} zIndexRange={HTML_Z} style={{ pointerEvents: 'none' }}>
          <span className={hint.under === null ? 'pp-hint' : 'pp-hint under'} dir={uiDir()} style={hint.under === null ? undefined : { marginTop: hint.under }} data-testid={props.testId ? `${props.testId}-hint` : undefined}>
            {t(hint.key)}
          </span>
        </StageHtml>
      )}
      {modes.includes('ring') && grazing && !props.hideEdgeOn && (
        <ScreenSized position={shownAt}>
          <CameraFacing>
            <group {...handlers('ring')} userData={{ testId: props.testId ? `${props.testId}-ring` : undefined, proxy: true }}>
              <mesh renderOrder={22} raycast={() => null}>
                <torusGeometry args={[R, lit('ring') ? 3.2 : 2.2, 6, 64]} />
                <meshBasicMaterial color={col('ring', props.ringColor ?? '#f1c867')} {...onTop} />
              </mesh>
              <mesh renderOrder={21} raycast={priorityRaycast}>
                <torusGeometry args={[R, 9, 6, 48]} />
                <meshBasicMaterial color="white" opacity={0} {...onTop} />
              </mesh>
            </group>
          </CameraFacing>
        </ScreenSized>
      )}
      <ScreenSized position={shownAt} quaternion={quat}>
        {modes.includes('ring') && grazing && !props.hideEdgeOn && (
          // the turn's axis through the centre, so a screen-facing ring still says what it turns about
          <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={22} raycast={() => null} userData={{ testId: props.testId ? `${props.testId}-axis` : undefined }}>
            <cylinderGeometry args={[1.2, 1.2, 44, 6]} />
            <meshBasicMaterial color={props.ringColor ?? '#e0a21b'} opacity={0.8} {...onTop} />
          </mesh>
        )}
        {modes.includes('ring') && !grazing && (
          <group {...handlers('ring')} userData={{ testId: props.testId ? `${props.testId}-ring` : undefined }}>
            <mesh renderOrder={22} raycast={() => null}>
              <torusGeometry args={[R, lit('ring') ? 3.2 : 2.2, 6, 64]} />
              <meshBasicMaterial color={col('ring', props.ringColor ?? '#e0a21b')} {...onTop} />
            </mesh>
            <mesh renderOrder={21} raycast={priorityRaycast}>
              <torusGeometry args={[R, 9, 6, 48]} />
              <meshBasicMaterial color="white" opacity={0} {...onTop} />
            </mesh>
          </group>
        )}
        {(['x', 'y'] as const)
          .filter((m) => modes.includes(m))
          .map((m) => (
            <group key={m} rotation={[0, 0, m === 'x' ? -Math.PI / 2 : 0]} {...handlers(m)} userData={{ testId: props.testId ? `${props.testId}-${m}` : undefined }}>
              <mesh position={[0, 30, 0]} renderOrder={23} raycast={() => null}>
                <cylinderGeometry args={[2, 2, 26, 8]} />
                <meshBasicMaterial color={col(m, m === 'x' ? '#d4543c' : '#2f6feb')} {...onTop} />
              </mesh>
              <mesh position={[0, 47, 0]} renderOrder={23} raycast={priorityRaycast}>
                <coneGeometry args={[6, 12, 14]} />
                <meshBasicMaterial color={col(m, m === 'x' ? '#d4543c' : '#2f6feb')} {...onTop} />
              </mesh>
              {/* invisible hit zone about 16 px wide along the whole arrow */}
              <mesh position={[0, 34, 0]} renderOrder={20} raycast={priorityRaycast}>
                <cylinderGeometry args={[8, 8, 40, 8]} />
                <meshBasicMaterial color="white" opacity={0} {...onTop} />
              </mesh>
            </group>
          ))}
        {modes.includes('pad') && (
          <group {...handlers('pad')} userData={{ testId: props.testId ? `${props.testId}-pad` : undefined }}>
            <mesh renderOrder={24} raycast={() => null}>
              <boxGeometry args={[22, 22, 2]} />
              <meshBasicMaterial color={col('pad', '#1fb8ac')} opacity={0.9} {...onTop} />
            </mesh>
            {/* hit zone: a ball, so the pad can be grabbed even when its plane is seen edge-on */}
            <mesh renderOrder={20} raycast={padRaycast}>
              <sphereGeometry args={[13, 12, 8]} />
              <meshBasicMaterial color="white" opacity={0} {...onTop} />
            </mesh>
          </group>
        )}
      </ScreenSized>
      {active && (
        <StageHtml position={shownAt} zIndexRange={HTML_Z} style={{ pointerEvents: 'none' }}>
          <span className="w-dim ghost gizmo-readout" style={{ transform: 'translate(78px, -50%)' }} data-testid={props.testId ? `${props.testId}-readout` : undefined}>
            {typed !== null ? <b>{typed}▏</b> : readout}
          </span>
        </StageHtml>
      )}
    </group>
  );
}
