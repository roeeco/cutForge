import { cutsText } from '../ui/ThroughBoards';
import { DropGlow, PanelPrints } from './prints3d';
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, createPortal, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Edges, GizmoHelper, Grid } from '@react-three/drei';
import { CubeOrtho, StageOrbit, ViewCube } from './viewCube';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { boardSel, boxAround, boxesFirst, boxSelected, detailSel, gridSnap, growKind, isolationHides, noSmartSnap, selectedDetailIds, selectedPanelIds, selectPrint, uiDir, useStore, useT, type GrowOptions, type Quality } from '../store/store';
import { isImageFile } from '../io/images';
import { insertPicture } from '../ui/insertPicture';
import { netMirror } from '../model/prints';
import { tellUser } from '../ui/AppDialog';
import type { Connection, Content, Design, Detail, Flap3d, FollowLock, Frame, LineType, Notch, P2, Panel, V3, WallSketch } from '../model/types';
import type { MsgKey } from '../i18n';
import { addTray, leanBlocked, movePlaced, rotatePlaced, setPlacedTurn, trayFlatInfo, addText, edgeConnection, MIN_PANEL, addRootPanel, addDetail, findDetail, newId, updateDetail, movePanel, parentConnection, setPanelSize, seatingOf, defaultOffset, setConnection, rotateDetails, rotatePanel, setDividerOffset, planDividerFor, addDividerFor, wallPicks, flipPlacedSide, withSeam, setEndingHinge, setEndingLength } from '../model/ops';
import { subtreePanels } from '../model/mate';
import { checkHinge, fromHinge, hingeOf } from '../model/hinge';
import { hingeText, shownDeg } from '../ui/AngleDial';
import { inwardWorld, ownerOf, tabLocks } from '../model/seams';
import { edgeLength, edgeLocal, frameNormal, growFrame, matDir, toLocal, toWorld } from '../model/frame';
import { detailBBox, detailContour, detailContours, detailCorners } from '../model/geometry';
import { edgeFeatures } from '../model/edgeFeatures';
import { snapBox, snapContext, snapFloor, snapPoint, type Guide } from '../model/snap';
import { SNAP_PX, type Vec2 } from '../geom/types';
import { v3add, v3cross, v3dot, v3len, v3mul, v3norm, v3sub } from '../geom/v3';
import { contourLinePoints, contourShapeGeometry, faceSlits, faceZ, slabOutline, flapGeometry, flapOutline, frameMatrix, panelGeometry, panelShape, shapeGeometry, shapeKey } from './three-geom';
import { fmtNum, translate } from '../i18n';
import { STAGE, partColors, stageColors, type StageRole } from './palette';
import { GroundShadow, StageLights, STAGE_TONE, gridKeepsNoDepth, groundShaded, hideNotSolid, notSolid } from './stageLook';
import { partRoles } from '../model/names';
import { BandObject } from './bandMesh';
import { bandOf, bandPose, bandWorld } from '../model/bands';
import { connKindKey, cornerKindShort, jointWhy, slitCorner } from '../ui/connLabel';
import { matOf, tOf } from '../model/materials';
import { MaterialLegend } from '../ui/MaterialLegend';
import { flapMatrix, foldDisplay, type Bend } from './foldView';
import { applyMotionPose, trialBoards } from './motionPose';
import { useMatePick } from '../store/matePick';
import { applyMatePreview, MatePickMarkers, pickEdge, pickHole, pickOnBoard } from './matePick3d';
import { MechanismPins } from './mechanismPins';
import { beginMotionTry, dragMotion, MotionHandles, type MotionTry } from './motionStage';
import { motionOf, moveKindOf } from '../model/moving';
import { slotFit } from '../model/motion';
import { endingHandles, type EndingHandle, type LocalPt } from '../model/endingHandles';
import { applyLidPoses } from './lidPose';
import { clippedLine } from '../model/lines';
import { panelCellGrid } from '../model/cellGrid';
import { AngleArc, Dimension, DimLine, Gizmo, type GizmoMode, MeshEdges, OverlayContext, PushPull, type PushDrag, ScreenSized, StageHtml, closestOnLine, mmPerPx, priorityRaycast, useGrazing, useTowardCamera, useHandleDrag, useRayFromScreen } from './widgets';
import { HingeHoop, type Avoid } from './HingeHoop';
import { Icon } from '../ui/icons';
import { JointTiles } from '../ui/JointMenu';
import { pinAxis } from '../model/pinJoint';
import { SeeThroughButton } from '../ui/SeeThroughButton';
import { FoldSlider } from '../ui/Inspector';
import { netGroups, netOverlaps } from '../model/pieces';
import { boardFree, snapLineEnd, ConfirmBar, FaceHover, PanelGhostView, PendingBar, confirmPanelGhost, dividerGhost, faceAt, ghostPlace, hostFace, snapGhostPoint } from './panelTool';
import { FirstBoardBar, FirstBoardCard, useFirstBoardStage } from './FirstBoard';
import { chooseEdge } from '../ui/GrowEntry';
import { editSketch } from '../ui/PartTools';
import { standingSide } from './board';
import { faceTargets, snapOnFace, type FaceTargets } from '../model/snap';
import { commonPlane } from '../model/arrange';
import { boxBaseOf, splitAt } from '../easy/dividerTools';
import { DivideBox, SplitHover } from './divideTool';
import { ownOutline } from '../model/outline';
import { FLOOR_FRAME, faceOut, hostFrame, liesLevel, openBases, placeFrame } from '../model/place';
import { edgeLabel, panelLabel } from '../model/names';
import { gestureHint } from './gestureHint';
import { Segmented } from '../ui/NumField';
import { FACE, findEdge, isCurveKey, panelEdges, segDir, segInward, segLength, type EdgeSeg } from '../model/edges';
import { dividerAxes, dividerRow, snapDividerLine, snapDividerOffset } from '../model/dividers';
import { angleTargets, edgeFreeSpans, edgeHasRoom, heightTargets, snapTo, spanFrame, spanTargets } from '../model/adapt';
import { closeAsGo, doGrow, effectiveGrow, growAddKey, growConfirm, growOverlap, growResult, ownGrowKind } from './ghost';
import { followPreview } from './follow';
import { sketchRing, wallCorners } from '../model/edges';
import { closedAt, handlePlane, OutlineHandles, PolygonTool, PolygonToolCard, type PolyToolHandle } from './polyTool';
import { boxCardOf, MIN_EDGE, trayOf, wallHeight } from '../model/trays';
import { statedField } from '../ui/BoxSizeUI';
import { allowedKinds, newTrayKinds } from '../model/jointDefaults';
import { isOutlineShape } from '../model/outline';
import { allFoldOvers } from '../model/foldover';
import { FoldOverObject } from './foldOver3d';
import { panelsCutBy, removedByCut, throughHits, type ThroughHit } from '../model/through';
import polygonClipping from 'polygon-clipping';
import { polygonContour } from '../geom/vec';
import { clampToRanges, EDGE_GAP_PX, EDGE_MIN_HIT_PX, edgeGaps, edgeHitRanges, pushPullAnchors } from './edgeGaps';
import { pullHeight, resizableFromAnySide, resizeFrom, resizeSides, sizeLanding, type ResizeSide } from '../model/resize';
import { LandingMarks, planeSegs, showLanding } from './LandingMarks';
import { jobNow, jobsOf, type Job } from '../ui/jobs';
import { boxBoards, boxHome, boxRoots, moveBox, turnBox } from '../easy/wholeBox';
import { useStageJobs } from '../ui/stageJobs';
import { boardCopyState } from '../ui/boardCopy';
import { StageLit, StagePreview, StageSeeThrough, featureState, isGuided, keepsCuttable, shown, useFeature, useMode, type Mode } from '../easy/features';
import { outlineWhy } from '../model/outlineWhy';
import { boxFootprintGo, closeBoxGo, extrudeCancel, extrudeGo, placeSticker } from '../easy/actions';
import { placePart, placePartBoard } from '../ui/partActions';
import { closeChoice, closeChoices, heightMarks, wallClosesBox } from '../easy/lid';
import { closeLabel } from '../ui/EdgeBar';
import { NetTile, useNetTile } from './NetTile';
import { EdgeMenu } from './EdgeMenu';
import { isBoxBase, quickWallHeight } from '../easy/recipes';
import { keepOutZones } from '../easy/guard';
import { moverSet, planeLines, snapFlush, type Seg } from '../model/planeSnap';
import { EMPTY_FEATURES_3D, extractBoardFeatures3D, type SharpFeatures3D } from '../model/ruler';
import { Ruler3DHud, Ruler3DLayer } from './Ruler3D';
import { bundleSize, contentFit, objectById } from '../easy/objects';
import { assembleLift, assembleWaiting, boardSequence, toggleAssembly, useAssembling } from '../easy/assemble';
import { PanelsSlider } from '../ui/PanelsSlider';
import { openWrapOnStage, shownBox, shownNormal, stageFlapT } from './pose';
import { workshopOnly } from '../easy/mode';
import { registerStage, unregisterStage } from '../tour/stage';
import { litEdges, stepsOf } from '../tour/steps';
import { bowSplit, pillowOf } from './bowMesh';
import { BowObject } from './bow3d';
import { buildFoldFillets, computeFoldPullbacks, flapBaseEdge, type PanelFoldData } from './foldFillet';
import { topLidId } from '../model/cartons';
import { CLOSED_STOP, foldPhases, lidCloseProgress } from './foldPhase';

/** Where the view cube sits from the stage's corner (px): over the view cluster's slot (milestone 78). */
const CUBE_MARGIN = [82, 112] as const;

// mm grid (from the settings, 1 mm by default) used when no smart-snap target is near
const snap = (x: number, ev?: { altKey: boolean } | null) => gridSnap(x, ev);

/** Run `then` when this press ends where it began: a click, not a drag that turned the view. */
function onClickAt(e: PointerEvent, then: () => void) {
  const { clientX: x, clientY: y, pointerId } = e;
  const off = () => {
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', off, true);
  };
  const up = (u: PointerEvent) => {
    if (u.pointerId !== pointerId) return;
    off();
    if (Math.hypot(u.clientX - x, u.clientY - y) < 4) then();
  };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', off, true);
}

type Drag =
  | { kind: 'panel-draw'; start: V3; cur: V3 }
  | { kind: 'shape-draw'; panelId: string; id: string; start: { x: number; y: number }; plane: THREE.Plane }
  | { kind: 'detail-move'; ids: string[]; panelId: string; start: { x: number; y: number }; box: { minX: number; maxX: number; minY: number; maxY: number }; plane: THREE.Plane }
  | { kind: 'panel-move'; id: string; ids?: string[]; start: V3; plane: THREE.Plane }
  /** The Board tool (or Quick build's Divider) drawing its ghost on a face (milestones 29, 42). */
  | { kind: 'ghost-draw'; plane: THREE.Plane; H: Frame; targets: FaceTargets; a0: P2; raw: P2 }
  /** A placed panel dragged in its host's plane. */
  | { kind: 'placed-move'; id: string; plane: THREE.Plane; H: Frame; start: P2 }
  /** A moving board dragged: its movement tried, or itself moved or turned (*Move*, *Turn*). */
  | { kind: 'motion-try'; g: MotionTry }
  | { kind: 'content-move'; id: string; plane: THREE.Plane; H: Frame; start: P2; at: P2 };

/** Text tool: place a text shape where the student clicked, select it, back to Select. */
export function placeText(panelId: string, x: number, y: number) {
  const st = useStore.getState();
  st.cancelPending();
  let id: string | null = null;
  const value = translate(st.lang, 'text.default');
  // Quick build's Shapes step: text cuts through when its switch says so (a stencil); elsewhere it is engraved
  const op = st.viewPrefs.mode === 'quick' && st.shapeOp === 'cut' ? 'cut' : 'engrave';
  st.apply((d) => void (id = addText(d, panelId, Math.round(x), Math.round(y), value, op)));
  if (id) {
    // a ghost until ✓ (milestone 30); then back to Select
    st.select(detailSel([id]));
    st.beginPending({ kind: 'shape', ids: [id], panelId });
  }
}

/** The board face under a screen point, as the stage hit it (set while the stage is up): a picture dropped there lands on it. */
const stageDrop: { hit: ((clientX: number, clientY: number) => { panelId: string; at: P2; top: boolean } | null) | null } = { hit: null };

const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.items ?? []).some((it) => it.kind === 'file');

/**
 * A picture dropped on a board in 3D (cut and print): printed on the face it was dropped on, kept to that board's
 * outline (`Print.only`); with the model lying flat, on the net as the cut plan's drop does (over its piece).
 */
async function dropOnStage(file: File, clientX: number, clientY: number, t: ReturnType<typeof useT>) {
  const hit = stageDrop.hit?.(clientX, clientY);
  if (!hit) return void tellUser(t('print.dropOnFace'));
  const st = useStore.getState();
  const flat = foldPhases(st.design, st.foldT, st.assemble).bodyFold < 0.001;
  // the sheet's face that is this side of the board: its +z face is the face up in the cut plan unless it lies mirrored there
  const mirror = netMirror(st.design, hit.panelId);
  const face: 'front' | 'back' = hit.top !== mirror ? 'front' : 'back';
  await insertPicture(file, t, { panelId: hit.panelId, at: hit.at, face, only: !flat });
}

function useRay() {
  const { camera, gl } = useThree();
  const rc = useMemo(() => new THREE.Raycaster(), []);
  return (clientX: number, clientY: number, plane: THREE.Plane): V3 | null => {
    const r = gl.domElement.getBoundingClientRect();
    rc.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = rc.ray.intersectPlane(plane, new THREE.Vector3());
    return hit ? [hit.x, hit.y, hit.z] : null;
  };
}

function planeOf(p: Panel, point: THREE.Vector3) {
  return new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...frameNormal(p.frame)), point);
}
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const IDM = new THREE.Matrix4();

// Moving a panel sticks to other panels' planes (flush faces, edges in line): lines per design and moving set, kept for the drag
const flushCache = new WeakMap<Design, Map<string, { moving: Seg[]; targets: Seg[] }>>();
function flushMove(base: Design, ids: string[], F: Frame, dx: number, dy: number, tol: number, ev?: { altKey: boolean } | null) {
  const key = `${ids.join(',')}|${F.o.join(',')}|${F.u.join(',')}|${F.v.join(',')}`;
  let m = flushCache.get(base);
  if (!m) flushCache.set(base, (m = new Map()));
  let lines = m.get(key);
  if (!lines) {
    const movers = moverSet(base, ids);
    lines = { moving: planeLines(base, F, (id) => movers.has(id)), targets: planeLines(base, F, (id) => !movers.has(id)) };
    m.set(key, lines);
  }
  return snapFlush(lines.moving, lines.targets, dx, dy, tol, (x) => snap(x, ev));
}
/** What a floor board's corners and edges landed on (src/model/snap.ts `snapFloor`), in space. */
const floorSegs = (sn: ReturnType<typeof snapFloor>): [V3, V3][] => (sn?.guides ?? []).map(([a, b]) => [[a.x, 0, a.z], [b.x, 0, b.z]]);
const NO_RAYCAST = () => null;

/** World point of a panel-local point (x, y, depth z into the material), through a display transform. */
function W(m: THREE.Matrix4, f: Frame, x: number, y: number, z = 0): V3 {
  return new THREE.Vector3(...toWorld(f, x, y, z)).applyMatrix4(m).toArray() as V3;
}
function Wdir(m: THREE.Matrix4, v: V3): V3 {
  return new THREE.Vector3(...v).transformDirection(m).toArray() as V3;
}

type Label = { text: string; x: number; y: number };

function Scene({ setLabel, quality, layer }: { setLabel: (s: Label | null) => void; quality: 'simple' | 'rich'; layer?: ReactNode }) {
  const t = useT();
  // the view cube sits above the view buttons, which are on the left in Hebrew
  const rtl = useStore((s) => s.lang === 'he');
  const design = useStore((s) => s.design);
  const selection = useStore((s) => s.selection);
  const tool = useStore((s) => s.tool);
  const grow = useStore((s) => s.grow);
  const prefs = useStore((s) => s.viewPrefs);
  // looking at the joints: their labels, without the grow, move and turn handles (a clearer joint stage);
  // outline mode (milestone 101) hides the same handles, so only the outlines' points are there
  const fOutline = shown(useFeature('outline.mode'));
  const outlineMode = !!prefs.outlineMode && fOutline;
  const jointsOn = prefs.joints || outlineMode;
  const foldT = useStore((s) => s.foldT);
  const motionTrial = useStore((s) => s.motionTrial);
  const hoverPart = useStore((s) => s.hoverPart);
  // the last board hovered keeps its faint points until another is hovered: a corner sits on the board's edge,
  // so reaching for it leaves the board (milestone 101)
  const [outlineHover, setOutlineHover] = useState<string | null>(null);
  useEffect(() => {
    if (!outlineMode) setOutlineHover(null);
    else if (hoverPart) setOutlineHover(hoverPart);
  }, [outlineMode, hoverPart]);
  const openJoint = useStore((s) => s.openJoint);
  const panelGhost = useStore((s) => s.panelGhost);
  const fHinge = shown(useFeature('hinge')), fJoints = shown(useFeature('joints'));
  const fEndings = shown(useFeature('endings'));
  // Quick build (and Guided, milestone 105) shows parts made with Workshop tools read-only (milestone 37): no edges, gizmo or slide on them
  const quick = keepsCuttable(useMode());
  const locked = (id: string | null | undefined) => quick && !!id && !!workshopOnly(design, id);
  // what the stage shows in this mode (milestone 105): Guided has its own handles
  // LEAN_LEVELS_PLAN.md: Quick build's Shapes step works on the boards' faces: no grow arrows, no edge to grow from
  const shapesStep = useStore((s) => s.step === 'details' && s.viewPrefs.mode === 'quick');
  const fEdges = shown(useFeature('stage.edges')) && !shapesStep, fWidgets = shown(useFeature('stage.panelWidgets'));
  // milestone 113: the folded preview beside Nets keeps the grow ghost and its ✓ (an edge picked in the flat grows there; 114 moves it to the flat)
  const inPreviewStage = useContext(StagePreview);
  // milestone 114: where Nets builds in the flat, its ✓ is there and the preview has none (never two)
  const netBuild = shown(useFeature('net.build'));
  const previewGhost = inPreviewStage && !netBuild;
  // ONE_FRAME_PLAN.md U7: the stage's own rows and the level's row both say yes (Guided's column hides the gizmos)
  const fGizmo = shown(useFeature('gizmo'));
  const fFloorGizmo = fGizmo && shown(useFeature('stage.floorGizmo')), fPlacedGizmo = fGizmo && shown(useFeature('stage.placedGizmo'));
  const fDividerButton = shown(useFeature('stage.dividerButton')), fDividerSlide = shown(useFeature('stage.dividerSlide'));
  const fShapeGizmo = fGizmo && shown(useFeature('stage.shapeGizmo')), fPan = shown(useFeature('stage.pan')), fDock = shown(useFeature('stage.dock')) && shown(useFeature('viewSettings'));
  const [faceHover, setFaceHover] = useState<{ panelId: string; face: 1 | -1 } | null>(null);
  // the tour can leave panels off the stage for a step (the lid while drawing inside the box, milestone 43)
  const tourHidden = useStore((s) => {
    const st = s.tour && stepsOf(s.tour)[s.tour.step];
    return st?.hide ? st.hide(s.design).join(',') : '';
  });
  // the parts list's *Show only these* (Workshop M4): the other boards, their flaps, joints and contents are left out
  const isoHidden = useStore((s) => isolationHides(s).join(','));
  // the boards still to come while a model of boards goes together
  const waiting = useStore((s) => (s.assemble === null ? '' : assembleWaiting(s.design, s.assemble).join(',')));
  const hiddenIds = useMemo(() => new Set([tourHidden, isoHidden, waiting].flatMap((x) => (x ? x.split(',') : []))), [tourHidden, isoHidden, waiting]);
  // with the Board tool over the floor: the snapped point under the pointer (milestone 42)
  const [floorHover, setFloorHover] = useState<V3 | null>(null);
  // with the Divider tool: the box under the pointer, and the point on its base (where a click would split) (5 December 2026)
  const [divHover, setDivHover] = useState<{ host: string; at: P2 | null } | null>(null);
  const divideBox = useStore((s) => s.divideBox);
  useEffect(() => void (tool !== 'divider' && setDivHover(null)), [tool]);
  const inTxn = useStore((s) => !!s.txnBase);
  const { controls } = useThree() as unknown as { controls: { enabled: boolean } | null };
  const ray = useRay();
  const drag = useRef<Drag | null>(null);
  const polyRef = useRef<PolyToolHandle>(null);
  const editOutline = useStore((s) => s.editOutline);
  const extrude = useStore((s) => s.extrude);
  const [drawingId, setDrawingId] = useState<string | null>(null);
  const [drawRect, setDrawRect] = useState<{ a: V3; b: V3 } | null>(null);
  const [guides, setGuides] = useState<GuideState | null>(null);
  const three = useThree();
  // Show how it goes together (milestone 40): the folds close, then the pieces come in one at a time
  const assemble = useStore((s) => s.assemble);
  const lidShut = useStore((s) => s.lidShut);
  const selKey = selectedPanelIds(useStore((s) => s.selection)).join(' ');
  // the pillow pack (L13): the first half of the fold slider folds it shut, the second bows it open
  const pillow = useMemo(() => pillowOf(design), [design]);
  const phases = useMemo(() => foldPhases(design, foldT, assemble), [design, foldT, assemble]);
  // a lid taken away (or a lidless box made of a lidded one) while the slider stood at Closed or past it: the slider's
  // value meant a folded box, and is one again (0.72 of a lidless box's fold would leave it standing half open)
  const hadLid = useRef(phases.hasLid);
  useEffect(() => {
    if (hadLid.current && !phases.hasLid && assemble === null && foldT >= CLOSED_STOP - 0.03 && foldT < 1) useStore.getState().set({ foldT: 1 });
    hadLid.current = phases.hasLid;
  }, [phases.hasLid, foldT, assemble]);
  const rawT = phases.bodyFold;
  const bow = pillow ? bowSplit(rawT) : null;
  const shownT = bow ? bow.fold : rawT;
  const bowIds = bow && bow.bow > 0 ? pillow!.boards.map((b) => b.id) : [];
  const matePick = useMatePick((s) => s.pick);
  const picking = !!matePick && matePick.design === design.id;
  const display = useMemo(() => {
    const r = foldDisplay(design, shownT);
    const lidCloseK = phases.closeK !== undefined ? lidCloseProgress(phases.closeK) : undefined;
    const selected = [...(selKey ? selKey.split(' ') : []), ...trialBoards(design, motionTrial)];
    // lids beside their box or opened back (milestone 76): shown so, not changed
    const away = applyLidPoses(design, r, { shut: lidShut, selected, foldT: phases.bodyFold, assembling: assemble !== null, ...(lidCloseK !== undefined ? { closeK: lidCloseK } : {}) });
    // milestone 160: a wrap's lid (the mailer) opened too, so its inside can be worked in
    for (const id of openWrapOnStage(design, r, { shut: lidShut, selected, foldT: phases.bodyFold, ...(lidCloseK !== undefined ? { closeK: lidCloseK } : {}) })) away.add(id);
    if (assemble !== null) for (const [id, m] of assembleLift(design, assemble)) r.xf.set(id, m.multiply(r.xf.get(id) ?? new THREE.Matrix4()));
    else {
      if (foldT >= 0.999 && Object.keys(motionTrial).length > 0) applyMotionPose(design, r.xf, motionTrial);
      if (foldT >= 0.999) applyMatePreview(design, r, matePick);
    }
    return { ...r, away };
  }, [design, phases, shownT, assemble, lidShut, selKey, foldT, motionTrial, matePick]);
  const folded = foldT < 0.999 || assemble !== null;
  /** Snap tolerance in mm at a world point: a fixed number of screen pixels at any zoom. */
  const tolAt = (p: V3) => SNAP_PX * mmPerPx(three.camera, three.gl.domElement.clientHeight || 600, new THREE.Vector3(...p));

  const setControls = (on: boolean) => {
    if (controls) controls.enabled = on;
  };

  useEffect(() => {
    const move = (ev: PointerEvent) => {
      const g = drag.current;
      if (!g) return;
      const st = useStore.getState();
      if (g.kind === 'motion-try') {
        const p = ray(ev.clientX, ev.clientY, g.g.plane);
        const said = p && dragMotion(g.g, new THREE.Vector3(...p), ev);
        if (said) setLabel({ text: said, x: ev.clientX, y: ev.clientY });
      } else if (g.kind === 'panel-draw') {
        const p = ray(ev.clientX, ev.clientY, GROUND);
        if (!p) return;
        g.cur = [snap(p[0], ev), 0, snap(p[2], ev)];
        setDrawRect({ a: g.start, b: g.cur });
        setLabel({ text: `${fmtNum(Math.abs(g.cur[0] - g.start[0]))} × ${fmtNum(Math.abs(g.cur[2] - g.start[2]))}`, x: ev.clientX, y: ev.clientY });
      } else if (g.kind === 'ghost-draw') {
        const p = ray(ev.clientX, ev.clientY, g.plane);
        const cur = st.panelGhost;
        if (!p || !cur) return;
        if (cur.divider && cur.host) {
          // a divider (milestone 44): along or across the grid; Shift: 30° steps; Alt: any angle. Its position snaps in its row.
          const mode = ev.altKey ? 'free' : ev.shiftKey ? 'steps30' : 'grid';
          const ln = snapDividerLine(st.design, cur.host, g.a0, toLocal(g.H, p), mode, tolAt(p));
          st.set({ panelGhost: { ...cur, a: ln.a, b: ln.b } });
          setLabel({ text: fmtNum(Math.hypot(ln.b.x - ln.a.x, ln.b.y - ln.a.y)), x: ev.clientX, y: ev.clientY });
          return;
        }
        // standing boards keep level and parallel; flat ones are drawn square to the face anyway. Both snap to the
        // host's edges, walls and inside corners (Shift: not; the owner, 5 December 2026)
        const free = boardFree(ev);
        const q = cur.pose === 'standing' ? snapLineEnd(st.design, cur.host, g.targets, cur.a, toLocal(g.H, p), tolAt(p), ev, free) : snapGhostPoint(g.targets, toLocal(g.H, p), tolAt(p), ev, free).p;
        // a standing board's material goes where it stands on the host and clear of the walls
        st.set({ panelGhost: { ...cur, b: q, ...(cur.pose === 'standing' ? { side: standingSide(st.design, cur.host, cur.face, cur.a, q, 1) } : {}) } });
        const w = Math.abs(q.x - cur.a.x), h = Math.abs(q.y - cur.a.y);
        setLabel({ text: cur.pose === 'flat' ? `${fmtNum(w)} × ${fmtNum(h)}` : fmtNum(Math.hypot(w, h)), x: ev.clientX, y: ev.clientY });
      } else if (g.kind === 'content-move') {
        const p = ray(ev.clientX, ev.clientY, g.plane);
        if (!p) return;
        const l = toLocal(g.H, p);
        const x = Math.round(g.at.x + l.x - g.start.x), y = Math.round(g.at.y + l.y - g.start.y);
        st.preview((d) => {
          const c = d.contents?.find((k) => k.id === g.id);
          if (c) Object.assign(c, { x, y });
        });
      } else if (g.kind === 'placed-move') {
        const p = ray(ev.clientX, ev.clientY, g.plane);
        if (!p) return;
        const l = toLocal(g.H, p);
        // Shift, as Alt, moves it without snapping to the boards around it (the grid stays)
        const fl = noSmartSnap(ev) || boardFree(ev) ? null : flushMove(st.txnBase ?? st.design, [g.id], g.H, l.x - g.start.x, l.y - g.start.y, tolAt(p) * 1.5, ev);
        const dx = fl ? fl.dx : snap(l.x - g.start.x, ev), dy = fl ? fl.dy : snap(l.y - g.start.y, ev);
        showLanding([g.id], planeSegs(st.txnBase ?? st.design, g.id, g.H, fl?.lines ?? []));
        st.preview((d) => movePlaced(d, g.id, dx, dy));
      } else if (g.kind === 'shape-draw') {
        const panel = st.design.panels[g.panelId];
        const p = ray(ev.clientX, ev.clientY, g.plane);
        if (!panel || !p) return;
        const l = toLocal(panel.frame, p);
        const ctx = noSmartSnap(ev) ? null : snapContext(st.txnBase ?? st.design, g.panelId, new Set([g.id]));
        const sn = ctx ? snapPoint(ctx, l, tolAt(p)) : null;
        const x = sn?.dx ? l.x + sn.dx : snap(l.x, ev), y = sn?.dy ? l.y + sn.dy : snap(l.y, ev);
        setGuides(sn && sn.guides.length ? { panelId: g.panelId, guides: sn.guides, targets: sn.targets } : null);
        const shape = st.tool === 'circle' || st.tool === 'roundrect' ? st.tool : 'rect';
        let w = Math.abs(x - g.start.x), h = Math.abs(y - g.start.y);
        let cx = (x + g.start.x) / 2, cy = (y + g.start.y) / 2;
        if (shape === 'circle') {
          w = h = Math.max(w, h);
          cx = g.start.x + ((Math.sign(x - g.start.x) || 1) * w) / 2;
          cy = g.start.y + ((Math.sign(y - g.start.y) || 1) * w) / 2;
        }
        if (w < 0.5 && h < 0.5) return;
        st.preview((d) => {
          addDetail(d, g.panelId, shape, st.shapeOp, cx, cy, w, h, g.id, st.shapeThrough);
        });
        setLabel({ text: shape === 'circle' ? `Ø ${fmtNum(w)}` : `${fmtNum(w)} × ${fmtNum(h)}`, x: ev.clientX, y: ev.clientY });
      } else if (g.kind === 'detail-move') {
        const panel = st.design.panels[g.panelId];
        const p = ray(ev.clientX, ev.clientY, g.plane);
        if (!panel || !p) return;
        const l = toLocal(panel.frame, p);
        let dx = l.x - g.start.x, dy = l.y - g.start.y;
        const base = st.txnBase ?? st.design;
        const ctx = noSmartSnap(ev) ? null : snapContext(base, g.panelId, new Set(g.ids));
        const sn = ctx ? snapBox(ctx, { minX: g.box.minX + dx, maxX: g.box.maxX + dx, minY: g.box.minY + dy, maxY: g.box.maxY + dy }, tolAt(p)) : null;
        dx = sn?.dx ? dx + sn.dx : snap(dx, ev);
        dy = sn?.dy ? dy + sn.dy : snap(dy, ev);
        setGuides(sn && sn.guides.length ? { panelId: g.panelId, guides: sn.guides, targets: sn.targets } : null);
        // the same movement in space, measured on each shape's own panel
        const wd = v3add(v3mul(panel.frame.u, dx), v3mul(panel.frame.v, dy));
        st.preview((d) => {
          for (const id of g.ids) {
            const f = findDetail(base, id);
            if (!f) continue;
            const lx = f.panel.id === g.panelId ? dx : v3dot(wd, f.panel.frame.u);
            const ly = f.panel.id === g.panelId ? dy : v3dot(wd, f.panel.frame.v);
            updateDetail(d, id, { cx: f.detail.cx + lx, cy: f.detail.cy + ly });
          }
        });
      } else if (g.kind === 'panel-move') {
        const p = ray(ev.clientX, ev.clientY, g.plane);
        if (!p) return;
        // snap to other floor panels' corners and edges (Shift or Alt: off), otherwise to the grid
        const raw = [p[0] - g.start[0], p[2] - g.start[2]];
        const base = st.txnBase ?? st.design;
        // flush against other panels first (floor-local y runs along −Z), then corners and edges of floor panels
        const free = noSmartSnap(ev) || boardFree(ev);
        const fl = free ? null : flushMove(base, g.ids ?? [g.id], FLOOR_FRAME, raw[0], -raw[1], tolAt(p) * 1.5, ev);
        const sn = fl || free ? null : snapFloor(base, g.id, raw[0], raw[1], tolAt(p));
        const dx = fl ? fl.dx : sn ? sn.dx : snap(raw[0], ev), dz = fl ? -fl.dy : sn ? sn.dz : snap(raw[1], ev);
        showLanding(g.ids ?? [g.id], fl ? planeSegs(base, g.id, FLOOR_FRAME, fl.lines) : floorSegs(sn));
        st.preview((d) => {
          // (a box with the loose boards built into it)
          for (const id of g.ids ?? [g.id]) moveBox(d as Design, boxRoots(base, id), dx, dz);
        });
      }
    };
    const up = () => {
      const g = drag.current;
      if (!g) return;
      drag.current = null;
      setDrawingId(null);
      setLabel(null);
      setGuides(null);
      setControls(true);
      const st = useStore.getState();
      if (g.kind === 'ghost-draw') {
        const cur = st.panelGhost;
        if (!cur) return;
        if (st.tool === 'panel') {
          // the Board tool (milestone 42): release makes the board (a click or a short drag makes nothing, the tool stays)
          if (ghostPlace(cur)) confirmPanelGhost();
          else st.set({ panelGhost: null });
          return;
        }
        // the Divider tool: a click (no line) splits the compartment under it in two (5 December 2026), and the tool
        // stays; a line too short is dropped; otherwise it waits for ✓ or ✕
        if (cur.divider && cur.host && Math.hypot(cur.b.x - cur.a.x, cur.b.y - cur.a.y) < MIN_PANEL / 2) {
          st.set({ panelGhost: null });
          let id: string | null = null;
          st.apply((d) => void (id = splitAt(d, cur.host!, g.raw)));
          if (id) st.select({ kind: 'panel', id });
          return;
        }
        st.set({ panelGhost: (cur.divider ? dividerGhost(st.design, cur) : ghostPlace(cur)) ? { ...cur, drawing: false } : null });
        return;
      }
      if (g.kind === 'panel-draw' && st.tool === 'box') {
        setDrawRect(null);
        boxFootprintGo(g.start, g.cur);
        return;
      }
      if (g.kind === 'panel-draw') {
        setDrawRect(null);
        const x0 = Math.min(g.start[0], g.cur[0]), x1 = Math.max(g.start[0], g.cur[0]);
        const z0 = Math.min(g.start[2], g.cur[2]), z1 = Math.max(g.start[2], g.cur[2]);
        if (x1 - x0 < 5 || z1 - z0 < 5) return;
        let id = '';
        st.apply((d) => {
          id = addRootPanel(d, x0, z1, x1 - x0, z1 - z0);
        });
        st.select({ kind: 'panel', id });
        st.setTool('select');
      } else if (g.kind === 'shape-draw') {
        const made = !!st.txnBase;
        st.commit();
        if (made) {
          // a ghost until ✓ (milestone 30)
          st.select(detailSel([g.id]));
          st.beginPending({ kind: 'shape', ids: [g.id], panelId: g.panelId });
        }
      } else {
        st.commit();
      }
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && drag.current) {
        if (drag.current.kind === 'ghost-draw') useStore.getState().set({ panelGhost: null });
        drag.current = null;
        setDrawRect(null);
        setLabel(null);
        setGuides(null);
        setControls(true);
        useStore.getState().cancel();
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key);
    };
  });

  const begin = (e: ThreeEvent<PointerEvent>, g: Drag) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setControls(false);
    drag.current = g;
  };

  const onPanelDown = (p: Panel) => (e: ThreeEvent<PointerEvent>) => {
    if (tool === 'ruler') return;
    if (useMatePick.getState().pick && !folded && e.button === 0) {
      e.stopPropagation();
      pickOnBoard(design, p, e.point, display.xf.get(p.id));
      return;
    }
    // a paste following the pointer: a click puts it down (it then waits for ✓)
    if (useStore.getState().pasting && e.button === 0) {
      e.stopPropagation();
      useStore.getState().set({ pasting: false });
      return;
    }
    // while a net is unfolded, and on a preview stage (beside the Nets view, the phone's sentence), the parts can be
    // looked at and selected, not moved: a drag there turns the view (the owner, 12 December 2026)
    if (folded || inPreviewStage) {
      if (e.button !== 0) return;
      e.stopPropagation();
      useStore.getState().select(boardSel(p.id));
      return;
    }
    if (tool === 'polygon') return polyRef.current?.start(e, p);
    if (tool === 'box') return;
    if (tool === 'divider') {
      if (e.button !== 0) return;
      e.stopPropagation();
      const pt: V3 = [e.point.x, e.point.y, e.point.z];
      // on a box's base, or on a part of the box (a wall, a lid): the line is drawn on its base
      const host = (() => {
        for (let id: string | undefined = p.id, k = 0; id && k < 20; id = parentConnection(design, id)?.a.panelId, k++) if (isBoxBase(design, id)) return id;
        return null;
      })();
      if (!host) return;
      const hf = hostFace(design, host, 1);
      const hit = hf && host !== p.id ? new THREE.Ray(camera.position.clone(), new THREE.Vector3(...pt).sub(camera.position).normalize()).intersectPlane(hf.plane, new THREE.Vector3()) : null;
      return startGhost(e, host, 1, hit ? [hit.x, hit.y, hit.z] : pt, true);
    }
    if (tool === 'sticker') {
      if (e.button !== 0) return;
      e.stopPropagation();
      const l = toLocal(p.frame, [e.point.x, e.point.y, e.point.z]);
      placeSticker(p.id, l.x, l.y);
      return;
    }
    if (tool === 'part') {
      // milestone 183: a part on the board clicked, or (operator *Board*) a board of its own on the floor there
      if (e.button !== 0) return;
      e.stopPropagation();
      if (useStore.getState().shapeBoard) return placePartBoard(e.point.x, e.point.z);
      const l = toLocal(p.frame, [e.point.x, e.point.y, e.point.z]);
      placePart(p.id, l.x, l.y);
      return;
    }
    if (tool === 'panel') {
      const pt: V3 = [e.point.x, e.point.y, e.point.z];
      return panelDown(e, p.id, faceAt(design, p, pt), pt);
    }
    // the face clicked: the 2D sketch opens square-on to it
    if (tool === 'sketch') {
      if (e.button !== 0) return;
      e.stopPropagation();
      useStore.getState().openBoardSketch(p.id, faceAt(design, p, [e.point.x, e.point.y, e.point.z]));
      return;
    }
    if (tool === 'text') {
      if (e.button !== 0) return;
      e.stopPropagation();
      const l = toLocal(p.frame, [e.point.x, e.point.y, e.point.z]);
      placeText(p.id, l.x, l.y);
      return;
    }
    if (tool === 'rect' || tool === 'circle' || tool === 'roundrect') {
      // another drawing drops a shape still waiting for ✓
      useStore.getState().cancelPending();
      const l = toLocal(p.frame, [e.point.x, e.point.y, e.point.z]);
      const ctx = noSmartSnap(e.nativeEvent) ? null : snapContext(design, p.id, new Set());
      const sn = ctx ? snapPoint(ctx, l, tolAt([e.point.x, e.point.y, e.point.z])) : null;
      const start = { x: sn?.dx ? l.x + sn.dx : snap(l.x, e.nativeEvent), y: sn?.dy ? l.y + sn.dy : snap(l.y, e.nativeEvent) };
      const nid = newId('x');
      setDrawingId(nid);
      begin(e, { kind: 'shape-draw', panelId: p.id, id: nid, start, plane: planeOf(p, e.point) });
    } else if (tool === 'select') {
      e.stopPropagation();
      const stx = useStore.getState();
      // Shift (or Ctrl, Cmd on a Mac) adds or removes a panel (milestone 31)
      const ne = e.nativeEvent;
      const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
      if (ne.shiftKey || (mac ? ne.metaKey : ne.ctrlKey)) {
        stx.clickPanel(p.id, true);
        return;
      }
      // a panel already among several selected keeps the group (to drag it)
      const group = selectedPanelIds(stx.selection);
      // the box first, then the board (CASCADING_WORKSHOP_PLAN.md §4): the first press on a board of a box selects the
      // whole box; a click (not a drag, which turns the view) on the box selected selects that board; and while one of
      // its boards is selected the others are pressed directly
      const box = boxesFirst(stx) ? boxHome(design, p.id) : null;
      const whole = !!box && boxSelected(stx) === box;
      if (!(group.length > 1 && group.includes(p.id))) {
        if (whole) {
          if (e.button === 0) onClickAt(e.nativeEvent, () => boxSelected(useStore.getState()) === box && useStore.getState().select(boardSel(p.id)));
        } else useStore.getState().select(box && boxAround(design, stx.selection) !== box ? { kind: 'panel', id: box } : boardSel(p.id));
      }
      // a panel placed on a face moves in that face's plane
      // a board that moves is dragged as the job says: elsewhere, round, or along its movement to try it
      const mv = e.button === 0 && !(group.length > 1 && group.includes(p.id)) ? motionOf(design, p.id) : undefined;
      const tried = mv && beginMotionTry(design, mv, display.xf, e.point, job, tolAt([e.point.x, e.point.y, e.point.z]));
      if (tried) {
        setControls(false);
        drag.current = { kind: 'motion-try', g: tried };
        return;
      }
      // a box is dragged by its base, or by any of its boards while *Move* is on
      const now = boxSelected(useStore.getState());
      if (now && now === box && p.id !== box) {
        const st = useStore.getState();
        if (whole && e.button === 0 && !locked(box) && !design.panels[box].place?.host && !parentConnection(design, box) && jobsOf(design, st.selection) && jobNow(jobsOf(design, st.selection)!, st.stageJobs) === 'move') {
          setControls(false);
          drag.current = { kind: 'panel-move', id: box, start: [e.point.x, e.point.y, e.point.z], plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y) };
        }
        return;
      }
      const pl = p.place;
      const hf = pl && pl.host !== null ? hostFace(design, pl.host, pl.face) : null;
      if (locked(p.id)) return;
      if (hf && e.button === 0) {
        setControls(false);
        drag.current = { kind: 'placed-move', id: p.id, plane: hf.plane, H: hf.H, start: toLocal(hf.H, [e.point.x, e.point.y, e.point.z]) };
      } else if (!parentConnection(design, p.id) && e.button === 0) {
        setControls(false);
        // dragging one of several selected floor panels moves them all
        const ids = group.length > 1 && group.includes(p.id) && 'surface' in commonPlane(design, group) ? group : undefined;
        drag.current = { kind: 'panel-move', id: p.id, ids, start: [e.point.x, e.point.y, e.point.z], plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y) };
      }
    }
  };

  const onDetailDown = (p: Panel, id: string) => (e: ThreeEvent<PointerEvent>) => {
    if (useMatePick.getState().pick && !folded && e.button === 0) {
      e.stopPropagation();
      pickHole(design, p.id, id);
      return;
    }
    if (tool !== 'select' || folded || inPreviewStage || useStore.getState().pasting) return onPanelDown(p)(e);
    const dt = p.details.find((x) => x.id === id);
    if (!dt) return;
    const st = useStore.getState();
    const ne = e.nativeEvent;
    if (ne.shiftKey || ne.ctrlKey || ne.metaKey) {
      e.stopPropagation();
      return st.clickDetail(id, true);
    }
    const cur = selectedDetailIds(st.selection);
    const group = cur.includes(id) ? cur : [id];
    if (!cur.includes(id)) st.select(detailSel([id]));
    if (locked(p.id)) return e.stopPropagation();
    const boxes = group.map((x) => findDetail(design, x)).filter((f) => f && f.panel.id === p.id).map((f) => detailBBox(f!.detail));
    const box = { minX: Math.min(...boxes.map((b) => b.minX)), maxX: Math.max(...boxes.map((b) => b.maxX)), minY: Math.min(...boxes.map((b) => b.minY)), maxY: Math.max(...boxes.map((b) => b.maxY)) };
    const l = toLocal(p.frame, [e.point.x, e.point.y, e.point.z]);
    begin(e, { kind: 'detail-move', ids: group, panelId: p.id, start: l, box, plane: planeOf(p, e.point) });
  };

  const onGroundDown = (e: ThreeEvent<PointerEvent>) => {
    if (tool === 'polygon') return polyRef.current?.start(e, null);
    // a shape that works on a board, pressed on the floor: say so on the shape card (milestone 75)
    if ((tool === 'rect' || tool === 'circle' || tool === 'roundrect') && e.button === 0) return useStore.getState().set({ shapeNote: 'onBoard' });
    if (tool === 'part' && e.button === 0) {
      e.stopPropagation();
      return useStore.getState().shapeBoard ? placePartBoard(e.point.x, e.point.z) : useStore.getState().set({ shapeNote: 'onBoard' });
    }
    if (tool === 'box') {
      // Quick build's Box (milestone 38): drag the footprint on the floor
      if (e.button !== 0) return;
      e.stopPropagation();
      const p: V3 = [snap(e.point.x, e.nativeEvent), 0, snap(e.point.z, e.nativeEvent)];
      setControls(false);
      drag.current = { kind: 'panel-draw', start: p, cur: p };
      return;
    }
    if (tool !== 'panel') return;
    panelDown(e, null, 1, [e.point.x, 0, e.point.z]);
  };

  /**
   * The Board tool (milestone 42): pressing on the floor or a face starts the
   * board there at once, flat or standing as the rail's Board / Standing board button chose; a
   * standing line on a box's base is a divider line.
   */
  const panelDown = (e: ThreeEvent<PointerEvent>, host: string | null, face: 1 | -1, pt: V3) => {
    if (e.button !== 0) return;
    setFloorHover(null);
    // the Board tool makes boards only: dividers have their own tool (milestone 44)
    startGhost(e, host, face, pt, false);
  };

  /** The Board tool: start a ghost on the floor (host null) or a panel's face, from the snapped point under the pointer. */
  const startGhost = (e: ThreeEvent<PointerEvent>, host: string | null, face: 1 | -1, point: V3, divider = false) => {
    const hf = hostFace(design, host, face);
    if (!hf || e.button !== 0) return;
    const targets = faceTargets(design, host, face);
    const q = snapGhostPoint(targets, toLocal(hf.H, point), tolAt(point), e.nativeEvent, !divider && boardFree(e.nativeEvent)).p;
    const st = useStore.getState();
    // a drag on the grid is the other way to the first board: it closes *Enter exact size* (the Workshop brief)
    st.set({ exactBoard: null, panelGhost: { host, face, pose: divider ? 'standing' : st.panelPose, a: q, b: q, height: st.standHeight, side: 1, drawing: true, ...(divider ? { divider: true } : {}) } });
    begin(e, { kind: 'ghost-draw', plane: hf.plane, H: hf.H, targets, a0: q, raw: toLocal(hf.H, point) });
  };

  const { camera, gl, invalidate, scene } = useThree();
  // the first-use tour (milestone 43) points at places on the stage and starts from a known camera
  useEffect(() => {
    if (!controls) return;
    const ctl = controls as unknown as { target: THREE.Vector3; update(): void };
    const l: Parameters<typeof registerStage>[0] & object = {
      project: (p) => {
        const v = new THREE.Vector3(...p).project(camera);
        if (v.z > 1) return null;
        const r = gl.domElement.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      },
      camera: () => camera.position.toArray() as V3,
      setCamera: (pos, target) => {
        camera.position.set(...pos);
        ctl.target.set(...target);
        ctl.update();
        camera.updateMatrixWorld();
        invalidate();
      },
      zoom: (f) => {
        if (camera instanceof THREE.OrthographicCamera) {
          camera.zoom /= f;
          camera.updateProjectionMatrix();
        } else camera.position.sub(ctl.target).multiplyScalar(f).add(ctl.target);
        ctl.update();
        invalidate();
      },
    };
    registerStage(l);
    return () => unregisterStage(l);
  }, [camera, gl, controls]);
  // a picture dragged over the stage (cut and print): the board face under the pointer
  useEffect(() => {
    const rc = new THREE.Raycaster();
    stageDrop.hit = (clientX, clientY) => {
      const r = gl.domElement.getBoundingClientRect();
      rc.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
      scene.updateMatrixWorld();
      const d = useStore.getState().design;
      for (const h of rc.intersectObjects(scene.children, true)) {
        const id = h.object.userData?.panelId as string | undefined;
        const p = id ? d.panels[id] : undefined;
        if (!p || !(h.object as THREE.Mesh).isMesh) continue;
        // the slab's own coordinates: the board's, z into its material
        const l = h.point.clone().applyMatrix4(h.object.matrixWorld.clone().invert());
        const [z0, z1] = faceZ(p, tOf(d, p.id));
        return { panelId: p.id, at: { x: l.x, y: l.y }, top: Math.abs(l.z - z1) <= Math.abs(l.z - z0) };
      }
      return null;
    };
    return () => void (stageDrop.hit = null);
  }, [camera, gl, scene]);
  useEffect(() => {
    // Test hook: screen position of a point on a panel (local mm coordinates).
    const w = window as unknown as { __cutforge?: Record<string, unknown> };
    if (!w.__cutforge) return;
    w.__cutforge.project = (panelId: string, x: number, y: number, top = true) => {
      const p = useStore.getState().design.panels[panelId];
      if (!p) return null;
      const z = faceZ(p, tOf(useStore.getState().design, panelId))[top ? 1 : 0];
      const v = new THREE.Vector3(x, y, z).applyMatrix4(frameMatrix(p.frame)).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    // a point on a panel's face: 1 its material side, −1 its plane (milestone 29)
    w.__cutforge.projectFace = (panelId: string, x: number, y: number, face: 1 | -1 = 1) => {
      const d = useStore.getState().design;
      const p = d.panels[panelId];
      if (!p) return null;
      const v = new THREE.Vector3(...toWorld(p.frame, x, y, face === 1 ? tOf(d, panelId) : 0)).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    w.__cutforge.projectWorld = (x: number, y: number, z: number) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    // Test hook: screen centre of a stage handle by its test id (milestone 40)
    w.__cutforge.handleAt = (testId: string) => {
      scene.updateMatrixWorld(true);
      let at: THREE.Vector3 | null = null;
      scene.traverse((o) => {
        if (!at && o.userData?.testId === testId) at = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
      });
      if (!at) return null;
      const v = (at as THREE.Vector3).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    w.__cutforge.camera = () => ({ position: camera.position.toArray().map((x) => Math.round(x * 1000) / 1000), ortho: camera instanceof THREE.OrthographicCamera });
    // Test hook: each panel's slab as drawn (its outline's edge count) and the highlight drawn round it
    // (segments it has, and how many the renderer draws); they must agree after any edit.
    w.__cutforge.panelEdges = () => {
      const out: Record<string, { edges: number; highlight: number | null; drawn: number | null }> = {};
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.userData.panelId) return;
        const eg = new THREE.EdgesGeometry(mesh.geometry, 25);
        const hl = mesh.children.find((c) => (c as THREE.Mesh).geometry instanceof THREE.InstancedBufferGeometry) as THREE.Mesh | undefined;
        const g = hl?.geometry as (THREE.InstancedBufferGeometry & { _maxInstanceCount?: number }) | undefined;
        const n = g?.attributes.instanceStart?.count ?? null;
        out[mesh.userData.panelId] = { edges: eg.attributes.position.count / 2, highlight: n, drawn: g ? Math.min(g.instanceCount, g._maxInstanceCount ?? Infinity) : null };
        eg.dispose();
      });
      return out;
    };
    // Test hook: world bounding boxes of the panels and glue flaps as drawn (after the fold view's transforms).
    w.__cutforge.stageBoxes = () => {
      scene.updateMatrixWorld(true);
      const out: { panels: Record<string, number[]>; flaps: { owner: string; on: string; box: number[] }[]; colors: Record<string, string> } = { panels: {}, flaps: [], colors: {} };
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        const box = () => new THREE.Box3().setFromObject(mesh).min.toArray().concat(new THREE.Box3().setFromObject(mesh).max.toArray());
        if (mesh.userData.panelId) {
          out.panels[mesh.userData.panelId] = box();
          const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
          if (mat?.color) out.colors[mesh.userData.panelId] = '#' + mat.color.getHexString();
        }
        else if (mesh.userData.flapOwner) out.flaps.push({ owner: mesh.userData.flapOwner, on: mesh.userData.flapOn, box: box() });
      });
      return out;
    };
    // Test hook: put the camera at `pos`, looking at `target`.
    w.__cutforge.setCamera = (pos: V3, target: V3) => {
      const ctl = controls as unknown as { target: THREE.Vector3; update(): void } | null;
      camera.position.set(...pos);
      if (ctl) {
        ctl.target.set(...target);
        ctl.update();
      } else camera.lookAt(...target);
      camera.updateMatrixWorld();
      invalidate();
    };
  }, [camera, gl, controls, scene]);

  const sel = selection;
  // the through-cut being drawn or selected: the panels it reaches are highlighted, with a count
  const activeThrough = useMemo(() => {
    const id = drawingId ?? (sel?.kind === 'detail' && sel.ids.length === 1 ? sel.id : null);
    const f = id ? findDetail(design, id) : null;
    return f && f.detail.op === 'cut' && f.detail.through ? f : null;
  }, [drawingId, sel, design]);
  const cutHits = useMemo(() => (activeThrough ? new Set(panelsCutBy(design, activeThrough.detail.id)) : null), [activeThrough, design]);
  const throughMap = useMemo(() => throughHits(design), [design]);
  const foldOvers = useMemo(() => allFoldOvers(design), [design]);
  const foldData = useMemo(() => computeFoldPullbacks(design), [design]);
  const bowKey = bowIds.join(',');
  const filletHidden = useMemo(() => (bowIds.length ? new Set([...hiddenIds, ...bowIds]) : hiddenIds), [hiddenIds, bowKey]);
  const selEdge = sel?.kind === 'edge' ? sel : null;
  const selAlso = selectedPanelIds(sel);
  // the whole box selected (CASCADING_WORKSHOP_PLAN.md §4): all its boards are lit; and the box a click would select
  const wholeBase = useStore(boxSelected);
  const boxLit = useMemo(() => (wholeBase ? new Set(boxBoards(design, wholeBase)) : null), [design, wholeBase]);
  const hoverBase = useStore((s) => {
    const b = s.hoverPart && s.tool === 'select' && boxesFirst(s) ? boxHome(s.design, s.hoverPart) : null;
    return b && boxAround(s.design, s.selection) !== b ? b : null;
  });
  const litKey = boxLit ? [...boxLit].join(' ') : selKey;
  const hoverLit = useMemo(() => (hoverBase && !folded ? new Set(boxBoards(design, hoverBase)) : null), [design, hoverBase, folded]);
  // several panels selected (milestone 31): the group gizmo instead of one panel's widgets
  const multi = selAlso.length > 1;
  const selPanel = sel?.kind === 'panel' && !multi ? sel.id : null;
  // the phone's lit boards (StageLit): the ones a sheet is about stand out while nothing is selected
  const stageLit = useContext(StageLit);
  // S6: the boards a problem is about, lit over any selection while the pointer is on it (or it was tapped)
  const problemKey = useStore((s) => ((s.litParts ?? s.litPinned)?.length ? (s.litParts ?? s.litPinned)!.join(' ') : ''));
  const problemLit = useMemo(() => (problemKey ? new Set(problemKey.split(' ')) : null), [problemKey]);
  const lit = problemLit ?? stageLit;
  // see-through (the phone's steps, or the viewer's toggle): the boards faded so what is behind them shows
  const forcedThrough = useContext(StageSeeThrough);
  const seeThrough = useStore((s) => forcedThrough || !!s.viewPrefs.seeThrough);
  const selDetailPanels = useMemo(() => new Set(selectedDetailIds(sel).map((id) => findDetail(design, id)?.panel.id)), [sel, design]);
  // see-through reaches a card box's flaps and folds too (the owner: *"joints and lids aren't made translucent"*):
  // the boards that stay solid, the rest faded with their flaps and the folds between them
  const solidKey = !seeThrough ? '' : [...(lit ?? []), ...(selPanel ? [selPanel] : []), ...selAlso, ...(boxLit ?? []), ...selDetailPanels, ...(selEdge ? [selEdge.panelId] : [])].filter(Boolean).sort().join(' ');
  const through = useMemo(() => (seeThrough ? new Set(solidKey ? solidKey.split(' ') : []) : null), [seeThrough, solidKey]);
  const guideBases = useMemo(() => openBases(design), [design]);
  const focus = selPanel;
  const selGrown = selPanel ? parentConnection(design, selPanel) : undefined;
  const selLocked = locked(selPanel);
  // (its own handles: the floor's and a face's arrows cannot move a board that a pin holds)
  const selMotion = selPanel ? motionOf(design, selPanel) : undefined;
  // Workshop: the handles of one job at a time, Move, Turn or Size (null: every handle, as Quick build has them)
  const job = useStageJobs()?.job ?? null;
  const does = (j: Job) => !job || job === j;
  const shapeLocked = sel?.kind === 'detail' && locked(findDetail(design, sel.id)?.panel.id);

  const rulerFeatures = useMemo<SharpFeatures3D>(() => {
    if (tool !== 'ruler' || folded) return EMPTY_FEATURES_3D;
    try {
      return extractBoardFeatures3D(design);
    } catch {
      return EMPTY_FEATURES_3D;
    }
  }, [design, tool, folded]);
  return (
    <>
      <StageLights shadows />
      {quality !== 'rich' && <FloorGrid />}
      {/* the floor's soft shadow (after pacxio's preview), drawn from the parts as they are each frame: drei's
          one-frame capture drew it away from the boxes (BUGFIX_PLAN U2) */}
      {quality !== 'rich' && <GroundShadow />}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerDown={onGroundDown}
        onPointerMove={(e) => {
          if (tool === 'divider' && divHover?.at && e.intersections[0]?.object === e.object) setDivHover({ ...divHover, at: null });
          if (tool !== 'panel' || folded) return;
          // the floor is hovered only where nothing stands in front of it
          if (e.intersections[0]?.object !== e.object) return floorHover && setFloorHover(null);
          if (faceHover) setFaceHover(null);
          const q: V3 = [snap(e.point.x, e.nativeEvent), 0, snap(e.point.z, e.nativeEvent)];
          if (!floorHover || floorHover[0] !== q[0] || floorHover[2] !== q[2]) setFloorHover(q);
        }}
        onPointerOut={() => floorHover && setFloorHover(null)}
        onClick={(e) => !useMatePick.getState().pick && tool === 'select' && e.delta < 4 && performance.now() - closedAt.t > 600 && e.intersections[0]?.object === e.object && useStore.getState().select(null)} visible={false}>
        <planeGeometry args={[4000, 4000]} />
        <meshBasicMaterial />
      </mesh>
      {design.order.map((id, index) => {
        const p = design.panels[id];
        if (!p || hiddenIds.has(id) || bowIds.includes(id)) return null;
        if (p.mechHelper && !p.mechHelper.customized && selPanel !== id && !selAlso.includes(id)) return null;
        // a carton's or sleeve's open base is no board: only its footprint, while the card with its box settings is open
        if (guideBases.has(id)) return selPanel && (selPanel === id || boxCardOf(design, id) === selPanel) ? <BaseFootprint key={id} p={p} m={display.xf.get(id) ?? IDM} /> : null;
        const selected = selPanel === id || selAlso.includes(id) || !!boxLit?.has(id) || selDetailPanels.has(id) || selEdge?.panelId === id;
        return (
          <PanelObject
            key={id}
            d={design}
            p={p}
            index={index}
            m={display.xf.get(id) ?? IDM}
            selected={selPanel === id || selAlso.includes(id) || !!boxLit?.has(id)}
            emphasis={problemLit ? (problemLit.has(id) ? 1 : -1) : selected ? 1 : sel ? -1 : lit ? (lit.has(id) ? 1 : -1) : hoverPart === id ? 0.5 : 0}
            glow={(!sel || !!problemLit) && !!lit?.has(id)}
            ghost={seeThrough && !selected && !lit?.has(id)}
            hover={hoverPart === id || !!hoverLit?.has(id)}
            outlines={prefs.outlines}
            showEdges={(tool === 'select' || tool === 'wall') && !folded && !jointsOn && (selPanel === id || hoverPart === id) && !locked(id)}
            edges={!jointsOn && fEdges}
            selDetails={selectedDetailIds(sel)}
            selEdge={selEdge && selEdge.panelId === id ? selEdge.edge : null}
            tool={tool}
            folded={folded}
            onPanelDown={onPanelDown(p)}
            onHoverPoint={!folded ? (pt) => {
              if (tool === 'divider') {
                const host = boxBaseOf(design, p.id);
                // over a wall (or a carton's wall, its base not drawn): where the pointer's ray meets the base's top face
                const hf = host && host !== p.id ? hostFace(design, host, 1) : null;
                const hit = hf ? new THREE.Ray(camera.position.clone(), new THREE.Vector3(...pt).sub(camera.position).normalize()).intersectPlane(hf.plane, new THREE.Vector3()) : null;
                const onBase = hit && host ? toLocal(design.panels[host].frame, [hit.x, hit.y, hit.z]) : null;
                const H = host ? design.panels[host] : null;
                const l = host === p.id ? toLocal(p.frame, pt) : onBase && H && onBase.x >= 0 && onBase.y >= 0 && onBase.x <= H.w && onBase.y <= H.h ? onBase : null;
                const at = l ? { x: Math.round(l.x / 2) * 2, y: Math.round(l.y / 2) * 2 } : null;
                if (host && (divHover?.host !== host || divHover.at?.x !== at?.x || divHover.at?.y !== at?.y)) setDivHover({ host, at });
              }
              if (tool === 'panel' || tool === 'sketch') {
                if (floorHover) setFloorHover(null);
                const face = faceAt(design, p, pt);
                if (faceHover?.panelId !== p.id || faceHover.face !== face) setFaceHover({ panelId: p.id, face });
              }
              // where a paste lands; a paste being placed follows the pointer (milestone 33)
              const st = useStore.getState();
              const l = toLocal(p.frame, pt);
              st.pointerHit = { panelId: p.id, x: l.x, y: l.y, tol: tolAt(pt) };
              if (st.pasting) st.movePaste(p.id, gridSnap(l.x), gridSnap(l.y), tolAt(pt));
            } : undefined}
            onDetailDown={(did) => onDetailDown(p, did)}
            onDouble={() => useStore.getState().openSolo(id)}
            inert={(!!editOutline && !outlineMode) || (!picking && display.away.has(id))}
            cutHit={!!cutHits?.has(id)}
            through={throughMap.get(id)}
            extraNotches={foldData.extraNotches.get(id)}
            skipSegments={foldData.skipSegments.get(id)}
          />
        );
      })}
      <Flaps d={design} xf={display.xf} foldT={shownT} shut={lidShut} selected={litKey} closeK={phases.closeK} hidden={[isoHidden, waiting, ...bowIds].filter(Boolean).join(',')} outlines={prefs.outlines} through={through} />
      {pillow && bow && bow.bow > 0 && <BowObject d={design} pl={pillow} xf={display.xf} k={bow.bow} onDown={(id) => onPanelDown(design.panels[id])} />}
      {folded && <NetOverlapMarks d={design} xf={display.xf} />}
      {!folded && design.make?.uncovered && <UncoveredFaces faces={design.make.uncovered.faces} />}
      {foldOvers.filter((fo) => !hiddenIds.has(fo.panelId)).map((fo) => (
        <FoldOverObject key={fo.f.id} d={design} p={design.panels[fo.panelId]} g={fo.g} m={display.xf.get(fo.panelId) ?? IDM} foldT={shownT} index={design.order.indexOf(fo.panelId)} />
      ))}
      <FoldFillets
        d={design}
        xf={display.xf}
        foldT={shownT}
        shut={lidShut}
        selected={litKey}
        closeK={phases.closeK}
        pullbacks={foldData}
        hidden={filletHidden}
        outlines={prefs.outlines}
        through={through}
      />
      {display.bands.filter((s) => !hiddenIds.has(s.band.parent)).map((s) => (
        <BandObject key={s.band.id} s={s} d={design} m={s.pre ? (display.xf.get(s.band.parent) ?? IDM).clone().multiply(s.pre) : (display.xf.get(s.band.parent) ?? IDM)} index={design.order.indexOf(s.band.parent)} outlines={prefs.outlines} />
      ))}
      {guides && design.panels[guides.panelId] && <SnapGuides p={design.panels[guides.panelId]} t={design.material.thickness} g={guides} />}
      <LandingMarks seamAt={(c) => seamPoint(design, c, display.xf)} />
      {selEdge && !folded && !jointsOn && (fEdges || previewGhost) && <GrowGhost d={design} panelId={selEdge.panelId} edge={selEdge.edge} m={display.xf.get(selEdge.panelId) ?? IDM} />}
      {/* ONE_FRAME_PLAN.md U8: the edge's one question, on the stage beside it, on the side away from the grow preview */}
      {selEdge && !folded && !jointsOn && fEdges && !inPreviewStage && design.panels[selEdge.panelId] && (
        <EdgeMenu
          d={design}
          panelId={selEdge.panelId}
          edge={selEdge.edge}
          at={edgeMid(design, design.panels[selEdge.panelId], selEdge.edge, display.xf.get(selEdge.panelId) ?? IDM)}
          away={ghostFar(design, selEdge.panelId, selEdge.edge, grow, display.xf.get(selEdge.panelId) ?? IDM)}
        />
      )}
      {selPanel && design.panels[selPanel] && tool === 'select' && !picking && !folded && !jointsOn && editOutline !== selPanel && fWidgets && does('size') && (
        <PanelWidgets d={design} p={design.panels[selPanel]} m={display.xf.get(selPanel) ?? IDM} dims={prefs.dims} />
      )}
      {activeThrough && (
        <StageHtml position={W(display.xf.get(activeThrough.panel.id) ?? IDM, activeThrough.panel.frame, activeThrough.detail.cx, activeThrough.detail.cy, design.material.thickness)} style={{ pointerEvents: 'none' }}>
          <span className="through-badge" data-testid="through-count">
            {cutsText(t, cutHits?.size ?? 0)}
          </span>
        </StageHtml>
      )}
      {tool === 'select' && !folded && !jointsOn && selAlso.length === 2 && fDividerButton && <DividerButton d={design} a={selAlso[0]} b={selAlso[1]} />}
      {tool === 'polygon' && !folded && <PolygonTool ref={polyRef} setControls={setControls} />}
      {(tool === 'panel' || tool === 'divider') && !folded && <PanelGhostView d={design} />}
      {tool === 'divider' && !folded && !panelGhost && divHover?.at && !divideBox && design.panels[divHover.host] && <SplitHover d={design} host={divHover.host} at={divHover.at} />}
      {tool === 'divider' && !folded && !panelGhost && (divideBox?.host ?? divHover?.host) && design.panels[(divideBox?.host ?? divHover?.host)!] && <DivideBox d={design} host={(divideBox?.host ?? divHover?.host)!} />}
      {!folded && <PendingBar d={design} m={(id) => display.xf.get(id) ?? IDM} />}
      {!folded && <MechanismPins d={design} xf={display.xf} />}
      {!folded && picking && matePick && <MatePickMarkers d={design} xf={display.xf} pick={matePick} />}
      {(tool === 'panel' || tool === 'sketch') && !folded && !panelGhost && faceHover && design.panels[faceHover.panelId] && <FaceHover d={design} panelId={faceHover.panelId} face={faceHover.face} />}
      {tool === 'panel' && !folded && !panelGhost && floorHover && <FloorHover at={floorHover} />}
      {extrude && design.panels[extrude.baseId] && !folded && <TrayGhost d={design} baseId={extrude.baseId} height={extrude.height} m={display.xf.get(extrude.baseId) ?? IDM} />}
      {selPanel && editOutline === selPanel && tool === 'select' && !folded && design.panels[selPanel] && (
        <OutlineHandles key={selPanel} p={design.panels[selPanel]} m={display.xf.get(selPanel) ?? IDM} t={design.material.thickness} />
      )}
      {/* outline mode: the board under the pointer shows its points faintly; grabbing one edits it at once */}
      {outlineMode && tool === 'select' && !folded && outlineHover && outlineHover !== editOutline && design.panels[outlineHover] && !outlineWhy(design, outlineHover) && !locked(outlineHover) && (
        <OutlineHandles key={outlineHover} p={design.panels[outlineHover]} m={display.xf.get(outlineHover) ?? IDM} t={design.material.thickness} faint />
      )}
      <Ruler3DLayer features={rulerFeatures} />
      {/* a grown wall's hoop: there whichever job is on (the owner, 25 December 2026), but not with the joints or outlines */}
      {selPanel && tool === 'select' && !picking && !folded && !jointsOn && selGrown && editOutline !== selPanel && fHinge && fWidgets && !selLocked && <HingeWidget key={selGrown.id} d={design} c={selGrown} m={display.xf.get(selGrown.a.panelId) ?? IDM} />}
      {/* milestone 163: the grown fold's handles on each of the board's edge endings */}
      {selPanel && tool === 'select' && !picking && !folded && !jointsOn && selGrown && editOutline !== selPanel && fEndings && fWidgets && !selLocked && <EndingHandles d={design} panelId={selPanel} xf={display.xf} foldT={foldT} job={job} />}
      {selPanel && tool === 'select' && !picking && !folded && !jointsOn && design.panels[selPanel]?.divider && editOutline !== selPanel && !selLocked && fDividerSlide && does('move') && (
        <DividerSlide key="divider-slide" d={design} id={selPanel} m={display.xf.get(selPanel) ?? IDM} tolAt={tolAt} />
      )}
      {multi && tool === 'select' && !picking && !folded && !jointsOn && !selAlso.some(locked) && fFloorGizmo && <GroupGizmo d={design} ids={selAlso} tolAt={tolAt} />}
      {selMotion && tool === 'select' && !picking && !folded && !jointsOn && editOutline !== selPanel && !selLocked && !multi && fPlacedGizmo && (
        <MotionHandles d={design} m={selMotion} xf={display.xf} tolAt={tolAt} job={selGrown ? 'size' : job} />
      )}
      {selPanel && tool === 'select' && !picking && !folded && !jointsOn && !selGrown && !selMotion && editOutline !== selPanel && !selLocked && design.panels[selPanel] && (
        design.panels[selPanel].place?.host ? (
          fPlacedGizmo && <>
            <PlacedGizmo d={design} p={design.panels[selPanel]} m={display.xf.get(selPanel) ?? IDM} tolAt={tolAt} job={job} />
            {does('turn') && <TurnRings d={design} p={design.panels[selPanel]} m={display.xf.get(selPanel) ?? IDM} />}
            {does('turn') && design.panels[selPanel].place?.pose === 'standing' && <PlacedFlip d={design} p={design.panels[selPanel]} m={display.xf.get(selPanel) ?? IDM} />}
          </>
        ) : (
          fFloorGizmo && <>
            <FloorGizmo d={design} p={design.panels[selPanel]} m={display.xf.get(selPanel) ?? IDM} tolAt={tolAt} job={job} />
            {does('turn') && design.panels[selPanel].place && <TurnRings d={design} p={design.panels[selPanel]} m={display.xf.get(selPanel) ?? IDM} />}
          </>
        )
      )}
      {sel?.kind === 'detail' && tool === 'select' && !folded && !jointsOn && !editOutline && !shapeLocked && fShapeGizmo && (
        <ShapeGizmo d={design} ids={sel.ids} m={display.xf.get(findDetail(design, sel.id)?.panel.id ?? '') ?? IDM} tolAt={tolAt} job={job} />
      )}
      {sel?.kind === 'detail' && sel.ids.length === 1 && tool === 'select' && !folded && !jointsOn && !editOutline && !shapeLocked && fShapeGizmo && <ShapeCorners d={design} id={sel.id} tolAt={tolAt} job={job} />}
      {!folded && <ContentsView d={design} xf={display.xf} hidden={hiddenIds} onDown={(c, e) => {
        if (tool !== 'select' || e.button !== 0 || inPreviewStage) return;
        e.stopPropagation();
        const base = design.panels[c.baseId];
        const hf = hostFace(design, c.baseId, 1);
        if (!base || !hf) return;
        setControls(false);
        const q = toLocal(hf.H, [e.point.x, e.point.y, e.point.z]);
        drag.current = { kind: 'content-move', id: c.id, plane: hf.plane, H: hf.H, start: q, at: { x: c.x, y: c.y } };
      }} />}
      {!folded && quick && <GuardOverlay d={design} panelId={inTxn ? (drawingId ? findDetail(design, drawingId)?.panel.id : sel?.kind === 'detail' ? findDetail(design, sel.id)?.panel.id : undefined) : undefined} xf={display.xf} />}
      {!folded && (fJoints || prefs.joints) && <SeamPills d={design} focus={prefs.joints ? focus : null} all={prefs.joints} xf={display.xf} openJoint={openJoint} hidden={hiddenIds} />}
      {drawRect && (
        <mesh position={[(drawRect.a[0] + drawRect.b[0]) / 2, 0.2, (drawRect.a[2] + drawRect.b[2]) / 2]} rotation={[-Math.PI / 2, 0, 0]} userData={{ noAO: true }}>
          <planeGeometry args={[Math.max(0.1, Math.abs(drawRect.b[0] - drawRect.a[0])), Math.max(0.1, Math.abs(drawRect.b[2] - drawRect.a[2]))]} />
          <meshBasicMaterial color={STAGE.selected} transparent opacity={0.35} />
        </mesh>
      )}
      {layer}
      <StageOrbit makeDefault enableDamping={false} enablePan={fPan} />
      {fDock && <GizmoHelper alignment={rtl ? 'bottom-left' : 'bottom-right'} margin={[CUBE_MARGIN[0], CUBE_MARGIN[1]]} renderPriority={quality === 'rich' ? 2 : 1}>
        <ViewCube faces={[t('cube.right'), t('cube.left'), t('cube.top'), t('cube.bottom'), t('cube.front'), t('cube.back')]} />
      </GizmoHelper>}
      {quality === 'rich' && <AOEffects />}
    </>
  );
}

/** three.js's ACES filmic tone mapping (tonemapping_pars_fragment), on a linear colour. */
function acesFilmic(c: [number, number, number], exposure: number): [number, number, number] {
  const v = c.map((x) => (x * exposure) / 0.6);
  // GLSL mat3(a, b, c) has columns a, b, c
  const inM = [[0.59719, 0.076, 0.0284], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]];
  const outM = [[1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]];
  const mul = (m: number[][], x: number[]) => [0, 1, 2].map((i) => m[0][i] * x[0] + m[1][i] * x[1] + m[2][i] * x[2]);
  const fit = (x: number) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
  const o = mul(outM, mul(inM, v).map(fit));
  return o.map((x) => Math.min(1, Math.max(0, x))) as [number, number, number];
}

/** three.js's Neutral tone mapping (Khronos PBR Neutral, tonemapping_pars_fragment), on a linear colour. */
function neutral(c: [number, number, number], exposure: number): [number, number, number] {
  const start = 0.8 - 0.04, desat = 0.15;
  let v = c.map((x) => x * exposure);
  const lo = Math.min(...v);
  const offset = lo < 0.08 ? lo - 6.25 * lo * lo : 0.04;
  v = v.map((x) => x - offset);
  const peak = Math.max(...v);
  if (peak < start) return v as [number, number, number];
  const d = 1 - start;
  const top = 1 - (d * d) / (peak + d - start);
  v = v.map((x) => (x * top) / peak);
  const g = 1 - 1 / (desat * (peak - top) + 1);
  return v.map((x) => Math.min(1, Math.max(0, x + (top - x) * g))) as [number, number, number];
}

/** The linear colour that comes out of the renderer's tone mapping as `target` (searched; ACES and Neutral). */
export function untoneMapped(target: THREE.Color, toneMapping: THREE.ToneMapping, exposure = 1): THREE.Color {
  const map = toneMapping === THREE.ACESFilmicToneMapping ? acesFilmic : toneMapping === THREE.NeutralToneMapping ? neutral : null;
  if (!map) return target.clone();
  const want: [number, number, number] = [target.r, target.g, target.b];
  let x: [number, number, number] = [...want];
  for (let i = 0; i < 200; i++) {
    const got = map(x, exposure);
    x = x.map((v, k) => Math.max(0, v + (want[k] - got[k]) * 1.5)) as [number, number, number];
  }
  return new THREE.Color(x[0], x[1], x[2]);
}

/** The floor grid. Rich quality draws it after its composite (see AOEffects), Simple quality with the scene. */
function FloorGrid() {
  return (
    <Grid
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
      userData={{ noAO: true }}
      ref={gridKeepsNoDepth}
    />
  );
}

/** Ambient occlusion (Rich quality): GTAO over the scene, widgets and lines left out. */
function AOEffects() {
  const { gl, scene, camera, size, invalidate } = useThree();
  // the floor grid's own scene: drawn through the composite (a half-float target without antialiasing) its
  // thin lines broke up into specks and faded, through a cut-out most of all; drawn straight to the screen
  // after it, behind what stands on the floor, it looks as it does in Simple quality
  const gridScene = useMemo(() => new THREE.Scene(), []);
  const depthOnly = useMemo(() => new THREE.MeshBasicMaterial({ colorWrite: false }), []);
  useEffect(() => () => depthOnly.dispose(), [depthOnly]);
  const composer = useMemo(() => {
    const c = new EffectComposer(gl);
    c.addPass(new RenderPass(scene, camera));
    const ao = new GTAOPass(scene, camera, size.width, size.height);
    ao.blendIntensity = 0.85;
    ao.updateGtaoMaterial({ radius: 14, distanceExponent: 1.5, thickness: 8, scale: 1, samples: 12 });
    ao.updatePdMaterial({ radius: 6, samples: 12 });
    // keep translucent helpers and on-top widgets out of the depth/normal pass
    const hidden: THREE.Object3D[] = [];
    const ov = (ao as unknown as { _overrideVisibility: () => void })._overrideVisibility.bind(ao);
    const rv = (ao as unknown as { _restoreVisibility: () => void })._restoreVisibility.bind(ao);
    (ao as unknown as { _overrideVisibility: () => void })._overrideVisibility = () => {
      ov();
      scene.traverse((o) => {
        if (o.visible && notSolid(o)) {
          o.visible = false;
          hidden.push(o);
        }
      });
    };
    (ao as unknown as { _restoreVisibility: () => void })._restoreVisibility = () => {
      rv();
      hidden.forEach((o) => (o.visible = true));
      hidden.length = 0;
    };
    c.addPass(ao);
    c.addPass(new OutputPass());
    return c;
  }, [gl, scene, camera]);
  useEffect(() => {
    composer.setSize(size.width, size.height);
    composer.setPixelRatio(gl.getPixelRatio());
    // on-demand rendering: draw again now that the passes exist
    invalidate();
    const id = setTimeout(invalidate, 50);
    return () => clearTimeout(id);
  }, [composer, size, gl]);
  useEffect(() => () => composer.dispose(), [composer]);
  // the output pass tone-maps the whole picture, background included (drawn straight to the
  // screen the background is not), which turned the stage grey: the background is drawn in
  // the colour that tone-maps back to the stage's own
  const stageBg = useMemo(() => untoneMapped(new THREE.Color(STAGE.bg), gl.toneMapping, gl.toneMappingExposure), [gl.toneMapping, gl.toneMappingExposure]);
  useFrame(() => {
    const bg = scene.background;
    const keep = bg instanceof THREE.Color ? bg.clone() : null;
    if (bg instanceof THREE.Color) bg.copy(stageBg);
    composer.render();
    if (bg instanceof THREE.Color && keep) bg.copy(keep);
    // the grid, against the depth of the solid parts (what Simple quality draws before it): see-through
    // helpers, lines and on-top widgets do not hide it there either
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.clearDepth();
    const show = hideNotSolid(scene);
    const back = scene.background;
    scene.background = null;
    scene.overrideMaterial = depthOnly;
    gl.render(scene, camera);
    scene.overrideMaterial = null;
    scene.background = back;
    show();
    gl.render(gridScene, camera);
    gl.autoClear = auto;
  }, 1);
  // the floor's shadow with the grid, over it
  return (
    <>
      {createPortal(<FloorGrid />, gridScene)}
      <GroundShadow into={gridScene} />
    </>
  );
}

/** The footprint of an open tray's base (it only places the walls): a dashed outline on the floor of the box. */
function BaseFootprint({ p, m }: { p: Panel; m: THREE.Matrix4 }) {
  const line = useMemo(() => {
    const ring = ownOutline(p).rings[0] ?? [];
    const pts = ring.map((e) => new THREE.Vector3(e.a.x, e.a.y, 0.3));
    if (pts.length) pts.push(pts[0].clone());
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: STAGE.selected, dashSize: 6, gapSize: 4, transparent: true }));
    l.computeLineDistances();
    l.userData.noAO = true;
    l.raycast = () => null;
    return l;
  }, [p]);
  useEffect(() => () => (line.geometry.dispose(), (line.material as THREE.Material).dispose()), [line]);
  const matrix = useMemo(() => m.clone().multiply(frameMatrix(p.frame)), [m, p.frame]);
  return (
    <group matrixAutoUpdate={false} matrix={matrix}>
      <primitive object={line} />
    </group>
  );
}

/** See-through: a board faded and writing no depth, so what is behind it shows (and back). */
const GHOSTLY = { transparent: true, opacity: 0.28, depthWrite: false } as const;
const SOLID = { transparent: false, opacity: 1, depthWrite: true } as const;

export function PanelObject(props: {
  d: Design;
  p: Panel;
  index: number;
  m: THREE.Matrix4;
  selected: boolean;
  /** 1 selected, 0.5 hovered, 0 normal, −1 dimmed (something else is selected). */
  emphasis: number;
  /** One of the boards the phone's sheet or step is about: drawn with a teal outline (the mockup's). */
  glow?: boolean;
  /** Drawn see-through (the stage's *See through*): faded, writing no depth, so the boards behind it show. */
  ghost?: boolean;
  hover: boolean;
  outlines: boolean;
  showEdges: boolean;
  /** Grow edges are offered (not while the joints are being looked at). */
  edges?: boolean;
  selDetails: string[];
  selEdge: string | null;
  tool: string;
  folded: boolean;
  onPanelDown: (e: ThreeEvent<PointerEvent>) => void;
  /** The Panel tool: the point under the pointer on this panel (to show which face it would draw on). */
  onHoverPoint?: (point: V3) => void;
  onDetailDown: (id: string) => (e: ThreeEvent<PointerEvent>) => void;
  onDouble: () => void;
  /** Outline editing: parts do not catch the pointer, so the vertex handles always can. */
  inert?: boolean;
  /** Reached by the through-cut being drawn or selected. */
  cutHit?: boolean;
  /** Through-cuts from other panels that reach this one. */
  through?: ThroughHit;
  /** View-only fold pullback notches trimmed along folded edges so curved fillets bridge flush. */
  extraNotches?: Record<string, Notch[]>;
  /** View-only outline segments suppressed along folded edges covered by curved fillets. */
  skipSegments?: { a: Vec2; b: Vec2 }[];
}) {
  const { d, p, selDetails, selEdge, tool } = props;
  const t = tOf(d, p.id);
  const sketcher = shown(useFeature('part.actions'));
  // the slab is rebuilt whenever its outline changes, whatever changed it: its
  // joints, a neighbour's slots, a fold-over's lock slots, a through-cut
  const shape = useMemo(() => panelShape(d, p, props.extraNotches ? { extraNotches: props.extraNotches } : {}), [d, p, props.extraNotches]);
  const shapeSig = useMemo(() => shapeKey(shape), [shape]);
  const geom = useMemo(() => shapeGeometry(shape), [shapeSig]);
  const removed = useMemo(() => !!props.through && removedByCut(d, p.id), [d, p.id, props.through]);
  const outline = useMemo(() => (props.outlines ? slabOutline(shape, 25, props.skipSegments) : null), [shapeSig, props.outlines, props.skipSegments]);
  const matrix = useMemo(() => props.m.clone().multiply(frameMatrix(p.frame)), [p.frame, props.m]);
  const [z0, z1] = faceZ(p, t);
  useEffect(() => () => geom.dispose(), [geom]);
  useEffect(() => () => outline?.dispose(), [outline]);
  const lift = props.emphasis === 1 ? 0.07 : props.emphasis === 0.5 ? 0.025 : props.emphasis === -1 ? -0.03 : 0;
  // card by its part in the box, as pacxio's preview colours it (its base green, a lid blue, a divider mint)
  const role = partRoles(d).get(p.id) ?? 'body';
  const isTopLid = Object.values(d.trays ?? {}).some((tr) => tr.top === 'tuck' && topLidId(tr) === p.id);
  const mats = useMemo(() => {
    const ghostly = props.ghost ? GHOSTLY : {};
    const c = stageColors(d, p.id, props.index, role, lift);
    const mKind = matOf(d, p.id).kind;
    const edgeKind = mKind === 'corrugated' || mKind === 'plywood' ? mKind : 'plain';
    const lidOffset = isTopLid ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {};
    return [
      groundShaded(new THREE.MeshStandardMaterial({ color: c.face, roughness: 0.86, metalness: 0, ...lidOffset, ...ghostly })),
      groundShaded(new THREE.MeshStandardMaterial({ color: c.edge, roughness: 0.92, metalness: 0, ...lidOffset, ...ghostly }), { edgeKind }),
    ];
  }, [d.material, d.materials, d.connections, p.id, p.material, props.index, lift, role, isTopLid, props.ghost]);
  useEffect(() => () => mats.forEach((x) => x.dispose()), [mats]);
  const free = panelEdges(p).filter((e) => segLength(e) >= MIN_PANEL && !isCurveKey(e.key) && edgeHasRoom(d, p.id, e.key, MIN_PANEL));
  // *Add from an edge* (the Workshop brief, milestone 2): this board's free edges are lit and named while its chooser is open
  const pick = useStore((s) => (s.edgePick?.panelId === p.id ? s.edgePick.focus ?? '' : null));
  return (
    <group matrixAutoUpdate={false} matrix={matrix}>
      <mesh
        geometry={geom}
        material={mats}
        castShadow={!props.ghost}
        receiveShadow={!props.ghost}
        onPointerDown={props.onPanelDown}
        raycast={props.inert ? NO_RAYCAST : THREE.Mesh.prototype.raycast}
        onPointerOver={(e) => {
          e.stopPropagation();
          if (useStore.getState().hoverPart !== p.id) useStore.getState().set({ hoverPart: p.id });
        }}
        onPointerOut={() => useStore.getState().hoverPart === p.id && useStore.getState().set({ hoverPart: null })}
        onPointerMove={props.onHoverPoint ? (e) => props.onHoverPoint!([e.point.x, e.point.y, e.point.z]) : undefined}
        onDoubleClick={(e) => {
          e.stopPropagation();
          props.onDouble();
        }}
        userData={{ panelId: p.id }}
      >
        {(props.selected || props.hover || props.cutHit) && (
          <MeshEdges geometry={geom} threshold={25} lineWidth={props.selected ? 2.6 : props.cutHit ? 2.2 : 1.6} color={props.cutHit ? '#d97706' : props.selected ? STAGE.selected : STAGE.hover} renderOrder={4} />
        )}
        {props.glow && !props.selected && !props.hover && !props.cutHit && <MeshEdges geometry={geom} threshold={25} lineWidth={2.2} color={STAGE_GLOW} renderOrder={4} />}
      </mesh>
      {removed && <RemovedGhost d={d} p={p} />}
      {props.through && tool === 'select' && !props.inert && <ThroughLinks p={p} hit={props.through} z0={z0} z1={z1} />}
      {outline && !props.selected && (
        <lineSegments geometry={outline} raycast={() => null}>
          <lineBasicMaterial color={STAGE.outline} transparent opacity={props.emphasis === -1 ? STAGE.outlineOpacity * 0.55 : STAGE.outlineOpacity} />
        </lineSegments>
      )}
      <FaceSlits d={d} p={p} zs={[z0 - 0.12, z1 + 0.12]} />
      {/* printed pictures (cut and print) on the face that is printed, cut to the board's outline */}
      <PanelPrints d={d} p={p} shape={shape} z0={z0} z1={z1} />
      {/* a picture dragged over this face: the face it would land on glows */}
      <DropGlow panelId={p.id} shape={shape} geom={geom} z0={z0} z1={z1} />
      {p.lines?.length ? <BoardLines p={p} zs={[z0 - 0.14, z1 + 0.14]} /> : null}
      {p.cellGrid && p.cellGrid.op !== 'cut' ? <PanelCellGrid3D d={d} p={p} zs={[z0 - 0.14, z1 + 0.14]} /> : null}
      {p.details.map((dt) => {
        const isSel = selDetails.includes(dt.id);
        // made in the 2D sketcher: a double-click opens it there again (Workshop)
        const again = dt.sketched && tool === 'select' && !props.folded && sketcher ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), editSketch({ kind: 'detail', id: dt.id }, p.id)) : undefined;
        const color = isSel ? STAGE.selected : dt.op === 'cut' ? '#5b4128' : dt.op === 'engrave' ? '#1c1c1c' : dt.op === 'add' ? '#2e8b57' : '#2f6feb';
        return (
          <group key={dt.id}>
            {detailContours(dt).map((c, i) => (
              <group key={i}>
                <DetailLines c={c} zs={[z0 - 0.15, z1 + 0.15]} color={color} />
                {!props.inert && <DetailHit c={c} z={z1 + 0.3} onDown={props.onDetailDown(dt.id)} onDouble={again} />}
                {!props.inert && <DetailHit c={c} z={z0 - 0.3} onDown={props.onDetailDown(dt.id)} onDouble={again} />}
              </group>
            ))}
          </group>
        );
      })}
      {(tool === 'select' || tool === 'wall') && props.edges !== false && !props.folded && !props.inert && free.map((e) => <EdgeHandle key={e.key} p={p} seg={e} t={t} z0={z0} z1={z1} show={props.showEdges} active={selEdge === e.key} pick={pick === null ? null : pick === e.key ? 'lit' : 'on'} />)}
    </group>
  );
}

const MAX_HIT_PIECES = 4;

/**
 * A free edge: invisible, screen-sized hit targets, a dashed hint when the
 * panel is in focus, and a "+ Grow" pill on hover. The targets leave a gap
 * around the edge's midpoint (and any push-pull anchor on it), so the width
 * and height arrows always win there; the pill follows the pointer along the
 * edge, kept out of those gaps.
 */
function EdgeHandle({ p, seg, t, z0, z1, show, active, pick }: { p: Panel; seg: EdgeSeg; t: number; z0: number; z1: number; show: boolean; active: boolean; pick?: 'on' | 'lit' | null }) {
  const tt = useT();
  const design = useStore((s) => s.design);
  const [hover, setHover] = useState(false);
  const [pillS, setPillS] = useState<number | null>(null);
  const hits = useRef<(THREE.Mesh | null)[]>([]);
  const live = useRef<boolean[]>([]);
  const gapMm = useRef(0);
  const rangesRef = useRef<[number, number][]>([]);
  const { camera, size } = useThree();
  const edge = seg.key;
  const L = segLength(seg);
  const mid = (z0 + z1) / 2;
  const dir = { x: (seg.b.x - seg.a.x) / (L || 1), y: (seg.b.y - seg.a.y) / (L || 1) };
  const gaps = useMemo(() => edgeGaps(p, seg), [p.w, p.h, seg.a.x, seg.a.y, seg.b.x, seg.b.y]);
  const at = (s: number): V3 => [seg.a.x + dir.x * s, seg.a.y + dir.y * s, mid];
  const pos = at(L / 2);
  const rot: [number, number, number] = [0, 0, Math.atan2(seg.b.y - seg.a.y, seg.b.x - seg.a.x)];
  useFrame(() => {
    const m0 = hits.current[0];
    if (!m0?.parent) return;
    const wp = m0.parent.localToWorld(new THREE.Vector3(...pos));
    const px = mmPerPx(camera, size.height, wp);
    const k = Math.max(2, 14 * px);
    gapMm.current = EDGE_GAP_PX * px;
    const ranges = edgeHitRanges(L, gaps, gapMm.current, EDGE_MIN_HIT_PX * px);
    rangesRef.current = ranges;
    for (let i = 0; i < MAX_HIT_PIECES; i++) {
      const m = hits.current[i];
      if (!m) continue;
      const r = ranges[i];
      live.current[i] = !!r;
      if (!r) continue;
      m.position.set(...at((r[0] + r[1]) / 2));
      m.scale.set(r[1] - r[0], k, t + k);
    }
  });
  const line = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(seg.a.x, seg.a.y, z1 + 0.2), new THREE.Vector3(seg.b.x, seg.b.y, z1 + 0.2)]);
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: STAGE.selected, dashSize: 4, gapSize: 3, depthTest: false, transparent: true }));
    l.computeLineDistances();
    l.renderOrder = 6;
    l.userData.noAO = true;
    return l;
  }, [seg.a.x, seg.a.y, seg.b.x, seg.b.y, z1]);
  useEffect(() => () => (line.geometry.dispose(), (line.material as THREE.Material).dispose()), [line]);
  const raycasters = useMemo(
    () =>
      Array.from({ length: MAX_HIT_PIECES }, (_, i) =>
        function (this: THREE.Mesh, rc: THREE.Raycaster, out: THREE.Intersection[]) {
          if (live.current[i]) THREE.Mesh.prototype.raycast.call(this, rc, out);
        },
      ),
    [],
  );
  const ray = useRayFromScreen();
  /** Where along the edge (mm from its start) the pointer is, snapped to the edge's targets (Alt, or smart snapping off: the grid). */
  const spanAt = (clientX: number, clientY: number, A: THREE.Vector3, D: THREE.Vector3, ev: { altKey: boolean }): number => {
    const sRaw = Math.max(0, Math.min(L, closestOnLine(ray(clientX, clientY), A, D)));
    const tol = SNAP_PX * mmPerPx(camera, size.height, A.clone().addScaledVector(D, sRaw));
    const sn = noSmartSnap(ev) ? null : snapTo(sRaw, spanTargets(useStore.getState().design, p.id, edge), tol);
    return Math.max(0, Math.min(L, sn ?? gridSnap(sRaw, ev)));
  };
  const startSpanPick = (ev: ThreeEvent<PointerEvent>) => {
    const parent = hits.current[0]?.parent;
    if (!parent) return;
    const A = parent.localToWorld(new THREE.Vector3(seg.a.x, seg.a.y, mid)), B = parent.localToWorld(new THREE.Vector3(seg.b.x, seg.b.y, mid));
    const D = B.clone().sub(A).normalize();
    const st = useStore.getState();
    const s = spanAt(ev.nativeEvent.clientX, ev.nativeEvent.clientY, A, D, ev.nativeEvent);
    const sp = st.spanPick;
    // the second of two Cmd/Ctrl-clicks on this edge sets the end
    if (sp && sp.panelId === p.id && sp.edge === edge && sp.s1 === null) {
      if (Math.abs(s - sp.s0) >= MIN_PANEL) st.setGrow({ span: [Math.min(sp.s0, s), Math.max(sp.s0, s)], sketch: null });
      st.set({ spanPick: null });
      return;
    }
    if (!(st.selection?.kind === 'edge' && st.selection.panelId === p.id && st.selection.edge === edge)) st.select({ kind: 'edge', panelId: p.id, edge });
    st.set({ spanPick: { panelId: p.id, edge, s0: s, s1: s, typed: '' } });
    const { controls } = (three as unknown as { controls: { enabled: boolean } | null });
    if (controls) controls.enabled = false;
    const move = (e: PointerEvent) => {
      const cur = useStore.getState().spanPick;
      if (!cur || cur.s1 === null) return;
      const s1 = spanAt(e.clientX, e.clientY, A, D, e);
      useStore.getState().set({ spanPick: { ...cur, s1 } });
      if (Math.abs(s1 - cur.s0) >= MIN_PANEL) useStore.getState().setGrow({ span: [Math.min(cur.s0, s1), Math.max(cur.s0, s1)], sketch: null });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (controls) controls.enabled = true;
      const cur = useStore.getState().spanPick;
      if (!cur) return;
      // hardly moved: a click; the next Cmd/Ctrl-click (or a typed distance) sets the end
      if (cur.s1 === null || Math.abs(cur.s1 - cur.s0) < MIN_PANEL) useStore.getState().set({ spanPick: { ...cur, s1: null } });
      else useStore.getState().set({ spanPick: null });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const three = useThree();
  const follow = (ev: ThreeEvent<PointerEvent>) => {
    const parent = hits.current[0]?.parent;
    if (!parent) return;
    const l = parent.worldToLocal(ev.point.clone());
    const s = (l.x - seg.a.x) * dir.x + (l.y - seg.a.y) * dir.y;
    setPillS(clampToRanges(s, rangesRef.current));
  };
  const taught = useStore((s) => !!s.tour && litEdges(s).includes(`${p.id} ${edge}`));
  const lit = hover || active || taught || pick === 'lit';
  const pill = at(pillS ?? clampToRanges(L * 0.3, rangesRef.current) ?? L * 0.3);
  const setPickFocus = (on: boolean) => {
    const ep = useStore.getState().edgePick;
    if (ep && ep.panelId === p.id && (on || ep.focus === edge)) useStore.getState().set({ edgePick: { ...ep, focus: on ? edge : null } });
  };
  return (
    <>
      {raycasters.map((rc, i) => (
        <mesh
          key={i}
          ref={(m) => void (hits.current[i] = m)}
          position={pos}
          rotation={rot}
          visible={false}
          raycast={rc}
          onPointerOver={(ev) => (ev.stopPropagation(), setHover(true), follow(ev), pick && setPickFocus(true))}
          onPointerMove={follow}
          onPointerOut={() => (setHover(false), pick && setPickFocus(false))}
          onPointerDown={(ev) => {
            if (ev.button !== 0) return;
            ev.stopPropagation();
            if (useMatePick.getState().pick) return void pickEdge(useStore.getState().design, p.id, edge);
            const ne = ev.nativeEvent;
            const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
            // Cmd-drag (Mac) / Ctrl-drag: pick the part of the edge to grow on (milestone 35)
            if ((mac ? ne.metaKey : ne.ctrlKey) && shown(featureState('grow.advanced'))) return startSpanPick(ev);
            useStore.getState().select({ kind: 'edge', panelId: p.id, edge });
          }}
          userData={{ edgeHit: edge }}
        >
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial />
        </mesh>
      ))}
      {(show || lit || !!pick) && <primitive object={line} raycast={() => null} />}
      {pick && (
        // a named tag at each free edge while the chooser is open: a tap target without hover, beside the size handles
        <StageHtml position={at(L / 2)} hideUnderChrome={false}>
          <button
            className={`edge-tag ${pick === 'lit' ? 'lit' : ''}`}
            onPointerDown={(ev) => ev.stopPropagation()}
            onMouseEnter={() => setPickFocus(true)}
            onMouseLeave={() => setPickFocus(false)}
            onClick={() => chooseEdge(p.id, edge)}
            data-testid={`edge-tag-${edge}`}
          >
            <Icon name="plus" /> {tt('grow.edgeRow', { edge: edgeLabel(design, p.id, edge, tt) })}
          </button>
        </StageHtml>
      )}
      {lit && (
        <mesh position={pos} rotation={rot} renderOrder={7} raycast={() => null} userData={{ noAO: true }}>
          <boxGeometry args={[L, 1.2, t + 1.2]} />
          <meshBasicMaterial color={active ? STAGE.selected : STAGE.hover} transparent opacity={0.9} depthTest={false} />
        </mesh>
      )}
      {hover && !active && !pick && (
        <StageHtml position={[pill[0], pill[1], z1 + 1]} style={{ pointerEvents: 'none' }}>
          <span className="w-grow" data-testid="grow-pill" data-s={Math.round((pillS ?? 0) * 10) / 10} data-gap={Math.round(gapMm.current * 10) / 10} data-len={Math.round(L * 10) / 10}>
            <Icon name="plus" /> {tt('edge.growHere')}
          </span>
        </StageHtml>
      )}
    </>
  );
}

/** With the Board tool over the floor: a small square at the snapped point under the pointer (milestone 42). */
function FloorHover({ at }: { at: V3 }) {
  const geom = useMemo(() => {
    return new THREE.BufferGeometry().setFromPoints([[-7, -7], [7, -7], [7, 7], [-7, 7]].map(([x, y]) => new THREE.Vector3(x, 0, y)));
  }, []);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <ScreenSized position={[at[0], 0.3, at[2]]}>
      <lineLoop geometry={geom} raycast={() => null} renderOrder={7}>
        <lineBasicMaterial color={STAGE.hover} depthTest={false} transparent opacity={0.95} />
      </lineLoop>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} renderOrder={6} userData={{ noAO: true, floorHover: true }}>
        <planeGeometry args={[14, 14]} />
        <meshBasicMaterial color={STAGE.hover} transparent opacity={0.3} depthTest={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </ScreenSized>
  );
}

/**
 * What goes inside (milestone 40): each placed object as a translucent block
 * resting on its box's floor, green when it fits its compartment, amber with
 * the room it still needs when it does not. Drag one to move it.
 */
function ContentsView({ d, xf, hidden, onDown }: { d: Design; xf: Map<string, THREE.Matrix4>; hidden?: Set<string>; onDown: (c: Content, e: ThreeEvent<PointerEvent>) => void }) {
  const t = useT();
  const items = (d.contents ?? []).filter((c) => d.panels[c.baseId] && !hidden?.has(c.baseId));
  if (!items.length) return null;
  return (
    <>
      {items.map((c) => {
        const base = d.panels[c.baseId];
        const fit = contentFit(d, c);
        const b = bundleSize(d, c);
        const z = tOf(d, c.baseId);
        const m = (xf.get(c.baseId) ?? IDM).clone().multiply(frameMatrix(base.frame));
        const need = [fit.need.w && t('inside.needW', { n: fmtNum(fit.need.w, 1) }), fit.need.d && t('inside.needD', { n: fmtNum(fit.need.d, 1) }), fit.need.h && t('inside.needH', { n: fmtNum(fit.need.h, 1) })].filter(Boolean).join(', ');
        return (
          <group key={c.id} matrixAutoUpdate={false} matrix={m} userData={{ noAO: true, content: c.id, fits: fit.ok }}>
            <mesh position={[c.x, c.y, z + b.h / 2 + 0.2]} onPointerDown={(e) => onDown(c, e)} renderOrder={4}>
              <boxGeometry args={[b.w, b.d, b.h]} />
              <meshStandardMaterial color={fit.ok ? '#3bb273' : '#e0a030'} transparent opacity={0.45} depthWrite={false} />
              <Edges key={`${b.w}x${b.d}x${b.h}`} color={fit.ok ? '#1f7a4a' : '#9a6400'} />
            </mesh>
            <StageHtml position={[c.x, c.y, z + b.h + 4]} style={{ pointerEvents: 'none' }}>
              <span className={`w-dim ghost content-tag ${fit.ok ? 'ok' : 'no'}`} data-testid="content-tag" data-object={c.object} data-ok={fit.ok}>
                {(c.count ?? 1) > 1 ? `${c.count} × ` : ''}
                {t(objectById(c.object).key)} {fit.ok ? '✓' : fit.cell ? `· ${need}` : `· ${t('inside.noCell')}`}
              </span>
            </StageHtml>
          </group>
        );
      })}
    </>
  );
}

/**
 * Quick build's guardrails on the stage (milestone 39): while a shape is being
 * dragged, the keep-out zones of its panel as a faint amber line; when an
 * edit was kept from one, a tooltip saying why.
 */
function GuardOverlay({ d, panelId, xf }: { d: Design; panelId?: string; xf: Map<string, THREE.Matrix4> }) {
  const t = useT();
  const note = useStore((s) => s.guardNote);
  // Guided's words for the same tip (milestone 108): side, corner teeth, the next cut-out
  const guidedWords = isGuided(useMode());
  const [, tick] = useState(0);
  useEffect(() => {
    if (!note) return;
    const h = setTimeout(() => tick((x) => x + 1), 2600);
    return () => clearTimeout(h);
  }, [note]);
  const zones = useMemo(() => (panelId ? keepOutZones(d, panelId) : null), [d, panelId]);
  const lines = useMemo(() => {
    if (!zones || !panelId) return null;
    const p = d.panels[panelId];
    const z = tOf(d, panelId) + 0.4;
    const ring = (pts: P2[]) => pts.map((q) => new THREE.Vector3(...toWorld(p.frame, q.x, q.y, z)));
    const geo = (pts: THREE.Vector3[]) => new THREE.BufferGeometry().setFromPoints([...pts, pts[0]]);
    return [zones.inset, ...zones.holes].filter((r) => r.length > 2).map((r) => geo(ring(r)));
  }, [zones, d, panelId]);
  useEffect(() => () => lines?.forEach((g) => g.dispose()), [lines]);
  const f = note && Date.now() - note.at < 2500 ? findDetail(d, note.detailId) : null;
  const m = panelId ? (xf.get(panelId) ?? IDM) : IDM;
  return (
    <>
      {lines && (
        <group matrixAutoUpdate={false} matrix={m} userData={{ noAO: true }}>
          {lines.map((g, i) => (
            <line key={i}>
              <primitive object={g} attach="geometry" />
              <lineBasicMaterial color="#d08a1a" transparent opacity={0.75} depthTest={false} />
            </line>
          ))}
        </group>
      )}
      {f && note && (
        <StageHtml position={W(xf.get(f.panel.id) ?? IDM, f.panel.frame, f.detail.cx, f.detail.cy + f.detail.h / 2 + 4, tOf(d, f.panel.id))} style={{ pointerEvents: 'none' }}>
          <span className="guard-tip" data-testid="guard-tip" data-why={note.why}>
            {t(`${guidedWords ? 'g.guard' : 'guard'}.${note.why}`, { mm: fmtNum(note.mm, 1) })}
          </span>
        </StageHtml>
      )}
    </>
  );
}

/** Rounded bend along a fold, with the crease (score line) on its outside. */
export function BendBead({ b, d, index, outlines }: { b: Bend; d: Design; index: number; outlines: boolean }) {
  const q = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.axis), [b.axis]);
  const role = partRoles(d).get(b.panelId) ?? 'body';
  const color = useMemo(() => stageColors(d, b.panelId, Math.max(0, index), role).face, [d.material, d.materials, d.panels[b.panelId]?.material, b.panelId, index, role]);
  const beadMat = useMemo(() => groundShaded(new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide })), [color]);
  useEffect(() => () => beadMat.dispose(), [beadMat]);
  const crease = useMemo(() => {
    const p0 = b.pivot.clone().addScaledVector(b.crease, b.radius * 1.04).addScaledVector(b.axis, -b.length / 2);
    const p1 = p0.clone().addScaledVector(b.axis, b.length);
    const g = new THREE.BufferGeometry().setFromPoints([p0, p1]);
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: '#2f6feb', dashSize: b.mountain ? 6 : 3, gapSize: b.mountain ? 2 : 2 }));
    l.computeLineDistances();
    l.userData.noAO = true;
    return l;
  }, [b]);
  useEffect(() => () => (crease.geometry.dispose(), (crease.material as THREE.Material).dispose()), [crease]);
  return (
    <>
      <mesh position={b.pivot} quaternion={q} raycast={() => null}>
        <cylinderGeometry args={[b.radius, b.radius, b.length, 20, 1, true]} />
        <primitive object={beadMat} attach="material" />
      </mesh>
      {outlines && <primitive object={crease} raycast={() => null} />}
    </>
  );
}

/** Smooth curved fillets bridging folded panels, tray corners, seams, and hinged flaps. */
export function FoldFillets({
  d,
  xf,
  foldT,
  shut,
  selected,
  closeK,
  pullbacks,
  hidden,
  outlines,
  through = null,
}: {
  d: Design;
  xf: Map<string, THREE.Matrix4>;
  foldT: number;
  shut: Record<string, boolean>;
  selected: string;
  closeK?: number;
  pullbacks?: PanelFoldData;
  hidden?: Set<string>;
  outlines: boolean;
  /** See-through: the boards that stay solid (a fold between two others is faded); null = all solid. */
  through?: Set<string> | null;
}) {
  const faceMats = useMemo(
    () =>
      [false, true].map((g) =>
        groundShaded(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            vertexColors: true,
            roughness: 0.86,
            metalness: 0,
            ...(g ? GHOSTLY : {}),
          }),
          { creaseAO: true },
        ),
      ) as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial],
    [],
  );
  useEffect(() => () => faceMats.forEach((m) => m.dispose()), [faceMats]);

  const edgePool = useMemo(() => {
    const cache = new Map<string, THREE.MeshStandardMaterial>();
    return {
      get(kind: 'plain' | 'corrugated' | 'plywood', color: THREE.Color, ghost = false): THREE.MeshStandardMaterial {
        const key = `${kind}:${color.getHexString()}:${ghost}`;
        let m = cache.get(key);
        if (!m) {
          m = groundShaded(
            new THREE.MeshStandardMaterial({
              color,
              vertexColors: false,
              roughness: 0.92,
              metalness: 0,
              ...(ghost ? GHOSTLY : {}),
            }),
            { edgeKind: kind },
          );
          cache.set(key, m);
        }
        return m;
      },
      dispose() {
        cache.forEach((m) => m.dispose());
        cache.clear();
      },
    };
  }, [d.material, d.materials, d.panels, d.connections]);
  useEffect(() => () => edgePool.dispose(), [edgePool]);

  const items = useMemo(() => {
    const selList = selected ? selected.split(' ') : [];
    const flapTByKey = new Map<string, number>();
    for (const c of Object.values(d.connections)) {
      c.geom?.flaps3d.forEach((f, i) => {
        flapTByKey.set(`${c.id}:${i}`, stageFlapT(d, c.id, f, { foldT, shut, selected: selList, closeK }));
      });
    }
    for (const h of edgeFeatures(d)) {
      h.out.hinged.forEach((_, i) => {
        flapTByKey.set(`${h.panelId}:${h.key}:${i}`, foldT);
      });
    }
    const built = buildFoldFillets(d, xf, foldT, flapTByKey, pullbacks);
    if (!hidden?.size) return built;
    const kept = [];
    for (const item of built) {
      if (hidden.has(item.panelA) || hidden.has(item.panelB)) item.geom.dispose();
      else kept.push(item);
    }
    return kept;
  }, [d, xf, foldT, shut, selected, closeK, pullbacks, hidden]);
  useEffect(() => () => items.forEach((x) => x.geom.dispose()), [items]);

  const rendered = useMemo(
    () =>
      items.map((item) => {
        const mKind = matOf(d, item.panelA).kind;
        const edgeKind = mKind === 'corrugated' || mKind === 'plywood' ? mKind : 'plain';
        const edgeColor = stageColors(d, item.panelA, item.indexA, item.roleA).edge;
        const ghost = !!through && !through.has(item.panelA) && !through.has(item.panelB);
        return { item, ghost, mats: [faceMats[ghost ? 1 : 0], edgePool.get(edgeKind, edgeColor, ghost)] as [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] };
      }),
    [items, d, faceMats, edgePool, through],
  );

  const unfolding = foldT < 0.999;
  const creaseLines = useMemo(() => {
    if (!outlines || !items.length) return [];
    if (!unfolding) {
      const pts: number[] = [];
      for (const it of items) {
        const [a, b] = it.apexLine;
        pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const m = new THREE.LineBasicMaterial({ color: STAGE.outline, transparent: true, opacity: 0.22 });
      const ls = new THREE.LineSegments(g, m);
      ls.raycast = NO_RAYCAST;
      ls.userData.noAO = true;
      return [ls];
    }
    const mPts: number[] = [];
    const vPts: number[] = [];
    for (const it of items) {
      const [a, b] = it.apexLine;
      (it.mountain ? mPts : vPts).push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const out: THREE.LineSegments[] = [];
    const make = (pts: number[], dashSize: number) => {
      if (!pts.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const m = new THREE.LineDashedMaterial({ color: '#2f6feb', dashSize, gapSize: 2, transparent: true, opacity: 0.35 });
      const ls = new THREE.LineSegments(g, m);
      ls.computeLineDistances();
      ls.raycast = NO_RAYCAST;
      ls.userData.noAO = true;
      out.push(ls);
    };
    make(mPts, 6);
    make(vPts, 3);
    return out;
  }, [items, outlines, unfolding]);
  useEffect(
    () => () => {
      for (const ls of creaseLines) {
        ls.geometry.dispose();
        (ls.material as THREE.Material).dispose();
      }
    },
    [creaseLines],
  );

  return (
    <>
      {rendered.map(({ item, mats, ghost }) => (
        <mesh key={item.key} geometry={item.geom} material={mats} castShadow={!ghost} receiveShadow={!ghost} raycast={NO_RAYCAST} />
      ))}
      {creaseLines.map((ls, i) => (
        <primitive key={i} object={ls} raycast={NO_RAYCAST} />
      ))}
    </>
  );
}

type GuideState = { panelId: string; guides: Guide[]; targets: { x: number; y: number }[] };

/** Snap guides and the active target, drawn on the panel's outer faces. */
function SnapGuides({ p, t, g }: { p: Panel; t: number; g: GuideState }) {
  const [z0, z1] = faceZ(p, t);
  const obj = useMemo(() => {
    const grp = new THREE.Group();
    const mat = new THREE.LineBasicMaterial({ color: '#e11d48', depthTest: false });
    for (const z of [z0 - 0.4, z1 + 0.4]) {
      for (const gd of g.guides) grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(gd.a.x, gd.a.y, z), new THREE.Vector3(gd.b.x, gd.b.y, z)]), mat));
      for (const tp of g.targets) {
        const r = 2;
        grp.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 16 }, (_, i) => new THREE.Vector3(tp.x + r * Math.cos((i * Math.PI) / 8), tp.y + r * Math.sin((i * Math.PI) / 8), z))), mat));
      }
    }
    grp.renderOrder = 10;
    grp.userData.noAO = true;
    return grp;
  }, [g, z0, z1]);
  useEffect(() => () => obj.traverse((o) => (o as THREE.Line).geometry?.dispose()), [obj]);
  return (
    <group matrixAutoUpdate={false} matrix={frameMatrix(p.frame)}>
      <primitive object={obj} raycast={() => null} />
    </group>
  );
}

/** While a net is unfolded: where it would overlap when flat (milestone 35), in red on its root panel's plane. */
/**
 * SHAPES_STUDIO_PLAN.md E2: the shape's faces a made model leaves out, lit where they should be (a problem in the cut
 * step until the model is made again).
 */
function UncoveredFaces({ faces }: { faces: { key: string; pts: V3[] }[] }) {
  const items = useMemo(
    () =>
      faces.flatMap((f) => {
        const P = f.pts.map((q) => new THREE.Vector3(...q));
        if (P.length < 3) return [];
        // the face's plane (Newell's normal) and a basis in it
        const n = new THREE.Vector3();
        P.forEach((a, i) => {
          const b = P[(i + 1) % P.length];
          n.x += (a.y - b.y) * (a.z + b.z);
          n.y += (a.z - b.z) * (a.x + b.x);
          n.z += (a.x - b.x) * (a.y + b.y);
        });
        if (n.lengthSq() < 1e-12) return [];
        n.normalize();
        const u = P[1].clone().sub(P[0]).normalize();
        const v = n.clone().cross(u);
        const m = new THREE.Matrix4().makeBasis(u, v, n).setPosition(P[0].clone().addScaledVector(n, 0.3));
        const flat = P.map((q) => new THREE.Vector2(q.clone().sub(P[0]).dot(u), q.clone().sub(P[0]).dot(v)));
        const g = new THREE.ShapeGeometry(new THREE.Shape(flat));
        const line = new THREE.BufferGeometry().setFromPoints([...flat, flat[0]].map((q) => new THREE.Vector3(q.x, q.y, 0)));
        return [{ key: f.key, g, line, m }];
      }),
    [faces],
  );
  useEffect(() => {
    // for the browser tests: how many faces are lit
    const hook = (window as unknown as { __cutforge?: { litFaces?: number } }).__cutforge;
    if (hook) hook.litFaces = items.length;
    return () => {
      items.forEach((x) => (x.g.dispose(), x.line.dispose()));
      if (hook) hook.litFaces = 0;
    };
  }, [items]);
  return (
    <>
      {items.map((x) => (
        <group key={x.key} matrixAutoUpdate={false} matrix={x.m} userData={{ uncovered: x.key }}>
          <mesh geometry={x.g} raycast={() => null} renderOrder={12}>
            <meshBasicMaterial color="#dc2626" transparent opacity={0.4} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
          <lineLoop geometry={x.line} raycast={() => null} renderOrder={13}>
            <lineBasicMaterial color="#b91c1c" transparent opacity={0.95} depthTest={false} />
          </lineLoop>
        </group>
      ))}
    </>
  );
}

function NetOverlapMarks({ d, xf }: { d: Design; xf: Map<string, THREE.Matrix4> }) {
  const list = useMemo(() => netOverlaps(d), [d]);
  const items = useMemo(
    () =>
      list.flatMap((o, k) => {
        const root = d.panels[o.net];
        if (!root) return [];
        const z = tOf(d, root.id) + 0.3;
        return o.region.map((r, j) => {
          const shape = new THREE.Shape(r.map((q) => new THREE.Vector2(q.x, q.y)));
          const g = new THREE.ShapeGeometry(shape);
          const m = (xf.get(root.id) ?? IDM).clone().multiply(frameMatrix(root.frame)).multiply(new THREE.Matrix4().makeTranslation(0, 0, z * root.frame.side));
          return { key: `${k}.${j}`, g, m };
        });
      }),
    [list, xf, d],
  );
  useEffect(() => () => items.forEach((x) => x.g.dispose()), [items]);
  return (
    <>
      {items.map((x) => (
        <mesh key={x.key} geometry={x.g} matrixAutoUpdate={false} matrix={x.m} raycast={() => null} renderOrder={12} userData={{ netOverlap: true }}>
          <meshBasicMaterial color="#dc2626" transparent opacity={0.6} side={THREE.DoubleSide} depthTest={false} />
        </mesh>
      ))}
    </>
  );
}

export function Flaps({
  d,
  xf,
  foldT,
  shut,
  selected,
  closeK,
  hidden = '',
  outlines = true,
  through = null,
}: {
  d: Design;
  xf: Map<string, THREE.Matrix4>;
  foldT: number;
  shut: Record<string, boolean>;
  selected: string;
  closeK?: number;
  hidden?: string;
  outlines?: boolean;
  /** See-through: the boards whose flaps stay solid; null = all solid. */
  through?: Set<string> | null;
}) {
  const staticFlaps = useMemo(() => {
    const out: {
      key: string;
      f: Flap3d;
      connId: string | null;
      owner: string;
      on: string;
      geom: THREE.BufferGeometry;
      outline: THREE.BufferGeometry | null;
      mats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
    }[] = [];
    const roles = partRoles(d);
    // card's flaps as pacxio's preview colours them: a glue flap lavender, a dust flap pale yellow, a tuck peach
    const makeMats = (owner: string, index: number, role: StageRole): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] => {
      const c = stageColors(d, owner, index, role, -0.04);
      const mKind = matOf(d, owner).kind;
      const edgeKind = mKind === 'corrugated' || mKind === 'plywood' ? mKind : 'plain';
      return [
        groundShaded(new THREE.MeshStandardMaterial({ color: c.face, roughness: 0.88, metalness: 0 }), { cavity: 0.95 }),
        groundShaded(new THREE.MeshStandardMaterial({ color: c.edge, roughness: 0.92, metalness: 0 }), { edgeKind, cavity: 0.95 }),
      ];
    };
    const pushFlap = (key: string, f: Flap3d, connId: string | null, p: Panel, owner: string, role: StageRole) => {
      const index = d.order.indexOf(owner);
      const fp = f.frame ? { ...p, frame: f.frame } : p;
      const skipEdge = flapBaseEdge(d, f) ?? undefined;
      const geom = flapGeometry(fp, f.poly, f.z0, f.z1);
      const outlineGeom = flapOutline(f.poly, fp, f.z0, f.z1, skipEdge);
      const outline = outlineGeom.getAttribute('position').count > 0 ? outlineGeom : (outlineGeom.dispose(), null);
      out.push({ key, f, connId, owner, on: f.panelId, geom, outline, mats: makeMats(owner, index, role) });
    };
    for (const c of Object.values(d.connections)) {
      c.geom?.flaps3d.forEach((f, i) => {
        const p = d.panels[f.panelId];
        if (!p) return;
        // coloured as the panel it is cut from, moving with it in the fold view
        const owner = f.owner && d.panels[f.owner] ? f.owner : f.panelId;
        const role: StageRole = c.kind === 'glue' || c.kind === 'lock' || c.kind === 'gusset' ? 'glue' : f.endOf || f.planeOf ? 'dust' : c.kind === 'closure' ? 'tuck' : roles.get(owner) ?? 'body';
        pushFlap(`${c.id}:${i}`, f, c.id, p, owner, role);
      });
    }
    // shaped flaps folded about their crease (milestone 112)
    for (const h of edgeFeatures(d)) {
      h.out.hinged.forEach((f, i) => {
        const p = d.panels[f.panelId];
        if (!p) return;
        pushFlap(`${h.panelId}:${h.key}:${i}`, f, null, p, p.id, roles.get(p.id) ?? 'body');
      });
    }
    return out;
  }, [d.connections, d.panels, d.order, d.trays, d.material, d.materials]);
  useEffect(
    () => () => {
      for (const x of staticFlaps) {
        x.geom.dispose();
        x.outline?.dispose();
        x.mats.forEach((m) => m.dispose());
      }
    },
    [staticFlaps],
  );
  // a hidden board's flaps go with it (the parts list's *Show only these*)
  const posedFlaps = useMemo(() => {
    const off = hidden ? new Set(hidden.split(',')) : null;
    const selList = selected ? selected.split(' ') : [];
    const out: ((typeof staticFlaps)[number] & { matrix: THREE.Matrix4 })[] = [];
    for (const x of staticFlaps) {
      if (off && (off.has(x.owner) || off.has(x.on))) continue;
      // milestone 152: a tray's top flaps stand open like its lid (stageFlapT)
      const t = x.connId !== null ? stageFlapT(d, x.connId, x.f, { foldT, shut, selected: selList, closeK }) : foldT;
      out.push({ ...x, matrix: flapMatrix(d, x.f, xf, t) });
    }
    return out;
  }, [staticFlaps, d, xf, foldT, shut, selected, closeK, hidden]);
  // each flap has its own materials: faded with its board
  const ghostOf = (x: (typeof staticFlaps)[number]) => !!through && !through.has(x.owner) && !through.has(x.on);
  useEffect(() => {
    for (const x of staticFlaps) {
      const g = ghostOf(x);
      for (const m of x.mats) {
        if (m.transparent === g) continue;
        Object.assign(m, g ? GHOSTLY : SOLID);
        m.needsUpdate = true;
      }
    }
  });
  return (
    <>
      {posedFlaps.map((x) => (
        <group key={x.key} matrixAutoUpdate={false} matrix={x.matrix}>
          <mesh geometry={x.geom} material={x.mats} castShadow={!ghostOf(x)} receiveShadow={!ghostOf(x)} raycast={NO_RAYCAST} userData={{ flapOwner: x.owner, flapOn: x.on }} />
          {outlines !== false && x.outline && (
            <lineSegments geometry={x.outline} raycast={NO_RAYCAST}>
              <lineBasicMaterial color={STAGE.outline} transparent opacity={STAGE.outlineOpacity * 0.8} />
            </lineSegments>
          )}
        </group>
      ))}
    </>
  );
}

/** A joint's slits in this board (a slit lock's, a tuck lock's), as dark lines on both faces (milestone 74). */
function FaceSlits({ d, p, zs }: { d: Design; p: Panel; zs: number[] }) {
  const slits = faceSlits(d, p);
  const key = slits.map((l) => `${l.a.x.toFixed(2)},${l.a.y.toFixed(2)},${l.b.x.toFixed(2)},${l.b.y.toFixed(2)}`).join(' ');
  const geom = useMemo(() => {
    if (!slits.length) return null;
    const pts = zs.flatMap((z) => slits.flatMap((l) => [new THREE.Vector3(l.a.x, l.a.y, z), new THREE.Vector3(l.b.x, l.b.y, z)]));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [key, zs[0], zs[1]]);
  useEffect(() => () => geom?.dispose(), [geom]);
  if (!geom) return null;
  return (
    <lineSegments geometry={geom} raycast={() => null} userData={{ faceSlits: slits.length }}>
      <lineBasicMaterial color="#1c1c1c" />
    </lineSegments>
  );
}

/** Lines drawn on a board (milestone 83) on both its faces: clipped to it, coloured by type, dashed where they are dashed in the file. */
const LINE_COLOR: Record<LineType, string> = { cut: '#5b4128', crease: '#2f6feb', perf: '#5b4128', cutcrease: '#7a4a9c', guide: '#16a34a', engrave: '#4a3728' };
function BoardLines({ p, zs }: { p: Panel; zs: number[] }) {
  const objs = useMemo(() => {
    const out: THREE.Line[] = [];
    for (const ln of p.lines ?? []) {
      const dashed = ln.type === 'perf' || ln.type === 'cutcrease' || ln.type === 'guide';
      for (const pl of clippedLine(p, ln))
        for (const z of zs) {
          const g = new THREE.BufferGeometry().setFromPoints(pl.map((q) => new THREE.Vector3(q.x, q.y, z)));
          const m = dashed ? new THREE.LineDashedMaterial({ color: LINE_COLOR[ln.type], dashSize: ln.type === 'perf' ? (ln.dash?.[0] ?? 1.5) : 4, gapSize: ln.type === 'perf' ? (ln.dash?.[1] ?? 0.8) : 2 }) : new THREE.LineBasicMaterial({ color: LINE_COLOR[ln.type] });
          const l = new THREE.Line(g, m);
          if (dashed) l.computeLineDistances();
          l.userData = { boardLine: ln.id };
          out.push(l);
        }
    }
    return out;
  }, [p, zs[0], zs[1]]);
  useEffect(() => () => objs.forEach((l) => (l.geometry.dispose(), (l.material as THREE.Material).dispose())), [objs]);
  return (
    <>
      {objs.map((l, i) => (
        <primitive key={i} object={l} raycast={() => null} />
      ))}
    </>
  );
}

/** Cellular grid engravings and scores rendered as merged line/fill geometry on both faces. */
function PanelCellGrid3D({ d, p, zs }: { d: Design; p: Panel; zs: number[] }) {
  const op = p.cellGrid?.op;
  const { lineGeom, fillGeom } = useMemo(() => {
    const cg = panelCellGrid(d, p);
    const linePts: number[] = [];
    const triPts: number[] = [];
    for (const poly of cg.polys) {
      if (poly.length < 3) continue;
      for (const z of zs) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          linePts.push(a.x, a.y, z, b.x, b.y, z);
        }
      }
      if (op === 'engrave') {
        const pts2 = poly.map((q) => new THREE.Vector2(q.x, q.y));
        const faces = THREE.ShapeUtils.triangulateShape(pts2, []);
        for (const z of zs) {
          for (const [ia, ib, ic] of faces) {
            const a = poly[ia], b = poly[ib], c = poly[ic];
            triPts.push(a.x, a.y, z, b.x, b.y, z, c.x, c.y, z);
          }
        }
      }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    let fg: THREE.BufferGeometry | null = null;
    if (triPts.length) {
      fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(triPts, 3));
    }
    return { lineGeom: lg, fillGeom: fg };
  }, [d, p, op, zs[0], zs[1]]);

  useEffect(
    () => () => {
      lineGeom.dispose();
      fillGeom?.dispose();
    },
    [lineGeom, fillGeom],
  );

  const lineColor = op === 'score' ? '#2f6feb' : '#1c1c1c';
  return (
    <group>
      {fillGeom && (
        <mesh geometry={fillGeom} raycast={() => null} userData={{ noAO: true }}>
          <meshBasicMaterial color="#2a1e14" transparent opacity={0.45} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-1} />
        </mesh>
      )}
      <lineSegments geometry={lineGeom} raycast={() => null}>
        <lineBasicMaterial color={lineColor} />
      </lineSegments>
    </group>
  );
}

function DetailLines({ c, zs, color }: { c: ReturnType<typeof detailContour>; zs: number[]; color: string }) {
  const lines = useMemo(
    () => zs.map((z) => new THREE.Line(new THREE.BufferGeometry().setFromPoints(contourLinePoints(c, z)), new THREE.LineBasicMaterial({ color }))),
    [c, color, zs[0], zs[1]],
  );
  useEffect(() => () => lines.forEach((l) => (l.geometry.dispose(), (l.material as THREE.Material).dispose())), [lines]);
  return (
    <>
      {lines.map((l, i) => (
        <primitive key={i} object={l} raycast={() => null} />
      ))}
    </>
  );
}

/** A panel a through-cut removed entirely: shown faintly, so deleting the cut brings it back. */
function RemovedGhost({ d, p }: { d: Design; p: Panel }) {
  const g = useMemo(() => panelGeometry(d, p, { joints: false }), [d, p]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} raycast={() => null} userData={{ noAO: true }} data-testid="removed-ghost">
      <meshStandardMaterial color="#d97706" transparent opacity={0.16} depthWrite={false} />
    </mesh>
  );
}

/** On a panel a through-cut reaches: clicking where it cut selects the source shape (one live feature). */
function ThroughLinks({ p, hit, z0, z1 }: { p: Panel; hit: ThroughHit; z0: number; z1: number }) {
  const contours = useMemo(() => {
    // the regions clipped to the panel, so the hit areas stay on it
    const ring = (pts: P2[]) => pts.map((q) => [q.x, q.y] as [number, number]);
    const box = [ring([{ x: -1, y: -1 }, { x: p.w + 1, y: -1 }, { x: p.w + 1, y: p.h + 1 }, { x: -1, y: p.h + 1 }])];
    const out: { c: ReturnType<typeof detailContour>; src: string }[] = [];
    hit.regions.forEach((r, i) => {
      try {
        for (const poly of polygonClipping.intersection([ring(r)], box)) out.push({ c: polygonContour(poly[0].slice(0, -1).map(([x, y]) => ({ x, y }))), src: hit.sources[Math.min(i, hit.sources.length - 1)] });
      } catch {
        /* skip */
      }
    });
    return out;
  }, [p, hit]);
  const select = (src: string) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    useStore.getState().select(detailSel([src]));
  };
  return (
    <>
      {contours.map((x, i) => (
        <group key={i}>
          <DetailHit c={x.c} z={z1 + 0.35} onDown={select(x.src)} />
          <DetailHit c={x.c} z={z0 - 0.35} onDown={select(x.src)} />
        </group>
      ))}
    </>
  );
}

function DetailHit({ c, z, onDown, onDouble }: { c: ReturnType<typeof detailContour>; z: number; onDown: (e: ThreeEvent<PointerEvent>) => void; onDouble?: (e: ThreeEvent<MouseEvent>) => void }) {
  const g = useMemo(() => contourShapeGeometry(c), [c]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} position={[0, 0, z]} onPointerDown={onDown} onDoubleClick={onDouble} visible={false}>
      <meshBasicMaterial side={THREE.DoubleSide} />
    </mesh>
  );
}

/**
 * Where along the edge the hinge knob sits: towards one end, so it never
 * shares a spot with the height arrow (middle of the far edge), which it
 * would when the panel is seen from above.
 */
const knobAt = (w: number) => Math.min(w * 0.2, 40);

/** The middle of a board's edge, on its material's middle, in display space. */
function edgeMid(d: Design, p: Panel, edge: string, m: THREE.Matrix4): V3 {
  const [a, b] = edgeLocal(p, edge);
  return W(m, p.frame, (a.x + b.x) / 2, (a.y + b.y) / 2, tOf(d, p.id) / 2);
}

/** The middle of the grow preview's far edge (where its height arrow and ✓ stand), in display space; null: no preview. */
function ghostFar(d: Design, panelId: string, edge: string, grow: GrowOptions, m: THREE.Matrix4): V3 | null {
  const g = d.panels[panelId] ? effectiveGrow(d, panelId, edge, grow)?.ghost : null;
  return g ? W(m, g.frame, g.w / 2, pushPullAnchors(g).height.y, tOf(d, panelId) / 2) : null;
}

/** Hinge point (at the knob's place along the edge, or `at`) and its 0° / 90° directions (into the parent, out of its material face), in display space. */
function hingeBasis(d: Design, parent: Panel, edge: string, m: THREE.Matrix4, s0 = 0, w?: number, at?: number) {
  const [a, b] = edgeLocal(parent, edge);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const k = (s0 + (at ?? knobAt(w ?? len))) / len;
  const o = W(m, parent.frame, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, tOf(d, parent.id) / 2);
  return { o, x: Wdir(m, inwardWorld(parent, edge)), y: Wdir(m, matDir(parent.frame)) };
}

/** Ghost of the panel that "Grow" would add, with its stage widgets: hinge ring, height arrow (snapping to other panels), span ends, height label, and outline handles when editing. */
function GrowGhost({ d, panelId, edge, m }: { d: Design; panelId: string; edge: string; m: THREE.Matrix4 }) {
  const t = useT();
  const grow = useStore((s) => s.grow);
  const setGrow = useStore((s) => s.setGrow);
  const { camera, size } = useThree();
  const parent = d.panels[panelId];
  const free = parent && edgeHasRoom(d, panelId, edge);
  const eg = useMemo(() => (parent ? effectiveGrow(d, panelId, edge, grow) : null), [d, panelId, edge, grow]);
  const kind = eg?.kind ?? growKind(d, grow, panelId);
  const check = parent ? checkHinge(d, panelId, edge, grow.angle, grow.height) : null;
  const blocked = !!check?.blocking;
  const th = parent ? tOf(d, parent.id) : d.material.thickness;
  const span = eg?.span ?? null;
  const frameAt = (h: number) => {
    const { angle, dir } = fromHinge(h);
    return spanFrame(parent, edge, angle, dir, th, seatingOf(kind, angle), defaultOffset(d, kind, panelId, angle), span);
  };
  const [snapped, setSnapped] = useState<number | null>(null);
  const ghost = useMemo(() => {
    if (!parent || !free || !eg?.ghost) return null;
    const p = eg.ghost;
    return { p, frame: p.frame, geom: panelGeometry(d, p, { joints: false }), matrix: m.clone().multiply(frameMatrix(p.frame)) };
  }, [d, parent, free, eg, m]);
  useEffect(() => () => ghost?.geom.dispose(), [ghost]);
  const w = ghost?.p.w ?? 0;
  const arcR = Math.max(10, Math.min(grow.height * 0.4, 45));
  const pointAt = useMemo(() => (a: number) => W(m, frameAt(a), knobAt(w), arcR, th / 2), [m, parent, edge, kind, arcR, w, span?.[0], span?.[1]]);
  const zoneAt = useMemo(() => (a: number) => checkHinge(d, panelId, edge, a, grow.height).zone, [d, panelId, edge, grow.height]);
  const angTargets = useMemo(() => (parent ? angleTargets(d, panelId, edge, grow.height, defaultOffset(d, kind, panelId, grow.angle), span) : []), [d, panelId, edge, grow.height, grow.angle, kind, span?.[0], span?.[1]]);
  // heights that mean something (milestone 78): the far wall a lid reaches, the neighbours' heights; named while the arrow is on one
  const marks = useMemo(() => (eg?.plain ? heightMarks(d, panelId, eg.plain) : []), [d, eg?.plain, panelId]);
  const hTargets = useMemo(() => (eg?.plain ? [...heightTargets(d, eg.plain, new Set([panelId])), ...marks.map((k) => k.y)] : []), [d, eg?.plain, panelId, marks]);
  // Quick build (milestone 37): 90°, the whole edge, adapting: no dial, span ends or outline handles
  const advanced = shown(useFeature('grow.advanced'));
  // … and it starts at the height that fits: a lid across to the opposite wall, a wall as tall as its neighbours (milestone 38)
  useEffect(() => {
    if (!advanced) useStore.getState().setGrow({ height: quickWallHeight(useStore.getState().design, panelId, edge, useStore.getState().grow.height) });
  }, [panelId, edge, advanced]);
  // what ✓ does (milestone 114: one function for the stage and the Net view): a fold whose net would overlap when flat
  // (milestone 35) is amber with a way out; in Quick build a ghost across a box's top makes its lid (73); in Workshop
  // one that closes the box makes what the grow card chose (77)
  const gc = useMemo(() => growConfirm(d, panelId, edge, grow, advanced), [d, panelId, edge, grow, advanced]);
  const over = gc?.over ?? [];
  const closes = gc?.closes ?? null;
  const closesW = gc?.closesW ?? null;
  const closeAs = gc?.closeAs ?? null;
  // a lid that follows the walls (5 December 2026): its boards, made on a copy of the design, and its ✓
  if (gc?.follow?.on) return <FollowGhost d={d} panelId={panelId} edge={edge} lock={gc.follow.lock} m={m} ok={gc.ok} disabled={gc.disabled} />;
  if (!ghost || !check || !eg) return null;
  const f = ghost.frame;
  // the height arrow sits on the ghost's (trimmed) outline, at half its width
  const ghostTop = pushPullAnchors(ghost.p).height;
  const warn = blocked || over.length > 0;
  const color = warn ? STAGE.blocked : STAGE.ghost;
  // the ✓ bar stands above the height arrow (which points up from the top edge), off the wall: below the top it lay on
  // the wall and, on a low one, on the angle's label at its foot (the walkthrough of 6 December 2026)
  const barAt = W(m, f, w / 2, ghostTop.y, th / 2);
  const tolAt = (p: V3) => SNAP_PX * mmPerPx(camera, size.height, new THREE.Vector3(...p));
  // span ends along the parent edge
  const pe = findEdge(parent, edge)!;
  const L = segLength(pe);
  const sp = span ?? [0, L];
  const inl = segInward(pe), dir = segDir(pe);
  const edgeW = (s: number) => W(m, parent.frame, pe.a.x + dir.x * s + inl.x * eg.offset, pe.a.y + dir.y * s + inl.y * eg.offset, th);
  const freeAround = edgeFreeSpans(d, panelId, edge).find(([lo, hi]) => sp[0] + 1e-6 >= lo && hi >= sp[1] - 1e-6) ?? [0, L];
  const targets = spanTargets(d, panelId, edge);
  const setEnd = (i: 0 | 1, s: number, ev: PointerEvent) => {
    let v = Math.max(freeAround[0], Math.min(freeAround[1], s));
    const sn = noSmartSnap(ev) ? null : snapTo(v, targets, tolAt(edgeW(v)));
    v = sn ?? Math.round(v);
    const next: [number, number] = i === 0 ? [Math.min(v, sp[1] - MIN_PANEL), sp[1]] : [sp[0], Math.max(v, sp[0] + MIN_PANEL)];
    useStore.getState().setGrow({ span: next[0] <= 1e-6 && next[1] >= L - 1e-6 ? null : next, sketch: null });
  };
  return (
    <>
      <group matrixAutoUpdate={false} matrix={ghost.matrix} userData={{ noAO: true }}>
        <mesh geometry={ghost.geom} raycast={() => null}>
          <meshStandardMaterial color={color} transparent opacity={blocked ? 0.34 : STAGE.ghostOpacity} depthWrite={false} />
          <MeshEdges geometry={ghost.geom} threshold={25} lineWidth={2} color={warn ? '#a8690a' : STAGE.ghostEdge} />
        </mesh>
      </group>
      <ConfirmBar
        at={barAt}
        far
        onOk={() => gc?.ok()}
        onCancel={() => useStore.getState().select(boardSel(panelId))}
        okDisabled={!gc || gc.disabled}
        okLabel={t(growAddKey(growResult(ghost.p, !!(closes || closesW))))}
        okTestId="grow-go"
        testId="grow-ghost-bar"
      >
        {closesW && closeAs && (
          <span data-testid="grow-closes-bar" data-lid={closeAs}>
            {t('grow.makes', { what: t(closeLabel(closeAs)) })}
          </span>
        )}
        {closes && (
          <span data-testid="grow-closes" data-lid={closes.choice}>
            {t(closes.choice === 'hinged' ? 'quick.closesHinged' : 'quick.closesLiftoff')}
          </span>
        )}
        {over.length > 0 && !closes && (
          <>
            <span className="warn" data-testid="grow-overlap">{t('grow.overlap', { panels: over.map((x) => panelLabel(d, x, t)).join(', ') })}</span>
            <button onClick={() => gc?.own()} data-testid="grow-own">
              {t('grow.own')}
            </button>
          </>
        )}
      </ConfirmBar>
      {snapped !== null && <DimLine a={W(m, f, 0, snapped, th / 2)} b={W(m, f, w, snapped, th / 2)} tick={[0, 0, 0]} />}
      {snapped !== null &&
        marks
          .filter((k) => Math.abs(k.y - snapped) < 0.05)
          .slice(0, 1)
          .map((k) => (
            <StageHtml key="mark" position={W(m, f, w, snapped, th / 2)} style={{ pointerEvents: 'none' }} hideUnderChrome={false}>
              <span className="grow-mark" data-testid="grow-mark" data-mark={k.key}>
                {t(k.key, k.vars?.panel ? { name: panelLabel(d, k.vars.panel, t) } : {})}
              </span>
            </StageHtml>
          ))}
      {advanced && <AngleArc
        pointAt={pointAt}
        hinge={hingeBasis(d, parent, edge, m, sp[0], w)}
        zoneAt={zoneAt}
        value={grow.angle}
        onChange={(a) => setGrow({ angle: a, sketch: grow.editGhost ? grow.sketch : null })}
        label={`${grow.angle}°`}
        message={check.zone === 'ok' ? undefined : hingeText(t, check)}
        testId="ghost-hinge"
        targets={angTargets}
      />}
      <PushPull
        at={W(m, f, ghostTop.x, ghostTop.y, th / 2)}
        axis={Wdir(m, f.v)}
        value={grow.height}
        offset={ghostTop.y - grow.height}
        min={5}
        max={2000}
        onPreview={(v) => {
          // the free edge snaps to other panels' edges, faces and heights
          const sn = snapTo(v, hTargets, tolAt(W(m, f, w / 2, v, th / 2)));
          setSnapped(sn);
          setGrow({ height: sn ?? v, sketch: grow.editGhost ? grow.sketch : null });
        }}
        onCommit={() => setSnapped(null)}
        onCancel={() => setSnapped(null)}
        testId="ghost-height"
      />
      {eg.offset === 0 && advanced &&
        ([0, 1] as const).map((i) => <SpanEnd key={i} at={edgeW(sp[i])} base={edgeW(0)} dir={Wdir(m, [parent.frame.u[0] * dir.x + parent.frame.v[0] * dir.y, parent.frame.u[1] * dir.x + parent.frame.v[1] * dir.y, parent.frame.u[2] * dir.x + parent.frame.v[2] * dir.y])} onMove={(s, ev) => setEnd(i, s, ev)} testId={`ghost-span-${i}`} />)}
      <Dimension a={W(m, f, w, 0, th / 2)} b={W(m, f, w, grow.height, th / 2)} out={Wdir(m, f.u)} px={26} k={t('dim.h')} value={grow.height} unit={t('unit.mm')} onCommit={(v) => setGrow({ height: v, sketch: null })} testId="ghost-dim-h" />
      {grow.editGhost && advanced && <GhostOutlineHandles ghost={ghost.p} m={m} th={th} />}
      <SpanPickLabel panelId={panelId} edge={edge} L={L} at={edgeW} />
    </>
  );
}

/**
 * Picking part of an edge (milestone 35): the end being placed shows its
 * distances from both ends of the edge; typing a number and Enter sets it (mm
 * from the edge's start); Esc cancels.
 */
function SpanPickLabel({ panelId, edge, L, at }: { panelId: string; edge: string; L: number; at: (s: number) => V3 }) {
  const t = useT();
  const sp = useStore((s) => s.spanPick);
  const mine = !!sp && sp.panelId === panelId && sp.edge === edge;
  useEffect(() => {
    if (!mine) return;
    const key = (ev: KeyboardEvent) => {
      const st = useStore.getState();
      const cur = st.spanPick;
      if (!cur) return;
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        st.set({ spanPick: null });
        st.setGrow({ span: null, sketch: null });
      } else if (/^[0-9.]$/.test(ev.key)) st.set({ spanPick: { ...cur, typed: cur.typed + ev.key } });
      else if (ev.key === 'Backspace') st.set({ spanPick: { ...cur, typed: cur.typed.slice(0, -1) } });
      else if (ev.key === 'Enter' && cur.typed) {
        ev.preventDefault();
        ev.stopPropagation();
        const v = Math.max(0, Math.min(L, Number(cur.typed)));
        if (Number.isFinite(v) && Math.abs(v - cur.s0) >= MIN_PANEL) st.setGrow({ span: [Math.min(cur.s0, v), Math.max(cur.s0, v)], sketch: null });
        st.set({ spanPick: null });
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [mine, L]);
  if (!sp || !mine) return null;
  const s = sp.s1 ?? sp.s0;
  return (
    <StageHtml position={at(s)} style={{ pointerEvents: 'none' }}>
      <span className="w-dim ghost span-pick" data-testid="span-pick-label" data-s0={sp.s0} data-s={s}>
        {sp.typed ? `${sp.typed} ${t('unit.mm')}` : t('grow.spanPick', { a: fmtNum(s), b: fmtNum(L - s) })}
      </span>
    </StageHtml>
  );
}

/** A span end of the grow ghost: a small handle on the parent edge that slides along it. */
function SpanEnd({ at, base, dir, onMove, testId }: { at: V3; base: V3; dir: V3; onMove: (s: number, ev: PointerEvent) => void; testId: string }) {
  const ray = useRayFromScreen();
  const [hover, setHover] = useState(false);
  const B = useMemo(() => new THREE.Vector3(...base), [base[0], base[1], base[2]]);
  const D = useMemo(() => new THREE.Vector3(...dir).normalize(), [dir[0], dir[1], dir[2]]);
  const grab = useRef(0);
  const down = useHandleDrag({
    move: (ev) => onMove(closestOnLine(ray(ev.clientX, ev.clientY), B, D) - grab.current, ev),
    end: () => undefined,
  });
  return (
    <ScreenSized position={at}>
      <mesh
        renderOrder={21}
        raycast={priorityRaycast}
        onPointerOver={(e) => (e.stopPropagation(), setHover(true))}
        onPointerOut={() => setHover(false)}
        onPointerDown={(e) => {
          grab.current = closestOnLine(e.ray, B, D) - new THREE.Vector3(...at).sub(B).dot(D);
          down(e);
        }}
        userData={{ testId, noAO: true }}
      >
        <boxGeometry args={[hover ? 13 : 11, hover ? 13 : 11, hover ? 13 : 11]} />
        <meshBasicMaterial color={hover ? '#0f5d59' : '#1fb8ac'} depthTest={false} depthWrite={false} transparent />
      </mesh>
    </ScreenSized>
  );
}

/** Outline handles on the grow ghost: drag its top corners, add and drag points on its free edges (whole millimetres). */
function GhostOutlineHandles({ ghost, m, th }: { ghost: Panel; m: THREE.Matrix4; th: number }) {
  const { camera, gl, controls } = useThree() as unknown as { camera: THREE.Camera; gl: THREE.WebGLRenderer; controls: { enabled: boolean } | null };
  const rc = useMemo(() => new THREE.Raycaster(), []);
  const mat = useMemo(() => m.clone().multiply(frameMatrix(ghost.frame)), [m, ghost.frame]);
  const s = ghost.sketch as WallSketch;
  const c = wallCorners(ghost.w, ghost.h, s);
  const ring = sketchRing(ghost);
  const k = mmPerPx(camera, gl.domElement.clientHeight || 600, new THREE.Vector3(...toWorld(ghost.frame, ghost.w / 2, ghost.h / 2))) * 7;
  const z = th + 0.3;
  const edit = (fn: (sk: WallSketch) => void) => {
    const g = useStore.getState().grow;
    const sk: WallSketch = JSON.parse(JSON.stringify(g.sketch ?? { kind: 'wall' }));
    fn(sk);
    useStore.getState().setGrow({ sketch: sk });
  };
  const drag = (at: (l: P2) => void) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (controls) controls.enabled = false;
    const plane = handlePlane(ghost.frame, z);
    const frame = ghost.frame;
    const move = (ev: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect();
      rc.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = rc.ray.intersectPlane(plane, new THREE.Vector3());
      if (hit) at(toLocal(frame, [hit.x, hit.y, hit.z]));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (controls) controls.enabled = true;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const corner = (name: 'tl' | 'tr', base: P2) => drag((l) => edit((sk) => void ((sk.corners ??= {})[name] = { dx: Math.round(l.x - base.x), dy: Math.round(l.y - base.y) })));
  const baseEdge = (edge: 'e1' | 'e2' | 'e3') => ({ a: c[Number(edge[1])], b: c[(Number(edge[1]) + 1) % 4] });
  const toInsert = (edge: 'e1' | 'e2' | 'e3', l: P2) => {
    const { a, b } = baseEdge(edge);
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const dx = (b.x - a.x) / L, dy = (b.y - a.y) / L;
    return { t: Math.max(0.01, Math.min(0.99, ((l.x - a.x) * dx + (l.y - a.y) * dy) / L)), off: Math.round((l.x - a.x) * dy - (l.y - a.y) * dx) };
  };
  const ball = (id: string, q: P2, on: ((e: ThreeEvent<PointerEvent>) => void) | null, color: string) => (
    <mesh key={id} position={[q.x, q.y, z]} renderOrder={9} raycast={on ? priorityRaycast : () => null} onPointerDown={on ?? undefined} userData={{ vertex: id, testId: `ghost-${id}` }}>
      <sphereGeometry args={[k, 12, 10]} />
      <meshBasicMaterial color={color} depthTest={false} transparent opacity={on ? 1 : 0.45} />
    </mesh>
  );
  return (
    <group matrixAutoUpdate={false} matrix={mat} userData={{ noAO: true }}>
      {ball('tr', c[2], corner('tr', { x: ghost.w, y: ghost.h }), STAGE.selected)}
      {ball('tl', c[3], corner('tl', { x: 0, y: ghost.h }), STAGE.selected)}
      {(s.inserts ?? []).map((ins) => {
        const seg = ring.find((e) => e.key === ins.id);
        return seg ? ball(ins.id, seg.a, drag((l) => edit((sk) => Object.assign(sk.inserts!.find((x) => x.id === ins.id)!, toInsert(ins.edge, l)))), STAGE.selected) : null;
      })}
      {ring
        .filter((e) => e.key !== 'e0')
        .map((e) => {
          const ins = (s.inserts ?? []).find((x) => x.id === e.key);
          const edge = (ins ? ins.edge : e.key) as 'e1' | 'e2' | 'e3';
          if (!['e1', 'e2', 'e3'].includes(edge)) return null;
          const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
          return (
            <mesh
              key={`m-${e.key}`}
              position={[mid.x, mid.y, z]}
              renderOrder={9}
              raycast={priorityRaycast}
              onPointerDown={(ev) => {
                if (ev.button !== 0) return;
                ev.stopPropagation();
                const at = toInsert(edge, mid);
                edit((sk) => void (sk.inserts = [...(sk.inserts ?? []), { id: newId('i'), edge, t: at.t, off: at.off }]));
              }}
              userData={{ testId: `ghost-add-${e.key}` }}
            >
              <boxGeometry args={[k * 1.2, k * 1.2, k * 1.2]} />
              <meshBasicMaterial color="#ffffff" depthTest={false} transparent opacity={0.9} />
            </mesh>
          );
        })}
    </group>
  );
}

/** Extrude preview: a ghost wall on every edge of the base, with a push-pull arrow for the shared height. */
/**
 * The preview of a lid that follows the walls (the owner, 5 December 2026): its boards as the copy of the design made
 * them, and the ✓ that makes it (*Add lid*), at its first board's middle.
 */
function FollowGhost({ d, panelId, edge, lock, m, ok, disabled }: { d: Design; panelId: string; edge: string; lock: FollowLock; m: THREE.Matrix4; ok: () => void; disabled: boolean }) {
  const t = useT();
  const pre = useMemo(() => followPreview(d, panelId, edge, lock), [d, panelId, edge, lock]);
  const boards = useMemo(() => {
    if (!pre.made) return [];
    return [...pre.made.boards, ...(pre.made.lip ? [pre.made.lip] : [])].map((id) => {
      const p = pre.design.panels[id];
      return { id, p, geom: panelGeometry(pre.design, p, { joints: false }), matrix: m.clone().multiply(frameMatrix(p.frame)) };
    });
  }, [pre, m]);
  useEffect(() => () => boards.forEach((b) => b.geom.dispose()), [boards]);
  const W0 = d.panels[panelId];
  if (!W0) return null;
  const th = tOf(d, panelId);
  const first = boards[0]?.p;
  const at = first ? W(m, first.frame, first.w / 2, first.h / 2, th / 2) : W(m, W0.frame, W0.w / 2, W0.h, th / 2);
  return (
    <>
      {boards.map((b) => (
        <group key={b.id} matrixAutoUpdate={false} matrix={b.matrix} userData={{ noAO: true, followGhost: b.id }}>
          <mesh geometry={b.geom} raycast={() => null}>
            <meshStandardMaterial color={STAGE.ghost} transparent opacity={STAGE.ghostOpacity} depthWrite={false} />
            <MeshEdges geometry={b.geom} threshold={25} lineWidth={2} color={STAGE.ghostEdge} />
          </mesh>
        </group>
      ))}
      <ConfirmBar
        at={at}
        below
        onOk={ok}
        onCancel={() => useStore.getState().select(boardSel(panelId))}
        okDisabled={disabled}
        okLabel={t('grow.add.lid')}
        okTestId="grow-go"
        testId="grow-ghost-bar"
      />
    </>
  );
}

function TrayGhost({ d, baseId, height, m }: { d: Design; baseId: string; height: number; m: THREE.Matrix4 }) {
  const t = useT();
  // a circle or an oval shows its one wall at the seam flat ✓ will give it (it had no straight edge, so no ghost and no ✓)
  const raw = d.panels[baseId];
  const base = useMemo(() => (raw ? withSeam(d, raw) : raw), [d, raw]);
  const th = base ? tOf(d, baseId) : d.material.thickness;
  const kind = newTrayKinds(d, baseId).wallKind;
  const ghosts = useMemo(() => {
    if (!base) return [];
    const h = Math.max(MIN_PANEL, wallHeight(d, kind, height, baseId));
    return panelEdges(base)
      .filter((e) => segLength(e) >= MIN_EDGE && !isCurveKey(e.key))
      .map((e) => {
        const frame = growFrame(base, e.key, 90, 'up', th, seatingOf(kind), defaultOffset(d, kind, baseId));
        const p: Panel = { id: `ghost-${e.key}`, name: '', w: segLength(e), h, sketch: { kind: 'wall' }, frame, details: [], ...(base.material ? { material: base.material } : {}) };
        return { key: e.key, p, geom: panelGeometry(d, p, { joints: false }), matrix: m.clone().multiply(frameMatrix(frame)) };
      });
  }, [d, base, height, kind, m, th]);
  useEffect(() => () => ghosts.forEach((g) => g.geom.dispose()), [ghosts]);
  // the walls that bend round curved edges (rounded corners, round bases): a ribbon along them, so the
  // ghost shows the whole wall and not only its straight parts
  const ribbon = useMemo(() => {
    if (!base) return null;
    const h = Math.max(MIN_PANEL, wallHeight(d, kind, height, baseId));
    const segs = panelEdges(base).filter((e) => isCurveKey(e.key));
    if (!segs.length) return null;
    const [, z1] = faceZ(base, th);
    const pos: number[] = [];
    for (const e of segs) {
      const q = [[e.a.x, e.a.y, z1], [e.b.x, e.b.y, z1], [e.b.x, e.b.y, z1 + h * base.frame.side], [e.a.x, e.a.y, z1 + h * base.frame.side]];
      pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return { geom: g, matrix: m.clone().multiply(frameMatrix(base.frame)) };
  }, [d, base, height, kind, m, th]);
  useEffect(() => () => ribbon?.geom.dispose(), [ribbon]);
  // nets that lie flat (milestone 35): the tallest height that keeps the net one piece, and the walls changed past it
  const info = useMemo(() => trayFlatInfo(d, baseId, height), [d, baseId, height]);
  const fh = info && Number.isFinite(info.flatHeight) && info.flatHeight < 1000 ? info.flatHeight : null;
  const changed = new Set(Object.entries(info?.fixes ?? {}).filter(([, f]) => f !== 'trim').map(([k]) => k));
  if (!ghosts.length) return null;
  const first = ghosts[0].p;
  const setH = (v: number) => {
    const ex = useStore.getState().extrude;
    // the arrow snaps to the flat height
    const snapped = fh !== null && Math.abs(v - fh) <= 2 ? fh : Math.round(v);
    if (ex) useStore.getState().set({ extrude: { ...ex, height: snapped } });
  };
  const hf = fh !== null ? wallHeight(d, kind, fh, baseId) : null;
  return (
    <>
      {ribbon && (
        <mesh geometry={ribbon.geom} matrixAutoUpdate={false} matrix={ribbon.matrix} raycast={() => null} userData={{ noAO: true, trayGhost: 'curves' }}>
          <meshStandardMaterial color={STAGE.ghost} transparent opacity={STAGE.ghostOpacity} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {ghosts.map((g) => (
        <group key={g.key} matrixAutoUpdate={false} matrix={g.matrix} userData={{ noAO: true, trayGhost: g.key, changed: changed.has(g.key) }}>
          <mesh geometry={g.geom} raycast={() => null}>
            <meshStandardMaterial color={changed.has(g.key) ? STAGE.blocked : STAGE.ghost} transparent opacity={STAGE.ghostOpacity} depthWrite={false} />
            <MeshEdges geometry={g.geom} threshold={25} lineWidth={2} color={changed.has(g.key) ? '#9a6400' : STAGE.ghostEdge} />
          </mesh>
        </group>
      ))}
      <PushPull
        at={W(m, first.frame, first.w / 2, first.h, th / 2)}
        axis={Wdir(m, first.frame.v)}
        value={height}
        min={5 + th}
        max={1000}
        onPreview={setH}
        onCommit={() => undefined}
        onCancel={() => undefined}
        testId="tray-ghost-height"
      />
      <Dimension a={W(m, first.frame, first.w, 0, th / 2)} b={W(m, first.frame, first.w, first.h, th / 2)} out={Wdir(m, first.frame.u)} px={26} k={t('dim.h')} value={height} unit={t('unit.mm')} onCommit={setH} testId="tray-ghost-dim" />
      <ConfirmBar
        at={W(m, first.frame, first.w / 2, first.h, th / 2)}
        below
        onOk={extrudeGo}
        onCancel={extrudeCancel}
        okLabel={t('tray.addWallsGo')}
        okTestId="extrude-go"
        cancelTestId="extrude-cancel"
        testId="tray-ghost-bar"
      />
      {hf !== null && hf > 0 && (
        <>
          <DimLine a={W(m, first.frame, -4, hf, th)} b={W(m, first.frame, first.w + 4, hf, th)} tick={v3mul(Wdir(m, first.frame.v), 2)} />
          <StageHtml position={W(m, first.frame, -6, hf, th)}>
            <div className="flat-tick" data-testid="flat-tick" data-h={fh}>
              {t('flat.tick', { h: fmtNum(fh!, 1) })}
            </div>
          </StageHtml>
        </>
      )}
    </>
  );
}

/** A selected Cut shape on a tray base that reaches a walled edge (new tray edges always get walls). */
function cutOnTrayBase(d: Design, sel: ReturnType<typeof useStore.getState>['selection']): boolean {
  if (sel?.kind !== 'detail') return false;
  const f = findDetail(d, sel.id);
  if (!f || f.detail.op !== 'cut' || !trayOf(d, f.panel.id) || trayOf(d, f.panel.id)!.baseId !== f.panel.id) return false;
  return isOutlineShape(f.panel, f.detail.id);
}

/**
 * Milestone 163: a selected grown board's edge endings take the grown fold's
 * handles: an arrow on each ending's far edge for its length (click to type),
 * and for a flap a hinge ring about its crease with the grown fold's numbers.
 * Dragging previews; letting go is one undo step.
 */
function EndingHandles({ d, panelId, xf, foldT, job }: { d: Design; panelId: string; xf: Map<string, THREE.Matrix4>; foldT: number; job: Job | null }) {
  const t = useT();
  const hs = useMemo(() => endingHandles(d, panelId), [d, panelId]);
  const st = useStore.getState;
  const at = (h: EndingHandle, pt: LocalPt): V3 =>
    'flap' in h.spot
      ? (new THREE.Vector3(pt[0], pt[1], h.frame.side * pt[2]).applyMatrix4(flapMatrix(d, h.spot.flap, xf, foldT)).toArray() as V3)
      : W(xf.get(h.spot.panel) ?? IDM, h.frame, pt[0], pt[1], pt[2]);
  return (
    <>
      {hs.map((h) => {
        const far = at(h, h.far), crease = at(h, h.crease);
        const axis = v3sub(far, crease);
        const id = h.edge.replace('#', '-');
        return (
          <group key={h.edge}>
            {v3len(axis) > 1e-6 && (!job || job === 'size') && (
              <PushPull
                at={far}
                axis={v3norm(axis)}
                value={h.value}
                min={h.min}
                max={h.max}
                onPreview={(v) => st().preview((x) => void setEndingLength(x, panelId, h.edge, v))}
                onCommit={() => st().commit()}
                onCancel={() => st().cancel()}
                testId={`end-len-${id}`}
              />
            )}
            {h.hinge && (!job || job === 'turn') && <EndingHinge h={h.hinge} edge={h.edge} panelId={panelId} m={xf.get(h.hinge.panel) ?? IDM} name={t(`endings.ending.${h.ending}` as MsgKey)} testId={`end-hinge-${id}`} />}
          </group>
        );
      })}
    </>
  );
}

const ENDING_TARGETS = [90, 180, 270];
const OK_ZONE = () => 'ok' as const;

/** A flap's hinge ring (milestone 163): about its crease, 180 flat, 90 square towards the board's material side. */
function EndingHinge({ h, edge, panelId, m, name, testId }: { h: NonNullable<EndingHandle['hinge']>; edge: string; panelId: string; m: THREE.Matrix4; name: string; testId: string }) {
  const basis = useMemo(() => {
    const o = new THREE.Vector3(...h.o).applyMatrix4(m).toArray() as V3;
    return { o, x: Wdir(m, h.x), y: Wdir(m, h.y) };
  }, [m, h.o[0], h.o[1], h.o[2], h.x[0], h.x[1], h.x[2], h.y[0], h.y[1], h.y[2]]);
  const pointAt = useMemo(() => (a: number) => {
    const r = (a * Math.PI) / 180;
    return v3add(basis.o, v3add(v3mul(basis.x, h.r * Math.cos(r)), v3mul(basis.y, h.r * Math.sin(r))));
  }, [basis, h.r]);
  return (
    <AngleArc
      pointAt={pointAt}
      hinge={basis}
      zoneAt={OK_ZONE}
      value={h.value}
      targets={ENDING_TARGETS}
      onChange={(a) => useStore.getState().preview((x) => void setEndingHinge(x, panelId, edge, a))}
      onEnd={(cancel) => (cancel ? useStore.getState().cancel() : useStore.getState().commit())}
      label={`${name} ${Math.round(h.value)}°`}
      testId={testId}
    />
  );
}

/** Selected grown panel: the hoop round its parent edge, to turn it in place; shown whichever job is on (HingeHoop.tsx). */
function HingeWidget({ d, c, m }: { d: Design; c: Connection; m: THREE.Matrix4 }) {
  const t = useT();
  const parent = d.panels[c.a.panelId], child = d.panels[c.b.panelId];
  const h = hingeOf(c.angle, c.dir);
  // why an angle was refused, until the wall turns
  const [refused, setRefused] = useState<{ h: number; why: string } | null>(null);
  const check = (a: number) => checkHinge(d, c.a.panelId, c.a.edge, a, child.h, c);
  const zoneAt = useMemo(() => (a: number) => (child ? check(a).zone : 'ok'), [d, c.a.panelId, c.a.edge, child?.h]);
  const span = c.trayId ? null : c.span;
  // where it would rest on the other boards: not the ones that turn with it
  const targets = useMemo(() => {
    if (!parent || !child) return [];
    const mine = subtreePanels(d, child.id);
    return angleTargets({ ...d, order: d.order.filter((id) => !mine.includes(id)) }, parent.id, c.a.edge, child.h, c.offset, span);
  }, [d, parent?.id, child?.id, child?.h, c.a.edge, c.offset, span?.[0], span?.[1]]);
  if (!parent || !child) return null;
  const top = pushPullAnchors(child).height, tc = tOf(d, child.id);
  // off the middle, where the height arrow and the width's figure are
  // (a pin hinge turns about its pin, off the corner)
  const pin = c.kind === 'pins' ? pinAxis(d, c) : null;
  const on = (at: number) => {
    const b = hingeBasis(d, parent, c.a.edge, m, span ? Math.min(...span) : 0, child.w, at);
    if (!pin) return b;
    const o = new THREE.Vector3(...pin.o).applyMatrix4(m), r = o.sub(new THREE.Vector3(...b.o)), n = new THREE.Vector3(...pin.dir).transformDirection(m);
    r.addScaledVector(n, -r.dot(n));
    return { ...b, o: v3add(b.o, [r.x, r.y, r.z]) };
  };
  const hinge = on(child.w * 0.75);
  const far = W(m, child.frame, top.x, top.y, tc / 2);
  // the height arrow, and the figures of its width and height (PanelWidgets)
  const cw = (x: number, y: number) => W(m, child.frame, x, y, tc);
  const avoid: Avoid[] = [
    { at: far, out: Wdir(m, child.frame.v), px: 20, w: 22, h: 26 },
    { at: cw(child.w / 2, 0), out: Wdir(m, frameNormal(child.frame)), px: 28, toward: true, w: 38, h: 12 },
    { at: cw(0, child.h / 2), out: Wdir(m, v3mul(child.frame.u, -1)), px: 36, w: 34, h: 12 },
  ];
  return (
    <HingeHoop
      hinge={hinge}
      reach={Math.hypot(v3dot(v3sub(far, hinge.o), hinge.x), v3dot(v3sub(far, hinge.o), hinge.y))}
      ends={[on(0).o, on(child.w).o]}
      value={h}
      zoneAt={zoneAt}
      messageAt={(a) => hingeText(t, check(a))}
      targets={targets}
      avoid={avoid}
      refused={refused?.h === h ? refused.why : undefined}
      onChange={(a) => useStore.getState().preview((x) => setConnection(x, c.id, { ...fromHinge(a), slant: true }))}
      onEnd={(cancel) => (cancel ? useStore.getState().cancel() : useStore.getState().commit())}
      onType={(a) => {
        const st = useStore.getState(), now = st.design.connections[c.id];
        if (check(a).zone === 'bad') setRefused({ h: now ? hingeOf(now.angle, now.dir) : h, why: t('hinge.cantSet', { reason: hingeText(t, check(a)) ?? '' }) });
        else st.apply((x) => setConnection(x, c.id, { ...fromHinge(a), slant: true }));
      }}
      testId="panel-hinge"
    />
  );
}

/** The selected shapes' gizmo (all on one panel): move in the panel's plane with smart snapping, turn about their centre. */
function ShapeGizmo({ d, ids, m, tolAt, job }: { d: Design; ids: string[]; m: THREE.Matrix4; tolAt: (p: V3) => number; job: Job | null }) {
  const found = ids.map((id) => findDetail(d, id)).filter((f): f is NonNullable<typeof f> => !!f);
  const panel = found[0]?.panel;
  if (!panel || job === 'size' || found.some((f) => f.panel.id !== panel.id)) return null;
  const box = shapesBox(found.map((f) => f.detail));
  const c = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const th = tOf(d, panel.id);
  const at = W(m, panel.frame, c.x, c.y, th / 2);
  const st = useStore.getState;
  // every start value (positions, box for snapping, pivot) comes from the design as it was at pointer-down
  const start = () => {
    const base = st().txnBase ?? st().design;
    const fs = ids.map((id) => findDetail(base, id)).filter((f): f is NonNullable<typeof f> => !!f);
    const b = shapesBox(fs.map((f) => f.detail));
    const pivot = fs.length === 1 ? { x: fs[0].detail.cx, y: fs[0].detail.cy } : { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    return { base, fs, box: b, pivot };
  };
  return (
    <Gizmo
      at={at}
      ax={Wdir(m, panel.frame.u)}
      ay={Wdir(m, panel.frame.v)}
      n={Wdir(m, frameNormal(panel.frame))}
      modes={jobModes(job)}
      onMove={(du, dv, ev) => {
        const { base, fs, box: b0 } = start();
        const ctx = !ev || noSmartSnap(ev) ? null : snapContext(base, panel.id, new Set(ids));
        const sn = ctx ? snapBox(ctx, { minX: b0.minX + du, maxX: b0.maxX + du, minY: b0.minY + dv, maxY: b0.maxY + dv }, tolAt(at)) : null;
        const x = !ev ? du : sn?.dx ? du + sn.dx : snap(du, ev), y = !ev ? dv : sn?.dy ? dv + sn.dy : snap(dv, ev);
        st().preview((dd) => {
          for (const f of fs) updateDetail(dd, f.detail.id, { cx: f.detail.cx + x, cy: f.detail.cy + y });
        });
        return { du: x, dv: y };
      }}
      onRotate={(deg) => {
        const { pivot } = start();
        st().preview((dd) => rotateDetails(dd, ids, deg, pivot));
      }}
      onEnd={(cancel) => (cancel ? st().cancel() : st().commit())}
      testId="gizmo"
    />
  );
}

function shapesBox(ds: Detail[]) {
  const boxes = ds.map((x) => detailBBox(x));
  return { minX: Math.min(...boxes.map((b) => b.minX)), maxX: Math.max(...boxes.map((b) => b.maxX)), minY: Math.min(...boxes.map((b) => b.minY)), maxY: Math.max(...boxes.map((b) => b.maxY)) };
}

/** The gizmo's handles for a job (none chosen: all of them); *Size* has handles of its own. */
const jobModes = (job: Job | null): GizmoMode[] | undefined => (job === 'move' ? ['pad', 'x', 'y'] : job === 'turn' ? ['ring'] : undefined);

/**
 * A selected shape's corners, dragged to resize it about the corner across (the *Size* job). A through-cut is edited
 * from any panel it reaches: on each of them (and on its own panel) its corners are shown where it cuts, and on each
 * panel it reaches a gizmo moves and turns it. Every edit changes the one source shape; snapping includes the panels
 * in its path. Where no job is chosen (Quick build), only a through-cut has them, all at once.
 */
function ShapeCorners({ d, id, tolAt, job }: { d: Design; id: string; tolAt: (p: V3) => number; job: Job | null }) {
  const f = findDetail(d, id);
  const reached = useMemo(() => (f && f.detail.op === 'cut' && f.detail.through ? panelsCutBy(d, id) : []), [d, id, f?.detail]);
  const through = !!f && f.detail.op === 'cut' && !!f.detail.through;
  if (!f || f.detail.shape === 'text' || (job ? job !== 'size' && !through : !through)) return null;
  const corners = !job || job === 'size', gizmos = job !== 'size';
  const S = f.panel, dt = f.detail;
  const n = frameNormal(S.frame);
  const thOf = (P: Panel) => tOf(d, P.id);
  const st = useStore.getState;
  // a source-local point, carried along the cut direction onto P's mid-plane
  const onto = (P: Panel, q: P2): V3 => {
    const w = toWorld(S.frame, q.x, q.y, 0);
    const mP = matDir(P.frame);
    const k = v3dot(n, mP);
    if (Math.abs(k) < 1e-6) return w;
    const lam = (thOf(P) / 2 - v3dot([w[0] - P.frame.o[0], w[1] - P.frame.o[1], w[2] - P.frame.o[2]], mP)) / k;
    return v3add(w, v3mul(n, lam));
  };
  const panels = [S, ...reached.map((pid) => d.panels[pid]).filter((P) => P && Math.abs(v3dot(n, frameNormal(P.frame))) > 1e-6)];
  const cs = detailCorners(dt);
  const ids = [id];
  return (
    <>
      {panels.map((P, pi) => (
        <group key={P.id}>
          {corners && cs.map((c, k) => (
            <ThroughCorner key={k} at={onto(P, c)} plane={{ p: onto(P, { x: dt.cx, y: dt.cy }), n: matDir(P.frame) }} S={S} fixed={cs[(k + 2) % 4]} rot={dt.shape === 'circle' ? 0 : (dt.rot ?? 0)} circle={dt.shape === 'circle'} id={id} tolAt={tolAt} testId={`tcorner-${pi}-${k}`} />
          ))}
          {pi > 0 && gizmos && (
            <Gizmo
              at={onto(P, { x: dt.cx, y: dt.cy })}
              ax={S.frame.u}
              ay={S.frame.v}
              n={n}
              modes={jobModes(job)}
              onMove={(du, dv, ev) => {
                const base = st().txnBase ?? st().design;
                const b0 = detailBBox(findDetail(base, id)!.detail);
                const ctx = !ev || noSmartSnap(ev) ? null : snapContext(base, S.id, new Set(ids));
                const at = onto(P, { x: dt.cx, y: dt.cy });
                const sn = ctx ? snapBox(ctx, { minX: b0.minX + du, maxX: b0.maxX + du, minY: b0.minY + dv, maxY: b0.maxY + dv }, tolAt(at)) : null;
                const x = !ev ? du : sn?.dx ? du + sn.dx : snap(du, ev), y = !ev ? dv : sn?.dy ? dv + sn.dy : snap(dv, ev);
                const o = findDetail(base, id)!.detail;
                st().preview((dd) => updateDetail(dd, id, { cx: o.cx + x, cy: o.cy + y }));
                return { du: x, dv: y };
              }}
              onRotate={(deg) => st().preview((dd) => rotateDetails(dd, ids, deg))}
              onEnd={(cancel) => (cancel ? st().cancel() : st().commit())}
              testId={`tgizmo-${pi}`}
            />
          )}
        </group>
      ))}
    </>
  );
}

/** One corner of a through-cut, shown where it cuts a panel: dragging it resizes the source shape about the opposite corner, along its own sides. */
function ThroughCorner(props: { at: V3; plane: { p: V3; n: V3 }; S: Panel; fixed: P2; rot: number; circle: boolean; id: string; tolAt: (p: V3) => number; testId: string }) {
  const ray = useRayFromScreen();
  const [hover, setHover] = useState(false);
  const st = useStore.getState;
  const down = useHandleDrag({
    move: (ev) => {
      const hit = ray(ev.clientX, ev.clientY).intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...props.plane.n), new THREE.Vector3(...props.plane.p)), new THREE.Vector3());
      if (!hit) return;
      let l = toLocal(props.S.frame, [hit.x, hit.y, hit.z]);
      const base = st().txnBase ?? st().design;
      const ctx = noSmartSnap(ev) ? null : snapContext(base, props.S.id, new Set([props.id]));
      const sn = ctx ? snapPoint(ctx, l, props.tolAt([hit.x, hit.y, hit.z])) : null;
      l = { x: sn?.dx ? l.x + sn.dx : snap(l.x, ev), y: sn?.dy ? l.y + sn.dy : snap(l.y, ev) };
      const a = (props.rot * Math.PI) / 180, c = Math.cos(a), s2 = Math.sin(a);
      const rx = l.x - props.fixed.x, ry = l.y - props.fixed.y;
      const lx = rx * c + ry * s2, ly = -rx * s2 + ry * c;
      let w = Math.max(0.5, Math.abs(lx)), h = Math.max(0.5, Math.abs(ly));
      if (props.circle) w = h = Math.max(w, h);
      else if (st().viewPrefs.keepRatio) {
        // Keep proportions, as the card, the 2D frame and the 3D shapes' frame do
        const b = findDetail(base, props.id)?.detail;
        if (b) {
          const f = Math.max(w / b.w, h / b.h);
          [w, h] = [b.w * f, b.h * f];
        }
      }
      const hx = ((Math.sign(lx) || 1) * w) / 2, hy = ((Math.sign(ly) || 1) * h) / 2;
      st().preview((dd) => updateDetail(dd, props.id, { cx: props.fixed.x + hx * c - hy * s2, cy: props.fixed.y + hx * s2 + hy * c, w, h }));
    },
    end: (cancel) => (cancel ? st().cancel() : st().commit()),
  });
  return (
    <ScreenSized position={props.at}>
      <mesh
        renderOrder={22}
        raycast={priorityRaycast}
        onPointerOver={(e) => (e.stopPropagation(), setHover(true))}
        onPointerOut={() => setHover(false)}
        onPointerDown={down}
        userData={{ testId: props.testId, noAO: true }}
      >
        <boxGeometry args={[hover ? 12 : 9, hover ? 12 : 9, hover ? 12 : 9]} />
        <meshBasicMaterial color={hover ? '#0f5d59' : '#d97706'} depthTest={false} depthWrite={false} transparent />
      </mesh>
    </ScreenSized>
  );
}

/** A selected floor panel's gizmo: move on the floor (snapping to other floor panels), turn about the vertical with everything grown on it. */
function FloorGizmo({ d, p, m, tolAt, job }: { d: Design; p: Panel; m: THREE.Matrix4; tolAt: (p: V3) => number; job: Job | null }) {
  const th = tOf(d, p.id);
  const st = useStore.getState;
  if (job === 'size') return null;
  const at = W(m, p.frame, p.w / 2, p.h / 2, th);
  const u = p.frame.u, v = p.frame.v;
  return (
    <Gizmo
      at={at}
      ax={Wdir(m, u)}
      ay={Wdir(m, v)}
      n={Wdir(m, frameNormal(p.frame))}
      modes={jobModes(job)}
      onMove={(du, dv, ev) => {
        const base = st().txnBase ?? st().design;
        let dx = u[0] * du + v[0] * dv, dz = u[2] * du + v[2] * dv;
        const smart = !!ev && !noSmartSnap(ev) && !boardFree(ev);
        const fl = smart ? flushMove(base, [p.id], FLOOR_FRAME, dx, -dz, tolAt(at) * 1.5, ev) : null;
        const sn = !fl && smart ? snapFloor(base, p.id, dx, dz, tolAt(at)) : null;
        if (fl) [dx, dz] = [fl.dx, -fl.dy];
        else if (sn) [dx, dz] = [sn.dx, sn.dz];
        else if (ev) [dx, dz] = [snap(dx, ev), snap(dz, ev)];
        showLanding([p.id], fl ? planeSegs(base, p.id, FLOOR_FRAME, fl.lines) : floorSegs(sn));
        st().preview((dd) => moveBox(dd as Design, boxRoots(base, p.id), dx, dz));
        return { du: dx * u[0] + dz * u[2], dv: dx * v[0] + dz * v[2] };
      }}
      onRotate={(deg) => {
        const base = st().txnBase ?? st().design;
        st().preview((dd) => turnBox(dd as Design, boxRoots(base, p.id), deg));
      }}
      onEnd={(cancel) => (cancel ? st().cancel() : st().commit())}
      testId="floor-gizmo"
    />
  );
}

/**
 * A selected panel placed on a face (milestone 29): the gizmo moves it in its
 * host's plane (its corners snapping to the face's targets: the host's corners
 * and shapes, other panels on the face, walls standing on it) and turns it
 * about the host's normal.
 */
/** A selected standing board's flip badge (milestone 42): its material goes to the other side of its line. */
function PlacedFlip({ d, p, m }: { d: Design; p: Panel; m: THREE.Matrix4 }) {
  const t = useT();
  const badge = useRef<HTMLButtonElement>(null);
  return (
    <StageHtml position={W(m, p.frame, p.w, p.h / 2, tOf(d, p.id) / 2)} keepInStage={{ ref: badge, place: 'center' }}>
      <button ref={badge} className="w-dim ghost flip-badge" onClick={() => useStore.getState().apply((x) => flipPlacedSide(x, p.id))} title={t('ghost.flip')} aria-label={t('ghost.flip')} data-testid="placed-flip-badge">
        <Icon name="flip" size={14} />
      </button>
    </StageHtml>
  );
}

function PlacedGizmo({ d, p, m, tolAt, job }: { d: Design; p: Panel; m: THREE.Matrix4; tolAt: (p: V3) => number; job: Job | null }) {
  const st = useStore.getState;
  const pl = p.place!;
  const hf = hostFace(d, pl.host, pl.face);
  const targets = useMemo(() => (hf ? faceTargets(d, pl.host, pl.face) : null), [d, pl.host, pl.face]);
  if (!hf || job === 'size') return null;
  const H = hf.H;
  const th = tOf(d, p.id);
  const at = W(m, p.frame, p.w / 2, pl.pose === 'flat' ? p.h / 2 : p.h / 2, th);
  // the panel's footprint on the face (host coordinates), as it was at the start of the drag
  const feet = (q: Panel): P2[] => {
    const pts = pl.pose === 'flat' ? [[0, 0], [q.w, 0], [q.w, q.h], [0, q.h]] : [[0, 0], [q.w, 0]];
    return pts.map(([x, y]) => toLocal(H, toWorld(q.frame, x, y, 0)));
  };
  return (
    <Gizmo
      at={at}
      ax={Wdir(m, H.u)}
      ay={Wdir(m, H.v)}
      n={Wdir(m, frameNormal(H))}
      // a divider slides along its row by its own arrow: the pad alone beside it
      modes={job === 'move' && p.divider ? ['pad'] : jobModes(job)}
      onMove={(du, dv, ev) => {
        const base = st().txnBase ?? st().design;
        const b = base.panels[p.id] ?? p;
        let dx = du, dy = dv;
        // flush against other panels' faces first; else the footprint corner nearest a target snaps onto it
        // Shift, as Alt, moves it without snapping to the face's targets (the grid stays)
        const smart = !!ev && !noSmartSnap(ev) && !boardFree(ev);
        const fl = smart ? flushMove(base, [p.id], H, du, dv, tolAt(at) * 1.5, ev) : null;
        let on: [P2, P2][] = fl ? fl.lines.map(([a, c]) => [a, c]) : [];
        if (fl) [dx, dy] = [fl.dx, fl.dy];
        else if (smart && targets) {
          let best: { x: number; y: number; d: number; on: [P2, P2] } | null = null;
          for (const q of feet(b)) {
            const sn = snapOnFace(targets, { x: q.x + dx, y: q.y + dy }, tolAt(at));
            if (!sn) continue;
            const ddx = sn.p.x - q.x - dx, ddy = sn.p.y - q.y - dy, dd = Math.hypot(ddx, ddy);
            if (!best || dd < best.d) best = { x: ddx, y: ddy, d: dd, on: sn.line ?? [sn.p, sn.p] };
          }
          if (best) [dx, dy, on] = [dx + best.x, dy + best.y, [best.on]];
          else if (ev) [dx, dy] = [snap(dx, ev), snap(dy, ev)];
        } else if (ev) [dx, dy] = [snap(dx, ev), snap(dy, ev)];
        showLanding([p.id], planeSegs(base, p.id, H, on));
        st().preview((dd) => movePlaced(dd, p.id, dx, dy));
        return { du: dx, dv: dy };
      }}
      onRotate={(deg) => st().preview((dd) => rotatePlaced(dd, p.id, deg))}
      onEnd={(cancel) => (cancel ? st().cancel() : st().commit())}
      testId="placed-gizmo"
    />
  );
}

/**
 * A placed board's two more turn rings (the owner, 5 December 2026: "rotate added boards and dividers in all axes
 * (gizmo needs an update as well)"), beside the one that turns it on its host: red tilts it about its own line (a
 * standing board leans, a flat one lifts its back), blue lifts one end (src/model/turn.ts). A divider only leans, and
 * one crossing another not at all.
 */
function TurnRings({ d, p, m }: { d: Design; p: Panel; m: THREE.Matrix4 }) {
  const st = useStore.getState;
  const pl = p.place;
  const hf = pl ? hostFrame(d, pl.host) : null;
  const lay = pl && placeFrame(d, { ...pl, roll: 0, tilt: 0 });
  const rolled = pl && placeFrame(d, { ...pl, tilt: 0 }, p);
  if (!pl || !hf || !lay || !rolled || parentConnection(d, p.id)) return null;
  const at = W(m, p.frame, p.w / 2, p.h / 2, tOf(d, p.id));
  const out = faceOut(hf.frame, pl.host === null ? 1 : pl.face);
  // each ring turns about the axis its angle turns about: positive from its first axis toward its second
  const k = matDir(rolled);
  const turn = (key: 'tilt' | 'roll') => (deg: number) => {
    const b = (st().txnBase ?? st().design).panels[p.id]?.place;
    st().preview((dd) => void setPlacedTurn(dd, p.id, { [key]: (b?.[key] ?? 0) + deg }));
  };
  const end = (cancel: boolean) => (cancel ? st().cancel() : st().commit());
  const canTilt = !p.divider || !!pl.tilt || !leanBlocked(d, p.id);
  return (
    <>
      {canTilt && <Gizmo at={at} ax={Wdir(m, rolled.v)} ay={Wdir(m, k)} n={Wdir(m, v3norm(v3cross(rolled.v, k)))} modes={['ring']} onRotate={turn('tilt')} onEnd={end} testId="placed-tilt" ringColor="#d4543c" hideEdgeOn ringRadius={80} ringHint="stage.gizmo.lean" />}
      {!p.divider && <Gizmo at={at} ax={Wdir(m, lay.u)} ay={Wdir(m, out)} n={Wdir(m, v3norm(v3cross(lay.u, out)))} modes={['ring']} onRotate={turn('roll')} onEnd={end} testId="placed-roll" ringColor="#2f6feb" hideEdgeOn ringRadius={94} ringHint="stage.gizmo.lift" />}
    </>
  );
}

/**
 * Several selected panels on one surface (milestone 31): the gizmo moves them
 * together in that plane (floor panels on the floor, panels placed on one face
 * in that face's plane).
 */
function GroupGizmo({ d, ids, tolAt }: { d: Design; ids: string[]; tolAt: (p: V3) => number }) {
  const st = useStore.getState;
  const c = commonPlane(d, ids);
  if (!('surface' in c)) return null;
  const s = c.surface;
  const F = s.kind === 'floor' ? FLOOR_FRAME : d.panels[s.host]?.frame;
  if (!F) return null;
  // the middle of the group, on top of it
  const pts = ids.map((id) => toWorld(d.panels[id].frame, d.panels[id].w / 2, d.panels[id].h / 2, tOf(d, id)));
  const at: V3 = [0, 1, 2].map((k) => pts.reduce((a, q) => a + q[k], 0) / pts.length) as V3;
  return (
    <Gizmo
      at={at}
      ax={F.u}
      ay={F.v}
      n={frameNormal(F)}
      modes={['pad', 'x', 'y']}
      onMove={(du, dv, ev) => {
        // together, as one board does: against the boards around them (Shift or Alt: off), otherwise to the grid
        const fl = ev && !noSmartSnap(ev) && !boardFree(ev) ? flushMove(st().txnBase ?? st().design, ids, F, du, dv, tolAt(at) * 1.5, ev) : null;
        const dx = fl ? fl.dx : ev ? snap(du, ev) : du, dy = fl ? fl.dy : ev ? snap(dv, ev) : dv;
        showLanding(ids, planeSegs(st().txnBase ?? st().design, ids[0], F, fl?.lines ?? []));
        st().preview((dd) => {
          for (const id of ids) {
            if (dd.panels[id]?.place) movePlaced(dd, id, dx, dy);
            else movePanel(dd, id, dx, -dy);
          }
        });
        return { du: dx, dv: dy };
      }}
      onEnd={(cancel) => (cancel ? st().cancel() : st().commit())}
      testId="group-gizmo"
    />
  );
}

/** A wall standing at 90° on a base (a divider counts): Shift-click another for + Divider. */
function isWallLike(d: Design, id: string): boolean {
  const c = parentConnection(d, id);
  return !!c && Math.abs(c.angle - 90) < 1e-6 && !parentConnection(d, c.a.panelId);
}

/**
 * A selected divider (milestone 44): a slide arrow on its face (along its
 * normal) that moves it, snapping to even spacing in its row, and the
 * compartment sizes along the row (the two next to it can be typed). Its
 * ends find the boards around it again as it moves.
 */
function DividerSlide({ d, id, m, tolAt }: { d: Design; id: string; m: THREE.Matrix4; tolAt: (p: V3) => number }) {
  const tt = useT();
  const p = d.panels[id];
  const st = useStore.getState;
  const row = dividerRow(d, id);
  const ax = dividerAxes(d, id);
  if (!p?.divider || !row || !ax) return null;
  const base = d.panels[row.baseId];
  if (!base) return null;
  const th = row.t;
  // positions relative to the row's start, so the arrow's value stays positive
  const rel = { lo: 0, hi: row.hi - row.lo, others: row.others.map((o) => o - row.lo) };
  const pos = row.pos - row.lo;
  const axis = Wdir(m, [base.frame.u[0] * row.n.x + base.frame.v[0] * row.n.y, base.frame.u[1] * row.n.x + base.frame.v[1] * row.n.y, base.frame.u[2] * row.n.x + base.frame.v[2] * row.n.y]);
  // on the face, low and in the middle: clear of the height arrow (top) and the compartment labels (above the top)
  const at = W(m, p.frame, p.w / 2, p.h * 0.3, th / 2);
  const move = (v: number, snapIt: boolean) => {
    const off = snapIt ? (snapDividerOffset(rel, v, th, tolAt(at)) ?? v) : v;
    st().preview((x) => setDividerOffset(x, id, off + row.lo));
  };
  // compartments along the row, labelled at the dividers' top
  const labels: { mid: number; size: number; side: 'left' | 'right' | null }[] = [];
  const slabs = [...rel.others, pos].sort((a, b) => a - b);
  let cur = 0;
  for (const o of [...slabs, null]) {
    const end = o === null ? rel.hi : o;
    if (end - cur > 0.5) labels.push({ mid: (cur + end) / 2, size: end - cur, side: o === pos ? 'left' : Math.abs(cur - (pos + th)) < 1e-9 ? 'right' : null });
    if (o !== null) cur = o + th;
  }
  // towards one end of the divider, clear of the slide arrow (middle)
  const a0 = p.divider.at;
  const span = p.w;
  const s = span * 0.32;
  const topAt = (mid: number): V3 => {
    const q = { x: a0.x + ax.dir.x * s, y: a0.y + ax.dir.y * s };
    const k = row.lo + mid - (q.x * row.n.x + q.y * row.n.y);
    return W(m, base.frame, q.x + row.n.x * k, q.y + row.n.y * k, th + p.h);
  };
  return (
    <>
      <PushPull
        at={at}
        axis={axis}
        value={pos}
        min={0.5}
        onPreview={(v) => move(v, true)}
        onCommit={() => st().commit()}
        onCancel={() => {
          st().cancel();
          st().select({ kind: 'panel', id });
        }}
        color="#e0a21b"
        testId="div-slide"
      />
      {labels.map((l, i) => (
        <Dimension
          key={i}
          a={topAt(l.mid - l.size / 2)}
          b={topAt(l.mid + l.size / 2)}
          out={Wdir(m, matDir(base.frame))}
          px={18}
          k=""
          title={tt('div.compartment')}
          value={Math.round(l.size * 10) / 10}
          unit={tt('unit.mm')}
          min={1}
          onCommit={
            l.side
              ? (v) => {
                  const off = l.side === 'left' ? l.mid - l.size / 2 + v : l.mid + l.size / 2 - v - th;
                  move(off, false);
                  st().commit();
                }
              : undefined
          }
          testId={`div-comp-${i}`}
        />
      ))}
    </>
  );
}

/** Faces picked for "Divider between": a marker on each, and at the second one the pill (greyed with the reason when no divider fits). */
/**
 * Two facing walls selected (milestone 32): a floating + Divider button
 * between them puts a divider halfway along where they overlap; greyed, with
 * the reason, when no divider fits.
 */
function DividerButton({ d, a, b }: { d: Design; a: string; b: string }) {
  const t = useT();
  const plan = planDividerFor(d, a, b);
  const picks = wallPicks(d, a, b);
  if (!picks) return null;
  const at: V3 = [(picks[0].point[0] + picks[1].point[0]) / 2, (picks[0].point[1] + picks[1].point[1]) / 2, (picks[0].point[2] + picks[1].point[2]) / 2];
  return (
    <StageHtml position={at}>
      <button
        className={`w-pill between-pill ${plan.ok ? '' : 'off'}`}
        disabled={!plan.ok}
        title={plan.ok ? undefined : t(`div.why.${plan.reason}` as 'div.why.notParallel')}
        onClick={() => {
          const st = useStore.getState();
          let id: string | null = null;
          st.apply((x) => void (id = addDividerFor(x, a, b)));
          if (id) st.select({ kind: 'panel', id });
        }}
        data-testid="add-divider"
      >
        <Icon name="plus" /> {t('div.add')}
        {!plan.ok && (
          <span className="why" data-testid="add-divider-why">
            {t(`div.why.${plan.reason}` as 'div.why.notParallel')}
          </span>
        )}
      </button>
    </StageHtml>
  );
}

/** Selected panel: width/height push-pull arrows and in-place dimensions. */
function PanelWidgets({ d, p, m, dims }: { d: Design; p: Panel; m: THREE.Matrix4; dims: boolean }) {
  const t = useT();
  const th = tOf(d, p.id);
  const st = useStore.getState;
  const resize = (w: number) => st().preview((x) => setPanelSize(x, p.id, w, undefined));
  // the measures run along the bottom and left edges, just outside the panel, on its material's face
  const Wv = (x: number, y: number) => W(m, p.frame, x, y, th);
  const u = Wdir(m, p.frame.u), v = Wdir(m, p.frame.v);
  // a slider's slot runs out from under two of its sides: their arrows and figure stand clear of its ends' handles
  const mo = motionOf(d, p.id), slot = mo?.kind === 'slide' && mo.moverId === p.id && moveKindOf(mo) ? slotFit(d, mo).along : null;
  const aside = { x: slot && Math.abs(slot.y) > Math.abs(slot.x) ? 1 : 0, y: slot && Math.abs(slot.x) >= Math.abs(slot.y) ? 1 : 0 };
  const pp = pushPullAnchors(p, { x: aside.x ? 0.9 : 0.5, y: aside.y ? 0.9 : 0.5 });
  // a board on another board or on the floor (not a wall, not a divider): an arrow on each side, the side across from
  // it staying where it is, the side pulled snapping to the edges and boards around it (Shift: no snap)
  const sides = resizableFromAnySide(d, p.id) ? resizeSides(p) : [];
  const reach = (g?: PushDrag) => (g && !g.shift && st().viewPrefs.snap ? SNAP_PX * g.mmPerPx : 0);
  const pulled = (side: ResizeSide, make: (x: Design, tol: number) => number) => (g?: PushDrag) => {
    const base = st().txnBase ?? st().design, tol = reach(g);
    let made = 0;
    st().preview((x) => void (made = make(x, tol)));
    showLanding([p.id], sizeLanding(base, p.id, side, made, tol));
  };
  const pull = (side: ResizeSide) => (v: number, g?: PushDrag) => pulled(side, (x, tol) => resizeFrom(x, p.id, side, v, tol))(g);
  // a wall grown on another, or a divider: its height snaps to the boards it touches in the same way
  const pullTop = (h: number, g?: PushDrag) => pulled('top', (x, tol) => pullHeight(x, p.id, h, tol))(g);
  const any = sides.length > 0;
  // a board grown on another takes its width from the edge it stands on, and a divider from the boards at its ends: no
  // arrow or field here that would resize something else than what is selected (the card says where the width is set)
  const ownWidth = !p.divider && !parentConnection(d, p.id);
  // the measures stand a fixed distance out on screen; with arrows on the left and front sides, out past them (an arrow is about 42 px long)
  // a board standing on something has its width measured out along what it stands on, on the side looked at from, not
  // down through it
  const stands = p.place?.pose === 'standing' || !!p.divider || !!parentConnection(d, p.id);
  const n = Wdir(m, frameNormal(p.frame)), front = useTowardCamera(n, Wv(p.w / 2, p.h / 2));
  // seen nearly edge-on the labels pile up on the panel (and on its gizmo): hidden until the view turns
  const grazing = useGrazing(Wdir(m, frameNormal(p.frame)), Wv(p.w / 2, p.h / 2));
  // a box's base whose sizes are stated inside or crease to crease shows them so, as its card does (the walkthrough of
  // 6 December 2026: the stage said D 43.2 where the card said Depth inside 40), with letters in the student's language
  const box = trayOf(d, p.id);
  const stated = box && box.baseId === p.id && (d.sizeAs ?? 'outside') !== 'outside' ? { w: statedField(d, box.id, 'w'), d: statedField(d, box.id, 'd') } : null;
  const dimK = (k: 'w' | 'd' | 'h', inside: unknown) => (inside ? t('dim.stated', { k: t(`dim.${k}`), as: t(`dim.as.${d.sizeAs === 'crease' ? 'crease' : 'inside'}`) }) : t(`dim.${k}`));
  const pushPull = (testId: string, q: { x: number; y: number }, axis: V3, value: number, offset: number, onPreview: (v: number, g?: PushDrag) => void) => (
    <PushPull at={W(m, p.frame, q.x, q.y, th / 2)} axis={axis} value={value} offset={offset} min={5} onPreview={onPreview} onCommit={() => st().commit()} onCancel={() => st().cancel()} testId={testId} snaps={any || testId === 'pp-height'} />
  );
  return (
    <>
      {ownWidth && pushPull('pp-width', pp.width, u, p.w, pp.width.x - p.w, any ? pull('right') : resize)}
      {pushPull('pp-height', pp.height, v, p.h, pp.height.y - p.h, any ? pull('top') : pullTop)}
      {sides.includes('left') && pushPull('pp-left', pp.left, v3mul(u, -1), p.w, -pp.left.x, pull('left'))}
      {sides.includes('bottom') && pushPull('pp-bottom', pp.bottom, v3mul(v, -1), p.h, -pp.bottom.y, pull('bottom'))}
      {dims && !grazing && (
        <>
          <Dimension a={Wv(0, 0)} b={Wv(p.w, 0)} out={stands ? v3mul(n, front) : v3mul(v, -1)} px={sides.includes('bottom') ? 72 : 28} along={aside.x ? 0 : 0.5} k={dimK('w', stated)} value={stated ? stated.w.value : p.w} unit={t('unit.mm')} onCommit={!ownWidth ? undefined : (w) => st().apply((x) => (stated ? stated.w.commit(x, w) : setPanelSize(x, p.id, w, undefined)))} testId="dim-w" />
          {/* a board lying level: its depth, as its card says (the Workshop brief, 5 December 2026) */}
          <Dimension a={Wv(0, 0)} b={Wv(0, p.h)} out={v3mul(u, -1)} px={sides.includes('left') ? 84 : 36} along={aside.y ? 0 : 0.5} k={dimK(liesLevel(d, p) ? 'd' : 'h', stated)} value={stated ? stated.d.value : p.h} unit={t('unit.mm')} onCommit={(h) => st().apply((x) => (stated ? stated.d.commit(x, h) : setPanelSize(x, p.id, undefined, h)))} testId="dim-h" />
        </>
      )}
    </>
  );
}

/** Where a connection's seam is, in display space. */
function seamPoint(d: Design, c: Connection, xf: Map<string, THREE.Matrix4>, at = 0.5): V3 | null {
  // a tray's rounded corner (milestone 64): the middle of its band
  if (c.wing) {
    const b = bandOf(d, c);
    if (!b) return null;
    const mid = bandPose(b, 1, 2).outer[1];
    const w = new THREE.Vector3(...bandWorld(b, mid, b.span[0] + (b.span[1] - b.span[0]) * at)).applyMatrix4(xf.get(b.parent) ?? IDM);
    return [w.x, w.y, w.z];
  }
  const end = c.b.edge !== FACE ? c.b : c.a.edge !== FACE ? c.a : null;
  if (!end) {
    const p = d.panels[c.a.panelId];
    return p ? W(xf.get(p.id) ?? IDM, p.frame, p.w / 2, p.h, tOf(d, p.id) / 2) : null;
  }
  const p = d.panels[end.panelId];
  if (!p) return null;
  const e = findEdge(p, end.edge);
  if (!e) return null;
  const s = at;
  const x = e.a.x + (e.b.x - e.a.x) * s, y = e.a.y + (e.b.y - e.a.y) * s;
  return W(xf.get(p.id) ?? IDM, p.frame, x, y, tOf(d, p.id) / 2);
}

/** Joint pills: the focused panel's connections (and broken ones, always). Clicking one opens its settings. */
function SeamPills({ d, focus, all, xf, openJoint, hidden }: { d: Design; focus: string | null; all?: boolean; xf: Map<string, THREE.Matrix4>; openJoint: string | null; hidden?: Set<string> }) {
  const t = useT();
  // the joints view: the selected panel's joints only (none while nothing is selected); otherwise the broken ones
  const list = Object.values(d.connections).filter((c) => (all ? !!focus && (c.a.panelId === focus || c.b.panelId === focus) : c.broken) && !hidden?.has(c.a.panelId) && !hidden?.has(c.b.panelId));
  const [menu, setMenu] = useState<string | null>(null);
  // a label low on the stage opens its menu upwards, the pictures being taller than the words were
  const [up, setUp] = useState(false);
  // a click elsewhere, or Esc, closes the menu
  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => !(e.target as HTMLElement | null)?.closest?.('.pill-wrap') && setMenu(null);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
    };
  }, [menu]);
  return (
    <>
      {list.map((c) => {
        const at = seamPoint(d, c, xf, 0.24);
        if (!at) return null;
        const other = c.a.panelId === focus ? c.b.panelId : c.a.panelId;
        const owner = focus && (c.a.panelId === focus || c.b.panelId === focus) ? focus : c.b.panelId;
        const open = menu === c.id;
        const kinds = open ? allowedKinds(d, c) : [];
        return (
          <StageHtml key={c.id} position={at} {...(open ? { zIndexRange: [60, 50] } : {})}>
            <div className="pill-wrap">
              <button
                className={`w-pill ${c.broken ? 'broken' : ''} ${openJoint === c.id || open ? 'on' : ''}`}
                title={t('conn.with', { kind: t(connKindKey(d, c, c.kind)), panel: panelLabel(d, other, t) })}
                aria-expanded={open}
                onClick={(e) => {
                  setUp(e.currentTarget.getBoundingClientRect().top > window.innerHeight * 0.5);
                  setMenu(open ? null : c.id);
                }}
                data-testid={`seam-pill-${c.kind}`}
              >
                <Icon name={c.broken ? 'alert' : c.kind} />
                {t(slitCorner(d, c) ? cornerKindShort(c.kind) : (`conn.short.${c.kind}` as 'conn.short.fold'))}
              </button>
              {open && (
                // a joint's own menu (it was only in the card's advanced section)
                <div className={`joint-menu ${up ? 'up' : ''}`} role="menu" data-testid="joint-menu" onPointerDown={(e) => e.stopPropagation()}>
                  <p className="joint-menu-head" dir="auto">
                    {panelLabel(d, c.a.panelId, t)} · {panelLabel(d, c.b.panelId, t)}
                  </p>
                  {jointWhy(c) && (
                    <p className="joint-menu-why" dir="auto" data-testid="joint-menu-why">
                      {t(jointWhy(c)!)}
                    </p>
                  )}
                  <JointTiles
                    board={matOf(d, c.a.panelId).kind}
                    value={c.kind}
                    kinds={kinds}
                    name={(k) => t(connKindKey(d, c, k))}
                    corner={slitCorner(d, c)}
                    label={t('edge.connection')}
                    onChange={(k) => {
                      useStore.getState().apply((x) => void setConnection(x, c.id, { kind: k }));
                      setMenu(null);
                    }}
                    tileId="joint-kind"
                  />
                  {c.kind === 'tabslot' && (
                    // how the tabs hold: flush, folded under, self-locking, bolted
                    <div className="joint-menu-sub" role="group" aria-label={t('conn.tabLen')}>
                      <p className="joint-menu-head">{t('conn.tabLen')}</p>
                      {tabLocks(matOf(d, ownerOf(c).owner), c.tabLen).map((k) => (
                        <button
                          key={k}
                          role="menuitemradio"
                          aria-checked={(c.tabLen ?? 'flush') === k}
                          className={(c.tabLen ?? 'flush') === k ? 'on' : ''}
                              onClick={() => {
                            if (k !== (c.tabLen ?? 'flush')) useStore.getState().apply((x) => void setConnection(x, c.id, { tabLen: k }));
                            setMenu(null);
                          }}
                          data-testid={`joint-tablen-${k}`}
                        >
                          {t(`conn.tabLen.${k}`)}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    className="link"
                    onClick={() => {
                      const st = useStore.getState();
                      if (st.selection?.kind !== 'panel' || st.selection.id !== owner) st.select(boardSel(owner));
                      st.set({ openJoint: c.id });
                      setMenu(null);
                      requestAnimationFrame(() => document.querySelector('[data-testid=inspector-connection]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
                    }}
                    data-testid="joint-more"
                  >
                    {t('joint.more')}
                  </button>
                </div>
              )}
            </div>
          </StageHtml>
        );
      })}
    </>
  );
}

/** The teal of the phone's lit boards (the mockup's accent). */
const STAGE_GLOW = '#14a39a';

/** 3D camera kept while another view is open, so returning restores the same framing. */
const savedCam: { ortho: boolean; position?: [number, number, number]; target?: [number, number, number]; zoom?: number } = { ortho: false };

function CameraKeeper() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    // a stage opened to be framed (E3: the model just made) is framed, not put back as it was
    const framing = !!useStore.getState().frameReq;
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        const { camera, controls, invalidate } = get() as unknown as { camera: THREE.Camera & { zoom: number; updateProjectionMatrix(): void }; controls: { target: THREE.Vector3; update(): void } | null; invalidate: () => void };
        if (!savedCam.position || framing || useStore.getState().frameReq) return;
        camera.position.set(...savedCam.position);
        if (savedCam.zoom && camera instanceof THREE.OrthographicCamera) camera.zoom = savedCam.zoom;
        camera.updateProjectionMatrix();
        if (controls && savedCam.target) {
          controls.target.set(...savedCam.target);
          controls.update();
        }
        invalidate();
      });
    });
    return () => {
      cancelAnimationFrame(raf);
      const { camera, controls } = get() as unknown as { camera: THREE.Camera & { zoom: number }; controls: { target: THREE.Vector3 } | null };
      savedCam.position = camera.position.toArray() as [number, number, number];
      savedCam.zoom = camera.zoom;
      if (controls) savedCam.target = controls.target.toArray() as [number, number, number];
    };
  }, []);
  return null;
}

function designBox(d: Design): THREE.Box3 {
  const box = new THREE.Box3();
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    const m = frameMatrix(p.frame);
    for (const [x, y] of [[0, 0], [p.w, 0], [p.w, p.h], [0, p.h]]) box.expandByPoint(new THREE.Vector3(x, y, 0).applyMatrix4(m));
  }
  return box;
}

/**
 * The stage's free strip across (px from the canvas's left): right of the tool rail and the Shapes card and left
 * of the card, where they cover it (milestone 139). The whole canvas when nothing does.
 */
function freeStageX(width: number): { left: number; right: number } {
  const cv = document.querySelector('main.viewport canvas') ?? document.querySelector('main canvas');
  const c = cv?.getBoundingClientRect();
  if (!c) return { left: 0, right: width };
  let left = 0, right = width;
  // the rail, the card and the open parts list (Workshop M4), on whichever side they stand (Hebrew puts the rail on the
  // right and the card on the left: they were not counted there)
  const keep = (sel: string, minH: number) => {
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.height <= minH) continue;
      if (r.left + r.width / 2 - c.left < width / 2) left = Math.max(left, r.right - c.left + 8);
      else right = Math.min(right, r.left - c.left - 8);
    }
  };
  keep('.rail', 0);
  keep('.card-dock', 80);
  keep('.parts-nav.open', 120);
  // the Shapes tool's card stands beside the rail while it draws (it grew a Board row and descriptions in milestone 183)
  keep('.quick-card.shape-card', 80);
  keep('.rail-fly', 80);
  // Guided's first-use demo card stands in the corner
  keep('.g-demo', 80);
  return right - left > 120 ? { left, right } : { left: 0, right: width };
}

function CameraRig({ ortho, fitSignal, onAutoFit, preview }: { ortho: boolean; fitSignal: number; onAutoFit: () => void; preview?: boolean }) {
  const { camera, set, size, controls, invalidate } = useThree() as unknown as {
    camera: THREE.Camera & { zoom: number; updateProjectionMatrix(): void };
    set: (s: { camera: THREE.Camera }) => void;
    size: { width: number; height: number };
    controls: { target: THREE.Vector3; update(): void } | null;
    invalidate: () => void;
  };
  const first = useRef(true);
  const order = useStore((s) => s.design.order);
  const material = useStore((s) => s.design.material.id);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (!ortho) return;
    }
    const target = controls?.target ?? new THREE.Vector3();
    const dir = new THREE.Vector3().subVectors(camera.position, target).normalize();
    const fov = 45;
    const tanH = Math.tan((fov * Math.PI) / 360);
    if (ortho && camera instanceof THREE.PerspectiveCamera) {
      const dist = camera.position.distanceTo(target);
      const visH = 2 * dist * tanH;
      const c = new THREE.OrthographicCamera(-size.width / 2, size.width / 2, size.height / 2, -size.height / 2, -20000, 20000);
      c.position.copy(target).addScaledVector(dir, Math.max(dist, 2000));
      c.quaternion.copy(camera.quaternion);
      c.up.copy(camera.up);
      c.zoom = size.height / visH;
      c.updateProjectionMatrix();
      set({ camera: c });
    } else if (!ortho && camera instanceof THREE.OrthographicCamera) {
      const visH = size.height / camera.zoom;
      const dist = visH / (2 * tanH);
      const c = new THREE.PerspectiveCamera(fov, size.width / size.height, 1, 20000);
      c.position.copy(target).addScaledVector(dir, dist);
      c.quaternion.copy(camera.quaternion);
      c.up.copy(camera.up);
      c.updateProjectionMatrix();
      set({ camera: c });
    }
  }, [ortho]);
  /** Frame these boards (all the stage shows when none are named). */
  const frame = (only?: string[]) => {
    // milestone 152: the design as the stage shows it (lids and top flaps open), so nothing is framed out
    const st = useStore.getState();
    // while the parts list shows only some boards (Workshop M4), those
    const hide = isolationHides(st);
    const ids = only ?? (hide.length ? st.design.order.filter((id) => !hide.includes(id)) : undefined);
    const box = shownBox(st.design, st.lidShut, ids);
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(200, 0, 200));
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(50, box.getSize(new THREE.Vector3()).length() / 2);
    const target = controls?.target ?? new THREE.Vector3();
    let dir = new THREE.Vector3().subVectors(camera.position, target).normalize();
    // never framed from below the floor or edge-on to it (milestone 139, REPORT.md H7: a view below the floor
    // carried into a new design, where nothing could be drawn)
    if (!(dir.y > 0.15)) dir = new THREE.Vector3(0.55, 0.6, 0.85).normalize();
    // one standing board focused (Workshop M4): seen on its face from the side the camera was on, a little from above
    // and aside, not edge-on
    const n = only?.length === 1 ? shownNormal(st.design, only[0], st.lidShut) : null;
    if (n && Math.abs(n.y) < 0.9) {
      n.y = 0;
      n.normalize();
      if (n.dot(dir) < 0) n.negate();
      const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n);
      if (side.dot(dir) < 0) side.negate();
      dir = n.addScaledVector(side, 0.35).add(new THREE.Vector3(0, 0.55, 0)).normalize();
    }
    // a focused part keeps more room round it than the whole design
    const pad = only ? 1.25 : 1;
    // the part of the stage the rail and the card leave free (milestone 139: *Fit view* and new parts were framed
    // under the card): the design is framed there, not in the middle of the whole canvas
    const free = freeStageX(size.width);
    const W = Math.max(120, free.right - free.left);
    const off = (free.left + free.right) / 2 - size.width / 2;
    const tanV = Math.tan((45 * Math.PI) / 360);
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = Math.min(W, size.height) / (radius * 2.4 * pad);
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
      target.copy(center).addScaledVector(right, -off / camera.zoom);
      camera.position.copy(target).addScaledVector(dir, 2000);
    } else {
      const dist = Math.max((radius * 1.3 * pad) / tanV, (radius * 1.3 * pad) / (tanV * (W / size.height)));
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
      target.copy(center).addScaledVector(right, (-off * 2 * dist * tanV) / size.height);
      camera.position.copy(target).addScaledVector(dir, dist);
    }
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    controls?.update();
    invalidate();
  };
  useEffect(() => {
    if (fitSignal) frame();
  }, [fitSignal]);
  // the parts list's Focus, *Show only these* and *Show in 3D* (Workshop M4): taken once, by the main stage (the nets'
  // folded preview leaves it); a request made before the stage was there waits for its size
  const req = useStore((s) => s.frameReq);
  // (E3: once the orbit controls are there, so their target is the one framed, on a stage just opened after a Make)
  useEffect(() => {
    if (!req || preview || !controls) return;
    const id = setTimeout(() => {
      if (useStore.getState().frameReq?.n !== req.n) return;
      frame(req.ids ?? undefined);
      useStore.setState({ frameReq: null });
    }, size.width ? 0 : 120);
    return () => clearTimeout(id);
  }, [req?.n, size.width > 0, !!controls]);
  // milestone 152: the camera and the canvas's size, for the framing spec (where the test hook is, dev or ?test)
  useEffect(() => {
    const hook = (window as unknown as { __cutforge?: Record<string, unknown> }).__cutforge;
    if (hook) hook.stage = () => ({ camera, width: size.width, height: size.height });
  }, [camera, size.width, size.height]);
  // a new or opened design is framed (milestone 139, REPORT.md H7: it kept the last design's view)
  const designId = useStore((s) => s.design.id);
  const seenId = useRef(designId);
  useEffect(() => {
    if (seenId.current === designId) return;
    seenId.current = designId;
    // (the tour's practice board is seen as its steps set it)
    if (useStore.getState().tour?.home?.practice === designId) return;
    const id = setTimeout(onAutoFit, 150);
    return () => clearTimeout(id);
  }, [designId]);
  // an edit that makes the design bigger past what the stage shows (a box made taller off the top, a lid that lifts off
  // put down beside the box under the card: the walkthrough of 6 December 2026) frames it again, once the edit is
  // made (not during a drag); one that makes it smaller leaves the view as the student had it
  const design = useStore((s) => s.design);
  const lastBox = useRef<{ id: string; box: THREE.Box3 } | null>(null);
  useEffect(() => {
    if (preview) return;
    const id = setTimeout(() => {
      const st = useStore.getState();
      if (st.txnBase || !size.width) return;
      const hide = isolationHides(st);
      const box = shownBox(st.design, st.lidShut, hide.length ? st.design.order.filter((x) => !hide.includes(x)) : undefined);
      const prev = lastBox.current;
      lastBox.current = box.isEmpty() ? null : { id: st.design.id, box: box.clone() };
      if (box.isEmpty() || !prev || prev.id !== st.design.id || prev.box.clone().expandByScalar(1).containsBox(box)) return;
      camera.updateMatrixWorld();
      const free = freeStageX(size.width);
      const out = [0, 1, 2, 3, 4, 5, 6, 7].some((k) => {
        const v = new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(camera);
        const x = ((v.x + 1) / 2) * size.width;
        const offX = x + 4 < free.left || x - 4 > free.right;
        return offX || Math.abs(v.y) >= 1.02;
      });
      if (out) onAutoFit();
    }, 250);
    return () => clearTimeout(id);
  }, [design]);
  // a view that shows none of the design (after a view switch, a new template
  // or a material change) frames it again by itself
  useEffect(() => {
    const check = () => {
      const box = designBox(useStore.getState().design);
      if (box.isEmpty()) return;
      camera.updateMatrixWorld();
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      if (!fr.intersectsBox(box)) onAutoFit();
    };
    // again once the stage has its size and any saved view is back (milestone 140: after a reload the stage could
    // stay blank, the box out of view, until *Fit view*)
    const ids = [setTimeout(check, 120), setTimeout(check, 900)];
    return () => ids.forEach(clearTimeout);
  }, [order, material]);
  return null;
}

const AUTO_KEY = 'cutforge.autoQuality';
function storedAuto(): 'simple' | 'rich' | null {
  try {
    const v = localStorage.getItem(AUTO_KEY);
    return v === 'simple' || v === 'rich' ? v : null;
  } catch {
    return null;
  }
}

/**
 * Auto quality: software renderers start (and stay) Simple; otherwise start
 * Rich and drop to Simple if orbiting runs slowly. The result is remembered.
 */
function QualityProbe({ pref, onResolve }: { pref: Quality; onResolve: (q: 'simple' | 'rich') => void }) {
  const { gl } = useThree();
  const samples = useRef<number[]>([]);
  const last = useRef(0);
  const done = useRef(false);
  useEffect(() => {
    if (pref !== 'auto') return;
    const known = storedAuto();
    if (known) return onResolve(known);
    const ctx = gl.getContext();
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|software|basic render/i.test(name)) {
      done.current = true;
      onResolve('simple');
    } else onResolve('rich');
  }, [pref]);
  useFrame(() => {
    if (pref !== 'auto' || done.current || storedAuto()) return;
    const now = performance.now();
    const dt = now - last.current;
    last.current = now;
    const fresh = dt > 0;
    if (fresh && dt < 150) samples.current.push(dt);
    if (samples.current.length >= 40) {
      done.current = true;
      const s = [...samples.current].sort((a, b) => a - b);
      const q = s[Math.floor(s.length / 2)] > 28 ? 'simple' : 'rich';
      try {
        localStorage.setItem(AUTO_KEY, q);
      } catch {
        /* ignore */
      }
      onResolve(q);
    }
  });
  return null;
}

function ViewSettings({ onClose }: { onClose: () => void }) {
  const t = useT();
  const prefs = useStore((s) => s.viewPrefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const tileOk = shown(useFeature('net.tile'));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: PointerEvent) => !ref.current?.parentElement?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return (
    <div className="popover" ref={ref} role="dialog" aria-label={t('viewset.title')} data-testid="view-settings">
      <h4>{t('viewset.title')}</h4>
      <label className="check">
        <input type="checkbox" checked={prefs.outlines} onChange={(e) => setPrefs({ outlines: e.target.checked })} data-testid="pref-outlines" /> {t('viewset.outlines')}
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.joints} onChange={(e) => setPrefs({ joints: e.target.checked })} data-testid="pref-joints" /> {t('viewset.joints')}
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.dims} onChange={(e) => setPrefs({ dims: e.target.checked })} data-testid="pref-dims" /> {t('viewset.dims')}
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.prints3d !== false} onChange={(e) => setPrefs({ prints3d: e.target.checked ? undefined : false })} data-testid="pref-prints3d" /> {t('viewset.prints')}
      </label>
      {tileOk && (
        // ONE_FRAME_PLAN.md U9: the flat pieces beside the model, on unless turned off here
        <label className="check">
          <input type="checkbox" checked={prefs.netTile !== false} onChange={(e) => setPrefs({ netTile: e.target.checked ? undefined : false })} data-testid="pref-net-tile" /> {t('viewset.netTile')}
        </label>
      )}
      <Segmented
        label={t('viewset.quality')}
        value={prefs.quality}
        options={(['auto', 'simple', 'rich'] as const).map((q) => ({ value: q, label: t(`viewset.q.${q}`), testId: `pref-quality-${q}` }))}
        onChange={(q) => setPrefs({ quality: q as Quality })}
      />
      <p className="note">{t('viewset.qualityNote')}</p>
    </div>
  );
}

/** Plays how it goes together; a model of boards pauses on a second press, as its slider's own button does. */
function AssembleButton() {
  const t = useT();
  const boards = useStore((s) => !!boardSequence(s.design));
  const playing = useAssembling((s) => s.on);
  const pause = boards && playing;
  const label = t(pause ? 'motion.pause' : 'assemble.go');
  return (
    <button onClick={toggleAssembly} title={label} aria-label={label} data-testid="assemble-go">
      <Icon name={pause ? 'pause' : 'play'} />
    </button>
  );
}

/**
 * The fold/unfold slider, on the stage whenever the design has a fold (card and corrugated nets); for a model built from
 * boards, the panels slider: its boards one after another.
 */
function FoldBar() {
  const hasFolds = useStore((s) => netGroups(s.design).some((g) => g.length > 1));
  const boards = useStore((s) => !!boardSequence(s.design));
  if (!hasFolds && !boards) return null;
  return (
    <div className="fold-bar card" dir={uiDir()}>
      {boards ? <PanelsSlider /> : <FoldSlider />}
    </div>
  );
}

/**
 * The hint under the stage. On an empty stage Workshop says how to draw the first board; Quick build
 * says nothing there (milestone 92: the note at the stage's corner says where to start). With Select and nothing
 * else to say it is hidden (LEAN_LEVELS_PLAN.md).
 */
export function stageHintKey<K extends string>(empty: boolean, tool: string, mode: Mode, hint: K): K | 'view.empty3d' | null {
  if (mode === 'guided') return null;
  if (empty && tool === 'select') return mode === 'quick' ? null : 'view.empty3d';
  // nothing at work: no line under the stage (LEAN_LEVELS_PLAN.md); a tool's line says what its next drag does
  if (hint === 'tool.hint.select') return null;
  return hint;
}

/** The 3D stage. `layer`: what another shell draws inside the scene (Guided's handles, milestone 105), so this file never imports it. */
/** The 3D stage; `preview` (milestone 113): beside the Net view, it orbits, folds and shows the selection, and edits nothing. */
export function View3D({ layer, preview }: { layer?: ReactNode; preview?: boolean } = {}) {
  if (preview)
    return (
      <StagePreview.Provider value={true}>
        <Stage3D layer={layer} />
      </StagePreview.Provider>
    );
  return <Stage3D layer={layer} />;
}

function Stage3D({ layer }: { layer?: ReactNode }) {
  const t = useT();
  const inPreview = useContext(StagePreview);
  const tile = useNetTile();
  const fDock = shown(useFeature('stage.dock')) && shown(useFeature('viewSettings')), fFoldBar = shown(useFeature('stage.foldBar')) && shown(useFeature('foldSlider')), fHint = shown(useFeature('stage.hint'));
  const tool = useStore((s) => s.tool);
  const empty = useStore((s) => s.design.order.length === 0);
  const prefs = useStore((s) => s.viewPrefs);
  const foldT = useStore((s) => s.foldT);
  // the empty Workshop stage's first board (the Workshop brief, 5 December 2026); never on the preview beside the nets
  const firstStage = useFirstBoardStage();
  const first = inPreview ? null : firstStage;
  const [ortho, setOrthoState] = useState(savedCam.ortho);
  const setOrtho = (f: (o: boolean) => boolean) =>
    setOrthoState((o) => {
      const n = f(o);
      savedCam.ortho = n;
      return n;
    });
  const [fit, setFit] = useState(0);
  const [label, setLabel] = useState<Label | null>(null);
  const [settings, setSettings] = useState(false);
  const [autoQ, setAutoQ] = useState<'simple' | 'rich'>(() => storedAuto() ?? 'simple');
  const quality = prefs.quality === 'auto' ? autoQ : prefs.quality;
  const wrap = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'o' || e.key === 'O') setOrtho((o) => !o);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const editing = useStore((s) => !!s.editOutline);
  const trayCut = useStore((s) => cutOnTrayBase(s.design, s.selection));
  // one wall selected: Shift-click the opposite wall for + Divider (milestone 32)
  const picking = useStore((s) => s.selection?.kind === 'panel' && !s.selection.ids && isWallLike(s.design, s.selection.id));
  const boardPose = useStore((s) => s.panelPose);
  const jobs = useStageJobs();
  const copyHint = useStore(boardCopyState);
  // the Workshop brief, milestone 3: over a board, the hint says what the next drag or click does there, naming it
  const gesture = useStore((s) => {
    const g = gestureHint(s.design, { tool: s.tool, shapeOp: s.shapeOp, shapeThrough: s.shapeThrough, shapeBoard: s.shapeBoard, panelPose: s.panelPose, polyMode: s.polyMode, roundShape: s.roundShape, hoverPart: s.hoverPart });
    return g ? t(g.key, { shape: g.shape ? t(g.shape) : '', board: g.board ? panelLabel(s.design, g.board, t) : '' }) : null;
  });
  const polyMode = useStore((s) => s.polyMode);
  // the joints view shows one panel's joints at a time
  const jointsIdle = useStore((s) => s.viewPrefs.joints && !(s.selection?.kind === 'panel' && !s.selection.ids?.length));
  const edgeSel = useStore((s) => s.selection?.kind === 'edge');
  // *Add from an edge* (the Workshop brief, milestone 2): the chooser asks for an edge
  const choosing = useStore((s) => !!s.edgePick);
  const outlineModeOn = useStore((s) => !!s.viewPrefs.outlineMode);
  // outline mode: a hovered board that cannot be edited says why
  const outlineNo = useStore((s) => (s.viewPrefs.outlineMode && s.hoverPart ? outlineWhy(s.design, s.hoverPart) : null));
  // the outline help names the card's point controls only where the card has them (milestone 138: Quick build's
  // said "Make a point a curve in the card", and its card has no such control)
  const fCurves = shown(useFeature('curves'));
  const phase = useStore((s) => foldPhases(s.design, foldT, s.assemble).phase);
  const partBuilt = useStore((s) => s.assemble !== null && !!boardSequence(s.design));
  const hint =
    partBuilt
      ? 'panels.hint'
    : foldT < 0.999
      ? phase === 'closed'
        ? 'fold.closedHint'
        : phase === 'lid'
          ? 'fold.lidHint'
          : 'fold.hint'
      : choosing && tool === 'select'
        ? 'grow.chooseEdge'
      : outlineModeOn && tool === 'select'
        ? (outlineNo ?? 'outline.modeHint')
      : jointsIdle
        ? 'joint.pickPanel'
      : picking && tool === 'select'
        ? 'div.pickHint'
      : editing && tool === 'select'
        ? fCurves ? 'outline.help' : 'outline.helpPlain'
        : trayCut && tool === 'select'
          ? 'tray.cutHint'
        : tool === 'select' && edgeSel
          ? 'edge.confirmOnStage'
        : tool === 'select'
          ? 'tool.hint.select'
          : tool === 'panel'
            ? boardPose === 'standing' ? 'tool.hint.boardStanding' : 'tool.hint.board'
            : tool === 'polygon'
              ? polyMode === 'click' ? 'tool.hint.polygon' : (`poly.help.${polyMode}` as const)
              : tool === 'text'
                ? 'tool.hint.text'
                : tool === 'box'
                  ? 'quick.boxHelp'
                  : tool === 'wall'
                    ? 'quick.wallHelp'
                    : tool === 'divider'
                      ? 'quick.dividerHelp'
                      : tool === 'sticker'
                        ? 'quick.stickerHelp'
                        : tool === 'part'
                          ? 'tool.partHelp'
                          : tool === 'sketch'
                            ? 'tool.hint.sketch'
                            : 'tool.hint.shape';
  return (
    <div
      className="view3d"
      dir="ltr"
      data-testid="view3d"
      ref={wrap}
      // a picture dragged over the stage: the face under it glows; dropped, it is printed there (cut and print)
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        const h = stageDrop.hit?.(e.clientX, e.clientY) ?? null;
        const cur = useStore.getState().dropFace;
        if (cur?.panelId !== h?.panelId || cur?.top !== h?.top) useStore.setState({ dropFace: h ? { panelId: h.panelId, top: h.top } : null });
      }}
      onDragLeave={(e) => {
        if (wrap.current && e.relatedTarget instanceof Node && wrap.current.contains(e.relatedTarget)) return;
        if (useStore.getState().dropFace) useStore.setState({ dropFace: null });
      }}
      onDrop={(e) => {
        if (useStore.getState().dropFace) useStore.setState({ dropFace: null });
        const file = Array.from(e.dataTransfer.files ?? []).find(isImageFile);
        if (!file) return;
        e.preventDefault();
        void dropOnStage(file, e.clientX, e.clientY, t);
      }}
    >
      <Canvas shadows="percentage" frameloop="demand" camera={{ position: [0, 260, 330], fov: 45, near: 1, far: 20000 }} dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true, ...STAGE_TONE }} className={`tool-${tool}`}>
        <color attach="background" args={[STAGE.bg]} />
        <OverlayContext.Provider value={overlay}>
          <Scene setLabel={setLabel} quality={quality} layer={layer} />
        </OverlayContext.Provider>
        <CameraRig ortho={ortho} fitSignal={fit} onAutoFit={() => setFit((f) => f + 1)} preview={inPreview} />
        <CubeOrtho ortho={ortho} setOrtho={(o) => setOrtho(() => o)} />
        <CameraKeeper />
        <QualityProbe pref={prefs.quality} onResolve={setAutoQ} />
      </Canvas>
      <div className="stage-overlay" ref={overlay} />
      {label && wrap.current && (
        <div
          className="dim-label"
          style={{ position: 'absolute', left: label.x - wrap.current.getBoundingClientRect().left, top: label.y - wrap.current.getBoundingClientRect().top, pointerEvents: 'none' }}
        >
          {label.text.endsWith('°') ? label.text : `${label.text} ${t('unit.mm')}`}
        </div>
      )}
      {fDock && <div className="view-dock" dir={uiDir()}>
        {/* milestone 78: the view cube and the view buttons are one cluster (the cube is drawn by the stage over this slot) */}
        <div className="view-stack" data-testid="view-cluster">
        <div className="cube-slot" aria-hidden />
        <div className="cluster">
          <button className={ortho ? 'on' : ''} onClick={() => setOrtho((o) => !o)} title={`${ortho ? t('view.ortho') : t('view.persp')} (O)`} aria-label={ortho ? t('view.ortho') : t('view.persp')} data-testid="toggle-ortho">
            <Icon name={ortho ? 'ortho' : 'persp'} />
          </button>
          <button onClick={() => setFit((f) => f + 1)} title={t('view.fit')} aria-label={t('view.fit')} data-testid="fit-view">
            <Icon name="fit" />
          </button>
          <AssembleButton />
          <SeeThroughButton />
          <button
            className={`${settings ? 'on' : ''}${prefs.joints || prefs.dims || prefs.prints3d === false || prefs.netTile === false || !prefs.outlines ? ' has-override' : ''}`}
            onClick={() => setSettings((s) => !s)}
            title={t('viewset.title')}
            aria-label={t('viewset.title')}
            aria-expanded={settings}
            data-testid="open-view-settings"
          >
            <Icon name="settings" />
          </button>
        </div>
        </div>
        {settings && <ViewSettings onClose={() => setSettings(false)} />}
        <MaterialLegend />
      </div>}
      {/* the fold slider above the hint, both at the bottom centre, clear of the cards at the sides */}
      <div className="stage-bottom">
        {fFoldBar && <FoldBar />}
        {first === 'drawing' || first === 'typing' ? (
          <FirstBoardBar stage={first} />
        ) : (
          fHint &&
          !first &&
          tool !== 'ruler' &&
          (() => {
            const k = stageHintKey(empty, tool, prefs.mode ?? 'workshop', hint);
            // the next gesture replaces the tool's own help only while the tool's help is what would show
            if (k && gesture && foldT >= 0.999 && tool !== 'select')
              return (
                <div className="view-hint next-gesture" dir={uiDir()} data-testid="next-gesture">
                  {gesture}
                </div>
              );
            // the handles on the stage say what they are for, and with a wall selected how a divider starts
            const own = jobs && (hint === 'tool.hint.select' || hint === 'div.pickHint') ? t(`job.hint.${jobs.set.hint ?? jobs.set.kind}.${jobs.job}`) : '';
            // copies just made: how the next one repeats what is done to them
            if (copyHint && tool === 'select') return <div className="view-hint" dir={uiDir()} data-testid="copy-hint">{t(copyHint === 'ready' ? 'board.copy.again' : 'board.copy.new')}</div>;
            const line = [own, k ? t(k) : ''].filter(Boolean).join(' ');
            return line ? <div className="view-hint" dir={uiDir()}>{line}</div> : null;
          })()
        )}
      </div>
      {first === 'idle' && <FirstBoardCard />}
      {/* beside the Workshop rail its options are in the tool's own flyout (ui/RailFly.tsx) */}
      {!inPreview && !shown(featureState('rail.tools')) && <PolygonToolCard />}
      {!inPreview && tile && <NetTile />}
      {!inPreview && <Ruler3DHud />}
      <span hidden data-testid="quality" data-quality={quality} />
    </div>
  );
}
