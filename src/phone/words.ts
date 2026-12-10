// The phone's one design (PHONE_SENTENCE_PLAN.md §2.4): the sentence and the wizard change the same design in the
// store. A word is changed as the sentence changes it (`choose`, every later word checked) and the design is made
// again from the new words, keeping what the student added by hand (`regenerate`: their dividers, what goes inside,
// names and stickers), as one undo step through Guided's guarded apply. Guided's own actions change the design
// directly; when one changes the box's size (an arrow, *Make it fit*), the size words follow it (`followSizes`), so
// the next word changed does not take the box back.
import type { Design, MaterialProfile } from '../model/types';
import type { Params, TemplateDef } from '../templates/types';
import type { MsgKey } from '../i18n';
import { generate, regenerate, templateById } from '../templates/registry';
import { choose, type Change, type Value } from '../sentence/resolve';
import { entryChoice } from '../templates/catalogue';
import { styleOf, isAlias } from '../templates/styles';
import { boxSize } from '../model/boxSize';
import { mainTray } from '../templates/structures/box';
import { kindOf } from '../guided/box';

export type Words = { def: TemplateDef; params: Params; m: MaterialProfile };

/** The design's template and words, or null (a design not made from a sentence). */
export function wordsOfDesign(d: Design): Words | null {
  const def = d.template && templateById(d.template.id);
  if (!def || !def.sentence || !d.template) return null;
  const params: Params = {};
  for (const p of def.params) params[p.key] = d.template.params[p.key] ?? p.default;
  return { def, params, m: d.material };
}

/** The sentence's first word as the catalogue names it: a named style, or the structure itself. */
export function structureValue(w: Words): Value {
  const s = styleOf(w.def.id, w.params);
  return s && !isAlias(s) ? `style:${s.id}` : w.def.id;
}

/** The design made again with other words (and maybe another structure), keeping the student's own work. */
export function rebuilt(d: Design, id: string, params: Params): Design {
  const def = templateById(id)!;
  // another structure: the old design read as made by the new one, so only the boards both share keep their work
  const from: Design = d.template?.id === id ? d : { ...d, template: { id, version: def.version, params: d.template?.params ?? params } };
  return regenerate(from, params).design;
}

export type Refusal = { refused: { min: number; max: number; why?: MsgKey } };

/** Change one word: the new words, or why it was refused; null when nothing changes. Does not touch the store. */
export function wordChange(w: Words, key: string, value: Value): { params: Params; changes: Change[] } | Refusal | null {
  if (String(w.params[key]) === String(value)) return null;
  return choose(w.def, w.m, w.params, key, value);
}

/** Choose the first word (a structure or a named style): its words, or null. */
export function entryChange(w: Words, value: Value): { id: string; params: Params; changes: Change[] } | null {
  return entryChoice(value, w.m, w.params, structureValue(w));
}

const SIZE_KEYS = ['width', 'depth', 'height'] as const;

const measuredCache = new Map<string, { w: number; d: number; h: number } | null>();
/** The box's size as its words build it (cached: a build each). */
function builtSize(w: Words, as: 'inside' | 'outside'): { w: number; d: number; h: number } | null {
  const key = JSON.stringify([w.def.id, w.m.id, w.m.thickness, w.params, as]);
  if (!measuredCache.has(key)) {
    let s: { w: number; d: number; h: number } | null = null;
    try {
      const d = generate(w.def, w.m, w.params);
      const tr = mainTray(d);
      s = tr ? boxSize(d, tr, as) : null;
    } catch {
      s = null;
    }
    if (measuredCache.size > 200) measuredCache.clear();
    measuredCache.set(key, s);
  }
  return measuredCache.get(key) ?? null;
}

/**
 * The size words after Guided changed the box's size by hand: each word moved by what the box is now beyond what the
 * words build (so a word said inside stays inside, and a template's own allowance is kept). Null when they already
 * agree, or the design is not one box with size words.
 */
export function followSizes(d: Design): Params | null {
  const w = wordsOfDesign(d);
  if (!w || !SIZE_KEYS.every((k) => w.def.params.some((p) => p.key === k))) return null;
  if (kindOf(d) !== 'box') return null;
  const as = w.params.sizeAs === 'outside' ? 'outside' : w.params.sizeAs === undefined || w.params.sizeAs === 'inside' ? 'inside' : null;
  if (!as) return null;
  const tr = mainTray(d);
  const now = tr ? boxSize(d, tr, as) : null;
  const was = builtSize(w, as);
  if (!now || !was) return null;
  const next = { ...w.params };
  let moved = false;
  for (const [k, dim] of [['width', 'w'], ['depth', 'd'], ['height', 'h']] as const) {
    const by = now[dim] - was[dim];
    if (Math.abs(by) < 0.3) continue;
    next[k] = Math.round((Number(w.params[k]) + by) * 10) / 10;
    moved = true;
  }
  return moved ? next : null;
}
