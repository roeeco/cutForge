// The standard a design is (STANDARD_LIBRARY_PLAN.md L4): its trade code and name while its words are still that
// package (`styleOf` and the style's checked code on this board); after a hand edit took its settings away (Workshop's
// detach), the code it was based on, from what the design is recognised as (its record). Nothing is stored.
import type { Design, MaterialKind } from '../model/types';
import type { Params } from '../templates/types';
import type { MsgKey } from '../i18n';
import { styleById, styleCode, styleName, styleOf } from '../templates/styles';
import { recognise } from '../templates/catalogue';
import { ecmaCode, ecmaOfWords } from '../templates/ecma';
import { mainTray } from '../templates/structures/box';
import { bareCode, STD_ENTRIES, type StdVar } from './entries';

/** `vars`: the parts its name is put together from (`stdText`), for an entry named from its ends. */
export type StandardName = { code: string; name: MsgKey; vars?: Record<string, StdVar>; holds: boolean };

/** L5: a carton on card that is a class A code of the library without a style of its own (named from its ends). */
function ecmaEntry(code: string | null | undefined, holds: boolean): StandardName | null {
  const e = code ? STD_ENTRIES.find((x) => x.catalogue === 'ECMA' && !x.style && bareCode(x) === code) : undefined;
  return e ? { code: e.code!, name: e.name, vars: e.vars, holds } : null;
}

/**
 * L7: an entry of the library with no style of its own (a strip of the table, the cross divider): its structure, every
 * word it fixes, on a board it is listed on. Only when it fixes more words than the style the words are (a 2 × 2 grid
 * is the cross divider, 0930, not the grid insert's 0933).
 */
function wordsEntry(id: string, p: Params, kind: MaterialKind, styleWords: number): StandardName | null {
  // (the one naming the most words: 0425 is 0425.1 with one word more)
  const e = STD_ENTRIES.filter((x) => !x.style && x.catalogue === 'FEFCO' && x.structure === id && x.kinds.includes(kind) && Object.entries(x.words).every(([k, v]) => String(p[k]) === String(v)))
    .reduce<(typeof STD_ENTRIES)[number] | undefined>((best, x) => (!best || Object.keys(x.words).length > Object.keys(best.words).length ? x : best), undefined);
  return e && Object.keys(e.words).length > styleWords ? { code: e.code!, name: e.name, vars: e.vars, holds: true } : null;
}

export function standardOf(d: Pick<Design, 'template' | 'material'> & Partial<Design>): StandardName | null {
  const kind = d.material.kind;
  if (d.template) {
    const s = styleOf(d.template.id, d.template.params);
    const own = wordsEntry(d.template.id, d.template.params, kind, s ? Object.keys(s.words).length : -1);
    if (own) return own;
    const code = styleCode(s, kind);
    if (code) return { code, name: styleName(s!), holds: true };
    return d.template.id === 'carton' && kind === 'card' ? ecmaEntry(ecmaOfWords(d.template.params), true) : null;
  }
  if (!d.order?.length) return null;
  try {
    const r = recognise(d as Design);
    const s = r?.v.style ? styleById(r.v.style) : undefined;
    const code = styleCode(s, kind);
    if (code) return { code, name: styleName(s!), holds: false };
    if (kind !== 'card') return null;
    const tr = mainTray(d as Design);
    return tr ? ecmaEntry(ecmaCode(d.trays![tr], d as Design)?.code, false) : null;
  } catch {
    return null;
  }
}

/** The code when it still holds (for the export's lines), else null. */
export const heldCode = (d: Design): string | null => {
  const s = standardOf(d);
  return s?.holds ? s.code : null;
};
