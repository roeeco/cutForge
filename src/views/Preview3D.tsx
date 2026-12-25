// A design on the editor's stage, read only (the sentence's picture): the same boards, flaps, bends and bands, light,
// floor and grid as the 3D view, with an orthographic camera that starts isometric and always looks at the design's
// middle. The viewer can only turn it (drag); a double click turns it back. A new design (a changed word) is framed
// again from the angle it was turned to.
import { Component, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { Design } from '../model/types';
import { STAGE } from './palette';
import { GroundShadow, StageLights, STAGE_TONE, gridKeepsNoDepth } from './stageLook';
import { foldDisplay } from './foldView';
import { applyLidPoses } from './lidPose';
import { openWrapOnStage, shownBox } from './pose';
import { allFoldOvers } from '../model/foldover';
import { FoldOverObject } from './foldOver3d';
import { BandObject } from './bandMesh';
import { Flaps, FoldFillets, PanelObject } from './View3D';
import { computeFoldPullbacks } from './foldFillet';
import { pillowOf } from './bowMesh';
import { BowObject } from './bow3d';
import { openBases } from '../model/place';
import { StageLit } from '../easy/features';
import { applyMotionPose } from './motionPose';
import { MechanismPins } from './mechanismPins';

const IDM = new THREE.Matrix4();
const NOOP = () => {};
const NO_SHUT: Record<string, boolean> = {};
const ISO = new THREE.Vector3(1, 1, 1).normalize();

/** Boards drawn away from their place, by id (mm): a joint's picture lifts its wall off, so its teeth and slots are seen. */
export type Apart = Record<string, readonly [number, number, number]>;

function Model({ d, apart, trial }: { d: Design; apart?: Apart; trial?: Record<string, number> }) {
  // as the stage shows a design at rest: folds closed, lids beside their box or opened back, a wrap's lid open
  const display = useMemo(() => {
    const r = foldDisplay(d, 1);
    applyLidPoses(d, r, { shut: NO_SHUT, selected: [], foldT: 1, assembling: false });
    openWrapOnStage(d, r, { shut: NO_SHUT, selected: [], foldT: 1 });
    for (const [id, v] of Object.entries(apart ?? {})) r.xf.set(id, new THREE.Matrix4().makeTranslation(...v).multiply(r.xf.get(id) ?? IDM));
    if (trial) applyMotionPose(d, r.xf, trial);
    return r;
  }, [d, apart, trial]);
  const foldData = useMemo(() => computeFoldPullbacks(d), [d]);
  const foldOvers = useMemo(() => allFoldOvers(d), [d]);
  // a pillow pack bowed open (L13), in place of its two boards and their flaps
  const pillow = useMemo(() => pillowOf(d), [d]);
  const bowIds = useMemo(() => (pillow ? pillow.boards.map((b) => b.id) : []), [pillow]);
  const hiddenSet = useMemo(() => new Set(bowIds), [bowIds]);
  // (a carton's open base is a guide, not a board; its folds get no fillet (foldFillet skips them), its closing flaps do)
  const guides = useMemo(() => openBases(d), [d]);
  // the phone's lit boards (StageLit), and the rest faded
  const lit = useContext(StageLit);
  return (
    <>
      <MechanismPins d={d} xf={display.xf} />
      {pillow && <BowObject d={d} pl={pillow} xf={display.xf} k={1} />}
      {d.order.map((id, index) => {
        const p = d.panels[id];
        if (!p || bowIds.includes(id) || guides.has(id)) return null;
        return (
          <PanelObject
            key={id}
            d={d}
            p={p}
            index={index}
            m={display.xf.get(id) ?? IDM}
            extraNotches={foldData.extraNotches.get(id)}
            skipSegments={foldData.skipSegments.get(id)}
            selected={false}
            emphasis={lit ? (lit.has(id) ? 1 : -1) : 0}
            hover={false}
            outlines
            showEdges={false}
            edges={false}
            selDetails={[]}
            selEdge={null}
            tool="view"
            folded={false}
            onPanelDown={NOOP}
            onDetailDown={() => NOOP}
            onDouble={NOOP}
            inert
          />
        );
      })}
      <Flaps d={d} xf={display.xf} foldT={1} shut={NO_SHUT} selected="" hidden={bowIds.join(',')} outlines />
      {foldOvers.map((fo) => (
        <FoldOverObject key={fo.f.id} d={d} p={d.panels[fo.panelId]} g={fo.g} m={display.xf.get(fo.panelId) ?? IDM} foldT={1} index={d.order.indexOf(fo.panelId)} />
      ))}
      <FoldFillets d={d} xf={display.xf} foldT={1} shut={NO_SHUT} selected="" pullbacks={foldData} hidden={hiddenSet} outlines />
      {display.bands.map((s) => (
        <BandObject key={s.band.id} s={s} d={d} m={s.pre ? (display.xf.get(s.band.parent) ?? IDM).clone().multiply(s.pre) : (display.xf.get(s.band.parent) ?? IDM)} index={d.order.indexOf(s.band.parent)} outlines />
      ))}
    </>
  );
}

type Controls = { target: THREE.Vector3; update(): void; addEventListener(t: string, f: () => void): void; removeEventListener(t: string, f: () => void): void } | null;

/** Frames the design: the camera on its middle, the whole of it in view from any angle it is turned to. */
function Rig({ box, home, tight = false, view }: { box: THREE.Box3; home: number; /** Framed to the box as seen, not its turning sphere (a still picture). */ tight?: boolean; view?: readonly [number, number, number] }) {
  const { camera, size, controls, invalidate } = useThree() as unknown as { camera: THREE.OrthographicCamera; size: { width: number; height: number }; controls: Controls; invalidate: () => void };
  const dir = useRef(ISO.clone());
  const frame = () => {
    if (view) dir.current.set(...view).normalize();
    const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
    // the bounding sphere, so turning it never takes a corner out of the picture
    const radius = box.isEmpty() ? 100 : Math.max(20, box.getSize(new THREE.Vector3()).length() / 2);
    controls?.target.copy(center);
    camera.position.copy(center).addScaledVector(dir.current, 1000 + radius * 2);
    camera.zoom = Math.min(size.width, size.height) / (radius * 2.05);
    camera.lookAt(center);
    if (tight && !box.isEmpty()) {
      // the box's corners as the camera sees them: centred on them, filling the picture with a small margin
      camera.updateMatrixWorld();
      const inv = camera.matrixWorldInverse;
      const lo = new THREE.Vector2(Infinity, Infinity), hi = new THREE.Vector2(-Infinity, -Infinity);
      for (let i = 0; i < 8; i++) {
        const q = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
        lo.min(new THREE.Vector2(q.x, q.y));
        hi.max(new THREE.Vector2(q.x, q.y));
      }
      const mid = new THREE.Vector3((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0);
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const shift = right.multiplyScalar(mid.x).add(up.multiplyScalar(mid.y));
      camera.position.add(shift);
      controls?.target.copy(center).add(shift);
      camera.zoom = Math.min(size.width / ((hi.x - lo.x) * 1.12), size.height / ((hi.y - lo.y) * 1.16));
    }
    camera.updateProjectionMatrix();
    controls?.update();
    invalidate();
  };
  // keep the angle it was turned to
  useEffect(() => {
    if (!controls) return;
    const keep = () => dir.current.subVectors(camera.position, controls.target).normalize();
    controls.addEventListener('change', keep);
    return () => controls.removeEventListener('change', keep);
  }, [controls, camera]);
  useEffect(frame, [box, size.width, size.height, controls, camera, view?.join()]);
  // back to isometric
  useEffect(() => {
    if (!home) return;
    dir.current.copy(ISO);
    frame();
  }, [home]);
  return null;
}

/** The welcome screen draws the old picture where there is no WebGL. */
class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * `zoom`: two fingers (or the wheel) zoom, and a double tap goes back to the usual view as a double click does (the
 * phone's stage, PHONE_SENTENCE_PLAN.md §2.5). `dpr`: the most pixels per CSS pixel it draws (a phone's is capped).
 * `home`: a number that, when it changes, turns the view back too (the stage's own button).
 */
export function Preview3D({ design, fallback, zoom = false, dpr = 2, home: homeAsk = 0, bare = false, view, shadow = 1, apart, trial }: { design: Design | null; fallback?: ReactNode; zoom?: boolean; dpr?: number; home?: number; /** No floor grid and a see-through background, its shadow kept (the presets' pictures, `src/dev/PresetShots.tsx`). */ bare?: boolean; /** Bare only: how dark the floor's soft shadow is (0: none; lighter pictures). */ shadow?: number; /** Bare only: the way the camera looks from, towards the design (from under the floor too, its shadow then left out: a carton's bottom). */ view?: readonly [number, number, number]; /** Bare only: boards drawn away from their place. */ apart?: Apart; /** Moving boards shown part way along (a movement's picture). */ trial?: Record<string, number> }) {
  const under = bare && !!view && view[1] < 0;
  const box = useMemo(() => {
    const b = design ? shownBox(design) : new THREE.Box3();
    // (the pictures' boards are only ever lifted: room above is all they need)
    for (const v of Object.values(apart ?? {})) b.max.y += Math.max(0, v[1]);
    return b;
  }, [design, apart]);
  const [home, setHome] = useState(0);
  const lastTap = useRef(0);
  useEffect(() => {
    if (homeAsk) setHome((h) => h + 1);
  }, [homeAsk]);
  return (
    <Fallback fallback={fallback ?? null}>
      <Canvas
        className="preview3d"
        onDoubleClick={() => setHome((h) => h + 1)}
        onPointerUp={(e) => {
          // a double tap (touch has no double click)
          if (e.pointerType !== 'touch') return;
          const now = performance.now();
          if (now - lastTap.current < 320) setHome((h) => h + 1);
          lastTap.current = now;
        }}
        orthographic
        shadows
        frameloop="demand"
        camera={{ position: ISO.clone().multiplyScalar(1200).toArray(), zoom: 1, near: 1, far: 40000 }}
        dpr={[1, dpr]}
        gl={{ antialias: true, preserveDrawingBuffer: true, alpha: bare, ...STAGE_TONE }}
        fallback={fallback}
        data-testid="preview3d"
      >
        {!bare && <color attach="background" args={[STAGE.bg]} />}
        <StageLights shadows />
        {!bare && <Grid
          position={[0, -0.08, 0]}
          args={[2, 2]}
          cellSize={10}
          cellThickness={0.6}
          cellColor={STAGE.gridMinor}
          sectionSize={50}
          sectionThickness={1}
          sectionColor={STAGE.gridMajor}
          fadeDistance={2600}
          fadeStrength={1.4}
          infiniteGrid
          raycast={() => null}
          ref={gridKeepsNoDepth}
        />}
        {!under && (!bare || shadow > 0) && <GroundShadow strength={bare ? shadow : 1} />}
        {/* seen from below, a light from below as well (the stage's own all come from above) */}
        {under && <directionalLight position={[360, -520, 420]} intensity={0.55 * Math.PI} />}
        {design && <Model d={design} apart={apart} trial={trial} />}
        {/* turned like a turntable: from above down to level with the floor, never from under it */}
        <OrbitControls makeDefault enableDamping={false} enablePan={false} enableZoom={zoom} minZoom={0.05} maxZoom={60} minPolarAngle={0.05} maxPolarAngle={under ? Math.PI - 0.02 : Math.PI / 2 - 0.02} />
        <Rig box={box} home={home} tight={bare} view={bare ? view : undefined} />
      </Canvas>
    </Fallback>
  );
}
