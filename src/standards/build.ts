// Building a library entry (STANDARD_LIBRARY_PLAN.md L1): its structure's defaults, its own sizes and the student's,
// and its words, through the sentence's resolver, so every word and size is checked as the sentence checks it.
import type { Design, MaterialProfile } from '../model/types';
import { MATERIALS } from '../model/materials';
import { defaults, generate, templateById } from '../templates/registry';
import { styleOf } from '../templates/styles';
import { ecmaOfWords } from '../templates/ecma';
import { makes, type ParamDef, type Params, type TemplateDef } from '../templates/types';
import { choose, chooseStructure, rangeNow, shownNow, type Change, type Refused } from '../sentence/resolve';
import { validate } from '../model/validate';
import { NOTE_KEYS } from '../easy/notes';
import type { StdEntry } from './entries';

export type StdResolved = { def: TemplateDef; params: Params; changes: Change[] };

/** Are these words still the entry (its every word kept and in the sentence, and the style it is)? */
export function isEntry(e: StdEntry, def: TemplateDef, m: MaterialProfile, p: Params): boolean {
  if (def.id !== e.structure) return false;
  for (const [k, v] of Object.entries(e.words)) {
    if (String(p[k]) !== String(v)) return false;
    const w = def.params.find((x) => x.key === k);
    if (w && !shownNow(w, p, m)) return false;
  }
  // L5: an entry named from its ends is still its code (no other word turned an end)
  if (!e.style && e.catalogue === 'ECMA') return def.id === 'carton' && `ECMA ${ecmaOfWords(p)}` === e.code;
  return !e.style || styleOf(def.id, p)?.id === e.style;
}

/**
 * The words an entry is built from on this board: its structure's defaults, the entry's sizes, the sizes given, and its
 * words, every word then checked in order. Null when this board does not list it or a word of it does not survive.
 */
export function resolveStd(e: StdEntry, m: MaterialProfile, sizes?: Params): StdResolved | null {
  const def = templateById(e.structure);
  if (!def || !e.kinds.includes(m.kind) || !makes(def, m)) return null;
  const r = chooseStructure(def, m, { ...defaults(def), ...(e.sizes ?? {}), ...(sizes ?? {}), ...e.words });
  return isEntry(e, def, m, r.params) ? { def, params: r.params, changes: r.changes } : null;
}

/** The entry built on this board, or null. */
export function buildStd(e: StdEntry, m: MaterialProfile, sizes?: Params): Design | null {
  const r = resolveStd(e, m, sizes);
  return r ? generate(r.def, m, r.params) : null;
}

/** Does this design come out with nothing blocking (notes aside)? */
export const buildsClean = (d: Design) => !validate(d).some((x) => !NOTE_KEYS.has(x.key));

const boardsCache = new Map<string, MaterialProfile[]>();
/** The boards that make the entry: of its kinds, the ones whose resolver keeps its words (cached by entry). */
export function boardsFor(e: StdEntry, materials: MaterialProfile[] = MATERIALS): MaterialProfile[] {
  const key = JSON.stringify([e.id, materials.map((m) => [m.id, m.kind, m.thickness])]);
  const hit = boardsCache.get(key);
  if (hit) return hit;
  const out = materials.filter((m) => e.kinds.includes(m.kind) && resolveStd(e, m) !== null);
  boardsCache.set(key, out);
  return out;
}

/** The size words of an entry's structure shown on this board (*width*, *depth*, *height*, and any other length). */
export function sizeWords(def: TemplateDef, m: MaterialProfile, p: Params): Extract<ParamDef, { type: 'number' }>[] {
  return def.params.filter((x): x is Extract<ParamDef, { type: 'number' }> => x.type === 'number' && x.unit === 'mm' && shownNow(x, p, m));
}

/** One size's range now, and why it ends there (as the sentence shows it). */
export const sizeRange = (def: TemplateDef, m: MaterialProfile, p: Params, key: string) => rangeNow(def, def.params.find((x) => x.key === key)!, p, m);

/**
 * Set one size, through the sentence's `choose`: a size the board cannot make is refused with its range and reason. A
 * size that would make the words another package (a sleeve so short it is a belly band) is refused too, with the range.
 */
export function setSize(e: StdEntry, m: MaterialProfile, p: Params, key: string, value: number): { params: Params; changes: Change[] } | Refused {
  const def = templateById(e.structure)!;
  const r = choose(def, m, p, key, value);
  if ('refused' in r) return r;
  if (!isEntry(e, def, m, r.params)) {
    // the range that keeps the package (a hinged lid's net on one sheet): from the size it has now towards the one asked,
    // by bisection (each step a build), within the sentence's own range
    const g = sizeRange(def, m, p, key);
    const cur = Number(p[key]);
    const keeps = (v: number) => {
      const x = choose(def, m, p, key, v);
      return !('refused' in x) && isEntry(e, def, m, x.params);
    };
    let ok = cur, bad = value;
    for (let i = 0; i < 9 && Math.abs(bad - ok) > 0.5; i++) {
      const mid = Math.round(((ok + bad) / 2) * 2) / 2;
      if (keeps(mid)) ok = mid;
      else bad = mid;
    }
    return { refused: value > cur ? { min: g.min, max: ok, why: 'std.why.notEntry' } : { min: ok, max: g.max, why: 'std.why.notEntry' } };
  }
  return r;
}
