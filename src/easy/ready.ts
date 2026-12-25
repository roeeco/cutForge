// One finish (ONE_FRAME_PLAN.md U10; EDITOR_CLARITY_PLAN.md §3 & §8.2): whether the design is ready to cut, worked out
// once for the badge, Guided's dot on the Cut tab, the Cut step's card, and live checks at final file actions.
import { cutDesign } from '../templates/optimise';
import { useDeferredValue, useMemo } from 'react';
import { useStore } from '../store/store';
import { validateOrNull, type Issue } from '../model/validate';
import type { Design } from '../model/types';
import { prepareExport, type KerfMode, type PrepError } from '../export/prepare';
import { outputStatus, type OutputStatus } from '../make/can';
import { pieceCopies } from '../model/pack';
import { blocking } from './fix';

export type Ready = {
  /** The design checked (the live one, deferred while it changes). */
  d: Design;
  /** Shared sculpture/board output status. */
  output: OutputStatus;
  /** Its problems and notes; null when it cannot be checked (the editor's recovery card says so, BUGFIX_PLAN B4). */
  issues: Issue[] | null;
  /** What stops the cut (geometry/validation blockers). */
  blockers: Issue[];
  /** Pieces that fail kerf compensation in the checked kerf mode. */
  kerfErrors: PrepError[];
  /** True while deferred rendering is catching up with the live design. */
  checking?: boolean;
  ok: boolean;
  /** Nothing to cut yet (no board; a shapes design before Make). */
  empty: boolean;
};

export function readyOf(d: Design, kerfMode: KerfMode = 'compensated'): Omit<Ready, 'd'> {
  const output = outputStatus(d);
  if (output === 'empty-shapes' || output === 'unmade') {
    return { output, issues: [], blockers: [], kerfErrors: [], ok: false, empty: true };
  }
  if (output === 'stale') {
    const empty = !d.order.length;
    const issues = empty ? [] : validateOrNull(d);
    const blockers = (issues ?? []).filter(blocking);
    return { output, issues, blockers, kerfErrors: [], ok: false, empty: false };
  }
  let empty = !d.order.length;
  if (output === 'waffle') {
    try {
      empty = pieceCopies(d).length === 0;
    } catch {
      return { output, issues: null, blockers: [], kerfErrors: [], ok: false, empty: true };
    }
  }
  // the dieline that is cut (*Optimise*): it stands in for the design's own, its problems too
  const cut = cutDesign(d);
  const found = empty ? [] : validateOrNull(cut);
  // (of the optimised dieline only what stops it: its notes are about boards the design does not have)
  const issues = cut === d ? found : (found?.filter(blocking) ?? null);
  const blockers = (issues ?? []).filter(blocking);
  let kerfErrors: PrepError[] = [];
  if (!empty && issues !== null && kerfMode === 'compensated') {
    try {
      kerfErrors = prepareExport(cut, 'compensated', undefined, undefined, { boxes: true }).errors;
    } catch {
      kerfErrors = [];
    }
  }
  return { output, issues, blockers, kerfErrors, ok: !empty && blockers.length === 0 && kerfErrors.length === 0, empty };
}

/** Non-deferred check against the live store design for final export, print, or submit actions. */
export function liveReadyOf(d: Design = useStore.getState().design, kerfMode: KerfMode = 'compensated'): Ready {
  return { d, ...readyOf(d, kerfMode) };
}

// one check for each design, shared by the badge, the tabs and the Cut card (each used to run its own)
const checked = new WeakMap<Design, Partial<Record<KerfMode, Omit<Ready, 'd'>>>>();
function readyShared(d: Design, kerfMode: KerfMode): Omit<Ready, 'd'> {
  const by = checked.get(d) ?? {};
  checked.set(d, by);
  return (by[kerfMode] ??= readyOf(d, kerfMode));
}

/**
 * The design the check follows: during a drag (a grow, an outline edit, a move) the design as it was when the drag
 * began, so the whole check (validation and the cut file's kerf) is not worked out again on every step of the drag,
 * which made dragging sluggish (the owner, 22 December 2026); it catches up when the drag ends.
 */
export const settledDesign = (s: { design: Design; txnBase: Design | null }) => s.txnBase ?? s.design;

export function useReady(kerfMode: KerfMode = 'compensated'): Ready {
  const live = useStore(settledDesign);
  const d = useDeferredValue(live);
  const checking = live !== d;
  return useMemo(() => ({ d, ...readyShared(d, kerfMode), checking }), [d, kerfMode, checking]);
}
