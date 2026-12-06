// A carton's ends from its words (STANDARD_LIBRARY_PLAN.md L5): kept apart from the structure, with no imports but
// types, so the ECMA grammar (`ecma.ts`) and the library's entries can read words without loading the templates.
import type { TrayBottom, TrayTop } from '../../model/types';
import type { Params } from '../types';

/**
 * A carton's ends from its words: how each closes, the wall its top is numbered by, and its hanger. A straight tuck's
 * bottom (both ends tucking from the same side) folds off the wall the lid does; the bottom's own word says its wall
 * with any other top (STANDARD_LIBRARY_PLAN.md L5). `bottom: 'open'` leaves the bottom open.
 */
export function cartonEnds(p: Params): { top?: TrayTop; bottom?: TrayBottom; topWall?: 'front'; hanger: 'euro' | 'round' | null } {
  const tuckTop = p.top === 'tuck';
  const hanger = tuckTop && (p.hanger === 'euro' || p.hanger === 'round') ? (p.hanger as 'euro' | 'round') : null;
  const topWall = tuckTop && p.topFrom === 'front' ? ('front' as const) : undefined;
  // the lid folds off the top's wall, or off the other under a hanger
  const lidBack = (topWall === 'front') === !!hanger;
  const backBottom = tuckTop && p.bottom === 'tuck' ? (p.tuckFrom === 'same') === lidBack : p.bottomFrom === 'back';
  const bottom: TrayBottom | undefined =
    p.bottom === 'open' ? undefined : p.bottom === 'tuck' ? (backBottom ? 'tuckBack' : 'tuck') : p.bottom === 'snap' ? (backBottom ? 'snapBack' : 'snap') : (p.bottom as TrayBottom);
  return { top: p.top === 'gable' || p.top === 'open' ? undefined : (p.top as TrayTop), bottom, ...(topWall ? { topWall } : {}), hanger };
}

