// Fruit trays (STANDARD_LIBRARY_PLAN.md L9, the owner's list: FEFCO 0435, 0436; after pacxio's `tray_stack.py` and
// `tray_rims.py`): a stacking tab standing up from the middle of each end wall's top, a notch in the base's edge under it
// for the tab of the tray below; on 0422's rolled ends (0435), or on corner flaps glued inside the long walls with a
// narrow rim along each long wall's top (0436).
import { describe, expect, it } from 'vitest';
import { MATERIALS, tOf } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { buildsClean } from '../src/standards/build';
import { longWalls } from '../src/model/displayTray';
import { endWalls, hasStackTabs } from '../src/model/fruitTray';
import { STACK_CLEAR, stackTabFor, stackTabPolys } from '../src/model/stackTab';
import { narrowRim, topFlapsOf } from '../src/model/topFlaps';
import { extrasByPanel } from '../src/model/geometry';
import { hasRollEnds } from '../src/model/rollEnd';
import { mainTray } from '../src/templates/structures/box';
import { standardOf } from '../src/standards/name';
import { stdById } from '../src/standards/entries';

const box = templateById('box')!;
const at = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = at('card-0.5'), CORR = at('corr-1.6'), CORR4 = at('corr-4');
const W0435 = { lid: 'none', double: 'sides', stackTab: 'center' };
const W0436 = { lid: 'none', flapsOn: 'end', stackTab: 'center', topFlaps: 'narrow' };

describe('stacking tabs', () => {
  for (const m of [CARD, CORR, CORR4])
    for (const [name, w] of [['0435', W0435], ['0436', W0436]] as const)
      for (const s of [{ width: 160, depth: 110, height: 45 }, { width: 120, depth: 90, height: 40 }, { width: 250, depth: 160, height: 60 }])
        it(`${name} on ${m.id} at ${s.width}×${s.depth}×${s.height} builds clean`, () => {
          const d = generate(box, m, { ...defaults(box), ...w, ...s });
          expect(buildsClean(d)).toBe(true);
          expect(hasStackTabs(d, mainTray(d)!)).toBe(true);
        });

  it("pacxio's sizes: a fifth of the wall wide (20 to 45 mm), three boards tall and at least 8 mm", () => {
    expect(stackTabFor(150, 1.6)).toEqual({ w: 30, h: 8 });
    expect(stackTabFor(60, 1.6)).toEqual({ w: 20, h: 8 });
    expect(stackTabFor(400, 4)).toEqual({ w: 45, h: 12 });
  });

  it("a tab in the middle of each end wall's top, standing up from it; none on the long walls", () => {
    const d = generate(box, CORR, { ...defaults(box), ...W0435 });
    const t = mainTray(d)!;
    const ends = endWalls(d, t);
    expect(ends.length).toBe(2);
    for (const id of ends) {
      const p = d.panels[id];
      const [tab] = stackTabPolys(p);
      const xs = tab.map((q) => q.x), ys = tab.map((q) => q.y);
      expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(p.w / 2, 6);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(stackTabFor(p.w, tOf(d, id)).w, 6);
      expect(Math.min(...ys)).toBeCloseTo(p.h, 6);
      expect(Math.max(...ys)).toBeCloseTo(p.h + p.stackTab!.h, 6);
    }
    for (const id of longWalls(d, t)!) expect(d.panels[id].stackTab).toBeUndefined();
  });

  it("the base is notched under each tab, and 0435's rolled ends notched round it", () => {
    const d = generate(box, CORR, { ...defaults(box), ...W0435 });
    const t = mainTray(d)!;
    expect(hasRollEnds(d, t)).toBe(true);
    const x = extrasByPanel(d);
    const base = d.trays[t].baseId;
    expect(x.get(base)!.cuts.length).toBeGreaterThanOrEqual(2);
    for (const id of endWalls(d, t)) {
      const p = d.panels[id];
      expect(x.get(id)!.adds).toContainEqual(stackTabPolys(p)[0]);
      // the roll's notch: the tab's width and a clearance each side
      const notch = x.get(id)!.cuts.find((c) => Math.max(...c.map((q) => q.y)) > p.h + p.stackTab!.h);
      expect(notch).toBeDefined();
      const xs = notch!.map((q) => q.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(p.stackTab!.w + 2 * STACK_CLEAR, 6);
    }
  });

  it("0436's rims: a fifth of the inside across deep (at most 40 mm), on the long walls, their ears inside the ends", () => {
    expect(narrowRim(110)).toBeCloseTo(22, 9);
    expect(narrowRim(300)).toBe(40);
    const d = generate(box, CORR, { ...defaults(box), ...W0436, width: 160, depth: 110, height: 45 });
    const flaps = topFlapsOf(d, mainTray(d)!);
    expect(flaps.length).toBe(2);
    for (const id of flaps) {
      expect(d.panels[id].h).toBeCloseTo(narrowRim(110), 6);
      expect(d.panels[id].edgeFlaps!.map((f) => f.shape)).toEqual(['dust', 'dust']);
    }
  });

  it('offered on an open box of straight walls of card or corrugated; the top flaps not with a finger cut', () => {
    const when = (key: string, p: Record<string, unknown>, m = CORR) => box.params.find((x) => x.key === key)!.when!(p as never, m);
    expect(when('stackTab', { ...defaults(box), lid: 'none' })).toBe(true);
    expect(when('stackTab', { ...defaults(box), lid: 'hinged' })).toBe(false);
    expect(when('stackTab', { ...defaults(box), lid: 'none' }, at('ply-3'))).toBe(false);
    expect(when('topFlaps', { ...defaults(box), lid: 'none', finger: 'scoop' })).toBe(false);
    expect(when('stackTab', { ...defaults(box), lid: 'none', finger: 'scoop' })).toBe(true);
  });

  it('off, the tray is as before', () => {
    const d = generate(box, CORR, { ...defaults(box), lid: 'none' });
    expect(hasStackTabs(d, mainTray(d)!)).toBe(false);
  });
});

describe('in the library', () => {
  it('0435 and 0436 are their codes on corrugated', () => {
    for (const [code, w] of [['0435', W0435], ['0436', W0436]] as const) {
      const e = stdById(`fefco-${code}`)!;
      expect(e.words).toEqual(w);
      const params = { ...defaults(box), ...e.sizes, ...e.words };
      expect(standardOf({ template: { id: 'box', version: 1, params }, material: CORR })?.code).toBe(`FEFCO ${code}`);
    }
  });
});
