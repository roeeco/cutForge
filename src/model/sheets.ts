// The sheets a design is cut from (NESTING_PLAN.md N6): the leftovers chosen for it first, then whole sheets.
import type { Design, MaterialProfile, SheetLeftover } from './types';
import { profileOf } from './materials';

/** The board a leftover is of: its kind and thickness, whatever its profile is called. */
export const boardOf = (m: Pick<MaterialProfile, 'kind' | 'thickness'>): string => `${m.kind}-${Math.round(m.thickness * 100) / 100}`;

/** The smallest leftover worth keeping (mm, either way round; the owner's go-ahead, 24 December 2026). */
export const KEEP = { long: 200, short: 150 };
export const worthKeeping = (w: number, h: number) => Math.max(w, h) >= KEEP.long - 1e-6 && Math.min(w, h) >= KEEP.short - 1e-6;

type Sheets = Pick<Design, 'material' | 'materials' | 'leftovers'>;

/** The leftovers a design's pieces of one material are laid on first, in order. */
export function leftoversFor(d: Sheets, matId?: string): SheetLeftover[] {
  if (!d.leftovers?.length) return [];
  const mat = matId ?? d.material.id, board = boardOf(profileOf(d as Design, mat));
  // two profiles of one board (another kerf, say) do not share a leftover: the first has it
  const first = [d.material, ...Object.values(d.materials ?? {})].find((m) => boardOf(m) === board);
  return !first || first.id === mat ? d.leftovers.filter((l) => l.board === board) : [];
}

export type SheetSize = { w: number; h: number; /** The leftover's id; absent: a whole sheet. */ leftover?: string };

/** The size of a material's sheet number `i`. */
export function sheetAt(d: Sheets, matId: string | undefined, i: number): SheetSize {
  const l = leftoversFor(d, matId)[i];
  if (l) return { w: l.w, h: l.h, leftover: l.id };
  const m = profileOf(d as Design, matId);
  return { w: m.sheetW, h: m.sheetH };
}

/**
 * Choose the leftovers a design is cut from. Pieces placed by hand stay on their sheets, whose numbers move; those on a
 * leftover taken away, and the ones only kept where they lay beside a piece moved by hand, are laid again.
 */
export function chooseLeftovers(d: Design, list: SheetLeftover[]) {
  const mats = [d.material.id, ...Object.keys(d.materials ?? {})];
  const was = new Map(mats.map((m) => [m, leftoversFor(d, m).map((l) => l.id)]));
  if (list.length) d.leftovers = list.map((l) => ({ ...l }));
  else delete d.leftovers;
  for (const [k, p] of Object.entries(d.placements)) {
    const mat = p.mat ?? d.material.id;
    const a = was.get(mat) ?? [], b = leftoversFor(d, mat).map((l) => l.id);
    if (a.join() === b.join()) continue;
    const sheet = p.sheet < a.length ? b.indexOf(a[p.sheet]) : p.sheet - a.length + b.length;
    if (p.nested || sheet < 0) delete d.placements[k];
    else p.sheet = sheet;
  }
}
