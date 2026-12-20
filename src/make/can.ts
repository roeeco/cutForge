// What a Make asks of its material, and whether the shapes changed since they were made
// (ONE_FRAME_PLAN.md U1): light, with no kernel, so the stage bar's outcome buttons can say
// both before anything loads.
import type { Design, MaterialProfile } from '../model/types';
import { MATERIALS, CARD_FOLD_MAX } from '../model/materials';
import { solidKey } from '../sculpt/build';
import { facesChanged } from './faces';

/** Can this material make it? Fold it: card that folds, or corrugated; boards: plywood or corrugated. */
export function canMake(as: 'fold' | 'boards', m: Pick<MaterialProfile, 'kind' | 'thickness'>): boolean {
  if (as === 'fold') return (m.kind === 'card' && m.thickness <= CARD_FOLD_MAX + 1e-9) || m.kind === 'corrugated';
  return m.kind === 'plywood' || m.kind === 'corrugated';
}

/** The material a one-click Make switches to when the design's cannot make it (card, or plywood 3 mm); null: the design's own. */
export function materialFor(as: 'fold' | 'boards', m: Pick<MaterialProfile, 'kind' | 'thickness'>): MaterialProfile | null {
  if (canMake(as, m)) return null;
  return as === 'fold' ? MATERIALS[0] : MATERIALS[3];
}

/** The shapes changed since they were made, or a side was opened or closed on them (U2): *Update from shape* (milestone 129), and a Make button remakes (U1, T2). */
export const shapesChanged = (d: Design) => (!!d.make && !!d.sculpt && d.make.shapeKey !== undefined && d.make.shapeKey !== solidKey(d.sculpt)) || facesChanged(d);

export type OutputStatus = 'plain' | 'empty-shapes' | 'unmade' | 'waffle' | 'stale' | 'current';

/**
 * Shared result status for every navigation, badge, Cut card, export, submit, print, and batch entry point
 * (EDITOR_CLARITY_PLAN.md §3). Kernel-free so board sessions and lightweight shells can call it directly.
 */
export function outputStatus(d: Design): OutputStatus {
  if (d.kind !== 'waffle') return 'plain';
  if (!d.sculpt?.order.length) return 'empty-shapes';
  if (d.outcome === 'waffle') return 'waffle';
  if (!d.outcome || (!d.order.length && !d.make)) return 'unmade';
  if (shapesChanged(d)) return 'stale';
  return 'current';
}

/** True when a sculpture design cannot produce up-to-date manufacturing output yet. */
export function isStaleOrUnmade(d: Design): boolean {
  const s = outputStatus(d);
  return s === 'empty-shapes' || s === 'unmade' || s === 'stale';
}
