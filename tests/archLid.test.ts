// PLYWOOD_ENGINE_PLAN.md 5d: the arched lid box: one strip as back, arched top and flap; a peg catch.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { recordOf } from '../src/templates/records';
import { flexDoors } from '../src/model/stripTrim';
import { allBands } from '../src/model/bands';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const arch = templateById('archLid')!;

describe('the arched lid box (5d)', () => {
  it('builds clean: a strip of three boards and two bands, the flap its one door, held by plates, a front wall and a base', { timeout: 120_000 }, () => {
    const d = generate(arch, PLY, defaults(arch));
    expect(arch.accepts!(PLY, defaults(arch))).toBeNull();
    expect(validate(d).map((i) => i.key)).toEqual([]);
    expect(Object.keys(d.panels)).toHaveLength(8);
    expect(allBands(d)).toHaveLength(2);
    const doors = flexDoors(d);
    expect(doors).toHaveLength(1);
    // every joint but the strip's folds is tab and slot; the flap and the peg join nothing
    const cs = Object.values(d.connections);
    expect(cs.filter((c) => c.kind !== 'fold').every((c) => c.kind === 'tabslot')).toBe(true);
    const flap = doors[0].b.panelId;
    expect(cs.filter((c) => c.a.panelId === flap || c.b.panelId === flap)).toHaveLength(1);
    // the peg's slot in the flap, and one in the front wall
    expect(d.panels[flap].details.filter((x) => x.op === 'cut' && x.shape === 'rect')).toHaveLength(1);
    expect(recordOf(d)).toEqual({ body: 'ring', doors: 1, flap: true });
  });

  it('other sizes', { timeout: 120_000 }, () => {
    for (const p of [{ width: 120, depth: 80, height: 70, radius: 20 }, { width: 220, depth: 160, height: 140, radius: 40 }])
      expect(validate(generate(arch, PLY, { ...defaults(arch), ...p })).map((i) => i.key)).toEqual([]);
  });

  it('the flex-door box keeps its record (its doors lie level)', { timeout: 120_000 }, () => {
    const flex = templateById('flexDoor')!;
    expect(recordOf(generate(flex, PLY, defaults(flex)))).toEqual({ body: 'ring', doors: 2 });
  });
});
