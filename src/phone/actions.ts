// What the phone's words and buttons do to the design (PHONE_SENTENCE_PLAN.md §2.2–2.4). Every change is one undo
// step, made through Guided's guarded apply: a change that would leave the design impossible to cut is not made, and
// Guided's note says why.
import type { Draft } from 'immer';
import type { Design, MaterialProfile } from '../model/types';
import { useStore } from '../store/store';
import { changeMaterial, generate, templateById } from '../templates/registry';
import { entryChoice } from '../templates/catalogue';
import type { Change, Value } from '../sentence/resolve';
import { guidedApply } from '../guided/apply';
import { setMode } from '../easy/mode';
import { entryChange, followSizes, rebuilt, wordChange, wordsOfDesign, type Refusal } from './words';
import { usePhone } from './state';

/** Put `next` in the draft's place (every key: one the new design has not is taken away). */
function replaceIn(x: Draft<Design>, next: Design) {
  const copy: Design = JSON.parse(JSON.stringify(next));
  for (const k of Object.keys(x)) if (!(k in copy)) delete (x as Record<string, unknown>)[k];
  Object.assign(x, copy);
}

/** The words changed: the design made again from them, as one undo step; the note and the flashing pills. */
function applyWords(id: string, params: Record<string, string | number>, changes: Change[], chosen: string | null): boolean {
  const st = useStore.getState();
  const next = rebuilt(st.design, id, params);
  const ok = guidedApply((x) => replaceIn(x, next));
  if (ok) usePhone.getState().set({ notes: changes, flash: changes.map((c) => c.key).filter((k) => k !== chosen), at: Date.now(), refused: null });
  return ok;
}

/** Change one word. Returns the range it was refused with, or null when it was taken (or nothing changed). */
export function setWord(key: string, value: Value): Refusal['refused'] | null {
  const w = wordsOfDesign(useStore.getState().design);
  if (!w) return null;
  const r = wordChange(w, key, value);
  if (!r) return null;
  if ('refused' in r) {
    usePhone.getState().set({ refused: { key: r.refused.why ?? 'sen.why.engine' } });
    return r.refused;
  }
  applyWords(w.def.id, r.params, r.changes, key);
  return null;
}

/** Several size words at once (the Size sheet's rows): each checked in turn. */
export function setWords(values: Record<string, Value>): Refusal['refused'] | null {
  for (const [k, v] of Object.entries(values)) {
    const r = setWord(k, v);
    if (r) return r;
  }
  return null;
}

/** Choose the sentence's first word (a structure or a named style). */
export function setEntry(value: Value) {
  const w = wordsOfDesign(useStore.getState().design);
  if (!w) return;
  const r = entryChange(w, value);
  if (r) applyWords(r.id, r.params, r.changes, 'structure');
}

/** An add-on taken away (×): its off value. */
export function removeAddon(key: string) {
  const w = wordsOfDesign(useStore.getState().design);
  const d = w?.def.params.find((p) => p.key === key);
  if (d?.addon) setWord(key, d.addon.off);
}

/** Start a design from a card of the gallery, in a material: Guided's level, the sentence screen. */
export function startFrom(value: Value, m: MaterialProfile, params: Record<string, string | number>) {
  const r = entryChoice(value, m, params);
  if (!r) return false;
  const def = templateById(r.id)!;
  const st = useStore.getState();
  st.replaceDesign(generate(def, m, r.params), false);
  enterGuided();
  usePhone.getState().set({ screen: 'sentence', step: 'size', sheet: null, notes: r.changes, flash: [], refused: null });
  return true;
}

/** The phone works at Guided's level: its guarded changes, its stage. */
export function enterGuided() {
  const st = useStore.getState();
  if (st.viewPrefs.mode !== 'guided') setMode('guided');
  useStore.setState({ needsMaterial: false });
}

/** Another material: the words checked for it (a carton on plywood becomes a box), the design made again. */
export function setMaterial(m: MaterialProfile) {
  const st = useStore.getState();
  if (st.design.material.id === m.id && st.design.material.thickness === m.thickness) return;
  const r = changeMaterial(st.design, m);
  const before = wordsOfDesign(st.design);
  const ok = guidedApply((x) => replaceIn(x, r.design));
  const after = wordsOfDesign(useStore.getState().design);
  if (ok && before && after && before.def.id !== after.def.id) usePhone.getState().set({ notes: [{ key: 'structure', from: before.def.id, to: after.def.id, why: 'sen.why.structure' }], flash: ['structure'], at: Date.now() });
}

/**
 * Keep the size words with the box after Guided changed its size by hand (an arrow, *Make it fit*): run on every
 * change of the design. Writing the words changes no board, so it never runs twice for one change.
 */
export function followSizesNow(prev: Design | null) {
  const st = useStore.getState();
  const d = st.design;
  if (st.txnBase || !d.template || (prev && prev.panels === d.panels)) return;
  const next = followSizes(d);
  if (!next) return;
  useStore.setState({ design: { ...d, template: { ...d.template, params: next } } });
}
