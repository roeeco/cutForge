// PHONE_SENTENCE_PLAN.md PS4: the wizard's steps, worked out from the design. Every word shown in the sentence of every
// card the phone offers is in exactly one step, and that step is shown.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { entryChoice, sentenceEntries } from '../src/templates/catalogue';
import { shownNow } from '../src/sentence/resolve';
import { STEP_ORDER, stepOf, stepsFor, wordsOf } from '../src/phone/steps';
import { createDesign } from '../src/model/ops';

const base = defaults(templateById('box')!);

describe.each(MATERIALS.map((m) => [m.id, m] as const))('every card on %s', (_id, m) => {
  it('has each shown word in exactly one step, and the step is offered', () => {
    const wrong: string[] = [];
    for (const v of sentenceEntries(m, base)) {
      const r = entryChoice(v, m, base);
      if (!r) continue;
      const def = templateById(r.id)!;
      const d = generate(def, m, r.params);
      const steps = stepsFor(def, m, r.params, d);
      for (const p of def.params) {
        if (!shownNow(p, r.params, m)) continue;
        const inSteps = STEP_ORDER.filter((s) => wordsOf(def, m, r.params, s).some((x) => x.key === p.key));
        if (inSteps.length !== 1) wrong.push(`${v}: ${p.key} in ${inSteps.length} steps`);
        else if (!steps.includes(inSteps[0])) wrong.push(`${v}: ${p.key}'s step ${inSteps[0]} is not offered`);
      }
      if (steps[steps.length - 1] !== 'send') wrong.push(`${v}: no Check & send`);
    }
    expect(wrong).toEqual([]);
  }, 120_000);
});

describe('the table of steps', () => {
  it('puts the sizes, the lid and the spaces in their steps, and anything else in Extras', () => {
    expect(stepOf({ key: 'width' })).toBe('size');
    expect(stepOf({ key: 'lid' })).toBe('lid');
    expect(stepOf({ key: 'top' })).toBe('lid');
    expect(stepOf({ key: 'nx' })).toBe('inside');
    expect(stepOf({ key: 'window' })).toBe('extras');
    expect(stepOf({ key: 'aWordNoTableKnows' })).toBe('extras');
  });
  it("lets a template's word say its own step", () => {
    expect(stepOf({ key: 'window', step: 'lid' })).toBe('lid');
  });
});

describe('the steps of a design', () => {
  const m = MATERIALS.find((x) => x.kind === 'plywood')!;
  it('a box has every step, Inside for its spaces', () => {
    const box = templateById('box')!;
    const p = defaults(box);
    expect(stepsFor(box, m, p, generate(box, m, p))).toEqual(['size', 'lid', 'inside', 'extras', 'decorate', 'send']);
  });
  it('a design with no sentence and nothing to decorate is only checked and sent', () => {
    expect(stepsFor(null, m, {}, createDesign(m))).toEqual(['send']);
  });
  it('a flat card has no Inside and no Lid', () => {
    const card = templateById('flatCard')!;
    const cm = MATERIALS.find((x) => x.kind === 'card') ?? m;
    const p = defaults(card);
    const s = stepsFor(card, cm, p, generate(card, cm, p));
    expect(s).not.toContain('inside');
    expect(s).not.toContain('lid');
    expect(s).toContain('send');
  });
});
