// The 3D stage of a waffle design, stage 1 Shape (WAFFLE_MODE.md §5): the
// shapes as solids and striped holes, the Shapes tool (drag a footprint, a
// ghost with a height arrow, ✓), size arrows, the 3D gizmo and groups.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Edges, Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { gridSnap, noSmartSnap, selectedShapeIds, shapeSel, useStore, useT } from '../../store/store';
import type { Design, Quat, Sculpt, Shape3, V3 } from '../../model/types';
import { buildShape, shapeMatrix } from '../build';
import { kernelNow, type Manifold } from '../kernel';
import { addShape, defaultPrimitive, HEIGHT_KINDS, moveShapes, parentMatrix, parentOf, primitiveHeightArg, primitiveShape, shapeNumber, standBase, startHeight, turnShapes, updateShape, worldPose, type Primitive } from '../ops';
import { ScaleFrame } from './ScaleFrame';
import { isIdQ, m4, m4Mul, qConj, qMul, qRot, Q_ID } from '../xform';
import { boxesMeet, holeMaterial, overlapMaterial, overlapOf, shapeColor, toGeometry, toMatrix, unionBox, worldBox, type Box3 } from './geom';
import { materialRoughness, materialTint } from './colors';
import { faceAtHit, featuresOf, moved, snapOnFace, snapTranslate, snapTurn, type Features, type SnapFace, type SnapMark } from '../snap';
import { showSnap, SnapMarks, snapSets } from './SnapMarks';
import { Gizmo, OverlayContext, PushPull, mmPerPx, useRayFromScreen } from '../../views/widgets';
import { ConfirmBar } from '../../views/panelTool';
import { STAGE } from '../../views/palette';
import { Icon } from '../../ui/icons';
import { NumField } from '../../ui/NumField';
import { SketchLayer } from './SketchLayer';
import { SketchMode, stageCamera } from './SketchCard';
import { revolveBlocked } from '../sketch';
import { outcomeOf, outcomeUi } from '../outcomes';
import { activePartner, leaveGroup, pickPartner, stopPartner } from './commands';
import { upTo } from '../workplane';
import { protractorReading } from '../protractor';
import { FirstShapeCard } from './FirstShape';
import { FaceCard, LidHinges, OpenFaces, faceAt, refOf, stagePoly, type FacePickState } from './FacePick';
import { isHoleRef, refsOf } from '../../make/faces';

/** The shapes on the stage: the top level, or the members of the group being worked inside. */
export function visibleShapes(d: Design, focus: string | null): { id: string; dim: boolean }[] {
  const sc = d.sculpt;
  if (!sc) return [];
  if (!focus || !sc.shapes[focus]) return sc.order.map((id) => ({ id, dim: false }));
  // inside a group: its members; everything else is dimmed (the group's own top-level ancestor is left out)
  let top = focus;
  for (let i = 0; i < 50; i++) {
    const p = Object.values(sc.shapes).find((s) => s.children?.includes(top));
    if (!p) break;
    top = p.id;
  }
  return [...sc.order.filter((id) => id !== top).map((id) => ({ id, dim: true })), ...(sc.shapes[focus].children ?? []).map((id) => ({ id, dim: false }))];
}

const NO_RAYCAST = () => null;

/**
 * `pickable` false: a shape dimmed outside the group being worked inside. It is not clicked and does not stand in front
 * of the group's own shapes (exploratory test report, finding 9).
 */
function ShapeMesh({ d, id, index, dim, pickable = true, selected, ghost, hovered = false, asHole = false, onDown, onDouble, onMove, onOut }: { d: Design; id: string; index: number; dim: boolean; pickable?: boolean; selected: boolean; ghost: boolean; hovered?: boolean; asHole?: boolean; onDown: (e: ThreeEvent<PointerEvent>) => void; onDouble: (e: ThreeEvent<MouseEvent>) => void; onMove?: (e: ThreeEvent<PointerEvent>) => void; onOut?: () => void }) {
  const sc = d.sculpt!;
  const s = sc.shapes[id];
  const k = kernelNow()!;
  const m = buildShape(k, sc, id);
  const geo = useMemo(() => toGeometry(m), [m]);
  useEffect(() => () => geo.dispose(), [geo]);
  const matrix = useMemo(() => toMatrix(parentMatrix(sc, id)), [sc, id]);
  // a cut previewed on the card (SHAPES_STUDIO_PLAN.md P3) draws the cutter as a hole; the design is unchanged
  const hole = !!s.hole || asHole;
  const mat = useMemo(() => (hole ? holeMaterial(dim) : null), [hole, dim]);
  useEffect(() => () => mat?.dispose(), [mat]);
  // P1: a selected shape keeps its own colour (two selected shapes stay told apart), tinted and outlined; S4: in the
  // working material's look unless the stage's *Colours* is on
  const plain = useStore((st) => !!st.viewPrefs.shapeColours);
  const own = s.color ?? shapeColor(index);
  const color = plain ? own : materialTint(d.material.kind, own);
  const rough = plain ? 0.75 : materialRoughness(d.material.kind);
  return (
    <group matrixAutoUpdate={false} matrix={matrix}>
      <mesh geometry={geo} raycast={pickable ? THREE.Mesh.prototype.raycast : NO_RAYCAST} onPointerDown={onDown} onDoubleClick={onDouble} onPointerMove={onMove} onPointerOut={onOut} userData={{ shapeId: id }} renderOrder={hole ? 5 : 0}>
        {mat ? <primitive object={mat} attach="material" /> : <meshStandardMaterial key={dim || ghost ? 'see-through' : 'solid'} color={color} roughness={rough} transparent={dim || ghost} opacity={ghost ? 0.6 : dim ? 0.25 : 1} depthWrite={!dim} emissive={selected ? STAGE.selected : hovered ? STAGE.hover : '#000000'} emissiveIntensity={selected ? 0.18 : hovered ? 0.12 : 0} />}
      </mesh>
      {/* every shape shows its edges (owner, 2026-12-17), drawn after the overlap's stripes so the forms read through
          them; stronger when selected, teal when a click would pick it */}
      <Edges geometry={geo} threshold={30} lineWidth={selected || hovered ? 2.2 : 1.4} color={ghost ? STAGE.ghostEdge : selected ? '#0b4f4a' : hovered ? STAGE.selected : '#2b2722'} transparent opacity={selected || ghost ? 1 : hovered ? 0.9 : dim ? 0.15 : 0.75} depthWrite={false} renderOrder={10} raycast={NO_RAYCAST} />
    </group>
  );
}

/**
 * Where the selected shapes overlap others (SHAPES_STUDIO_PLAN.md P3): striped dark brown and amber, drawn through the
 * solids, live while a shape is moved into another. It is the volume a Combine works on: a cut takes it away, a join
 * fills it. Shapes already combined into one group are one shape, so what is inside a group is not marked.
 */
function OverlapLayer({ d, ids, others }: { d: Design; ids: string[]; others: string[] }) {
  const sc = d.sculpt!;
  const k = kernelNow()!;
  const pairs: [string, string][] = [];
  for (const a of ids)
    for (const b of others) {
      if (a === b || pairs.length >= 12 || parentOf(sc, a) !== parentOf(sc, b) || (sc.shapes[a]?.hole && sc.shapes[b]?.hole)) continue;
      const A = worldBox(sc, a), B = worldBox(sc, b);
      if (A && B && boxesMeet(A, B)) pairs.push([a, b]);
    }
  return (
    <>
      {pairs.map(([a, b]) => {
        const m = overlapOf(k, sc, a, b);
        return m ? <OverlapMesh key={`${a}|${b}`} m={m} matrix={parentMatrix(sc, a)} /> : null;
      })}
    </>
  );
}
function OverlapMesh({ m, matrix }: { m: Manifold; matrix: ReturnType<typeof parentMatrix> }) {
  const geo = useMemo(() => toGeometry(m), [m]);
  useEffect(() => () => geo.dispose(), [geo]);
  const mat = useMemo(() => overlapMaterial(), []);
  useEffect(() => () => mat.dispose(), [mat]);
  const M = useMemo(() => toMatrix(matrix), [matrix]);
  return (
    <group matrixAutoUpdate={false} matrix={M}>
      <mesh geometry={geo} raycast={NO_RAYCAST} renderOrder={8} userData={{ overlap: true }}>
        <primitive object={mat} attach="material" />
      </mesh>
      <lineSegments raycast={NO_RAYCAST} renderOrder={9}>
        <edgesGeometry args={[geo, 30]} />
        <lineBasicMaterial color="#3a2f1e" transparent opacity={0.45} depthTest={false} />
      </lineSegments>
    </group>
  );
}

/** The 3D gizmo for the selected shapes: a square and two arrows on the floor, a lift arrow, and three rings. */
function ShapeGizmo({ d, ids, mode }: { d: Design; ids: string[]; mode: 'move' | 'turn' }) {
  const { camera, size } = useThree();
  const sc = d.sculpt!;
  const box = unionBox(ids.map((id) => worldBox(sc, id)));
  const st = useStore.getState;
  const startBox = useRef<Box3 | null>(null);
  // P5: what the moving shapes snap with and to, read where the drag started
  const sets = useRef<{ mov: Features; tgts: Features[] } | null>(null);
  if (!box) return null;
  const centre: V3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  const at: V3 = [centre[0], box.min[1], centre[2]];
  const begin = () => {
    if (startBox.current) return;
    const base = st().txnBase ?? st().design;
    startBox.current = unionBox(ids.map((id) => worldBox(base.sculpt!, id)));
    sets.current = snapSets(base.sculpt!, ids);
  };
  const end = (cancel: boolean) => {
    startBox.current = null;
    sets.current = null;
    showSnap(null);
    if (cancel) st().cancel();
    else st().commit();
  };
  const tol = () => 10 * mmPerPx(camera, size.height, new THREE.Vector3(...at));
  /** Snap a move (P5): corners, edges and faces of the shapes round it; grid only with Alt or smart snapping off. */
  const snapped = (t: V3, free: V3[], ev: PointerEvent | null): V3 => {
    const S = sets.current;
    if (!S || !ev || noSmartSnap(ev)) return void showSnap(null), t;
    const r = snapTranslate(S.mov, S.tgts, t, free, tol(), { floor: true });
    showSnap(r.marks);
    return r.t;
  };
  /** Snap a turn (P5): a face turned parallel to another shape's face or to the floor, within 4°. */
  const turnSnap = (axis: V3) => (deg: number, raw: number, ev: PointerEvent) => {
    const S = sets.current;
    if (!S || noSmartSnap(ev)) return deg;
    const r = snapTurn(S.mov, S.tgts, axis, raw, 4, { floor: true });
    showSnap(r ? [r.mark] : null);
    return r ? r.deg : deg;
  };
  return (
    <>
      <Gizmo
        at={at}
        ax={[1, 0, 0]}
        ay={[0, 0, -1]}
        n={[0, 1, 0]}
        modes={mode === 'move' ? ['pad', 'x', 'y'] : ['ring']}
        onMove={(du, dv, ev) => {
          begin();
          const [x, , z] = snapped([gridSnap(du, ev), 0, gridSnap(-dv, ev)], [[1, 0, 0], [0, 0, 1]], ev);
          st().preview((dd) => moveShapes(dd as Design, ids, [x, 0, z]));
          return { du: x, dv: -z };
        }}
        onRotate={(deg) => {
          begin();
          st().preview((dd) => turnShapes(dd as Design, ids, [0, 1, 0], deg, centre));
        }}
        turnSnap={turnSnap([0, 1, 0])}
        onEnd={end}
        testId="shape-gizmo"
        ringColor="#3a9a4a"
      />
      <Gizmo
        at={at}
        ax={[0, 0, -1]}
        ay={[0, 1, 0]}
        n={[1, 0, 0]}
        modes={mode === 'move' ? ['y'] : ['ring']}
        onMove={(_du, dv, ev) => {
          begin();
          const y = snapped([0, gridSnap(dv, ev), 0], [[0, 1, 0]], ev)[1];
          st().preview((dd) => moveShapes(dd as Design, ids, [0, y, 0]));
          return { du: 0, dv: y };
        }}
        onRotate={(deg) => {
          begin();
          st().preview((dd) => turnShapes(dd as Design, ids, [1, 0, 0], deg, centre));
        }}
        turnSnap={turnSnap([1, 0, 0])}
        onEnd={end}
        testId="shape-lift"
        ringColor="#d4543c"
      />
      {mode === 'turn' && <Gizmo
        at={at}
        ax={[1, 0, 0]}
        ay={[0, 1, 0]}
        n={[0, 0, 1]}
        modes={['ring']}
        onRotate={(deg) => {
          begin();
          st().preview((dd) => turnShapes(dd as Design, ids, [0, 0, 1], deg, centre));
        }}
        turnSnap={turnSnap([0, 0, 1])}
        onEnd={end}
        testId="shape-turn-z"
        ringColor="#2f6feb"
      />}
    </>
  );
}

/** The ghost of a shape just placed: its height arrow on top and the ✓ ✕ bar with the height to type. */
function ShapeGhostBar({ d, id }: { d: Design; id: string }) {
  const t = useT();
  const sc = d.sculpt!;
  const s = sc.shapes[id];
  const box = worldBox(sc, id);
  if (!s || !box) return null;
  const st = useStore.getState;
  const H = s.size?.[1] ?? s.height ?? 20;
  const pose = worldPose(sc, id);
  const top: V3 = [(box.min[0] + box.max[0]) / 2, box.max[1], (box.min[2] + box.max[2]) / 2];
  const setH = (v: number) => {
    st().preview((dd) => {
      const x = dd.sculpt!.shapes[id];
      if (x?.size) updateShape(dd as Design, id, { size: [x.size[0], Math.max(1, v), x.size[2]] });
    });
  };
  const ok = () => {
    // remembered by kind (a sphere, half sphere and ring never store one); read now, so a height just typed counts
    const x = st().design.sculpt?.shapes[id];
    if (!x || !st().pending) return;
    const kind = x.kind as Primitive | 'extrude';
    if (HEIGHT_KINDS.includes(kind)) st().setSculpt({ heights: { ...st().sculpt.heights, [kind]: x.size?.[1] ?? x.height ?? H } });
    st().confirmPending();
  };
  return (
    <>
      {s.size && (
        <PushPull at={[pose.at[0], pose.at[1] + H, pose.at[2]]} axis={qRot(pose.q, [0, 1, 0])} value={H} min={1} onPreview={setH} onCommit={() => st().commit()} onCancel={() => st().cancel()} color={STAGE.ghost} testId="ghost-height" />
      )}
      <ConfirmBar at={top} onOk={ok} onCancel={() => st().cancelPending()} okDisabled={revolveBlocked(s)} testId="shape-ghost-bar">
        {s.sketch && <SketchMode s={s} />}
        {revolveBlocked(s) && <span className="warn">{t('sketch.crossesAxis')}</span>}
        {s.size && (
          <span className="ghost-num" onKeyDown={(e) => e.stopPropagation()}>
            <NumField label={t('sculpt.height')} value={H} unit={t('unit.mm')} min={1} onCommit={(v) => (setH(v), st().commit())} onEnter={() => !revolveBlocked(s) && ok()} testId="ghost-height-field" />
          </span>
        )}
      </ConfirmBar>
    </>
  );
}

/** The nearest shape a ray meets: the shape, the point and the face's normal in the world. */
function shapeHit(scene: THREE.Object3D, r: THREE.Ray): { id: string; p: THREE.Vector3; n: THREE.Vector3 } | null {
  const rc = new THREE.Raycaster(r.origin, r.direction);
  const h = rc.intersectObjects(scene.children, true).find((x) => typeof x.object.userData?.shapeId === 'string');
  const n = h?.face?.normal.clone().transformDirection(h.object.matrixWorld).normalize();
  return h && n ? { id: h.object.userData.shapeId as string, p: h.point, n } : null;
}

/** The features of the shapes at the level being worked on (the top, or inside the group being worked inside). */
function levelFeatures(sc: Sculpt, focus: string | null): Features[] {
  const k = kernelNow();
  if (!k) return [];
  const ids = focus && sc.shapes[focus] ? (sc.shapes[focus].children ?? []) : sc.order;
  return ids.map((id) => featuresOf(k, sc, id)).filter((f): f is Features => !!f);
}

const isUp = (n: V3) => n[1] > 0.999;

/** A point on a face rounded to the grid: the world's grid on a level face, the face's own grid (about its middle) on any other. */
function gridOnFace(p: V3, f: SnapFace | null, n: V3, ev: PointerEvent): V3 {
  if (!f || isUp(n)) return [gridSnap(p[0], ev), Math.round(p[1] * 100) / 100, gridSnap(p[2], ev)];
  const r: V3 = [p[0] - f.c[0], p[1] - f.c[1], p[2] - f.c[2]];
  const x = gridSnap(r[0] * f.u[0] + r[1] * f.u[1] + r[2] * f.u[2], ev), y = gridSnap(r[0] * f.v[0] + r[1] * f.v[1] + r[2] * f.v[2], ev);
  return [0, 1, 2].map((i) => f.c[i] + f.u[i] * x + f.v[i] * y) as V3;
}

/**
 * A shape dragged from its tile: a see-through copy under the pointer; released over the stage, it is placed there.
 * P6 (owner, 2026-12-17): on the floor it lines up with the shapes round it and comes flush against their sides; over
 * a shape's top it suggests the top's middle, its edges' middles and its corners, and snaps to them. P7: with the
 * magnet on, any face will do (a side, a slope, underneath), and the shape stands on it, turned to it.
 */
function TileDrag({ kind }: { kind: Primitive }) {
  const ray = useRayFromScreen();
  const { gl, invalidate, scene, camera, size } = useThree();
  const [pose, setPose] = useState<{ at: V3; q: Quat } | null>(null);
  const poseRef = useRef<{ at: V3; q: Quat } | null>(null);
  // the shape whose top it is over (ONE_FRAME_PLAN.md U5): dropped there, it stands on it
  const onRef = useRef<string | null>(null);
  const shape = useMemo(() => {
    const st = useStore.getState();
    return defaultPrimitive(kind, [0, 0, 0], st.sculpt.heights);
  }, [kind]);
  const tmp = useMemo(() => ({ shapes: { tmp: { ...shape, id: 'tmp', name: '' } as Shape3 }, order: ['tmp'] }), [shape]);
  const geo = useMemo(() => {
    const k = kernelNow();
    return k ? toGeometry(buildShape(k, tmp, 'tmp')) : null;
  }, [tmp]);
  useEffect(() => () => geo?.dispose(), [geo]);
  useEffect(() => {
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const k = kernelNow();
    const st0 = useStore.getState();
    const sc0 = st0.design.sculpt;
    // what the dragged shape snaps with (at the origin) and to
    const mine = k ? featuresOf(k, tmp, 'tmp') : null;
    const tgts = sc0 ? levelFeatures(sc0, st0.sculpt.focus) : [];
    const over = (ev: PointerEvent) => document.elementFromPoint(ev.clientX, ev.clientY) === gl.domElement;
    const move = (ev: PointerEvent) => {
      const st = useStore.getState();
      const r = over(ev) ? ray(ev.clientX, ev.clientY) : null;
      const sc = st.design.sculpt;
      const hit = r ? shapeHit(scene, r) : null;
      const n: V3 | null = hit ? [hit.n.x, hit.n.y, hit.n.z] : null;
      const smart = !noSmartSnap(ev);
      const tol = (p: V3) => 10 * mmPerPx(camera, size.height, new THREE.Vector3(...p));
      let next: { at: V3; q: Quat } | null = null;
      onRef.current = null;
      let face: SnapFace | null = null;
      let marks: SnapMark[] = [];
      if (hit && n && sc && k && (n[1] > 0.7 || st.sculpt.magnet)) {
        // on a shape's face: a top (as before), or any face with the magnet
        const F = featuresOf(k, sc, hit.id);
        face = F ? faceAtHit(F, [hit.p.x, hit.p.y, hit.p.z], n) : null;
        let p = gridOnFace([hit.p.x, hit.p.y, hit.p.z], face, n, ev);
        const sn = face && smart ? snapOnFace(face, [hit.p.x, hit.p.y, hit.p.z], tol(p)) : null;
        if (sn) (p = sn.p), (marks = [sn.mark]);
        // a magnet on a slope turns the shape to it; a top keeps it upright
        const q: Quat = st.sculpt.magnet && n[1] < 0.999 ? upTo(face?.n ?? n) : [...Q_ID] as Quat;
        next = { at: p, q };
        onRef.current = n[1] > 0.7 && !st.sculpt.focus && isIdQ(q) ? standBase(sc, hit.id, p[1]) : null;
      } else if (r) {
        const fh = r.intersectPlane(floor, new THREE.Vector3());
        if (fh) {
          let p: V3 = [gridSnap(fh.x, ev), 0, gridSnap(fh.z, ev)];
          if (smart && mine) {
            const res = snapTranslate(moved(mine, p), tgts, [0, 0, 0], [[1, 0, 0], [0, 0, 1]], tol(p));
            p = [p[0] + res.t[0], 0, p[2] + res.t[2]];
            marks = res.marks;
          }
          next = { at: p, q: [...Q_ID] as Quat };
        }
      }
      showSnap(marks);
      if (st.sculpt.snapFace !== face) st.setSculpt({ snapFace: face });
      poseRef.current = next;
      setPose(next);
      invalidate();
    };
    const clear = () => useStore.getState().setSculpt({ snapFace: null, snap: null });
    const stop = () => (clear(), useStore.getState().setSculpt({ dragKind: null }));
    const up = (ev: PointerEvent) => {
      move(ev);
      const p = poseRef.current;
      stop();
      if (p) placePrimitive(kind, p.at, onRef.current, p.q);
    };
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && stop();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key);
      clear();
    };
  }, [kind]);
  if (!pose || !geo) return null;
  return (
    <mesh geometry={geo} matrixAutoUpdate={false} matrix={toMatrix(m4Mul(m4(pose.at, pose.q), shapeMatrix({ ...shape, at: [0, 0, 0] } as Shape3)))} raycast={() => null} data-testid="tile-drag-ghost">
      <meshStandardMaterial color={STAGE.ghost} transparent opacity={0.5} depthWrite={false} />
    </mesh>
  );
}

/** Add a primitive at a point (a tile clicked or dropped): selected, with the Select tool. `q`: turned to a face (the magnet, P7). */
export function placePrimitive(kind: Primitive, at: V3, on?: string | null, q?: Quat) {
  const st = useStore.getState();
  let id = '';
  st.cancelPending();
  // on the workplane (milestone 121): standing on it, turned to it
  const w = st.sculpt.work;
  const turned = !w && q && !isIdQ(q);
  st.apply((x) => {
    const base = defaultPrimitive(kind, w ? w.o : at, st.sculpt.heights);
    // standing on a shape's top (ONE_FRAME_PLAN.md U5): it follows that shape's height
    const stand = !w && on && !turned ? { on } : {};
    const pose = w ? { at: [...w.o] as V3, q: upTo(w.n) } : turned ? { at: [...at] as V3, q: [...q] as Quat } : {};
    id = addShape(x as Design, { ...base, ...pose, ...stand, color: shapeColor(Object.keys(x.sculpt?.shapes ?? {}).length), ...(st.sculpt.nextHole ? { hole: true as const } : {}) }, st.sculpt.focus);
  });
  if (!id) return;
  st.setTool('select');
  st.select(shapeSel([id]));
}

/** The design's outcome's stage-2 layer and bar (what it made, and its steps). */
function OutcomeLayer() {
  const id = useStore((s) => outcomeOf(s.design));
  const L = id ? outcomeUi(id)?.Layer : undefined;
  return L ? <L /> : null;
}
function OutcomeBar() {
  const id = useStore((s) => outcomeOf(s.design));
  const B = id ? outcomeUi(id)?.Bar : undefined;
  return B ? <B /> : null;
}

/**
 * A footprint being drawn: on the floor or a top at height y, or (`frame`, the magnet, P7) on any face: a and b are
 * then in the face's own frame (its plane is local y = 0).
 */
type Draw = { y: number; a: THREE.Vector3; b: THREE.Vector3; moved: boolean; px: { x: number; y: number }; into: string | null; on: string | null; frame?: { o: V3; q: Quat } | null };

/** A world point in a face's frame. */
const toLocal = (fr: { o: V3; q: Quat }, p: V3): V3 => qRot(qConj(fr.q), [p[0] - fr.o[0], p[1] - fr.o[1], p[2] - fr.o[2]]);

/** The workplane (milestone 121): a see-through square on it, with its normal. */
function WorkplaneMark({ o, n }: { o: V3; n: V3 }) {
  const q = upTo(n);
  return (
    <group position={o} quaternion={new THREE.Quaternion(q[0], q[1], q[2], q[3])} renderOrder={6}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} raycast={() => null}>
        <planeGeometry args={[120, 120]} />
        <meshBasicMaterial color="#2f6feb" transparent opacity={0.12} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <gridHelper args={[120, 12, '#2f6feb', '#8fb0f0']} position={[0, 0.06, 0]} raycast={() => null} />
    </group>
  );
}

function SculptScene() {
  const d = useStore((s) => s.design);
  const sel = useStore((s) => s.selection);
  const tool = useStore((s) => s.tool);
  const ui = useStore((s) => s.sculpt);
  const pending = useStore((s) => s.pending);
  const sc = d.sculpt;
  const ray = useRayFromScreen();
  const [draw, setDraw] = useState<Draw | null>(null);
  const drawRef = useRef<Draw | null>(null);
  drawRef.current = draw;
  const { controls } = useThree() as unknown as { controls: { enabled: boolean } | null };
  const ids = selectedShapeIds(sel);
  const ghostIds = pending?.kind === 'sculpt' ? pending.ids : [];
  const shown = visibleShapes(d, ui.focus);
  // ONE_FRAME_PLAN.md U2: the side of the selected shape under the pointer, and the one clicked (its card)
  const [facePick, setFacePick] = useState<FacePickState | null>(null);
  const [faceHover, setFaceHover] = useState<string | null>(null);
  const selKey = ids.join(',');
  useEffect(() => {
    setFacePick(null);
    setFaceHover(null);
  }, [selKey, ui.stage]);
  const sidesOn = (id: string) => ui.stage === 'shape' && tool === 'select' && ids.length === 1 && ids[0] === id && !ghostIds.length && !ui.picking && !ui.protractor;
  /** The side a hit on a shape is on: its face of the graph Make builds, the part of it that is this shape's. */
  const sideAt = (e: ThreeEvent<PointerEvent>, id: string): FacePickState | null => {
    const n0 = e.face?.normal.clone().transformDirection(e.object.matrixWorld).normalize();
    if (!n0) return null;
    const at: V3 = [e.point.x, e.point.y, e.point.z];
    if (sc?.shapes[id]?.hole) return { key: '', ref: `hole:${id}:`, at, hole: true };
    const P = stagePoly(useStore.getState().design);
    const f = P ? faceAt(P, at, [n0.x, n0.y, n0.z]) : null;
    if (!f) return null;
    return { key: f.key, ref: refOf(f, id), at, hole: refsOf(f.key).every(isHoleRef) };
  };
  // P1: the shape a click would pick, outlined lightly (Select tool, not on one already selected)
  const [hoverId, setHoverId] = useState<string | null>(null);
  const onShapeMove = (id: string) => (e: ThreeEvent<PointerEvent>) => {
    const top = e.intersections[0]?.object === e.object;
    const want = top && tool === 'select' && ui.stage === 'shape' && !ui.picking && !ui.protractor ? id : null;
    if (top && want !== hoverId) setHoverId(want);
    if (!sidesOn(id) || !top) return;
    const k = sideAt(e, id)?.key || null;
    if (k !== faceHover) setFaceHover(k);
  };

  // drawing a footprint: window listeners while the pointer is down
  useEffect(() => {
    if (!draw) return;
    const fr = draw.frame;
    const plane = fr ? new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...qRot(fr.q, [0, 1, 0])), new THREE.Vector3(...fr.o)) : new THREE.Plane(new THREE.Vector3(0, 1, 0), -draw.y);
    const move = (ev: PointerEvent) => {
      const g = drawRef.current;
      if (!g) return;
      const w = ray(ev.clientX, ev.clientY).intersectPlane(plane, new THREE.Vector3());
      if (!w) return;
      const hit = fr ? new THREE.Vector3(...toLocal(fr, [w.x, w.y, w.z])) : w;
      let bx = gridSnap(hit.x, ev), bz = gridSnap(hit.z, ev);
      if (ev.shiftKey) {
        const s = Math.max(Math.abs(bx - g.a.x), Math.abs(bz - g.a.z));
        bx = g.a.x + Math.sign(bx - g.a.x || 1) * s;
        bz = g.a.z + Math.sign(bz - g.a.z || 1) * s;
      }
      const moved = g.moved || Math.hypot(ev.clientX - g.px.x, ev.clientY - g.px.y) > 4;
      setDraw({ ...g, b: new THREE.Vector3(bx, g.y, bz), moved });
    };
    const up = () => {
      const g = drawRef.current;
      setDraw(null);
      if (controls) controls.enabled = true;
      if (!g) return;
      const st = useStore.getState();
      const w = g.moved ? Math.abs(g.b.x - g.a.x) : 40, dd = g.moved ? Math.abs(g.b.z - g.a.z) : 40;
      if (w < 1 || dd < 1) return;
      const cx = g.moved ? (g.a.x + g.b.x) / 2 : g.a.x, cz = g.moved ? (g.a.z + g.b.z) / 2 : g.a.z;
      const kind = st.sculpt.next as Primitive;
      const h = startHeight(kind, st.sculpt.heights, w, dd);
      let id = '';
      st.cancelPending();
      st.apply((x) => {
        const shape = primitiveShape(kind, { x: cx, z: cz, w, d: dd, y: g.y }, primitiveHeightArg(kind, h, w, dd));
        // drawn on a face (the magnet): from the face's frame into the world
        if (g.frame) {
          const o = qRot(g.frame.q, shape.at);
          shape.at = [g.frame.o[0] + o[0], g.frame.o[1] + o[1], g.frame.o[2] + o[2]];
          shape.q = qMul(g.frame.q, shape.q);
        }
        id = addShape(x as Design, { ...shape, ...(g.on ? { on: g.on } : {}), color: shapeColor(Object.keys(x.sculpt?.shapes ?? {}).length), ...(st.sculpt.nextHole ? { hole: true } : {}) }, g.into);
      });
      if (!id) return;
      st.select(shapeSel([id]));
      st.beginPending({ kind: 'sculpt', ids: [id], panelId: '' });
    };
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && (setDraw(null), controls && (controls.enabled = true));
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key);
    };
  }, [!!draw]);

  const startDraw = (e: ThreeEvent<PointerEvent>, y: number, on: string | null = null, frame: { o: V3; q: Quat } | null = null) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const at = frame ? toLocal(frame, [e.point.x, e.point.y, e.point.z]) : [e.point.x, y, e.point.z];
    const p = new THREE.Vector3(gridSnap(at[0], e.nativeEvent), frame ? 0 : y, gridSnap(at[2], e.nativeEvent));
    if (controls) controls.enabled = false;
    const focus = useStore.getState().sculpt.focus;
    setDraw({ y: frame ? 0 : y, a: p, b: p.clone(), moved: false, px: { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }, into: focus, on: focus || frame ? null : on, frame });
  };

  /**
   * The mesh a click picks: the nearest; but inside a group, a hole the ray passes through. A hole is drawn see-through
   * and often lies inside the solid it cuts, whose surface is nearer: it could not be clicked (exploratory test report,
   * finding 9).
   */
  const pickedOf = (e: ThreeEvent<PointerEvent>) => {
    const sc = useStore.getState().design.sculpt;
    if (tool === 'select' && !useStore.getState().sculpt.protractor && !useStore.getState().sculpt.picking && useStore.getState().sculpt.focus && sc) {
      const hole = e.intersections.find((h) => sc.shapes[h.object.userData?.shapeId as string]?.hole);
      if (hole) return hole.object;
    }
    return e.intersections[0]?.object;
  };
  const onShapeDown = (id: string, dim: boolean) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || pickedOf(e) !== e.object) return;
    const st = useStore.getState();
    // the protractor (milestone 132): two faces, then the angle between them and its joint
    const pr = st.sculpt.protractor;
    if (pr) {
      const n = e.face?.normal.clone().transformDirection(e.object.matrixWorld).normalize();
      if (!n) return;
      e.stopPropagation();
      const v: V3 = [n.x, n.y, n.z];
      if (!pr.n1 || pr.read) return st.setSculpt({ protractor: { n1: v } });
      return st.setSculpt({ protractor: { n1: pr.n1, read: protractorReading(pr.n1, v, st.design.material) } });
    }
    // W, then a face: the workplane (milestone 121); Shift takes the face's other side
    if (st.sculpt.picking) {
      const n = e.face?.normal.clone().transformDirection(e.object.matrixWorld).normalize();
      if (!n) return;
      e.stopPropagation();
      const k = e.nativeEvent.shiftKey ? -1 : 1;
      st.setSculpt({ picking: false, work: { o: [e.point.x, e.point.y, e.point.z], n: [n.x * k, n.y * k, n.z * k] } });
      return;
    }
    if (tool === 'shapes') {
      // on a shape's top: the footprint is drawn there, so the new shape stands on it (and follows it, U5)
      const n = e.face?.normal.clone().transformDirection(e.object.matrixWorld).normalize();
      if (n && (n.y > 0.999 || (n.y > 0.7 && !st.sculpt.magnet))) {
        const y = Math.round(e.point.y * 100) / 100;
        return startDraw(e, y, st.design.sculpt ? standBase(st.design.sculpt, id, y) : null);
      }
      // P7: with the magnet, any face: the footprint is drawn on it, the shape stands out of it
      const k = kernelNow();
      if (n && st.sculpt.magnet && k && st.design.sculpt) {
        const F = featuresOf(k, st.design.sculpt, id);
        const f = F ? faceAtHit(F, [e.point.x, e.point.y, e.point.z], [n.x, n.y, n.z]) : null;
        return startDraw(e, 0, null, { o: [e.point.x, e.point.y, e.point.z], q: upTo(f?.n ?? [n.x, n.y, n.z]) });
      }
      return startDraw(e, 0);
    }
    if (tool !== 'select' || dim) return;
    e.stopPropagation();
    // P2: picking a second shape with a click, no key held
    if (pickPartner(id)) return;
    const additive = e.nativeEvent.shiftKey || e.nativeEvent.ctrlKey || e.nativeEvent.metaKey;
    // the selected shape, clicked again: its side's card (U2), on release where it was pressed (a drag turns the view)
    if (!additive && sidesOn(id)) {
      const pick = sideAt(e, id);
      const x0 = e.nativeEvent.clientX, y0 = e.nativeEvent.clientY;
      const up = (ev: PointerEvent) => {
        window.removeEventListener('pointerup', up);
        if (pick && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) setFacePick(pick);
      };
      window.addEventListener('pointerup', up);
      return;
    }
    st.clickShape(id, additive);
  };
  const onShapeDouble = (id: string) => (e: ThreeEvent<MouseEvent>) => {
    const s = sc?.shapes[id];
    if (!s || tool !== 'select') return;
    // an extrusion or revolve opens its sketch (milestone 57); a group is worked inside
    if ((s.kind === 'extrude' || s.kind === 'revolve') && s.sketch && ui.stage === 'shape') {
      e.stopPropagation();
      useStore.getState().openSketch(id);
      return;
    }
    if (s.kind !== 'group') return;
    e.stopPropagation();
    useStore.getState().setSculpt({ focus: id });
    useStore.getState().select(null);
  };

  if (!sc || !kernelNow()) return null;
  const single = ids.length === 1 && !ghostIds.length ? sc.shapes[ids[0]] : undefined;
  const footBox = draw && draw.moved ? { x0: Math.min(draw.a.x, draw.b.x), x1: Math.max(draw.a.x, draw.b.x), z0: Math.min(draw.a.z, draw.b.z), z1: Math.max(draw.a.z, draw.b.z) } : null;
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} visible={false} onPointerDown={(e) => tool === 'shapes' && e.intersections[0]?.object === e.object && startDraw(e, 0)} onClick={(e) => {
          if (e.delta >= 4 || e.intersections[0]?.object !== e.object) return;
          // picking a workplane: the floor puts it back on the floor (milestone 121)
          if (useStore.getState().sculpt.picking) return void useStore.getState().setSculpt({ picking: false, work: null });
          // P2: the floor ends a pick of a second shape, and keeps the first selected
          if (activePartner(useStore.getState())) return void stopPartner();
          if (tool === 'select') useStore.getState().select(null);
        }} data-testid="sculpt-floor">
        <planeGeometry args={[6000, 6000]} />
        <meshBasicMaterial />
      </mesh>
      {shown.map(({ id, dim }, i) =>
        sc.shapes[id] ? (
          <ShapeMesh key={id} d={d} id={id} index={sc.order.indexOf(id) >= 0 ? sc.order.indexOf(id) : i} dim={dim || ui.stage === 'make'} pickable={!dim} selected={ids.includes(id) && !ghostIds.includes(id)} ghost={ghostIds.includes(id)} hovered={hoverId === id && !ids.includes(id) && !dim} asHole={!!ui.previewHole?.includes(id)} onDown={onShapeDown(id, dim)} onDouble={onShapeDouble(id)} onMove={onShapeMove(id)} onOut={() => (faceHover && setFaceHover(null), hoverId === id && setHoverId(null))} />
        ) : null,
      )}
      {/* P3: where the selected (or new) shapes overlap the others */}
      {ui.stage === 'shape' && (tool === 'select' || ghostIds.length > 0) && (ids.length > 0 || ghostIds.length > 0) && (
        <OverlapLayer d={d} ids={ghostIds.length ? ghostIds : ids} others={shown.filter((x) => !x.dim).map((x) => x.id)} />
      )}
      {footBox && (
        <group position={draw!.frame?.o ?? [0, 0, 0]} quaternion={draw!.frame ? new THREE.Quaternion(...draw!.frame.q) : undefined}>
          <mesh position={[(footBox.x0 + footBox.x1) / 2, draw!.y + 0.3, (footBox.z0 + footBox.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <planeGeometry args={[Math.max(0.1, footBox.x1 - footBox.x0), Math.max(0.1, footBox.z1 - footBox.z0)]} />
            <meshBasicMaterial color={STAGE.ghost} transparent opacity={0.45} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
      {ui.stage === 'shape' && tool === 'select' && !!ids.length && !ghostIds.length && ui.xform !== 'size' && <ShapeGizmo d={d} ids={ids} mode={ui.xform} />}
      {ui.stage === 'shape' && tool === 'select' && !!ids.length && !ghostIds.length && ui.xform === 'size' && <ScaleFrame d={d} ids={ids} />}
      {ui.dragKind && <TileDrag kind={ui.dragKind} />}
      {ghostIds.length === 1 && <ShapeGhostBar d={d} id={ghostIds[0]} />}
      {ui.stage === 'shape' && <SketchLayer />}
      {ui.stage === 'make' && <OutcomeLayer />}
      {ui.stage === 'shape' && (d.faces || faceHover) && <OpenFaces d={d} hover={faceHover} />}
      {facePick && ui.stage === 'shape' && <FaceCard pick={facePick} onClose={() => setFacePick(null)} />}
      {/* U3 item 4: a lid's edges, tapped to hinge it there, while its card is open */}
      {facePick && ui.stage === 'shape' && <LidHinges d={d} faceKey={facePick.key} />}
      {ui.work && ui.stage === 'shape' && <WorkplaneMark o={ui.work.o} n={ui.work.n} />}
      {ui.stage === 'shape' && <SnapMarks />}
    </>
  );
}

type Rig = { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update(): void } | null; invalidate: () => void; size: { width: number; height: number } };

/** The box of some shapes (or of the whole sculpture). */
function boxOf(d: Design, ids: string[] | null): Box3 | null {
  const sc = d.sculpt;
  if (!sc) return null;
  return unionBox((ids ?? sc.order).map((id) => worldBox(sc, id)));
}

/** Move the camera so a box fills the view (keeping the direction it looks from); `fill` is the share of the view's smaller side the box takes. */
function frameBox(rig: Rig, box: Box3 | null, o: { fill: number; dir?: THREE.Vector3; animate?: boolean }) {
  const { camera, controls, invalidate, size } = rig;
  const min = box?.min ?? [-100, 0, -100], max = box?.max ?? [100, 60, 100];
  const c = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  const from = controls?.target ?? new THREE.Vector3();
  const dir = o.dir ?? camera.position.clone().sub(from).normalize();
  // the distance at which every corner of the box is inside `fill` of the view
  const fwd = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
  if (right.lengthSq() < 1e-9) right.set(1, 0, 0);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd);
  const tanV = Math.tan((camera.fov * Math.PI) / 360) * o.fill, tanH = tanV * (size.width / Math.max(1, size.height));
  let dist = 40;
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) {
    const v = new THREE.Vector3(x, y, z).sub(c);
    const depth = v.dot(fwd);
    dist = Math.max(dist, Math.abs(v.dot(right)) / tanH - depth, Math.abs(v.dot(up)) / tanV - depth);
  }
  const p1 = c.clone().addScaledVector(dir, dist);
  const p0 = camera.position.clone(), t0 = from.clone();
  const put = (k: number) => {
    camera.position.lerpVectors(p0, p1, k);
    if (controls) {
      controls.target.lerpVectors(t0, c, k);
      controls.update();
    } else camera.lookAt(c);
    invalidate();
  };
  if (!o.animate) return put(1);
  glide(220, put);
}

/** Run fn(0..1) over T ms, eased. On a timer, so it also finishes while the page is in the background. */
let gliding = 0;
function glide(T: number, fn: (k: number) => void) {
  const me = ++gliding, start = performance.now();
  const tick = () => {
    // a newer move takes over
    if (me !== gliding) return;
    const k = Math.min(1, (performance.now() - start) / T);
    fn(1 - (1 - k) * (1 - k));
    if (k < 1) setTimeout(tick, 16);
  };
  tick();
}

/** How many pixels a box spans on screen (its diagonal, at its middle). */
function screenSpan(rig: Rig, box: Box3): number {
  const c = new THREE.Vector3((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
  return Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / mmPerPx(rig.camera, rig.size.height, c);
}

/**
 * The camera: frames the sculpture when the design opens, frames the selection
 * (or everything) on the Frame button, and, while Follow is on, turns to what
 * was just selected: it becomes the point the view orbits, and the view moves
 * in when it is too small to work on (or out when it does not fit).
 */
function FitRig({ signal }: { signal: number }) {
  const three = useThree() as unknown as Rig;
  const rig = useRef(three);
  rig.current = three;
  const ready = !!three.controls;
  const follow = useStore((s) => s.viewPrefs.follow !== false);
  const stage = useStore((s) => s.sculpt.stage);
  const selKey = useStore((s) => selectedShapeIds(s.selection).join(','));
  const first = useRef(true);
  useEffect(() => {
    if (!ready) return;
    const st = useStore.getState();
    const ids = selectedShapeIds(st.selection);
    const open = first.current;
    first.current = false;
    // on opening: everything, from the front right; later: the selection, from where the camera is
    if (open) frameBox(rig.current, boxOf(st.design, null), { fill: 0.7, dir: new THREE.Vector3(0.55, 0.62, 1).normalize() });
    else frameBox(rig.current, boxOf(st.design, ids.length && st.sculpt.stage === 'shape' ? ids : null), { fill: ids.length ? 0.4 : 0.7, animate: true });
  }, [signal, ready]);
  useEffect(() => {
    if (!ready || !follow || !selKey || stage !== 'shape') return;
    const st = useStore.getState();
    if (st.txnBase) return;
    const box = boxOf(st.design, selKey.split(','));
    if (!box) return;
    const r = rig.current;
    const span = screenSpan(r, box);
    const room = Math.min(r.size.width, r.size.height);
    // big enough to work on and it fits: only the orbit point moves to it
    if (span >= 150 && span <= room * 0.9) {
      const c = new THREE.Vector3((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
      const dist = r.camera.position.distanceTo(r.controls!.target);
      const dir = r.camera.position.clone().sub(r.controls!.target).normalize();
      const p0 = r.camera.position.clone(), t0 = r.controls!.target.clone(), p1 = c.clone().addScaledVector(dir, dist);
      glide(200, (e) => {
        r.camera.position.lerpVectors(p0, p1, e);
        r.controls!.target.lerpVectors(t0, c, e);
        r.controls!.update();
        r.invalidate();
      });
    } else frameBox(r, box, { fill: 0.4, animate: true });
  }, [selKey, follow, ready, stage]);
  return null;
}

/**
 * Re-renders the canvas when the kernel arrives (frameloop is on demand); records the camera for an upright plane. The
 * floor grid is drawn from the start, before the kernel has loaded (ONE_FRAME_PLAN.md U1, T10: the empty workbench had
 * no grid until something else made it draw): a frame each time the canvas element is sized.
 */
/** Test hook: the screen point of a world point on the shapes' stage (ONE_FRAME_PLAN.md U2: clicking a side). */
function ProjectHook() {
  const { camera, gl, scene } = useThree();
  useEffect(() => {
    const w = window as unknown as { __cutforge?: Record<string, unknown> };
    if (!w.__cutforge) return;
    const fn = (x: number, y: number, z: number) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    w.__cutforge.projectSculpt = fn;
    // and a stage handle's screen point by its test id (P5: the gizmo's square, its arrows, its rings)
    const handle = (testId: string) => {
      scene.updateMatrixWorld(true);
      let at: THREE.Vector3 | null = null;
      scene.traverse((o) => void (!at && o.userData?.testId === testId && (at = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld))));
      return at ? fn((at as THREE.Vector3).x, (at as THREE.Vector3).y, (at as THREE.Vector3).z) : null;
    };
    w.__cutforge.handleSculpt = handle;
    // a stage mounted after this one has its own: only this one's is taken away
    return () => {
      if (w.__cutforge?.projectSculpt === fn) delete w.__cutforge.projectSculpt;
      if (w.__cutforge?.handleSculpt === handle) delete w.__cutforge.handleSculpt;
    };
  }, [camera, gl, scene]);
  return null;
}

function Invalidate() {
  const { invalidate, camera, controls, gl } = useThree() as unknown as { invalidate: () => void; camera: THREE.Camera; controls: { target: THREE.Vector3 } | null; gl: THREE.WebGLRenderer };
  useFrame(() => {
    stageCamera.pos = [camera.position.x, camera.position.y, camera.position.z];
    if (controls) stageCamera.target = [controls.target.x, controls.target.y, controls.target.z];
  });
  const d = useStore((s) => s.design);
  const ready = useStore((s) => s.sculpt.ready);
  useEffect(() => invalidate(), [d, ready]);
  useEffect(() => {
    // the first frames are drawn while the canvas still has its default size; sizing it clears what they drew
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => invalidate());
    ro.observe(gl.domElement);
    return () => ro.disconnect();
  }, [gl]);
  return null;
}

export function SculptView3D() {
  const t = useT();
  const ready = useStore((s) => s.sculpt.ready);
  const failed = useStore((s) => s.sculpt.failed);
  const tool = useStore((s) => s.tool);
  const stage = useStore((s) => s.sculpt.stage);
  const focus = useStore((s) => s.sculpt.focus);
  const focusName = useStore((s) => (s.sculpt.focus ? s.design.sculpt?.shapes[s.sculpt.focus] : undefined));
  const empty = useStore((s) => !s.design.sculpt?.order.length);
  const tour = useStore((s) => !!s.tour);
  const ghost = useStore((s) => s.pending?.kind === 'sculpt');
  const [fit, setFit] = useState(0);
  const follow = useStore((s) => s.viewPrefs.follow !== false);
  const colours = useStore((s) => !!s.viewPrefs.shapeColours);
  const hasSel = useStore((s) => selectedShapeIds(s.selection).length > 0 && s.sculpt.stage === 'shape');
  const xform = useStore((s) => s.sculpt.xform);
  const nSel = useStore((s) => selectedShapeIds(s.selection).length);
  // Home frames the selection, or everything
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== 'Home' || (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'))) return;
      e.preventDefault();
      setFit((f) => f + 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const overlay = useRef<HTMLDivElement>(null);
  const picking = useStore((s) => !!s.sculpt.picking);
  const magnet = useStore((s) => !!s.sculpt.magnet);
  const prot = useStore((s) => s.sculpt.protractor);
  // *Open a side* pressed (U6): the selected shape's sides are picked on the stage
  // P2: picking a second shape: the hint names the first one
  const partner = useStore((s) => activePartner(s));
  const partnerName = useStore((s) => {
    const p = activePartner(s);
    const sh = p ? s.design.sculpt?.shapes[p.from] : undefined;
    return !sh ? '' : sh.name || t('sculpt.named', { kind: t(`sculpt.kind.${sh.kind}` as 'sculpt.kind.box'), n: shapeNumber(s.design.sculpt!, sh.id) });
  });
  const sideHint = useStore((s) => !!s.sculpt.sideHint && selectedShapeIds(s.selection).length === 1 && s.selection?.kind === 'shape' && s.selection.id === s.sculpt.sideHint);
  // the move hint names the card's *Combine with another shape*, shown only when there is another shape to combine with (S1)
  const combinable = useStore((s) => {
    const sc = s.design.sculpt;
    const ids = selectedShapeIds(s.selection);
    if (!sc || ids.length !== 1 || sc.shapes[ids[0]]?.hole) return false;
    return sc.order.length + (parentOf(sc, ids[0]) ? 1 : 0) > 1;
  });
  const hint = sideHint && tool === 'select' ? 'face.openHelp' : prot ? 'sculpt.protractor' : picking ? 'sculpt.workplane' : ghost ? 'sculpt.hint.ghost' : tool === 'shapes' ? (magnet ? 'sculpt.hint.magnet' : 'sculpt.hint.shapes') : tool === 'sketch' ? 'sketch.hint.draw' : tool === 'radius' ? 'radius.hint' : stage === 'make' ? 'make.hint' : empty ? 'sculpt.empty' : nSel > 1 ? 'sculpt.hint.multi' : nSel === 1 ? (xform === 'move' && !combinable ? 'sculpt.hint.moveOnly' : (`sculpt.hint.${xform}` as const)) : 'sculpt.hint.select';
  return (
    <div className="view3d sculpt-view" dir="ltr" data-testid="sculpt-view">
      <Canvas frameloop="demand" camera={{ position: [0, 260, 330], fov: 45, near: 1, far: 20000 }} dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }} className={`tool-${tool}`}>
        <color attach="background" args={[STAGE.bg]} />
        <hemisphereLight args={['#ffffff', '#cfd6e0', 1.35]} />
        <directionalLight position={[300, 600, 400]} intensity={1.5} />
        <directionalLight position={[-400, 250, -300]} intensity={0.45} />
        <Grid position={[0, -0.08, 0]} args={[2, 2]} cellSize={10} cellThickness={0.6} cellColor={STAGE.gridMinor} sectionSize={50} sectionThickness={1} sectionColor={STAGE.gridMajor} fadeDistance={2600} fadeStrength={1.4} infiniteGrid raycast={() => null} />
        <OverlayContext.Provider value={overlay}>{ready && <SculptScene />}</OverlayContext.Provider>
        <OrbitControls makeDefault enableDamping={false} />
        {ready && <FitRig signal={fit} />}
        <Invalidate />
        <ProjectHook />
      </Canvas>
      <div className="stage-overlay" ref={overlay} />
      {!ready && (
        <div className="sculpt-loading" role="status" data-testid="sculpt-loading">
          {failed ? t('sculpt.failed') : t('sculpt.loading')}
        </div>
      )}
      {focus && focusName && (
        <div className="sculpt-focus" dir="auto" data-testid="sculpt-focus">
          {t('sculpt.inGroup', { name: t('sculpt.kind.group') })}
          <button className="link" onClick={leaveGroup} data-testid="leave-group">
            {t('sculpt.leaveGroup')}
          </button>
        </div>
      )}
      {stage === 'make' && <OutcomeBar />}
      {/* the empty workbench's one first action (ONE_FRAME_PLAN.md U5) */}
      {ready && empty && stage === 'shape' && tool === 'select' && !focus && !tour && <FirstShapeCard />}
      <div className="view-dock" dir="auto">
        <div className="cluster">
          <button className={`txt ${follow ? 'on' : ''}`} aria-pressed={follow} onClick={() => useStore.getState().setPrefs({ follow: !follow })} title={t('view.followHelp')} data-testid="follow-view">
            <Icon name="solo" size={16} /> {t('view.follow')}
          </button>
          <button className={`txt ${colours ? 'on' : ''}`} aria-pressed={colours} onClick={() => useStore.getState().setPrefs({ shapeColours: !colours })} title={t('view.coloursHelp')} data-testid="shape-colours">
            {t('view.colours')}
          </button>
        </div>
        <button className="frame-btn" onClick={() => setFit((f) => f + 1)} title={`${t(hasSel ? 'view.frameSel' : 'view.frameAll')} (Home)`} data-testid="fit-view">
          <Icon name="fit" /> {t('view.frame')}
        </button>
      </div>
      <div className="view-hint" dir="auto" data-testid="sculpt-hint">
        {partner ? t(partner.mode === 'cut' ? 'sculpt.hint.pickCut' : 'sculpt.hint.pickPartner', { name: partnerName }) : prot?.read ? t('sculpt.protractorRead', { deg: Math.round(prot.read.deg), joint: t(`make.step.${prot.read.kind === 'tabslot' ? 'tabs' : prot.read.kind === 'finger' ? 'fingers' : prot.read.kind === 'lock' ? 'lock' : prot.read.kind === 'butt' ? 'butt' : 'glue'}`) }) : t(hint as 'sculpt.empty')}
      </div>
    </div>
  );
}

export type { Shape3 };
