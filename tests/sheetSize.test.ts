// The size of the sheets, set from the bar over the cut plan (src/model/sheetSize.ts, src/store/sheetPresets.ts).
import { describe, expect, it } from 'vitest';
import { CARD_500 as CARD, CORR_600 as CORR, PLY } from './testMaterials';
import { addRootPanel, createDesign, solve } from '../src/model/ops';
import { settle } from '../src/model/derived';
import { layoutOf } from '../src/model/layout';
import { setSheetSize } from '../src/model/sheetSize';
import { validate } from '../src/model/validate';
import { readPresets, withPreset } from '../src/store/sheetPresets';
import type { Design } from '../src/model/types';

const edit = (d: Design, fn: (x: Design) => void) => settle(d, (x) => (fn(x), solve(x)));
const off = (d: Design) => validate(d).filter((i) => i.key === 'val.offSheet').length;
function boards(n: number, m = PLY) {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, 200, 100);
  d.pieces[b].quantity = n;
  return settle(d, solve);
}
const byHand = (d: Design, i: number, x: number, y: number) => edit(d, (e) => void (e.placements[layoutOf(d).copies[i].key] = { sheet: 0, x, y, rot: 0, manual: true }));

describe('the size of the sheets', () => {
  it('changes the sheets and nothing of the design', () => {
    const d = boards(12), a = edit(d, (x) => setSheetSize(x, x.material.id, { w: 1000, h: 700 }));
    expect([a.material.sheetW, a.material.sheetH]).toEqual([1000, 700]);
    expect(a.material.id).toBe(d.material.id);
    expect(a.panels).toEqual(d.panels);
    const sheets = (x: Design) => Math.max(...Object.values(layoutOf(x).placements).map((p) => p.sheet)) + 1;
    expect(sheets(a)).toBe(1);
    expect(sheets(d)).toBeGreaterThan(1);
  });

  it('keeps a piece placed by hand where the new sheet still holds it, and lays the others again', () => {
    const big = edit(boards(2), (x) => setSheetSize(x, x.material.id, { w: 1000, h: 700 }));
    const d = byHand(byHand(big, 0, 20, 20), 1, 700, 500);
    const [a, b] = layoutOf(d).copies.map((c) => c.key);
    expect(off(d)).toBe(0);
    const s = edit(d, (x) => setSheetSize(x, x.material.id, { w: 600, h: 400 }));
    expect(s.placements[a]).toMatchObject({ x: 20, y: 20, manual: true });
    expect(s.placements[b]).toBeUndefined();
    expect(off(s)).toBe(0);
  });

  it('a turned piece is measured as it lies', () => {
    const d = edit(boards(1), (x) => setSheetSize(x, x.material.id, { w: 600, h: 400 }));
    const k = layoutOf(d).copies[0].key;
    // 200 × 100 turned: 100 wide, 200 high
    const t = edit(d, (x) => void (x.placements[k] = { sheet: 0, x: 20, y: 20, rot: 90, manual: true }));
    expect(edit(t, (x) => setSheetSize(x, x.material.id, { w: 150, h: 400 })).placements[k]).toBeDefined();
    expect(edit(t, (x) => setSheetSize(x, x.material.id, { w: 400, h: 150 })).placements[k]).toBeUndefined();
  });

  it('with two materials, each has its own', () => {
    const d = settle(createDesign(CARD), (x) => {
      addRootPanel(x, 0, 0, 100, 100);
      const b = addRootPanel(x, 200, 0, 100, 100);
      x.materials = { [CORR.id]: { ...CORR } };
      x.panels[b].material = CORR.id;
      solve(x);
    });
    const a = edit(d, (x) => setSheetSize(x, CORR.id, { w: 900, h: 500 }));
    expect([a.materials![CORR.id].sheetW, a.materials![CORR.id].sheetH]).toEqual([900, 500]);
    expect(a.material).toEqual(d.material);
  });
});

describe('sheet presets', () => {
  it('a size is kept once: saved again, it takes the new name', () => {
    let l = withPreset([], { w: 900, h: 600 }, '  Big laser ', 'a');
    l = withPreset(l, { w: 300, h: 200 }, '', 'b');
    expect(l).toEqual([{ id: 'a', w: 900, h: 600, name: 'Big laser' }, { id: 'b', w: 300, h: 200 }]);
    expect(withPreset(l, { w: 900, h: 600 }, 'Club', 'c')).toEqual([{ id: 'b', w: 300, h: 200 }, { id: 'c', w: 900, h: 600, name: 'Club' }]);
  });
  it('a damaged list loses only what is damaged', () => {
    expect(readPresets(null)).toEqual([]);
    expect(readPresets('{')).toEqual([]);
    expect(readPresets(JSON.stringify([{ id: 'a', w: 900, h: 600 }, null, { id: 'b', w: 5, h: 600 }, { id: 'c', w: '900', h: 1 }, { id: 'd', w: 400, h: 300, name: 7 }]))).toEqual([{ id: 'a', w: 900, h: 600 }, { id: 'd', w: 400, h: 300 }]);
  });
});
