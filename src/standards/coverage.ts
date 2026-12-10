// How much of pacxio's catalogue the library lists (STANDARD_LIBRARY_PLAN.md L1, L2): pacxio's 455 codes (325 FEFCO,
// 130 ECMA) from its own tables, read once as text by tools/pacxio-index.py into pacxioIndex.json (CutForge's own
// file, kept in the repo; the owner's answer to question 7). For the owner and the dev page; never shown to students.
import index from './pacxioIndex.json';
import { bareCode, STD_ENTRIES } from './entries';
import { STRIPS } from '../templates/structures/stripTable';
import { OUT_OF_SCOPE } from './scope';

export type PacxioRow = { code: string; catalogue: 'FEFCO' | 'ECMA'; series: string; table: string; built: 'tube' | 'tray' | 'set' | 'strip' | 'polygon'; desc: string; recipe?: { literal?: unknown; source?: string } };
export const PACXIO = index as unknown as { source: string; license: string; commit: string; series: Record<string, string>; common: string[]; codes: PacxioRow[] };
export const PACXIO_CODES: ReadonlySet<string> = new Set(PACXIO.codes.map((r) => r.code));

/** The codes the library lists (bare: *0427*, *A20.20.03.01*). */
export const listedCodes = (): Set<string> => new Set(STD_ENTRIES.map(bareCode).filter((c): c is string => !!c));

/** Counted over the codes in the library's scope (`scope.ts`); those left out are only listed, in `outOfScope`. */
export type Coverage = { total: number; listed: number; outOfScope: string[]; ecma: { total: number; listed: number }; fefco: { total: number; listed: number }; bySeries: Record<string, { total: number; listed: number }>; notListed: string[] };

export function coverage(): Coverage {
  const on = listedCodes();
  const out: Coverage = { total: 0, listed: 0, outOfScope: [], ecma: { total: 0, listed: 0 }, fefco: { total: 0, listed: 0 }, bySeries: {}, notListed: [] };
  for (const r of PACXIO.codes) {
    if (OUT_OF_SCOPE.has(r.code)) {
      out.outOfScope.push(r.code);
      continue;
    }
    const hit = on.has(r.code);
    const c = r.catalogue === 'ECMA' ? out.ecma : out.fefco;
    const s = (out.bySeries[r.series] ??= { total: 0, listed: 0 });
    for (const x of [out, c, s]) {
      x.total++;
      if (hit) x.listed++;
    }
    if (!hit) out.notListed.push(r.code);
  }
  return out;
}

/**
 * Why a code is not listed yet, by how pacxio builds it, and the milestone that plans it (§5): for the owner's dev
 * page, in English (never shown to students).
 */
/** Codes of the owner's list tried and left out, not forced (STANDARD_LIBRARY_PLAN.md §6, 7 December): what each needs. */
export const LEFT_OUT: Record<string, string> = {
  '0241': 'its hang plates stand on the end flaps, back to back up through a slit in a full lid: the engine has no lid slit with boards through it (the header on the back wall would be 0242 again)',
  '0226': "its end flaps join the long flaps through triangles folded flat between them, a loop of creases: the carton's flaps are cut apart by slots, and the gusset is a wall corner standing at 90°",
  '0228': 'its seam is in the middle of a long wall, a partition folded in off one half and glued inside the other wall: the seam is always at a corner, and nothing grows off a seam across the box',
  '0314': "a sleeve with a cap at each end, three parts of two structures sized to each other: the engine's sets are a box and its own lid",
  '0840': 'a floor stand, a shell with four shelves: parts sized to the shell that the engine has no structure for',
  '0842': 'a slope-mouthed case under two shelves: shelves sized to the case that the engine has no structure for',
  '0847': 'a shell with rows of holes and two racks: parts sized to the shell that the engine has no structure for',
  '0841': "a tube with a sloped mouth, closed at its foot with half flaps: the carton has no sloped mouth, and the box's sloped display tray would be 0817 again",
  '0861': "the catalogue's tube of twisted triangles; pacxio's square reading (open top, glued bottom flaps) would be the open-top case, 0200, again",
};

export function notYet(r: PacxioRow): { milestone: string; why: string } {
  if (OUT_OF_SCOPE.has(r.code)) return { milestone: 'out', why: 'out of scope: not a container, sleeve, divider set or display (the owner, 6 December)' };
  if (r.code in LEFT_OUT) return { milestone: r.code.startsWith('02') ? 'L8 (left out)' : 'L10 (left out)', why: LEFT_OUT[r.code] };
  if (r.catalogue === 'ECMA') {
    // L6: every class A code is built (the carton's words, `ecmaWords`); one not listed is a slip
    return { milestone: '?', why: "a class A code the carton's words should say" };
  }
  const n = Number(r.code.slice(0, 4));
  switch (r.table) {
    case 'SHEETS':
    case 'INSERTS': {
      // L7 listed the strips that fold clean; the rest of the table is left out, not forced (§L7)
      const code = r.code.slice(0, 4);
      if (code === '0100') return { milestone: 'L10', why: 'a roll, not a strip' };
      if (code === '0881' || code === '0882') return { milestone: 'L10', why: 'a header with slots the folded strip does not cut' };
      if (code in STRIPS) return { milestone: 'L7 (left out)', why: 'a row of the folded-strip table that does not fold clean yet: layers folded flat onto each other, or a tube closed on itself' };
      return { milestone: 'L10', why: 'an insert that is not one strip' };
    }
    case 'SETS':
      if (n >= 931 && n <= 935) return { milestone: 'L10', why: 'a slotted kit the grid insert does not make (slots at the ends, corner posts, wide slots, mixed heights)' };
      return { milestone: 'L10', why: 'several parts sized to fit each other (a set)' };
    case 'STYLES':
      if (r.series === '02') return { milestone: 'L8', why: "a slotted case: pacxio's flap rules the carton does not have yet" };
      return { milestone: 'L10', why: 'a ready-glued or display tube (crash-lock, tuck-lock, glued triangles)' };
    case 'SLEEVES':
    case 'FOLDERS':
      return { milestone: 'L8', why: 'a tube on its side (a folder or a sleeve along another size)' };
    case 'TRAYS':
    case 'MAILERS':
      return { milestone: 'L9', why: 'a tray: its corners, rims, double walls or lid are not yet words of the box' };
    case 'NATIVE':
      return { milestone: 'L10', why: 'a polygonal tube' };
    default:
      return { milestone: '?', why: 'not planned' };
  }
}
