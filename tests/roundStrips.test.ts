// PLYWOOD_ENGINE_PLAN.md 4d(i): a round or oval plywood box whose wall is longer than the sheet stands on two flats
// across from each other and is keyed at each, in two strips (before: refused as too big for the sheet). A wall that
// fits is one strip, as before.
import { describe, expect, it } from 'vitest';
import { materialById } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { roundPts } from '../src/model/round';

const PLY = materialById('ply-3')!;
const box = templateById('box')!;
const round = (w: number, d: number) => generate(box, PLY, { ...defaults(box), shape: 'round', width: w, depth: d, height: 60 });
const kinds = (d: ReturnType<typeof round>) => Object.values(d.connections).map((c) => c.kind).sort();

describe('a round wall too long for the sheet (4d(i))', () => {
  it('fits: one flat, one strip keyed shut once, as before', () => {
    const d = round(110, 110);
    expect(d.order).toHaveLength(2);
    expect(kinds(d)).toEqual(['finger', 'key']);
  });

  for (const [w, dd] of [[266, 111], [250, 250]]) {
    it(`${w} × ${dd}: two flats, two strips each keyed, clean`, { timeout: 60_000 }, () => {
      const d = round(w, dd);
      expect(validate(d)).toEqual([]);
      expect(d.order).toHaveLength(3);
      expect(kinds(d)).toEqual(['finger', 'finger', 'key', 'key']);
    });
  }

  it('the second flat has edge ids of its own', () => {
    const r = roundPts(200, 120, { shape: 'oval', rEnd: 40, seam: { at: 3 * Math.PI / 4, w: 20 }, seamB: { at: -Math.PI / 4, w: 20 } });
    expect(r.edgeIds.filter((e) => e.startsWith('seam')).sort()).toEqual(['seam', 'seam2']);
    expect(new Set(r.edgeIds).size).toBe(r.edgeIds.length);
  });
});
