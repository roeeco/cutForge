import type { Issue } from '../model/validate';
import type { CopyStep } from '../sculpt/repeat';
import type { SkCopy } from '../sketch/repeat';
import { holdsCopy, withAdded } from '../sketch/model';
import type { Shape3 } from '../model/types';
import { findPrint } from '../model/prints';
import { outlineWhy } from '../model/outlineWhy';
import type { Edit2D } from '../sketch/edit2d';
import type { Landing } from '../model/landing';
import type { BoardStep } from '../easy/repeatBoard';
// Editor store: the design, transactions with undo/redo, shared selection and UI state.
import { designKind } from '../model/jointDefaults';
import { create } from 'zustand';
import { quickGuard, type GuardNote } from '../easy/guard';
import { checkEdit, problemsOf } from '../easy/afterEdit';
import { settleEdit } from '../easy/prepareEdit';
import type { LayoutPreview } from '../templates/layoutPreview';
import { mainTray } from '../templates/structures/box';
import { releaseBox } from '../model/adoptBox';
import { boxHome } from '../easy/wholeBox';
import { fixAll as fixAllIn, fixIssue } from '../easy/fix';
import { keepsCuttable, type Mode } from '../easy/features';
import { produce, type Draft } from 'immer';
import type { ClosureStyle, ConnectionKind, DielineChoice, FollowLock, LineType, Design, Detail, DetailOp, DetailShape, MaterialProfile, P2, SketchGraph, V3, WallSketch } from '../model/types';
import type { PartKind } from '../model/parts';
import type { DividerClip } from '../easy/dividerTools';
import { connectionsFor, matOf, MATERIALS } from '../model/materials';
import { autoConnect, createDesign, findDetail, MIN_PANEL, newId, setMaterial, solve, updateDetail, updateLine } from '../model/ops';
import { boxCardOf } from '../model/trays';
import { requestCamera, TOUR_CAMERA } from '../tour/stage';
import { familyOf, growTourFinished, growTourStarted, practiceDesign } from '../tour/practice';
import { settle } from '../model/derived';
import { detachTemplate, handEdited } from '../templates/detach';
import { sizeByTemplate } from '../templates/sizeByTemplate';
import { AXLE, axleBlock, axleSketch, keepAxle } from '../sketch/axle';
import { boardSketchBlock, mirroredFrom, reopenSketch, writeBoardSketch, type BoardSketch } from '../sketch/boardSketch';
import { askConfirm } from '../ui/AppDialog';
import { detailBBox } from '../model/geometry';
import { snapBox, snapContext } from '../model/snap';
import { translate, type Lang, type MsgKey } from '../i18n';
import { fromHinge } from '../model/hinge';
import { reachFrom } from '../model/edges';
import { isSculpture, restack, type Heights } from '../sculpt/ops';
import type { PFace } from '../model/polyhedron';
import { faceSketchGraph } from '../sculpt/faceOps';
import type { SplitAxis } from '../sculpt/split';
import type { PatternSpec } from '../sculpt/pattern';
import type { SketchPlane } from '../sculpt/sketch';
import { draftOf, finishBlock, planeFrame, shapeFrame, writeSketch } from '../sculpt/session';
import type { SectionState } from '../sculpt/section';
import { isShapesMissionId } from '../sculpt/missionDefs';
import type { RulerPin2D, RulerPin3D, RulerSnapKind } from '../model/ruler';
import { describeEdit } from './history';
import { FIRST_JOBS, type StageJobs } from '../ui/jobs';

export type Selection =
  /**
   * `ids`: every selected panel (milestone 31), `id` the last clicked; absent: just `id`. In Workshop's 3D view a box's
   * base stands for the whole box (`boxSelected`, CASCADING_WORKSHOP_PLAN.md §4); `alone`: that base by itself.
   */
  | { kind: 'panel'; id: string; ids?: string[]; alone?: true }
  | { kind: 'edge'; panelId: string; edge: string }
  /** One or more shapes; `id` is the primary (last clicked), `ids` all of them. */
  | { kind: 'detail'; id: string; ids: string[] }
  /** Sculpture designs (milestone 120): one or more 3D shapes; `id` is the last clicked. */
  | { kind: 'shape'; id: string; ids: string[] }
  /** The waffle (SHAPES_STUDIO_PLAN.md W0): a slice of family A or B, by its id. */
  | { kind: 'slice'; family: 'a' | 'b'; id: string }
  | null;

/** Ids of the selected shapes (empty when none). */
export function selectedDetailIds(s: Selection): string[] {
  return s?.kind === 'detail' ? s.ids : [];
}
/** What clicking an export-check message selects: the shape, the panel, or both panels of a joint message. */
export function issueSelection(i: { target: { kind: 'panel' | 'detail' | 'shape' | 'slice' | 'none'; id: string; family?: 'a' | 'b' }; pair?: [string, string] }): Selection {
  // a sculpture's checks select a shape, a waffle's slice, or nothing
  if (i.target.kind === 'slice') return { kind: 'slice', family: i.target.family ?? 'a', id: i.target.id };
  if (i.target.kind === 'shape') return { kind: 'shape', id: i.target.id, ids: [i.target.id] };
  if (i.target.kind === 'none') return null;
  if (i.target.kind === 'detail') return { kind: 'detail', id: i.target.id, ids: [i.target.id] };
  if (i.pair) return { kind: 'panel', id: i.pair[0], ids: [i.pair[0], i.pair[1]] };
  return boardSel(i.target.id);
}
/**
 * Whether the edit just made on `before` was refused (it would have broken the box, src/easy/afterEdit.ts): the design
 * is as it was and the note says why. A card that reports what an edit did says nothing then.
 */
export function refusedOn(before: Design): boolean {
  const s = useStore.getState();
  return s.design === before && s.editNote?.kind === 'refused' && s.editNote.base === before;
}

/** A refused edit's card says what it did if *Do it anyway* makes it after all. */
export function whenKept(before: Design, then: () => void) {
  const n = useStore.getState().editNote;
  if (n?.kind === 'refused' && n.base === before) useStore.setState({ editNote: { ...n, onKept: then } });
}

/** The boards the 3D view leaves out while the parts list shows only some (Workshop M4): never a selected one, nor one added since. */
export function isolationHides(s: Pick<State, 'isolated' | 'selection'>): string[] {
  const iso = s.isolated;
  if (!iso) return [];
  const sel = selectedPanelIds(s.selection);
  return iso.of.filter((id) => !iso.ids.includes(id) && !sel.includes(id));
}

/** Ids of the selected panels (empty when none). */
export function selectedPanelIds(s: Selection): string[] {
  return s?.kind === 'panel' ? (s.ids?.length ? s.ids : [s.id]) : [];
}
/** A panel selection of these ids (the last is the one clicked). */
export function panelSel(ids: string[]): Selection {
  return ids.length ? (ids.length === 1 ? { kind: 'panel', id: ids[0] } : { kind: 'panel', id: ids[ids.length - 1], ids }) : null;
}
/** One board by itself, also where it is a box's base (which otherwise stands for the whole box). */
export const boardSel = (id: string): Selection => ({ kind: 'panel', id, alone: true });

/** Is a first click on the stage for a whole box: Workshop's 3D view, not while its joints or outlines are looked at? */
export function boxesFirst(s: Pick<State, 'viewPrefs' | 'view'>): boolean {
  return s.viewPrefs.mode === 'workshop' && s.view === '3d' && !s.viewPrefs.joints && !s.viewPrefs.outlineMode;
}
/** The base of the box selected as a whole, or null (CASCADING_WORKSHOP_PLAN.md §4). */
export function boxSelected(s: Pick<State, 'viewPrefs' | 'view' | 'selection' | 'design' | 'editOutline'>): string | null {
  const sel = s.selection;
  if (sel?.kind !== 'panel' || sel.alone || (sel.ids?.length ?? 0) > 1 || !boxesFirst(s) || s.editOutline === sel.id) return null;
  return boxHome(s.design, sel.id) === sel.id ? sel.id : null;
}
/** The box the selection is on or in: a board of it, or a shape or an edge on one. */
export function boxAround(d: Design, s: Selection): string | null {
  const id = s?.kind === 'panel' ? s.id : s?.kind === 'edge' ? s.panelId : s?.kind === 'detail' ? findDetail(d, s.id)?.panel.id : null;
  return id ? boxHome(d, id) : null;
}
export function detailSel(ids: string[]): Selection {
  return ids.length ? { kind: 'detail', id: ids[ids.length - 1], ids } : null;
}

/** The Shapes tool's footprints (milestone 75). */
export type ShapeFoot = 'rect' | 'rounded' | 'circle' | 'polygon' | 'regular' | 'line' | 'part' | 'svg';
/** Tools the Shapes tool drives: a footprint drawn as a board or as a shape on one. */
export const SHAPE_DRAW_TOOLS = new Set<string>(['panel', 'rect', 'roundrect', 'circle', 'polygon']);

export type Tool = 'select' | 'ruler' | 'panel' | 'text' | 'part' | 'svg' | Exclude<DetailShape, 'text' | 'path'> | QuickTool | SculptTool;
/** Sculpture designs' tools (milestone 120): place shapes, sketch an outline, round corners. */
export type SculptTool = 'shapes' | 'sketch' | 'radius';
/** Ids of the selected 3D shapes (empty when none). */
export function selectedShapeIds(s: Selection): string[] {
  return s?.kind === 'shape' ? s.ids : [];
}
export function shapeSel(ids: string[]): Selection {
  return ids.length ? { kind: 'shape', id: ids[ids.length - 1], ids } : null;
}
/** Tools put down when the 3D stage is left: they work there only (*Sketch* can be chosen again over the flat pieces). */
const ONLY_3D = new Set<string>(['panel', 'box', 'wall', 'divider', 'shapes', 'sketch', 'radius', 'part']);
/** Quick build's own tools (milestones 37–38): a box, a wall or lid on an edge, a divider line, a sticker. */
export type QuickTool = 'box' | 'wall' | 'divider' | 'sticker';

/**
 * The Board tool's ghost (milestones 29, 42), in its host's local coordinates
 * (the floor's for `host` null): flat, the rectangle with corners `a` and `b`;
 * standing, the line from `a` to `b`, `height` tall, its material on `side`.
 * The Board tool makes it on release; Quick build's Divider waits for ✓.
 */
export type PanelGhost = {
  host: string | null;
  face: 1 | -1;
  pose: 'flat' | 'standing';
  a: { x: number; y: number };
  b: { x: number; y: number };
  height: number;
  side: 1 | -1;
  /** A divider line on a box's base (milestone 38): from wall to wall it becomes a divider, otherwise a standing panel. */
  divider?: boolean;
  /** The pointer is still down (drawing); Quick build's Divider then waits for ✓. */
  drawing: boolean;
};
export type View = '3d' | '2d' | 'solo' | 'sketch';

/** The 2D sketcher's tools (SKETCH_OVERHAUL.md §6.2 on `claude/guided-mode`). */
export type SkTool = 'select' | 'line' | 'arc' | 'smooth' | 'bezier' | 'points' | 'erase' | 'tape' | 'pan';
/** What is selected in the sketch view: points, segments, and maybe one curve handle (a Bezier's end). */
export type SkSelection = { pts: string[]; segs: string[]; handle?: { seg: string; end: 'a' | 'b' } };
/** A sketch being drawn or edited in the 2D sketch view; the design is changed only by Finish. */
export type SketchSession = {
  /** The shape being edited, or null for a new one. */
  shapeId: string | null;
  plane: SketchPlane;
  /** The sketch's local → world matrix, and whether it is a rigid move. */
  M: number[];
  rigid: boolean;
  mode: 'extrude' | 'revolve';
  draft: SketchGraph;
  /** The draft when the session opened (for Cancel's question). */
  start: SketchGraph;
  past: SketchGraph[];
  future: SketchGraph[];
  /** The draft before a gesture's previews (like the design's txnBase). */
  txn: SketchGraph | null;
  sel: SkSelection;
  tool: SkTool;
  /** New lines are construction lines. */
  cons: boolean;
  /** Show measurements. */
  dims: boolean;
  /** The group new shapes go into. */
  into: string | null;
  /** Workshop: a sketch on a board's face, and what Finish makes of it (src/sketch/boardSketch.ts); absent for a shape's sketch. */
  board?: BoardSketch;
  /** The automata mode: a turning part with its axle's hole (src/sketch/axle.ts); Finish gives the sketch to `done`, and the design is not touched. */
  own?: { key: number; view: View; edit: boolean; done: (draft: SketchGraph) => void };
  /** Where a sketch opened from a board's face view goes back to: that view, and the one its own Done goes to. */
  back?: { solo: string; prevView: '3d' | '2d' };
  /** Smart duplicate (sketch/repeat.ts): the copy just made, while it stays selected. */
  copied?: SkCopy | null;
};
/** The view a board's sketch goes back to: the face it was opened from, or the view before. */
const sketchBack = (k: { back?: { solo: string; prevView: '3d' | '2d' } }, prevView: '3d' | '2d') => (k.back ? { view: 'solo' as const, soloPanel: k.back.solo, prevView: k.back.prevView } : { view: prevView });
/** The sketch view's own undo history holds this many steps. */
const SKETCH_HISTORY = 200;

/** Grow card settings. `angle` is the hinge angle, 0–360° (see src/model/hinge.ts). */
export type GrowOptions = {
  height: number;
  angle: number;
  kind?: ConnectionKind;
  /** Part of the edge to grow on ([s0, s1] mm from its start); null: the largest free stretch (usually the whole edge). */
  span?: [number, number] | null;
  /** Trim the new panel to what it would run into (default on). */
  adapt?: boolean;
  /** Outline edits made on the ghost (wall corners and inserts); null: none (the adaptive trim, if on). */
  sketch?: WallSketch | null;
  /** The ghost's outline handles are shown. */
  editGhost?: boolean;
  /** When the ghost would close a box (milestone 77): what ✓ makes, chosen on the grow card (absent: the default). */
  closeAs?: CloseAs | null;
  /**
   * Off a box wall's top edge (5 December 2026): make a lid that follows the walls' tops (src/model/followLid.ts).
   * Absent or null: on where the walls beside it are not level with it. Cleared when another edge is chosen.
   */
  follow?: boolean | null;
  /** How that lid closes at the far wall (absent: the first this box has room for). */
  followLock?: FollowLock;
  /**
   * The height the student last set (U1, T6): a grow off a board lower than it starts at the board's own height, and
   * the next one off a taller board at this again. Absent: `height`.
   */
  last?: number;
};

/** What a grow that closes a box makes (milestone 77): a lid of the *Lid* section, the board with its joint (*Fixed*), or a fold with this closure. */
export type CloseAs = 'liftoff' | 'hinged' | 'fixed' | `style:${ClosureStyle}`;

/** A just-made thing waiting for ✓: what it is, and the design and history from before it was made. */
export type Pending = { kind: 'shape' | 'panel' | 'sculpt'; ids: string[]; panelId: string; base: Design; pastLen: number };

/** The design autosave writes (milestone 92): while a draft waits for ✓, the design from before it, so a reload never keeps an unconfirmed draft. */
export function designToSave(s: { design: Design; pending: Pending | null; tour?: TourState | null }): Design {
  // (nor is the grow tutorial's practice board: a reload during it is back at the student's design)
  if (s.tour?.home?.practice === s.design.id) return s.tour.home.design;
  return s.pending ? s.pending.base : s.design;
}

/**
 * A grow's first height off a newly picked edge (U1, T6): the height the student last set, but no taller than the board
 * reaches back from that edge (never under 5 mm, the grow card's least).
 */
function growStart(d: Design, panelId: string, edge: string, g: GrowOptions): Pick<GrowOptions, 'height' | 'last'> {
  const last = g.last ?? g.height;
  const p = d.panels[panelId];
  const reach = p ? Math.round(reachFrom(p, edge) * 10) / 10 : 0;
  return { height: reach > 0 ? Math.max(5, Math.min(last, reach)) : last, last };
}

/** Quick build grows at 90° on the whole edge, adapting, with the design's joint (feature 'grow.advanced' is 'auto', milestone 37). */
const QUICK_GROW: Partial<GrowOptions> = { angle: 90, span: null, adapt: true, kind: undefined, sketch: null, editGhost: false };

/**
 * Quick build keeps shapes where the laser can cut them (milestone 39): the
 * edit's shapes are pulled out of the keep-out zones, and the tooltip told why.
 */
/**
 * Workshop: the first edit by hand of a design made from a template ends the template (its settings go, the design is
 * the student's own; `src/templates/detach.ts`), and the student is asked at once whether to keep that change or take
 * it back, which brings the settings back. Quick build and Guided keep their templates as before.
 */
function handOff(before: Design, after: Design): Design {
  if (useStore.getState().viewPrefs.mode !== 'workshop' || !handEdited(before, after)) return after;
  const out = produce(after, (d) => void detachTemplate(d as Design));
  queueMicrotask(() => {
    const lang = useStore.getState().lang;
    void askConfirm(translate(lang, 'tpl.detach.ask'), translate(lang, 'tpl.detach.keep'), translate(lang, 'tpl.detach.undo')).then((keep) => {
      const s = useStore.getState();
      // taken back: the change undone, and with it the template's settings (unless the design moved on meanwhile)
      if (!keep && s.design === out) s.undo();
    });
  });
  return out;
}

/**
 * Workshop: a size of a template's box changed by its fields (or a drag): the design made again from its settings
 * with that size, so all the template works out from it follows, and it stays the template's (src/templates/
 * sizeByTemplate.ts). Only for an edit that resized and did nothing else (no board, joint or shape added, removed or
 * changed in kind); null otherwise, and the edit is made by hand.
 */
function resizedByTemplate(before: Design, after: Design): Design | null {
  if (useStore.getState().viewPrefs.mode !== 'workshop' || !before.template || !handEdited(before, after)) return null;
  const ids = (o: Record<string, unknown>) => Object.keys(o).sort().join(',');
  if (ids(before.panels) !== ids(after.panels) || ids(before.connections) !== ids(after.connections) || ids(before.trays ?? {}) !== ids(after.trays ?? {})) return null;
  for (const id of Object.keys(before.panels)) {
    const a = before.panels[id], b = after.panels[id];
    if (a.details.length !== b.details.length || a.sketch.kind !== b.sketch.kind || a.details.some((x, i) => x.id !== b.details[i].id || x.shape !== b.details[i].shape || x.op !== b.details[i].op)) return null;
  }
  for (const id of Object.keys(before.connections)) if (before.connections[id].kind !== after.connections[id].kind) return null;
  return sizeByTemplate(before, after);
}

/** `onKept`: a refused edit's card, told when *Do it anyway* makes it (it then says what the edit did). */
/** `cut`: the folds the edit had cut so the net fits its sheet (kind 'cut'). */
export type EditNote = { kind: 'mended' | 'refused' | 'fixFailed' | 'fixed' | 'boxed' | 'cut'; issues: Issue[]; at: number; base?: Design; keep?: Design; left?: number; trays?: string[]; cut?: string[]; onKept?: () => void };

/**
 * An edit (`before` to `after`) as it is made: with what it broke and is put right as part of it, or null when it
 * would break the box (its note says so, and keeps it for *Do it anyway*). A sculpture before Make, and an empty
 * design, are not checked.
 */
function checked(before: Design, after: Design): Design | null {
  if (!after.order.length || (isSculpture(after) && !after.outcome)) return after;
  const c = checkEdit(before, after);
  if (c.broke.length) {
    useStore.setState({ editNote: { kind: 'refused', issues: c.broke, at: Date.now(), base: before, keep: c.design } });
    return null;
  }
  // walls all around a board made one box (src/model/adoptBox.ts): said, with what was mended with it
  if (c.boxed.length) useStore.setState({ editNote: { kind: 'boxed', issues: c.mended, at: Date.now(), trays: c.boxed } });
  // the net no longer fits its sheet and was cut at folds (with what was mended with it)
  else if (c.cut.length) queueMicrotask(() => useStore.setState({ editNote: { kind: 'cut', issues: c.mended, at: Date.now(), cut: c.cut } }));
  else if (c.mended.length) queueMicrotask(() => useStore.setState({ editNote: { kind: 'mended', issues: c.mended, at: Date.now() } }));
  return c.design;
}

/**
 * The step a view shows (U6): the Cut plan is *Cut*; back on the 3D view from it, a shapes design's made model is
 * *Details* and anything else *Shape*; otherwise the step stays.
 */
function stepFor(v: View, s: Pick<State, 'step' | 'design' | 'sculpt'>): Step {
  if (v === '2d') return 'cut';
  if (v !== '3d' || s.step !== 'cut') return s.step;
  return isSculpture(s.design) && s.design.outcome && s.sculpt.stage === 'make' ? 'details' : 'shape';
}

function guarded(d: Design, base: Design) {
  // shapes standing on shapes follow them, in the same edit (ONE_FRAME_PLAN.md U5)
  if (isSculpture(d) && d.sculpt) restack(d.sculpt);
  // a sculpture before Make has no boards to solve or join (milestone 120)
  if (isSculpture(d) && !d.outcome) return;
  if (!keepsCuttable(useStore.getState().viewPrefs.mode)) {
    solve(d);
    autoConnect(d);
    return;
  }
  const note = quickGuard(base, d);
  if (note) queueMicrotask(() => useStore.setState({ guardNote: { ...note, at: Date.now() } }));
}
void guarded;

export type Quality = 'auto' | 'simple' | 'rich';
/** How the 3D stage is drawn (per browser, not part of the design). */
export type ViewPrefs = {
  outlines: boolean;
  quality: Quality;
  dims: boolean;
  joints: boolean;
  /** Outline mode (milestone 101): every editable board's outline can be edited on the stage straight away. Excludes `joints`. */
  outlineMode?: boolean;
  /** Keep proportions when a shape is scaled (milestone 103): the 2D frame, the card's sizes and the 3D gizmo share it. */
  keepRatio?: boolean;
  /** Smart snapping (to other shapes, edges, panels, rest angles). Alt turns it off for one drag. */
  snap: boolean;
  /** Grid snapping: positions round to the grid step where no smart target is near. Alt turns it off for one drag. */
  grid: boolean;
  /** Grid step (mm). */
  gridStep: number;
  /** Turn step (degrees) for the gizmo ring and the cut plan's turn knob. */
  turnStep: number;
  /** The shape stage's camera frames what is selected (on unless set to false). */
  follow?: boolean;
  /** The shape stage's solids in plain colours, not the working material's look (S4; the look unless set). */
  shapeColours?: boolean;
  /** The stage's boards see-through, so dividers and what is inside show through the walls (the toggle on the stage). */
  seeThrough?: boolean;
  /** Open sections of the settings card, as last left by this viewer; absent: the defaults (see DesignSettings). */
  sections?: Partial<Record<SettingsSection | string, boolean>>;
  /** 2: only the sections the viewer opened or closed are in `sections` (`defaultPrefs`). */
  sectionsV?: number;
  /** Guided, Quick build or Workshop (milestones 37, 105): a viewer preference, never part of the design. */
  mode?: Mode;
  /** Guided can be chosen from the level switch (milestone 105; set once by `?guided` until Guided is the way in). */
  guidedPreview?: boolean;
  /** The class chose the mode and does not let it change (milestone 37). */
  modeLocked?: boolean;
  /** The class's board (milestone 106): Guided's gallery starts every thing in it and shows no choice. */
  classMaterial?: MaterialProfile;
  /** The board last chosen on Guided's gallery (milestone 106; a material id). */
  guidedMaterial?: string;
  /** The missions the class offers (milestone 40; from 106 also Guided's plain things); absent: all. */
  missions?: string[];
  /** Quick build's Box: the kind last made (milestone 73); absent: an open box. */
  boxKind?: BoxKind;
  /** The grow card's *More…* (angle, joint, part of the edge, adapt, outline) is open (milestone 78). */
  growMore?: boolean;
  /** The cut plan shows blank sizes and glue areas (milestone 89). */
  planDims?: boolean;
  /** Printed pictures (cut and print): shown see-through in the cut plan and on the boards' faces on the stage, unless turned off. */
  printsPlan?: boolean;
  prints3d?: boolean;
  /** The cut plan shows the sheets (absent) or the nets one by one (milestone 113). */
  planMode?: 'sheets' | 'nets';
  /** The folded preview beside the Net view (absent: shown, milestone 113). */
  netPreview?: boolean;
  /** The flat pieces' tile in the 3D stage's corner (ONE_FRAME_PLAN.md U9); on unless turned off. */
  netTile?: boolean;
  /** The welcome screen's step 2 as the sentence (absent) or as cards of named styles (milestone C1). */
  startView?: 'sentence' | 'cards';
  /** A board's *Edges* list is open (milestone 78; closed by default). */
  edgesOpen?: boolean;
  /** A grown board's *Edge endings* closed (milestone 161; open unless closed). */
  endingsShut?: boolean;
  /** The part card's *More for this part* is open (the editor review, 21 November; closed by default). */
  partMore?: boolean;
  /** The settings card is open while there are boards and nothing is selected (milestone 78; it folds to its header by default). */
  settingsOpen?: boolean;
  /** Workshop's rail without words, and its menus short (the switch at the rail's foot); absent: the full ones, for a newcomer. */
  railCompact?: boolean;
  /** The parts list is open (Workshop M4; folded to its header by default). */
  partsOpen?: boolean;
  /** Phase B: Stage 1 Shapes Outliner is open (folded by default). */
  outlinerOpen?: boolean;
  /** Phase B: keep holes and small nested parts constant-size during axis-aligned group resize. */
  smartGroupResize?: boolean;
  /** The export dialog's *More options* is open (ONE_FRAME_PLAN.md U10; folded by default). */
  exportMore?: boolean;
  /** What is left of the sheets is cut to rectangles in every file (NESTING_PLAN.md N6): a habit of the workshop, off until chosen. */
  cutLeftovers?: boolean;
  /** A teacher's batch is cut as kits, each student's parts in a frame (KITS_PLAN.md); absent: loose parts. */
  kits?: boolean;
  /** The kits' tabs and frames for a board (`boardOf`), where they are not the usual ones. */
  kitSizes?: Record<string, { tab?: number; every?: number; frame?: number }>;
};
/** What Quick build's Box makes (LIDS_LINES_PROJECTS_PLAN.md §10.3): an open box, a box with a lid of its own, or a carton. */
export type BoxKind = 'open' | 'lid' | 'carton';
export type SettingsSection = 'template' | 'preset' | 'joints' | 'material' | 'snapping' | 'sizes';
const PREFS_KEY = 'cutforge.viewPrefs';
/** Numbers the parts list's framing requests. */
let frameN = 0;
let revealN = 0;
/**
 * A browser's view preferences from what it saved (`raw`, or null for a new
 * browser): Workshop unless this browser (or its class) chose another level.
 * `search`: the page's query; `?guided` lets Guided be chosen (milestone 105).
 */
export function defaultPrefs(raw: string | null, search = ''): ViewPrefs {
  const def: ViewPrefs = { outlines: true, quality: 'auto', dims: true, joints: false, snap: true, grid: true, gridStep: 1, turnStep: 15 };
  let p: ViewPrefs = { ...def, mode: 'workshop' };
  try {
    if (raw) p = { ...p, ...JSON.parse(raw) };
  } catch {
    /* a broken save: the defaults */
  }
  // opening or closing one section of the settings card used to save them all, so Joints was saved closed by viewers who
  // never touched it: that is dropped once, and it starts open (the owner, 29 December 2026)
  if (p.sectionsV !== 2) {
    p.sectionsV = 2;
    if (p.sections?.joints === false) {
      p.sections = { ...p.sections };
      delete p.sections.joints;
    }
  }
  if (new URLSearchParams(search).has('guided')) p.guidedPreview = true;
  // Guided and Quick build are hidden for now (easy/offered.ts OFFERED_LEVELS): a browser that saved one opens in Workshop
  if (p.mode !== 'workshop') p.mode = 'workshop';
  return p;
}
function initialPrefs(): ViewPrefs {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PREFS_KEY);
  } catch {
    /* storage unavailable */
  }
  const p = defaultPrefs(raw, typeof location === 'undefined' ? '' : location.search);
  if (p.guidedPreview && !raw?.includes('guidedPreview')) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    } catch {
      /* ignore */
    }
  }
  return p;
}

/** Guided's three steps (milestone 105): view state, not saved and not in the history. */
/**
 * The three steps (ONE_FRAME_PLAN.md U6), at every level: *Shape* (what it is: boards, walls, a lid, or the shapes'
 * workbench), *Details* (windows, text, stickers, flaps; a shapes design's made model), *Cut* (the Cut plan).
 */
export type Step = 'shape' | 'details' | 'cut';

/** The first-use tour (milestone 43): the step shown, and the design when it was entered (what the step compares with). Not saved. */
export type TourState = {
  step: number;
  entry: Design;
  /** Which tour: the first-use one unless said, or the grow tutorial (`src/tour/grow.ts`). */
  name?: 'grow';
  /** The grow tutorial: seen on the other kind of board before; and whether that kind is still to come (`growTourStarted`). */
  again?: boolean;
  other?: boolean;
  /** The grow tutorial runs on a practice board (`practice`, its design's id): the student's own design and its history, to come back to. */
  home?: { practice: string; design: Design } & Pick<EditorState, 'past' | 'future' | 'pastLabels' | 'futureLabels'>;
};

/** Set when the first-use tour was finished or ended (milestone 43). */
export const TOUR_DONE_KEY = 'cutforge.tourDone';
export function tourDone(): boolean {
  try {
    return localStorage.getItem(TOUR_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

/** A selected face on a shape while Face Edit mode is active. */
export type SculptFacePick = {
  key: string;
  ref: import('../make/faces').FaceRef;
  at: V3;
  hole: boolean;
  shapeId?: string;
};

/** Sculpture designs' editor state (milestone 120): not saved with the design. */
export type SculptUi = {
  /** The stage: 1 Shape, or 2 Make (what the design's outcome makes). */
  stage: 'shape' | 'make';
  /** The Shapes tool's next shape, and whether it is a Hole. */
  next: import('../sculpt/ops').Primitive;
  nextHole: boolean;
  /** A shape being dragged from its tile onto the stage, or null. */
  dragKind: SculptUi['next'] | null;
  /** The heights new shapes start at, by kind (the last one confirmed); empty the first time. */
  heights: Heights;
  /** Which handles the selected shapes show: move (arrows), turn (rings) or size (the scale frame). */
  xform: 'move' | 'turn' | 'size';
  /** The group being worked inside (double-click), or null. */
  focus: string | null;
  /** The kernel has loaded. */
  ready: boolean;
  /** The kernel failed to load. */
  failed: boolean;
  /** The sketch tool's plane. */
  plane: SketchPlane;
  /** The workplane new shapes stand on (milestone 121), or null for the floor; `picking`: the next click on a face sets it. */
  work?: { o: V3; n: V3 } | null;
  picking?: boolean;
  /** The protractor (milestone 132): picking its faces, the first face's normal, and the reading. */
  protractor?: { n1?: V3; read?: { deg: number; kind: ConnectionKind } } | null;
  /** Make… outcome chooser temporarily open inside the right card while retaining selection. */
  makeChooserOpen?: boolean;
  /** Destination requested while opening Make… from a step tab or Download (cleared on completion/cancel). */
  pendingDestination?: 'details' | 'cut' | 'export' | null;
  /** Selection to restore when dismissing Make… without making. */
  returnSelection?: Selection;
  /** Persistent Face Edit mode (toggled under the Shapes card, mirroring Workshop Outlines). */
  faceMode?: boolean;
  /** Currently selected face while Face Edit mode is active. */
  facePick?: SculptFacePick | null;
  /**
   * A second shape being picked with a click, no key held (SHAPES_STUDIO_PLAN.md P2): `select` adds it to `from`'s
   * selection; `cut` combines `from` (a hole) with it at once.
   */
  partner?: { from: string; mode: 'select' | 'cut' } | null;
  /**
   * Smart duplicate (sculpt/repeat.ts): the copies just made, while they stay selected; duplicating again repeats what was
   * done to them. `was`: the copies as made, to tell whether they were changed; `again`: made by repeating a step.
   */
  copied?: { step: CopyStep; was: Shape3[]; again?: true } | null;
  /** Shapes drawn as holes while a cut is only previewed on the card (P3); nothing in the design changes. */
  previewHole?: string[] | null;
  /** What the move, turn, size handle or dragged shape snapped to, drawn on the stage (P5–P7); null when nothing. */
  snap?: import('../sculpt/snap').SnapMark[] | null;
  /** The face a shape is dragged over: its middle, edges' middles and corners suggested (P6). */
  snapFace?: import('../sculpt/snap').SnapFace | null;
  /** The magnet (P7): a new shape lands on whatever face it is put on, turned to it (not only on tops and the floor). */
  magnet?: boolean;
  /** Phase A: orthographic projection on the shapes stage (`O`). */
  ortho?: boolean;
  /** Phase A: incremented when the user asks to look straight at the workplane (`Shift+W`). */
  lookPlane?: number;
  /** Phase A: 3D interactive align overlay (`L`, 2+ selected shapes). */
  alignMode?: boolean;
  /** Phase A: two-click Align Faces mode (`first` is fixed host face). */
  alignFaces?: { first?: { id: string; p: V3; n: V3 } } | null;
  /** Phase A: Carry selected shape(s) onto any clicked face (`C`). */
  carrying?: boolean;
  /** Phase A: move gizmo along the selected shape's own rotated axes (`J`). */
  localAxes?: boolean;
  /** Turn gizmo and card controls in world axes instead of the single shape's local axes. */
  rotateWorld?: boolean;
  /** Phase B: IDs temporarily hidden on Stage 1. */
  hiddenIds?: string[];
  /** Phase C: active Split tool configuration and live plane preview. */
  split?: { id: string; axis: SplitAxis; offset: number; gap: number } | null;
  /** Phase C: active Linear / Grid / Circle Pattern tool configuration and live preview. */
  pattern?: { ids: string[]; spec: PatternSpec } | null;
  /** Phase D: visual Section View clipping plane state (never mutates design). */
  section?: SectionState | null;
};

type State = {
  design: Design;
  sculpt: SculptUi;
  /** The 2D sketch view's session, or null. */
  sketch: SketchSession | null;
  /** Open the sketch view on a shape's sketch, or on the sketch tool's plane for a new one. */
  openSketch: (shapeId: string | null) => void;
  /** Phase C: open the 2D sketcher on a picked 3D face with a locked construction outline of that face. */
  openSketchOnFace: (hostId: string, face: PFace) => void;
  /** Edit the draft (immer): one step of the sketch's own history, or with `preview` a step of a gesture (see sketchCommit). */
  /** Open the sketcher on a part of the automata mode (null: a new one); `r` is its axle hole's radius. */
  openOwnSketch: (draft: SketchGraph | null, r: number, done: (draft: SketchGraph) => void) => void;
  sketchEdit: (fn: (sk: Draft<SketchGraph>) => unknown, opts?: { preview?: boolean }) => boolean;
  sketchCommit: () => void;
  sketchCancelGesture: () => void;
  sketchUndo: () => void;
  sketchRedo: () => void;
  /** Change the session's view state (tool, selection, mode, construction, measurements, what a board sketch makes). */
  setSketch: (p: Partial<Pick<SketchSession, 'tool' | 'sel' | 'mode' | 'cons' | 'dims' | 'board' | 'copied'>>) => void;
  /** Workshop: open the sketch view square-on to a board's face (1 its material side, −1 the other). */
  openBoardSketch: (panelId: string, side: 1 | -1) => void;
  /** Open a shape on a board, or a board made by a sketch, in the 2D sketcher again; Finish changes it in place. False when it cannot be drawn there. */
  reopenBoardSketch: (t: { kind: 'detail' | 'panel'; id: string }, side: 1 | -1) => boolean;
  /** Write the draft into the design (one undo step) and go back to 3D; false when it cannot be built. */
  finishSketch: () => boolean;
  /** Close the session without changing the design. */
  cancelSketch: () => void;
  /** The radius tool's radius (mm; 0 = sharp), also used by Round all corners. */
  sculptRadius: number;
  /** An outcome's assembly steps view: the step shown (0-based), or null. View only. */
  steps: number | null;
  setSculpt: (p: Partial<SculptUi>) => void;
  past: Design[];
  future: Design[];
  pastLabels: string[];
  futureLabels: string[];
  /** Design at the start of an open transaction (drag in progress). */
  txnBase: Design | null;
  selection: Selection;
  /** The printed picture selected (cut and print): its board is selected with it; its frame is on the cut plan. */
  printSel: string | null;
  tool: Tool;
  shapeOp: DetailOp;
  /** The Shapes tool (milestone 75): the footprint drawn, and whether it makes a board (the operator *Board*) or works on one (`shapeOp`). */
  shapeFoot: ShapeFoot;
  shapeBoard: boolean;
  /** Why the last shape was not made (an operator other than *Board* drawn on the floor), for the shape card. */
  shapeNote: 'onBoard' | null;
  /** Lids shown shut (milestone 76), by their box's tray: a lid of its own put on its box, a folded lid closed. View only, not saved. */
  lidShut: Record<string, boolean>;
  /** Another tab saved the design open here (milestone 86): autosave waits until Reload or Keep mine. */
  otherTab?: boolean;
  /** Put a box's lid on (or close it), or take it off (open it). */
  setLidShut: (trayId: string, shut: boolean) => void;
  /** Quick build: the tool each action last used (a hole's shape, text or a sticker). */
  quickLast: Partial<Record<string, Tool>>;
  /** Quick build's Shapes step: what each of its tools last did (Cut out or Engrave), for the bar's switch. Not saved. */
  quickOp: Partial<Record<string, DetailOp>>;
  /** Quick build's guardrails (milestone 39): what the last edit was kept from, for the tooltip. */
  guardNote: (GuardNote & { at: number }) | null;
  /**
   * What the last edit did to the box, as it was made (src/easy/afterEdit.ts): `mended`, what it broke and was put
   * right as part of it; `refused`, an edit not made, as it would break the box (`keep`: it, made, for *Do it anyway*,
   * while the design is still `base`); `fixFailed`, a *Fix* that could not be made without another problem; `fixed`,
   * what *Fix all* fixed (`left`: how many it could not); `boxed`, walls all around a board made one box (`trays`),
   * with what was mended as part of the same edit.
   */
  editNote: EditNote | null;
  dismissEditNote: () => void;
  /** *Do it anyway*: the refused edit, made. */
  keepEdit: () => void;
  /** *Keep as separate boards*: the boxes the last edit made from walls all around a board taken away again (one undo step). */
  keepAsBoards: () => void;
  /** *Fix* one problem (as one undo step); false, and a note, when it could not be done. */
  fix: (i: Issue) => boolean;
  /** *Fix all*: every problem with a fix, in turn, as one undo step. */
  fixAll: () => void;
  /** Quick build's Box (milestone 38): the footprint, a regular footprint's sides, and the last height used. */
  boxFoot: 'rect' | 'regular' | 'rounded' | 'round';
  boxSides: number;
  /** Quick build's Rounded box: its corner radius (milestone 64). */
  boxCorner: number;
  boxHeight: number;
  /** The sticker the Sticker tool places. */
  sticker: string;
  /** The Shapes tool's Parts (milestone 183): which part a click puts down, and a puzzle's piece size (mm). */
  partKind: PartKind | 'puzzle';
  puzzlePiece: number;
  /** Show how it goes together (milestone 40): the animation's progress 0–1, or null. */
  assemble: number | null;
  /** New Cut shapes cut through the whole design. */
  shapeThrough: boolean;
  view: View;
  /** Solo view: the panel shown face-on, and the view to return to. */
  soloPanel: string | null;
  prevView: '3d' | '2d';
  lang: Lang;
  grow: GrowOptions;
  needsMaterial: boolean;
  /** The welcome screen was asked for its *Your designs* (the design menu): it opens with the list unfolded and in view. */
  startAtDesigns?: boolean;
  /** `paused`: another tab changed this design, and nothing is saved until the student chooses (milestone 136). */
  saveState: 'idle' | 'saving' | 'saved' | 'failed' | 'paused';
  exportOpen: boolean;
  /** *Optimise*'s result is open. */
  /** *Optimise*'s result; `stronger`: opened by *Stronger*. */
  optimiseOpen: boolean | 'stronger';
  /** Opens the Dieline comparison drawer on the Inspector when triggered from Plan2D (L2). */
  openDielineCompare: boolean;
  /** Transient Try-it motion positions keyed by motion id (`M1`, view-only). */
  motionTrial: Record<string, number>;
  setMotionTrial: (id: string, val: number) => void;
  resetMotionTrial: () => void;
  /** Sheet copy on the cut plan the student last clicked or moved (for rotate). */
  sheetCopy: string | null;
  /** Transient cross-component section reveal request (never persisted or stored in undo history). */
  revealSection: { key: string; selKey: string; nonce: number } | null;
  requestRevealSection: (key: string) => void;
  clearRevealSection: (nonce?: number) => void;
  viewPrefs: ViewPrefs;
  /** The step (ONE_FRAME_PLAN.md U6; Guided's since milestone 105): Cut is the Cut plan, the others the 3D view. */
  step: Step;
  /**
   * Change the step: *Cut* turns on the Cut plan, the others the 3D view, folded up; the face-on view closes. In Guided
   * the selection and the tool clear too (Guided's own).
   */
  setStep: (s: Step) => void;
  /** Guided's selected space (milestone 107): its index in the box's spaces; view state. */
  guidedSpace: number | null;
  /** Guided's short note on the stage (a size stopped at the sheet, a split refused), and when it was set. */
  /** `why`: the problem a refused change would have made, named in the note (milestone 142); `whyDesign` names its boards. */
  guidedNote: { key: MsgKey; vars?: Record<string, string | number>; why?: Issue; whyDesign?: Design; at: number } | null;
  /** Material & sheet drawer open. */
  drawerOpen: boolean;
  /** Part under the pointer (either view), for cross-highlighting. */
  hoverPart: string | null;
  /**
   * The boards a problem is about (SHAPES_STUDIO_PLAN.md S6): lit on the 3D stage with the rest faded while the pointer
   * is on the problem, or after it was tapped. View only.
   */
  litParts: string[] | null;
  /** The boards a tapped *Show* pinned lit (S6): they stay lit, the pointer passing over other problems or not. */
  litPinned: string[] | null;
  /** The board face a picture being dragged over the 3D stage would land on (it glows); `top`: its +z face. View only. */
  dropFace: { panelId: string; top: boolean } | null;
  /**
   * The parts list's *Show only these* (Workshop M4, 6 December 2026): the boards the 3D view shows on their own, and
   * every board there was when they were picked (`of`: one added since shows too, and so does one selected). View only:
   * not in the history, and gone with the design.
   */
  isolated: { ids: string[]; of: string[] } | null;
  /** A request to frame boards in the 3D view (`ids` null: all it shows) or on the cut plan (`copy`: one copy of a piece); `n` tells one request from the next. View only. */
  frameReq: { ids: string[] | null; n: number } | null;
  planFocus: { ids: string[]; copy?: string; n: number } | null;
  /** Show only these boards in 3D (null or none: all of them again), framed. */
  isolate: (ids: string[] | null) => void;
  /** Go to the 3D view or the cut plan's sheets and frame these boards there (`copy`: one copy of the piece on the sheets). */
  showParts: (ids: string[], where: '3d' | 'sheet' | 'here', copy?: string) => void;
  /** SHAPES_STUDIO_PLAN.md E3: frame everything the 3D stage shows (after a Make). */
  frameAll: () => void;
  /** Folded nets: 1 = as designed, 0 = flat. View only. */
  foldT: number;
  /** Connection whose joint card is open (seam pill or inspector). */
  openJoint: string | null;
  /** Polygon tool: click vertices, or drag a regular n-gon. */
  polyMode: 'click' | 'ngon' | 'round' | 'rounded' | 'line';
  /** The Line footprint's type (milestone 84). */
  lineType: LineType;
  ngonSides: number;
  /** The polygon tool's Round mode: which round shape a drag makes (milestone 62). */
  roundShape: 'circle' | 'oval' | 'stadium';
  /** The polygon tool's Rounded mode: the corner radius (mm). */
  roundCorner: number;
  /** Base whose outline vertices are being edited, and the picked vertex. */
  editOutline: string | null;
  /** Milestone 104: the outline being edited in the 2D view (a shape, a board, a line), and its selected point. */
  edit2d: Edit2D | null;
  sel2d: string | null;
  /** A base vertex index, or on a wall a free corner ('tl' | 'tr') or an inserted point's id. */
  selVertex: number | string | null;
  /** Extrude in progress: the base and the tray height being previewed (a ghost on the stage). */
  extrude: { baseId: string; height: number } | null;
  /** The Board tool's ghost while drawing on the floor or a face (milestones 29, 42); release makes it. */
  panelGhost: PanelGhost | null;
  /** While boards are dragged: what they landed on (src/model/landing.ts); cleared when they are let go. */
  landing: Landing | null;
  /**
   * *Enter exact size* on the empty Workshop stage (the Workshop brief, 5 December 2026): the first board's width and
   * depth while the form is open. Its preview is the Board tool's ghost, centred on the grid's origin, and *Add board*
   * makes it as a drawn ghost is made. Another tool, another view, a drag on the grid or a new design closes it.
   */
  exactBoard: { w: number; h: number } | null;
  /**
   * *Add from an edge* (the Workshop brief, milestone 2): the board whose free edges are offered, lit on the stage and
   * named in a list on its card, and the edge a row or the pointer is on. Choosing one selects it (the Grow preview).
   */
  edgePick: { panelId: string; focus: string | null } | null;
  /** A divider copied (Ctrl+C; the owner, 5 December 2026): Ctrl+V puts a copy beside it, or into another box. */
  dividerClip: DividerClip | null;
  /** The boards last duplicated, while the copies stay selected: duplicating again repeats what is done to them (src/easy/repeatBoard.ts). */
  boardCopy: BoardStep | null;
  /** The Divider tool's *Divide box* on a box: how many rows and columns of compartments its preview shows, before ✓. */
  divideBox: { host: string; rows: number; cols: number } | null;
  /** The Board tool's pose for the next board (the Board or Standing board button on the rail), and the height a standing board starts at (the last one used). */
  panelPose: 'flat' | 'standing';
  /** Which of Move, Turn and Size the stage's handles are for, by what is selected (src/ui/jobs.ts). 3D shapes keep theirs in `sculpt.xform`. Not saved. */
  stageJobs: StageJobs;
  standHeight: number;
  /**
   * Something a drawing tool just made (milestone 30), waiting for ✓: shapes
   * (or a polygon panel), still adjustable. ✓ keeps it as one undo step and
   * goes back to Select; ✕ (or another tool, another selection, another
   * drawing) takes it away again.
   */
  pending: Pending | null;
  /** Copied shapes (milestone 33): in the app, not the system clipboard; centred on (0, 0). */
  clipboard: Detail[] | null;
  /** A paste following the pointer, until a click puts it down (then it waits for ✓ like any ghost). */
  pasting: boolean;
  /**
   * Picking part of an edge to grow on (milestone 35): its start, and its end
   * while dragging (null: waiting for a second Cmd/Ctrl-click or a typed
   * distance); `typed` is a distance being typed for the end.
   */
  spanPick: { panelId: string; edge: string; s0: number; s1: number | null; typed: string } | null;
  /** The panel point under the pointer (local mm), where a paste lands. Not reactive state for drawing. */
  pointerHit: { panelId: string; x: number; y: number; tol?: number } | null;
  copyShapes: () => boolean;
  pasteShapes: () => boolean;
  /** Move the paste to a panel point (the pasted group's centre), snapping by its box. */
  movePaste: (panelId: string, x: number, y: number, tol?: number) => void;
  beginPending: (p: Omit<Pending, 'base' | 'pastLen'>) => void;
  confirmPending: () => void;
  cancelPending: () => void;

  /** Apply a complete edit as one undo step. */
  apply: (fn: (d: Draft<Design>) => unknown, label?: string) => void;
  /** Live preview during a gesture: always re-applied to the state at gesture start. */
  preview: (fn: (d: Draft<Design>) => unknown) => void;
  commit: (label?: string) => void;
  cancel: () => void;
  undo: () => void;
  redo: () => void;
  jumpHistory: (index: number) => void;
  replaceDesign: (d: Design, needsMaterial?: boolean) => void;
  select: (s: Selection) => void;
  setTool: (t: Tool) => void;
  setShapeOp: (o: DetailOp) => void;
  /** Choose the Shapes tool's footprint and operator (either left as it is when omitted) and the drawing tool they make. */
  chooseShape: (foot?: ShapeFoot, board?: boolean) => void;
  setView: (v: View) => void;
  openSolo: (panelId: string) => void;
  closeSolo: () => void;
  /** Click on a shape: replace the selection, or toggle it with Shift/Ctrl. */
  clickDetail: (id: string, additive: boolean) => void;
  /** Click on a 3D shape: select it, or toggle it with Shift/Ctrl. */
  clickShape: (id: string, additive: boolean) => void;
  /** Click on a panel: select it, or (Shift/Ctrl) add it to or take it from the selected panels (milestone 31). */
  clickPanel: (id: string, additive: boolean) => void;
  setLang: (l: Lang) => void;
  setGrow: (g: Partial<GrowOptions>) => void;
  set: (p: Partial<Pick<State, 'needsMaterial' | 'saveState' | 'exportOpen' | 'optimiseOpen' | 'openDielineCompare' | 'sheetCopy' | 'drawerOpen' | 'hoverPart' | 'litParts' | 'litPinned' | 'foldT' | 'openJoint' | 'shapeNote' | 'lineType' | 'polyMode' | 'ngonSides' | 'roundShape' | 'roundCorner' | 'editOutline' | 'selVertex' | 'edit2d' | 'sel2d' | 'extrude' | 'shapeThrough' | 'panelGhost' | 'landing' | 'exactBoard' | 'edgePick' | 'dividerClip' | 'boardCopy' | 'divideBox' | 'standHeight' | 'pasting' | 'spanPick' | 'boxFoot' | 'boxSides' | 'boxCorner' | 'boxHeight' | 'sticker' | 'assemble' | 'partKind' | 'puzzlePiece' | 'stageJobs'>>) => void;
  setPrefs: (p: Partial<ViewPrefs>) => void;
  /** Flat or standing boards: the rail's Board and Standing board buttons set it before choosing the Board tool. */
  setBoardPose: (pose: 'flat' | 'standing') => void;
  /**
   * Start blank (the welcome screen; the Workshop brief, 5 December 2026): the 3D stage with the Select tool, and
   * nothing half-made, half-picked or open from before (a ghost, a shape waiting for ✓, an outline or a sketch being
   * edited, the joints or outline view). Open, restore and resume keep the view they had.
   */
  enterBlank: () => void;
  /** The sentence's box was just made (ONE_FRAME_PLAN.md U11): its sizes are open on the card until folded or a new design. */
  sizesFirst: boolean;
  /** *Draw your first board*: the Board tool drawing a flat rectangle, however the shape tool was last set. */
  drawFirstBoard: () => void;
  /** *Enter exact size*: open or change the first board's typed size (its ghost on the grid's origin), or close it (null). */
  setExactBoard: (s: { w: number; h: number } | null) => void;
  /**
   * The rail's Polygon, Round and Rounded buttons: one drawing tool underneath
   * (a board on the floor, a shape on a face), each its own button. Polygon
   * keeps its last mode (click corners or regular).
   */
  choosePolyTool: (kind: 'polygon' | 'round' | 'rounded') => void;
  /** The first-use tour (milestone 43), or null. */
  tour: TourState | null;
  /** Start the tour: Workshop, a new blank plywood 3 mm design (as Start with Blank), the welcome screen closed, a known camera. */
  startTour: () => void;
  /** Start the grow tutorial (`src/tour/grow.ts`): its welcome card, over the design as it is. The practice board comes with its first step. */
  startGrowTour: () => void;
  tourNext: () => void;
  tourBack: () => void;
  /** Commit an immutable LayoutPreview (L1) in one undo step only when source object identity and mode still match. */
  /** Which dieline is cut (*Optimise*): kept beside the design, whose boards and joints stay exactly as they are. One undo step. */
  setDieline: (choice: DielineChoice | null) => void;
  commitCalibration: (preview: { source: Design; result: Design; ok: boolean }) => boolean;
  commitLayoutPreview: (p: LayoutPreview) => boolean;
  /** Transient snapping ruler measurements (3D workspace + Cut Plan). Not saved directly to the cut file. */
  ruler: {
    pins3d: RulerPin3D[];
    pins2d: RulerPin2D[];
    draft3d: { p: V3; kind: RulerSnapKind } | null;
    draft2d: { p: P2; kind: RulerSnapKind } | null;
  };
  setRulerDraft3D: (d: { p: V3; kind: RulerSnapKind } | null) => void;
  setRulerDraft2D: (d: { p: P2; kind: RulerSnapKind } | null) => void;
  addRulerPin3D: (pin: RulerPin3D) => void;
  addRulerPin2D: (pin: RulerPin2D) => void;
  removeRulerPin: (dim: '3d' | '2d', id: string) => void;
  clearRulerPins: (dim?: '3d' | '2d') => void;
  /** End the tour (finished or not): the design stays, and the welcome screen offers the tour as a link from now on. */
  /** `finished`: with *Done* on its last step, not left before that. */
  endTour: (finished?: boolean) => void;
};

export type EditorState = State;

const HISTORY_LIMIT = 200;

function initialLang(): Lang {
  try {
    const l = localStorage.getItem('cutforge.lang');
    if (l === 'he' || l === 'en') return l;
  } catch {
    /* storage unavailable */
  }
  return typeof navigator !== 'undefined' && navigator.language?.startsWith('he') ? 'he' : 'en';
}

/** Put copied shapes (centred on 0, 0) on a panel around (x, y), with the given new ids. */
function pasteInto(d: Draft<Design> | Design, panelId: string, x: number, y: number, clip: Detail[], ids: string[]) {
  const p = d.panels[panelId];
  if (!p) return;
  clip.forEach((dt, i) => p.details.push({ ...JSON.parse(JSON.stringify(dt)), id: ids[i], cx: dt.cx + x, cy: dt.cy + y }));
}

/** Drop a selection that no longer points at anything. */
/** A whole carton is selected by its open base, which only the box's card can show: elsewhere, its first wall. */
function drawnBase(s: State): { selection?: Selection } {
  const box = boxSelected(s), card = box && boxCardOf(s.design, box);
  return card && card !== box ? { selection: { kind: 'panel', id: card } } : {};
}

function validSelection(d: Design, s: Selection): Selection {
  if (!s) return s;
  if (s.kind === 'panel') {
    const now = panelSel(selectedPanelIds(s).filter((id) => d.panels[id]));
    // `alone` says something of a box's base only
    return now?.kind === 'panel' && s.alone && !now.ids && useStore.getState().viewPrefs.mode === 'workshop' && boxHome(d, now.id) === now.id ? { ...now, alone: true } : now;
  }
  if (s.kind === 'edge') return d.panels[s.panelId] ? s : null;
  if (s.kind === 'shape') return shapeSel(s.ids.filter((id) => !!d.sculpt?.shapes[id]));
  if (s.kind === 'slice') return d.outcome === 'waffle' ? s : null;
  const ids = s.ids.filter((x) => d.order.some((id) => d.panels[id]?.details.some((y) => y.id === x)));
  return detailSel(ids);
}

export const useStore = create<State>()((set, get) => ({
  design: createDesign(),
  sculpt: { stage: 'shape', xform: 'move', next: 'box', nextHole: false, dragKind: null, heights: {}, focus: null, ready: false, failed: false, plane: { kind: 'floor' } },
  sculptRadius: 5,
  ruler: { pins3d: [], pins2d: [], draft3d: null, draft2d: null },
  setRulerDraft3D: (d) => set({ ruler: { ...get().ruler, draft3d: d } }),
  setRulerDraft2D: (d) => set({ ruler: { ...get().ruler, draft2d: d } }),
  addRulerPin3D: (pin) => {
    const s = get();
    const ruler = { ...s.ruler, pins3d: [...s.ruler.pins3d, pin], draft3d: null };
    if (s.design.mission && isShapesMissionId(s.design.mission.id)) {
      const nextDesign = produce(s.design, (x) => {
        if (!x.mission) return;
        const r = (x.mission.ruler ??= {});
        r.max3d = Math.max(r.max3d ?? 0, pin.dist);
        const list = [...(r.readings3d ?? []), { dist: pin.dist, a: pin.a, b: pin.b }];
        r.readings3d = list.slice(-30);
      });
      set({ ruler, design: nextDesign });
    } else {
      set({ ruler });
    }
  },
  addRulerPin2D: (pin) => {
    const s = get();
    const ruler = { ...s.ruler, pins2d: [...s.ruler.pins2d, pin], draft2d: null };
    if (s.design.mission && isShapesMissionId(s.design.mission.id)) {
      const nextDesign = produce(s.design, (x) => {
        if (!x.mission) return;
        const r = (x.mission.ruler ??= {});
        r.max2d = Math.max(r.max2d ?? 0, pin.dist);
        const list = [...(r.readings2d ?? []), { dist: pin.dist, a: pin.a, b: pin.b }];
        r.readings2d = list.slice(-30);
      });
      set({ ruler, design: nextDesign });
    } else {
      set({ ruler });
    }
  },
  removeRulerPin: (dim, id) => {
    const r = get().ruler;
    if (dim === '3d') set({ ruler: { ...r, pins3d: r.pins3d.filter((p) => p.id !== id) } });
    else set({ ruler: { ...r, pins2d: r.pins2d.filter((p) => p.id !== id) } });
  },
  clearRulerPins: (dim) => {
    const r = get().ruler;
    if (dim === '3d') set({ ruler: { ...r, pins3d: [], draft3d: null } });
    else if (dim === '2d') set({ ruler: { ...r, pins2d: [], draft2d: null } });
    else set({ ruler: { pins3d: [], pins2d: [], draft3d: null, draft2d: null } });
  },
  sketch: null,
  openSketch: (shapeId) => {
    const st = get();
    const sc = st.design.sculpt;
    const s = shapeId ? sc?.shapes[shapeId] : null;
    if (shapeId && !s?.sketch) return;
    st.cancelPending();
    if (st.txnBase) st.commit();
    const fr = s && sc ? shapeFrame(sc, shapeId!)! : planeFrame(st.sculpt.plane);
    const draft: SketchGraph = s ? draftOf(s) : { pts: {}, segs: {}, order: [] };
    const mode = s?.kind === 'revolve' ? 'revolve' : 'extrude';
    set({
      sketch: { shapeId, plane: fr.plane, M: fr.M, rigid: fr.rigid, mode, draft, start: draft, past: [], future: [], txn: null, sel: { pts: [], segs: [] }, tool: s ? 'select' : 'line', cons: false, dims: true, into: st.sculpt.focus },
      view: 'sketch',
      prevView: '3d',
    });
  },
  openSketchOnFace: (hostId, face) => {
    const st = get();
    st.cancelPending();
    if (st.txnBase) st.commit();
    const plane: SketchPlane = {
      kind: 'face',
      o: [...face.frame.o] as V3,
      u: [...face.frame.u] as V3,
      v: [...face.frame.v] as V3,
      n: [...face.n] as V3,
      hostId,
    };
    const fr = planeFrame(plane);
    const draft = faceSketchGraph(face.outer, face.holes, { cons: true, lock: true });
    set({
      sketch: { shapeId: null, plane: fr.plane, M: fr.M, rigid: true, mode: 'extrude', draft, start: draft, past: [], future: [], txn: null, sel: { pts: [], segs: [] }, tool: 'line', cons: false, dims: true, into: st.sculpt.focus },
      view: 'sketch',
      prevView: '3d',
    });
  },
  openBoardSketch: (panelId, side) => {
    const st = get();
    const p = st.design.panels[panelId];
    if (!p) return;
    st.cancelPending();
    if (st.txnBase) st.commit();
    const draft: SketchGraph = { pts: {}, segs: {}, order: [] };
    // what the Shapes tool's operator is set to, the first time (a cut-out unless it says otherwise)
    const op = st.shapeOp ?? 'cut';
    const back = st.view === 'solo' && st.soloPanel ? { solo: st.soloPanel, prevView: st.prevView } : undefined;
    set({
      sketch: { shapeId: null, plane: { kind: 'floor' }, M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rigid: false, mode: 'extrude', draft, start: draft, past: [], future: [], txn: null, sel: { pts: [], segs: [] }, tool: 'line', cons: false, dims: true, into: null, board: { panelId, side, mirror: mirroredFrom(p.frame.side, side), op, through: !!st.shapeThrough }, ...(back ? { back } : {}) },
      view: 'sketch',
      prevView: back?.prevView ?? (st.view === '2d' ? '2d' : '3d'),
      selection: null,
      edit2d: null,
      sel2d: null,
    });
  },
  reopenBoardSketch: (t, side) => {
    const st = get();
    st.cancelPending();
    if (st.txnBase) st.commit();
    const o = reopenSketch(get().design, t, side);
    if (!o) return false;
    const back = st.view === 'solo' && st.soloPanel ? { solo: st.soloPanel, prevView: st.prevView } : undefined;
    set({
      sketch: { shapeId: null, plane: { kind: 'floor' }, M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rigid: false, mode: 'extrude', draft: o.draft, start: o.draft, past: [], future: [], txn: null, sel: { pts: [], segs: [] }, tool: 'select', cons: false, dims: true, into: null, board: o.board, ...(back ? { back } : {}) },
      view: 'sketch',
      prevView: back?.prevView ?? (st.view === '2d' ? '2d' : '3d'),
      selection: null,
      edit2d: null,
      sel2d: null,
    });
    return true;
  },
  openOwnSketch: (from, r, done) => {
    const st = get();
    const draft = from ? { ...from, pts: { ...from.pts, [AXLE]: { ...(from.pts[AXLE] ?? { x: 0, y: 0 }), axle: r } } } : axleSketch(r);
    set({
      sketch: { shapeId: null, plane: { kind: 'floor' }, M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rigid: false, mode: 'extrude', draft, start: draft, past: [], future: [], txn: null, sel: { pts: [], segs: [] }, tool: from ? 'select' : 'line', cons: false, dims: true, into: null, own: { key: Date.now(), view: st.view, edit: !!from, done } },
      view: 'sketch',
    });
  },
  sketchEdit: (fn, opts) => {
    const k = get().sketch;
    if (!k) return false;
    let ok = true;
    if (opts?.preview) {
      const base = k.txn ?? k.draft;
      const next = produce(base, (x) => void ((ok = fn(x) !== false), k.own && keepAxle(x as SketchGraph, base)));
      set({ sketch: { ...k, txn: base, draft: ok ? next : base } });
      return ok;
    }
    const base = k.txn ? (get().sketchCommit(), get().sketch!) : k;
    const next = produce(base.draft, (x) => void ((ok = fn(x) !== false), k.own && keepAxle(x as SketchGraph, base.draft)));
    if (!ok || next === base.draft) return ok;
    set({ sketch: { ...base, draft: next, past: [...base.past, base.draft].slice(-SKETCH_HISTORY), future: [], sel: liveSel(next, base.sel, base.draft) } });
    return true;
  },
  sketchCommit: () => {
    const k = get().sketch;
    if (!k?.txn) return;
    if (k.txn === k.draft) return set({ sketch: { ...k, txn: null } });
    set({ sketch: { ...k, txn: null, past: [...k.past, k.txn].slice(-SKETCH_HISTORY), future: [], sel: liveSel(k.draft, k.sel, k.txn) } });
  },
  sketchCancelGesture: () => {
    const k = get().sketch;
    if (k?.txn) set({ sketch: { ...k, draft: k.txn, txn: null } });
  },
  sketchUndo: () => {
    const k = get().sketch;
    if (!k) return;
    if (k.txn) return get().sketchCancelGesture();
    if (!k.past.length) return;
    const prev = k.past[k.past.length - 1];
    set({ sketch: { ...k, draft: prev, past: k.past.slice(0, -1), future: [k.draft, ...k.future], sel: liveSel(prev, k.sel) } });
  },
  sketchRedo: () => {
    const k = get().sketch;
    if (!k?.future.length) return;
    const next = k.future[0];
    set({ sketch: { ...k, draft: next, past: [...k.past, k.draft], future: k.future.slice(1), sel: liveSel(next, k.sel) } });
  },
  setSketch: (p) => {
    const k = get().sketch;
    // the copy let go of: its step is not repeated any more
    const drop = !!k?.copied && !!p.sel && p.copied === undefined && !holdsCopy(k.draft, p.sel, k.copied);
    if (k) set({ sketch: { ...k, ...p, ...(drop ? { copied: null } : {}) } });
  },
  finishSketch: () => {
    const st = get();
    const k = st.sketch;
    if (!k) return false;
    if (k.txn) st.sketchCommit();
    if (k.own) {
      if (axleBlock(k.draft)) return false;
      set({ sketch: null, view: k.own.view });
      k.own.done(k.draft);
      return true;
    }
    if (k.board) {
      const b = k.board;
      let made: { kind: 'detail' | 'panel'; id: string } | null = null;
      if (boardSketchBlock(k.draft, b.op)) return false;
      st.apply((d) => void (made = writeBoardSketch(d as Design, b, k.draft)));
      set({ sketch: null, ...sketchBack(k, get().prevView), tool: 'select' });
      const m = made as { kind: 'detail' | 'panel'; id: string } | null;
      if (m) get().select(m.kind === 'panel' ? { kind: 'panel', id: m.id } : { kind: 'detail', id: m.id, ids: [m.id] });
      return !!m;
    }
    const shape = k.shapeId ? st.design.sculpt?.shapes[k.shapeId] : null;
    if (finishBlock(k.draft, k.mode, shape)) return false;
    let id = '';
    st.apply((d) => void (id = writeSketch(d as Design, { shapeId: k.shapeId, plane: k.plane, mode: k.mode, draft: k.draft, heights: st.sculpt.heights, into: k.into })));
    set({ sketch: null, view: '3d', tool: 'select' });
    if (id) get().select({ kind: 'shape', id, ids: [id] });
    return true;
  },
  cancelSketch: () => {
    const { sketch: k, view, prevView } = get();
    if (k?.own) return set({ sketch: null, view: k.own.view });
    // back to where it was opened; one opened again is still selected
    const e = k?.board?.edit;
    set({ sketch: null, ...(view !== 'sketch' ? {} : k ? sketchBack(k, prevView) : { view: '3d' as const }) });
    if (e) get().select(e.kind === 'panel' ? { kind: 'panel', id: e.id } : { kind: 'detail', id: e.id, ids: [e.id] });
  },
  steps: null,
  // a stage change closes the assembly steps view and the sketch view
  setSculpt: (p) =>
    set({
      sculpt: {
        ...get().sculpt,
        ...p,
        ...(p.stage === 'make' ? { makeChooserOpen: false, faceMode: false, facePick: null } : {}),
        ...(p.faceMode === false ? { facePick: null } : {}),
        ...(p.faceMode === true ? { makeChooserOpen: false, split: null, pattern: null, picking: false, protractor: null, alignFaces: null, carrying: false, partner: null } : {}),
      },
      ...(p.stage ? { steps: null } : {}),
      ...(p.stage && get().view !== '2d' && get().viewPrefs.mode !== 'guided' ? { step: p.stage === 'make' ? ('details' as Step) : ('shape' as Step) } : {}),
      ...(p.stage && get().sketch ? { sketch: null, view: get().view === 'sketch' ? '3d' : get().view } : {}),
    }),
  past: [],
  future: [],
  pastLabels: [],
  futureLabels: [],
  txnBase: null,
  selection: null,
  printSel: null,
  tool: 'select',
  shapeOp: 'cut',
  shapeFoot: 'rect',
  shapeBoard: true,
  shapeNote: null,
  lineType: 'crease',
  lidShut: {},
  setLidShut: (trayId, shut) => set({ lidShut: { ...get().lidShut, [trayId]: shut } }),
  quickLast: {},
  quickOp: {},
  guardNote: null,
  editNote: null,
  dismissEditNote: () => set({ editNote: null }),
  keepEdit: () => {
    const n = get().editNote;
    if (n?.kind !== 'refused' || !n.keep || !n.base) return set({ editNote: null });
    if (get().design !== n.base) return set({ editNote: null });
    const next = handOff(n.base, n.keep);
    const lbl = describeEdit(n.base, next, get().lang);
    set({
      editNote: null,
      design: next,
      past: [...get().past, n.base].slice(-HISTORY_LIMIT),
      pastLabels: [...get().pastLabels, lbl].slice(-HISTORY_LIMIT),
      future: [],
      futureLabels: [],
      selection: validSelection(next, get().selection),
    });
    n.onKept?.();
  },
  keepAsBoards: () => {
    const n = get().editNote;
    set({ editNote: null });
    if (n?.kind !== 'boxed' || !n.trays?.length) return;
    get().apply((x) => {
      for (const t of n.trays!) releaseBox(x as Design, t);
    });
  },
  fix: (i) => {
    let ok = false;
    get().apply((x) => void (ok = fixIssue(x as Design, i)));
    if (!ok) set({ editNote: { kind: 'fixFailed', issues: [i], at: Date.now() } });
    return ok;
  },
  fixAll: () => {
    let done: Issue[] = [];
    get().apply((x) => void (done = fixAllIn(x as Design)));
    set({ editNote: { kind: 'fixed', issues: done, at: Date.now(), left: problemsOf(get().design).length } });
  },
  boxFoot: 'rect',
  boxSides: 6,
  boxCorner: 15,
  boxHeight: 45,
  sticker: 'star',
  partKind: 'gear',
  puzzlePiece: 40,
  assemble: null,
  shapeThrough: false,
  view: '3d',
  soloPanel: null,
  prevView: '3d',
  lang: initialLang(),
  // one wall height for *Add from an edge* and *Add walls all around*, the last one used (the walkthrough of 6 December
  // 2026: one started at 60 mm, the other at 40)
  grow: { height: 40, angle: 90 },
  needsMaterial: true,
  saveState: 'idle',
  exportOpen: false,
  optimiseOpen: false,
  openDielineCompare: false,
  motionTrial: {},
  setMotionTrial: (id, val) => set({ motionTrial: { ...get().motionTrial, [id]: val } }),
  resetMotionTrial: () => set({ motionTrial: {} }),
  sheetCopy: null,
  revealSection: null,
  requestRevealSection: (key) =>
    set({
      revealSection: { key, selKey: JSON.stringify(get().selection ?? null), nonce: ++revealN },
    }),
  clearRevealSection: (nonce) => {
    const cur = get().revealSection;
    if (!cur || (nonce !== undefined && cur.nonce !== nonce)) return;
    set({ revealSection: null });
  },
  viewPrefs: initialPrefs(),
  step: 'shape',
  guidedSpace: null,
  guidedNote: null,
  sizesFirst: false,
  setStep: (g) => {
    if (get().view === 'solo') get().closeSolo();
    // Cut shows the sheet (milestone 109); Shape and Details the thing, folded up
    get().setView(g === 'cut' ? '2d' : '3d');
    set({ step: g, foldT: 1, assemble: null });
    // the Shapes step grows nothing (LEAN_LEVELS_PLAN.md): an edge picked to grow from is let go
    if (g === 'details' && get().selection?.kind === 'edge') get().select(null);
    if (get().viewPrefs.mode === 'guided') set({ guidedSpace: null, selection: null, edit2d: null, sel2d: null, editOutline: null, selVertex: null, tool: 'select' });
  },
  drawerOpen: false,
  hoverPart: null,
  litParts: null,
  litPinned: null,
  dropFace: null,
  isolated: null,
  frameReq: null,
  planFocus: null,
  isolate: (ids) => {
    const d = get().design;
    const keep = (ids ?? []).filter((id) => d.panels[id]);
    set({ isolated: keep.length ? { ids: keep, of: [...d.order] } : null, frameReq: { ids: keep.length ? keep : null, n: ++frameN } });
  },
  frameAll: () => set({ frameReq: { ids: null, n: ++frameN } }),
  showParts: (ids, where, copy) => {
    const st = get();
    const keep = ids.filter((id) => st.design.panels[id]);
    if (!keep.length) return;
    // a copy of a piece is on the sheets
    const to = copy || where === 'sheet' ? 'plan' : where === 'here' && st.view === '2d' ? 'plan' : '3d';
    if (to === '3d') {
      if (st.view !== '3d') st.setView('3d');
      // a board shown in 3D while others are hidden joins those shown
      const iso = get().isolated;
      if (iso && keep.some((id) => !iso.ids.includes(id))) set({ isolated: { ...iso, ids: [...new Set([...iso.ids, ...keep])] } });
      set({ frameReq: { ids: keep, n: ++frameN } });
      return;
    }
    if (st.view !== '2d') st.setView('2d');
    if ((where === 'sheet' || copy) && get().viewPrefs.planMode === 'nets') get().setPrefs({ planMode: undefined });
    set({ planFocus: { ids: keep, copy, n: ++frameN }, ...(copy ? { sheetCopy: copy } : {}) });
  },
  foldT: 1,
  openJoint: null,
  polyMode: 'click',
  ngonSides: 6,
  roundShape: 'circle',
  roundCorner: 15,
  editOutline: null,
  edit2d: null,
  sel2d: null,
  selVertex: null,
  extrude: null,
  landing: null,
  panelGhost: null,
  exactBoard: null,
  edgePick: null,
  dividerClip: null,
  boardCopy: null,
  divideBox: null,
  panelPose: 'flat',
  stageJobs: FIRST_JOBS,
  standHeight: 40,
  pending: null,
  clipboard: null,
  pasting: false,
  spanPick: null,
  pointerHit: null,
  tour: null,
  startTour: () => {
    const st = get();
    if (st.viewPrefs.mode !== 'workshop') st.setPrefs({ mode: 'workshop' });
    if (st.viewPrefs.joints) st.setPrefs({ joints: false });
    if (st.viewPrefs.outlineMode) st.setPrefs({ outlineMode: false });
    // a new design, as Start with Blank makes it
    st.replaceDesign(createDesign(), true);
    get().apply((d) => setMaterial(d, MATERIALS.find((m) => m.id === 'ply-3') ?? d.material));
    set({ past: [], future: [], pastLabels: [], futureLabels: [], needsMaterial: false, view: '3d', tool: 'select', extrude: null, drawerOpen: false, exportOpen: false, tour: { step: 0, entry: get().design } });
    requestCamera(...TOUR_CAMERA);
  },
  startGrowTour: () => {
    if (get().pending) get().cancelPending();
    if (get().txnBase) get().cancel();
    if (get().view !== '3d') get().setView('3d');
    set({ drawerOpen: false, exportOpen: false, extrude: null, edgePick: null, tour: { step: 0, entry: get().design, name: 'grow', ...growTourStarted(familyOf(get().design.material)) } });
  },
  tourNext: () => {
    const t = get().tour;
    if (!t) return;
    if (t.name === 'grow' && t.step === 0) {
      const { design, past, future, pastLabels, futureLabels } = get();
      const own = t.home ?? { practice: '', design, past, future, pastLabels, futureLabels };
      const board = practiceDesign(own.design.material, translate(get().lang, 'grow.tour.practice'));
      get().replaceDesign(board);
      set({ tour: { ...t, step: 1, entry: board, home: { ...own, practice: board.id } } });
      return;
    }
    set({ tour: { ...t, step: t.step + 1, entry: get().design } });
  },
  tourBack: () => {
    const t = get().tour;
    if (t) set({ tour: { ...t, step: Math.max(0, t.step - 1), entry: get().design } });
  },
  endTour: (finished = false) => {
    const t = get().tour;
    if (t?.name === 'grow') {
      if (finished) growTourFinished(familyOf((t.home?.design ?? get().design).material), !!t.other);
      set({ tour: null });
      // back to the student's own design as it was left, its undo steps too
      if (t.home && t.home.practice === get().design.id) {
        const { design, past, future, pastLabels, futureLabels } = t.home;
        get().replaceDesign(design);
        set({ past, future, pastLabels, futureLabels, tool: 'select' });
        get().frameAll();
      }
      return;
    }
    try {
      localStorage.setItem(TOUR_DONE_KEY, '1');
    } catch {
      /* storage unavailable */
    }
    set({ tour: null });
  },
  copyShapes: () => {
    const ids = selectedDetailIds(get().selection);
    const d = get().design;
    const dts = ids.map((id) => findDetail(d, id)?.detail).filter((x): x is Detail => !!x);
    if (!dts.length) return false;
    const bbs = dts.map(detailBBox);
    const cx = (Math.min(...bbs.map((b) => b.minX)) + Math.max(...bbs.map((b) => b.maxX))) / 2;
    const cy = (Math.min(...bbs.map((b) => b.minY)) + Math.max(...bbs.map((b) => b.maxY))) / 2;
    set({ clipboard: dts.map((dt) => ({ ...JSON.parse(JSON.stringify(dt)), cx: dt.cx - cx, cy: dt.cy - cy })) });
    return true;
  },
  pasteShapes: () => {
    const clip = get().clipboard;
    if (!clip?.length) return false;
    get().cancelPending();
    const d = get().design;
    // under the pointer, else the centre of the last selected panel
    const hit = get().pointerHit;
    const sel = get().selection;
    const lastPanel = sel?.kind === 'panel' ? sel.id : sel?.kind === 'edge' ? sel.panelId : sel?.kind === 'detail' ? findDetail(d, sel.id)?.panel.id : d.order[d.order.length - 1];
    const target = hit && d.panels[hit.panelId] ? hit : lastPanel && d.panels[lastPanel] ? { panelId: lastPanel, x: d.panels[lastPanel].w / 2, y: d.panels[lastPanel].h / 2 } : null;
    if (!target) return false;
    const ids = clip.map(() => newId('x'));
    get().apply((x) => pasteInto(x, target.panelId, target.x, target.y, clip, ids));
    set({ selection: detailSel(ids) });
    get().beginPending({ kind: 'shape', ids, panelId: target.panelId });
    set({ pasting: !!hit });
    // under the pointer: on the grid, snapping by the group's box
    if (hit && target === hit) get().movePaste(hit.panelId, gridSnap(hit.x), gridSnap(hit.y), hit.tol ?? 0);
    return true;
  },
  movePaste: (panelId, x, y, tol = 0) => {
    const g = get().pending, clip = get().clipboard;
    if (!g || !clip || !get().pasting) return;
    // laid out again on the design from before the paste: no history while it follows the pointer
    let q = { x, y };
    if (tol > 0) {
      const ctx = snapContext(g.base, panelId, new Set());
      const bbs = clip.map(detailBBox);
      const box = { minX: x + Math.min(...bbs.map((b) => b.minX)), maxX: x + Math.max(...bbs.map((b) => b.maxX)), minY: y + Math.min(...bbs.map((b) => b.minY)), maxY: y + Math.max(...bbs.map((b) => b.maxY)) };
      const sn = ctx ? snapBox(ctx, box, tol) : null;
      if (sn) q = { x: x + sn.dx, y: y + sn.dy };
    }
    const pasted = produce(g.base, (dd) => void pasteInto(dd, panelId, q.x, q.y, clip, g.ids));
    let next = settle(pasted, (dd) => {
      solve(dd);
      autoConnect(dd);
    });
    // laid out again from before the paste: a template the paste ended stays ended
    if (g.base.template && !get().design.template) next = produce(next, (dd) => void detachTemplate(dd as Design));
    set({ design: next, pending: { ...g, panelId } });
  },
  beginPending: (p) => {
    const { past } = get();
    // made by the last edit: the design before it is the last history entry
    if (!past.length) return;
    set({ pending: { ...p, base: past[past.length - 1], pastLen: past.length - 1 } });
  },
  confirmPending: () => {
    const g = get().pending;
    if (!g) return;
    if (get().txnBase) get().commit();
    // everything since it was made is one undo step
    const lbl = describeEdit(g.base, get().design, get().lang);
    set({
      pending: null,
      pasting: false,
      past: [...get().past.slice(0, g.pastLen), g.base].slice(-HISTORY_LIMIT),
      pastLabels: [...get().pastLabels.slice(0, g.pastLen), lbl].slice(-HISTORY_LIMIT),
      future: [],
      futureLabels: [],
    });
    set({ tool: 'select', editOutline: null, selVertex: null, panelGhost: null });
  },
  cancelPending: () => {
    const g = get().pending;
    if (!g) return;
    set({
      pending: null,
      pasting: false,
      txnBase: null,
      design: g.base,
      past: get().past.slice(0, g.pastLen),
      pastLabels: get().pastLabels.slice(0, g.pastLen),
      future: [],
      futureLabels: [],
      selection: validSelection(g.base, get().selection),
    });
  },

  apply: (fn, label) => {
    if (get().txnBase) get().commit();
    const cur = get().design;
    const edited = produce(cur, (d) => void fn(d));
    if (edited === cur) return;
    // shapes can change outlines, and outlines move walls and joints
    const { design: settled, guardNote } = settleEdit(cur, edited, get().viewPrefs.mode ?? 'workshop');
    if (guardNote) queueMicrotask(() => useStore.setState({ guardNote: { ...guardNote, at: Date.now() } }));
    if (settled === cur) return;
    // a template's box resized: made again from its settings
    const remade = resizedByTemplate(cur, settled);
    if (remade) {
      const lbl = label || describeEdit(cur, remade, get().lang);
      return set({
        design: remade,
        past: [...get().past, cur].slice(-HISTORY_LIMIT),
        pastLabels: [...get().pastLabels, lbl].slice(-HISTORY_LIMIT),
        future: [],
        futureLabels: [],
        selection: validSelection(remade, get().selection),
      });
    }
    // what the edit broke: mended as part of it, or the edit not made (src/easy/afterEdit.ts)
    const made = checked(cur, settled);
    if (!made) return;
    const next = handOff(cur, made);
    const lbl = label || describeEdit(cur, next, get().lang);
    set({
      design: next,
      past: [...get().past, cur].slice(-HISTORY_LIMIT),
      pastLabels: [...get().pastLabels, lbl].slice(-HISTORY_LIMIT),
      future: [],
      futureLabels: [],
      selection: validSelection(next, get().selection),
    });
  },
  setDieline: (choice) => {
    if (get().txnBase) get().commit();
    const { design: cur, lang, past, pastLabels } = get();
    if (JSON.stringify(cur.dieline ?? null) === JSON.stringify(choice)) return;
    // no settling or checking: nothing of the design itself changes
    const next = produce(cur, (d) => {
      if (choice) d.dieline = choice;
      else delete d.dieline;
    });
    set({
      design: next,
      past: [...past, cur].slice(-HISTORY_LIMIT),
      pastLabels: [...pastLabels, translate(lang, choice?.use === 'optimised' ? 'opt.undo.optimised' : 'opt.undo.original')].slice(-HISTORY_LIMIT),
      future: [],
      futureLabels: [],
    });
  },
  commitCalibration: (preview) => {
    const s = get();
    if (!preview.ok || s.design !== preview.source || s.txnBase || s.pending || s.viewPrefs.mode === 'quick' || s.viewPrefs.classMaterial) return false;
    const lbl = describeEdit(s.design, preview.result, s.lang);
    set({
      design: preview.result,
      past: [...s.past, s.design].slice(-HISTORY_LIMIT),
      pastLabels: [...s.pastLabels, lbl].slice(-HISTORY_LIMIT),
      future: [],
      futureLabels: [],
      selection: validSelection(preview.result, s.selection),
    });
    return true;
  },
  commitLayoutPreview: (p) => {
    if (!p.ok) return false;
    const st = get();
    if (st.txnBase || st.pending || st.design !== p.source || (st.viewPrefs.mode ?? 'workshop') !== p.mode) return false;
    const baseDesign = p.applyAs === 'copy'
      ? (() => {
          const cloned = structuredClone(p.result) as Design;
          cloned.id = newId('d');
          const tag = translate(st.lang, 'dl.copyTag');
          cloned.name = p.source.name ? (p.source.name.includes(tag) ? p.source.name : `${p.source.name} (${tag})`) : cloned.name;
          return cloned;
        })()
      : p.result;
    const nt = mainTray(baseDesign);
    const nextSel = nt && baseDesign.trays[nt]?.baseId ? ({ kind: 'panel', id: baseDesign.trays[nt].baseId } as Selection) : validSelection(baseDesign, st.selection);
    const lbl = describeEdit(p.source, baseDesign, st.lang);
    set({
      design: baseDesign,
      past: [...st.past, p.source].slice(-HISTORY_LIMIT),
      pastLabels: [...st.pastLabels, lbl].slice(-HISTORY_LIMIT),
      future: [],
      futureLabels: [],
      openJoint: null,
      openDielineCompare: false,
      optimiseOpen: false,
      editNote: p.mended.length ? { kind: 'mended', issues: p.mended, at: Date.now() } : null,
      selection: nextSel,
    });
    return true;
  },
  preview: (fn) => {
    const base = get().txnBase ?? get().design;
    const { design: settled, guardNote } = settleEdit(base, produce(base, (d) => void fn(d)), get().viewPrefs.mode ?? 'workshop');
    if (guardNote) queueMicrotask(() => useStore.setState({ guardNote: { ...guardNote, at: Date.now() } }));
    set({
      txnBase: base,
      design: settled,
    });
  },
  commit: (label) => {
    const { txnBase, design, past, pastLabels, lang } = get();
    if (!txnBase) return;
    if (get().landing) set({ landing: null });
    if (design === txnBase) return set({ txnBase: null });
    const remade = resizedByTemplate(txnBase, design);
    if (remade) {
      const lbl = label || describeEdit(txnBase, remade, lang);
      return set({
        txnBase: null,
        design: remade,
        past: [...past, txnBase].slice(-HISTORY_LIMIT),
        pastLabels: [...pastLabels, lbl].slice(-HISTORY_LIMIT),
        future: [],
        futureLabels: [],
        selection: validSelection(remade, get().selection),
      });
    }
    // a drag let go: what it broke, as for any edit
    const made = checked(txnBase, design);
    if (!made) return set({ txnBase: null, design: txnBase, selection: validSelection(txnBase, get().selection) });
    const next = handOff(txnBase, made);
    const lbl = label || describeEdit(txnBase, next, lang);
    set({
      txnBase: null,
      design: next,
      past: [...past, txnBase].slice(-HISTORY_LIMIT),
      pastLabels: [...pastLabels, lbl].slice(-HISTORY_LIMIT),
      future: [],
      futureLabels: [],
    });
  },
  cancel: () => {
    const { txnBase } = get();
    if (txnBase) set({ design: txnBase, txnBase: null, landing: null });
  },
  undo: () => {
    // the design's undo leaves the sketch view (its own undo is sketchUndo)
    if (get().sketch) set({ sketch: null, view: get().view === 'sketch' ? '3d' : get().view });
    if (get().pending) return get().cancelPending();
    const { past, pastLabels, future, futureLabels, design, txnBase } = get();
    if (txnBase) return get().cancel();
    if (!past.length) return;
    const prev = past[past.length - 1];
    const lbl = pastLabels[pastLabels.length - 1] ?? '';
    set({
      design: prev,
      past: past.slice(0, -1),
      pastLabels: pastLabels.slice(0, -1),
      future: [design, ...future],
      futureLabels: [lbl, ...futureLabels],
      selection: validSelection(prev, get().selection),
    });
  },
  redo: () => {
    const { past, pastLabels, future, futureLabels, design } = get();
    if (!future.length) return;
    const next = future[0];
    const lbl = futureLabels[0] ?? '';
    set({
      design: next,
      past: [...past, design],
      pastLabels: [...pastLabels, lbl],
      future: future.slice(1),
      futureLabels: futureLabels.slice(1),
      selection: validSelection(next, get().selection),
    });
  },
  jumpHistory: (index) => {
    if (get().sketch) set({ sketch: null, view: get().view === 'sketch' ? '3d' : get().view });
    if (get().pending) get().cancelPending();
    if (get().txnBase) get().cancel();
    const { past, pastLabels, future, futureLabels, design } = get();
    const all = [...past, design, ...future];
    if (all.length <= 1) return;
    const labels = [...pastLabels, ...futureLabels];
    while (labels.length < all.length - 1) labels.push('');
    const target = Math.max(0, Math.min(all.length - 1, Math.round(index)));
    const next = all[target];
    set({
      design: next,
      past: all.slice(0, target),
      future: all.slice(target + 1),
      pastLabels: labels.slice(0, target),
      futureLabels: labels.slice(target),
      selection: validSelection(next, get().selection),
    });
  },
  // a new or opened design starts with no overlay on (milestone 140, REPORT.md H3: *Joints* and *Outlines* carried into
  // the next design)
  // (a design opened in the middle of the grow tutorial ends it: that is what the student wants to work on now)
  replaceDesign: (d, needsMaterial = false) => set({ ...(get().tour?.home ? { tour: null } : {}), viewPrefs: { ...get().viewPrefs, joints: false, outlineMode: false }, sculpt: { ...get().sculpt, stage: 'shape', focus: null, dragKind: null, heights: {}, section: null, makeChooserOpen: false, pendingDestination: null, returnSelection: null, faceMode: false, facePick: null, copied: null }, ruler: { pins3d: [], pins2d: [], draft3d: null, draft2d: null }, sketch: null, steps: null, ...(get().tool === 'shapes' || get().tool === 'sketch' || get().tool === 'radius' || get().tool === 'ruler' ? { tool: 'select' as Tool } : {}), design: d, past: [], future: [], pastLabels: [], futureLabels: [], txnBase: null, selection: null, revealSection: null, step: 'shape', sizesFirst: false, guidedSpace: null, guidedNote: null, panelGhost: null, exactBoard: null, edgePick: null, dividerClip: null, boardCopy: null, divideBox: null, pending: null, edit2d: null, sel2d: null, needsMaterial, isolated: null, frameReq: null, planFocus: null, view: get().view === 'solo' ? get().prevView : get().view === 'sketch' ? '3d' : get().view, soloPanel: null, foldT: 1, motionTrial: {}, openJoint: null }),
  select: (s) => {
    // a carton's or sleeve's open base is not drawn: the wall that carries its box settings is selected instead (where
    // boxes are selected first it stands for the whole carton)
    if (s?.kind === 'panel' && !s.ids?.length && (s.alone || !boxesFirst(get()))) {
      const card = boxCardOf(get().design, s.id);
      if (card !== s.id) s = { ...s, id: card };
    }
    const g = get().pending;
    if (g && !(s && ((s.kind === 'detail' && s.ids.every((x) => g.ids.includes(x))) || (s.kind === 'shape' && s.ids.every((x) => g.ids.includes(x))) || (s.kind === 'panel' && g.ids.includes(s.id))))) get().cancelPending();
    const nextSel = validSelection(get().design, s);
    const rev = get().revealSection;
    const clearRev = rev && rev.selKey !== JSON.stringify(nextSel ?? null) ? { revealSection: null } : {};
    const scNow = get().sculpt;
    const fp = scNow.facePick;
    const selShapeIds = nextSel?.kind === 'shape' ? selectedShapeIds(nextSel) : [];
    const clearFp = !!fp && (!fp.shapeId || !selShapeIds.includes(fp.shapeId));
    const clearChooser = scNow.makeChooserOpen && nextSel?.kind === 'shape';
    // the copies let go of: their step is not repeated any more
    const cp = scNow.copied;
    const clearCopied = !!cp && !(selShapeIds.length === cp.step.to.length && cp.step.to.every((x) => selShapeIds.includes(x)));
    const bc = get().boardCopy, held = nextSel?.kind === 'panel' ? (nextSel.ids?.length ? nextSel.ids : [nextSel.id]) : [];
    const letGo = bc && !(held.length === bc.to.length && bc.to.every((x) => held.includes(x))) ? { boardCopy: null } : {};
    // a board just grown from an edge: its height is what comes next
    const grew = get().selection?.kind === 'edge' && nextSel?.kind === 'panel' ? { stageJobs: { ...get().stageJobs, grown: 'size' as const } } : {};
    set({ selection: nextSel, ...letGo, ...grew, ...clearRev, ...(clearFp || clearChooser || clearCopied ? { sculpt: { ...scNow, ...(clearCopied ? { copied: null } : {}), ...(clearFp ? { facePick: null } : {}), ...(clearChooser ? { makeChooserOpen: false, pendingDestination: null } : {}) } } : {}), openJoint: null, panelGhost: null, ...(s?.kind === 'panel' && !s.ids?.length && s.id === get().edgePick?.panelId ? {} : { edgePick: null }), ...(s?.kind === 'edge' ? {} : { spanPick: null }), ...(s?.kind === 'edge' && !(get().selection?.kind === 'edge' && (get().selection as { panelId: string }).panelId === s.panelId && (get().selection as { edge: string }).edge === s.edge) ? { grow: { ...get().grow, span: null, sketch: null, editGhost: false, follow: null, ...growStart(get().design, s.panelId, s.edge, get().grow), ...(get().viewPrefs.mode === 'quick' ? QUICK_GROW : {}) } } : {}), ...(s?.kind === 'panel' && s.id === get().extrude?.baseId ? {} : { extrude: null }), ...(s?.kind === 'panel' && s.id === get().editOutline ? {} : get().viewPrefs.outlineMode && s?.kind === 'panel' && !s.ids?.length && !outlineWhy(get().design, s.id) ? { editOutline: s.id, selVertex: null } : { editOutline: null, selVertex: null }) });
  },
  setTool: (t) => {
    // another tool drops what the last one made and was not confirmed
    if (get().pending) get().cancelPending();
    const act = t === 'circle' || t === 'rect' || t === 'roundrect' ? 'hole' : t === 'text' || t === 'sticker' ? 'text' : null;
    const r = get().ruler;
    const sc = get().sculpt;
    set({
      tool: t,
      motionTrial: {},
      editOutline: null,
      selVertex: null,
      panelGhost: null,
      exactBoard: null,
      edgePick: null,
      divideBox: null,
      ...(sc.makeChooserOpen || (t !== 'select' && (sc.faceMode || sc.facePick))
        ? {
            sculpt: {
              ...sc,
              ...(sc.makeChooserOpen ? { makeChooserOpen: false, pendingDestination: null } : {}),
              ...(t !== 'select' ? { faceMode: false, facePick: null } : {}),
            },
          }
        : {}),
      ...(t !== 'ruler' && (r.draft3d || r.draft2d) ? { ruler: { ...r, draft3d: null, draft2d: null } } : {}),
      ...(act ? { quickLast: { ...get().quickLast, [act]: t } } : {}),
    });
  },
  setShapeOp: (o) => {
    set({ shapeOp: o });
    const g = get().pending;
    if (get().tool === 'svg' && g?.kind === 'shape') {
      get().apply((d) => {
        for (const id of g.ids) {
          const dt = findDetail(d, id)?.detail;
          if (dt?.shape === 'path') updateDetail(d, id, { op: o });
          else if (o === 'score' || o === 'engrave') updateLine(d, id, { type: o === 'engrave' ? 'engrave' : 'crease' });
        }
      });
    }
  },
  chooseShape: (foot, board) => {
    const s = get();
    const f = foot ?? s.shapeFoot;
    // boards are made on the 3D stage; on the cut plan a shape works on a piece, and polygons are drawn in 3D only
    const in3d = s.view === '3d';
    if (!in3d && (f === 'polygon' || f === 'regular' || f === 'line' || f === 'part')) return;
    // opened anew it draws the first board, and from then on works on the boards there are: few designs are built from more
    // than one drawn board (the owner, 26 December 2026). Going from footprint to footprint keeps what is chosen.
    const asBoard = s.tool === 'panel' ? true : s.tool === 'rect' || s.tool === 'roundrect' || s.tool === 'circle' ? false : s.tool === 'polygon' || s.tool === 'part' || s.tool === 'svg' ? s.shapeBoard : !s.design.order.length;
    const b = in3d && (board ?? asBoard);
    set({ shapeFoot: f, shapeNote: null, ...(in3d ? { shapeBoard: b } : {}) });
    const poly = (m: State['polyMode']) => {
      if (get().tool !== 'polygon') get().setTool('polygon');
      if (get().polyMode !== m) set({ polyMode: m });
    };
    if (f === 'line') return poly('line');
    if (f === 'polygon') return poly('click');
    if (f === 'regular') return poly('ngon');
    // milestone 183: a part is put down by a click, on a board or (as a board) on the floor
    if (f === 'part') return get().setTool('part');
    if (f === 'svg') return get().setTool('svg');
    if (b) return f === 'rect' ? get().setTool('panel') : poly(f === 'rounded' ? 'rounded' : 'round');
    get().setTool(f === 'rect' ? 'rect' : f === 'rounded' ? 'roundrect' : 'circle');
  },
  setView: (v) => set({ view: v, ...(v !== '3d' ? drawnBase(get()) : {}), ...(get().viewPrefs.mode === 'guided' ? {} : { step: stepFor(v, get()) }), exactBoard: null, edgePick: null, divideBox: null, ...(get().exactBoard ? { panelGhost: null } : {}), ...(v !== 'sketch' && get().sketch ? { sketch: null } : {}), tool: v !== '3d' && ONLY_3D.has(get().tool) ? 'select' : get().tool, soloPanel: v === 'solo' ? get().soloPanel : null }),
  openSolo: (panelId) => {
    const cur = get().view;
    set({ view: 'solo', soloPanel: panelId, prevView: cur === 'solo' || cur === 'sketch' ? get().prevView : cur, tool: ONLY_3D.has(get().tool) ? 'select' : get().tool });
  },
  closeSolo: () => set({ view: get().prevView, soloPanel: null, edit2d: null, sel2d: null }),
  clickPanel: (id, additive) => {
    // a board added to a whole box: one of its own boards begins a group of boards, another joins its base
    const whole = boxSelected(get());
    const cur = whole && boxHome(get().design, id) === whole ? [] : selectedPanelIds(get().selection);
    if (!additive) return get().select(boardSel(id));
    get().select(panelSel(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  },
  clickShape: (id, additive) => {
    const cur = selectedShapeIds(get().selection);
    if (!additive) return get().select(shapeSel([id]));
    get().select(shapeSel(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  },
  clickDetail: (id, additive) => {
    const cur = selectedDetailIds(get().selection);
    if (!additive) return set({ selection: detailSel([id]) });
    set({ selection: detailSel(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) });
  },
  setLang: (l) => {
    try {
      localStorage.setItem('cutforge.lang', l);
    } catch {
      /* ignore */
    }
    set({ lang: l });
  },
  // a height set here is the student's: the next grow off a taller board starts at it again (U1, T6)
  setGrow: (g) => set({ grow: { ...get().grow, ...g, ...(g.height !== undefined ? { last: g.height } : {}) } }),
  set: (p) =>
    set((prev) => ({
      ...p,
      ...(p.exportOpen || (p.foldT !== undefined && p.foldT < 0.999) || (p.assemble !== undefined && p.assemble !== null)
        ? { motionTrial: {} }
        : {}),
    })),
  setPrefs: (p) => {
    const next = { ...get().viewPrefs, ...p };
    // the joints view and outline mode exclude each other (milestone 101)
    if (p.outlineMode) next.joints = false;
    if (p.joints) next.outlineMode = false;
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    set({ viewPrefs: next, ...(p.joints || p.outlineMode ? drawnBase(get()) : {}) });
    if (p.outlineMode === true) {
      // the mode edits what is selected (or the next board picked) with the Select tool
      const sel = get().selection;
      set({ tool: 'select', editOutline: sel?.kind === 'panel' && !sel.ids?.length && !outlineWhy(get().design, sel.id) ? sel.id : null, selVertex: null });
    } else if (p.outlineMode === false || p.joints) set({ editOutline: null, selVertex: null });
  },
  setBoardPose: (pose) => set({ panelPose: pose }),
  enterBlank: () => {
    const st = get();
    if (st.pending) st.cancelPending();
    set({
      view: '3d',
      prevView: '3d',
      step: 'shape',
      soloPanel: null,
      sketch: null,
      ruler: { pins3d: [], pins2d: [], draft3d: null, draft2d: null },
      tool: 'select',
      selection: null,
      panelGhost: null,
      exactBoard: null,
      edgePick: null,
      dividerClip: null,
      boardCopy: null,
      divideBox: null,
      extrude: null,
      spanPick: null,
      editOutline: null,
      selVertex: null,
      edit2d: null,
      sel2d: null,
      pasting: false,
      steps: null,
      assemble: null,
      openJoint: null,
      sheetCopy: null,
      revealSection: null,
      hoverPart: null,
      litParts: null,
      litPinned: null,
      isolated: null,
      frameReq: null,
      planFocus: null,
      shapeNote: null,
      guidedSpace: null,
      guidedNote: null,
      exportOpen: false,
      openDielineCompare: false,
      optimiseOpen: false,
      drawerOpen: false,
      foldT: 1,
      motionTrial: {},
      viewPrefs: { ...get().viewPrefs, joints: false, outlineMode: false },
      sculpt: { ...get().sculpt, faceMode: false, facePick: null },
    });
  },
  drawFirstBoard: () => {
    const st = get();
    if (st.view !== '3d') st.setView('3d');
    st.setBoardPose('flat');
    // the rectangle with the operator Board: the Board tool, whatever footprint or operator the Shapes tool last had
    get().chooseShape('rect', true);
  },
  setExactBoard: (sz) => {
    if (!sz) {
      if (get().exactBoard) set({ exactBoard: null, panelGhost: null });
      return;
    }
    const st = get();
    if (st.tool !== 'panel' || st.panelPose !== 'flat' || st.view !== '3d') st.drawFirstBoard();
    const w = Math.max(MIN_PANEL, sz.w), h = Math.max(MIN_PANEL, sz.h);
    // centred on the origin, a corner on the grid
    const a = { x: -Math.round(w / 2), y: -Math.round(h / 2) };
    set({ exactBoard: { w, h }, panelGhost: { host: null, face: 1, pose: 'flat', a, b: { x: a.x + w, y: a.y + h }, height: get().standHeight, side: 1, drawing: false } });
  },
  choosePolyTool: (kind) => {
    const cur = get().polyMode;
    const mode = kind === 'polygon' ? (cur === 'ngon' ? 'ngon' : 'click') : kind;
    if (get().tool !== 'polygon') get().setTool('polygon');
    if (cur !== mode) set({ polyMode: mode });
  },
}));

/** A sketch selection with only what still exists in the draft. */
function liveSel(sk: SketchGraph, sel: SkSelection, was?: SketchGraph): SkSelection {
  const live = was && was !== sk ? withAdded(sk, sel, was) : sel;
  const pts = live.pts.filter((p) => sk.pts[p]), segs = live.segs.filter((g) => sk.segs[g]);
  const handle = sel.handle && sk.segs[sel.handle.seg]?.k === 'bez' ? sel.handle : undefined;
  return live === sel && pts.length === sel.pts.length && segs.length === sel.segs.length && handle === sel.handle ? sel : { pts, segs, ...(handle ? { handle } : {}) };
}

/** Connection the grow card will use: the chosen one if this angle allows it. */
/** Smart snapping is off for this drag: Alt is held, or it is turned off in the settings. */
export function noSmartSnap(ev?: { altKey: boolean } | null): boolean {
  return !!ev?.altKey || !useStore.getState().viewPrefs.snap;
}

/**
 * Round to the grid step (mm) from the settings; with grid snapping off (or
 * Alt held during the drag) only to 0.01 mm, so values stay readable.
 */
export function gridSnap(x: number, ev?: { altKey: boolean } | null): number {
  const { grid, gridStep } = useStore.getState().viewPrefs;
  if (ev?.altKey || grid === false) return Math.round(x * 100) / 100;
  const step = gridStep > 0 ? gridStep : 1;
  return Math.round(Math.round(x / step) * step * 1e6) / 1e6;
}

/** The turn step (degrees) from the settings. */
export function turnStep(): number {
  const s = useStore.getState().viewPrefs.turnStep;
  return s > 0 ? s : 15;
}

export function growKind(d: Design, g: GrowOptions, parentId?: string): ConnectionKind {
  // the new panel is made in its parent's material (milestone 36)
  const m = parentId && d.panels[parentId] ? matOf(d, parentId) : d.material;
  const options = connectionsFor(m, fromHinge(g.angle).angle);
  return g.kind && options.includes(g.kind) ? g.kind : (designKind(d, 'base', options, m.kind) ?? options[0]);
}

export function useT() {
  const lang = useStore((s) => s.lang);
  return (key: MsgKey, vars?: Record<string, string | number>) => translate(lang, key, vars);
}

/**
 * The interface's direction. The 3D stage is laid out left to right (its
 * canvas and on-model labels), so cards and bars on it set this themselves.
 * Components that call it re-render with the language through `useT`.
 */
export function uiDir(): 'rtl' | 'ltr' {
  return useStore.getState().lang === 'he' ? 'rtl' : 'ltr';
}

// a printed picture stays selected only while its board is the selection (and it is still there)
useStore.subscribe((s) => {
  if (!s.printSel) return;
  const f = findPrint(s.design, s.printSel);
  if (!f || s.selection?.kind !== 'panel' || s.selection.id !== f.panelId || s.selection.ids?.length) useStore.setState({ printSel: null });
});

/** Select a printed picture (and its board). */
export function selectPrint(id: string | null) {
  const st = useStore.getState();
  if (!id) return void (st.printSel && useStore.setState({ printSel: null }));
  const f = findPrint(st.design, id);
  if (!f) return;
  if (!(st.selection?.kind === 'panel' && st.selection.id === f.panelId && !st.selection.ids?.length) || boxSelected(st)) st.select(boardSel(f.panelId));
  useStore.setState({ printSel: id });
  useStore.getState().requestRevealSection('pictures');
}
