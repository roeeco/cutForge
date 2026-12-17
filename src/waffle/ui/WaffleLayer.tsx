// Stage 2 on the stage (WAFFLE_MODE.md §6.1): the solid see-through, the slices
// as slabs (A and B in two colours, with their slots), the selected slice's
// arrow, and the ring that turns both families.
import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { issueSelection, useStore, useT } from '../../store/store';
import { validate } from '../../model/validate';
import type { WaffleIssue } from '../checks';
import { StageHtml } from '../../views/widgets';
import type { Design } from '../../model/types';
import { Gizmo, PushPull } from '../../views/widgets';
import { slicePoint, type SliceFrame } from '../derive';
import type { CutPart } from '../finish';
import { familyPositions } from '../derive';
import { moveSlice, setBase, setSliceAngles, setTurn } from '../ops';
import { waffleParts } from '../pieces';
import { baseModel, useWaffle } from './model';
import { StepsLayer } from './StepsLayer';


export const FAM_COLOR = { a: '#e8a33d', b: '#4f9fd9' } as const;
const st = () => useStore.getState();

/** A slice's frame (x along it, y up it, z along its normal) → world. */
export function frameMatrix4(F: SliceFrame): THREE.Matrix4 {
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.s), new THREE.Vector3(...F.u), new THREE.Vector3(...F.n)).setPosition(...F.o);
}

/** A part as a slab t thick, centred on its plane. */
export function slabGeometry(p: CutPart, t: number): THREE.BufferGeometry {
  const ring = (r: [number, number][]) => r.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(ring(p.polys[0]));
  for (const h of p.polys.slice(1)) shape.holes.push(new THREE.Path(ring(h)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -t / 2);
  return g;
}

function Slab({ p, t, selected, dim, onDown, offset = 0 }: { p: CutPart; t: number; selected: boolean; dim: boolean; onDown?: (e: ThreeEvent<PointerEvent>) => void; offset?: number }) {
  const geo = useMemo(() => slabGeometry(p, t), [p, t]);
  useEffect(() => () => geo.dispose(), [geo]);
  const m = useMemo(() => frameMatrix4(p.frame).premultiply(new THREE.Matrix4().makeTranslation(0, offset, 0)), [p.frame, offset]);
  return (
    <group matrixAutoUpdate={false} matrix={m}>
      <mesh geometry={geo} onPointerDown={onDown} userData={{ part: p.key }}>
        <meshStandardMaterial color={selected ? '#1fb8ac' : FAM_COLOR[p.fam]} roughness={0.8} transparent={dim} opacity={dim ? 0.18 : 1} emissive={selected ? '#0b4f4a' : '#000'} emissiveIntensity={selected ? 0.3 : 0} />
      </mesh>
      {!dim && (
        <lineSegments raycast={() => null}>
          <edgesGeometry args={[geo, 30]} />
          <lineBasicMaterial color="#3a3530" transparent opacity={0.45} />
        </lineSegments>
      )}
    </group>
  );
}

function SliceArrow() {
  const sel = useStore((s) => s.selection);
  const { model } = useWaffle();
  const start = useRef<number | null>(null);
  if (!model || sel?.kind !== 'slice') return null;
  const sl = model.slices.find((s) => s.fam === sel.family && s.id === sel.id);
  if (!sl) return null;
  const F = sl.frame;
  const top = slicePoint(F, { x: 0, y: model.y1 - F.o[1] + 12 });
  // the middle the slice turns about (on the plane, halfway up the solid)
  const ym = (model.y0 + model.y1) / 2;
  const mid = slicePoint(F, { x: 0, y: ym - F.o[1] });
  const n0 = model.frames[sl.fam].n;
  // tilt turns about the slice's own horizontal (its rolled, untilted normal and the vertical span the ring)
  const r = (sl.roll * Math.PI) / 180;
  const n1: [number, number, number] = [n0[0] * Math.cos(r) + n0[2] * Math.sin(r), 0, -n0[0] * Math.sin(r) + n0[2] * Math.cos(r)];
  const turn = (which: 'tilt' | 'roll') => (deg: number) => {
    const m = baseModel();
    if (!m) return;
    const now = m.slices.find((x) => x.fam === sl.fam && x.id === sl.id);
    if (!now) return;
    st().preview((d) => setSliceAngles(d as Design, m, sl.fam, sl.id, which === 'tilt' ? { tilt: now.tilt + deg } : { roll: now.roll + deg }));
  };
  const end = (cancel: boolean) => (cancel ? st().cancel() : st().commit());
  return (
    <>
      <PushPull
        at={top}
        axis={n0}
        value={sl.at}
        min={-5000}
        max={5000}
        onPreview={(v) => {
          const m = baseModel();
          if (!m) return;
          start.current ??= sl.at;
          // 1 mm steps, snapping to the equal-spacing positions and to the solid's centre
          const even = familyPositions(sl.fam, { spacing: m.spec[sl.fam].spacing }, m.ext[sl.fam]).map((p) => p.at);
          let at = v;
          for (const x of [0, ...even]) if (Math.abs(x - v) < 2) at = x;
          st().preview((d) => moveSlice(d as Design, m, sl.fam, sl.id, at));
        }}
        onCommit={() => ((start.current = null), st().commit())}
        onCancel={() => ((start.current = null), st().cancel())}
        testId="slice-move"
      />
      <Gizmo at={mid} ax={[0, 1, 0]} ay={n1} n={F.s} modes={['ring']} onRotate={turn('tilt')} onEnd={end} testId="slice-tilt" ringColor="#d4543c" hideEdgeOn ringRadius={80} />
      <Gizmo at={mid} ax={[1, 0, 0]} ay={[0, 0, -1]} n={[0, 1, 0]} modes={['ring']} onRotate={turn('roll')} onEnd={end} testId="slice-roll" ringColor="#2f6feb" hideEdgeOn ringRadius={96} />
    </>
  );
}

/** The base plate under the sculpture, with an arrow that raises where the sculpture is cut flat. */
export function PlateView({ arrow = true }: { arrow?: boolean }) {
  const { model } = useWaffle();
  const plate = useStore((s) => waffleParts(s.design).plate);
  const flatGeo = (polys: [number, number][][] | undefined) => {
    if (!polys?.length) return null;
    const ring = (r: [number, number][]) => r.map(([x, y]) => new THREE.Vector2(x, y));
    // a plate's rings may hold several outers (a rim is one ring with its hole): each outer with the holes after it
    const shapes: THREE.Shape[] = [];
    for (const r of polys) {
      const a = THREE.ShapeUtils.area(ring(r));
      if (a > 0 || !shapes.length) shapes.push(new THREE.Shape(ring(r)));
      else shapes[shapes.length - 1].holes.push(new THREE.Path(ring(r)));
    }
    return new THREE.ExtrudeGeometry(shapes, { depth: model?.t ?? 3, bevelEnabled: false, curveSegments: 1 });
  };
  const geo = useMemo(() => flatGeo(plate?.polys), [plate, model?.t]);
  const rimGeo = useMemo(() => flatGeo(plate?.rim?.polys), [plate, model?.t]);
  useEffect(() => () => geo?.dispose(), [geo]);
  useEffect(() => () => rimGeo?.dispose(), [rimGeo]);
  const start = useRef<number | null>(null);
  if (!model || !plate || !geo || model.plateY === null) return null;
  const base = useStore.getState().design.waffle?.base;
  const low = model.plateY - (base?.flat ?? 0);
  const c = model.frames.a.c;
  return (
    <>
      <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, model.plateY - model.t, 0]} raycast={() => null}>
        <meshStandardMaterial color="#c9a46a" roughness={0.85} />
      </mesh>
      {rimGeo && (
        <mesh geometry={rimGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, model.plateY, 0]} raycast={() => null}>
          <meshStandardMaterial color="#b8925a" roughness={0.85} />
        </mesh>
      )}
      {arrow && <PushPull
        at={[c[0] + (plate.bbox.x1 - plate.bbox.x0) / 2 + 12, model.plateY, c[2]]}
        axis={[0, 1, 0]}
        value={base?.flat ?? 0}
        min={0}
        max={Math.max(1, model.y1 - low - 1)}
        color="#e0a21b"
        onPreview={(v) => {
          const m = baseModel();
          if (m) st().preview((d) => setBase(d as Design, m, { flat: Math.max(0, v) }));
        }}
        onCommit={() => st().commit()}
        onCancel={() => st().cancel()}
        testId="plate-flat-arrow"
      />}
    </>
  );
}

/** W3: necks that may snap, lit amber on both faces of their part. */
function NarrowSpots() {
  const d = useStore((s) => s.design);
  const { model, parts } = useWaffle();
  const spots = useMemo(() => {
    if (!model) return [];
    const out: { key: string; geo: THREE.BufferGeometry; m: THREE.Matrix4 }[] = [];
    for (const pr of waffleParts(d).problems) {
      if (pr.kind !== 'narrow') continue;
      const p = parts.find((x) => x.label === pr.part);
      if (!p) continue;
      pr.spots.forEach((r, i) => {
        if (r.length < 3) return;
        const geo = new THREE.ShapeGeometry(new THREE.Shape(r.map(([x, y]) => new THREE.Vector2(x, y))));
        for (const z of [1, -1]) out.push({ key: `${p.key}:${i}:${z}`, geo, m: frameMatrix4(p.frame).multiply(new THREE.Matrix4().makeTranslation(0, 0, z * (model.t / 2 + 0.3))) });
      });
    }
    return out;
  }, [d, model, parts]);
  useEffect(() => () => spots.forEach((x) => x.geo.dispose()), [spots]);
  return (
    <>
      {spots.map((x) => (
        <mesh key={x.key} geometry={x.geo} matrixAutoUpdate={false} matrix={x.m} raycast={() => null}>
          <meshBasicMaterial color="#e0a21b" side={THREE.DoubleSide} transparent opacity={0.85} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

/**
 * The checks as badges on the stage, over the slice they name; a click selects it. With one, its words; with more, each
 * is the slice's label and a mark, its words shown under the pointer or with the slice selected (S6: on a small form
 * the three badges over a snowman's head piled up on each other). The card's checks list has every one in words.
 */
function ProblemBadges() {
  const t = useT();
  const d = useStore((s) => s.design);
  const selSlice = useStore((s) => (s.selection?.kind === 'slice' ? s.selection.id : null));
  const { model } = useWaffle();
  if (!model) return null;
  const issues = validate(d) as WaffleIssue[];
  const seen = new Set<string>();
  const shown: { i: WaffleIssue; sl: (typeof model.slices)[number] }[] = [];
  for (const i of issues) {
    if (i.target.kind !== 'slice') continue;
    const tg = i.target;
    const sl = model.slices.find((s) => s.fam === tg.family && s.id === tg.id);
    if (!sl || seen.has(sl.id)) continue;
    seen.add(sl.id);
    shown.push({ i, sl });
  }
  const short = shown.length > 1;
  return (
    <>
      {shown.map(({ i, sl }, n) => {
        const words = t(i.key, i.vars);
        const open = !short || selSlice === sl.id;
        return (
          <StageHtml key={n} position={slicePoint(sl.frame, { x: 0, y: model.y1 - sl.frame.o[1] + 28 })} center>
            <span className={`slice-badge${open ? '' : ' short'}`} title={words} onClick={() => st().select(issueSelection(i))} data-testid="slice-badge">
              {open ? (
                words
              ) : (
                <>
                  <span aria-hidden>!</span> {sl.label}
                  <span className="slice-badge-words">{words}</span>
                </>
              )}
            </span>
          </StageHtml>
        );
      })}
    </>
  );
}

export function WaffleLayer() {
  const { model, parts } = useWaffle();
  const sel = useStore((s) => s.selection);
  const steps = useStore((s) => s.steps);
  // S5: after *Slice it* the slices come in once, A's then B's, each sliding down into place (the boards' `assemble`)
  const assemble = useStore((s) => s.assemble);
  if (!model || model.empty) return null;
  const c = model.frames.a.c;
  if (steps !== null) return <StepsLayer model={model} parts={parts} />;
  const order = assemble === null ? null : [...parts.filter((p) => p.fam === 'a'), ...parts.filter((p) => p.fam === 'b')].map((p) => p.key);
  /** How far above its place a part is drawn while the slices come in; null while it has not started. */
  const drop = (key: string): number | null => {
    if (!order || assemble === null) return 0;
    const k = Math.max(0, Math.min(1, assemble * (order.length + 1) - order.indexOf(key)));
    if (k <= 0) return null;
    const e = 1 - (1 - k) ** 3;
    return (1 - e) * (model.y1 - model.y0 + 40);
  };
  return (
    <>
      {parts.map((p) => {
        const off = drop(p.key);
        if (off === null) return null;
        return (
          <Slab
            key={p.key}
            p={p}
            t={model.t}
            offset={off}
            selected={sel?.kind === 'slice' && sel.family === p.fam && sel.id === p.sliceId}
            dim={false}
            onDown={(e) => {
              if (e.button !== 0 || e.intersections[0]?.object !== e.object) return;
              e.stopPropagation();
              st().select({ kind: 'slice', family: p.fam, id: p.sliceId });
            }}
          />
        );
      })}
      <SliceArrow />
      <NarrowSpots />
      <ProblemBadges />
      <PlateView />
      <Gizmo
        at={[c[0], model.y0, c[2]]}
        ax={[1, 0, 0]}
        ay={[0, 0, -1]}
        n={[0, 1, 0]}
        modes={['ring']}
        onRotate={(deg) => {
          const m = baseModel();
          if (m) st().preview((d) => setTurn(d as Design, m, m.spec.turn + deg));
        }}
        onEnd={(cancel) => (cancel ? st().cancel() : st().commit())}
        testId="waffle-turn"
      />
    </>
  );
}

export { Slab };
