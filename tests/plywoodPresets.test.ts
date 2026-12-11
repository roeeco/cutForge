// PLYWOOD_PRESETS_PLAN.md P2–P3 on pins (the owner, 11 December 2026): the Hinged box's kinds (Keepsake, Gift box,
// Bottle box), slotted corners, the planter crate, the wavy planter and the basket, each built clean on plywood and
// named as itself.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseStyle, styleById, styleListed, styleOf } from '../src/templates/styles';
import { plyCardOf, recognise } from '../src/templates/catalogue';
import { validate } from '../src/model/validate';
import { boxLid } from '../src/easy/lid';
import { mainTray } from '../src/templates/structures/box';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.kind === 'card')!;
const kinds = (d: ReturnType<typeof generate>) => Object.values(d.connections).map((c) => c.kind);

describe('the Hinged box on pins (P2)', () => {
  for (const id of ['keepsake', 'giftBox', 'bottleBox']) {
    it(`${id}: listed on plywood, its lid on pins, built clean, named itself`, { timeout: 120_000 }, () => {
      const s = styleById(id)!;
      const r = chooseStyle(s, PLY, defaults(templateById('box')!), templateById)!;
      expect(r.changes).toEqual([]);
      expect(styleOf(r.id, r.params)?.id).toBe(id);
      expect(styleListed(s, PLY, r.params, templateById)).toBe(true);
      const d = generate(templateById(r.id)!, PLY, r.params);
      expect(validate(d).map((i) => i.key)).toEqual([]);
      expect(boxLid(d, mainTray(d)!)).toMatchObject({ kind: 'hinged', pins: true });
      expect(recognise(d)?.v.id).toBe(id);
      expect(plyCardOf(id)?.card.id).toBe('hingedBox');
      // not on card
      expect(styleListed(s, CARD, r.params, templateById)).toBe(false);
    });
  }
});

describe('slotted corners and the rustic presets (P2–P3)', () => {
  it('a slotted box: four walls crossing in half-laps, a base between them, no glue, nothing to warn about', () => {
    const t = templateById('slotBox')!;
    const d = generate(t, PLY, defaults(t));
    expect(kinds(d).filter((k) => k === 'halflap')).toHaveLength(4);
    expect(kinds(d)).not.toContain('glue');
    expect(validate(d)).toEqual([]);
    expect(recognise(d)?.v.id).toBe('slotBox');
    expect(plyCardOf('slotBox')?.card.id).toBe('openBox');
  });

  it('the planter crate has a hand slot in each end; the wavy planter wave tops', () => {
    const t = templateById('slotBox')!;
    const crate = generate(t, PLY, { ...defaults(t), ...styleById('planterCrate')!.sizes, handles: 'slots' });
    expect(validate(crate)).toEqual([]);
    expect(crate.order.filter((id) => crate.panels[id].details.some((x) => x.op === 'cut'))).toHaveLength(2);
    expect(recognise(crate)?.v.id).toBe('planterCrate');
    expect(plyCardOf('planterCrate')?.card.id).toBe('crate');
    const wavy = generate(t, PLY, { ...defaults(t), ...styleById('wavyPlanter')!.sizes, edge: 'wave' });
    expect(validate(wavy)).toEqual([]);
    expect(wavy.order.filter((id) => ((wavy.panels[id].sketch as { pts?: unknown[] }).pts?.length ?? 0) > 10).length).toBeGreaterThanOrEqual(4);
    expect(recognise(wavy)?.v.id).toBe('wavyPlanter');
    expect(plyCardOf('wavyPlanter')?.group).toBe('crates');
  });

  it('the basket: two ends, a base, slats on each slope, a handle bar; built clean', () => {
    const t = templateById('basket')!;
    const d = generate(t, PLY, defaults(t));
    expect(d.order).toHaveLength(10);
    expect(validate(d)).toEqual([]);
    expect(recognise(d)?.v.id).toBe('basket');
    expect(plyCardOf('basket')?.group).toBe('crates');
    // two slats a side as well
    const two = generate(t, PLY, { ...defaults(t), slats: 2 });
    expect(two.order).toHaveLength(8);
    expect(validate(two)).toEqual([]);
  });
});
