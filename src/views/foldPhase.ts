// Multi-phase fold slider (Wave 2.5): designs with a stage-opening lid or top
// flaps fold smoothly from Flat (0) to Closed (CLOSED_STOP = 0.72), then smoothly
// open the lid/flaps from Closed (0.72) to Open (1.0), eliminating the instant
// lid jump at foldT = 0.999. Pure, Node-safe module.
import type { Design } from '../model/types';
import { assembleClose, assembleFold, boardSequence } from '../easy/assemble';
import { boxLid } from '../easy/lid';
import { pillowOf } from './bowMesh';
import { madeLids, wrapLid } from './pose';

/** Fold slider value where the box body is fully folded and the lid/top flaps are completely shut. */
export const CLOSED_STOP = 0.72;

/** Magnetic snap radius around CLOSED_STOP on the fold slider. */
export const SNAP_EPS = 0.035;

export type FoldPhase = 'unfold' | 'closed' | 'lid' | 'open';

export type FoldPhases = {
  bodyFold: number;
  closeK: number | undefined;
  hasLid: boolean;
  isClosed: boolean;
  phase: FoldPhase;
};

/**
 * Staged lid-opening curve for `closeK ∈ [0, 1]` (1 = shut, 0 = open):
 * the hinged lid and its tuck lip open FIRST over `closeK: 1.0 -> 0.25`,
 * clearing the side dust flaps before they begin swinging out.
 */
export function lidCloseProgress(closeK: number): number {
  return Math.max(0, Math.min(1, (closeK - 0.25) / 0.75));
}

/**
 * Staged dust-flap opening curve for `closeK ∈ [0, 1]` (1 = shut, 0 = open):
 * side dust flaps stay tucked (`1`) while the lid clears (`closeK ∈ [0.55, 1.0]`),
 * then swing open smoothly over `closeK: 0.55 -> 0.0`.
 */
export function dustCloseProgress(closeK: number): number {
  return Math.max(0, Math.min(1, closeK / 0.55));
}

/**
 * A box's top end flaps open in pairs (the owner, 8 December 2026): the two opposite flaps folded last (on top,
 * a sealed carton's front and back) open first over `closeK: 1.0 -> 0.5`, then the other two over `0.5 -> 0.0`.
 * Going together runs it backwards, so the under pair closes first. `first`: the pair that opens first.
 */
export function pairCloseProgress(closeK: number, first: boolean): number {
  return Math.max(0, Math.min(1, first ? (closeK - 0.5) / 0.5 : closeK / 0.5));
}

/**
 * Whether the design has a lid or top flaps that open on the 3D stage after the
 * body is folded (hinged/arched tray lids, hinged top end flaps, wrap lids, or
 * made-model lids). Pillow packs keep their own `bowSplit` mapping.
 */
export function hasStageLid(d: Design): boolean {
  if (pillowOf(d) !== null) return false;
  for (const t of Object.values(d.trays ?? {})) {
    if (t.lidOf) continue;
    const k = boxLid(d, t.id).kind;
    if (k === 'hinged' || k === 'arched') return true;
  }
  for (const c of Object.values(d.connections)) {
    if (c.id.startsWith('end:') && c.geom?.flaps3d.some((f) => f.endOf === 'top' && !!f.hinge)) return true;
  }
  if (wrapLid(d) !== null) return true;
  if (madeLids(d).length > 0) return true;
  return false;
}

/**
 * Split the single fold slider value `foldT` (0..1) into:
 * - `bodyFold`: how far the net body has folded (0 flat -> 1 folded)
 * - `closeK`: how shut stage-opening lids/top flaps are (1 shut -> 0 open), or `undefined` if not applicable
 * - `hasLid`: whether the two-phase mapping is active
 * - `isClosed`: whether the slider is sitting at the Closed stop
 * - `phase`: `'unfold' | 'closed' | 'lid' | 'open'` for stage hint messaging
 */
export function foldPhases(d: Design, foldT: number, assemble: number | null = null): FoldPhases {
  const hasLid = hasStageLid(d);
  const phase: FoldPhase =
    foldT >= 0.999
      ? 'open'
      : hasLid && Math.abs(foldT - CLOSED_STOP) <= 0.025
        ? 'closed'
        : hasLid && foldT > CLOSED_STOP + 0.025
          ? 'lid'
          : 'unfold';
  // a model of boards: nothing folds, its boards come in one after another and a lid stays as it is shown
  if (assemble !== null && boardSequence(d)) return { bodyFold: 1, closeK: 0, hasLid, isClosed: false, phase };
  if (assemble !== null) {
    return {
      bodyFold: assembleFold(assemble),
      closeK: assembleClose(assemble),
      hasLid,
      isClosed: false,
      phase,
    };
  }
  if (!hasLid) {
    return { bodyFold: foldT, closeK: undefined, hasLid: false, isClosed: false, phase };
  }
  if (foldT <= CLOSED_STOP) {
    const bodyFold = Math.max(0, Math.min(1, foldT / CLOSED_STOP));
    return {
      bodyFold,
      closeK: 1,
      hasLid: true,
      isClosed: foldT >= CLOSED_STOP - 0.005,
      phase,
    };
  }
  const lidOpen = Math.max(0, Math.min(1, (foldT - CLOSED_STOP) / (1 - CLOSED_STOP)));
  return {
    bodyFold: 1,
    closeK: 1 - lidOpen,
    hasLid: true,
    isClosed: false,
    phase,
  };
}

/** Magnetically snap raw slider values to Flat (0), Closed (CLOSED_STOP), or Open (1) when the design has a stage lid. */
export function snapFoldSlider(d: Design, raw: number): number {
  if (!hasStageLid(d)) return raw;
  if (Math.abs(raw - CLOSED_STOP) <= SNAP_EPS) return CLOSED_STOP;
  if (raw <= 0.015) return 0;
  if (raw >= 0.985) return 1;
  return raw;
}
