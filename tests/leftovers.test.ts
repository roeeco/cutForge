// What is left of a sheet, cut to rectangles and used again (NESTING_PLAN.md N6).
import { beforeAll, describe, expect, it } from 'vitest';
import { CARD_500 as CARD, CORR_600 as CORR, PLY } from './testMaterials';
import { readFileSync } from 'node:fs';
import { FONTS } from '../src/text/fonts';
import { registerFont } from '../src/text/registerFont';
import { addRootPanel, addTray, createDesign, solve } from '../src/model/ops';
import { settle } from '../src/model/derived';
import { layoutOf, nestJob, layJob, lightJob, placeByHand } from '../src/model/layout';
import { leftOn, leftoverLines, type FreeRect } from '../src/model/leftovers';
import { boardOf, chooseLeftovers, leftoversFor, sheetAt, worthKeeping } from '../src/model/sheets';
import { measureYield, yieldReport } from '../src/model/split';
import { validate } from '../src/model/validate';
import { prepareExport } from '../src/export/prepare';
import { batchExport, productionBatches } from '../src/export/batch';
import { sheetsToDxf } from '../src/export/dxf';
import { sheetToSvg } from '../src/export/svg';
import { parseProject, serializeProject } from '../src/model/serialize';
import { afterCut, cutOf, readKept, type KeptLeftover } from '../src/store/leftovers';
import { flattenContour, pointInPolygon, segDistPoint } from '../src/geom/vec';
import type { Design, MaterialProfile, P2 } from '../src/model/types';

const buf = (f: string) => {
  const b = readFileSync(`public/fonts/${f}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const loadNodeFonts = () => {
  for (const f of FONTS) registerFont(f.id, buf(`${f.file}-hebrew-400-normal.woff`), buf(`${f.file}-latin-400-normal.woff`));
};

function trays(q: number, m: MaterialProfile = CARD): Design {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, 60, 60);
  addTray(d, b, 50);
  d.pieces[b].quantity = q;
  return settle(d, solve);
}
const edit = (d: Design, fn: (x: Design) => void) => settle(d, (x) => (fn(x), solve(x)));
const lf = (w: number, h: number, m: MaterialProfile = CARD, id = `l${w}`) => ({ id, board: boardOf(m), w, h });

/** Is a rectangle clear of every outline on the sheet by `gap`? */
function clear(r: FreeRect, outlines: P2[][], gap: number): boolean {
  const c = [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
  return outlines.every(
    (o) =>
      !pointInPolygon(c[0], o) &&
      o.every((q, i) => {
        const n = o[(i + 1) % o.length];
        const dx = Math.max(r.x - q.x, 0, q.x - r.x - r.w), dy = Math.max(r.y - q.y, 0, q.y - r.y - r.h);
        return Math.hypot(dx, dy) >= gap - 1e-3 && c.every((p) => segDistPoint(p, q, n) >= gap - 1e-3);
      }),
  );
}

describe('what is left of a sheet', () => {
  beforeAll(loadNodeFonts);

  it('is the largest rectangles clear of the pieces, down to 200 × 150 mm', () => {
    for (const d of [trays(1), trays(5), trays(6), trays(2, CORR), trays(3, PLY)]) {
      const { copies, placements } = layoutOf(d);
      const sheets = prepareExport(d).sheets;
      let n = 0;
      sheets.forEach((s, i) => {
        const outlines = s.contours.filter((c) => c.role === 'outer').map((c) => flattenContour(c.contour, 0.1));
        const rects = leftOn(d, copies, placements, undefined, i);
        n += rects.length;
        rects.forEach((r, k) => {
          expect(worthKeeping(r.w, r.h)).toBe(true);
          expect(r.x >= 0 && r.y >= -1e-9 && r.x + r.w <= s.w + 1e-9 && r.y + r.h <= s.h + 1e-9).toBe(true);
          expect(clear(r, outlines, d.sheetSpacing)).toBe(true);
          for (const o of rects.slice(0, k)) expect(r.x >= o.x + o.w - 1e-6 || o.x >= r.x + r.w - 1e-6 || r.y >= o.y + o.h - 1e-6 || o.y >= r.y + r.h - 1e-6).toBe(true);
          if (k) expect(r.w * r.h).toBeLessThanOrEqual(rects[k - 1].w * rects[k - 1].h + 1e-6);
        });
      });
      expect(n > 0).toBe(d.pieces[d.order[0]].quantity !== 5);
    }
  });

  it('is cut only where the sheet’s edge does not end it, and a side two share once', () => {
    // a strip across the bottom: one line
    expect(leftoverLines([{ x: 0, y: 0, w: 500, h: 180 }], 500, 300)).toEqual([[{ x: 0, y: 180 }, { x: 500, y: 180 }]]);
    // a strip, and a piece standing on it at the right
    const two = leftoverLines([{ x: 0, y: 0, w: 600, h: 200 }, { x: 400, y: 200, w: 200, h: 200 }], 600, 400);
    expect(two).toEqual([[{ x: 400, y: 200 }, { x: 400, y: 400 }], [{ x: 0, y: 200 }, { x: 600, y: 200 }]]);
    // a whole sheet needs none
    expect(leftoverLines([{ x: 0, y: 0, w: 600, h: 400 }], 600, 400)).toEqual([]);
  });

  it('is on a layer of its own, last, marked with its size and grain; without the switch the file is as before', () => {
    const d = trays(1, CORR);
    const plain = prepareExport(d, 'compensated'), p = prepareExport(d, 'compensated', undefined, undefined, { leftovers: true });
    expect(p.sheets[0].left!.length).toBeGreaterThan(0);
    // the pieces' own lines are untouched, and first
    expect(p.sheets[0].contours.slice(0, plain.sheets[0].contours.length)).toEqual(plain.sheets[0].contours);
    const svg = sheetToSvg(p.sheets[0]), dxf = sheetsToDxf(p.sheets);
    expect(svg.indexOf('id="LEFTOVER"')).toBeGreaterThan(svg.indexOf('id="CUT"'));
    expect(svg).toContain('stroke="#FF8000"');
    expect(dxf).toContain('LEFTOVER');
    expect(sheetToSvg(plain.sheets[0])).not.toContain('LEFTOVER');
    expect(sheetsToDxf(plain.sheets)).not.toContain('LEFTOVER');
    // each mark lies inside its own rectangle
    p.sheets[0].left!.forEach((r, i) => {
      const mark = p.sheets[0].contours.filter((c) => c.ref?.detailId === `leftover-${i + 1}`);
      expect(mark.length).toBeGreaterThan(5);
      for (const c of mark) for (const q of flattenContour(c.contour, 0.1)) expect(q.x > r.x + 1 && q.x < r.x + r.w - 1 && q.y > r.y + 1 && q.y < r.y + r.h - 1).toBe(true);
    });
    // no arrow on a board with no grain
    const card = prepareExport(trays(1), 'nominal', undefined, undefined, { leftovers: true }).sheets[0];
    const marks = (s: typeof card) => s.contours.filter((c) => c.ref?.detailId === 'leftover-1').length;
    expect(marks(p.sheets[0])).toBeGreaterThan(0);
    expect(card.contours.filter((c) => c.ref?.detailId === 'leftover-1').every((c) => c.contour.segs.length !== 10)).toBe(true);
  });
});

describe('cutting from leftovers', () => {
  it('fills the ones chosen first, each its own size, then whole sheets', () => {
    const d = edit(trays(6), (x) => chooseLeftovers(x, [lf(260, 200)]));
    const { copies, placements } = layoutOf(d);
    const on = copies.filter((c) => placements[c.key].sheet === 0);
    expect(on.length).toBeGreaterThan(0);
    for (const c of on) {
      const p = placements[c.key], [w, h] = p.rot % 180 ? [c.h, c.w] : [c.w, c.h];
      expect(p.x >= 5 - 1e-6 && p.y >= 5 - 1e-6 && p.x + w <= 255 + 1e-6 && p.y + h <= 195 + 1e-6).toBe(true);
    }
    const s = prepareExport(d).sheets;
    expect(s.map((x) => [x.w, x.h, x.leftover])).toEqual([[260, 200, 'l260'], [500, 300, undefined]]);
    expect(yieldReport(d)).toMatchObject({ sheets: 1, leftovers: 1 });
    expect(measureYield(d).sheets).toBe(1);
    expect(validate(d).filter((i) => i.key === 'val.offSheet' || i.key === 'val.piecesOverlap')).toEqual([]);
    // the worker's job knows them too
    expect(layJob(JSON.parse(JSON.stringify(lightJob(nestJob(d)))))).toEqual(placements);
  });

  it('leaves one with room for no piece out of the file, and is only for its own board', () => {
    const small = edit(trays(1), (x) => chooseLeftovers(x, [lf(100, 100)]));
    expect(prepareExport(small).sheets.map((s) => [s.w, s.index])).toEqual([[500, 0]]);
    expect(yieldReport(small)).toMatchObject({ sheets: 1, leftovers: 0 });
    const other = edit(trays(1), (x) => chooseLeftovers(x, [lf(400, 280, CORR)]));
    expect(leftoversFor(other)).toEqual([]);
    expect(Object.values(layoutOf(other).placements)).toEqual(Object.values(layoutOf(trays(1)).placements));
  });

  it('a piece too big for it goes on a whole sheet, and one too big for any is still reported', () => {
    const d = createDesign(CARD);
    addRootPanel(d, 0, 0, 480, 280);
    addRootPanel(d, 600, 0, 900, 900);
    const x = edit(settle(d, solve), (y) => chooseLeftovers(y, [lf(250, 200)]));
    expect(Object.values(layoutOf(x).placements).map((p) => p.sheet).sort()).toEqual([1, 2]);
    expect(validate(x).some((i) => i.key === 'val.tooBig')).toBe(true);
  });

  it('pieces placed by hand keep their sheet when the leftovers change', () => {
    const d = trays(4), l = layoutOf(d), k = l.copies[0].key;
    const byHand = edit(d, (x) => placeByHand(x, l, k, { sheet: 0, x: 100, y: 60, rot: 0 }));
    const more = edit(byHand, (x) => chooseLeftovers(x, [lf(260, 200)]));
    expect(more.placements).toEqual({ [k]: { ...byHand.placements[k], sheet: 1 } });
    expect(sheetAt(more, undefined, 0)).toEqual({ w: 260, h: 200, leftover: 'l260' });
    const back = edit(more, (x) => chooseLeftovers(x, []));
    expect(back.placements[k].sheet).toBe(0);
    expect(back.leftovers).toBeUndefined();
    // one on a leftover taken away is laid again
    const on = edit(more, (x) => placeByHand(x, layoutOf(x), k, { sheet: 0, x: 10, y: 10, rot: 0 }));
    expect(edit(on, (x) => chooseLeftovers(x, [])).placements[k]).toBeUndefined();
  });

  it('is saved with the design; damaged entries are dropped', () => {
    const d = edit(trays(1), (x) => chooseLeftovers(x, [lf(260, 200)]));
    const read = parseProject(serializeProject(d));
    expect(read.leftovers).toEqual([lf(260, 200)]);
    // the teacher's files leave a student's choice out
    chooseLeftovers(read, []);
    expect(prepareExport(read).sheets.map((s) => s.w)).toEqual([500]);
    const raw = JSON.parse(serializeProject(d));
    const inner = raw.leftovers ? raw : raw.design;
    inner.leftovers = [{ id: 'a', board: 'card-0.5', w: -4, h: 200 }, 7, lf(300, 200)];
    expect(parseProject(JSON.stringify(raw)).leftovers).toEqual([lf(300, 200)]);
  });

  it('a class batch cuts from them and leaves its own; a leftover goes to one batch only', () => {
    const items = [1, 2, 3].map((i) => ({ id: `s${i}`, label: `S${i}`, design: trays(1) }));
    const r = batchExport(items, 'compensated', { cut: true, from: [lf(260, 200)] });
    if ('error' in r) throw new Error(r.error);
    expect(r.sheets[0]).toMatchObject({ w: 260, h: 200, leftover: 'l260' });
    expect(r.sheets.flatMap((s) => s.left ?? []).length).toBeGreaterThan(0);
    const wide = edit(trays(2), (x) => void (x.sheetSpacing = 6));
    const two = productionBatches([items[0], { id: 'w', label: 'W', design: wide }], 'compensated', { from: [lf(260, 200)] });
    expect(two.map((b) => ('error' in b.result ? -1 : b.result.sheets.filter((s) => s.leftover).length))).toEqual([1, 0]);
  });
});

describe('the list kept in the browser', () => {
  const A = { id: 'a', name: 'A' }, B = { id: 'b', name: 'B' };
  const left = (w: number) => ({ board: 'card-0.5', w, h: 200 });
  const show = (l: KeptLeftover[]) => l.map((x) => `${x.w}${x.used ? `>${x.used.id}` : ''}`);

  it('a download adds what it leaves; downloading again takes its place', () => {
    let l = afterCut([], A, [], [left(300), left(300), left(250)]);
    expect(show(l)).toEqual(['300', '300', '250']);
    const ids = l.map((x) => x.id);
    l = afterCut(l, A, [], [left(300), left(300), left(250)]);
    expect(l.map((x) => x.id)).toEqual(ids);
    // corrected by hand, it stays as corrected
    l = l.map((x, i) => (i ? x : { ...x, w: 290 }));
    expect(show(afterCut(l, A, [], [left(300), left(300)]))).toEqual(['290', '300']);
  });

  it('what a job is cut from is used, and free again when its next file does without it', () => {
    let l = afterCut([], A, [], [left(300)]);
    const id = l[0].id;
    l = afterCut(l, B, [id], [left(210)]);
    expect(show(l)).toEqual(['300>b', '210']);
    // A again: its leftover has been cut up by B, and is not counted a second time
    expect(show(afterCut(l, A, [], [left(300)]))).toEqual(['300>b', '210']);
    expect(show(afterCut(l, B, [], []))).toEqual(['300']);
  });

  it('a design cut a second time from its own leftover keeps what the first one left', () => {
    let l = afterCut([], A, [], [left(300), left(250)]);
    l = afterCut(l, A, [l[0].id], [left(220)]);
    expect(show(l)).toEqual(['300>a', '250', '220']);
  });

  it('is the size on the board, in whole millimetres; what is damaged is left out', () => {
    const p = prepareExport(trays(1), 'compensated', undefined, undefined, { leftovers: true });
    const { from, left: made } = cutOf(p.materials);
    expect(from).toEqual([]);
    expect(made.length).toBe(p.sheets[0].left!.length);
    for (const m of made) expect(m.board === 'card-0.5' && Number.isInteger(m.w) && Number.isInteger(m.h)).toBe(true);
    expect(readKept('{')).toEqual([]);
    expect(readKept(JSON.stringify([{ id: 'x' }, { ...left(300), id: 'y', used: 4 }]))).toEqual([{ ...left(300), id: 'y' }]);
  });
});
