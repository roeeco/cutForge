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
