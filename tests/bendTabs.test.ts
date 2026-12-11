// PLYWOOD_ENGINE_PLAN.md T: the tabbed living hinge, the base's tabs through the middle of each bend.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { mainTray } from '../src/templates/structures/box';
import { plateUnder, ringOn, wingBands } from '../src/model/wings';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const box = templateById('box')!;
const bands = (d: Design) => Object.values(d.connections).flatMap((c) => (c.wing ? wingBands(d, c) : []));

describe('the tabbed living hinge (T)', () => {
  it('none is as today; base: one tab at each corner bend, its slits kept clear of the notch, clean', { timeout: 60_000 }, () => {
    const at = { ...defaults(box), width: 120, depth: 90, height: 50, shape: 'rounded', bendRadius: 30 };
    const plain = generate(box, PLY, at);
    expect(plain.trays[mainTray(plain)!].bendTabs).toBeUndefined();
    expect(bands(plain).every((b) => !b.tabs)).toBe(true);
    const d = generate(box, PLY, { ...at, bendTabs: 'base' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    const bs = bands(d);
    expect(bs).toHaveLength(4);
    for (const b of bs) {
      expect(b.tabs).toHaveLength(1);
      expect(b.tabs![0].s).toBeCloseTo(b.lb / 2, 6);
      // no slit comes within two boards of the notch
      const q = b.tabs![0];
      for (const l of b.pattern.lines.cuts)
        if (Math.abs(l.a.x - q.s) < q.w / 2 + 2 * 3) expect(Math.min(l.a.y, l.b.y)).toBeGreaterThanOrEqual(q.top + 2 * 3 - 1e-9);
    }
    // fewer slits than without the tabs, the same columns
    expect(bs[0].pattern.count).toBe(bands(plain)[0].pattern.count);
  });

  it('a round box takes three tabs round its one long bend', { timeout: 60_000 }, () => {
    const d = generate(box, PLY, { ...defaults(box), width: 100, depth: 100, height: 50, shape: 'round', bendTabs: 'base' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    expect(bands(d).flatMap((b) => b.tabs ?? [])).toHaveLength(3);
  });

  it('is offered on the bent-wall presets, refused on card and on a bend too short', { timeout: 120_000 }, () => {
    // (the rounded polygon's own corners, 72° at 25 mm, are too short for a tab: at 50 mm they take one)
    for (const [id, more] of [['roundPolyBox', { radius: 50, size: 200 }], ['roundTrapBox', {}], ['heartBox', {}]] as const) {
      const t = templateById(id)!;
      const d = generate(t, PLY, { ...defaults(t), ...more, bendTabs: 'base' });
      expect(validate(d).map((i) => i.key), id).toEqual([]);
      expect(bands(d).some((b) => b.tabs?.length), id).toBe(true);
    }
    const poly = templateById('roundPolyBox')!;
    expect(poly.params.find((x) => x.key === 'bendTabs')!.allowed!('base', defaults(poly), PLY)).toBe(false);
    const w = box.params.find((x) => x.key === 'bendTabs')!;
    expect(w.when!({ ...defaults(box), shape: 'rounded' }, MATERIALS.find((m) => m.kind === 'card')!)).toBe(false);
    expect(w.allowed!('base', { ...defaults(box), width: 120, depth: 90, height: 50, shape: 'rounded', bendRadius: 10 }, PLY)).toBe(false);
  });

  it('4b: a rounded box on a base plate, its corners round; seated, the bends tab down into curved slots in it', { timeout: 120_000 }, () => {
    const at = { ...defaults(box), width: 120, depth: 90, height: 50, shape: 'rounded', bendRadius: 30, lid: 'none', overhang: 'plate' };
    const plate = generate(box, PLY, at);
    expect(validate(plate).map((i) => i.key)).toEqual([]);
    const B = plate.panels[plate.trays[mainTray(plate)!].baseId];
    const P = plateUnder(plate, B.id)!;
    expect(P).toBeTruthy();
    expect(P.sketch.kind === 'poly' && P.sketch.pts.every((q) => q.curve === 'round')).toBe(true);
    const d = generate(box, PLY, { ...at, bendTabs: 'seated' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    const Q = plateUnder(d, d.trays[mainTray(d)!].baseId)!;
    expect(bands(d).every((b) => b.tabs?.length === 1 && b.tabs[0].top === 0)).toBe(true);
    // a curved slot in the plate for each, the base cut back all along the bends (no head)
    expect(Object.values(d.connections).filter((c) => c.wing).length).toBe(4);
    expect(Q.id).toBeTruthy();
    const w = box.params.find((x) => x.key === 'bendTabs')!;
    expect(w.allowed!('seated', { ...at, overhang: 'none' }, PLY)).toBe(false);
    expect(w.why!('seated', { ...at, overhang: 'none' }, PLY)).toBe('sen.why.bendTabsPlate');
  });

  it('4c: a rim ring on the walls, held by their tabs; the bends tab up into it too, the slits clear at both edges', { timeout: 120_000 }, () => {
    const at = { ...defaults(box), width: 120, depth: 90, height: 50, shape: 'rounded', bendRadius: 30, lid: 'none', topRing: 'ring' };
    const d = generate(box, PLY, { ...at, bendTabs: 'base' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    const R = ringOn(d, mainTray(d)!)!;
    expect(R).toBeTruthy();
    expect(Object.values(d.connections).filter((c) => c.kind === 'tabslot' && (c.a.panelId === R.id || c.b.panelId === R.id))).toHaveLength(4);
    for (const b of bands(d)) {
      const q = b.tabs![0], H = b.span[1];
      for (const l of b.pattern.lines.cuts)
        if (Math.abs(l.a.x - q.s) < q.w / 2 + 2 * 3) expect(Math.max(l.a.y, l.b.y)).toBeLessThanOrEqual(H - 2 * 3 + 1e-9);
    }
    // a ring alone, no tabs on the bends: clean; not with a lid
    expect(validate(generate(box, PLY, at)).map((i) => i.key)).toEqual([]);
    expect(box.params.find((x) => x.key === 'topRing')!.allowed!('ring', { ...at, lid: 'liftoff' }, PLY)).toBe(false);
  });
});
