// The library's filter (STANDARD_LIBRARY_PLAN.md §2, L3): a search (a code, with or without its dots, or a word of the
// name or line) and three rows of chips. Chips in one row are *or*, rows are *and*; a chip that would leave nothing is
// hidden. Pure: the screen gives it each entry's words in the interface's language.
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

/**
 * The chips of each row worth showing: those picked, and those that would leave something (the chip alone in its row, the
 * other rows as they are). The *What is it?* row lists only the families that have something in them at all.
 */
export function chipsShown(entries: StdEntry[], f: StdFilter, words: (e: StdEntry) => string): { families: StdFamily[]; traits: Trait[]; catalogues: StdCatalogue[]; kinds: MaterialKind[] } {
  const keep = <R extends StdRow>(row: R, all: StdFilter[R][number][]) =>
    all.filter((v) => (f[row] as unknown[]).includes(v) || filterStd(entries, { ...f, [row]: [v] } as StdFilter, words).length > 0);
  return {
    families: keep('families', STD_FAMILIES.filter((x) => entries.some((e) => e.family === x))),
    traits: keep('traits', TRAITS),
    catalogues: keep('catalogues', CATALOGUES),
    kinds: keep('kinds', KINDS),
  };
}
