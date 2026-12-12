// Schema v12 motion, coupling, and feature-mating data types (M0):
// Keeps static seam/fold Connections separate from mechanical mates, persistent motion links,
// gear/rack/crown couplings, and hardware-free fasteners ('self' sheet-cut lock or 'splitPin' brad).
import type { P2 } from './types';
import type { PartSpec } from './parts';

/** Strictly hardware-free fastener kinds: sheet-cut snap lock ('self') or classroom split pin ('splitPin'). */
export type FastenerKind = 'self' | 'splitPin';

/** Preserved CAD part metadata + center offset on boards created by `addPartBoard`. */
export type PanelPartMeta = PartSpec & { center: P2 };

/** Addressable geometric feature on a panel for cross-board assembly and mechanisms. */
export type FeatureRef =
  | { kind: 'hole'; panelId: string; detailId: string }
  | { kind: 'slot'; panelId: string; detailId: string }
  | { kind: 'edge'; panelId: string; edge: string }
  | { kind: 'face'; panelId: string; side: 1 | -1; at?: P2 }
  | { kind: 'gear'; panelId: string };

export type MateMode = 'align' | 'fixed' | 'motion';

/** Persistent rigid pose link aligning a mover net (`mover`) to an anchor feature (`anchor`). */
export type MateSpec = {
  id: string;
  anchor: FeatureRef;
  mover: FeatureRef;
  mode: MateMode;
  flip?: boolean;
  angleDeg?: number;
  gapMm?: number;
  motionId?: string;
};

export type MotionKind = 'spin' | 'swing' | 'slide' | 'pinSlot';

export type SpinMotion = {
  id: string;
  kind: 'spin';
  anchorId: string;
  moverId: string;
  /** Pivot center in anchor panel local coordinates (mm). */
  at: P2;
  /** Pivot center in mover panel local coordinates (mm); defaults to mover center. */
  moverAt?: P2;
  fastener: FastenerKind;
  shaftD?: number;
  limits?: [number, number];
  sharedShaft?: string;
  mateId?: string;
  helperIds?: string[];
};

export type SwingMotion = {
  id: string;
  kind: 'swing';
  anchorId: string;
  moverId: string;
  edgeA?: string;
  edgeB?: string;
  style: 'crease' | 'living' | 'knuckle' | 'pinLid';
  fastener: FastenerKind;
  limits?: [number, number];
  mateId?: string;
  helperIds?: string[];
};

export type SlideMotion = {
  id: string;
  kind: 'slide';
  anchorId: string;
  moverId: string;
  style: 'rails' | 'slot' | 'tFoot';
  fastener: FastenerKind;
  /** Unit slide axis in anchor panel local coordinates. */
  axis: P2;
  /** Rest origin in anchor panel local coordinates. */
  origin: P2;
  /** [minMm, maxMm] allowed displacement from origin along axis. */
  travel: [number, number];
  mateId?: string;
  helperIds?: string[];
};

export type PinSlotMotion = {
  id: string;
  kind: 'pinSlot';
  anchorId: string;
  moverId: string;
  fastener: FastenerKind;
  axis: P2;
  origin: P2;
  travel: [number, number];
  mateId?: string;
  helperIds?: string[];
};

export type MotionSpec = SpinMotion | SwingMotion | SlideMotion | PinSlotMotion;

export type CouplingKind = 'spurGear' | 'rackPinion' | 'crownGear';

export type CouplingSpec = {
  id: string;
  kind: CouplingKind;
  driverMotionId: string;
  followerMotionId: string;
  ratio: number;
  module?: number;
  z1?: number;
  z2?: number;
  meshPlay?: number;
  phaseDeg?: number;
};

export type MechHelperRole =
  | 'snapPin'
  | 'keeperWasher'
  | 'hingePin'
  | 'knuckle'
  | 'railGuide'
  | 'railCover'
  | 'railStop'
  | 'keeperBridge';

/** Ownership metadata on sheet-cut mechanism helper panels derived by `solveOnce`. */
export type MechHelperMeta = {
  motionId: string;
  role: MechHelperRole;
  customized?: boolean;
};
