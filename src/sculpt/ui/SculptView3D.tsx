// The 3D stage of a waffle design, stage 1 Shape (WAFFLE_MODE.md §5): the
// shapes as solids and striped holes, the Shapes tool (drag a footprint, a
// ghost with a height arrow, ✓), size arrows, the 3D gizmo and groups.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Edges, GizmoHelper, GizmoViewcube, Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { gridSnap, noSmartSnap, selectedShapeIds, shapeSel, useStore, useT } from '../../store/store';
import type { Design, Quat, Sculpt, Shape3, V3 } from '../../model/types';
import { newId } from '../../model/ops';
import { buildShape, buildSolid, meshArrays, shapeMatrix } from '../build';
import { EMPTY_FEATURES_3D, extractSharpFeatures3D, type SharpFeatures3D } from '../../model/ruler';
import { Ruler3DHud, Ruler3DLayer } from '../../views/Ruler3D';
import { kernelNow, type Manifold } from '../kernel';
import { addShape, defaultPrimitive, duplicateShapes, HEIGHT_KINDS, moveShapes, parentMatrix, parentOf, primitiveHeightArg, primitiveShape, shapeNumber, standBase, startHeight, turnShapes, updateShape, worldPose, type Primitive } from '../ops';
import { alignFaces, carryShapesOntoFace } from '../arrange';
import { splitPlaneOf } from '../split';
import { patternCopies, selectionCenter, type PatternSpec } from '../pattern';
import { sectionBounds, sectionPlaneValues, type SectionAxis } from '../section';
import { ScaleFrame } from './ScaleFrame';
import { AlignOverlay3D } from './AlignOverlay3D';
import { RotateGizmo3D } from './RotateGizmo3D';
import { SculptContextMenu, type ContextMenuState } from './SculptContextMenu';
import { isIdQ, m4, m4Mul, qConj, qMul, qRot, Q_ID } from '../xform';
import { boxesMeet, holeMaterial, overlapMaterial, overlapOf, shapeColor, toGeometry, toMatrix, unionBox, worldBox, type Box3 } from './geom';
import { materialRoughness, materialTint } from './colors';
import { faceAtHit, featuresOf, moved, snapOnFace, snapTranslate, snapTurn, type Features, type SnapFace, type SnapMark } from '../snap';
import { showSnap, SnapMarks, snapSets } from './SnapMarks';
import { Gizmo, HTML_Z, OverlayContext, PushPull, StageHtml, mmPerPx, useRayFromScreen } from '../../views/widgets';
import { ConfirmBar } from '../../views/panelTool';
import { STAGE } from '../../views/palette';
import { Icon } from '../../ui/icons';
import { NumField, evalNumber } from '../../ui/NumField';
import { fmtNum } from '../../i18n';
import { SketchLayer } from './SketchLayer';
import { SketchMode, stageCamera } from './SketchCard';
import { revolveBlocked } from '../sketch';
import { outcomeOf, outcomeUi } from '../outcomes';
import { activePartner, canGroup, copyState, groupSelected, holdCopies, leaveGroup, lookAtWorkplane, pickPartner, stopPartner, toggleLocalAxes, toggleSculptOrtho, toggleSeeThrough } from './commands';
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
  const seeThrough = useStore((st) => !!st.viewPrefs.seeThrough);
  const own = s.color ?? shapeColor(index);
  const color = plain ? own : materialTint(d.material.kind, own);
  const rough = plain ? 0.75 : materialRoughness(d.material.kind);
  const translucent = dim || ghost || seeThrough;
  const matOpacity = ghost ? 0.6 : dim ? 0.25 : seeThrough ? 0.35 : 1;
  return (
    <group matrixAutoUpdate={false} matrix={matrix}>
      <mesh geometry={geo} raycast={pickable ? THREE.Mesh.prototype.raycast : NO_RAYCAST} onPointerDown={onDown} onDoubleClick={onDouble} onPointerMove={onMove} onPointerOut={onOut} userData={{ shapeId: id }} renderOrder={hole ? 5 : 0}>
        {mat ? <primitive object={mat} attach="material" /> : <meshStandardMaterial key={translucent ? 'see-through' : 'solid'} color={color} roughness={rough} transparent={translucent} opacity={matOpacity} depthWrite={!translucent} emissive={selected && !ghost ? '#16a34a' : hovered ? '#22c55e' : '#000000'} emissiveIntensity={selected && !ghost ? 0.12 : hovered ? 0.1 : 0} />}
      </mesh>
      {/* Selected object gets a subtle two-pass glowing green outline; hovered gets green, resting stays crisp charcoal */}
      {selected && !ghost ? (
        <>
          <Edges geometry={geo} threshold={30} lineWidth={5.5} color="#4ade80" transparent opacity={0.28} depthWrite={false} renderOrder={9} raycast={NO_RAYCAST} />
          <Edges geometry={geo} threshold={30} lineWidth={2.4} color="#16a34a" transparent opacity={0.96} depthWrite={false} renderOrder={10} raycast={NO_RAYCAST} />
        </>
      ) : (
        <Edges geometry={geo} threshold={30} lineWidth={hovered ? 2.2 : 1.4} color={ghost ? STAGE.ghostEdge : hovered ? '#22c55e' : '#2b2722'} transparent opacity={ghost ? 1 : hovered ? 0.9 : dim ? 0.15 : 0.75} depthWrite={false} renderOrder={10} raycast={NO_RAYCAST} />
      )}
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

function MoveDeltaInput({ label, value, onCommit, testId }: { label: string; value: number; onCommit: (v: number) => void; testId: string }) {
  const [text, setText] = useState(() => fmtNum(value, 1));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(fmtNum(value, 1));
  }, [value, editing]);
  const commit = (raw: string) => {
    setEditing(false);
    const v = evalNumber(raw, value);
    if (v === null) return setText(fmtNum(value, 1));
    if (Math.abs(v - value) > 1e-6) onCommit(v);
    setText(fmtNum(v, 1));
  };
  return (
    <label>
      <span className="k">{label}</span>
      <input
        inputMode="decimal"
        value={text}
        onFocus={(e) => {
          setEditing(true);
          e.target.select();
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit(e.currentTarget.value);
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setText(fmtNum(value, 1));
            setEditing(false);
            e.currentTarget.blur();
          }
          if (e.key !== 'Tab') e.stopPropagation();
        }}
        data-testid={testId}
      />
    </label>
  );
}

/**
 * The selected shapes' handles, one family at a time (Move · Turn · Size beside the rail, or 1, 2 and 3): the floor
 * pad with its two arrows and the lift arrow; the three rings; or the frame's corners, sides and top with the sizes.
 * All three at once were some twenty handles on one shape (WORKSHOP_CONTROLS_PLAN.md).
 */
function ShapeHandles({ d, ids, focusMode }: { d: Design; ids: string[]; focusMode: 'move' | 'turn' | 'size' }) {
  const { camera, size } = useThree();
  const sc = d.sculpt!;
  const box = unionBox(ids.map((id) => worldBox(sc, id)));
  const localAxes = useStore((s) => !!s.sculpt.localAxes);
  const st = useStore.getState;
  const startBox = useRef<Box3 | null>(null);
  const startAxes = useRef<{
    planeAx: V3;
    planeAy: V3;
    planeN: V3;
    liftAx: V3;
    liftAy: V3;
    liftN: V3;
  } | null>(null);
  const dragDelta = useRef<V3>([0, 0, 0]);
  const cloneIds = useRef<string[] | null>(null);
  const [moving, setMoving] = useState(false);
  const [lastMove, setLastMove] = useState<{ key: string; dx: number; dy: number; dz: number } | null>(null);
  const selKey = ids.join(',');
  useEffect(() => {
    setLastMove(null);
    setMoving(false);
  }, [selKey, focusMode]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLastMove(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const sets = useRef<{ mov: Features; tgts: Features[] } | null>(null);
  if (!box) return null;
  const centre: V3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  const at: V3 = [centre[0], box.min[1], centre[2]];
  const singleQ = localAxes && ids.length === 1 && sc.shapes[ids[0]] ? worldPose(sc, ids[0]).q : null;
  const planeAx: V3 = startAxes.current?.planeAx ?? (singleQ ? qRot(singleQ, [1, 0, 0]) : [1, 0, 0]);
  const planeAy: V3 = startAxes.current?.planeAy ?? (singleQ ? qRot(singleQ, [0, 0, -1]) : [0, 0, -1]);
  const planeN: V3 = startAxes.current?.planeN ?? (singleQ ? qRot(singleQ, [0, 1, 0]) : [0, 1, 0]);
  const liftAx: V3 = startAxes.current?.liftAx ?? (singleQ ? qRot(singleQ, [0, 0, -1]) : [0, 0, -1]);
  const liftAy: V3 = startAxes.current?.liftAy ?? planeN;
  const liftN: V3 = startAxes.current?.liftN ?? planeAx;
  const topAnchor: V3 = [centre[0], box.max[1], centre[2]];
  const liftGap = 18 * mmPerPx(camera, size.height, new THREE.Vector3(...topAnchor));
  const liftAt: V3 = [
    topAnchor[0] + planeN[0] * liftGap,
    topAnchor[1] + planeN[1] * liftGap,
    topAnchor[2] + planeN[2] * liftGap,
  ];
  const begin = (ev?: PointerEvent | null) => {
    if (startBox.current) return;
    setLastMove(null);
    setMoving(true);
    dragDelta.current = [0, 0, 0];
    cloneIds.current = ev?.altKey ? ids.map(() => newId('s')) : null;
    const base = st().txnBase ?? st().design;
    const bq = localAxes && ids.length === 1 && base.sculpt?.shapes[ids[0]] ? worldPose(base.sculpt, ids[0]).q : null;
    const pAx: V3 = bq ? qRot(bq, [1, 0, 0]) : [1, 0, 0];
    const pAy: V3 = bq ? qRot(bq, [0, 0, -1]) : [0, 0, -1];
    const pN: V3 = bq ? qRot(bq, [0, 1, 0]) : [0, 1, 0];
    const lAx: V3 = bq ? qRot(bq, [0, 0, -1]) : [0, 0, -1];
    startAxes.current = { planeAx: pAx, planeAy: pAy, planeN: pN, liftAx: lAx, liftAy: pN, liftN: pAx };
    startBox.current = unionBox(ids.map((id) => worldBox(base.sculpt!, id)));
    sets.current = snapSets(base.sculpt!, ids);
  };
  const end = (cancel: boolean) => {
    const [dx, dy, dz] = dragDelta.current;
    const created = cloneIds.current;
    dragDelta.current = [0, 0, 0];
    startBox.current = null;
    startAxes.current = null;
    sets.current = null;
    cloneIds.current = null;
    setMoving(false);
    showSnap(null);
    if (cancel) st().cancel();
    else {
      st().commit();
      if (created && Math.hypot(dx, dy, dz) > 1e-4) {
        st().select(shapeSel(created));
        // Ctrl+D then goes on at the same spacing
        holdCopies(ids, created);
      } else if (Math.hypot(dx, dy, dz) > 1e-4) setLastMove({ key: selKey, dx, dy, dz });
    }
  };
  const applyOff = (off: V3) => {
    const created = cloneIds.current;
    if (created) st().preview((dd) => void duplicateShapes(dd as Design, ids, off, created));
    else st().preview((dd) => moveShapes(dd as Design, ids, off));
  };
  const refineMove = (axis: 0 | 1 | 2, nextDisplay: number) => {
    if (!lastMove) return;
    const nextWorld = axis === 2 ? -nextDisplay : nextDisplay;
    const curWorld = axis === 0 ? lastMove.dx : axis === 1 ? lastMove.dy : lastMove.dz;
    const diff = nextWorld - curWorld;
    if (Math.abs(diff) < 1e-6) return;
    const off: V3 = [axis === 0 ? diff : 0, axis === 1 ? diff : 0, axis === 2 ? diff : 0];
    st().apply((dd) => moveShapes(dd as Design, ids, off));
    setLastMove({ ...lastMove, [axis === 0 ? 'dx' : axis === 1 ? 'dy' : 'dz']: nextWorld });
  };
  const tol = () => 10 * mmPerPx(camera, size.height, new THREE.Vector3(...at));
  const snapped = (t: V3, free: V3[], ev: PointerEvent | null): V3 => {
    const S = sets.current;
    if (!S || !ev || noSmartSnap(ev)) return void showSnap(null), t;
    const r = snapTranslate(S.mov, S.tgts, t, free, tol(), { floor: true });
    showSnap(r.marks);
    return r.t;
  };
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const showDelta = !!(lastMove && lastMove.key === selKey && !moving);
  const showDy = showDelta && Math.abs(lastMove.dy) > 1e-4;
  return (
    <>
      {focusMode === 'move' && (
        <>
          <Gizmo
            at={at}
            ax={planeAx}
            ay={planeAy}
            n={planeN}
            modes={['pad', 'x', 'y']}
            onMove={(du, dv, ev) => {
              begin(ev);
              let su = du, sv = dv;
              let free: V3[] = [planeAx, planeAy];
              if (ev?.shiftKey) {
                if (Math.abs(su) >= Math.abs(sv)) { sv = 0; free = [planeAx]; }
                else { su = 0; free = [planeAy]; }
              }
              const gu = gridSnap(su, ev), gv = gridSnap(sv, ev);
              const raw: V3 = [
                gu * planeAx[0] + gv * planeAy[0],
                gu * planeAx[1] + gv * planeAy[1],
                gu * planeAx[2] + gv * planeAy[2],
              ];
              const off = snapped(raw, free, ev);
              dragDelta.current = off;
              applyOff(off);
              return { du: dot(off, planeAx), dv: dot(off, planeAy) };
            }}
            onEnd={end}
            testId="shape-gizmo"
          />
          <Gizmo
            at={liftAt}
            ax={liftAx}
            ay={liftAy}
            n={liftN}
            modes={['y']}
            onMove={(_du, dv, ev) => {
              begin(ev);
              const gv = gridSnap(dv, ev);
              const raw: V3 = [gv * liftAy[0], gv * liftAy[1], gv * liftAy[2]];
              const off = snapped(raw, [liftAy], ev);
              dragDelta.current = off;
              applyOff(off);
              return { du: 0, dv: dot(off, liftAy) };
            }}
            onEnd={end}
            testId="shape-lift"
          />
        </>
      )}
      {focusMode === 'turn' && <RotateGizmo3D d={d} ids={ids} />}
      {focusMode === 'size' && <ScaleFrame d={d} ids={ids} />}
      {showDelta && (
        <StageHtml position={[centre[0], box.min[1], box.max[2] + 8]} zIndexRange={HTML_Z}>
          <div className="move-delta-bar" dir="ltr" data-testid="move-delta-bar" onPointerDown={(e) => e.stopPropagation()}>
            <MoveDeltaInput label="ΔX" value={lastMove.dx} onCommit={(v) => refineMove(0, v)} testId="move-dx" />
            <MoveDeltaInput label="ΔZ" value={-lastMove.dz} onCommit={(v) => refineMove(2, v)} testId="move-dz" />
            {showDy && <MoveDeltaInput label="ΔY" value={lastMove.dy} onCommit={(v) => refineMove(1, v)} testId="move-dy" />}
          </div>
        </StageHtml>
      )}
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

/** Carry existing selected shape(s) live onto any clicked face (`C`, `Shift` sinks halfway into the face). */
function CarryLayer({ ids }: { ids: string[] }) {
  const ray = useRayFromScreen();
  const { gl, invalidate, scene, camera, size } = useThree();
  const committed = useRef(false);
  useEffect(() => {
    committed.current = false;
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const idSet = new Set(ids);
    const hitOther = (r: THREE.Ray) => {
      const rc = new THREE.Raycaster(r.origin, r.direction);
      const h = rc.intersectObjects(scene.children, true).find((x) => {
        const sid = x.object.userData?.shapeId as string | undefined;
        return typeof sid === 'string' && !idSet.has(sid);
      });
      const n = h?.face?.normal.clone().transformDirection(h.object.matrixWorld).normalize();
      return h && n ? { id: h.object.userData.shapeId as string, p: h.point, n } : null;
    };
    const move = (ev: PointerEvent) => {
      if (document.elementFromPoint(ev.clientX, ev.clientY) !== gl.domElement) return;
      const st = useStore.getState();
      const k = kernelNow();
      const base = st.txnBase ?? st.design;
      const sc = base.sculpt;
      if (!sc) return;
      const r = ray(ev.clientX, ev.clientY);
      const hit = hitOther(r);
      const smart = !noSmartSnap(ev);
      const tol = (p: V3) => 10 * mmPerPx(camera, size.height, new THREE.Vector3(...p));
      let pt: V3 | null = null;
      let norm: V3 = [0, 1, 0];
      let marks: SnapMark[] = [];
      let face: SnapFace | null = null;
      if (hit && k) {
        const hn: V3 = [hit.n.x, hit.n.y, hit.n.z];
        const F = featuresOf(k, sc, hit.id);
        face = F ? faceAtHit(F, [hit.p.x, hit.p.y, hit.p.z], hn) : null;
        norm = face?.n ?? hn;
        pt = gridOnFace([hit.p.x, hit.p.y, hit.p.z], face, norm, ev);
        const sn = face && smart ? snapOnFace(face, [hit.p.x, hit.p.y, hit.p.z], tol(pt)) : null;
        if (sn) { pt = sn.p; marks = [sn.mark]; }
      } else {
        const fh = r.intersectPlane(floor, new THREE.Vector3());
        if (fh) pt = [gridSnap(fh.x, ev), 0, gridSnap(fh.z, ev)];
      }
      if (!pt) return;
      showSnap(marks);
      if (st.sculpt.snapFace !== face) st.setSculpt({ snapFace: face });
      const target = { p: pt, n: norm };
      const sink = ev.shiftKey;
      st.preview((dd) => carryShapesOntoFace(dd as Design, ids, target, { sink }));
      invalidate();
    };
    const down = (ev: PointerEvent) => {
      if (document.elementFromPoint(ev.clientX, ev.clientY) !== gl.domElement) return;
      if (ev.button === 0) {
        ev.preventDefault();
        ev.stopPropagation();
        move(ev);
        committed.current = true;
        useStore.getState().commit();
        showSnap(null);
        useStore.getState().setSculpt({ carrying: false, snapFace: null });
      } else if (ev.button === 2) {
        useStore.getState().cancel();
        showSnap(null);
        useStore.getState().setSculpt({ carrying: false, snapFace: null });
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerdown', down, true);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down, true);
      showSnap(null);
      const s = useStore.getState();
      if (!committed.current && s.txnBase) s.cancel();
      if (s.sculpt.snapFace) s.setSculpt({ snapFace: null });
    };
  }, [ids.join(',')]);
  return null;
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

export type MarqueeRect = { x0: number; y0: number; x1: number; y1: number };

/** Pure screen-space marquee hit test: returns ids whose 2D bounding box overlaps `rect`. */
export function marqueeBoxHits(
  rect: MarqueeRect,
  items: { id: string; minX: number; minY: number; maxX: number; maxY: number }[],
): string[] {
  const rx0 = Math.min(rect.x0, rect.x1);
  const rx1 = Math.max(rect.x0, rect.x1);
  const ry0 = Math.min(rect.y0, rect.y1);
  const ry1 = Math.max(rect.y0, rect.y1);
  return items
    .filter((it) => it.maxX >= rx0 && it.minX <= rx1 && it.maxY >= ry0 && it.minY <= ry1)
    .map((it) => it.id);
}

/** Floating Combine button positioned between selected solid(s) and hole(s). */
function FloatingHoleCombine({ d, ids }: { d: Design; ids: string[] }) {
  const t = useT();
  const sc = d.sculpt;
  const pos = useMemo<V3 | null>(() => {
    if (!sc) return null;
    const solidIds = ids.filter((id) => sc.shapes[id] && !sc.shapes[id].hole);
    const holeIds = ids.filter((id) => sc.shapes[id] && !!sc.shapes[id].hole);
    if (!solidIds.length || !holeIds.length) return null;
    const solidBox = unionBox(solidIds.map((id) => worldBox(sc, id)));
    const holeBox = unionBox(holeIds.map((id) => worldBox(sc, id)));
    if (!solidBox || !holeBox) return null;
    const cs: V3 = [
      (solidBox.min[0] + solidBox.max[0]) * 0.5,
      (solidBox.min[1] + solidBox.max[1]) * 0.5,
      (solidBox.min[2] + solidBox.max[2]) * 0.5,
    ];
    const ch: V3 = [
      (holeBox.min[0] + holeBox.max[0]) * 0.5,
      (holeBox.min[1] + holeBox.max[1]) * 0.5,
      (holeBox.min[2] + holeBox.max[2]) * 0.5,
    ];
    return [
      (cs[0] + ch[0]) * 0.5,
      Math.max((cs[1] + ch[1]) * 0.5, Math.max(solidBox.max[1], holeBox.max[1]) + 10),
      (cs[2] + ch[2]) * 0.5,
    ];
  }, [sc, ids.join(',')]);
  if (!pos) return null;
  return (
    <StageHtml position={pos} zIndexRange={HTML_Z}>
      <button
        type="button"
        className="primary stage-combine-btn"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={groupSelected}
        title={`${t('sculpt.combineCut')} (Ctrl+G)`}
        data-testid="stage-combine-hole"
      >
        <Icon name="group" size={14} /> {t('sculpt.combineSimple')}
      </button>
    </StageHtml>
  );
}

/** Shift + left-drag marquee box selection inside the 3D viewport. */
function MarqueeSelect({
  shown,
  sc,
  onMarquee,
  suppressClickRef,
}: {
  shown: { id: string; dim: boolean }[];
  sc: Sculpt | undefined;
  onMarquee: (r: MarqueeRect | null) => void;
  suppressClickRef: React.MutableRefObject<boolean>;
}) {
  const { gl, camera, controls } = useThree() as unknown as {
    gl: THREE.WebGLRenderer;
    camera: THREE.Camera;
    controls: { enabled: boolean } | null;
  };
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const scRef = useRef(sc);
  scRef.current = sc;
  const onMarqueeRef = useRef(onMarquee);
  onMarqueeRef.current = onMarquee;

  useEffect(() => {
    const dom = gl.domElement;
    let active: {
      x0: number;
      y0: number;
      rect: DOMRect;
      moved: boolean;
      wasControlsEnabled: boolean;
    } | null = null;

    const end = (ev?: PointerEvent) => {
      if (!active) return;
      const cur = active;
      active = null;
      if (controls) controls.enabled = cur.wasControlsEnabled;
      onMarqueeRef.current(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (cur.moved && ev && scRef.current) {
        const x1 = ev.clientX;
        const y1 = ev.clientY;
        const boxRect: MarqueeRect = {
          x0: cur.x0 - cur.rect.left,
          y0: cur.y0 - cur.rect.top,
          x1: x1 - cur.rect.left,
          y1: y1 - cur.rect.top,
        };
        const projected: { id: string; minX: number; minY: number; maxX: number; maxY: number }[] = [];
        const v = new THREE.Vector3();
        for (const item of shownRef.current) {
          if (item.dim) continue;
          const b = worldBox(scRef.current, item.id);
          if (!b) continue;
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          for (const x of [b.min[0], b.max[0]]) {
            for (const y of [b.min[1], b.max[1]]) {
              for (const z of [b.min[2], b.max[2]]) {
                v.set(x, y, z).project(camera);
                const sx = ((v.x + 1) * 0.5) * cur.rect.width;
                const sy = ((1 - v.y) * 0.5) * cur.rect.height;
                if (sx < minX) minX = sx;
                if (sx > maxX) maxX = sx;
                if (sy < minY) minY = sy;
                if (sy > maxY) maxY = sy;
              }
            }
          }
          projected.push({ id: item.id, minX, minY, maxX, maxY });
        }
        const matched = marqueeBoxHits(boxRect, projected);
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
        const st = useStore.getState();
        const prev = selectedShapeIds(st.selection);
        const next = prev.length ? [...new Set([...prev, ...matched])] : matched;
        if (next.length) st.select(shapeSel(next));
      }
    };

    const onMove = (ev: PointerEvent) => {
      if (!active) return;
      const dist = Math.hypot(ev.clientX - active.x0, ev.clientY - active.y0);
      if (!active.moved && dist <= 5) return;
      active.moved = true;
      onMarqueeRef.current({
        x0: active.x0 - active.rect.left,
        y0: active.y0 - active.rect.top,
        x1: ev.clientX - active.rect.left,
        y1: ev.clientY - active.rect.top,
      });
    };

    const onUp = (ev: PointerEvent) => end(ev);
    const onCancel = () => end();

    const onDown = (ev: PointerEvent) => {
      if (ev.button !== 0 || !ev.shiftKey) return;
      const st = useStore.getState();
      const u = st.sculpt;
      if (u.stage !== 'shape' || st.tool !== 'select' || u.carrying || u.alignFaces || u.picking || u.protractor) return;
      const rect = dom.getBoundingClientRect();
      active = {
        x0: ev.clientX,
        y0: ev.clientY,
        rect,
        moved: false,
        wasControlsEnabled: controls ? controls.enabled : true,
      };
      if (controls) controls.enabled = false;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    };

    dom.addEventListener('pointerdown', onDown, true);
    return () => {
      dom.removeEventListener('pointerdown', onDown, true);
      end();
    };
  }, [gl, camera, controls, suppressClickRef]);

  return null;
}

function SculptScene({ onMarquee }: { onMarquee: (r: MarqueeRect | null) => void }) {
  const suppressFloorClickRef = useRef(false);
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
  const hiddenSet = new Set(ui.stage === 'shape' ? (ui.hiddenIds ?? []) : []);
  const shown = visibleShapes(d, ui.focus).filter((x) => !hiddenSet.has(x.id));
  const anyUnlocked = ids.some((id) => sc?.shapes[id] && !sc.shapes[id].locked);
  // Persistent Face Edit mode (mirrors Workshop's Outlines): face hover/picking only works while toggled on.
  const faceMode = !!ui.faceMode;
  const facePick = ui.facePick ?? null;
  const [faceHover, setFaceHover] = useState<string | null>(null);
  const selKey = ids.join(',');
  useEffect(() => {
    setFaceHover(null);
    const st = useStore.getState();
    if (st.sculpt.split || st.sculpt.pattern) st.setSculpt({ split: null, pattern: null });
  }, [selKey, ui.stage]);
  useEffect(() => {
    if (!faceMode || ui.stage !== 'shape') setFaceHover(null);
  }, [faceMode, ui.stage]);
  useEffect(() => {
    if (facePick?.shapeId && !sc?.shapes[facePick.shapeId]) {
      useStore.getState().setSculpt({ facePick: null });
    }
  }, [facePick, sc]);
  const sidesOn = (id: string) =>
    ui.stage === 'shape' &&
    tool === 'select' &&
    faceMode &&
    !ghostIds.length &&
    !ui.picking &&
    !ui.protractor &&
    !ui.alignFaces &&
    !sc?.shapes[id]?.hole;
  /** The side a hit on a shape is on: its face of the graph Make builds, the part of it that is this shape's. */
  const sideAt = (e: ThreeEvent<PointerEvent>, id: string): FacePickState | null => {
    const n0 = e.face?.normal.clone().transformDirection(e.object.matrixWorld).normalize();
    if (!n0) return null;
    const at: V3 = [e.point.x, e.point.y, e.point.z];
    if (sc?.shapes[id]?.hole) return { key: '', ref: `hole:${id}:`, at, hole: true, shapeId: id };
    const P = stagePoly(useStore.getState().design);
    const f = P ? faceAt(P, at, [n0.x, n0.y, n0.z]) : null;
    if (!f) return null;
    return { key: f.key, ref: refOf(f, id), at, hole: refsOf(f.key).every(isHoleRef), shapeId: id };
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
    const s = useStore.getState();
    const sc = s.design.sculpt;
    if (tool === 'select' && !s.sculpt.protractor && !s.sculpt.picking && sc) {
      if (s.sculpt.focus) {
        const hole = e.intersections.find((h) => sc.shapes[h.object.userData?.shapeId as string]?.hole);
        if (hole) return hole.object;
      } else {
        const selIds = selectedShapeIds(s.selection);
        const firstId = e.intersections[0]?.object.userData?.shapeId as string | undefined;
        if (firstId && selIds.includes(firstId) && !sc.shapes[firstId]?.hole) {
          const hole = e.intersections.find((h) => {
            const hid = h.object.userData?.shapeId as string | undefined;
            return !!hid && !selIds.includes(hid) && !!sc.shapes[hid]?.hole;
          });
          if (hole) return hole.object;
        }
      }
    }
    return e.intersections[0]?.object;
  };
  const onShapeDown = (id: string, dim: boolean) => (e: ThreeEvent<PointerEvent>) => {
    if (tool === 'ruler') return;
    if (pickedOf(e) !== e.object) return;
    if (e.button === 2) {
      if (tool === 'select' && !dim && ui.stage === 'shape') {
        const s = useStore.getState();
        if (!selectedShapeIds(s.selection).includes(id)) s.select(shapeSel([id]));
      }
      return;
    }
    if (e.button !== 0) return;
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
    // Phase A: two-click Align Faces (fixed first face, then moving second face; Shift = flush, else touch)
    const af = st.sculpt.alignFaces;
    if (af && st.sculpt.stage === 'shape' && !dim) {
      const n = e.face?.normal.clone().transformDirection(e.object.matrixWorld).normalize();
      if (!n) return;
      e.stopPropagation();
      const hit = { id, p: [e.point.x, e.point.y, e.point.z] as V3, n: [n.x, n.y, n.z] as V3 };
      if (!af.first) {
        st.setSculpt({ alignFaces: { first: hit } });
        return;
      }
      if (af.first.id !== id) {
        const first = af.first;
        const flush = e.nativeEvent.shiftKey;
        st.apply((dd) => alignFaces(dd as Design, first, hit, { mode: flush ? 'flush' : 'touch' }));
        st.setSculpt({ alignFaces: null });
      }
      return;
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
    // Face Edit mode: clicking any solid shape's face selects that face (highlighting it) and opens FaceCard. Shift or
    // Ctrl adds the shape to the selection there too, as everywhere else on the stage.
    if (sidesOn(id) && !additive) {
      const pick = sideAt(e, id);
      const x0 = e.nativeEvent.clientX, y0 = e.nativeEvent.clientY;
      const up = (ev: PointerEvent) => {
        window.removeEventListener('pointerup', up);
        if (pick && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) {
          const cur = useStore.getState();
          const curIds = selectedShapeIds(cur.selection);
          if (curIds.length !== 1 || curIds[0] !== id) cur.select(shapeSel([id]));
          cur.setSculpt({ facePick: pick });
        }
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

  const rulerFeatures = useMemo<SharpFeatures3D>(() => {
    const k = kernelNow();
    if (!k || !sc || tool !== 'ruler') return EMPTY_FEATURES_3D;
    try {
      const m = buildSolid(k, sc);
      if (m.isEmpty()) return EMPTY_FEATURES_3D;
      const ma = meshArrays(m);
      return extractSharpFeatures3D([{ pos: ma.pos, idx: ma.idx }], 25);
    } catch {
      return EMPTY_FEATURES_3D;
    }
  }, [sc, tool]);
  if (!sc || !kernelNow()) return null;
  const single = ids.length === 1 && !ghostIds.length ? sc.shapes[ids[0]] : undefined;
  const footBox = draw && draw.moved ? { x0: Math.min(draw.a.x, draw.b.x), x1: Math.max(draw.a.x, draw.b.x), z0: Math.min(draw.a.z, draw.b.z), z1: Math.max(draw.a.z, draw.b.z) } : null;
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} visible={false} onPointerDown={(e) => tool === 'shapes' && e.intersections[0]?.object === e.object && startDraw(e, 0)} onClick={(e) => {
          if (suppressFloorClickRef.current) {
            suppressFloorClickRef.current = false;
            return;
          }
          if (e.delta >= 4 || e.intersections[0]?.object !== e.object) return;
          // picking a workplane: the floor puts it back on the floor (milestone 121)
          if (useStore.getState().sculpt.picking) return void useStore.getState().setSculpt({ picking: false, work: null });
          // P2: the floor ends a pick of a second shape, and keeps the first selected
          if (activePartner(useStore.getState())) return void stopPartner();
          if (tool === 'select') {
            if (useStore.getState().sculpt.facePick) return void useStore.getState().setSculpt({ facePick: null });
            useStore.getState().select(null);
          }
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
      {ui.stage === 'shape' && tool === 'select' && !faceMode && anyUnlocked && !!ids.length && !ghostIds.length && !ui.carrying && (
        <ShapeHandles d={d} ids={ids} focusMode={ui.xform} />
      )}
      {ui.stage === 'shape' && ui.carrying && !!ids.length && !ghostIds.length && <CarryLayer ids={ids} />}
      {ui.stage === 'shape' && ui.alignMode && ids.length >= 2 && !ghostIds.length && (
        <AlignOverlay3D d={d} ids={ids} anchor={sel?.kind === 'shape' ? sel.id : ids[ids.length - 1]} />
      )}
      {ui.stage === 'shape' && ui.alignFaces?.first && (
        <mesh position={ui.alignFaces.first.p} renderOrder={22} raycast={() => null}>
          <sphereGeometry args={[2.5, 12, 10]} />
          <meshBasicMaterial color="#2f6feb" depthTest={false} transparent opacity={0.9} />
        </mesh>
      )}
      {ui.dragKind && <TileDrag kind={ui.dragKind} />}
      {ghostIds.length === 1 && <ShapeGhostBar d={d} id={ghostIds[0]} />}
      {ui.stage === 'shape' && <SketchLayer />}
      {ui.stage === 'make' && <OutcomeLayer />}
      {ui.stage === 'shape' && (d.faces || faceHover || facePick) && <OpenFaces d={d} hover={faceHover} selected={facePick?.key ?? null} />}
      {facePick && faceMode && ui.stage === 'shape' && <FaceCard pick={facePick} onClose={() => useStore.getState().setSculpt({ facePick: null })} />}
      {/* U3 item 4: a lid's edges, tapped to hinge it there, while its card is open */}
      {facePick && faceMode && ui.stage === 'shape' && <LidHinges d={d} faceKey={facePick.key} />}
      {ui.work && ui.stage === 'shape' && <WorkplaneMark o={ui.work.o} n={ui.work.n} />}
      {ui.stage === 'shape' && ui.split && sc.shapes[ui.split.id] && <SplitPreview3D d={d} split={ui.split} work={ui.work} />}
      {ui.stage === 'shape' && ui.pattern && <PatternPreview3D d={d} ids={ui.pattern.ids} spec={ui.pattern.spec} />}
      {ui.stage === 'shape' && tool === 'select' && !ghostIds.length && canGroup(d, ids) && ids.some((id) => !sc.shapes[id]?.hole) && ids.some((id) => !!sc.shapes[id]?.hole) && (
        <FloatingHoleCombine d={d} ids={ids} />
      )}
      {ui.stage === 'shape' && <SnapMarks />}
      <MarqueeSelect shown={shown} sc={sc} onMarquee={onMarquee} suppressClickRef={suppressFloorClickRef} />
      <Ruler3DLayer features={rulerFeatures} />
    </>
  );
}

/** Live translucent cutting plane preview for the Split tool (Phase C). */
function SplitPreview3D({ d, split, work }: { d: Design; split: NonNullable<ReturnType<typeof useStore.getState>['sculpt']['split']>; work?: { o: V3; n: V3 } | null }) {
  const sc = d.sculpt;
  const plane = sc ? splitPlaneOf(d, split.id, split.axis, split.offset, work) : null;
  const box = sc ? worldBox(sc, split.id) : null;
  const size = box ? Math.max(80, Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) * 1.4) : 140;
  const q = useMemo(() => {
    if (!plane) return new THREE.Quaternion();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...plane.n).normalize());
  }, [plane?.n[0], plane?.n[1], plane?.n[2]]);
  if (!plane) return null;
  return (
    <group position={plane.o} quaternion={q} raycast={NO_RAYCAST}>
      <mesh renderOrder={15} raycast={NO_RAYCAST}>
        <planeGeometry args={[size, size]} />
        <meshBasicMaterial color="#0ea5a4" transparent opacity={0.28} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Live ghost bounding-box previews for Linear / Grid / Circle pattern copies (Phase C). */
function PatternPreview3D({ d, ids, spec }: { d: Design; ids: string[]; spec: PatternSpec }) {
  const sc = d.sculpt;
  if (!sc) return null;
  const live = ids.filter((id) => sc.shapes[id]);
  if (!live.length) return null;
  const box = unionBox(live.map((id) => worldBox(sc, id)));
  const sz: V3 = box ? [Math.max(4, box.max[0] - box.min[0]), Math.max(4, box.max[1] - box.min[1]), Math.max(4, box.max[2] - box.min[2])] : [30, 30, 30];
  const center = selectionCenter(sc, live);
  const copies = patternCopies(sc, live, spec);
  return (
    <group raycast={NO_RAYCAST}>
      {copies.map((c, idx) => {
        const pos: V3 = [center[0] + c.shift[0], center[1] + c.shift[1], center[2] + c.shift[2]];
        const q = c.rot ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...c.rot.axis), (c.rot.deg * Math.PI) / 180) : new THREE.Quaternion();
        return (
          <mesh key={idx} position={pos} quaternion={q} renderOrder={14} raycast={NO_RAYCAST}>
            <boxGeometry args={sz} />
            <meshBasicMaterial color="#0ea5a4" transparent opacity={0.18} depthWrite={false} />
            <Edges color="#0ea5a4" />
          </mesh>
        );
      })}
    </group>
  );
}

type Rig = { camera: THREE.PerspectiveCamera | THREE.OrthographicCamera; set: (s: { camera: THREE.Camera }) => void; controls: { target: THREE.Vector3; update(): void } | null; invalidate: () => void; size: { width: number; height: number } };

/** The box of some shapes (or of the whole sculpture). */
function boxOf(d: Design, ids: string[] | null): Box3 | null {
  const sc = d.sculpt;
  if (!sc) return null;
  return unionBox((ids ?? sc.order).map((id) => worldBox(sc, id)));
}

/** Move the camera so a box fills the view (keeping the direction it looks from); `fill` is the share of the view's smaller side the box takes. */
function frameBox(rig: Rig, box: Box3 | null, o: { fill: number; dir?: THREE.Vector3; animate?: boolean; targetOverride?: THREE.Vector3 }) {
  const { camera, controls, invalidate, size } = rig;
  const min = box?.min ?? [-100, 0, -100], max = box?.max ?? [100, 60, 100];
  const c = o.targetOverride?.clone() ?? new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  const from = controls?.target ?? new THREE.Vector3();
  const dir = (o.dir ?? camera.position.clone().sub(from)).clone().normalize();
  if (dir.lengthSq() < 1e-9) dir.set(0.55, 0.62, 1).normalize();
  const fwd = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
  if (right.lengthSq() < 1e-9) right.set(1, 0, 0);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd);
  if (camera instanceof THREE.OrthographicCamera) {
    let maxRight = 25, maxUp = 25;
    for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) {
      const v = new THREE.Vector3(x, y, z).sub(c);
      maxRight = Math.max(maxRight, Math.abs(v.dot(right)));
      maxUp = Math.max(maxUp, Math.abs(v.dot(up)));
    }
    const z1 = Math.max(0.05, Math.min((size.width * o.fill) / (2 * maxRight), (size.height * o.fill) / (2 * maxUp)));
    const dist = Math.max(2000, camera.position.distanceTo(from));
    const p1 = c.clone().addScaledVector(dir, dist);
    const p0 = camera.position.clone(), t0 = from.clone(), z0 = camera.zoom;
    const put = (k: number) => {
      camera.position.lerpVectors(p0, p1, k);
      camera.zoom = z0 + (z1 - z0) * k;
      camera.updateProjectionMatrix();
      if (controls) {
        controls.target.lerpVectors(t0, c, k);
        controls.update();
      } else camera.lookAt(c);
      invalidate();
    };
    if (!o.animate) return put(1);
    glide(220, put);
    return;
  }
  // the distance at which every corner of the box is inside `fill` of the view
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
/** Whether every corner of a box is on screen, `margin` pixels inside the view's edges. */
function boxInView(rig: Rig, box: Box3, margin: number): boolean {
  const { camera, size } = rig;
  camera.updateMatrixWorld();
  const mx = (2 * margin) / Math.max(1, size.width), my = (2 * margin) / Math.max(1, size.height);
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    if (v.z > 1 || Math.abs(v.x) > 1 - mx || Math.abs(v.y) > 1 - my) return false;
  }
  return true;
}

function screenSpan(rig: Rig, box: Box3): number {
  const c = new THREE.Vector3((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
  return Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / mmPerPx(rig.camera, rig.size.height, c);
}

/**
 * The camera: frames the sculpture when the design opens, frames the selection
 * (or everything) on the Frame button, and, while Follow is on, turns to what
 * was just selected when it is partly off screen: it becomes the point the view
 * orbits, and the view moves in when it is too small to work on (or out when it
 * does not fit). A selection already in view at a workable size leaves the view still.
 */
function FitRig({ signal }: { signal: number }) {
  const three = useThree() as unknown as Rig;
  const rig = useRef(three);
  rig.current = three;
  const ready = !!three.controls;
  const follow = useStore((s) => s.viewPrefs.follow !== false);
  const stage = useStore((s) => s.sculpt.stage);
  const ortho = useStore((s) => !!s.sculpt.ortho);
  const lookPlane = useStore((s) => s.sculpt.lookPlane ?? 0);
  const selKey = useStore((s) => selectedShapeIds(s.selection).join(','));
  const first = useRef(true);
  const firstOrtho = useRef(true);
  useEffect(() => {
    if (firstOrtho.current) {
      firstOrtho.current = false;
      if (!ortho) return;
    }
    const r = rig.current;
    const cam = r.camera;
    const target = r.controls?.target ?? new THREE.Vector3();
    const dir = new THREE.Vector3().subVectors(cam.position, target).normalize();
    const fov = 45;
    const tanH = Math.tan((fov * Math.PI) / 360);
    if (ortho && cam instanceof THREE.PerspectiveCamera) {
      const dist = cam.position.distanceTo(target);
      const visH = 2 * dist * tanH;
      const c = new THREE.OrthographicCamera(-r.size.width / 2, r.size.width / 2, r.size.height / 2, -r.size.height / 2, -20000, 20000);
      c.position.copy(target).addScaledVector(dir, Math.max(dist, 2000));
      c.quaternion.copy(cam.quaternion);
      c.up.copy(cam.up);
      c.zoom = r.size.height / Math.max(1e-3, visH);
      c.updateProjectionMatrix();
      r.set({ camera: c });
    } else if (!ortho && cam instanceof THREE.OrthographicCamera) {
      const visH = r.size.height / Math.max(1e-3, cam.zoom);
      const dist = visH / (2 * tanH);
      const c = new THREE.PerspectiveCamera(fov, r.size.width / Math.max(1, r.size.height), 1, 20000);
      c.position.copy(target).addScaledVector(dir, dist);
      c.quaternion.copy(cam.quaternion);
      c.up.copy(cam.up);
      c.updateProjectionMatrix();
      r.set({ camera: c });
    }
  }, [ortho]);
  useEffect(() => {
    if (!ready || lookPlane <= 0) return;
    const st = useStore.getState();
    const w = st.sculpt.work;
    const n: V3 = w?.n ?? [0, 1, 0];
    const dir = new THREE.Vector3(n[0], n[1], n[2] + (Math.hypot(n[0], n[2]) < 1e-4 ? 1e-4 : 0)).normalize();
    const ids = selectedShapeIds(st.selection);
    const box = boxOf(st.design, ids.length ? ids : null);
    frameBox(rig.current, box, {
      fill: 0.65,
      dir,
      animate: true,
      ...(w ? { targetOverride: new THREE.Vector3(...w.o) } : {}),
    });
  }, [lookPlane, ready]);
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
    // already on screen and not tiny: the view stays still, so the next shape clicked is where it was (a view that
    // moved in on each pick made picking a second shape a chase, and hid it under the card). Frame (Home) still
    // brings the selection to the middle and fills the view with it.
    if (span >= 60 && span <= room * 0.9 && boxInView(r, box, 24)) return;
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

const EMPTY_CLIP: THREE.Plane[] = [];

/** Applies Three.js renderer clipping plane for Section View and draws an unclipped visual guide plane. */
function SectionRig() {
  const { gl, invalidate } = useThree();
  const section = useStore((s) => s.sculpt.section);
  useEffect(() => {
    gl.localClippingEnabled = true;
    if (!section) {
      gl.clippingPlanes = [];
      invalidate();
      return;
    }
    const { normal, constant } = sectionPlaneValues(section);
    gl.clippingPlanes = [new THREE.Plane(new THREE.Vector3(...normal), constant)];
    invalidate();
    return () => {
      gl.clippingPlanes = [];
    };
  }, [gl, invalidate, section?.axis, section?.pos, section?.flip]);

  if (!section) return null;
  const pos: V3 =
    section.axis === 'x' ? [section.pos, 0, 0]
      : section.axis === 'y' ? [0, section.pos, 0]
        : [0, 0, section.pos];
  const rot: V3 =
    section.axis === 'x' ? [0, Math.PI / 2, 0]
      : section.axis === 'y' ? [Math.PI / 2, 0, 0]
        : [0, 0, 0];
  return (
    <mesh position={pos} rotation={rot} renderOrder={18} raycast={NO_RAYCAST}>
      <planeGeometry args={[280, 280]} />
      <meshBasicMaterial color="#0ea5a4" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} clippingPlanes={EMPTY_CLIP} />
    </mesh>
  );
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
  const rtl = useStore((s) => s.lang === 'he');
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
  const seeThrough = useStore((s) => !!s.viewPrefs.seeThrough);
  const ortho = useStore((s) => !!s.sculpt.ortho);
  const localAxes = useStore((s) => !!s.sculpt.localAxes);
  const section = useStore((s) => s.sculpt.section ?? null);
  const design = useStore((s) => s.design);
  const secLimits = useMemo(
    () => (section ? sectionBounds(ready ? boxOf(design, null) : null, section.axis) : null),
    [section?.axis, design, ready],
  );
  const toggleSection = () => {
    const st = useStore.getState();
    if (st.sculpt.section) {
      st.setSculpt({ section: null });
      return;
    }
    const b = sectionBounds(ready ? boxOf(st.design, null) : null, 'y');
    st.setSculpt({ section: { axis: 'y', pos: b.mid, flip: false } });
  };
  const setSectionAxis = (ax: SectionAxis) => {
    const st = useStore.getState();
    const b = sectionBounds(ready ? boxOf(st.design, null) : null, ax);
    st.setSculpt({ section: { axis: ax, pos: b.mid, flip: !!st.sculpt.section?.flip } });
  };
  const carrying = useStore((s) => !!s.sculpt.carrying);
  const alignFacesState = useStore((s) => s.sculpt.alignFaces);
  const alignMode = useStore((s) => !!s.sculpt.alignMode);
  const hasSel = useStore((s) => selectedShapeIds(s.selection).length > 0 && s.sculpt.stage === 'shape');
  const xform = useStore((s) => s.sculpt.xform);
  const nSel = useStore((s) => selectedShapeIds(s.selection).length);
  const [viewSettingsOpen, setViewSettingsOpen] = useState(false);
  const viewDockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!viewSettingsOpen) return;
    const close = (e: PointerEvent) => {
      if (!viewDockRef.current?.contains(e.target as Node)) setViewSettingsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewSettingsOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [viewSettingsOpen]);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState>(null);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const ctxPress = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const touchTimer = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const clearTouch = () => {
    if (touchTimer.current !== null) {
      window.clearTimeout(touchTimer.current);
      touchTimer.current = null;
    }
    touchStart.current = null;
  };
  useEffect(() => () => clearTouch(), []);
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
  const faceMode = useStore((s) => !!s.sculpt.faceMode);
  const copy = useStore(copyState);
  // the move hint names the card's *Combine with another shape*, shown only when there is another shape to combine with (S1)
  const combinable = useStore((s) => {
    const sc = s.design.sculpt;
    const ids = selectedShapeIds(s.selection);
    if (!sc || ids.length !== 1 || sc.shapes[ids[0]]?.hole) return false;
    return sc.order.length + (parentOf(sc, ids[0]) ? 1 : 0) > 1;
  });
  const mixedHoleSel = useStore((s) => {
    const sc = s.design.sculpt;
    const ids = selectedShapeIds(s.selection);
    if (!sc || ids.length < 2) return false;
    return ids.some((id) => sc.shapes[id] && !sc.shapes[id].hole) && ids.some((id) => sc.shapes[id] && !!sc.shapes[id].hole);
  });
  const hint = faceMode && stage === 'shape' ? 'face.editBanner' : carrying ? 'sculpt.carryHint' : alignFacesState ? (alignFacesState.first ? 'sculpt.alignFacesSecond' : 'sculpt.alignFacesFirst') : alignMode ? 'sculpt.align3dHint' : prot ? 'sculpt.protractor' : picking ? 'sculpt.workplane' : ghost ? 'sculpt.hint.ghost' : tool === 'shapes' ? (magnet ? 'sculpt.hint.magnet' : 'sculpt.hint.shapes') : tool === 'sketch' ? 'sketch.hint.draw' : tool === 'radius' ? 'radius.hint' : stage === 'make' ? 'make.hint' : empty ? 'sculpt.empty' : copy ? (copy === 'ready' ? 'sculpt.hint.copyAgain' : 'sculpt.hint.copyNew') : nSel > 1 ? (mixedHoleSel ? 'sculpt.hint.multiHole' : 'sculpt.hint.multi') : nSel === 1 ? (xform === 'move' && !combinable ? 'sculpt.hint.moveOnly' : (`sculpt.hint.${xform}` as const)) : 'sculpt.hint.select';
  return (
    <div
      className="view3d sculpt-view"
      dir="ltr"
      data-testid="sculpt-view"
      onPointerDown={(e) => {
        if (e.button === 2) ctxPress.current = { x: e.clientX, y: e.clientY, moved: false };
        if (e.pointerType === 'touch' && e.button === 0 && stage === 'shape') {
          clearTouch();
          const x = e.clientX, y = e.clientY;
          touchStart.current = { x, y };
          touchTimer.current = window.setTimeout(() => {
            touchTimer.current = null;
            if (selectedShapeIds(useStore.getState().selection).length > 0) setCtxMenu({ x, y });
          }, 550);
        }
      }}
      onPointerMove={(e) => {
        if (ctxPress.current && Math.hypot(e.clientX - ctxPress.current.x, e.clientY - ctxPress.current.y) > 4) ctxPress.current.moved = true;
        if (touchStart.current && Math.hypot(e.clientX - touchStart.current.x, e.clientY - touchStart.current.y) > 8) clearTouch();
      }}
      onPointerUp={clearTouch}
      onPointerCancel={clearTouch}
      onContextMenu={(e) => {
        if (stage !== 'shape') return;
        e.preventDefault();
        const p = ctxPress.current;
        ctxPress.current = null;
        if (!p || !p.moved) {
          if (selectedShapeIds(useStore.getState().selection).length > 0) setCtxMenu({ x: e.clientX, y: e.clientY });
        }
      }}
    >
      <Canvas frameloop="demand" camera={{ position: [0, 260, 330], fov: 45, near: 1, far: 20000 }} dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }} className={`tool-${tool}`}>
        <color attach="background" args={[STAGE.bg]} />
        <hemisphereLight args={['#ffffff', '#cfd6e0', 1.35]} />
        <directionalLight position={[300, 600, 400]} intensity={1.5} />
        <directionalLight position={[-400, 250, -300]} intensity={0.45} />
        <Grid position={[0, -0.08, 0]} args={[2, 2]} cellSize={10} cellThickness={0.6} cellColor={STAGE.gridMinor} sectionSize={50} sectionThickness={1} sectionColor={STAGE.gridMajor} fadeDistance={2600} fadeStrength={1.4} infiniteGrid raycast={() => null} />
        <OverlayContext.Provider value={overlay}>{ready && <SculptScene onMarquee={setMarquee} />}</OverlayContext.Provider>
        <OrbitControls makeDefault enableDamping={false} />
        <GizmoHelper alignment={rtl ? 'bottom-left' : 'bottom-right'} margin={[82, 112]} renderPriority={1}>
          <GizmoViewcube
            faces={[t('cube.right'), t('cube.left'), t('cube.top'), t('cube.bottom'), t('cube.front'), t('cube.back')]}
            font='600 26px "Rubik UI", system-ui, sans-serif'
            color="#ffffff"
            hoverColor="#bdeee8"
            textColor="#334155"
            strokeColor="#94a3b8"
            opacity={1}
          />
        </GizmoHelper>
        {ready && <FitRig signal={fit} />}
        <SectionRig />
        <Invalidate />
        <ProjectHook />
      </Canvas>
      <div className="stage-overlay" ref={overlay} />
      {marquee && (
        <div
          className="sculpt-marquee"
          data-testid="sculpt-marquee"
          style={{
            left: Math.min(marquee.x0, marquee.x1),
            top: Math.min(marquee.y0, marquee.y1),
            width: Math.abs(marquee.x1 - marquee.x0),
            height: Math.abs(marquee.y1 - marquee.y0),
          }}
        />
      )}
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
      {stage === 'shape' && faceMode && (
        <div className="card face-pick-banner" dir="auto" role="status" data-testid="face-pick-banner">
          <span>{t('face.editBanner')}</span>
          <button type="button" className="ghost" onClick={() => useStore.getState().setSculpt({ faceMode: false, facePick: null })} data-testid="face-pick-cancel">
            {t('outline.done')}
          </button>
        </div>
      )}
      {stage === 'make' && <OutcomeBar />}
      {/* the empty workbench's one first action (ONE_FRAME_PLAN.md U5) */}
      {ready && empty && stage === 'shape' && tool === 'select' && !focus && !tour && <FirstShapeCard />}
      <div className="view-dock" dir="auto" ref={viewDockRef}>
        <div className="view-stack">
          <div className="cube-slot" aria-hidden />
          <div className="cluster">
            <button className={ortho ? 'on' : ''} aria-pressed={ortho} onClick={toggleSculptOrtho} title={`${t(ortho ? 'view.ortho' : 'view.persp')} (O)`} aria-label={t(ortho ? 'view.ortho' : 'view.persp')} data-testid="sculpt-toggle-ortho">
              <Icon name={ortho ? 'ortho' : 'persp'} />
            </button>
            {stage === 'shape' && (
              <button className={seeThrough ? 'on' : ''} aria-pressed={seeThrough} onClick={toggleSeeThrough} title={`${t('sculpt.seeThrough')} (T)`} aria-label={t('sculpt.seeThrough')} data-testid="sculpt-see-through">
                <Icon name="seeThrough" />
              </button>
            )}
            <button
              className={viewSettingsOpen ? 'on' : ''}
              aria-pressed={viewSettingsOpen}
              aria-expanded={viewSettingsOpen}
              onClick={() => setViewSettingsOpen((v) => !v)}
              title={t('viewset.title')}
              aria-label={t('viewset.title')}
              data-testid="sculpt-view-settings"
            >
              <Icon name="settings" />
              {(localAxes || !!section || !follow || colours) && <span className="dot-active" aria-hidden />}
            </button>
            <button className="frame-btn" onClick={() => setFit((f) => f + 1)} title={`${t(hasSel ? 'view.frameSel' : 'view.frameAll')} (Home)`} data-testid="fit-view">
              <Icon name="fit" /> <span className="frame-word">{t('view.frame')}</span>
            </button>
          </div>
        </div>
        {viewSettingsOpen && (
          <div className="popover sculpt-view-popover" role="dialog" aria-label={t('viewset.title')} data-testid="sculpt-view-settings-popover">
            <h4>{t('viewset.title')}</h4>
            {stage === 'shape' && (
              <>
                <button type="button" className="pop-row" onClick={lookAtWorkplane} title={`${t('sculpt.lookPlane')} (Shift+W)`} data-testid="sculpt-look-plane">
                  <Icon name="grid" size={16} />
                  <span>{t('sculpt.lookPlane')}</span>
                </button>
                <label className="check">
                  <input type="checkbox" checked={localAxes} onChange={toggleLocalAxes} data-testid="sculpt-local-axes" />
                  <span>{t('sculpt.localAxes')}</span>
                </label>
              </>
            )}
            <label className="check">
              <input type="checkbox" checked={!!section} onChange={toggleSection} data-testid="sculpt-section-toggle" />
              <span>{t('section.toggle')}</span>
            </label>
            <label className="check" title={t('view.followHelp')}>
              <input type="checkbox" checked={follow} onChange={() => useStore.getState().setPrefs({ follow: !follow })} data-testid="follow-view" />
              <span>{t('view.follow')}</span>
            </label>
            <label className="check" title={t('view.coloursHelp')}>
              <input type="checkbox" checked={colours} onChange={() => useStore.getState().setPrefs({ shapeColours: !colours })} data-testid="shape-colours" />
              <span>{t('view.colours')}</span>
            </label>
          </div>
        )}
      </div>
      {tool !== 'ruler' && (
        <div className="view-hint" dir="auto" data-testid="sculpt-hint">
          {partner ? t(partner.mode === 'cut' ? 'sculpt.hint.pickCut' : 'sculpt.hint.pickPartner', { name: partnerName }) : prot?.read ? t('sculpt.protractorRead', { deg: Math.round(prot.read.deg), joint: t(`make.step.${prot.read.kind === 'tabslot' ? 'tabs' : prot.read.kind === 'finger' ? 'fingers' : prot.read.kind === 'lock' ? 'lock' : prot.read.kind === 'butt' ? 'butt' : 'glue'}`) }) : t(hint as 'sculpt.empty')}
        </div>
      )}
      <Ruler3DHud />
      {section && secLimits && (
        <div className="card section-bar" dir="auto" data-testid="section-bar">
          <div className="section-axes" role="group" aria-label={t('section.axis')}>
            {(['x', 'y', 'z'] as const).map((ax) => (
              <button
                key={ax}
                type="button"
                className={section.axis === ax ? 'on' : 'ghost'}
                aria-pressed={section.axis === ax}
                onClick={() => setSectionAxis(ax)}
                data-testid={`section-axis-${ax}`}
              >
                {ax.toUpperCase()}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={secLimits.min}
            max={secLimits.max}
            step={0.5}
            value={section.pos}
            onChange={(e) => useStore.getState().setSculpt({ section: { ...section, pos: Number(e.target.value) } })}
            aria-label={t('section.pos')}
            data-testid="section-slider"
          />
          <span className="section-val" dir="ltr">{fmtNum(Math.round(section.pos * 10) / 10)} {t('unit.mm')}</span>
          <button
            type="button"
            className={section.flip ? 'on' : 'ghost'}
            aria-pressed={!!section.flip}
            onClick={() => useStore.getState().setSculpt({ section: { ...section, flip: !section.flip } })}
            data-testid="section-flip"
          >
            {t('section.flip')}
          </button>
          <button
            type="button"
            className="ghost icon-btn"
            onClick={() => useStore.getState().setSculpt({ section: null })}
            aria-label={t('section.close')}
            title={t('section.close')}
            data-testid="section-close"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
      <SculptContextMenu menu={ctxMenu} onClose={() => setCtxMenu(null)} onFrame={() => setFit((f) => f + 1)} />
    </div>
  );
}

export type { Shape3 };
