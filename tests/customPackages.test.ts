// OPTIMISE_PLAN.md §8: the designs from blank that *Optimise* is measured on, and what each takes today (its parts, glue
// joints and board). A later step must beat these numbers and keep what each design holds (`Keep`).
// UPDATE_CUSTOM=1 rewrites the numbers, after a change to how a design from blank is built.
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { solve } from '../src/model/ops';
import { validate } from '../src/model/validate';
import { measure } from '../src/templates/dielines';
import { CUSTOM_MATERIALS, customPackages } from './customPackages';
import { loadFonts } from './fuzz/gen';

loadFonts();

const FILE = 'tests/customPackages.json';
type Now = { parts: number; glue: number; board: number };

describe('packages from blank', () => {
  const all = CUSTOM_MATERIALS.flatMap(customPackages);

  it('each holds what it says it does, and has no fault but the ones known today', () => {
    expect(new Set(all.map((p) => p.name)).size).toBe(all.length);
    for (const p of all) {
      const ds = Object.values(p.design.panels);
      const details = ds.flatMap((x) => x.details);
      expect(details.filter((x) => x.shape !== 'text' && x.op === 'cut').length, p.name).toBe(p.keep.cuts ?? 0);
      expect(details.filter((x) => x.shape === 'text').length, p.name).toBe(p.keep.texts ?? 0);
      expect(ds.filter((x) => x.divider).length, p.name).toBe(({ 2: 1, 3: 2, 4: 2 } as Record<number, number>)[p.keep.compartments ?? 1] ?? 0);
      const issues = [...new Set(validate(p.design).map((i) => i.key))];
      // a standing header touches the side walls' tops by the board's thickness; a hinged lid's flap meeting a divider: the app offers a fix, and an optimised dieline should not need one
      expect(issues.filter((k) => !(p.kind === 'full' && k === 'val.flapHitsDivider') && !(p.kind === 'header' && k === 'val.notJoined.short')), p.name).toEqual([]);
    }
  });

  it('what each takes today', () => {
    const now: Record<string, Now> = {};
    for (const p of all) {
      solve(p.design);
      const m = measure(p.design);
      now[p.name] = { parts: m.pieces, glue: m.glue, board: Math.round(m.board / 100) };
    }
    if (process.env.UPDATE_CUSTOM === '1') writeFileSync(FILE, `{\n${Object.entries(now).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
    expect(now).toEqual(JSON.parse(readFileSync(FILE, 'utf8')));
  });
});
