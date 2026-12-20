// The built-in boards' What to make lists, shipped ahead of time (src/templates/presetLists.ts) so the menu opens at
// once. Run with UPDATE_PRESET_LISTS=1 to write the file anew after a catalogue change.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { presetListsNow } from '../src/templates/catalogue';
import { PRESET_LISTS } from '../src/templates/presetLists';

describe('the shipped preset lists', () => {
  it('match the catalogue (UPDATE_PRESET_LISTS=1 writes them anew)', () => {
    const now = presetListsNow(MATERIALS);
    if (process.env.UPDATE_PRESET_LISTS) {
      const head = `// Written by tests/presetLists.test.ts (UPDATE_PRESET_LISTS=1 npx vitest run tests/presetLists.test.ts); that test
// fails when it no longer matches the catalogue. The What to make list of each built-in board, ahead of time:
// [variant, card, same-design key (hashed), group heading] in list order, by \`[id, kind, thickness]\`.
export const PRESET_LISTS: Record<string, [string, string, string, string][]> = `;
      writeFileSync(new URL('../src/templates/presetLists.ts', import.meta.url), `${head}${JSON.stringify(now, null, 1)};\n`);
      return;
    }
    expect(PRESET_LISTS).toEqual(now);
  }, 180_000);
});
