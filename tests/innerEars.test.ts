// FEFCO 0425 (STANDARD_LIBRARY_PLAN.md L9, the owner's list; after pacxio's `inner_ears`, engine/tray_roll.py): a tray
// rolled on all four walls (0425.1) whose front's and back's liners carry ears too, folded square into the side walls'
// pockets behind their liners, so a side's pocket holds the front's corner flap and the ear: four layers in all.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { buildsClean } from '../src/standards/build';
import { hasInnerEars, rollSides } from '../src/model/rollEnd';
import { allFoldOvers, EAR_TAN, earsInto, pocketOf } from '../src/model/foldover';
import { extrasByPanel } from '../src/model/geometry';
import { mainTray } from '../src/templates/structures/box';
import { standardOf } from '../src/standards/name';
import { stdById } from '../src/standards/entries';
import { traitsOf } from '../src/templates/dielines';
import { findEdge, segLength } from '../src/model/edges';

const box = templateById('box')!;
const at = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = at('card-0.5'), CORR = at('corr-1.6');
const W0425 = { lid: 'none', double: 'all', innerEars: 'ears' };

describe('inner ears', () => {
  for (const m of [CARD, CORR])
    for (const s of [{ width: 160, depth: 110, height: 45 }, { width: 120, depth: 90, height: 40 }, { width: 200, depth: 130, height: 60 }])
      it(`0425 on ${m.id} at ${s.width}×${s.depth}×${s.height} builds clean`, () => {
        const d = generate(box, m, { ...defaults(box), ...W0425, ...s });
        expect(buildsClean(d)).toBe(true);
        expect(hasInnerEars(d, mainTray(d)!)).toBe(true);
        // (card's sheet takes the bigger nets only cut into glued pieces, as 0425.1's; on corrugated so does the biggest,
        // its inside as stated between the liners)
        if (m.kind === 'corrugated' && s.width < 200) expect(traitsOf(d)).toContain('noGlue');
      });

  it("each side's pocket holds the corner flap and the ear: two boards; the front and back have none", () => {
    const d = generate(box, CORR, { ...defaults(box), ...W0425 });
    const tr = mainTray(d)!, t = CORR.thickness;
    for (const id of rollSides(d, tr)!) {
      expect(pocketOf(d, d.panels[id])).toBeCloseTo(2 * t, 9);
      expect(earsInto(d, d.panels[id])).toBeCloseTo(t, 9);
    }
    for (const id of rollSides(d, tr, true)!) expect(pocketOf(d, d.panels[id])).toBe(0);
  });

  it("the front's and back's liners run on into the sides' pockets, an ear as deep as the corner flaps at each end", () => {
    const d = generate(box, CORR, { ...defaults(box), ...W0425 });
    const tr = mainTray(d)!, t = CORR.thickness;
    const flap = Object.values(d.connections).find((c) => !c.grown && c.trayId === tr && c.kind === 'glue')!.flap!;
    for (const id of rollSides(d, tr, true)!) {
      const g = allFoldOvers(d).find((x) => x.panelId === id)!.g;
      const L = segLength(findEdge(d.panels[id], 'e2')!);
      // to the side wall, its corner flap and no further: the ear goes in the next layer
      expect(g.liner.x0).toBeCloseTo(2 * t, 9);
      expect(L - g.liner.x1).toBeCloseTo(2 * t, 9);
      expect(g.liner.ears).toEqual([flap, flap]);
    }
    // the sides' liners stay plain
    for (const id of rollSides(d, tr)!) expect(allFoldOvers(d).find((x) => x.panelId === id)!.g.liner.ears).toEqual([0, 0]);
  });

  it('in the flat net, an ear beyond each end of the liner, scored at its root, its free corners cut back 15°', () => {
    const d = generate(box, CORR, { ...defaults(box), ...W0425 });
    const tr = mainTray(d)!;
    const id = rollSides(d, tr, true)![0];
    const g = allFoldOvers(d).find((x) => x.panelId === id)!.g;
    const ed = g.liner.ears[0];
    const ears = g.adds.filter((a) => a.poly.length === 4 && Math.abs(Math.abs(a.poly[1].x - a.poly[0].x) + Math.abs(a.poly[1].y - a.poly[0].y) - ed - ed * EAR_TAN) < 1e-6);
    expect(ears.length).toBe(2);
    expect(extrasByPanel(d).get(id)!.adds.length).toBeGreaterThanOrEqual(4);
  });

  it('offered on a tray rolled on all four walls only', () => {
    const when = (p: Record<string, unknown>, m = CORR) => box.params.find((x) => x.key === 'innerEars')!.when!(p as never, m);
    expect(when({ ...defaults(box), lid: 'none', double: 'all' })).toBe(true);
    expect(when({ ...defaults(box), lid: 'none', double: 'sides' })).toBe(false);
    expect(when({ ...defaults(box), lid: 'none', double: 'all' }, at('ply-3'))).toBe(false);
  });

  it('off, 0425.1 is as before', () => {
    const d = generate(box, CORR, { ...defaults(box), lid: 'none', double: 'all' });
    expect(hasInnerEars(d, mainTray(d)!)).toBe(false);
    for (const id of rollSides(d, mainTray(d)!)!) expect(pocketOf(d, d.panels[id])).toBeCloseTo(CORR.thickness, 9);
  });

  it('0425 is its code on corrugated', () => {
    const e = stdById('fefco-0425')!;
    expect(e.words).toEqual(W0425);
    const params = { ...defaults(box), ...e.sizes, ...e.words };
    expect(standardOf({ template: { id: 'box', version: 1, params }, material: CORR })?.code).toBe('FEFCO 0425');
    expect(standardOf({ template: { id: 'box', version: 1, params: { ...params, innerEars: 'none' } }, material: CORR })?.code).toBe('FEFCO 0425.1');
  });
});
