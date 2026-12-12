// Candidate filtering and Pareto ranking for packaging layout alternatives (L2):
// separates *can build* from *preserves intent* (never promoting unrequested structural extras such as
// counter-display headers, hanger slots, tear strips, or cut windows) and *worth suggesting* (Pareto
// non-dominated candidates ranked across sheets, pieces, glue joints, total joints, cut length, and board area).
import type { Design, MaterialProfile } from '../model/types';
import type { BoxRead, Candidate, Measure, Opening, Trait } from './dielines';
import type { StyleDef } from './styles';

export type BoxIntent = {
  source: 'tray' | 'freehand';
  sizeAs: 'inside' | 'outside' | 'crease';
  dims: { w: number; d: number; h: number };
  opening: Opening;
  removableLid: boolean;
  openFront: boolean;
  frontRatio?: number;
  capRimMm?: number;
  hasWindow: boolean;
  hasHanger: boolean;
  hasTearStrip: boolean;
  hasHeader: boolean;
  hasDivider: boolean;
  material: MaterialProfile;
};

/** Traits that represent unrequested structural features when the source box lacks them. */
export const EXTRA_TRAITS: readonly Trait[] = ['window', 'hangs', 'tearStrip'];

/** Extract the user's structural intent from a design and its box read. */
export function intentOf(d: Design, box: BoxRead): BoxIntent {
  const r = box.record;
  return {
    source: box.freehand ? 'freehand' : 'tray',
    sizeAs: box.sizeAs ?? d.sizeAs ?? 'inside',
    dims: { w: box.w, d: box.d, h: box.h },
    opening: box.opening,
    removableLid: box.removableLid ?? box.freehand?.removableLid ?? (r.lid === 'liftoff' || r.relation === 'drawer'),
    openFront: !!box.openFront || !!box.freehand?.openFront || !!r.slope || (r.open ?? 0) > 0,
    ...(box.frontRatio !== undefined ? { frontRatio: box.frontRatio } : box.freehand?.frontRatio !== undefined ? { frontRatio: box.freehand.frontRatio } : {}),
    ...(box.capRimMm !== undefined ? { capRimMm: box.capRimMm } : box.freehand?.capRimMm !== undefined ? { capRimMm: box.freehand.capRimMm } : {}),
    hasWindow: !!r.window,
    hasHanger: !!(r.hanger || r.hang),
    hasTearStrip: r.close === 'tear' || Object.values(d.trays ?? {}).some((t) => !!t.tear),
    hasHeader: !!r.header,
    hasDivider: (box.dividers?.length ?? 0) > 0,
    material: box.material,
  };
}

/** Synthesize a BoxIntent directly from a BoxRead when only `box` is passed to `offer()`. */
export function intentFromBox(box: BoxRead): BoxIntent {
  const r = box.record;
  return {
    source: box.freehand ? 'freehand' : 'tray',
    sizeAs: box.sizeAs ?? 'inside',
    dims: { w: box.w, d: box.d, h: box.h },
    opening: box.opening,
    removableLid: box.removableLid ?? box.freehand?.removableLid ?? (r.lid === 'liftoff' || r.relation === 'drawer'),
    openFront: !!box.openFront || !!box.freehand?.openFront || !!r.slope || (r.open ?? 0) > 0,
    ...(box.frontRatio !== undefined ? { frontRatio: box.frontRatio } : {}),
    ...(box.capRimMm !== undefined ? { capRimMm: box.capRimMm } : {}),
    hasWindow: !!r.window,
    hasHanger: !!(r.hanger || r.hang),
    hasTearStrip: r.close === 'tear',
    hasHeader: !!r.header,
    hasDivider: (box.dividers?.length ?? 0) > 0,
    material: box.material,
  };
}

/**
 * Check whether a candidate style preserves the box's structural intent without adding unrequested extras
 * (counter-display header, sloped display front, cut window, hang slot, or tear strip).
 */
export function isStyleAllowedForIntent(style: StyleDef, intent: BoxIntent): boolean {
  const w = style.words;
  if (w.header === 'card' && !intent.hasHeader) return false;
  if (w.display === 'low' && !intent.openFront) return false;
  if (w.window && w.window !== 'none' && !intent.hasWindow) return false;
  if (w.hanger && w.hanger !== 'none' && !intent.hasHanger) return false;
  if (w.close === 'tear' && !intent.hasTearStrip) return false;
  return true;
}

/** Cost vector [sheets, pieces, glue, totalJoints, roundedCut, roundedBoard] (lower is better). */
export function costTuple(m: Measure): [number, number, number, number, number, number] {
  return [m.sheets, m.pieces, m.glue, m.glue + m.tabs, Math.round(m.cut), Math.round(m.board)];
}

/** Filter requested traits (never reward unrequested window/hangs/tearStrip for dominance). */
function keptTraits(m: Measure, intent?: BoxIntent): Trait[] {
  return m.traits.filter((tr) => {
    if (!intent) return true;
    if (tr === 'window' && !intent.hasWindow) return false;
    if (tr === 'hangs' && !intent.hasHanger) return false;
    if (tr === 'tearStrip' && !intent.hasTearStrip) return false;
    return true;
  });
}

/** True iff `b` strictly Pareto-dominates `a` on costs while keeping at least every trait `a` keeps. */
export function dominates(b: Candidate, a: Candidate, intent?: BoxIntent): boolean {
  const cb = costTuple(b.measure);
  const ca = costTuple(a.measure);
  let strictlyBetter = false;
  for (let i = 0; i < cb.length; i++) {
    if (cb[i] > ca[i]) return false;
    if (cb[i] < ca[i]) strictlyBetter = true;
  }
  if (!strictlyBetter) return false;
  const bTraits = new Set(keptTraits(b.measure, intent));
  for (const tr of keptTraits(a.measure, intent)) {
    if (!bTraits.has(tr)) return false;
  }
  return true;
}

/** Structural family key so distinct packaging architectures (tray vs carton vs mailer) stay independent while near-identical variants compete. */
export function familyKey(c: Candidate): string {
  return `${c.style.structure}|${c.style.group}|${String(c.style.words.close ?? '')}`;
}

/** Partition candidates into Pareto non-dominated front vs strictly dominated ones. */
export function paretoFilter(
  candidates: Candidate[],
  intent?: BoxIntent,
  opts?: { sameFamily?: boolean },
): { nonDominated: Candidate[]; dominated: Candidate[] } {
  const nonDominated: Candidate[] = [];
  const dominated: Candidate[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    const famA = opts?.sameFamily ? familyKey(a) : '';
    const isDominated = candidates.some(
      (b, j) => i !== j && (!opts?.sameFamily || familyKey(b) === famA) && dominates(b, a, intent),
    );
    if (isDominated) dominated.push(a);
    else nonDominated.push(a);
  }
  return { nonDominated, dominated };
}
