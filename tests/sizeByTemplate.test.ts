// A template's box resized in the Workshop is made again from its settings (the bug hunt, 7 December 2026)
import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { boxSize, setBoxSize, type BoxDims, type SizeAs } from '../src/model/boxSize';
import { mainTray } from '../src/templates/structures/box';
import { validate } from '../src/model/validate';
import { addDetail } from '../src/model/ops';
import { sizeByTemplate } from '../src/templates/sizeByTemplate';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const made = (id: string) => generate(templateById(id)!, PLY, defaults(templateById(id)!));
const resized = (d: Design, k: keyof BoxDims, by: number) => {
  const tr = mainTray(d)!, as: SizeAs = d.sizeAs ?? 'outside';
  const s = boxSize(d, tr, as)!;
  return { e: produce(d, (x) => void setBoxSize(x as Design, tr, { [k]: s[k] + by }, as)), want: s[k] + by, as, tr };
};

describe('a template box resized in the Workshop', () => {
  it("a console's sloping panel follows its walls: made again, not stretched off them", () => {
    const d = made('console');
    const { e, want, as, tr } = resized(d, 'd', 20);
    // by hand, the panel comes off the side walls
    expect(validate(e).some((i) => i.key === 'val.broken')).toBe(true);
    const r = sizeByTemplate(d, e)!;
    expect(r).toBeTruthy();
    expect(boxSize(r, tr, as)!.d).toBeCloseTo(want, 1);
    expect(boxSize(r, tr, as)!.w).toBeCloseTo(boxSize(d, tr, as)!.w, 1);
    expect(validate(r)).toEqual([]);
    expect(r.template?.id).toBe('console');
  });
  it("a heart's width asked: its depth follows, as the template draws a heart", () => {
    const d = made('heartBox');
    const { e, as, tr } = resized(d, 'w', 20);
    const r = sizeByTemplate(d, e)!;
    expect(r).toBeTruthy();
    // (as wide as the edit made it)
    expect(boxSize(r, tr, as)!.w).toBeCloseTo(boxSize(e, tr, as)!.w, 1);
    expect(boxSize(r, tr, as)!.h).toBeCloseTo(boxSize(d, tr, as)!.h, 1);
    expect(validate(r)).toEqual([]);
  });
  it('a plain box resized lands on the size asked', () => {
    const d = made('box');
    const { e, want, as, tr } = resized(d, 'h', 15);
    const r = sizeByTemplate(d, e)!;
    expect(boxSize(r, tr, as)!.h).toBeCloseTo(want, 1);
  });
  it('anything but a resize is left to the hand edit', () => {
    const d = made('box');
    const tr = mainTray(d)!;
    const e = produce(d, (x) => void addDetail(x as Design, (x as Design).trays[tr].baseId, 'circle', 'cut', 30, 30, 10, 10));
    expect(sizeByTemplate(d, e)).toBeNull();
    const { e: e2 } = resized({ ...d, template: undefined } as Design, 'w', 10);
    expect(sizeByTemplate({ ...d, template: undefined } as Design, e2)).toBeNull();
  });
  it("a round-ended box's width, whose outside moves about half as fast as the setting: landed on exactly", () => {
    const d = made('roundTrapBox');
    for (const by of [20, -10]) {
      const { e, want, as, tr } = resized(d, 'w', by);
      // by hand too: its corners stay round, and its outline is as wide as asked (it came out 36 mm wider for 20)
      const B = e.panels[e.trays[tr].baseId];
      expect(B.sketch.kind === 'poly' && B.sketch.pts.every((q) => q.curve === 'round')).toBe(true);
      expect(boxSize(e, tr, as)!.w).toBeCloseTo(want, 3);
      const r = sizeByTemplate(d, e)!;
      expect(r).toBeTruthy();
      expect(boxSize(r, tr, as)!.w).toBeCloseTo(want, 1);
      expect(validate(r)).toEqual([]);
    }
  });
  it("a corrugated scoop tray made lower: its ramp slides in, as the template makes it at that height", () => {
    const C4 = MATERIALS.find((m) => m.id === 'corr-4')!;
    const t = templateById('scoopTray')!;
    const d = generate(t, C4, defaults(t));
    const { e, want, as, tr } = resized(d, 'h', -8);
    const r = sizeByTemplate(d, e)!;
    expect(r).toBeTruthy();
    expect(boxSize(r, tr, as)!.h).toBeCloseTo(want, 1);
    expect(validate(r)).toEqual([]);
    const fresh = generate(t, C4, r.template!.params);
    for (const c of Object.values(fresh.connections)) expect(r.connections[c.id]?.kind, c.id).toBe(c.kind);
  });
});
