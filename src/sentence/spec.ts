// The design's words as a spec sheet (DESKTOP_SPEC_PLAN.md §3.1): the sizes, then a row a word — its name, its value
// said short, an icon — then each add-on that is on, one row for all its words. Pure functions of the words and the
// language, shared by the phone's setup screen (src/phone/PhoneSentence.tsx) and the desktop's (SpecSheet.tsx), so a
// word a template gains shows on both, said the same way.
import { fmtNum } from '../i18n';
import type { MaterialProfile } from '../model/types';
import type { ParamDef, Params, TemplateDef } from '../templates/types';
import { isAlias, styleOf } from '../templates/styles';
import { addable, clausesOf, slotsOf } from './model';
import { listOf, shownNow, type Value } from './resolve';
import { cardText, entryTitle, paramOf, shortText, type T } from './text';

/** A design's template, its words and its material. */
export type Words = { def: TemplateDef; params: Params; m: MaterialProfile };

export const SIZE_KEYS = ['width', 'depth', 'height'];
export const SPACE_KEYS = ['spacesBy', 'nx', 'ny', 'sx', 'sy'];

/** The first word as the catalogue names it: a named style, or the structure itself. */
export function structureValue(w: Words): Value {
  const s = styleOf(w.def.id, w.params);
  return s && !isAlias(s) ? `style:${s.id}` : w.def.id;
}

/** Is the word shown now (its `when` met)? */
export function shownWord(w: Words, k: string): boolean {
  const d = paramOf(w.def, k);
  return !!d && shownNow(d, w.params, w.m);
}

export const shownKeys = (w: Words, keys: string[]) => keys.filter((k) => shownWord(w, k));

/** An add-on's icon on its tile and row. */
export const ADDON_ICON: Record<string, string> = { lid: 'closure', window: 'hole', finger: 'finger', handles: 'grow', stack: 'repack', rack: 'grid', cornerLock: 'lock', double: 'laminate', header: 'text', overhang: 'lean', spacesBy: 'divider', hanger: 'magnet', thumb: 'finger', tear: 'opCut', dust: 'fold', innerEars: 'tabslot', display: 'eye', backWall: 'wall', topFlaps: 'fold' };

/** The icon of a row that is not an add-on. */
export const WORD_ICON: Record<string, string> = { structure: 'box', shape: 'roundrect', sides: 'polygon' };

/** An add-on's *off* in words (*no lid*), or *Off* where its option has no words of its own. */
export function offText(t: T, w: Words, key: string): string {
  const off = paramOf(w.def, key)?.addon?.off;
  if (off === undefined) return t('ph.addon.off');
  const s = cardText(t, w.def, key, off);
  return s && s !== String(off) && !/^(none|off)$/i.test(s) ? s : t('ph.addon.off');
}

/** An option's name on its card: short (*Lid that lifts off*), an add-on's *off* in its own words. */
export function optionText(t: T, w: Words, key: string, v: Value): string {
  const p = paramOf(w.def, key);
  return p?.addon && v === p.addon.off ? shortText(offText(t, w, key)) : shortText(cardText(t, w.def, key, v));
}

/** A word's value on its own: a choice's words, short (*Lid that lifts off*); a number with its unit. */
export function valueText(t: T, w: Words, k: string): string {
  if (k === 'structure') return entryTitle(t, structureValue(w));
  const d = paramOf(w.def, k);
  if (!d) return '';
  const v = w.params[k];
  if (d.type === 'choice') return shortText(cardText(t, w.def, k, v));
  return `${fmtNum(Number(v), d.type === 'int' ? 0 : 1)}${d.type === 'number' ? ` ${t('unit.mm')}` : ''}`;
}

/** A row: its word (`key`), name, value said short, icon; `clause` for an add-on's (or a sentence clause's) row. */
export type Row = { key: string; label: string; value: string; icon: string; removable: boolean; keys: string[]; clause: boolean };

/** The rows: what it is and its other words, then each add-on that is on (one row for all its words). */
export function rowsOf(t: T, w: Words): Row[] {
  const out: Row[] = [];
  for (const k of slotsOf(t(w.def.sentence!.main))) {
    if (SIZE_KEYS.includes(k) || k === 'sizeAs' || (k !== 'structure' && !shownWord(w, k))) continue;
    out.push({ key: k, label: k === 'structure' ? t('sen.structure') : t(paramOf(w.def, k)!.label), value: valueText(t, w, k), icon: WORD_ICON[k] ?? 'pencil', removable: false, keys: [k], clause: false });
  }
  for (const c of clausesOf(w.def, w.m, w.params)) {
    const d = paramOf(w.def, c.key);
    if (!d) continue;
    const slots = slotsOf(t(c.text)).filter((k) => shownWord(w, k));
    const value =
      c.key === 'spacesBy'
        ? w.params.spacesBy === 'size'
          ? `${fmtNum(Number(w.params.sx))} × ${fmtNum(Number(w.params.sy))} ${t('unit.mm')}`
          : `${fmtNum(Number(w.params.nx))} × ${fmtNum(Number(w.params.ny))}`
        : (slots.length ? slots : [c.key]).map((k) => valueText(t, w, k)).join(' · ');
    out.push({ key: c.key, label: t(d.label), value, icon: ADDON_ICON[c.key] ?? WORD_ICON[c.key] ?? 'plus', removable: c.removable, keys: slots.length ? slots : [c.key], clause: true });
  }
  return out;
}

/** The sizes the sheet shows as tiles, and *inside / outside*'s options (none when it has one or is hidden). */
export function sizesOf(t: T, w: Words): { sizes: string[]; asOpts: Value[] } {
  const main = slotsOf(t(w.def.sentence!.main));
  return {
    sizes: SIZE_KEYS.filter((k) => main.includes(k) && shownWord(w, k)),
    asOpts: main.includes('sizeAs') && shownWord(w, 'sizeAs') ? listOf(w.def, w.m, w.params, 'sizeAs') : [],
  };
}

/** The add-ons that can be added now, as *Add* lists them. */
export function moreOf(w: Words): ParamDef[] {
  return addable(w.def, w.m, w.params).filter((d) => listOf(w.def, w.m, w.params, d.key).some((v) => v !== d.addon!.off));
}

/** A row's other words (*with {rails}, {rail} mm wide*: *rail*), shown now. */
export function extrasOf(t: T, w: Words, key: string): string[] {
  const clause = clausesOf(w.def, w.m, w.params).find((c) => c.key === key);
  return clause ? slotsOf(t(clause.text)).filter((k) => k !== key && shownWord(w, k)) : [];
}
