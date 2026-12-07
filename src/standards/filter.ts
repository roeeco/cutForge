// The library's filter (STANDARD_LIBRARY_PLAN.md §2, L3): a search (a code, with or without its dots, or a word of the
// name or line), the families as tiles and three groups of boxes to tick (after pacxio's structure library). Options in
// one group are *or*, groups are *and*; each option says how many it would leave, and one that would leave nothing is
// greyed (kept in its place, so the lists never jump). Pure: the screen gives it each entry's words in the language.
import type { MaterialKind } from '../model/types';
import { TRAITS, type Trait } from '../templates/dielines';
import { STD_FAMILIES, traitsFor, type StdCatalogue, type StdEntry, type StdFamily } from './entries';

export type StdFilter = { q: string; families: StdFamily[]; traits: Trait[]; catalogues: StdCatalogue[]; kinds: MaterialKind[] };
export const NO_FILTER: StdFilter = { q: '', families: [], traits: [], catalogues: [], kinds: [] };
export type StdRow = 'families' | 'traits' | 'catalogues' | 'kinds';
export const CATALOGUES: StdCatalogue[] = ['FEFCO', 'ECMA', 'none'];
export const KINDS: MaterialKind[] = ['card', 'corrugated'];

/** Lower case, no spaces, dots, dashes or the catalogue's name: *FEFCO 04.27*, *0427* and *a20 20 03 01* all match. */
const norm = (s: string) => s.toLowerCase().replace(/fefco|ecma/g, '').replace(/[\s.\-–]/g, '');

/** Does the search match this entry (its code, or every word of the search found in its name and line)? */
export function matchesQuery(e: StdEntry, q: string, words: (e: StdEntry) => string): boolean {
  const s = q.trim();
  if (!s) return true;
  const n = norm(s);
  if (e.code && n && norm(e.code).includes(n)) return true;
  const text = words(e).toLocaleLowerCase();
  return s
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((w) => text.includes(w));
}

/** Does the entry pass one row of chips (none picked passes)? */
function passes(e: StdEntry, f: StdFilter, row: StdRow): boolean {
  switch (row) {
    case 'families':
      return !f.families.length || f.families.includes(e.family);
    case 'catalogues':
      return !f.catalogues.length || f.catalogues.includes(e.catalogue);
    case 'kinds':
      return !f.kinds.length || e.kinds.some((k) => f.kinds.includes(k));
    case 'traits': {
      if (!f.traits.length) return true;
      // the traits on the boards picked (an entry's traits differ by board: a mailer glues on card)
      const have = traitsFor(e, f.kinds.length ? e.kinds.filter((k) => f.kinds.includes(k)) : undefined);
      return f.traits.some((t) => have.has(t));
    }
  }
}

const ROWS: StdRow[] = ['families', 'traits', 'catalogues', 'kinds'];

/** The entries the filter leaves, in the order given. */
export function filterStd(entries: StdEntry[], f: StdFilter, words: (e: StdEntry) => string): StdEntry[] {
  return entries.filter((e) => matchesQuery(e, f.q, words) && ROWS.every((r) => passes(e, f, r)));
}

/** Pick or drop one chip. */
export function toggle<R extends StdRow>(f: StdFilter, row: R, value: StdFilter[R][number]): StdFilter {
  const cur = f[row] as unknown[];
  const next = cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value];
  return { ...f, [row]: next };
}

export type StdFacets = { [R in StdRow]: { value: StdFilter[R][number]; n: number }[] };

/**
 * Each option of each group and how many packages it leaves: those of its value with the other groups as they are (as
 * if it were the only one ticked in its group). The families listed are those that have something in them at all.
 */
export function facetCounts(entries: StdEntry[], f: StdFilter, words: (e: StdEntry) => string): StdFacets {
  const count = <R extends StdRow>(row: R, all: StdFilter[R][number][]) => all.map((value) => ({ value, n: filterStd(entries, { ...f, [row]: [value] } as StdFilter, words).length }));
  return {
    families: count('families', STD_FAMILIES.filter((x) => entries.some((e) => e.family === x))),
    traits: count('traits', TRAITS),
    catalogues: count('catalogues', CATALOGUES),
    kinds: count('kinds', KINDS),
  } as StdFacets;
}

/** The options ticked, group by group, in the groups' order (the row of filters above the cards, each with ×). */
export function picked(f: StdFilter): { row: StdRow; value: string }[] {
  return ROWS_SHOWN.flatMap((row) => (f[row] as string[]).map((value) => ({ row, value })));
}
const ROWS_SHOWN: StdRow[] = ['families', 'kinds', 'traits', 'catalogues'];
