// The sentence's words as text: a word's name and value, the first word's entries (the catalogue's cards and styles),
// and the change note. Shared by the phone and the desktop (src/sentence/spec.ts).
import { catalogs, type MsgKey } from '../i18n';
import type { ParamDef, TemplateDef } from '../templates/types';
import type { Change, Value } from './resolve';
import { templateById } from '../templates/registry';
import { STYLES, isAlias, styleById, styleDesc, styleName, styleWord } from '../templates/styles';
import { entryGroupKey, entryLabel, valueOf, variants } from '../templates/catalogue';

export type T = (k: MsgKey, v?: Record<string, string | number>) => string;

export const paramOf = (def: TemplateDef, key: string) => def.params.find((p) => p.key === key) as ParamDef | undefined;

/** A choice's option as the sentence says it. */
export function optText(t: T, def: TemplateDef, key: string, v: Value): string {
  const d = paramOf(def, key);
  const o = d?.type === 'choice' ? d.options.find((x) => x.value === v) : undefined;
  return o ? t(o.label) : String(v);
}

/** A choice's option on a card: its card name where the sentence's word does not read alone (*into* → *By count*). */
export function cardText(t: T, def: TemplateDef, key: string, v: Value): string {
  const d = paramOf(def, key);
  const o = d?.type === 'choice' ? d.options.find((x) => x.value === v) : undefined;
  return o ? t(o.card ?? o.label) : String(v);
}

/** The first word's text for an entry (a card, a named style or a structure). */
export function entryText(t: T, v: Value, current?: Value): string {
  const k = String(v);
  const lab = entryLabel(v, current);
  if (lab.card) return t(lab.card);
  if (k.startsWith('style:')) return t(styleWord(styleById(k.slice(6))!));
  const def = templateById(k);
  return def?.word ? t(def.word) : k;
}

/** The line under an entry's name: its kinds, or a style's description. */
export function entryDetail(t: T, v: Value, current?: Value): string | null {
  const lab = entryLabel(v, current);
  if (lab.kinds) return lab.kinds.map((x) => (x.style ? t(styleName(styleById(x.style)!)) : t(templateById(x.structure!)!.word!))).join(' · ');
  const k = String(v);
  if (k.startsWith('style:')) return t(styleDesc(styleById(k.slice(6))!));
  const def = templateById(k);
  if (!def) return null;
  const alias = STYLES.find((x) => x.structure === def.id && isAlias(x));
  if (alias) return t(styleDesc(alias));
  const desc = `${def.word}.desc`;
  return def.word && desc in catalogs.en ? t(desc as MsgKey) : null;
}

export const entryGroup = (t: T, v: Value) => t(entryGroupKey(v));

/** The change note: *Lid: lifts off — why*. */
export function noteText(t: T, def: TemplateDef | null, c: Change): string {
  const what =
    c.key === 'structure'
      ? `${t('sen.structure')}: ${t(templateById(String(c.to))?.word ?? 'sen.box')}`
      : def
        ? `${t(paramOf(def, c.key)?.label ?? 'sen.structure')}: ${optText(t, def, c.key, c.to)}`
        : String(c.to);
  return t('sen.note', { what, why: t(c.why) });
}

/** An entry's title, as a card names it (*Open box*): the top bar's and the start gallery's (the mockup's). */
export function entryTitle(t: T, v: Value): string {
  const k = String(v);
  if (k.startsWith('style:')) {
    const st = styleById(k.slice(6));
    if (st) return t(styleName(st));
  }
  const on = variants().find((x) => valueOf(x.v) === v);
  if (on) return on.card.name ?? t(on.card.title);
  const s = entryText(t, v);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The line under a start card: what it is (its description), else its kinds. */
export function entryBlurb(t: T, v: Value): string | null {
  const k = String(v);
  if (k.startsWith('style:')) {
    const st = styleById(k.slice(6));
    if (st) return t(styleDesc(st));
  }
  const def = templateById(k);
  const desc = def?.word ? `${def.word}.desc` : '';
  if (desc && desc in catalogs.en) return t(desc as MsgKey);
  return entryDetail(t, v);
}

/**
 * A choice's words as a value on its own, not in a sentence: without a leading *with* / *a* / *an* (Hebrew *עם*),
 * first letter up (*a lid that lifts off* → *Lid that lifts off*, *with square corners* → *Square corners*).
 */
export function shortText(s: string): string {
  const r = s.replace(/^(with|a|an)\s+/i, '').replace(/^עם\s+/, '');
  return r ? r.charAt(0).toUpperCase() + r.slice(1) : s;
}
