// The wizard's steps (PHONE_SENTENCE_PLAN.md §2.4): *Size & shape · Lid · Inside · Extras · Decorate · Check & send*.
// Each word of the sentence is set in one step, by a table from its key; a key the table does not know goes to
// *Extras*, so a new template's words appear with no extra work, and a template can say otherwise with its word's
// `step`. The steps are worked out from the design, never a fixed list: a step with nothing in it is not shown.
// Pure (no React), so it is tested without a browser.
import type { Design, MaterialProfile } from '../model/types';
import type { MsgKey } from '../i18n';
import type { ParamDef, Params, TemplateDef } from '../templates/types';
import { shownNow } from '../sentence/resolve';
import { kindOf } from '../guided/box';
import { canDecorate } from '../guided/decorate';

export type StepId = 'size' | 'lid' | 'inside' | 'extras' | 'decorate' | 'send';
export type WordStep = Extract<StepId, 'size' | 'lid' | 'inside' | 'extras'>;

export const STEP_ORDER: StepId[] = ['size', 'lid', 'inside', 'extras', 'decorate', 'send'];

export const STEP_NAME: Record<StepId, MsgKey> = {
  size: 'ph.step.size',
  lid: 'ph.step.lid',
  inside: 'ph.step.inside',
  extras: 'ph.step.extras',
  decorate: 'ph.step.decorate',
  send: 'ph.step.send',
};

/** A word's key to its step. Anything not here is an extra. */
const TABLE: Record<string, WordStep> = {
  // the sizes and the outline
  width: 'size',
  depth: 'size',
  height: 'size',
  sizeAs: 'size',
  shape: 'size',
  sides: 'size',
  length: 'size',
  diameter: 'size',
  radius: 'size',
  size: 'size',
  cardWidth: 'size',
  cardThickness: 'size',
  // what closes it: a box's lid, a carton's top and bottom, an envelope's flaps
  lid: 'lid',
  rim: 'lid',
  lidHandle: 'lid',
  pin: 'lid',
  top: 'lid',
  bottom: 'lid',
  topFrom: 'lid',
  bottomFrom: 'lid',
  tuckFrom: 'lid',
  close: 'lid',
  dust: 'lid',
  topFlaps: 'lid',
  flaps: 'lid',
  // the spaces inside
  spacesBy: 'inside',
  nx: 'inside',
  ny: 'inside',
  sx: 'inside',
  sy: 'inside',
  dividers: 'inside',
};

/** The step a word is set in. */
export function stepOf(p: Pick<ParamDef, 'key' | 'step'>): WordStep {
  return p.step ?? TABLE[p.key] ?? 'extras';
}

/** The words of a step that are in the sentence now, in sentence order. */
export function wordsOf(def: TemplateDef, m: MaterialProfile, params: Params, step: StepId): ParamDef[] {
  return def.params.filter((p) => shownNow(p, params, m) && stepOf(p) === step);
}

/** Can anything on the design be decorated (a name, a sticker or a window)? */
export function decoratable(d: Design): boolean {
  return d.order.some((id) => !canDecorate(d, id));
}

/**
 * The steps this design has, in order: a word step when it has a word in the sentence now (or, for *Inside*, when
 * it is one box Guided can split); *Decorate* when a side can be decorated; *Check & send* always.
 */
export function stepsFor(def: TemplateDef | null, m: MaterialProfile, params: Params, d: Design): StepId[] {
  const box = kindOf(d) === 'box';
  return STEP_ORDER.filter((s) => {
    if (s === 'send') return true;
    if (s === 'decorate') return decoratable(d);
    const words = def ? wordsOf(def, m, params, s).length > 0 : false;
    return s === 'inside' ? words || box : words;
  });
}
