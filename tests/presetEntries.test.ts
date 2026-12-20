// The What to make list, each preset its own (owner, 20 December 2026): the list hangs on the board alone, worked out
// once a board and kept, and a preset is picked at its own sizes and words, never the last one's.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { presetChoice, presetEntries, presetEntriesSoon, presetWords, variantOfValue, warmPresets } from '../src/templates/catalogue';
import { generate, templateById } from '../src/templates/registry';

describe('the presets list', () => {
  it('lists, for every board, presets it can make at their own sizes, each once', () => {
    for (const m of MATERIALS) {
      const list = presetEntries(m);
      expect(list.length).toBeGreaterThan(5);
      expect(new Set(list).size).toBe(list.length);
      for (const v of list) {
        const c = presetChoice(v, m)!;
        expect(c, `${m.id} ${String(v)}`).not.toBeNull();
        expect(() => generate(templateById(c.id)!, m, c.params)).not.toThrow();
      }
    }
  }, 120_000);

  it('is kept: the second time it is at once, and the same whatever the design is now', () => {
    const m = MATERIALS[0];
    const first = presetEntries(m);
    const t0 = performance.now();
    const again = presetEntries(m, first[1]);
    expect(performance.now() - t0).toBeLessThan(50);
    expect(again.map((v) => variantOfValue(v)!.card.id)).toEqual(first.map((v) => variantOfValue(v)!.card.id));
  }, 60_000);

  it('a little at a time ends with the same list, and warming it ahead keeps it', async () => {
    const m = MATERIALS.find((x) => x.kind === 'plywood')!;
    await warmPresets(m);
    expect(await presetEntriesSoon(m)).toEqual(presetEntries(m));
  }, 120_000);

  it('picks a preset at its own sizes: the tray its own height, not the box it was picked from', () => {
    const m = MATERIALS[0];
    expect(presetChoice('tray', m)!.params.height).toBe(presetWords('tray')!.height);
    expect(presetChoice('box', m)!.params.height).toBe(presetWords('box')!.height);
    expect(presetWords('tray')!.height).not.toBe(presetWords('box')!.height);
  });
});
