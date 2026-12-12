// PLYWOOD_ENGINE_PLAN.md 4a: a rounded box's corner radius. *Auto* is the least the board bends round, as before,
// unless that leaves a bend that does not bend: then the next radius up that builds clean (R3: only boxes refused before
// change). A radius asked is kept, never under the least.
import { describe, expect, it } from 'vitest';
import { materialById } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { roundedRadius } from '../src/templates/structures/box';
import { roundedMin } from '../src/easy/recipes';

const PLY = materialById('ply-3')!;
const CARD = materialById('card-0.5')!;
const box = templateById('box')!;
const p = (over: Record<string, string | number> = {}) => ({ ...defaults(box), shape: 'rounded', ...over });

describe('the rounded box\'s radius (4a)', () => {
  it('on 3 mm plywood at its default size: refused at the least radius before, clean now at a wider one', { timeout: 120_000 }, () => {
    const least = roundedMin(PLY, 45 + 10);
    const r = roundedRadius(box, PLY, p(), 160, 110, 45);
    expect(r).toBeGreaterThan(least);
    expect(validate(generate(box, PLY, p()))).toEqual([]);
    // the least itself still does not bend there (what made the box refused)
    expect(validate(generate(box, PLY, p({ bendRadius: least }))).some((i) => i.key === 'val.bendTight')).toBe(true);
  });

  it('where the least is clean, auto is the least (as before)', { timeout: 60_000 }, () => {
    expect(roundedRadius(box, CARD, p(), 160, 110, 45)).toBe(roundedMin(CARD, 55));
  });

  it('a radius asked is kept, and never less than the least', () => {
    expect(roundedRadius(box, PLY, p({ bendRadius: 50 }), 160, 110, 45)).toBe(50);
    expect(roundedRadius(box, PLY, p({ bendRadius: 1 }), 160, 110, 45)).toBe(roundedMin(PLY, 55));
  });

  it('offered only on a rounded box, a radius the box is wide enough for', { timeout: 120_000 }, () => {
    const def = box.params.find((x) => x.key === 'bendRadius')!;
    expect(def.when!(defaults(box), PLY)).toBe(false);
    expect(def.when!(p(), PLY)).toBe(true);
    expect(def.allowed!(60, p(), PLY)).toBe(false); // 2·60 + 10 > 110
  });
});
