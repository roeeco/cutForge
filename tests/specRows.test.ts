// DESKTOP_SPEC_PLAN.md §3.1: the spec sheet's rows, shared by the phone and the desktop — the sizes apart, a row a
// word, each add-on that is on as a row of its own with its other words, *Add to it*'s list.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, templateById } from '../src/templates/registry';
import { choose } from '../src/sentence/resolve';
import { extrasOf, moreOf, rowsOf, sizesOf, valueText, type Words } from '../src/sentence/spec';
import { translate, type MsgKey } from '../src/i18n';

const t = (k: MsgKey, v?: Record<string, string | number>) => translate('en', k, v);
const m = MATERIALS[3];
const box = templateById('box')!;
const words = (params = defaults(box)): Words => ({ def: box, params, m });
const add = (w: Words, key: string, v: string | number): Words => {
  const r = choose(w.def, w.m, w.params, key, v);
  if ('refused' in r) throw new Error(`${key} refused`);
  return { ...w, params: r.params };
};

describe('the spec sheet rows', () => {
  it('shows the sizes as tiles, not rows; inside / outside apart', () => {
    const w = words();
    const { sizes, asOpts } = sizesOf(t, w);
    expect(sizes).toEqual(['width', 'depth', 'height']);
    expect(asOpts).toEqual(['inside', 'outside']);
    const keys = rowsOf(t, w).map((r) => r.key);
    expect(keys[0]).toBe('structure');
    for (const k of ['width', 'depth', 'height', 'sizeAs']) expect(keys).not.toContain(k);
  });

  it('puts an add-on that is on in a row of its own, removable, said short', () => {
    const w = add(words(), 'lid', 'liftoff');
    const lid = rowsOf(t, w).find((r) => r.key === 'lid')!;
    expect(lid).toMatchObject({ clause: true, removable: true });
    expect(lid.value).not.toMatch(/^(a|an|with) /);
    expect(lid.value.charAt(0)).toBe(lid.value.charAt(0).toUpperCase());
    expect(moreOf(w).map((d) => d.key)).not.toContain('lid');
    expect(moreOf(words()).map((d) => d.key)).toContain('lid');
  });

  it('keeps a row\'s other words with it (the spaces: by count, the two counts)', () => {
    const w = add(words(), 'spacesBy', 'count');
    expect(extrasOf(t, w, 'spacesBy')).toEqual(['nx', 'ny']);
    const row = rowsOf(t, w).find((r) => r.key === 'spacesBy')!;
    expect(row.value).toBe(`${w.params.nx} × ${w.params.ny}`);
  });

  it('says a number with its unit', () => {
    expect(valueText(t, words(), 'width')).toBe('160 mm');
  });
});
