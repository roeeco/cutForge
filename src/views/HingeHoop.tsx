// The turn hoop of a grown wall (the owner, 25 December 2026: bending a wall was "a bit unintuitive", its handle small
// and the card's dial not showing "what's happening"): the hoop of Build from shapes, fitted to a hinge.
// - It goes round the edge the wall stands on, as wide as the wall is tall, so it turns the way the wall does.
// - It is drawn only where the wall can go: it ends where the wall would lie on its board or go through the floor, and
//   a wall dragged past an end stops there.
// - Its degrees are the wall's own angle to the board, not how far it was dragged: the wedge opens from the board.
// Drag near the hoop to go by the turn step (Shift 5°), further out for single degrees (Shift 45°), Alt for tenths.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { V3 } from '../model/types';
import { hingeRuns, norm360, turnHinge, type HingeRun, type HingeZone } from '../model/hinge';
import { noSmartSnap, turnStep, useT } from '../store/store';
import { evalNumber } from '../ui/NumField';
import { fmtNum } from '../i18n';
import { add3, ArrowHandle, DEG_TO_RAD, dot3, EDGE_ON_SIN, len3, mul3, norm3, RAD_TO_DEG, sectorGeometry, snapToStep, solveRotateDrag, sub3, tickGeometry, type RotatePrecision } from './hoop';
import { freeStage, HTML_Z, mmPerPx, StageHtml, useHandleDrag, useRayFromScreen } from './widgets';

// violet: no other handle's colour (teal sizes, blue measures, red refuses)
const HOOP = '#7a4fd0';
const ZONE: Record<HingeZone, string> = { ok: HOOP, support: '#d08a12', bad: '#d4543c' };
/** The arrow's half length on screen (px), and the room its explanation takes beside the hoop. */
const ARROW = 27, SAY = 250;
/** The least gap (px) between the arrow and what it keeps off. */
const CLEAR = 10;
/** Something else on the stage the arrow keeps off, or it could not be held: a place, so far out from it on screen (`toward`: on the viewer's side), and half its size (px). */
export type Avoid = { at: V3; out: V3; px: number; toward?: boolean; w: number; h: number };
/** A dragged wall comes back to the angle it started from, and to where it would rest on another board, within this (degrees). */
const START_PULL = 2, REST_PULL = 3;

/** The parts of the turn a wall can be at, as arcs (degrees; one may run on past 360). */
export function openArcs(runs: HingeRun[]): [number, number][] {
  const arcs: [number, number][] = [];
  for (const r of runs) {
    if (r.zone === 'bad') continue;
    const last = arcs[arcs.length - 1];
    if (last && Math.abs(last[1] - r.a0) < 1e-6) last[1] = r.a1;
    else arcs.push([r.a0, r.a1]);
  }
  if (arcs.length > 1 && arcs[0][0] === 0 && arcs[arcs.length - 1][1] === 360) {
    const first = arcs.shift()!;
    arcs[arcs.length - 1][1] = 360 + first[1];
  }
  return arcs;
}

/** The angle of the arcs nearest to `a` (degrees). */
export function onArcs(a: number, arcs: [number, number][]): number {
  let best = a, far = Infinity;
  for (const [a0, a1] of arcs) {
    const x = a0 + norm360(a - a0);
    if (x <= a1) return a;
    for (const e of [a0, a1]) {
      const off = Math.abs(((e - a + 540) % 360) - 180);
      if (off < far) [best, far] = [e, off];
    }
  }
  return best;
}

type Frozen = {
  o: V3;
  u: V3;
  v: V3;
  n: V3;
  R: number;
  px: number;
  /** The wall's angle when the drag began, and now, counted on past 0 and 360. */
  from: number;
  at: number;
  grabRad: number;
  lastUnwrapped: number;
  tangent: { x: number; y: number };
  start: { x: number; y: number };
  moved: boolean;
  /** Typed while dragging, and entered. */
  typed?: number;
};
type Active = { at: number; from: number; precision: RotatePrecision; step: number; snapped: boolean; stopped: string | undefined };

export function HingeHoop(props: {
  /** A point of the hinge, which the hoop goes round, and the directions of 0° (into the board it stands on) and 90°. */
  hinge: { o: V3; x: V3; y: V3 };
  /** How far the wall reaches from its hinge (mm), and the hinge's two ends. */
  reach: number;
  ends: [V3, V3];
  value: number;
  zoneAt: (h: number) => HingeZone;
  /** What there is to say of an angle: why it cannot be, or what it needs. */
  messageAt: (h: number) => string | undefined;
  /** Angles the wall would rest on another board at. */
  targets?: number[];
  avoid?: Avoid[];
  onChange: (h: number) => void;
  onEnd: (cancel: boolean) => void;
  /** A typed angle, as one step. */
  onType: (h: number) => void;
  /** Shown until the next change: why the last one was refused. */
  refused?: string;
  testId: string;
}) {
  const t = useT();
  const { camera, gl, size } = useThree();
  const ray = useRayFromScreen();
  const [hover, setHover] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const [keyed, setKeyed] = useState<string | null>(null);
  const keyedRef = useRef<string | null>(null);
  const setKeyedBoth = (v: string | null) => {
    keyedRef.current = v;
    setKeyed(v);
  };
  const [typing, setTyping] = useState<string | null>(null);
  const drag = useRef<Frozen | null>(null);
  const [px, setPx] = useState(0.5);
  const [flat, setFlat] = useState(true);
  /** The arrow's place on the hoop (radians), and the way its label stands off it on screen. */
  const [arrow, setArrow] = useState(Math.PI / 4);
  const [off, setOff] = useState({ x: 1, y: 0 });
  const [toLeft, setToLeft] = useState(false);

  const { o, x: u, y: v } = props.hinge;
  const live = { o, u, v, n: norm3([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]), R: Math.max(46 * px, props.reach + 12 * px), px };
  const g = drag.current ?? live;
  const runs = useMemo(() => hingeRuns(props.zoneAt), [props.zoneAt]);
  const arcs = useMemo(() => openArcs(runs), [runs]);

  const toScreen = (p: V3) => {
    const r = gl.domElement.getBoundingClientRect();
    const q = new THREE.Vector3(...p).project(camera);
    return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height };
  };
  const viewDir = (at: V3): V3 => {
    if (camera instanceof THREE.OrthographicCamera) return camera.getWorldDirection(new THREE.Vector3()).toArray() as V3;
    return norm3(sub3(at, camera.position.toArray() as V3));
  };
  const onHoop = (f: { o: V3; u: V3; v: V3; R: number }, a: number, r = f.R): V3 => add3(f.o, add3(mul3(f.u, Math.cos(a) * r), mul3(f.v, Math.sin(a) * r)));

  // the lines keep their size on screen, and the arrow stands on the viewer's side of the hoop, where the wall can go
  // and clear of the height arrow
  useFrame(() => {
    if (drag.current) return stand(drag.current, handle, flat);
    const k = mmPerPx(camera, size.height, new THREE.Vector3(...o));
    if (Math.abs(k - px) > px * 0.03) setPx(k);
    const way = viewDir(o), side = Math.abs(dot3(live.n, way));
    const nowFlat = flat ? side > 0.38 : side > 0.44;
    if (nowFlat !== flat) setFlat(nowFlat);
    const cam = camera instanceof THREE.OrthographicCamera ? mul3(way, -1) : sub3(camera.position.toArray() as V3, o);
    const cu = dot3(cam, u), cv = dot3(cam, v);
    if (Math.hypot(cu, cv) < 1e-4 * len3(cam)) return;
    const near = Math.atan2(cv, cu) * RAD_TO_DEG;
    const taken = (props.avoid ?? []).map((q) => {
      const back = q.toward && dot3(sub3(camera.position.toArray() as V3, q.at), q.out) < 0 ? -1 : 1;
      return { ...q, ...toScreen(add3(q.at, mul3(q.out, back * q.px * mmPerPx(camera, size.height, new THREE.Vector3(...q.at))))) };
    });
    const half = (ARROW * live.px) / live.R;
    let best = onArcs(near, arcs) * DEG_TO_RAD, room = -Infinity;
    for (const d of [0, 10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60, 75, -75]) {
      const a = onArcs(near + d, arcs) * DEG_TO_RAD;
      const free = Math.min(CLEAR, ...[-half, 0, half].map((x) => toScreen(onHoop(live, a + x))).flatMap((p) => taken.map((q) => Math.max(Math.abs(p.x - q.x) - q.w, Math.abs(p.y - q.y) - q.h))));
      if (free > room + 1) [best, room] = [a, free];
      if (free >= CLEAR) break;
    }
    if (Math.abs(best - arrow) > 0.04) setArrow(best);
    stand(live, best, nowFlat);
  });

  /** The label stands outside the hoop, by its arrow; beside it where the hoop is seen as a line. */
  const stand = (f: { o: V3; u: V3; v: V3; R: number }, a: number, open: boolean) => {
    const c = toScreen(f.o), p = toScreen(onHoop(f, a)), along = toScreen(onHoop(f, a + 0.05));
    const out = { x: p.x - c.x, y: p.y - c.y }, tan = { x: along.x - p.x, y: along.y - p.y }, tl = Math.hypot(tan.x, tan.y) || 1;
    let nx = -tan.y / tl, ny = tan.x / tl;
    if (open ? nx * out.x + ny * out.y < 0 : nx < 0) [nx, ny] = [-nx, -ny];
    if (Math.hypot(nx - off.x, ny - off.y) > 0.08) setOff({ x: nx, y: ny });
    // what there is to say opens to the side that has room
    const free = freeStage(gl.domElement), left = p.x - free.left + SAY > free.x1;
    if (left !== toLeft) setToLeft(left);
  };

  const turnTo = (to: number, precision: RotatePrecision, step: number, snapped: boolean) => {
    const f = drag.current!;
    const { at, stopped } = turnHinge(f.at, to, props.zoneAt);
    if (Math.abs(at - f.at) > 1e-6) {
      f.at = at;
      props.onChange(norm360(at));
    }
    setActive({ at, from: f.from, precision, step, snapped: snapped && !stopped, stopped: stopped ? props.messageAt(norm360(at + Math.sign(to - at))) : undefined });
  };

  const down = useHandleDrag({
    move: (ev) => {
      const f = drag.current;
      if (!f) return;
      if (!f.moved && Math.hypot(ev.clientX - f.start.x, ev.clientY - f.start.y) < 3) return;
      f.moved = true;
      const r = ray(ev.clientX, ev.clientY);
      const s = solveRotateDrag({
        pivot: f.o,
        axisU: f.u,
        axisV: f.v,
        axisN: f.n,
        viewDir: viewDir(f.o),
        rayOrigin: r.origin.toArray() as V3,
        rayDir: r.direction.toArray() as V3,
        grabAngleRad: f.grabRad,
        lastUnwrappedDeg: f.lastUnwrapped,
        lastSnappedDeg: 0,
        ringRadiusWorld: f.R,
        stepDeg: turnStep(),
        shiftKey: ev.shiftKey,
        altKey: ev.altKey,
        pointerDeltaPx: { x: ev.clientX - f.start.x, y: ev.clientY - f.start.y },
        tangentScreenDir: f.tangent,
        ringRadiusPx: f.R / f.px,
      });
      if (s.held) return;
      f.lastUnwrapped = s.unwrappedDeg;
      const raw = f.from + s.rawDeltaDeg;
      // steps are of the wall's angle itself (75°, 90°, 105°), whatever it started at
      let to = snapToStep(raw, s.step), snapped = false;
      if (s.precision === 'step' && Math.abs(s.rawDeltaDeg) < START_PULL) to = f.from;
      else if (s.precision === 'step' && !noSmartSnap(ev)) {
        const rest = props.targets?.map((x) => raw + ((((x - raw) % 360) + 540) % 360) - 180).find((x) => Math.abs(x - raw) < REST_PULL);
        if (rest !== undefined) [to, snapped] = [rest, true];
      }
      turnTo(to, s.precision, s.step, snapped);
    },
    end: (cancel) => {
      const typed = cancel ? undefined : drag.current?.typed;
      const click = !cancel && !!drag.current && !drag.current.moved && keyedRef.current === null;
      drag.current = null;
      setActive(null);
      setKeyedBoth(null);
      props.onEnd(cancel || typed !== undefined);
      if (typed !== undefined) props.onType(typed);
      // a click opens the angle to type, as a height arrow's does
      if (click) setTyping(shown(props.value));
    },
  });

  // degrees typed while dragging: Enter turns the wall to that angle
  useEffect(() => {
    if (!active) return;
    const key = (ev: KeyboardEvent) => {
      if (!drag.current) return;
      const cur = keyedRef.current;
      if (/^[0-9.,]$/.test(ev.key)) setKeyedBoth((cur ?? '') + ev.key);
      else if (ev.key === 'Backspace') setKeyedBoth(cur ? cur.slice(0, -1) || null : null);
      else if (ev.key === 'Enter') {
        const h = cur === null ? NaN : Number(cur.replace(',', '.'));
        if (Number.isFinite(h)) drag.current.typed = norm360(h);
        window.dispatchEvent(new PointerEvent('pointerup'));
      } else return;
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });

  const start = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setTyping(null);
    const r = ray(e.nativeEvent.clientX, e.nativeEvent.clientY), O = r.origin.toArray() as V3, D = r.direction.toArray() as V3;
    let grabRad = arrow;
    const across = dot3(D, live.n);
    if (Math.abs(dot3(live.n, viewDir(o))) >= EDGE_ON_SIN && Math.abs(across) > 1e-6) {
      const far = dot3(sub3(o, O), live.n) / across;
      if (far > 0) {
        const rel = sub3(add3(O, mul3(D, far)), o);
        grabRad = Math.atan2(dot3(rel, v), dot3(rel, u));
      }
    }
    const p = onHoop(live, grabRad), s0 = toScreen(p), s1 = toScreen(add3(p, mul3(add3(mul3(u, -Math.sin(grabRad)), mul3(v, Math.cos(grabRad))), 10)));
    const tl = Math.hypot(s1.x - s0.x, s1.y - s0.y) || 1;
    drag.current = {
      ...live,
      from: props.value,
      at: props.value,
      grabRad,
      lastUnwrapped: grabRad * RAD_TO_DEG,
      tangent: { x: (s1.x - s0.x) / tl, y: (s1.y - s0.y) / tl },
      start: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY },
      moved: false,
    };
    setActive({ at: props.value, from: props.value, precision: 'step', step: turnStep(), snapped: false, stopped: undefined });
    down(e);
  };

  const value = active?.at ?? props.value;
  const zone = props.zoneAt(norm360(value));
  const lit = hover || !!active;
  // the arrow goes along with the pointer, as far as the hoop does
  const handle = active ? onArcs((g as Frozen).grabRad * RAD_TO_DEG + active.at - active.from, arcs) * DEG_TO_RAD : arrow;
  const quat = useMemo(
    () => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...g.u), new THREE.Vector3(...g.v), new THREE.Vector3(...g.n))),
    [g.u.join(), g.v.join()],
  );
  // lit, the hoop tells what each angle would need; at rest it is one quiet line
  const drawn: { a0: number; a1: number; color: string }[] = lit
    ? runs.filter((r) => r.zone !== 'bad').map((r) => ({ a0: r.a0, a1: r.a1, color: ZONE[r.zone] }))
    : arcs.map(([a0, a1]) => ({ a0, a1, color: HOOP }));
  const say = props.refused ?? active?.stopped ?? (lit && zone !== 'ok' ? props.messageAt(norm360(value)) : undefined);
  // clear of the arrow: on from the label, and further off where it has to open back over the arrow
  const why = `why${toLeft ? ' left' : ''}${off.y < -0.1 ? ' up' : ''}${toLeft === off.x > 0 ? ' past' : ''}`;
  const mood: HingeZone = props.refused || active?.stopped ? 'bad' : zone;

  return (
    <group userData={{ noAO: true }}>
      <group position={g.o} quaternion={quat}>
        <group
          onPointerOver={(e) => (e.stopPropagation(), setHover(true))}
          onPointerOut={() => setHover(false)}
          onPointerDown={start}
          userData={{ testId: props.testId }}
        >
          {drawn.map(({ a0, a1, color }) => (
            <Arc key={a0} R={g.R} px={g.px} a0={a0} a1={a1} color={color} lit={lit} />
          ))}
          <ArrowHandle radius={g.R} px={g.px} ang={handle} color={ZONE[zone]} flat={flat} lit={lit} testId={props.testId} />
        </group>
        {lit && <Wedge R={g.R} value={value} from={active?.from} arcs={arcs} color={ZONE[zone]} ticks={!!active} />}
</group>
      {/* the edge it turns on */}
      {lit && <Line points={props.ends} color={ZONE[zone]} lineWidth={3} transparent opacity={0.9} depthTest={false} raycast={() => null} renderOrder={23} />}
      <StageHtml position={onHoop(g, handle)} zIndexRange={HTML_Z} style={{ pointerEvents: 'none' }}>
        <span
          className={`w-dim ghost hinge-label hoop-label zone-${mood}`}
          style={{ transform: `translate(calc(-50% + ${off.x * 50}% + ${off.x * 24}px), calc(-50% + ${off.y * 50}% + ${off.y * 24}px))`, pointerEvents: active ? 'none' : undefined }}
          title={active || typing !== null ? undefined : t('stage.hoop.type')}
          onClick={() => !active && typing === null && setTyping(shown(props.value))}
          data-testid={`${props.testId}-angle`}
        >
          {typing !== null ? (
            <input
              autoFocus
              value={typing}
              inputMode="decimal"
              aria-label={t('edge.angle')}
              onChange={(e) => setTyping(e.target.value)}
              onFocus={(e) => e.target.select()}
              onBlur={() => setTyping(null)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') setTyping(null);
                if (e.key !== 'Enter') return;
                const h = evalNumber(e.currentTarget.value);
                setTyping(null);
                if (h !== null) props.onType(norm360(h));
              }}
              data-testid={`${props.testId}-input`}
            />
          ) : (
            <span className="hoop-deg" dir="ltr">
              <b>{keyed !== null ? `${keyed}▏` : `${shown(norm360(value))}°`}</b>
              {active && <small>{active.snapped ? t('sculpt.rotSnap') : active.precision === 'fine' ? t('sculpt.rotFine') : t('sculpt.rotStep', { n: fmtNum(active.step, 1) })}</small>}
            </span>
          )}
          {say ? <span className={why} dir="auto">{say}</span> : hover && !active && typing === null && <span className={why} dir="auto">{t('stage.gizmo.bend')}</span>}
        </span>
      </StageHtml>
    </group>
  );
}

const shown = (h: number) => fmtNum(h, 1);

/** A piece of the hoop: seen in front of the boards, a hint of it behind them, and wide enough to hold. */
function Arc({ R, px, a0, a1, color, lit }: { R: number; px: number; a0: number; a1: number; color: string; lit: boolean }) {
  const arc = (a1 - a0) * DEG_TO_RAD, segs = Math.max(6, Math.ceil((a1 - a0) / 4));
  return (
    <group rotation={[0, 0, a0 * DEG_TO_RAD]}>
      <mesh renderOrder={22} raycast={() => null}>
        <torusGeometry args={[R, (lit ? 2.2 : 1.3) * px, 8, segs, arc]} />
        <meshBasicMaterial color={color} opacity={lit ? 0.95 : 0.75} transparent depthWrite={false} />
      </mesh>
      <mesh renderOrder={21} raycast={() => null}>
        <torusGeometry args={[R, 0.9 * px, 6, segs, arc]} />
        <meshBasicMaterial color={color} opacity={lit ? 0.45 : 0.25} transparent depthWrite={false} depthFunc={THREE.GreaterDepth} />
      </mesh>
      <mesh renderOrder={20}>
        <torusGeometry args={[R, 8 * px, 6, segs, arc]} />
        <meshBasicMaterial opacity={0} transparent depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** The wall's angle, opened from the board it stands on; while it is turned, with the 15° marks and where it started. */
function Wedge({ R, value, from, arcs, color, ticks }: { R: number; value: number; from?: number; arcs: [number, number][]; color: string; ticks: boolean }) {
  const sector = useMemo(() => sectorGeometry(R, 0, norm360(value) * DEG_TO_RAD), [R, value]);
  const marks = useMemo(() => (ticks ? tickGeometry(R, (deg) => onArcs(deg, arcs) === deg) : null), [R, arcs, ticks]);
  useEffect(() => () => sector.dispose(), [sector]);
  useEffect(() => () => marks?.dispose(), [marks]);
  const ray = (h: number): V3[] => [[0, 0, 0], [Math.cos(h * DEG_TO_RAD) * R, Math.sin(h * DEG_TO_RAD) * R, 0]];
  const over = { transparent: true, depthTest: false, raycast: () => null } as const;
  return (
    <group>
      <mesh geometry={sector} renderOrder={19} raycast={() => null}>
        <meshBasicMaterial color={color} opacity={0.16} transparent side={THREE.DoubleSide} depthTest={false} depthWrite={false} />
      </mesh>
      {marks && (
        <lineSegments geometry={marks} renderOrder={21} raycast={() => null}>
          <lineBasicMaterial color={color} opacity={0.8} transparent depthTest={false} depthWrite={false} />
        </lineSegments>
      )}
      <Line points={ray(0)} color={color} lineWidth={1.6} opacity={0.65} renderOrder={22} {...over} />
      {from !== undefined && Math.abs(from - value) > 0.05 && <Line points={ray(from)} color={color} lineWidth={1.4} dashed dashSize={R * 0.05} gapSize={R * 0.04} opacity={0.7} renderOrder={22} {...over} />}
      <Line points={ray(value)} color="#3d2480" lineWidth={2} opacity={0.95} renderOrder={23} {...over} />
    </group>
  );
}
