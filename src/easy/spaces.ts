// A box's inside and its spaces, as pure functions on a design: Workshop's box card, Guided and the phone share them
// (Workshop does not load src/guided/).
import type { Design, P2 } from '../model/types';
import { boxSize, setBoxSize, type BoxDims } from '../model/boxSize';
import type { Compartment } from './objects';
import { dividerLine, planDividerLine } from './recipes';

/** The smallest space a split leaves on either side (mm). */
export const GUIDED_MIN_SPACE = 20;

/** The box Build changes (its tray id), or null: the first tray that is not a lid (as the structures' `mainTray`). */
export const boxTrayOf = (d: Design): string | null => Object.values(d.trays ?? {}).find((t) => !t.lidOf)?.id ?? null;

export function insideSize(d: Design, tray?: string): BoxDims | null {
  const t = tray ?? boxTrayOf(d);
  return t ? boxSize(d, t, 'inside') : null;
}

/** Set the clear inside (any of the three); dividers keep their distance from the left and the front. */
export function setInsideSize(d: Design, s: Partial<BoxDims>, tray?: string) {
  const t = tray ?? boxTrayOf(d);
  if (t) setBoxSize(d, t, s, 'inside');
}

export type SplitDir = 'sideToSide' | 'frontToBack';

/** The divider line that splits a space through its middle: side to side runs along x (a front and a back half). */
function splitLine(k: Compartment, dir: SplitDir): [P2, P2] {
  const cx = (k.x0 + k.x1) / 2, cy = (k.y0 + k.y1) / 2;
  return dir === 'sideToSide' ? [{ x: k.x0 + 1, y: cy }, { x: k.x1 - 1, y: cy }] : [{ x: cx, y: k.y0 + 1 }, { x: cx, y: k.y1 - 1 }];
}

/** Can a space be split this way: both halves at least `GUIDED_MIN_SPACE`, and a divider fits there? */
export function canSplit(d: Design, k: Compartment, dir: SplitDir): boolean {
  const t = d.material.thickness;
  const L = dir === 'sideToSide' ? k.y1 - k.y0 : k.x1 - k.x0;
  if ((L - t) / 2 < GUIDED_MIN_SPACE) return false;
  const [a, b] = splitLine(k, dir);
  return planDividerLine(d, k.baseId, a, b)?.kind === 'divider';
}

/** Split a space through its middle; the divider ends on the walls or dividers around it. Returns the divider's id. */
export function splitSpace(d: Design, k: Compartment, dir: SplitDir): string | null {
  if (!canSplit(d, k, dir)) return null;
  const [a, b] = splitLine(k, dir);
  return dividerLine(d, k.baseId, a, b)?.id ?? null;
}
