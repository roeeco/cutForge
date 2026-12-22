// The start list's pictures (22 December 2026): the crate, a kind of the open box in the catalogue and a card of its own
// on plywood, was shown with the open box's picture and cut plan, and the settings card called it a box.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { entryChoice, presetEntries } from '../src/templates/catalogue';
import { defaults, generate, templateById } from '../src/templates/registry';
import { entryArtKey, presetAssetUrl } from '../src/views/presetArt';
import { designFacts } from '../src/ui/DesignFacts';
import { translate } from '../src/i18n';

const ply = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('a first-word entry has its own picture', () => {
  it('the crate has the crate’s, the open box the open box’s', () => {
    expect(presetAssetUrl(ply.id, entryArtKey(ply, 'style:crate')!)).toContain('sub-crate.webp');
    expect(presetAssetUrl(ply.id, entryArtKey(ply, 'box')!)).toContain('openBox.webp');
  });

  it.each(MATERIALS.map((m) => [m.id, m] as const))('%s: no two entries share one', (_id, m) => {
    const by = new Map<string, string[]>();
    for (const v of presetEntries(m)) {
      const url = presetAssetUrl(m.id, entryArtKey(m, v)!);
      if (url) by.set(url, [...(by.get(url) ?? []), String(v)]);
    }
    expect([...by.values()].filter((x) => x.length > 1)).toEqual([]);
  });

  it('the settings card says what it is', () => {
    const c = entryChoice('style:crate', ply, defaults(templateById('box')!))!;
    const d = generate(templateById(c.id)!, ply, c.params);
    expect(designFacts(((k: never, v: never) => translate('en', k, v)) as never, d)!.what).toBe('Crate');
  });
});
