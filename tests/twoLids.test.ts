// PLYWOOD_ENGINE_PLAN.md G1: two lids on pins, hinged at the back and at the front, meeting over a divider.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { boxLid, lidParts } from '../src/easy/lid';
import { mainTray } from '../src/templates/structures/box';
import { knucklesOf, pinAxis, pinLids } from '../src/model/pinHinge';
import { dividersOn } from '../src/model/dividers';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const box = templateById('box')!;
const at = { ...defaults(box), width: 160, depth: 120, height: 60, lid: 'pins' };

describe('two lids on pins (G1)', () => {
  it('one lid is as today: the whole depth, hinged at the back, no divider added', { timeout: 60_000 }, () => {
    const d = generate(box, PLY, at);
    const [L] = pinLids(d);
    expect(pinLids(d)).toHaveLength(1);
    expect(L.pinLid!.edge).toBeUndefined();
    expect(L.pinLid!.span).toBeUndefined();
    expect(dividersOn(d, d.trays[mainTray(d)!].baseId)).toHaveLength(0);
  });

  it('two: a lid at each wall, each half the depth, a divider under where they meet, built clean', { timeout: 60_000 }, () => {
    const d = generate(box, PLY, { ...at, lids: 2 });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    const lids = pinLids(d);
    expect(lids.map((L) => L.pinLid!.edge ?? 'back').sort()).toEqual(['back', 'front']);
    const base = d.panels[d.trays[mainTray(d)!].baseId];
    for (const L of lids) {
      expect(L.h).toBeCloseTo(base.h / 2 - 0.5, 3);
      expect(knucklesOf(d, L.id)).toHaveLength(6);
    }
    // the two hinge lines on opposite sides of the box, the lids meeting a play apart
    const [a, b] = lids.map((L) => pinAxis(d, L.id)!);
    expect(Math.abs(a.o[2] - b.o[2])).toBeGreaterThan(base.h);
    expect(dividersOn(d, base.id)).toHaveLength(1);
    const lid = boxLid(d, mainTray(d)!);
    expect(lid).toMatchObject({ kind: 'hinged', pins: true });
    expect(lid.kind === 'hinged' && lid.second).toBeTruthy();
    expect(lidParts(d, lid)).toHaveLength(2 + 12);
  });

  it('an even number of spaces front to back keeps its middle divider; an odd number refuses two lids', { timeout: 120_000 }, () => {
    const even = generate(box, PLY, { ...at, lids: 2, spacesBy: 'count', nx: 1, ny: 2 });
    expect(pinLids(even)).toHaveLength(2);
    expect(dividersOn(even, even.trays[mainTray(even)!].baseId)).toHaveLength(1);
    const lids = box.params.find((x) => x.key === 'lids')!;
    expect(lids.allowed!(2, { ...at, spacesBy: 'count', nx: 1, ny: 3 }, PLY)).toBe(false);
    expect(lids.allowed!(2, at, PLY)).toBe(true);
  });
});
