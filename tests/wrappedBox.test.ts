// PLYWOOD_ENGINE_PLAN.md P5: half-round ends (5a), a window in a bent wall (5b), the doors underneath (5c).
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { allBands, bandLink } from '../src/model/bands';
import { wingBands } from '../src/model/wings';
import { toWorld } from '../src/model/frame';
import { mainTray } from '../src/templates/structures/box';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const flex = templateById('flexDoor')!;
const box = templateById('box')!;
const word = (key: string) => flex.params.find((x) => x.key === key)!;
const centre = (d: Design, name: string) => {
  const p = Object.values(d.panels).find((x) => x.name === name)!;
  return toWorld(p.frame, p.w / 2, p.h / 2, 0);
};

describe('P5: the wrapped box', () => {
  it('5a: square ends are as today; half-round ends bend round two bands with nothing straight between, clean', { timeout: 120_000 }, () => {
    const sq = generate(flex, PLY, defaults(flex));
    expect(Object.keys(sq.panels).some((id) => bandLink(sq, id))).toBe(false);
    const at = { ...defaults(flex), height: 50, flexEnds: 'half' };
    const d = generate(flex, PLY, at);
    expect(validate(d).map((i) => i.key)).toEqual([]);
    // the two side boards only link their bands; the plates' ends are half circles of the box's half height
    expect(Object.keys(d.panels).filter((id) => bandLink(d, id))).toHaveLength(2);
    expect(allBands(d)).toHaveLength(4);
    expect(Object.values(d.panels).filter((p) => p.name.startsWith('plate') || /^\d+$/.test(p.name))).toHaveLength(7);
    expect(word('flexEnds').allowed!('half', at, PLY)).toBe(true);
    // the radius is the height's half: no radius word asked
    expect(word('radius').when!(at, PLY)).toBe(false);
  });

  it('5c: the doors underneath, the root board on top, clean', { timeout: 120_000 }, () => {
    const top = generate(flex, PLY, defaults(flex));
    const d = generate(flex, PLY, { ...defaults(flex), opening: 'bottom' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    const H = Number(defaults(flex).height);
    expect(centre(top, '1')[1]).toBeCloseTo(0, 6);
    expect(centre(d, '1')[1]).toBeCloseTo(H, 6);
    expect(Object.keys(d.panels)).toHaveLength(Object.keys(top.panels).length);
    for (const doors of ['one', 'two'])
      expect(validate(generate(flex, PLY, { ...defaults(flex), opening: 'bottom', doors, flexEnds: 'half', height: 60 })).map((i) => i.key)).toEqual([]);
  });

  it('5b: a window in a round box\'s bend where it faces front, the slits a web clear of it', { timeout: 120_000 }, () => {
    const at = { ...defaults(box), width: 120, depth: 120, height: 80, shape: 'round' };
    const plain = generate(box, PLY, at);
    expect(plain.trays[mainTray(plain)!].bendWindow).toBeUndefined();
    for (const w of ['circle', 'rect']) {
      const d = generate(box, PLY, { ...at, window: w });
      expect(validate(d).map((i) => i.key)).toEqual([]);
      const b = Object.values(d.connections).flatMap((c) => (c.wing ? wingBands(d, c) : [])).find((x) => x.window)!;
      const q = b.window!;
      // the window: one closed path cut in the band
      expect(b.pattern.lines.paths.filter((p) => p.closed)).toHaveLength(1);
      for (const l of b.pattern.lines.cuts) {
        if (Math.abs(l.a.x - q.s) > q.w / 2 + 2 * 3) continue;
        const lo = Math.min(l.a.y, l.b.y), hi = Math.max(l.a.y, l.b.y);
        expect(hi <= q.y - q.h / 2 - 2 * 3 + 1e-9 || lo >= q.y + q.h / 2 + 2 * 3 - 1e-9).toBe(true);
      }
    }
    // with the base's tabs through the bend too
    expect(validate(generate(box, PLY, { ...at, window: 'circle', bendTabs: 'base' })).map((i) => i.key)).toEqual([]);
    expect(box.params.find((x) => x.key === 'window')!.allowed!('pattern', at, PLY)).toBe(false);
  });
});
