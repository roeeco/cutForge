// Hardware-free mechanism authoring and reconciliation (M1+):
// Strictly supports `'self'` (100% laser-cut from sheet: t × t locking mortise, t*√2 + play moving bore,
// flat T-headed split-barb snap pin & keeper washer) and `'splitPin'` (3.5 mm classroom split pin / סיכה מתפצלת,
// non-through host & rotor bores reusing compatible user holes). Reconciled inside `solveOnce` without recursive `solve`.
import type { Design, Detail, MaterialProfile, P2, Panel, PinSlotMotion, SlideMotion, SpinMotion, SwingMotion } from './types';
import type { FastenerKind, MechHelperRole } from './motionTypes';
import { matOf, minWeb, tOf } from './materials';
import { findEdge, segInward } from './edges';
import { hingeBridge, minSlitSpacing, slitLayout } from './bendPatterns';
import { KNUCKLE_PLAY } from './pinHinge';
import { barbHeight, snapDepth } from './seams';
import { GROUND_FRAME } from './frame';
import { netRoot, removePanelRecord } from './place';
import { canMate } from './mate';
import { newId, parentConnection, solve } from './ops';

import { SPLIT_PIN_SHAFT_D, SPLIT_PIN_HOST_PLAY, SPLIT_PIN_ROTOR_PLAY, splitPinBores } from '../kinematics/fastener';
export { SPLIT_PIN_SHAFT_D, SPLIT_PIN_HOST_PLAY, SPLIT_PIN_ROTOR_PLAY } from '../kinematics/fastener';
export const SELF_BORE_PLAY = 0.4;
export const SWING_OPEN_DEG = 105;

/** Linear slide fit clearance matching `boardBoxes.ts` `slidePlay`. */
export const slidePlay = (t: number, clearance = 0): number =>
  Math.max(0.25, Math.min(0.6, clearance > 0 ? clearance * 2.5 : t * 0.08));

/** Calibrated running-fit linear clearance, falling back to `slidePlay`. */
export const runningPlay = (m: Pick<MaterialProfile, 'thickness' | 'clearance' | 'runningClearance'>): number =>
  m.runningClearance !== undefined && Number.isFinite(m.runningClearance) && m.runningClearance >= 0
    ? m.runningClearance : slidePlay(m.thickness, m.clearance);

/** Calibrated running-fit bore clearance for self-cut axles, falling back to `SELF_BORE_PLAY`. */
export const borePlay = (m: Pick<MaterialProfile, 'runningClearance'>): number =>
  m.runningClearance !== undefined && Number.isFinite(m.runningClearance) && m.runningClearance >= 0
    ? m.runningClearance : SELF_BORE_PLAY;

const normP2 = (v: P2): P2 => {
  const n = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / n, y: v.y / n };
};

export const motionDetailPrefix = (motionId: string) => `mot:${motionId}:`;

/** Choose hardware-free fastener automatically: sheet-cut snap pin for >= 3 mm stock, split pin for thin card/corrugated. */
export function defaultFastenerFor(m: Pick<MaterialProfile, 'thickness'>): FastenerKind {
  return m.thickness >= 3 - 1e-6 ? 'self' : 'splitPin';
}

/** Can `moverId`'s net be given a motion on `anchorId`: nothing moves it yet, and it does not stand on another board (or carry that one). */
export function canMountMotion(d: Design, anchorId: string, moverId: string, withinNet = false): boolean {
  const root = netRoot(d, moverId);
  const owner = withinNet ? moverId : root;
  if (Object.values(d.motions ?? {}).some((m) => {
    const r = netRoot(d, m.moverId);
    return (r === netRoot(d, m.anchorId) ? m.moverId : r) === owner;
  })) return false;
  if (withinNet) return true;
  const host = d.panels[root]?.mate?.anchor.panelId ?? d.panels[root]?.place?.host;
  return (!host || host === anchorId || host === netRoot(d, anchorId)) && canMate(d,
    { kind: 'face', panelId: anchorId, side: 1 }, { kind: 'face', panelId: moverId, side: 1 }).ok;
}

/** A slot slider's two pins: their direction on the moving board, how far apart they are, and how wide the slot is. */
export function slotFit(d: Design, m: SlideMotion): { along: P2; spacing: number; pinD: number } {
  const B = d.panels[m.moverId];
  const mA = matOf(d, m.anchorId);
  const t = Math.round(Math.max(tOf(d, m.anchorId), tOf(d, m.moverId)) * 1000) / 1000;
  const u = normP2(m.axis);
  // the slot's direction as the moving board sees it, turned by how that board lies on the other (`applyMatePose`: the
  // angle is about the way that board's material faces, so a board drawn from its other side counts the other way)
  const mate = d.panels[netRoot(d, m.moverId)]?.mate;
  const a = ((mate?.angleDeg ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const w = { x: u.x, y: u.y * (d.panels[m.anchorId]?.frame.side ?? 1) * (mate?.flip ? -1 : 1) };
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
  const along = { x: r6(c * w.x + s * w.y), y: r6((-s * w.x + c * w.y) * (B?.frame.side ?? 1)) };
  const carriageL = B ? Math.abs(along.x) * B.w + Math.abs(along.y) * B.h : 0;
  return {
    along,
    spacing: Math.max(12, 3 * t, Math.min(carriageL * 0.6, 28)),
    pinD: m.fastener === 'self' ? Math.round((t * Math.SQRT2 + borePlay(mA)) * 1000) / 1000 : splitPinBores(SPLIT_PIN_SHAFT_D, mA.runningClearance).rotor,
  };
}

/** Add a rotational spin joint between an anchor board and a mover board, aligned via persistent `mate`. */
export function addSpinMotion(
  d: Design,
  anchorId: string,
  moverId: string,
  opts?: { at?: P2; moverAt?: P2; angleDeg?: number; fastener?: FastenerKind; shaftD?: number; limits?: [number, number]; sharedShaft?: string },
): SpinMotion | null {
  const A = d.panels[anchorId];
  const B = d.panels[moverId];
  if (!A || !B || anchorId === moverId) return null;
  if (!canMountMotion(d, anchorId, moverId)) return null;

  const matA = matOf(d, anchorId);
  const fastener = opts?.fastener ?? defaultFastenerFor(matA);
  const at = opts?.at ?? { x: A.w / 2, y: A.h / 2 };
  const moverAt = opts?.moverAt ?? { x: B.w / 2, y: B.h / 2 };

  const id = newId('mot');
  const mateId = newId('mt');
  const motion: SpinMotion = {
    id,
    kind: 'spin',
    anchorId,
    moverId,
    at: { x: at.x, y: at.y },
    moverAt: { x: moverAt.x, y: moverAt.y },
    fastener,
    ...(opts?.shaftD !== undefined ? { shaftD: opts.shaftD } : {}),
    ...(opts?.limits !== undefined ? { limits: opts.limits } : {}),
    ...(opts?.sharedShaft !== undefined ? { sharedShaft: opts.sharedShaft } : {}),
    mateId,
  };

  d.motions ??= {};
  d.motions[id] = motion;

  const moverRoot = netRoot(d, moverId);
  const rootPanel = d.panels[moverRoot];
  if (rootPanel) {
    rootPanel.mate = {
      id: mateId,
      anchor: { kind: 'face', panelId: anchorId, side: 1, at: { x: at.x, y: at.y } },
      mover: { kind: 'face', panelId: moverId, side: 1, at: { x: moverAt.x, y: moverAt.y } },
      mode: 'motion',
      ...(opts?.angleDeg ? { angleDeg: opts.angleDeg } : {}),
      motionId: id,
    };
  }

  solve(d);
  return motion;
}

/** Add a hardware-free swing hinge (`crease`, `pinLid`, `living`, or generalized Edge<->Edge / Edge<->Face `knuckle`). */
export function addSwingMotion(
  d: Design,
  anchorId: string,
  moverId: string,
  opts?: {
    style?: SwingMotion['style'];
    edgeA?: string;
    edgeB?: string;
    anchorFaceSide?: 1 | -1;
    angleDeg?: number;
    fastener?: FastenerKind;
    limits?: [number, number];
  },
): SwingMotion | null {
  const A = d.panels[anchorId];
  const B = d.panels[moverId];
  if (!A || !B || anchorId === moverId) return null;

  const grownConn = parentConnection(d, moverId);
  const samePairGrown = grownConn?.a.panelId === anchorId;
  const distinctNets = netRoot(d, anchorId) !== netRoot(d, moverId);

  const inferredStyle: SwingMotion['style'] =
    opts?.style ??
    (B.pinLid ? 'pinLid' : samePairGrown ? (matOf(d, A.id).thickness < 2 ? 'crease' : 'living') : 'knuckle');

  if (inferredStyle === 'crease' && !samePairGrown) return null;
  if (inferredStyle === 'knuckle' && !distinctNets) return null;
  if (inferredStyle === 'living' && !samePairGrown && !distinctNets) return null;
  if (!canMountMotion(d, anchorId, moverId, !distinctNets)) return null;

  const matA = matOf(d, anchorId);
  const fastener = opts?.fastener ?? defaultFastenerFor(matA);
  const id = newId('mot');
  const mateId = newId('mt');

  const edgeA = opts?.edgeA ?? (samePairGrown ? grownConn!.a.edge : inferredStyle === 'pinLid' ? 'e2' : 'e2');
  const edgeB = opts?.edgeB ?? (samePairGrown ? grownConn!.b.edge : inferredStyle === 'pinLid' ? 'e2' : 'e0');

  const limits: [number, number] =
    opts?.limits ??
    (inferredStyle === 'crease'
      ? [-SWING_OPEN_DEG, SWING_OPEN_DEG]
      : inferredStyle === 'living'
        ? [-90, 90]
        : [0, SWING_OPEN_DEG]);

  const motion: SwingMotion = {
    id,
    kind: 'swing',
    anchorId,
    moverId,
    ...(edgeA !== 'face' ? { edgeA } : {}),
    edgeB,
    style: inferredStyle,
    fastener,
    limits,
    ...(distinctNets ? { mateId } : {}),
  };

  d.motions ??= {};
  d.motions[id] = motion;

  if (distinctNets && (inferredStyle === 'knuckle' || inferredStyle === 'living')) {
    const moverRoot = netRoot(d, moverId);
    const rootPanel = d.panels[moverRoot];
    if (rootPanel) {
      const existingFace =
        opts?.edgeA === 'face' || opts?.anchorFaceSide !== undefined || (!opts?.edgeA && rootPanel.mate?.anchor.kind === 'face');
      const anchorRef = existingFace
        ? {
            kind: 'face' as const,
            panelId: anchorId,
            side: (opts?.anchorFaceSide ?? (rootPanel.mate?.anchor.kind === 'face' ? rootPanel.mate.anchor.side : 1)) as 1 | -1,
            ...(rootPanel.mate?.anchor.kind === 'face' && rootPanel.mate.anchor.at ? { at: rootPanel.mate.anchor.at } : {}),
          }
        : { kind: 'edge' as const, panelId: anchorId, edge: edgeA };

      rootPanel.mate = {
        id: mateId,
        anchor: anchorRef,
        mover: { kind: 'edge', panelId: moverId, edge: edgeB },
        mode: 'motion',
        angleDeg: opts?.angleDeg ?? rootPanel.mate?.angleDeg ?? (existingFace ? 90 : 0),
        motionId: id,
      };
    }
  }

  solve(d);
  return motion;
}

/** Add a hardware-free linear slide (`rails`, `tFoot`, or 2-pin `slot`). */
export function addSlideMotion(
  d: Design,
  anchorId: string,
  moverId: string,
  opts?: {
    style?: SlideMotion['style'];
    axis?: P2;
    origin?: P2;
    travel?: [number, number];
    fastener?: FastenerKind;
    gapMm?: number;
    /** `slot`: how the moving board lies on the other. */
    angleDeg?: number;
  },
): SlideMotion | null {
  const A = d.panels[anchorId];
  const B = d.panels[moverId];
  if (!A || !B || anchorId === moverId) return null;
  if (!canMountMotion(d, anchorId, moverId)) return null;

  const style: SlideMotion['style'] = opts?.style ?? 'rails';
  const axis = normP2(opts?.axis ?? { x: 1, y: 0 });
  const origin = opts?.origin ?? { x: A.w / 2, y: A.h / 2 };
  const spanA = Math.abs(axis.x) * A.w + Math.abs(axis.y) * A.h;
  const spanB = Math.abs(axis.x) * B.w + Math.abs(axis.y) * B.h;
  const half = Math.max(15, Math.floor((spanA - spanB) / 2 - 4));
  const travel: [number, number] = opts?.travel ?? [-half, half];

  const id = newId('mot');
  const mateId = newId('mt');
  const fastener = opts?.fastener ?? defaultFastenerFor(matOf(d, anchorId));
  const motion: SlideMotion = {
    id,
    kind: 'slide',
    anchorId,
    moverId,
    style,
    fastener,
    axis,
    origin: { x: origin.x, y: origin.y },
    travel: [Math.min(travel[0], travel[1]), Math.max(travel[0], travel[1])],
    mateId,
  };

  d.motions ??= {};
  d.motions[id] = motion;

  const moverRoot = netRoot(d, moverId);
  const rootPanel = d.panels[moverRoot];
  if (rootPanel) {
    rootPanel.mate =
      style === 'tFoot'
        ? {
            id: mateId,
            anchor: { kind: 'face', panelId: anchorId, side: 1, at: { x: origin.x, y: origin.y } },
            mover: { kind: 'edge', panelId: moverId, edge: 'e0' },
            mode: 'motion',
            angleDeg: 90,
            motionId: id,
          }
        : {
            id: mateId,
            anchor: { kind: 'face', panelId: anchorId, side: 1, at: { x: origin.x, y: origin.y } },
            // (a slot's pins are about the board's middle, wherever that is once it is resized)
            mover: { kind: 'face', panelId: moverId, side: 1, ...(style === 'slot' ? {} : { at: { x: B.w / 2, y: B.h / 2 } }) },
            mode: 'motion',
            ...(opts?.angleDeg ? { angleDeg: opts.angleDeg } : {}),
            ...(opts?.gapMm ? { gapMm: opts.gapMm } : {}),
            motionId: id,
          };
  }

  solve(d);
  return motion;
}

/** Add a 1-pin crank-slider (`pinSlot`) allowing simultaneous slide + pivot along a guide slot. */
export function addPinSlotMotion(
  d: Design,
  anchorId: string,
  moverId: string,
  opts?: {
    axis?: P2;
    origin?: P2;
    travel?: [number, number];
    fastener?: FastenerKind;
  },
): PinSlotMotion | null {
  const A = d.panels[anchorId];
  const B = d.panels[moverId];
  if (!A || !B || anchorId === moverId) return null;
  if (!canMountMotion(d, anchorId, moverId)) return null;

  const axis = normP2(opts?.axis ?? { x: 1, y: 0 });
  const origin = opts?.origin ?? { x: A.w / 2, y: A.h / 2 };
  const spanA = Math.abs(axis.x) * A.w + Math.abs(axis.y) * A.h;
  const half = Math.max(15, Math.floor(spanA / 2 - 12));
  const travel: [number, number] = opts?.travel ?? [-half, half];

  const id = newId('mot');
  const mateId = newId('mt');
  const fastener = opts?.fastener ?? defaultFastenerFor(matOf(d, anchorId));
  const motion: PinSlotMotion = {
    id,
    kind: 'pinSlot',
    anchorId,
    moverId,
    fastener,
    axis,
    origin: { x: origin.x, y: origin.y },
    travel: [Math.min(travel[0], travel[1]), Math.max(travel[0], travel[1])],
    mateId,
  };

  d.motions ??= {};
  d.motions[id] = motion;

  const moverRoot = netRoot(d, moverId);
  const rootPanel = d.panels[moverRoot];
  if (rootPanel) {
    rootPanel.mate = {
      id: mateId,
      anchor: { kind: 'face', panelId: anchorId, side: 1, at: { x: origin.x, y: origin.y } },
      mover: { kind: 'face', panelId: moverId, side: 1, at: { x: B.w / 2, y: B.h / 2 } },
      mode: 'motion',
      motionId: id,
    };
  }

  solve(d);
  return motion;
}

export type SnapPreset = 'center' | 'centerX' | 'centerY' | 'e0' | 'e1' | 'e2' | 'e3';

/** Natural opposite edge when joining two rectangular boards edge-to-edge. */
export function oppositeEdgeKey(edge: string): string {
  if (edge === 'e0') return 'e2';
  if (edge === 'e2') return 'e0';
  if (edge === 'e1') return 'e3';
  if (edge === 'e3') return 'e1';
  return 'e0';
}

/** Snap a point in `p`'s local 2D coordinates to its center, horizontal/vertical centerlines, or inset edge midpoint. */
export function snapPointOnPanel(p: Panel, preset: SnapPreset, current: P2 = { x: p.w / 2, y: p.h / 2 }, inset = 8): P2 {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  if (preset === 'center') return { x: round2(p.w / 2), y: round2(p.h / 2) };
  if (preset === 'centerX') return { x: round2(p.w / 2), y: round2(current.y) };
  if (preset === 'centerY') return { x: round2(current.x), y: round2(p.h / 2) };
  const seg = findEdge(p, preset);
  if (!seg) return { x: round2(p.w / 2), y: round2(p.h / 2) };
  const mx = (seg.a.x + seg.b.x) / 2;
  const my = (seg.a.y + seg.b.y) / 2;
  const inw = segInward(seg);
  const safeX = Math.min(Math.max(1, p.w / 2 - 1), inset);
  const safeY = Math.min(Math.max(1, p.h / 2 - 1), inset);
  const x = Math.max(safeX, Math.min(p.w - safeX, mx + inw.x * inset));
  const y = Math.max(safeY, Math.min(p.h - safeY, my + inw.y * inset));
  return { x: round2(x), y: round2(y) };
}

/** Live-update an existing mechanism's connection point, hinge edges, travel, limits, or rest angle and re-solve. */
export function updateMotionPlacement(
  d: Design,
  motionId: string,
  patch: {
    at?: P2;
    moverAt?: P2;
    origin?: P2;
    axis?: P2;
    travel?: [number, number];
    limits?: [number, number];
    edgeA?: string;
    edgeB?: string;
    angleDeg?: number;
    swingStyle?: SwingMotion['style'];
    slideStyle?: SlideMotion['style'];
  },
): boolean {
  const m = d.motions?.[motionId];
  if (!m) return false;
  const A = d.panels[m.anchorId];
  const B = d.panels[m.moverId];
  if (!A || !B) return false;

  const rootPanel = d.panels[netRoot(d, B.id)];

  if (m.kind === 'spin') {
    if (patch.at) m.at = { x: Math.round(patch.at.x * 100) / 100, y: Math.round(patch.at.y * 100) / 100 };
    if (patch.moverAt) m.moverAt = { x: Math.round(patch.moverAt.x * 100) / 100, y: Math.round(patch.moverAt.y * 100) / 100 };
    if (patch.limits) m.limits = [Math.min(patch.limits[0], patch.limits[1]), Math.max(patch.limits[0], patch.limits[1])];
    if (rootPanel?.mate) {
      if (rootPanel.mate.anchor.kind === 'face') rootPanel.mate.anchor.at = { ...m.at };
      if (rootPanel.mate.mover.kind === 'face') rootPanel.mate.mover.at = { ...(m.moverAt ?? { x: B.w / 2, y: B.h / 2 }) };
      if (patch.angleDeg !== undefined) rootPanel.mate.angleDeg = patch.angleDeg;
    }
  } else if (m.kind === 'swing') {
    if (patch.swingStyle) m.style = patch.swingStyle;
    if (patch.edgeA !== undefined) {
      if (patch.edgeA === 'face') delete m.edgeA;
      else m.edgeA = patch.edgeA;
    }
    if (patch.edgeB !== undefined) m.edgeB = patch.edgeB;
    if (patch.limits) m.limits = [Math.min(patch.limits[0], patch.limits[1]), Math.max(patch.limits[0], patch.limits[1])];
    if (rootPanel?.mate && netRoot(d, A.id) !== netRoot(d, B.id)) {
      const useFace = !m.edgeA;
      rootPanel.mate.anchor = useFace
        ? { kind: 'face', panelId: A.id, side: 1 }
        : { kind: 'edge', panelId: A.id, edge: m.edgeA! };
      rootPanel.mate.mover = { kind: 'edge', panelId: B.id, edge: m.edgeB ?? 'e0' };
      if (patch.angleDeg !== undefined) rootPanel.mate.angleDeg = patch.angleDeg;
      else if (useFace && rootPanel.mate.angleDeg === 0) rootPanel.mate.angleDeg = 90;
    }
  } else {
    if (m.kind === 'slide' && patch.slideStyle) m.style = patch.slideStyle;
    if (patch.origin) m.origin = { x: Math.round(patch.origin.x * 100) / 100, y: Math.round(patch.origin.y * 100) / 100 };
    if (patch.axis) m.axis = normP2(patch.axis);
    if (patch.travel) m.travel = [Math.min(patch.travel[0], patch.travel[1]), Math.max(patch.travel[0], patch.travel[1])];
    if (rootPanel?.mate) {
      if (rootPanel.mate.anchor.kind === 'face') rootPanel.mate.anchor.at = { ...m.origin };
      if (m.kind === 'slide' && m.style === 'tFoot') {
        rootPanel.mate.mover = { kind: 'edge', panelId: B.id, edge: 'e0' };
        rootPanel.mate.angleDeg = 90;
      } else if (m.kind === 'slide' && m.style === 'slot') {
        rootPanel.mate.mover = { kind: 'face', panelId: B.id, side: 1 };
        if (patch.angleDeg !== undefined) rootPanel.mate.angleDeg = patch.angleDeg;
      } else {
        rootPanel.mate.mover = { kind: 'face', panelId: B.id, side: 1, at: { x: B.w / 2, y: B.h / 2 } };
        rootPanel.mate.angleDeg = 0;
      }
    }
  }

  solve(d);
  return true;
}

/** Remove a motion, its generated cuts, linked couplings, mate link, non-grown static link, and uncustomized helper parts. */
export function removeMotion(d: Design, motionId: string): void {
  if (!d.motions?.[motionId]) return;
  const m = d.motions[motionId];
  delete d.motions[motionId];

  const prefix = motionDetailPrefix(motionId);
  for (const p of Object.values(d.panels)) {
    p.details = p.details.filter((dt) => !dt.id.startsWith(prefix));
    if (p.mate?.motionId === motionId) delete p.mate;
  }
  for (const [cid, c] of Object.entries(d.connections)) {
    if (!c.grown && ((c.a.panelId === m.anchorId && c.b.panelId === m.moverId) || (c.a.panelId === m.moverId && c.b.panelId === m.anchorId))) {
      delete d.connections[cid];
    }
  }
  for (const [cid, cp] of Object.entries(d.couplings ?? {})) {
    if (cp.driverMotionId === motionId || cp.followerMotionId === motionId) delete d.couplings![cid];
  }
  for (const hp of Object.values(d.panels)) {
    if (hp.mechHelper?.motionId === motionId) {
      if (!hp.mechHelper.customized) removePanelRecord(d, hp.id);
      else delete hp.mechHelper;
    }
  }
  // Remove derived knuckle helpers if motion removed
  for (const suffix of ['kn0', 'kn1', 'kn2', 'hpin']) {
    const kid = `mh_${motionId}_${suffix}`;
    const kp = d.panels[kid];
    if (kp && (!kp.mechHelper || kp.mechHelper.motionId === motionId) && !kp.mechHelper?.customized) {
      removePanelRecord(d, kid);
    }
  }
  solve(d);
}

function hasCompatibleCut(p: Panel, cx: number, cy: number, shape: 'circle' | 'rect', targetSize: number): boolean {
  return p.details.some(
    (dt) =>
      dt.op === 'cut' &&
      !dt.id.startsWith('mot:') &&
      dt.shape === shape &&
      Math.hypot(dt.cx - cx, dt.cy - cy) <= 0.5 &&
      Math.abs(dt.w - targetSize) <= 0.6 &&
      Math.abs(dt.h - targetSize) <= 0.6,
  );
}

/** Find a clean floor X coordinate to park derived helper pieces without touching main boards. */
function helperParkX(d: Design): number {
  let maxX = 0;
  for (const p of Object.values(d.panels)) {
    if (p.mechHelper) continue;
    const xEnd = p.frame.o[0] + Math.max(0, p.frame.u[0] * p.w) + Math.max(0, p.frame.v[0] * p.h);
    if (xEnd > maxX) maxX = xEnd;
  }
  return Math.round(maxX + 25);
}

function buildSnapPinPts(shaftW: number, totalLen: number, headW: number, barb: number, rampLen: number): P2[] {
  const hw = headW / 2;
  const sw = shaftW / 2;
  const headH = Math.max(shaftW, 3);
  const neckY = headH;
  const tipY = headH + totalLen;
  const shoulderY = Math.max(neckY + 1.5, tipY - rampLen);
  return [
    { x: hw - hw, y: 0 },
    { x: headW, y: 0 },
    { x: headW, y: headH },
    { x: hw + sw, y: neckY },
    { x: hw + sw, y: shoulderY - 0.5 },
    { x: hw + sw + barb, y: shoulderY },
    { x: hw + sw * 0.7, y: tipY },
    { x: hw - sw * 0.7, y: tipY },
    { x: hw - sw - barb, y: shoulderY },
    { x: hw - sw, y: shoulderY - 0.5 },
    { x: hw - sw, y: neckY },
    { x: 0, y: headH },
  ];
}

function upsertHelperPanel(
  d: Design,
  id: string,
  motionId: string,
  role: MechHelperRole,
  pts: P2[],
  hole: Detail | null,
  x: number,
  z: number,
  namePrefix: string,
): string {
  const existing = d.panels[id];
  if (existing?.mechHelper?.customized) return id;
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const normPts = pts.map((q) => ({ x: Math.round((q.x - minX) * 1000) / 1000, y: Math.round((q.y - minY) * 1000) / 1000 }));
  const w = Math.max(...normPts.map((q) => q.x));
  const h = Math.max(...normPts.map((q) => q.y));
  const sketch = { kind: 'poly' as const, pts: normPts, edgeIds: normPts.map((_, i) => `e${i}`) };

  if (!existing) {
    d.panels[id] = {
      id,
      name: `${namePrefix}`,
      w,
      h,
      sketch,
      frame: GROUND_FRAME(x, z),
      details: hole ? [hole] : [],
      mechHelper: { motionId, role },
    };
    d.order.push(id);
    d.pieces[id] = { quantity: 1 };
  } else {
    existing.w = w;
    existing.h = h;
    existing.sketch = sketch;
    existing.details = hole ? [hole] : [];
    existing.mechHelper = { motionId, role };
  }
  return id;
}

function hingeCutSites(p: Panel, edgeKey: string | undefined, inset: number): { c0: P2; c1: P2; mid: P2; tangent: P2; inward: P2; len: number } {
  const seg = edgeKey ? findEdge(p, edgeKey) : undefined;
  if (seg) {
    const dx = seg.b.x - seg.a.x;
    const dy = seg.b.y - seg.a.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const inward = segInward(seg);
    const mx = (seg.a.x + seg.b.x) / 2 + inward.x * inset;
    const my = (seg.a.y + seg.b.y) / 2 + inward.y * inset;
    const halfSpread = Math.min(len * 0.25, 16);
    return {
      c0: { x: mx - tx * halfSpread, y: my - ty * halfSpread },
      c1: { x: mx + tx * halfSpread, y: my + ty * halfSpread },
      mid: { x: mx, y: my },
      tangent: { x: tx, y: ty },
      inward,
      len,
    };
  }
  const cx = p.w / 2;
  const cy = Math.min(p.h / 2, Math.max(inset, 6));
  const halfSpread = Math.min(p.w * 0.25, 16);
  return {
    c0: { x: cx - halfSpread, y: cy },
    c1: { x: cx + halfSpread, y: cy },
    mid: { x: cx, y: cy },
    tangent: { x: 1, y: 0 },
    inward: { x: 0, y: 1 },
    len: p.w,
  };
}

function buildStandingKnuckle(R: number, leaf: number, h: number): { pts: P2[]; cx: number; cy: number } {
  const cx = R + leaf;
  const cy = h;
  const pts: P2[] = [{ x: 0, y: 0 }, { x: cx + R, y: 0 }];
  const n = 10;
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n;
    pts.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
  }
  pts.push({ x: 0, y: Math.max(2, h - R * 0.25) });
  return { pts, cx, cy };
}

/**
 * Reconcile all motion bores, mortises, knuckles, rails, and sheet-cut helper parts inside `solveOnce` (M1+).
 * Never invokes recursive `solve(d)`.
 */
export function reconcileMotions(d: Design): void {
  const parkX = helperParkX(d);
  let slotIdx = 0;

  for (const m of Object.values(d.motions ?? {})) {
    const prefix = motionDetailPrefix(m.id);
    // Strip prior generated cuts belonging to this motion across all panels
    for (const p of Object.values(d.panels)) {
      if (p.details.some((dt) => dt.id.startsWith(prefix))) {
        p.details = p.details.filter((dt) => !dt.id.startsWith(prefix));
      }
    }

    const A = d.panels[m.anchorId];
    const B = d.panels[m.moverId];
    if (!A || !B) continue;

    if (m.kind === 'swing') {
      const hpinId = `mh_${m.id}_hpin`;
      const knIds = [`mh_${m.id}_kn0`, `mh_${m.id}_kn1`, `mh_${m.id}_kn2`] as const;
      const dropSwingHelpers = (ids: readonly string[]) => {
        for (const hid of ids) {
          const hp = d.panels[hid];
          if (hp?.mechHelper?.motionId === m.id && !hp.mechHelper.customized) removePanelRecord(d, hid);
        }
      };
      const mA = matOf(d, A.id);
      const tA = tOf(d, A.id);
      const tB = tOf(d, B.id);
      const t = Math.round(Math.max(tA, tB) * 1000) / 1000;

      if (m.style === 'living') {
        dropSwingHelpers([hpinId, ...knIds]);
        const seg = findEdge(A, m.edgeA ?? 'e0');
        const L = seg ? Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y) : Math.min(A.w, B.w);
        const layout = slitLayout(mA, L);
        if (seg && layout) {
          const tx = (seg.b.x - seg.a.x) / (L || 1);
          const ty = (seg.b.y - seg.a.y) / (L || 1);
          const inw = segInward(seg);
          const bridge = hingeBridge(mA);
          const pitch = minSlitSpacing(mA) + 0.8;
          const rotDeg = Math.round((Math.atan2(ty, tx) * 180) / Math.PI);
          for (let col = 0; col < 3; col++) {
            const bandOff = bridge * 0.5 + col * pitch;
            for (let row = 0; row < layout.n; row++) {
              const along = bridge + layout.S / 2 + row * (layout.S + bridge) + (col % 2 === 1 ? layout.S * 0.25 : 0);
              if (along > L - bridge / 2) continue;
              const cx = seg.a.x + tx * along + inw.x * bandOff;
              const cy = seg.a.y + ty * along + inw.y * bandOff;
              A.details.push({
                id: `${prefix}slit_${col}_${row}`,
                shape: 'rect',
                op: 'cut',
                cx: Math.round(cx * 100) / 100,
                cy: Math.round(cy * 100) / 100,
                w: Math.max(2, Math.round(layout.S * 0.65 * 100) / 100),
                h: 0.4,
                rot: rotDeg,
                through: false,
              });
            }
          }
        }
        const stale = d.panels[hpinId];
        if (stale?.mechHelper?.motionId === m.id && !stale.mechHelper.customized) removePanelRecord(d, hpinId);
        delete m.helperIds;
        continue;
      }

      if (m.style === 'knuckle') {
        const bPlay = borePlay(mA);
        const boreD = Math.round((t * Math.SQRT2 + bPlay) * 1000) / 1000;
        const { host: hostD, rotor: rotorD } = splitPinBores(SPLIT_PIN_SHAFT_D, mA.runningClearance);
        const pinHoleD = m.fastener === 'self' ? boreD : rotorD;
        const webA = Math.max(minWeb(mA), minWeb(matOf(d, B.id))) + 0.5;
        const inset = Math.max(boreD, pinHoleD) / 2 + webA;
        const rootMate = d.panels[netRoot(d, B.id)]?.mate;
        const anchorIsFace = !m.edgeA || rootMate?.anchor.kind === 'face';
        const sitesA = hingeCutSites(A, anchorIsFace ? undefined : m.edgeA, inset);
        const sitesB = hingeCutSites(B, m.edgeB ?? 'e0', inset);

        const knR = Math.round((pinHoleD / 2 + Math.max(2.5, 0.8 * t)) * 1000) / 1000;
        const knH = Math.round((knR + 0.5) * 1000) / 1000;
        const knLeaf = Math.max(8, 3 * t);
        const knShape = buildStandingKnuckle(knR, knLeaf, knH);

        if (m.fastener === 'self') {
          // Two t x t square outer-knuckle mortises on anchor, round inner-knuckle bore on mover,
          // 3 standing knuckle boards (2 outer square-lock, 1 inner round-journal) + 1 flat axial split-barb hinge pin.
          for (const [idx, pt] of [sitesA.c0, sitesA.c1].entries()) {
            A.details.push({
              id: `${prefix}km${idx}`,
              shape: 'rect',
              op: 'cut',
              cx: Math.round(pt.x * 100) / 100,
              cy: Math.round(pt.y * 100) / 100,
              w: t,
              h: t,
              through: false,
            });
          }
          B.details.push({
            id: `${prefix}kb0`,
            shape: 'circle',
            op: 'cut',
            cx: Math.round(sitesB.mid.x * 100) / 100,
            cy: Math.round(sitesB.mid.y * 100) / 100,
            w: boreD,
            h: boreD,
            through: false,
          });
          const totalLen = 3 * t + 2 * KNUCKLE_PLAY + snapDepth(mA);
          const headW = Math.max(t * 2.5, t + 4);
          const pinPts = buildSnapPinPts(t, totalLen, headW, barbHeight(mA), Math.max(2, snapDepth(mA) * 0.8));
          const zOff = slotIdx * 36;
          slotIdx++;
          upsertHelperPanel(d, hpinId, m.id, 'hingePin', pinPts, null, parkX, zOff, `HingePin ${slotIdx}`);
          const knStep = knShape.cx + knR + 6;
          for (const [kIdx, kid] of knIds.entries()) {
            const isInner = kIdx === 2;
            const hole: Detail = isInner
              ? { id: `${prefix}kh_${kIdx}`, shape: 'circle', op: 'cut', cx: knShape.cx, cy: knShape.cy, w: boreD, h: boreD, through: false }
              : { id: `${prefix}kh_${kIdx}`, shape: 'rect', op: 'cut', cx: knShape.cx, cy: knShape.cy, w: t, h: t, through: false };
            upsertHelperPanel(d, kid, m.id, 'knuckle', knShape.pts, hole, parkX + headW + 8 + kIdx * knStep, zOff, `Knuckle ${slotIdx}.${kIdx + 1}`);
          }
          m.helperIds = [hpinId, ...knIds];
        } else {
          for (const [idx, pt] of [sitesA.c0, sitesA.c1].entries()) {
            A.details.push({
              id: `${prefix}kh${idx}`,
              shape: 'circle',
              op: 'cut',
              cx: Math.round(pt.x * 100) / 100,
              cy: Math.round(pt.y * 100) / 100,
              w: hostD,
              h: hostD,
              through: false,
            });
          }
          B.details.push({
            id: `${prefix}kb0`,
            shape: 'circle',
            op: 'cut',
            cx: Math.round(sitesB.mid.x * 100) / 100,
            cy: Math.round(sitesB.mid.y * 100) / 100,
            w: rotorD,
            h: rotorD,
            through: false,
          });
          dropSwingHelpers([hpinId]);
          const zOff = slotIdx * 36;
          slotIdx++;
          const knStep = knShape.cx + knR + 6;
          for (const [kIdx, kid] of knIds.entries()) {
            const dia = kIdx === 2 ? rotorD : hostD;
            const hole: Detail = { id: `${prefix}kh_${kIdx}`, shape: 'circle', op: 'cut', cx: knShape.cx, cy: knShape.cy, w: dia, h: dia, through: false };
            upsertHelperPanel(d, kid, m.id, 'knuckle', knShape.pts, hole, parkX + kIdx * knStep, zOff, `Knuckle ${slotIdx}.${kIdx + 1}`);
          }
          m.helperIds = [...knIds];
        }
        continue;
      }

      // 'crease' or 'pinLid': clean up any stale axial hinge pin or knuckle helpers
      dropSwingHelpers([hpinId, ...knIds]);
      delete m.helperIds;
      continue;
    }

    if (m.kind === 'slide' || m.kind === 'pinSlot') {
      const mA = matOf(d, A.id);
      const tA = tOf(d, A.id);
      const tB = tOf(d, B.id);
      const t = Math.round(Math.max(tA, tB) * 1000) / 1000;
      const play = runningPlay(mA);
      const bPlay = borePlay(mA);
      const spBores = splitPinBores(SPLIT_PIN_SHAFT_D, mA.runningClearance);
      const u = normP2(m.axis);
      const n = { x: -u.y, y: u.x };
      const rotDeg = Math.round((Math.atan2(u.y, u.x) * 180) / Math.PI * 100) / 100;
      const travelSpan = Math.abs(m.travel[1] - m.travel[0]);
      const midTravel = (m.travel[0] + m.travel[1]) / 2;
      const midX = m.origin.x + u.x * midTravel;
      const midY = m.origin.y + u.y * midTravel;

      const helperRect = (w: number, h: number): P2[] => [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
      ];
      const dropHelpers = (ids: string[]) => {
        for (const hid of ids) {
          const hp = d.panels[hid];
          if (hp?.mechHelper?.motionId === m.id && !hp.mechHelper.customized) removePanelRecord(d, hid);
        }
      };

      const guideLId = `mh_${m.id}_guideL`;
      const guideRId = `mh_${m.id}_guideR`;
      const coverId = `mh_${m.id}_cover`;
      const stopId = `mh_${m.id}_stop`;
      const bridgeId = `mh_${m.id}_bridge`;
      const pin1Id = `mh_${m.id}_pin`;
      const pin2Id = `mh_${m.id}_pin2`;
      const washerId = `mh_${m.id}_washer`;

      if (m.kind === 'slide' && m.style === 'rails') {
        dropHelpers([bridgeId, pin1Id, pin2Id, washerId]);
        const carriageL = Math.abs(u.x) * B.w + Math.abs(u.y) * B.h;
        const carriageW = Math.abs(n.x) * B.w + Math.abs(n.y) * B.h;
        const trackLen = Math.round(Math.max(carriageL + travelSpan + 2 * play, carriageL + 20) * 100) / 100;
        const guideW = Math.max(8, Math.round(2.5 * t * 100) / 100);
        const lat = carriageW / 2 + play + guideW / 2;
        const endSpread = Math.max(t + 2, trackLen / 2 - Math.max(6, 2 * t));

        // Mounting mortises on anchor for left/right guide strips (non-through local cuts)
        for (const [sideIdx, sign] of [
          ['L', 1],
          ['R', -1],
        ] as const) {
          for (const [endIdx, endS] of [-endSpread, endSpread].entries()) {
            const cx = midX + n.x * (lat * sign) + u.x * endS;
            const cy = midY + n.y * (lat * sign) + u.y * endS;
            A.details.push({
              id: `${prefix}gm${sideIdx}${endIdx}`,
              shape: 'rect',
              op: 'cut',
              cx: Math.round(cx * 100) / 100,
              cy: Math.round(cy * 100) / 100,
              w: Math.max(6, 2 * t),
              h: t,
              rot: rotDeg,
              through: false,
            });
          }
        }

        const totalCoverW = Math.round((carriageW + 2 * play + 2 * guideW) * 100) / 100;
        const coverL = Math.round(Math.min(trackLen, Math.max(12, 3 * guideW)) * 100) / 100;
        const stopH = Math.max(10, Math.round(3 * t * 100) / 100);
        const zOff = slotIdx * 36;
        slotIdx++;

        upsertHelperPanel(d, guideLId, m.id, 'railGuide', helperRect(trackLen, guideW), null, parkX, zOff, `GuideL ${slotIdx}`);
        upsertHelperPanel(d, guideRId, m.id, 'railGuide', helperRect(trackLen, guideW), null, parkX, zOff + guideW + 4, `GuideR ${slotIdx}`);
        upsertHelperPanel(d, coverId, m.id, 'railCover', helperRect(totalCoverW, coverL), null, parkX + trackLen + 8, zOff, `Cover ${slotIdx}`);
        upsertHelperPanel(d, stopId, m.id, 'railStop', helperRect(totalCoverW, stopH), null, parkX + trackLen + 8, zOff + coverL + 4, `Stop ${slotIdx}`);
        m.helperIds = [guideLId, guideRId, coverId, stopId];
      } else if (m.kind === 'slide' && m.style === 'tFoot') {
        dropHelpers([guideLId, guideRId, coverId, stopId, pin1Id, pin2Id, washerId]);
        const slotW = Math.round((travelSpan + t + 2 * play) * 100) / 100;
        const slotH = Math.round((t + 2 * play) * 100) / 100;
        A.details.push({
          id: `${prefix}tslot`,
          shape: 'roundrect',
          op: 'cut',
          cx: Math.round(midX * 100) / 100,
          cy: Math.round(midY * 100) / 100,
          w: Math.max(slotW, slotH + 2),
          h: slotH,
          r: slotH / 2,
          rot: rotDeg,
          through: false,
        });
        const bw = Math.max(14, Math.round(4 * t * 100) / 100);
        const bh = Math.max(12, Math.round(3.5 * t * 100) / 100);
        const zOff = slotIdx * 28;
        slotIdx++;
        upsertHelperPanel(
          d,
          bridgeId,
          m.id,
          'keeperBridge',
          helperRect(bw, bh),
          { id: `${prefix}bh`, shape: 'rect', op: 'cut', cx: bw / 2, cy: bh / 2, w: t, h: t, through: false },
          parkX,
          zOff,
          `TFootKeeper ${slotIdx}`,
        );
        m.helperIds = [bridgeId];
      } else if (m.kind === 'slide' && m.style === 'slot') {
        dropHelpers([guideLId, guideRId, coverId, stopId, washerId]);
        const { along, spacing, pinD } = slotFit(d, m);
        const slotW = Math.round((travelSpan + spacing + pinD) * 100) / 100;

        A.details.push({
          id: `${prefix}slot`,
          shape: 'roundrect',
          op: 'cut',
          cx: Math.round(midX * 100) / 100,
          cy: Math.round(midY * 100) / 100,
          w: Math.max(slotW, pinD + 2),
          h: pinD,
          r: pinD / 2,
          rot: rotDeg,
          through: false,
        });

        // Two spaced guide pins in mover (keeps carriage strictly linear)
        const bCenter = { x: B.w / 2, y: B.h / 2 };
        const hostPinSize = m.fastener === 'self' ? t : spBores.host;
        for (const [pidx, dir] of [-0.5, 0.5].entries()) {
          const bx = bCenter.x + along.x * (spacing * dir);
          const by = bCenter.y + along.y * (spacing * dir);
          B.details.push({
            id: `${prefix}p${pidx}`,
            shape: m.fastener === 'self' ? 'rect' : 'circle',
            op: 'cut',
            cx: Math.round(bx * 100) / 100,
            cy: Math.round(by * 100) / 100,
            w: hostPinSize,
            h: hostPinSize,
            through: false,
          });
        }

        if (m.fastener === 'self') {
          const totalLen = tA + tB + t + snapDepth(mA);
          const headW = Math.max(t * 2.5, t + 4);
          const pinPts = buildSnapPinPts(t, totalLen, headW, barbHeight(mA), Math.max(2, snapDepth(mA) * 0.8));
          const bw = Math.round((spacing + t + 8) * 100) / 100;
          const bh = Math.max(12, Math.round(3.5 * t * 100) / 100);
          const bridgeDetails: Detail = {
            id: `${prefix}kh0`,
            shape: 'rect',
            op: 'cut',
            cx: bw / 2 - spacing / 2,
            cy: bh / 2,
            w: t,
            h: t,
            through: false,
          };
          const zOff = slotIdx * 32;
          slotIdx++;
          upsertHelperPanel(d, pin1Id, m.id, 'snapPin', pinPts, null, parkX, zOff, `SlidePinA ${slotIdx}`);
          upsertHelperPanel(d, pin2Id, m.id, 'snapPin', pinPts, null, parkX + headW + 6, zOff, `SlidePinB ${slotIdx}`);
          upsertHelperPanel(d, bridgeId, m.id, 'keeperBridge', helperRect(bw, bh), bridgeDetails, parkX + (headW + 6) * 2, zOff, `Bridge ${slotIdx}`);
          d.panels[bridgeId]?.details.push({
            id: `${prefix}kh1`,
            shape: 'rect',
            op: 'cut',
            cx: bw / 2 + spacing / 2,
            cy: bh / 2,
            w: t,
            h: t,
            through: false,
          });
          m.helperIds = [pin1Id, pin2Id, bridgeId];
        } else {
          dropHelpers([pin1Id, pin2Id, bridgeId]);
          delete m.helperIds;
        }
      } else {
        // m.kind === 'pinSlot': 1-pin crank-slider (simultaneous slide + pivot)
        dropHelpers([guideLId, guideRId, coverId, stopId, bridgeId, pin2Id]);
        const pinD =
          m.fastener === 'self'
            ? Math.round((t * Math.SQRT2 + bPlay) * 1000) / 1000
            : spBores.rotor;
        const slotW = Math.round((travelSpan + pinD) * 100) / 100;

        A.details.push({
          id: `${prefix}slot`,
          shape: 'roundrect',
          op: 'cut',
          cx: Math.round(midX * 100) / 100,
          cy: Math.round(midY * 100) / 100,
          w: Math.max(slotW, pinD + 2),
          h: pinD,
          r: pinD / 2,
          rot: rotDeg,
          through: false,
        });

        B.details.push({
          id: `${prefix}p0`,
          shape: 'circle',
          op: 'cut',
          cx: B.w / 2,
          cy: B.h / 2,
          w: pinD,
          h: pinD,
          through: false,
        });

        if (m.fastener === 'self') {
          const totalLen = tA + tB + t + snapDepth(mA);
          const headW = Math.max(t * 2.5, t + 4);
          const pinPts = buildSnapPinPts(t, totalLen, headW, barbHeight(mA), Math.max(2, snapDepth(mA) * 0.8));
          const od = Math.max(12, Math.round(3.5 * t * 10) / 10);
          const washerPts = Array.from({ length: 16 }, (_, i) => {
            const ang = (i * 2 * Math.PI) / 16;
            return { x: (od / 2) * (1 + Math.cos(ang)), y: (od / 2) * (1 + Math.sin(ang)) };
          });
          const washerHole: Detail = { id: `${prefix}wh`, shape: 'rect', op: 'cut', cx: od / 2, cy: od / 2, w: t, h: t, through: false };
          const zOff = slotIdx * 28;
          slotIdx++;
          upsertHelperPanel(d, pin1Id, m.id, 'snapPin', pinPts, null, parkX, zOff, `SlotPin ${slotIdx}`);
          upsertHelperPanel(d, washerId, m.id, 'keeperWasher', washerPts, washerHole, parkX + headW + 8, zOff, `SlotWasher ${slotIdx}`);
          m.helperIds = [pin1Id, washerId];
        } else {
          dropHelpers([pin1Id, washerId]);
          delete m.helperIds;
        }
      }
      continue;
    }

    if (m.kind !== 'spin') continue;

    const moverAt = m.moverAt ?? { x: B.w / 2, y: B.h / 2 };
    const pinId = `mh_${m.id}_pin`;
    const washerId = `mh_${m.id}_washer`;

    if (m.fastener === 'self') {
      const mA = matOf(d, A.id);
      const tA = mA.thickness;
      const tB = tOf(d, B.id);
      const t = Math.round(Math.max(tA, tB) * 1000) / 1000;
      const boreD = m.sharedShaft ? t : Math.round((t * Math.SQRT2 + borePlay(mA)) * 1000) / 1000;

      if (!hasCompatibleCut(A, m.at.x, m.at.y, 'rect', t)) {
        A.details.push({
          id: `${prefix}mortise`,
          shape: 'rect',
          op: 'cut',
          cx: m.at.x,
          cy: m.at.y,
          w: t,
          h: t,
          through: false,
        });
      }

      if (m.sharedShaft) {
        if (!hasCompatibleCut(B, moverAt.x, moverAt.y, 'rect', t)) {
          B.details.push({
            id: `${prefix}lock`,
            shape: 'rect',
            op: 'cut',
            cx: moverAt.x,
            cy: moverAt.y,
            w: t,
            h: t,
            through: false,
          });
        }
      } else if (!hasCompatibleCut(B, moverAt.x, moverAt.y, 'circle', boreD)) {
        B.details.push({
          id: `${prefix}bore`,
          shape: 'circle',
          op: 'cut',
          cx: moverAt.x,
          cy: moverAt.y,
          w: boreD,
          h: boreD,
          through: false,
        });
      }

      const totalLen = tA + tB + t + snapDepth(mA);
      const headW = Math.max(t * 2.5, t + 4);
      const barb = barbHeight(mA);
      const pinPts = buildSnapPinPts(t, totalLen, headW, barb, Math.max(2, snapDepth(mA) * 0.8));

      const od = Math.max(12, Math.round(3.5 * t * 10) / 10);
      const nSides = 16;
      const washerPts = Array.from({ length: nSides }, (_, i) => {
        const ang = (i * 2 * Math.PI) / nSides;
        return { x: (od / 2) * (1 + Math.cos(ang)), y: (od / 2) * (1 + Math.sin(ang)) };
      });
      const washerHole: Detail = {
        id: `${prefix}wh`,
        shape: 'rect',
        op: 'cut',
        cx: od / 2,
        cy: od / 2,
        w: t,
        h: t,
        through: false,
      };

      const zOff = slotIdx * 28;
      slotIdx++;
      upsertHelperPanel(d, pinId, m.id, 'snapPin', pinPts, null, parkX, zOff, `Pin ${slotIdx}`);
      upsertHelperPanel(d, washerId, m.id, 'keeperWasher', washerPts, washerHole, parkX + headW + 8, zOff, `Washer ${slotIdx}`);
      m.helperIds = [pinId, washerId];
    } else {
      // 'splitPin': 3.5 mm classroom split pin (סיכה מתפצלת), local non-through cuts only
      const shaftD = m.shaftD ?? SPLIT_PIN_SHAFT_D;
      const { host: hostD, rotor: rotorD } = splitPinBores(shaftD, matOf(d, A.id).runningClearance);

      if (!hasCompatibleCut(A, m.at.x, m.at.y, 'circle', hostD)) {
        A.details.push({
          id: `${prefix}host`,
          shape: 'circle',
          op: 'cut',
          cx: m.at.x,
          cy: m.at.y,
          w: hostD,
          h: hostD,
          through: false,
        });
      }
      if (!hasCompatibleCut(B, moverAt.x, moverAt.y, 'circle', rotorD)) {
        B.details.push({
          id: `${prefix}rotor`,
          shape: 'circle',
          op: 'cut',
          cx: moverAt.x,
          cy: moverAt.y,
          w: rotorD,
          h: rotorD,
          through: false,
        });
      }

      // Clean up any stale uncustomized 'self' helper panels if fastener switched to 'splitPin'
      for (const hid of [pinId, washerId]) {
        const hp = d.panels[hid];
        if (hp?.mechHelper?.motionId === m.id && !hp.mechHelper.customized) {
          removePanelRecord(d, hid);
        }
      }
      delete m.helperIds;
    }
  }
}

/** Count laser-cut vs purchased classroom split-pin fasteners across all motions. */
export function motionHardwareSummary(d: Design): { selfPinCount: number; splitPinCount: number; splitPinDiameter: number } {
  let selfPinCount = 0;
  let splitPinCount = 0;
  let splitPinDiameter = SPLIT_PIN_SHAFT_D;
  for (const m of Object.values(d.motions ?? {})) {
    if (m.fastener === 'self') selfPinCount++;
    else {
      splitPinCount++;
      if (m.kind === 'spin' && m.shaftD) splitPinDiameter = m.shaftD;
    }
  }
  return { selfPinCount, splitPinCount, splitPinDiameter };
}
