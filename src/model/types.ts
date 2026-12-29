// The authoritative, serializable design model. Everything else (3D meshes,
// cut-plan drawings, validation, packing, export) is derived from this.
// Units: millimetres. 3D world is y-up (ground plane = XZ).
import type { PartSpec } from './parts';
import type { CouplingSpec, MateSpec, MechHelperMeta, MotionSpec, PanelPartMeta } from './motionTypes';

export * from './motionTypes';

export type V3 = [number, number, number];

export type MaterialKind = 'card' | 'corrugated' | 'plywood';
/** How a lid that follows the walls holds at the far wall: on card a tab through a slot, a tuck flap or resting; on plywood resting or a lip inside. */
export type FollowLock = 'tab' | 'tuck' | 'rest' | 'lip';

export type MaterialProfile = {
  id: string;
  kind: MaterialKind;
  /** i18n key for the display name, or a literal name for custom profiles. */
  nameKey: string;
  thickness: number; // measured thickness (mm)
  kerf: number; // laser kerf width (mm)
  /** Machine or setup label used for production compatibility. */
  setup?: string;
  clearance: number; // joint fit clearance (mm)
  /** Calibrated running-fit clearance (mm) for moving mechanisms (slides, bores, pull-tabs); absent falls back to existing defaults. */
  runningClearance?: number;
  /** Extra length a real crease takes up, beyond folding about the middle of the corner (mm, a calibration; 0 by default). Before schema 11: a strip added outside every fold. */
  foldAllowance: number;
  sheetW: number;
  sheetH: number;
  /** Grain/flute direction on the sheet: along sheet x, along y, or none. */
  grain: 'x' | 'y' | 'none';
  /** How tightly it bends (milestone 62, PACKAGING_PLAN.md §6.2); absent: its kind's defaults (`bendDefaults`). */
  bend?: BendLimits;
  /** Volumetric density (g/cm³) for solid mass estimation; absent falls back to `defaultDensity`. */
  density?: number;
  /** Dash lengths of a drawn perforation and cut-crease, [cut, tie] mm (milestone 83); absent: its kind's (`lineDashes`). */
  lines?: { perf: [number, number]; crease: [number, number] };
};

export type MissionRulerReading3D = { dist: number; a: V3; b: V3 };
export type MissionRulerReading2D = { dist: number; a: P2; b: P2 };
export type MissionProgress = {
  id: string;
  version: number;
  /** Persisted math check-in answers, keyed by check id (e.g. 'math'). */
  answers?: Record<string, string>;
  /** Check ids verified correct (e.g. 'math' unlocks masked stats). */
  solved?: string[];
  /** Physical "Fold & Test" self-check completed by the student after folding the real object. */
  foldTested?: boolean;
  /** Recorded ruler readings for ruler-based missions. */
  ruler?: {
    max3d?: number;
    max2d?: number;
    readings3d?: MissionRulerReading3D[];
    readings2d?: MissionRulerReading2D[];
  };
};

/**
 * How tightly a material bends (starting points: calibrate with a test strip).
 * `smoothR`: the smallest radius it bends to on its own; `patternR`: with its
 * kind's pattern (scores, liner scoring, a living hinge); `pitch`: that
 * pattern's line spacing; `k`: the neutral-line factor (developed length =
 * angle × (inner radius + k·t)). Millimetres.
 */
export type BendLimits = { smoothR: number; patternR: number; pitch: number; k: number; /** Plywood living hinges: the shear strain its links may take (milestone 63; absent: 0.016). */ strain?: number };

/** A bend pattern (milestone 63, PACKAGING_PLAN.md §5.1). */
export type PatternId = 'smooth' | 'score' | 'perf' | 'kiss' | 'slits' | 'wave' | 'diamond';
/** How dense a band's pattern is: 1 automatic, less denser (never sparser than it must be). */
export type BendDensity = 1 | 0.75 | 0.5;
/** A band's stored bend choices (milestone 63); absent: automatic. */
export type BendChoice = { pattern?: PatternId | 'auto'; density?: BendDensity };

/**
 * A panel's placement in 3D. `o` is the origin of the panel's local 2D
 * coordinates, `u`/`v` are its unit in-plane axes. The material occupies the
 * slab from the plane towards `side * (u × v)` with the material thickness.
 */
export type Frame = { o: V3; u: V3; v: V3; side: 1 | -1 };

export type DetailShape = 'rect' | 'roundrect' | 'circle' | 'text' | 'path' | 'polygon';
/** add: joins the panel outline; cut: a hole inside, a notch across the edge. */
export type DetailOp = 'add' | 'cut' | 'engrave' | 'score';

/** A detail drawn on a panel, in the panel's local coordinates (centre based). */
export type Detail = {
  id: string;
  shape: DetailShape;
  op: DetailOp;
  cx: number;
  cy: number;
  w: number; // for circles: diameter
  h: number; // for circles: equals w
  r?: number; // corner radius for roundrect
  /** Text shapes: the text stays editable; outlines are derived (see src/text). */
  text?: { value: string; font: string; size: number };
  /** Imported vector shapes and polygons: closed polygons in a unit box (-0.5..0.5), scaled to w × h. */
  path?: { polys: P2[][] };
  /** Cut only: removes material from every panel in its path, along this panel's normal (both ways). */
  through?: boolean;
  /** A through cut only: the boards in its path it leaves whole, by id. */
  spare?: string[];
  /** Milestone 171: a hole to hang the board by (a keyhole: a screw head goes in its round end, the board drops onto the screw's shank in its slot). */
  mount?: 'keyhole';
  /** Polygon shapes drawn as a regular n-gon (kept until a vertex is edited). */
  regular?: { n: number };
  /** Live array: nx × ny copies, dx/dy centre-to-centre spacing (panel coords). Linear = one of nx/ny is 1. */
  array?: DetailArray;
  /** Rotation in degrees (counter-clockwise) about the shape's centre; an array turns as a group about its centre. Missing = 0. */
  rot?: number;
  /** Milestone 104: the shape's outline as an editable graph (its own frame, mm about its centre); `path` keeps the outline it flattens to. */
  sketch?: SketchGraph;
  /** Made in the 2D sketcher: a double-click opens it there again. */
  sketched?: true;
  /**
   * Milestone 183: a part (a gear, a knob, a hole pattern…, `model/parts.ts`): its sizes, from which `path`, `w` and
   * `h` are drawn again whenever they change. Dropped when its outline is edited by hand or its box stretched.
   */
  part?: PartSpec;
  /** Milestone 183: the part this text is the engraved size of (a drill gauge's), drawn again with it. */
  labelOf?: string;
};

/**
 * A picture printed on a board (cut and print): placed like a shape, in the board's own coordinates (centre `cx`,
 * `cy`, `w` × `h` mm, turned `rot`° counter-clockwise), and cut to the outline of the piece it lies on. Its pixels are
 * kept in this browser only (src/io/images.ts, by `image`); the design holds the reference, its file name and pixel
 * size. `face`: which face of the sheet it is printed on, as the cut plan shows the sheet: the face up (`front`,
 * absent) or the face down (`back`, seen through the sheet in the plan, mirrored).
 */
export type Print = { id: string; image: string; name: string; px: [number, number]; cx: number; cy: number; w: number; h: number; rot?: number; face?: 'front' | 'back'; /** Printed on its own board only, cut to that board's outline, not spread over the rest of its piece (a picture dropped on a face in 3D). */ only?: boolean; /** On a dieline folded another way (src/model/carryPrints.ts), never saved: the design's own picture this stands for. */ of?: string; /** There, with `only`: what it is cut to in place of the board's outline (the board's coordinates). */ within?: P2[][] };

export type DetailArray = { nx: number; ny: number; dx: number; dy: number };

/** A wall inserted point: at fraction t along a free edge, pushed `off` mm outward. */
export type WallInsert = { id: string; edge: 'e1' | 'e2' | 'e3'; t: number; off: number; curve?: CurveKind };
/**
 * How the outline passes a point: absent = a corner; 'auto' = a smooth curve
 * through it, tangent to the line between its neighbours, with handles a
 * third of each side's length (src/model/edges.ts). Room for 'bezier'
 * (handles of its own) later.
 */
export type CurveKind = 'auto' | 'round';
/**
 * A sketch point (a polygon vertex) and how the outline passes it. 'round'
 * (milestone 62): a tangent circular arc of radius `r` replaces the corner
 * (clamped so the arcs on an edge never overlap).
 */
export type SketchPt = P2 & { curve?: CurveKind; r?: number };
/**
 * A round base (milestone 62, PACKAGING_PLAN.md §6.2): a circle, a four-centre
 * oval (end radius `rEnd`) or a stadium filling the panel's w × h. Its points
 * are made from it (`roundPts`), so its card edits sizes, not points.
 */
export type RoundShape = {
  shape: 'circle' | 'oval' | 'stadium';
  rEnd?: number;
  /**
   * Milestone 65: a seam flat, a chord `w` mm wide where the outline's outward
   * normal points at `at` (radians), so a wall can stand there and its strip
   * start and close on a flat place. Added when a circle or oval is walled.
   */
  seam?: { at: number; w: number };
  /**
   * PLYWOOD_ENGINE_PLAN.md 4d(i): a second seam flat across from the first, so a wall too long for the sheet stands on
   * two flats and is keyed at each, in two strips. Absent: one flat, as before.
   */
  seamB?: { at: number; w: number };
};
export type WallCorner = 'tl' | 'tr' | 'bl' | 'br';
export type WallSketch = {
  kind: 'wall';
  /** Free-corner offsets; the bottom corners move only along the attached edge (dx). */
  corners?: Partial<Record<WallCorner, { dx: number; dy: number; curve?: CurveKind }>>;
  inserts?: WallInsert[];
  /**
   * Milestone 46: the wall whose top outline this one follows (a parallel wall
   * facing it), projected through 3D; its top corners and top-edge points are
   * derived from it (src/model/match.ts).
   */
  match?: string;
};
/**
 * Layer 1 of a panel's outline (POLYGONS_AND_CUTS.md §3). Root panels are
 * free polygons (edge i runs pts[i] → pts[i+1], CCW, named edgeIds[i]);
 * grown panels are a parametric w × h rectangle with corner offsets and
 * inserted points on their free edges.
 */
export type Sketch = { kind: 'poly'; pts: SketchPt[]; edgeIds: string[]; round?: RoundShape } | WallSketch;

export type Panel = {
  id: string;
  name: string;
  /** Bounding size of the sketch, in local coordinates from (0,0). A grown panel's w comes from its parent edge. */
  w: number;
  h: number;
  sketch: Sketch;
  frame: Frame;
  details: Detail[];
  /** The sketch a board was drawn with (a face's sketch finished as a board), in its own coordinates: opened again by *Edit sketch*. Left aside once the outline is changed some other way. */
  drawn?: SketchGraph;
  /** Pictures printed on the board (cut and print), drawn over its face; never part of what is cut (src/model/prints.ts). */
  prints?: Print[];
  /** Tray walls on edges that a cut removed, kept (with their shapes) until the edge returns. */
  broken?: boolean;
  /** A tray wall with its own height instead of the tray's. */
  customHeight?: boolean;
  /** Fold-over (double-wall) reinforcement on free edges (card and corrugated). */
  foldOvers?: FoldOver[];
  /** Milestone 67: plain flaps on free edges (card and corrugated): a scored lip, `len` mm, tapered at its ends. */
  edgeFlaps?: EdgeFlap[];
  /** Lines drawn on the board (milestone 83, LIDS_LINES_PROJECTS_PLAN.md Part B): open, in its local coordinates. */
  lines?: BoardLine[];
  /** A one-board lid of a box (milestone 79): its box's tray and its kind. A *Flat* lid rests on the walls' tops, held by their tabs through its slots; a *Drop-in* lid (milestone 80) lies inside the walls on the dividers. */
  lidOf?: { tray: string; kind: 'flat' | 'dropin' | 'plug' | 'brim'; /** Padlock hasps through a Flat lid (milestone 82): how many along the front, and the hole (mm). */ hasps?: { n: 1 | 2 | 3; hole: number } };
  /**
   * Derived (re-made by `solve`): how far a wall reaches past the start/end of
   * its parent edge, to close an inside corner of a tray.
   */
  ext?: { s: number; e: number; /** G2: the reach is a slotted corner's (`Tray.slotCorners`), crossed in half-laps. */ slot?: true };
  /**
   * Derived (with `ext`): the ends of a wall at a rigid outside corner (`Tray.outsideCorners`), each with how far of its
   * `ext` reaches past the corner (0 at an acute corner, where the wall's end is only left untrimmed). Its joint there is
   * fitted where the corner is, the reach back from the wall's end.
   */
  reach?: { s?: number; e?: number };
  /**
   * Derived (re-made by `solve`): a wall whose neighbour, or itself, is turned off square (`Connection.slant`): how far
   * its two sides move out so that they end on the line where the two walls' outer faces meet, at its foot and its top
   * (`s` its start, `e` its end; less than 0 is in).
   */
  mitre?: { s: [number, number]; e: [number, number]; /** A wall hinged on pins (`pinJoint.ts`): how far its foot ends short of its parent. */ foot?: number };
  /** Derived (re-made by `solve`): what pin hinges take out of the board, what they then add to it, and the holes for the pins, in its own coordinates (`cutPinJoints`). */
  hinge?: { cuts: P2[][]; adds: P2[][]; holes: P2[][] };
  /**
   * The board's own material (a profile id: one of `Design.materials`, or a
   * built-in one). Absent: the working material (`Design.material`).
   */
  material?: string;
  /** Placed on the floor or a face of another panel (milestone 28): its frame follows the host. Absent: a floor panel or a grown panel, as before. */
  place?: PanelPlace;
  /** A guide (milestone 28), on the root of a net: drawn and snapped to, never cut or joined. Grown panels inherit it. */
  construction?: true;
  /**
   * A divider (milestone 44): a standing board on its base (`place`) drawn as
   * a line. Its ends are found on every solve (src/model/dividers.ts), so
   * `place.x/y` and `w` are derived; this record is what the student drew.
   */
  divider?: DividerRec;
  /** Milestone 123 (SHAPES_TO_DIELINES_PLAN.md §4.3): a free board made from a face of a shape (`FaceKey`). Absent: a hand-made board. */
  src?: { face: string };
  /**
   * A face of any outline made a lid (ONE_FRAME_PLAN.md U3 item 3): the made boards round it that it closes on, its
   * hinge's board apart. It is a hinged flap with no closure of its own, so these are the walls it covers.
   */
  restsOn?: string[];
  /**
   * Milestone 177 (BOXES_PLYWOOD_PLAN.md E6): stacking edges on an upright board. Feet reach `h` mm below its bottom
   * edge (local y = 0) at each end, `w` mm along it and `inset` mm in from the end, their inner flanks at 60°; a tongue
   * rises over the middle of its top edge (local y = the board's `h`) that fits between the feet of the same board on a
   * box like it standing on top, `play` mm clear of them. Both are added after the joints (src/model/stack.ts): a
   * joint's notch above a foot becomes a slot it closes. Absent: none.
   */
  stack?: PanelStack;
  /**
   * A fruit tray's stacking tab (the owner's list, FEFCO 0435, 0436; after pacxio's `tray_stack.py`): the middle of this
   * wall's top edge carried up `h` mm, `w` wide, standing straight up as the wall does; a fold-over on that edge is
   * notched round it, and the base under the wall has a hole at its crease that takes the tab of the tray below
   * (src/model/stackTab.ts). Absent: none.
   */
  stackTab?: { w: number; h: number };
  /**
   * Milestone 176 (BOXES_PLYWOOD_PLAN.md E5): this board is a box's lid hinged on pins (src/model/pinHinge.ts). It
   * lies on the walls' tops; knuckle boards on its top face and on the back wall's outer face interleave along the
   * hinge line, a pin (a dowel or a wire, `pin` mm across) through them all. Its place and its knuckles' follow the
   * box on every solve. Absent: none.
   */
  pinLid?: PinLid;
  /** PLYWOOD_ENGINE_PLAN.md 4c: a rim ring lying on the walls' tops of this tray (a bent-wall box's), held by their tabs and the bends' top tabs. */
  topRing?: { tray: string };
  /**
   * A lid that follows the walls (the owner, 5 December 2026; src/model/followLid.ts): this board is the first of a
   * chain folded off a box wall's top edge, lying on the tops of the walls beside it. How it locks at the far wall,
   * its lip (the last board, when it has one), how far its hinge wall was raised so it lies on the walls, and the slot
   * its tab goes into. Taking the lid off (`setBoxLid`) lowers the wall and closes the slot again.
   */
  followLid?: { tray: string; lock: FollowLock; lip?: string; raised?: number; /** Tab and slot: the slot cut in the far wall. */ slot?: { wall: string; detail: string } };
  /** The integrated hinge (6 December 2026): a disc turning in a side wall's knuckle, the lid tray's id and which side. */
  disc?: { lid: string; side: 'left' | 'right' };
  /** Milestone 176: a knuckle of a pin hinge: the lid it hinges, whether it stands on the lid or on the back wall, and which one it is (from the left). */
  knuckle?: PanelKnuckle;
  /**
   * Milestone 179 (BOXES_PLYWOOD_PLAN.md §3.3): a board of a cleat to hang the thing on a wall by (`hangByCleat`):
   * `item`, glued on the thing's back (its hook and stand-off); `wall`, the matching board screwed to the wall. The
   * record reads the thing without them, and that it hangs. Absent: none.
   */
  cleat?: 'item' | 'wall';
  /**
   * Milestone 184 (BOXES_PLYWOOD_PLAN.md §3.8): a board that fits a box out as an enclosure: `block`, a corner block a
   * top is screwed onto; `front`, a rack's front panel with its ears, glued on the front wall; `rail`, a Eurorack rail
   * the modules are screwed to. The record reads the box without them. Absent: none.
   */
  fitting?: 'block' | 'front' | 'rail';
  /**
   * Milestone 184 (E9): a board larger than its sheet is cut across into pieces that fit, joined by puzzle keys
   * (`keySplit.ts`, worked out in the cut, not stored). The student asks for it (the export check's *Split with keys*).
   * Absent: a board too big is reported, as before.
   */
  keyed?: true;
  /** Preserved parametric part spec + center on boards created by `addPartBoard` (M0). */
  part?: PanelPartMeta;
  /** Persistent cross-board alignment/assembly mate anchored to another board (M0). */
  mate?: MateSpec;
  /** Ownership metadata for generated mechanism helper pieces (M0/M1). */
  mechHelper?: MechHelperMeta;
  /** Parametric cellular grid pattern (cut, engrave, or score) filling the panel inside its frame. */
  cellGrid?: PanelCellGrid;
};

export type CellGridShape = 'hexagon' | 'square' | 'triangle' | 'circle' | 'polygon' | 'voronoi';
export type CellGridClip = 'free' | 'whole' | 'snap';
export type CellGridOp = 'cut' | 'engrave' | 'score';

export type PanelCellGrid = {
  op: CellGridOp;
  shape: CellGridShape;
  /** Inscribed cell diameter (mm). */
  size: number;
  /** Rib / wall thickness between adjacent cells (mm). */
  web: number;
  /** Solid perimeter frame kept intact inward from the panel outline (mm). */
  border: number;
  /** Pattern rotation in degrees (counter-clockwise). */
  angle: number;
  /** Boundary cell handling: trim to frame ('free'), whole cells only ('whole'), or trim dropping small edge slivers ('snap'). */
  clip: CellGridClip;
  /** Side count for 'polygon' (3..12, default 8). */
  sides?: number;
  /** Voronoi irregularity factor (0..1, default 0.5). */
  irregularity?: number;
  /** Deterministic seed for Voronoi (1..999999, default 1). */
  seed?: number;
  /** Pattern origin offset from panel/frame centre (mm) for cross-panel alignment. */
  anchor?: P2;
};

/** A board's stacking edges (milestone 177): see `Panel.stack`. */
export type PanelStack = {
  h: number;
  w: number;
  inset: number;
  play: number;
  /** PLYWOOD_ENGINE_PLAN.md G5: the feet's inner flanks a quarter round (and the tongue's shoulders hollowed to take them); absent: sloped, as before. */
  shape?: 'steps';
  /** G5: no tongue on this board (a front scooped down in the middle); absent: a tongue, as before. */
  tongue?: false;
};
/** A lid hinged on pins (milestone 176): see `Panel.pinLid`. `knuckles` per hinge (odd: the outer ones on the wall), `play` between knuckles along the pin (mm), `open` the angle it rests at (degrees). */
export type PinLid = {
  tray: string; pin: number; knuckles: number; play: number; open: number;
  /** PLYWOOD_ENGINE_PLAN.md G1: hinged on the front wall (e0) instead of the back (e2), one of two lids meeting over a divider. */
  edge?: 'front';
  /** How far the lid reaches from its hinge's wall (mm, its outside); the whole depth when absent. */
  span?: number;
  /** An ear hinge (29 December 2026, src/model/earHinge.ts): `pin` mm wide pins cut on the lid, turning in ears on the side walls, no knuckles. */
  style?: 'ears';
};
/** A pin hinge's knuckle (milestone 176): see `Panel.knuckle`. */
export type PanelKnuckle = { lid: string; on: 'lid' | 'wall'; k: number };

/**
 * A divider as drawn, in its base's local coordinates: a point on its
 * mid-plane, its direction (degrees), and how far the drawn line reached each
 * way from that point (mm, `reach[0]` ≤ 0 ≤ `reach[1]`). Each end runs to the
 * first board beyond its reach; dividers it passes on the way are crossed.
 */
/**
 * A divider drawn on its base: its anchor, its direction and how far it may reach each way (to tell which boards it
 * crosses and which it ends on). `stop`: an end that stops short, free, this far from the anchor (back along its line,
 * then on), before the board it would end on (7 December 2026: one ended short of a flap that comes down beside it).
 */
export type DividerRec = { at: P2; rot: number; reach: [number, number]; stop?: [number | null, number | null] };

/**
 * Where a placed panel sits (milestone 28). `host` null is the floor. `x`, `y`
 * and `rot` (degrees) are in the host's local coordinates (the floor's: x along
 * world X, y along world −Z). Flat: the panel's origin and its u axis turned
 * by `rot`. Standing: the start of its bottom line and the line's direction;
 * its height is the panel's `h`, and `side` says which side of the line the
 * material is on. `face` is the host's face it is on (1: its material side,
 * −1: its plane).
 */
/** A line type (milestone 83): a slit, a fold or decorative score, a tear line, a fold for board a score barely marks, a reference never cut. */
export type LineType = 'cut' | 'crease' | 'perf' | 'cutcrease' | 'guide' | 'engrave';
/** A drawn line on a board, in the board's local coordinates. `bulge` bows the segment that starts at a point into an arc (DXF's bulge: tan of a quarter of the turn). */
export type BoardLine = { id: string; pts: (P2 & { bulge?: number })[]; type: LineType; group?: string; /** Milestone 183: a cut that cuts the board into pieces on purpose (a puzzle's). */ pieces?: true; /** A perforation's own [cut, tie] mm (a carton's tear strip); absent: the material's (`lineDashes`). */ dash?: [number, number] };

/** A size of a design (milestone 88): its box's width, depth and height, or a template's parameters. */
export type BoxSize = { id: string; name: string; w?: number; d?: number; h?: number; params?: Record<string, number | string> };

export type PanelPlace = {
  host: string | null;
  face: 1 | -1;
  x: number;
  y: number;
  rot: number;
  pose: 'flat' | 'standing';
  side?: 1 | -1;
  /** Degrees about the host-plane axis across its line: one end lifted, the board pivoting on the other (src/model/turn.ts). Missing = 0. */
  roll?: number;
  /** Degrees about its own line after the roll: a standing board leans, a flat one lifts its back (+) or front (−). Missing = 0. */
  tilt?: number;
};

/**
 * Fold-over on a free edge: a rim strip and a liner folded onto the wall's
 * inner face, glued or locked with tabs through slots in the base.
 */
export type FoldOver = {
  id: string;
  edge: string;
  /** null = the liner runs down to the base; a number = a partial hem (mm, at most 0.45 h). */
  depth: number | null;
  lock: 'glue' | 'tabs';
  /** Lock tab count (null = automatic: two when they fit, else one). */
  locks: number | null;
  /** Tab reach past the liner's end (null = t + max(4, 1.5t)). */
  lockDepth: number | null;
  /**
   * Ears on the liner's two ends (mm deep; absent: none), after pacxio's 0425 `inner_ears`: where the wall meets a
   * folded-over neighbour, each folds square into that neighbour's pocket, behind its liner.
   */
  ears?: number;
};

/** An edge of a panel by key (see src/model/edges.ts); 'face' means the panel's face. */
export type EdgeRef = { panelId: string; edge: string };

export type ConnectionKind =
  | 'finger' // complementary fingers on two meeting edges (plywood, 90°)
  | 'tabslot' // tabs on one edge through slots in the other panel (90°, incl. angled slots in side walls)
  | 'slide' // edge stops short of the other panel's face by the fit clearance (no slots)
  | 'fold' // panels stay one piece, joined by a score line
  | 'glue' // glue flap on one panel's edge, folded onto the other panel's face
  | 'lock' // a glue flap whose tongues push through slits in the other panel: no glue (milestone 68)
  | 'gusset' // a tray corner left uncut: the square between two folded walls, creased across its diagonal, folded flat against one of them (milestone 154)
  | 'halflap' // crossing panels with half-depth slots
  | 'lean' // angled panel resting on its parent, held by side walls (plywood; corrugated of 3 mm or more since milestone 163)
  | 'key' // two boards end to end, held by a puzzle key cut across the seam (milestone 64)
  | 'closure' // how a lid closes the box it seals: its lip, dust flaps, locks (milestone 67; derived from `Design.closures`)
  | 'pins' // a pin hinge: the grown board swings on pins of its own in the walls beside it (plywood, 25 December 2026)
  | 'laminate' // two boards face to face, glued over the area they share: nothing cut (milestone 173, E1)
  | 'butt'; // edge to edge, no joint

/**
 * A connection owns the relationship between two panels and regenerates
 * both sides together.
 *
 * Grown connections (`grown: true`) attach a child to a parent edge: `a` is the
 * parent edge, `b` the child's edge 0 (same direction), and the child's frame
 * is derived from it. Other connections join existing panels (closing seams,
 * divider ends, half-laps): `a` is the edge that carries the joint features
 * (fingers: the earlier panel, which owns the corners), `b` the other panel's
 * edge or face (edge -1).
 */
export type Connection = {
  id: string;
  kind: ConnectionKind;
  a: EdgeRef;
  b: EdgeRef;
  grown: boolean;
  /** Grown only: angle between child and parent panel, degrees (see DECISIONS.md). */
  angle: number;
  /** Grown only: which face of the parent the child rises from. */
  dir: 'up' | 'down';
  /** Grown only: distance the child stands in from the parent edge (mm), e.g. dividers and tab-and-slot walls. */
  offset: number;
  /**
   * Grown only: the part of the parent edge the child stands on, [s0, s1] in mm
   * from the edge (piece)'s start. Absent: the whole edge. Tray walls ignore it.
   */
  span?: [number, number];
  /** Requested finger count (odd, >=3). null = automatic from target width. */
  fingers: number | null;
  /** Requested tab count. null = automatic. */
  tabs: number | null;
  /** Requested width of its tabs (mm), as near as fits (29 December 2026). Absent: its box's (`Tray.tabWidth`), else shared out along the edge. */
  tabWidth?: number;
  /** Glue flap width (mm). null = automatic from material. */
  flap: number | null;
  /** Fold direction seen from the material side of the parent. */
  foldDir: 'valley' | 'mountain';
  /** How a crease is cut (milestone 85): a score, a perforation, or a cut-crease for board a score barely marks. Absent: automatic, a score, or a perforation where it folds away from the scored face (a lid's rims) and the design's `backFold` perforates those. */
  crease?: 'score' | 'perf' | 'cutcrease';
  /**
   * The joint the student (or the template) asked for. When the angle or
   * material rules it out, `kind` falls back to the default, and it returns
   * to `pref` as soon as that is allowed again. Missing = `kind`.
   */
  pref?: ConnectionKind;
  /**
   * Closing seams are kept automatically (removed when the panels stop meeting,
   * re-made when they meet) unless this is `false`: joined or changed by hand.
   */
  auto?: boolean;
  /** Last valid derived geometry, kept when the panels stop meeting (see `broken`). */
  geom?: ConnGeom;
  /** True when the joined edges no longer meet; `geom` is the last valid result. */
  broken?: boolean;
  /** Made by a tray's reconciliation (wall-to-base or corner seam). */
  trayId?: string;
  /** Broken because the panels still meet but too briefly for the joint (a cut took the contact). */
  thin?: boolean;
  /**
   * A glued corner's flap on the receiver's outside (the owner's list, after pacxio's `corner_side: out`; FEFCO 0873,
   * 0307): the owner runs on to the receiver's outer face, the receiver is cut back to the owner's inner face, and the
   * flap wraps round the corner onto it. Absent: inside, the owner cut back to the receiver's inner face.
   */
  flapOut?: boolean;
  /**
   * The glue flap's ends: nearly square (true), cut back at 45° (false). Absent: square where nothing is in the way, on a
   * design with `strongFlaps`; cut back on any other. *Stronger* sets it on an optimised dieline (OPTIMISE_PLAN.md §6).
   */
  flapSquare?: boolean;
  /** Which of a square flap's ends are square, two for each flap of the joint (absent: all). Only while they are worked out (`strongFlaps`), never saved. */
  flapEnds?: boolean[];
  /**
   * Tab-and-slot: tabs flush with the receiver's far face (default), or long
   * enough to pass through and fold under (`lockDepth` mm past the far face,
   * null = max(4, 1.5t)), with a score where they leave the slot; or
   * self-locking (`snap`: through, with barbs that catch behind the far face
   * and a slit so the tab flexes); or held with bolts in captive nuts (`bolt`:
   * flush tabs, a T-slot for an M3 nut in the tab panel between tabs, a hole
   * in the other panel).
   */
  tabLen?: TabLock;
  lockDepth?: number | null;
  /**
   * A fold's inner bend radius (milestone 63, mm): a band of material that
   * curves round instead of a crease. Absent: a crease (card and corrugated),
   * or the material's pattern radius on plywood (a living hinge).
   */
  radius?: number;
  /** A band's bend pattern and density (milestone 63). Absent: automatic. */
  bend?: BendChoice;
  /**
   * Derived (milestone 35): a tray corner made a fold so a wall lies flat
   * beside its neighbour (`kind` 'fold' on a closing seam); the panel that
   * folds off the other one.
   */
  hingeOf?: string;
  /**
   * Milestone 64: the join round a tray's rounded corner, from the wall before
   * it (`a`, its edge e1) to the wall after it (`b`, its edge e3). The curve is
   * a band carried by the wall before: one piece with the next wall (`fold`),
   * glued to it with a lip (`glue`), keyed into it (`key`), or plain (`butt`).
   */
  wing?: true;
  /** Milestone 67: a lid's closure (derived while it seals its box): the walls it covers, whose joints with the lid it replaces. */
  covers?: string[];
  /**
   * Milestone 69: the student's choice for a fold: cut the net here (the two
   * parts join with the joint a wall cut as its own piece gets) or never cut it.
   * Absent: the app cuts it only when the net does not fit its sheet.
   */
  cut?: 'cut' | 'keep';
  /** Milestone 69: the app cut the net at this fold so it fits its sheet (kept until it is no longer needed). */
  autoCut?: true;
  /** Derived (milestone 69): this fold is cut; the parts join by `kind`. */
  split?: true;
  /** Derived (milestone 70): a divider's end on a tray corner's band (that corner's wing connection id); `b` is the wall carrying the band. */
  bandEnd?: string;
  /**
   * Milestone 123 (SHAPES_TO_DIELINES_PLAN.md §4.3): a seam of a made model, between two free
   * boards whose edges meet along a line, at any angle from 5° to 355°. A seam fold is kind
   * 'fold' with `hingeOf` its child (the board laid flat off the other in the net); a cut seam
   * is 'glue' or 'lock' (`a` carries the flap). Its kind is set by whoever made it and is never
   * re-fitted by `solve`. Absent: an ordinary joint.
   */
  seam?: true;
  /** Milestone 124: a seam flap's taper, how far it narrows at each end along its edge (mm). Absent: its depth (45°). */
  flapTaper?: number;
  /**
   * Its taper at the edge's far end (sized for the corner of the board it is glued to there). Stored by
   * every Make since flaps were sized for their receiver; with it, each end may narrow by up to 0.45 of
   * the seam instead of a third. Absent: `flapTaper`, a third at most (older designs keep their flaps).
   */
  flapTaperB?: number;
  /**
   * Milestone 191: how far in from each end of its edge a seam flap starts (mm; at `flapTaper`'s end and
   * `flapTaperB`'s), so a tooth stands clear of a narrow wedge at a corner (a cap hanging off a strip of
   * facets) instead of narrowing into it. Absent: 0, the flap starts at the corner.
   */
  flapInset?: number;
  flapInsetB?: number;
  /** Milestone 125: why the chooser picked this joint (an i18n key), shown on the joint card. */
  why?: string;
  /** Milestone 125: the student picked this joint's kind; a change of material keeps it. */
  picked?: true;
  /**
   * A grown board turned by hand (the owner, 25 December 2026): off square, plywood joins at the parent's edge as a corner
   * of that angle does in Build from boards, and it and the walls beside it are cut to the line where they meet. Absent
   * (a design made before, a template's leaning board): held in slots or glued, as it was.
   */
  slant?: true;
  /** A pin hinge (`kind` 'pins'): the board sunk between its side walls (absent, or `in`), or over them, its pins in ears (`out`). */
  pinSide?: 'in' | 'out';
  /** Milestone 123: the edge of the face graph this seam was made from (`EdgeKey`). */
  src?: string;
};

/** How tab-and-slot tabs hold: flush, through and folded under, self-locking barbs, or bolts in captive nuts. */
export type TabLock = 'flush' | 'through' | 'snap' | 'bolt';

export type Notch = { s0: number; s1: number; depth: number };
export type P2 = { x: number; y: number };

/**
 * A glue flap as folded in 3D: polygon in the receiving panel's local coords,
 * slab z range there. For the fold view it also records the panel it belongs
 * to (`owner`, where it is cut), the line it turns about (`hinge`: two points in
 * the owner's local coords, z into the material) and the turn (degrees, right
 * hand about hinge[0] → hinge[1]) from lying flat beside the owner, as in the
 * cut net, to where it is folded. Older files without them draw it on the
 * receiver.
 */
/**
 * A flap's shape (milestone 112): plain (milestone 67's lip), a tuck, a dust flap, a glue flap or a hang tab; L12: a
 * lens, the piece beyond a crease along an arc (`arcFold.ts`): its crease bulges into the board by `sag`, its outer
 * edge out by `sag`, across the whole edge. Made by a structure (the pillow pack), not offered by hand.
 */
export type FlapShape = 'plain' | 'tuck' | 'dust' | 'glue' | 'hang' | 'lens';
/**
 * A flap on a free edge (milestone 67; shaped in 112). Only `id`, `edge` and
 * `len` are stored for a plain flap made by hand; every other field, when
 * absent, takes its shape's default (`FLAP_DEFAULTS`).
 */
export type EdgeFlap = {
  id: string; edge: string; len: number;
  shape?: FlapShape;
  /** Slope of its two ends (degrees from square, at the edge's start and end). */
  taper?: [number, number];
  /** How far in from the edge's two ends it starts (mm). */
  inset?: [number, number];
  /** Radius of its two far corners (mm). */
  r?: number;
  /** How far it is folded in the model (degrees; 0: flat beside its board). */
  angle?: number;
  /** Folded towards the board's material side (`in`) or away from it (`out`: creased too, or perforated by the design's `backFold`). */
  dir?: 'in' | 'out';
  /** A hang tab's hole. */
  hole?: 'round' | 'euro';
  /** L12, a lens flap: how far its arc crease goes into the board at the middle, and its outer edge out (mm; absent: `len`). */
  sag?: number;
  /** L13, a lens flap: a thumb notch dipping into the middle of its outer edge, this radius (mm; after dielinegenerator's pillow). */
  notch?: number;
  /** Milestone 161: its length follows its board (re-worked out by `solve` from its shape's starting length) until one is set. */
  auto?: true;
};

export type Flap3d = { panelId: string; poly: P2[]; z0: number; z1: number; owner?: string; hinge?: [V3, V3]; angle?: number; /** Milestone 148: the end of a tube this flap closes (a carton's end flaps), for the pictures' poses. */ endOf?: 'top' | 'bottom'; /** The folded slab's own plane, when it is not `panelId`'s (a divider's flap folded against a band, milestone 74); it still moves with `panelId`. */ frame?: Frame; /** The board whose plane and coordinates `frame` is, when it is one (a dust flap under its lid, milestone 76). */ planeOf?: string; /** A closure's flap (a lid's lip, a side wall's dust flap) that stands open on the stage while this lid is shown open (milestone 160). */ opensWith?: string };

/** Geometry a connection contributes to its panels (all in panel-local mm). */
export type ConnGeom = {
  /** Edge profile changes: positive depth cuts back, negative protrudes. */
  edges: { panelId: string; edge: string; notches: Notch[] }[];
  /** Interior cut-outs (slots). */
  holes: { panelId: string; poly: P2[] }[];
  /** Extra material joined to a panel outline (glue flaps; `flat`: in the panel's own plane in 3D too, e.g. a locking tab's barbs). */
  adds: { panelId: string; poly: P2[]; flat?: boolean; /** Drawn in 3D as a band (a rounded corner's strip), not as a slab or a flap. */ band?: boolean }[];
  /** Score lines (flap folds). `toward`: the flap folds towards the panel's material side (1) or away from it (-1); absent: not known (a score that only marks). */
  scores: { panelId: string; a: P2; b: P2; toward?: 1 | -1 }[];
  /** Glue flaps folded in 3D: polygon in the receiving panel's local coords, slab z range there. */
  flaps3d: Flap3d[];
  /** The app made the flap's ends square (`strongFlaps`): all of them, or those with room. */
  square?: 'all' | 'some';
  /** Where glue goes on a part that is not a glue flap of its own (milestone C3: a crash-lock bottom's glue triangles), named on the cut plan. */
  glueAt?: { panelId: string; at: P2 }[];
  /**
   * A divider's joint laid out with less than its kind asks for (DIVIDER_JOINTS_PLAN.md): `endsOnly`, a crossed
   * divider's foot left unglued (its ends are glued, the slots hold it); `noRoom`, no room beside it for a flap or a
   * tab; `cornerFlap`, its end stands on a tray's corner flap (no tabs through it).
   */
  dividerNote?: 'endsOnly' | 'noRoom' | 'cornerFlap';
  /** Material a joint removes from a panel's outline (layer 7), e.g. a sliver past a corner joint. */
  cuts?: { panelId: string; poly: P2[] }[];
  /** A bottom of flaps that carries what its base has cut in it (`Tray.net.through`): each flap flat on its wall (`poly`) and folded on the base (`on`), corner for corner. */
  floor?: { panelId: string; base: string; poly: P2[]; on: P2[] }[];
  /** Bolts in captive nuts the joint uses (each a screw and a nut to buy). */
  bolts?: number;
  /** Open cut lines (milestone 63: a bend's perforations and living-hinge slits), on the CUT layer. */
  lines?: { panelId: string; a: P2; b: P2 }[];
  /**
   * Slots that go on through the receiver's fold-over liner (its tabs pass through both layers, 5 December 2026):
   * in the receiver's coordinates, as folded; the fold-over puts them on the flat liner (foldover.ts). Also in `holes`.
   */
  throughLiner?: { panelId: string; poly: P2[] }[];
  /** Open cut lines (a slit lock's slits) that go on through the receiver's liner, likewise. Also in `lines`. */
  linesOnLiner?: { panelId: string; a: P2; b: P2 }[];
  /** Cut paths of a bend pattern (milestone 66: wave slits, open; diamonds, closed), on the CUT layer; never part of the board's outline or its slots. */
  cutPaths?: { panelId: string; pts: P2[]; closed: boolean }[];
};

/** `sheet` counts the sheets of the copy's own material; `mat` is that material's id (absent: the working material). */
/**
 * `rot` 180 and 270 (milestone 69): nested pieces turned half round (allowed
 * whatever the grain) or a quarter the other way. `nested`: placed by the
 * nester, for a piece of this size and outline `o` (its area, length and centre; kept while the piece keeps them).
 */
export type SheetPlacement = { sheet: number; x: number; y: number; rot: 0 | 90 | 180 | 270; manual: boolean; mat?: string; nested?: { w: number; h: number; o?: number[] } };

/** A leftover chosen for a design to be cut from (NESTING_PLAN.md N6): its board (`boardOf`) and size as it lies, its grain the way the board's runs. */
export type SheetLeftover = { id: string; board: string; w: number; h: number };

export type PieceSettings = { quantity: number };

/** An object resting in a box (milestone 40): which one, how many, where on the base (base-local centre), its own size for a custom one. */
export type Content = { id: string; object: string; baseId: string; x: number; y: number; count?: number; w?: number; d?: number; h?: number };

export type Design = {
  schemaVersion: number;
  id: string;
  name: string;
  /** The working material: boards without their own material use it. */
  material: MaterialProfile;
  /** Other materials boards use (`Panel.material`), by profile id; absent when every board uses the working material. */
  materials?: Record<string, MaterialProfile>;
  panels: Record<string, Panel>;
  /** Display/creation order of panels. */
  order: string[];
  connections: Record<string, Connection>;
  pieces: Record<string, PieceSettings>;
  /** Sheet placements keyed by `${pieceKey}#${copyIndex}`. */
  placements: Record<string, SheetPlacement>;
  sheetSpacing: number;
  sheetMargin: number;
  /** Let the packer turn pieces 90° against the grain/flute direction. */
  allowRotate?: boolean;
  /** Glue flaps are strong: square ends where nothing is in the way (`strongFlaps.ts`). New designs have it; one saved before has its flaps as they were. */
  strongFlaps?: boolean;
  /** Leftovers its pieces are laid on before whole sheets (NESTING_PLAN.md N6); absent: whole sheets only. */
  leftovers?: SheetLeftover[];
  /**
   * Milestone 69: when a net is cut into pieces: only when it does not fit its
   * sheet (absent, the default), also where the student applies *Save
   * material*'s plan, or never.
   */
  split?: 'must' | 'save' | 'never';
  /** Panel pairs ("idA|idB", sorted) the student unjoined: never connected automatically again. */
  noAutoSeams?: string[];
  /**
   * How a fold left automatic is cut where it bends away from the scored face (the Cut plan's choice, owner 19
   * December 2026): scored too, or perforated. Absent: scored, on every board (owner, 22 December 2026: perforated folds
   * are too fragile). A fold's own `crease` wins over it. Cleared when the board changes.
   */
  backFold?: 'score' | 'perf';
  /** Trays: bases extruded into walls on every edge (see src/model/trays.ts). */
  trays: Record<string, Tray>;
  /** The template this design was generated from, with its parameters. */
  template?: { id: string; version: number; params: Record<string, number | string> };
  /** How a box's sizes are stated (milestone 93): outside (absent), inside, or crease to crease. Stored geometry stays outside sizes; a change of board keeps the size so stated. */
  sizeAs?: 'inside' | 'crease';
  /** Sizes of the design (milestone 88): each the master with these numbers applied, worked out on demand, never stored. */
  sizes?: BoxSize[];
  /** The mission this design was started from (milestone 40 + Shapes math missions), with optional saved progress. */
  mission?: MissionProgress;
  /** Objects placed in its compartments (milestone 40): view state kept with the design, ignored by pieces, packing and export. */
  contents?: Content[];
  /**
   * Milestone 67: how each lid closes the box it seals, by lid panel id. Kept
   * while the lid does not seal (pulled short), so its settings come back with
   * it; the closure's joint is made from it only while it seals.
   */
  closures?: Record<string, Closure>;
  /**
   * Design-wide joint defaults (see src/model/jointDefaults.ts): the kind for
   * wall-to-base joints (grown panels and edge-on-face seams) and for corners
   * (wall-to-wall closing seams), used for new joints where allowed; and the
   * glue flap width (mm) replacing the automatic one. Absent: the material's.
   */
  joints?: JointChoices;
  /**
   * The design type (milestone 120, ported from `claude/guided-mode`'s milestone 49).
   * Absent: a box design (every file made before). 'waffle' is read as *has shapes*
   * (`isSculpture`): the design is made of shapes, and its `outcome` says what they
   * became. The stored value keeps its old name so the waffle can join with no migration.
   */
  kind?: 'waffle';
  /** Sculpture designs: the shapes the solid is built from. */
  sculpt?: Sculpt;
  /**
   * A sculpture design's outcome: what its shapes were made into (folded card,
   * boards, or later the waffle's slices). Absent: not made yet (SHAPES_TO_DIELINES_PLAN.md decision 11).
   */
  outcome?: OutcomeKind;
  /** The waffle's slicing (outcome `waffle`, SHAPES_STUDIO_PLAN.md W0). Absent: the defaults (WAFFLE_MODE.md §6.1). */
  waffle?: WaffleSpec;
  /** Milestone 126: how the shapes were made into boards (the Make card's settings and the student's choices by key). Absent: not made. */
  make?: MakeSpec;
  /**
   * ONE_FRAME_PLAN.md U2: what the student chose for a shape's faces, by `FaceRef` (`<shapeId>:<role>`, a lid by a
   * cut's `lid/<shapeId>:<role>`), before or after Make. A made face that joins several parts is open when any of
   * its parts is. Absent: every face closed. Make writes `make.open` from it, so an older version still reads it.
   */
  faces?: Record<string, FaceChoice>;
  /** Moving mechanisms between boards (M0+, Schema v12). */
  motions?: Record<string, MotionSpec>;
  /** Gear / rack / crown couplings between motions (M4–M5, Schema v12). */
  couplings?: Record<string, CouplingSpec>;
  /**
   * *Optimise* (OPTIMISE_PLAN.md §3): the design's second dieline, and which of the two is cut. Only the choice is kept:
   * the dieline itself is worked out from the design each time (src/templates/optimise.ts) and never written into it.
   * Absent: only the dieline the design unfolds to.
   */
  dieline?: DielineChoice;
};

/**
 * The form an optimised dieline takes. `strip`: the walls in a row with one glue flap, a bottom of flaps under them.
 * `net`: the design's own net with its bottom, some walls folding off their neighbours, and only the flaps it needs.
 * `own`: the design's own dieline, only its flaps grown (with `strong`).
 */
export type DielineForm = 'strip' | 'net' | 'own';
/** What *Stronger* adds: longer glue flaps, or a strip's slotted bottom with its outer flaps lying over each other (FEFCO 0202). */
export type Strength = 'flaps' | 'overlap';
/**
 * `bottom` absent: slotted flaps, taped or glued shut (the owner's default); `strong` absent: nothing that takes more
 * board; `over`: better forms that were passed over, so not offered again; `use`: the dieline that is cut.
 */
export type DielineChoice = { form: DielineForm; bottom?: 'snap'; strong?: Strength[]; over?: DielineForm[]; use: 'optimised' | 'original' };

/**
 * A face's choice: left open (ONE_FRAME_PLAN.md U2), or made a lid (U3) folded off its neighbour across `hinge` (that
 * neighbour's `FaceRef`), closed with `closure` (absent: its board's first style that can be made).
 */
export type FaceChoice = { state: 'open' } | { state: 'lid'; hinge: string; closure?: ClosureStyle };

/** How a sculpture is made (SHAPES_TO_DIELINES_PLAN.md §4.5). Keys are the face graph's (`FaceKey`, `EdgeKey`). */
export type MakeSpec = {
  as: 'fold' | 'boards';
  /** Faces around a curve: the default for card or boards, and per shape. */
  facets?: { card?: number; boards?: number; byShape?: Record<string, number> };
  /** Fewest pieces, or fewer cuts. */
  prefer?: 'pieces' | 'cuts';
  /** Fold it: how cut seams close (absent: the chooser's). */
  seams?: 'glue' | 'lock' | 'tabslot';
  /** Faces left out (openings). */
  open?: string[];
  /** Card: the student's fold or cut by edge. */
  edges?: Record<string, 'fold' | 'cut'>;
  /** A joint kind the student picked, by edge. */
  joints?: Record<string, ConnectionKind>;
  /** Milestone 128: a ready shape made with no shapes of the student's (Guided's pyramid and diamond): its kind and sizes. */
  solid?: { kind: 'pyramid' | 'diamond'; w: number; h: number; n: number };
  /** Milestone 130: a lid by a cut, this far below the top (mm); the lid is made beside the box, both open at the cut. */
  lid?: number;
  /**
   * ONE_FRAME_PLAN.md U3: faces made lids, by face key: each a board folded off the face across `hinge` (a face key),
   * its other edges free, closed by the closures. The unfolder lays the face with that edge a fold and the others cut.
   */
  lids?: Record<string, { hinge: string; closure?: ClosureStyle }>;
  /** Milestone 129: the shapes' key when this was made (*Update from shape* shows when it differs). */
  shapeKey?: string;
  /**
   * SHAPES_STUDIO_PLAN.md E2: set when the made model covers less than 99% of the shape: the share covered (%) and each
   * face mostly left out, by its outline in the world. A problem in the cut step until the model is made again.
   */
  uncovered?: { pct: number; faces: { key: string; pts: V3[] }[] };
};

/** What a sculpture's shapes become (SHAPES_TO_DIELINES_PLAN.md decision 1). */
/** How a sculpture is sliced into a waffle (WAFFLE_MODE.md §6.1; brought over from `claude/waffle-mode`). */
export type WaffleSpec = {
  /** Family A's direction in top view (degrees about the vertical); family B is at +90°. */
  turn: number;
  a: WaffleFamily;
  b: WaffleFamily;
  /** Slot width = thickness + clearance (mm). Absent: the material's clearance. */
  clearance?: number;
  base?: BasePlate;
  /** The angle between the two families in top view (degrees, 60–90; W2). Absent: 90. */
  angle?: number;
  /** Material taken out of every slice's middle (W2). Absent: solid slices. */
  windows?: WaffleWindows;
  /**
   * The split height of a crossing chosen by hand (W2), keyed `aId|bId`: how far up the shared stretch the A slot
   * starts (0.35–0.65; the slot from the bottom in B ends there). Absent: chosen so nothing splits.
   */
  ratios?: Record<string, number>;
  /** Each crossing's partner engraved on both parts: the other sheet's two faces, where they pass (W2). */
  partnerLines?: boolean;
  /** Parts larger than the sheet are cut across into pieces that fit, joined by glued keys (W4). */
  splitBig?: boolean;
};

/**
 * Windows in the slices (W2): a ring keeps only a wall round the outline; a pattern cuts cells of `size` with `wall`
 * between them. Either way the wall grows round every slot, so each slot has material on both sides.
 */
export type WaffleWindows = { style: 'ring' | 'hexagon' | 'circle' | 'square'; wall: number; size?: number };

export type WaffleFamily = {
  /** Even spacing: how many slices, or the gap between them (mm). */
  spacing: { by: 'count'; n: number } | { by: 'gap'; mm: number };
  /**
   * Set once the student moves, adds or deletes a slice: each slice's position (mm along the
   * family's normal, from the solid's centre) and a stable id. Absent: evenly spaced.
   */
  slices?: WaffleSlice[];
};

/**
 * A slice placed by hand: its offset along the family's normal (mm from the solid's centre) and, set with the slice
 * gizmo (SHAPES_STUDIO_PLAN.md W2), its turns about its own middle: `roll` about the vertical, then `tilt` about its own
 * horizontal (degrees; absent: 0). Kept by offset and angles, so it stays put when the shape changes and is recut there.
 */
export type WaffleSlice = { id: string; at: number; tilt?: number; roll?: number };

export type BasePlate = {
  shape: 'rect' | 'round' | 'outline';
  /** How far it reaches beyond the sculpture's footprint (mm). */
  margin: number;
  /** The sculpture is cut flat this far above its lowest point (mm); the plate's top is there. */
  flat: number;
  /** A rim glued on the plate's edge, this wide (mm; W2). Absent: none. */
  rim?: number;
};

export type OutcomeKind = 'fold' | 'boards' | 'waffle';

/** A sculpture design's shapes (WAFFLE_MODE.md §4 on `claude/guided-mode`). */
export type Sculpt = {
  shapes: Record<string, Shape3>;
  /** Top-level shapes, in creation order (group members are listed by their group). */
  order: string[];
};

export type ShapeKind = 'box' | 'cylinder' | 'cone' | 'prism' | 'pyramid' | 'sphere' | 'halfsphere' | 'torus' | 'wedge' | 'roof' | 'gem' | 'loft' | 'extrude' | 'revolve' | 'group';

/** A unit quaternion [x, y, z, w]. */
export type Quat = [number, number, number, number];

export type Shape3 = {
  id: string;
  name: string;
  kind: ShapeKind;
  /** Tinkercad's Hole: inside a group it is subtracted from the group's solids; outside one it cuts nothing. */
  hole?: true;
  /** Phase B: locked against accidental move/turn/scale/delete and preferred as Align anchor. */
  locked?: true;
  /** Position of its local origin (mm, world; a member's is in its group's frame) and its turn. */
  at: V3;
  q: Quat;
  /** Size before turning (mm): x, up, z. Not for groups, extrudes or revolves. */
  size?: V3;
  /** Prism and pyramid sides (3–12). */
  n?: number;
  /** Cone and pyramid: top size as a fraction of the base (0 = a point). */
  top?: number;
  /** Torus: tube diameter (mm). */
  tube?: number;
  /** Torus: its tube square in section (`boardsSculpt`: a ring as it is built from boards). Worked out for Make, never saved. */
  squareTube?: true;
  /** Box and prism (milestone 121): the top's width and depth as fractions of the base's (a frustum). Absent: [1, 1]. */
  taper?: [number, number];
  /** Diamond (milestone 121): the crown's height (mm, the rest of the height is the pavilion) and the table's width as a fraction of the girdle's. */
  crown?: number;
  table?: number;
  /** Box and prism (milestone 132): straight edges chamfered, each between two faces by role, `d` mm along each face. */
  chamfers?: { a: string; b: string; d: number }[];
  /** Loft (milestone 132): the top outline's sides (the base's are `n`). */
  n2?: number;
  /** Group (milestone 121): the hull of its solid members, not their union. */
  hull?: true;
  /** Group (Phase C): the intersection (overlap only) of its solid members. */
  intersect?: true;
  /**
   * The shape it stands on (ONE_FRAME_PLAN.md U5), in the same list: it stays on that shape's top when the shape's
   * height changes, until it is dragged off it or lifted. Absent: it stands where it was put.
   */
  on?: string;
  /** Box and prism: footprint corner radii by corner index (absent or 0 = sharp). */
  corners?: number[];
  /** Extrude and revolve: the outline. */
  sketch?: ShapeSketch;
  /** Extrude: height (mm; negative = the other side of an upright plane). */
  height?: number;
  /** Revolve: degrees (360 default) and axis (the plane's axis line, or a straight segment of the sketch). */
  angle?: number;
  axis?: { kind: 'plane' } | { kind: 'seg'; id: string };
  /** Group: its members (each still a Shape3 with its own Solid/Hole). */
  children?: string[];
  color?: string;
  /** Stretch along the shape's own axes (x, up, z), applied to the built body before it is placed. Absent = [1, 1, 1]. */
  stretch?: V3;
  /**
   * Faces (3–64): a cylinder, cone, sphere, half sphere, ring or revolve goes round in this many
   * flat pieces, and an extrusion's arcs and curves are cut into this many per quarter turn,
   * in place of the 0.02 mm rule. Absent: smooth.
   */
  facets?: number;
};

/**
 * A point of a primitive's footprint outline: a Corner (neither field), a Curve (`curve: 'auto'`),
 * or a Round corner (`r` > 0 mm, a tangent arc).
 */
export type SculptPt = { x: number; y: number; curve?: 'auto'; r?: number };

/** A shape's sketch, in the shape's local XY. */
export type ShapeSketch = { plane: 'floor' | 'upright'; v: 2 } & SketchGraph;

/**
 * How a lid closes (milestone 67, PACKAGING_PLAN.md §7): a tuck lip inside the
 * front wall with dust flaps on the side walls (`tuck`), the same with slit
 * locks (`tuckLock`), a lip with a tongue through a slot in the front wall
 * (`tab`), resting on the walls (`rest`), or glued to the front wall
 * (`glued`). `lip`: the lip's length (null: 30% of the lid's depth, 12–22 mm);
 * `thumb`: a half-round notch in the front wall's top; `dust`: dust flaps on
 * the side walls (tuck and tab).
 */
/**
 * A lid's closure settings. `lipOn` (DIELINE_DNA_PLAN.md D4 item 2): the lid's edge its lip is on, the far edge (`e2`,
 * absent) or a side (`e1`, `e3`); the dust flaps go on the walls under the edges beside it that are not the hinge.
 */
export type Closure = { style: ClosureStyle; lip?: number | null; thumb?: boolean; dust?: boolean; lipOn?: 'e1' | 'e2' | 'e3' };
export type ClosureStyle = 'tuck' | 'tuckLock' | 'tab' | 'rest' | 'glued' | 'roll' | 'lock' | 'tear';

/**
 * A material's design-wide joint choices: `base` (*Wall to base*), `corner` (*Corners*), `divider` (*Dividers*: a
 * divider's foot and ends; unset, dividers take the `base` choice, as they did before they had a list), `flap`.
 */
export type DesignJoints = {
  base?: ConnectionKind;
  corner?: ConnectionKind;
  divider?: ConnectionKind;
  flap?: number;
  /**
   * Glued dividers that cross another (DIVIDER_JOINTS_PLAN.md step 5): `ends` (unset) glues only their ends, the
   * half-lap slots holding them upright, and their feet stand on the base with no flap; `glue` glues their feet too.
   */
  dividerFeet?: 'ends' | 'glue';
};
/**
 * The design-wide joint choices, one set per material kind (milestone 26): a
 * switch to card and back to plywood restores the plywood choices, and card
 * keeps its own. Older files have one flat `DesignJoints`; it is read into the
 * current material's slot (`normalizeJoints`).
 */
export type JointChoices = Partial<Record<MaterialKind, DesignJoints>>;

/** A base extruded into walls on every straight edge, at one shared height. */
export type Tray = {
  id: string;
  baseId: string;
  height: number;
  /** Wall-to-base joint and wall-to-wall corner joint. */
  wallKind: ConnectionKind;
  cornerKind: ConnectionKind;
  /** Edges left without a wall (deleted walls; "Wall it" removes them again). */
  openEdges: string[];
  /** Tab-and-slot corners: how their tabs hold (see `Connection.tabLen`). */
  tabLen?: TabLock;
  /**
   * Nets that lie flat (milestone 35): 'auto' (default) changes the net where
   * walls would overlap when it lies flat; 'off' keeps it in one piece (the
   * export check then reports the overlap).
   */
  flat?: 'auto' | 'off';
  /** Derived (re-made by `solve`): how each wall (by base edge key) was changed so the net lies flat. */
  fixes?: Record<string, TrayFix>;
  /**
   * Derived with `fixes`: which wall a hinged wall folds off (by base edge key),
   * the corner joints whose flap was trimmed or moved, and inside corners
   * (by the outgoing edge's key) where the incoming wall closes the corner
   * because it gives way.
   */
  fixPlan?: { hinge?: Record<string, string>; trim?: string[]; swap?: string[]; extOn?: Record<string, 'prev'> };
  /** The student's choice for a wall the app changed: hinge it, cut it as its own piece, or let the corner's other wall give way. */
  pin?: Record<string, 'hinge' | 'own' | 'other'>;
  /**
   * The net *Optimise* gave this tray (OPTIMISE_PLAN.md O1b), only ever on the copy it cuts: which wall folds off which
   * (by base edge key, as `fixPlan.hinge`); the feet of those are glued to the base. `through`: a bottom of flaps that carries what the base board has cut in it (a window, a divider's slots): cut through the flaps.
   * `cuts`: on an open base's strip, the walls that start a piece of their own, glued to the wall before.
   */
  net?: { hinge: Record<string, string>; cuts?: string[]; through?: boolean };
  /** Milestone 64: a plywood strip all round is closed with a key at the corner after this wall (absent: the corner nearest the back left). */
  closeAt?: string;
  /**
   * PLYWOOD_ENGINE_PLAN.md 4d(ii): where a closed plywood strip is keyed shut: at its closing corner (absent, as
   * before) or in the middle of the straight wall after it (`flat`), the corner then bent round in one piece.
   */
  seamRun?: 'flat';
  /**
   * Milestone 68: an open base (`open`): the base only places the walls (never
   * cut or joined); the walls fold off each other in one strip, glued at one
   * corner (the back left): a tube. Absent: a base that is cut.
   */
  base?: 'open';
  /**
   * A plywood drawer's sleeve (boxes.py audit, 6 December 2026): a box lying on its back, its cut base the back the
   * drawer stops on, open at the front. Absent on a card or corrugated sleeve, which is a tube (`base: 'open'`).
   */
  sleeve?: true;
  /** A drawer's sleeve: the drawer's tray. Its inside follows the drawer's outside (src/model/drawerShell.ts). */
  shellOf?: string;
  /** Milestone 68: how the top closes: a tuck lid folded off the back wall (`tuck`), or four flaps (`seal`); C2: a regular slotted container's flaps (`rsc`); absent: open. */
  top?: TrayTop;
  /**
   * After pacxio's hanger cartons (PACXIO_PORT_PLAN.md §3.3.2): a header standing straight up off the back wall's top,
   * `h` mm, with a hang hole (a euro slot, a round hole, or none); the tuck top then folds off the front wall. Only with
   * a tuck top. `folded` (STANDARD_LIBRARY_PLAN.md, FEFCO 0242): a second plate off the header's top, folded flat down
   * behind it, the hang hole through both (pacxio's two hang plates back to back).
   */
  hanger?: { h: number; hole: 'euro' | 'round' | 'none'; folded?: boolean };
  /**
   * STANDARD_LIBRARY_PLAN.md L5: a tuck top turned front to back: its lid folds off the front (`front`), or under a
   * hanger the header stands on the front and the lid folds off the back. It is the wall ECMA numbers the top by.
   * Absent: the back.
   */
  topWall?: 'front';
  /**
   * After pacxio's tear strip (PACXIO_PORT_PLAN.md §3.3.2): two perforation lines `w` mm apart around a carton's body,
   * centred `y` mm above its bottom crease (absent: half way up), with a pull tab on the front wall (`TEAR`). The lines
   * are the walls' own, kept by `solve` (`reconcileTearStrips`); the glue flap's are its joint's.
   */
  tear?: { w: number; y?: number };
  /** Milestone 68: how an open base closes: four flaps (`seal`), a snap-lock (1-2-3) bottom (`snap`), or a reverse tuck flap (`tuck`, off the front wall); C2: a straight tuck (`tuckBack`, off the back wall, as the top's) or RSC flaps (`rsc`); C3: a crash-lock (auto) bottom (`crash`); absent: open (a sleeve). */
  bottom?: TrayBottom;
  /** Milestone 149: an end's flaps wall by wall, in place of its named style (`top`, `bottom`); a named style is such a list (`END_STYLES`). */
  ends?: { top?: EndSpec; bottom?: EndSpec };
  /** Milestone 65: what holds its curved walls to the base (glue teeth, tabs in curved slots, nothing); absent: by the base and material (`curveKindOf`). */
  curveKind?: 'teeth' | 'tabslot' | 'none';
  /**
   * PLYWOOD_ENGINE_PLAN.md T: tabs midway along its bends. *base*: where its walls stand down beside the base (plywood
   * fingers), the base keeps a tab at each bend's middle (two, at its thirds, past 120°; three past 240°) reaching out
   * through a notch in the band's bottom edge, a head outside it; the band's slits are kept clear of it. *seated* (4b):
   * on a box standing on a base plate, the band's bottom edge grows a tab there, down into a slot in the plate. Absent: none.
   */
  bendTabs?: 'base' | 'seated';
  /**
   * PLYWOOD_ENGINE_PLAN.md 5b: a window cut in the bend where the box faces front (`w` × `h`, its middle `y` up the
   * wall), the slits kept a web clear of it. Absent: none.
   */
  bendWindow?: { shape: 'circle' | 'rect'; w: number; h: number; y: number };
  /** Milestone 71: this tray is the telescoping lid of the tray named (its base follows that box's outline, turned over on top of it). */
  lidOf?: string;
  /**
   * The integrated hinge (the owner, 6 December 2026; src/model/chestHinge.ts, after boxes.py's IntegratedHingeBox):
   * this lid tray (`lidOf`) has the box's outline and stands on its walls, turning about the top of the back wall's
   * outer face on knuckles in the side walls (discs turning in them, its back wall's pins in their slots). Absent: a
   * cap that lifts off.
   */
  /**
   * `split` (PLYWOOD_ENGINE_PLAN.md 6b): the line the box and its lid part along falls this much (mm) from a level run
   * at the back (the knuckles') to the front, the lid's side and front walls reaching down as far as the box's are cut
   * away, a tongue on the lid's front in a notch in the box's. Absent or 0: level, as before.
   */
  chest?: { open: number; split?: number };
  /** A lid of its own moved by the student (milestone 76): where it lies beside its box, the corner of its outline nearest the box's front left, in the box base's coordinates. Absent: at the box's front right, 20 mm clear. */
  lidAt?: { x: number; y: number };
  /**
   * Milestone 180 (BOXES_PLYWOOD_PLAN.md E7): at an inside corner of its base both walls reach on to where their inner
   * faces meet, so they meet as a corner seen from inside (270° from outside) and are fingered there. Absent: the
   * outgoing wall alone reaches across and the other's end stands on its face.
   */
  insideCorners?: 'finger';
  /**
   * Rigid corners (exploratory test report, the coffin box): at an outside corner of its base that is not square, the
   * walls are not kept within the outline. At an obtuse corner each wall reaches on past it by t·|cot α| (`Panel.reach`),
   * so its square-cut fingers fill the corner out to the other wall's outer face; at an acute one the end of the board
   * whose finger it is is left whole, not trimmed back to the other's outer face. The corner is closed and the fingers
   * bear on their whole width; a small nub stands proud of the outline, to sand off. Absent: strict, within the outline,
   * and the square ends leave a wedge open at the corner.
   */
  outsideCorners?: 'reach';
  /**
   * PLYWOOD_ENGINE_PLAN.md G2: slotted corners. At each square outside corner both walls run on past the other's outer
   * face by this much (mm) and cross it in half-laps (each cut halfway down, the one from its top, the other from its
   * bottom), no glue; the slotted box's corner on a box of its own. Absent: the tray's corner joint.
   */
  slotCorners?: number;
  /** The radius (mm) of the box's free corners: its base's (where the walls stand in), its walls' upper ones past a slotted corner, an ear-hinged lid's front ones. Absent: square. */
  cornerRadius?: number;
  /** How wide the box's fingers and tabs are (mm), as near as fits (`Connection.tabWidth` on one joint wins). Absent: shared out along each edge. */
  tabWidth?: number;
};

/** How a carton's top closes (milestones 68, C2). */
export type TrayTop = 'tuck' | 'seal' | 'rsc' | 'full' | 'overlap' | FlapEnd;
/**
 * STANDARD_LIBRARY_PLAN.md L6, ECMA's two other flap closures: `fullLong` (10) the front and back flaps right across,
 * the side flaps slotted, the front's outside; `reduced` (11, glued) the front's right across over reduced flaps; each
 * `…Back` with the back's outside instead (the wall the code numbers); `sideTuck` (40) a lid off the front whose wings
 * tuck down inside the side walls, over an inner flap off the back, no dust flaps (`sideTuckBack`: the lid off the back).
 */
export type FlapEnd = 'fullLong' | 'fullLongBack' | 'reduced' | 'reducedBack' | 'sideTuck' | 'sideTuckBack';
export const FLAP_ENDS: FlapEnd[] = ['fullLong', 'fullLongBack', 'reduced', 'reducedBack', 'sideTuck', 'sideTuckBack'];

/**
 * Milestone 149 (DIELINE_GENERATOR_ANALYSIS.md §3.2): an end of a tube closed by flaps is one flap per wall, each of
 * a kind. `half` meets the flap opposite in the middle; `rsc` is half the box's smaller side deep; `full` reaches
 * right across (FEFCO 0203); `dust` is a side flap under a tuck; `tuck` reaches across with a lip that turns up inside
 * the wall opposite; `lock`, `hook` and `tongue` are the snap-lock's back, sides and front; `crash` is an automatic
 * bottom's front or back flap with its glue triangle; `reduced` (L6, ECMA 11) is 0.4 of the depth deep, glued under a
 * `full` one; `sideTuck` (ECMA 40) reaches across with a wing at each end tucking down inside the side wall, over an
 * `inner` flap, tapered, off the wall opposite; `none` leaves the wall's end bare. `gap` is how far short of the middle a `half` side flap stops (mm).
 */
export type EndFlapKind = 'none' | 'half' | 'rsc' | 'overlap' | 'full' | 'dust' | 'tuck' | 'lock' | 'hook' | 'tongue' | 'crash' | 'reduced' | 'sideTuck' | 'inner';
export type EndFlap = { kind: EndFlapKind; gap?: number };
/** An end's flaps by wall: the front (the base's first edge), the back, and the sides on the left and right seen from the front. */
export type EndSpec = { front: EndFlap; back: EndFlap; left: EndFlap; right: EndFlap; /** L6: the back's flap folds last, outside the front's (absent: the front's is outside). */ outside?: 'back' };
/** How a carton's open base closes (milestones 68, C2). */
export type TrayBottom = 'seal' | 'snap' | 'snapBack' | 'tuck' | 'tuckBack' | 'rsc' | 'crash' | 'full' | 'overlap' | FlapEnd;
export const TRAY_TOPS: TrayTop[] = ['tuck', 'seal', 'rsc', 'full', 'overlap', ...FLAP_ENDS];
export const TRAY_BOTTOMS: TrayBottom[] = ['seal', 'snap', 'snapBack', 'tuck', 'tuckBack', 'rsc', 'crash', 'full', 'overlap', ...FLAP_ENDS];

/** How a tray wall was changed so its net lies flat: its glue flap trimmed, hinged off its neighbour, or cut as its own piece. */
export type TrayFix = 'trim' | 'hinge' | 'own';

export const SCHEMA_VERSION = 12;

/**
 * The 2D sketch model (milestone 102, ported from `claude/guided-mode`'s
 * SKETCH_OVERHAUL.md §5.1, used by the 2D outline editing): a graph of points
 * and segments. `SkPt.smooth`: its two curve handles stay in line. `r` / `ch`:
 * a rounded or chamfered corner (mm), only where exactly two straight lines meet.
 */
export type SkPt = { x: number; y: number; smooth?: true; r?: number; ch?: number; lock?: true; /** The hole for a turning part's axle (its radius, mm): a point with no lines (src/sketch/axle.ts). */ axle?: number };
/** A sketch segment between two points; `cons`: a construction line (never part of what is cut). */
export type SkSeg = { a: string; b: string; cons?: true } & (
  | { k: 'line' }
  /** A circular arc; bulge = tan(sweep / 4), positive = counter-clockwise from a to b (the DXF convention). */
  | { k: 'arc'; bulge: number }
  /** A cubic Bezier; handles are offsets from their own end point. */
  | { k: 'bez'; ha: P2; hb: P2 }
);
/** A 2D sketch: a graph of points and segments (a point may carry any number). `order` lists segment ids in drawing order. */
export type SketchGraph = { pts: Record<string, SkPt>; segs: Record<string, SkSeg>; order: string[] };
