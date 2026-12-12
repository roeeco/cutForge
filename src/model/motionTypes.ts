// Moving boards (mech_and_optimise plan, M0): what may move against what after the boards are put together. A motion is
// kept apart from `Connection`, which stays the physical seams and the grown tree: a motion record says which rigid
// group turns or slides against which, about what, held by what. Local points only (the boards' own coordinates);
// nothing derived (world points, matrices, preview poses) is stored. Units: mm; angles in degrees.
import type { P2 } from './types';

/** Which face of a board: 1 its material side (depth t), −1 its plane (depth 0), as `faceOut` reads it. */
export type FaceSide = 1 | -1;

/**
 * A feature of a board picked for a mechanism, in the board's own coordinates. Resolved on demand
 * (`resolveFeature`, src/model/featureRefs.ts); never a screen point, never a world point.
 */
export type FeatureRef = { panel: string; face: FaceSide } & (
  | { kind: 'hole'; detail: string; instance: number }
  | { kind: 'point'; at: P2 }
  | { kind: 'face'; anchor: 'centre' }
  /** A straight edge of the board's outline (its sketch edge key) at `fraction` (0–1) of its length from its start. */
  | { kind: 'edge'; edge: string; fraction: number }
);

/** A hole a motion uses: made by it (and moved, sized and removed with it) or the student's own, used as it is. */
export type Bore = { panel: string; detail: string; ownership: 'generated' | 'reused' };

/**
 * What holds a pivot. V1 offers the classroom split pin (paper fastener) only; a same-sheet pin and keeper is a later
 * option, offered once its coupons pass on the stock (F0). Diameters and plays are diametral, mm.
 */
export type Fastener = { kind: 'splitPin'; diameter: number; fixedPlay: number; movingPlay: number; /** Usable shank length under the head (mm). */ length: number };

type MotionBase = { id: string; /** The board that stays put. */ fixed: string; /** The root of the group that moves. */ moving: string };

/**
 * A board turning on a pin through another (M1). The axis is the fixed board's point (authoritative) and the moving
 * board's point that sits on it; both bores follow the axis, never drive it.
 */
export type Pivot = MotionBase & {
  kind: 'pivot';
  axis: { via: 'features'; fixedRef: FeatureRef & { kind: 'point' }; movingRef: FeatureRef & { kind: 'point' } };
  bores: Bore[];
  pin: Fastener;
};

/** A knuckle of an edge hinge: a small board standing square to the hinge line, on the fixed board or the moving one. */
export type Knuckle = { panel: string; on: 'fixed' | 'moving'; /** Which hinge along the line (0, 1). */ group: number; /** Its place in the hinge, along the line. */ k: number };

/**
 * A board swinging on an edge (M2): the moving root's mate lays two edges along one line (its rest pose); the hinge
 * line runs parallel to it, a knuckle's radius off both picked faces. Each hinge is three knuckles (the fixed
 * board's at both ends, the moving board's between) on one classroom split pin. The knuckles are boards of their own,
 * owned by the swing: made, laid out (on every solve) and removed with it. `bores` stays empty: each knuckle's pin
 * hole is its own.
 */
export type Swing = MotionBase & {
  kind: 'swing';
  axis: { via: 'mate' };
  knuckles: Knuckle[];
  bores: Bore[];
  /** One per hinge. */
  pin: Fastener;
};

/**
 * A board turning on a hinge the design already has (M2): a grown card flap on its crease (`connection`, the flap's
 * own grown fold) or a pin-hinged lid on its pin (`Panel.pinLid`). Nothing is made: no board, no hole, no pin; the
 * crease stays one crease and keeps its angle (the assembled pose is 0; the trial's angle is relative to it).
 */
export type Hinge = MotionBase & {
  kind: 'hinge';
  axis: { via: 'crease'; connection: string } | { via: 'pinLid' };
  /** Always empty: the crease or the lid's own pin holds it. */
  bores: Bore[];
};

/**
 * A board sliding on another (M3, `sliderSlot`): two split pins, fixed in the moving board along `dir`, run in one
 * straight slot cut through the fixed board; the slot's ends are the stops. Rest is the moving board where it lies;
 * it travels `back` mm against `dir` and `fwd` mm along it (the slot's length is `back + spacing + fwd + width`).
 * The pins' bores in the moving board and the slot are its `bores` (the slot reused when the student drew it).
 */
export type Slide = MotionBase & {
  kind: 'slide';
  axis: { via: 'slot'; /** Unit direction in the fixed board's own coordinates. */ dir: P2; /** The pins in the moving board's coordinates. */ pins: P2[]; back: number; fwd: number };
  bores: Bore[];
  pin: Fastener;
};

export type Motion = Pivot | Swing | Hinge | Slide;

/** A spur gear cut as a board (M4): its sizes, and its pitch centre in the board's own coordinates (a tooth on +x). */
export type GearSpec = { module: number; teeth: number; angle: number; backlash: number; at: P2 };

/** A rack cut as a board (M5): its sizes, and the left end of its pitch line in the board's own coordinates (teeth along +x, tips towards +y). */
export type RackSpec = { module: number; teeth: number; angle: number; backlash: number; body: number; at: P2 };

/**
 * A crown wheel cut as a board (M6, experimental): `teeth` radial spaces of half-angle `half` (radians) from `rIn` to
 * `rOut`, on a disc `rDisc` across, centred `at` in the board's own coordinates (a space on +x). `pinion` is the
 * placement the pair was verified in (`crownMesh`): its pinion's teeth and stock, its mid-plane `reach` from the axis
 * and its axis `height` above the wheel's top face.
 */
export type CrownSpec = { module: number; teeth: number; half: number; rIn: number; rOut: number; rDisc: number; at: P2; pinion: { teeth: number; thick: number; reach: number; height: number } };

/**
 * Two motions that move together (M4–M6): `b` moves `ratio` of its units for each of `a`'s (degrees per degree for
 * two gears meshing, `−z_a / z_b`; mm per degree for a pinion driving a rack). Kept apart from the motions: removing
 * the coupling leaves both moving on their own; removing either motion removes it.
 */
export type Coupling = { id: string; kind: 'mesh' | 'rack' | 'crown'; a: string; b: string; ratio: number };

/**
 * A persistent alignment (mech_and_optimise plan A1), kept on the moving **root** board (`Panel.mate`): its own feature
 * (`moving`) sits on another board's feature (`fixed`), the two faces against each other, turned `turnDeg` about the
 * fixed face's outward normal, `gapMm` off it. `flip` lays the moving board on its other face (a rotation: nothing is
 * mirrored). `mode` is the intent only: *Align only* makes no cut and no joint; *Fixed joint* glues the faces; *Moving
 * part* is a motion record using this rest pose. The mate is the one owner of the root's rest pose.
 */
export type MateSpec = {
  fixed: FeatureRef;
  moving: FeatureRef;
  flip: boolean;
  turnDeg: number;
  gapMm: number;
  /** Slide along the fixed edge (mm; only when the fixed feature is an edge). Absent: 0. */
  alongMm?: number;
  mode: 'align' | 'fixed' | 'moving';
};
