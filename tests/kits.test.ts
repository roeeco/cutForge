// KITS_PLAN.md: a class batch cut as kits, each student's parts held by tabs in a frame of their own.
import { describe, expect, it } from 'vitest';
import { batchExport, type BatchItem } from '../src/export/batch';
import { sharedBatches } from '../src/export/project';
import { tabbed } from '../src/export/bridges';
import { frameRect, kitDefaults, kitSettings, layKits } from '../src/export/kits';
import { MATERIALS } from '../src/model/materials';
import { tooNear } from '../src/model/nest';
import { packRects } from '../src/model/rects';
import { addRootPanel, addTray, createDesign, solve } from '../src/model/ops';
import { pieceCopies } from '../src/model/pack';
import type { Contour, TaggedContour } from '../src/geom/types';
import { circleContour, contourBBox, flattenContour, polygonContour } from '../src/geom/vec';
import { CUSTOM_MATERIALS, customPackages } from './customPackages';
import { loadFonts } from './fuzz/gen';

loadFonts();
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!, CARD = CUSTOM_MATERIALS[0], CORR = CUSTOM_MATERIALS[1];
const kits = { title: '7B', of: kitDefaults };

const board = (m = CARD, ...sizes: [number, number][]) => {
  const d = createDesign(m);
  sizes.forEach(([w, h], i) => addRootPanel(d, i * 900, 0, w, h));
  solve(d);
  return d;
};
const done = (items: BatchItem[], opts = {}) => {
  const r = batchExport(items, 'compensated', { kits, ...opts });
  if ('error' in r) throw new Error(r.error);
  return r;
};
const box = (cs: TaggedContour[]) => cs.map((c): { minX: number; minY: number; maxX: number; maxY: number } => contourBBox(c.contour)).reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }));
const long = (c: Contour) => flattenContour(c, 0.01).reduce((a, p, i, all) => a + (i ? Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) : 0), 0);
const ends = (c: Contour) => [c.segs[0].a, c.segs[c.segs.length - 1].b];
/** The gaps between an outline's chains, end to start. */
const gaps = (cs: Contour[]) => cs.map((c, i) => { const a = ends(c)[1], b = ends(cs[(i + 1) % cs.length])[0]; return { w: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; });

describe('a class cut as kits', () => {
  for (const m of CUSTOM_MATERIALS)
    it(`every student's parts are in their own frame, whole and held: ${m.id}`, { timeout: 60_000 }, () => {
      const packs = customPackages(m), items = packs.map((p, i) => ({ id: `s${i}`, label: `Student ${i}`, design: p.design }));
      const r = done(items, { cut: true }), set = kitDefaults(m);
      expect(r.big).toEqual([]);
      expect(r.errors).toEqual([]);
      expect([...new Set(r.sheets.flatMap((s) => s.kits!.map((k) => k.id)))].sort()).toEqual(items.map((x) => x.id).sort());
      const seen = new Map<string, number>();
      for (const s of r.sheets) {
        const all = [...s.kits!, ...(s.left ?? [])];
        for (const [i, a] of all.entries()) {
          expect(a.x > -1e-6 && a.y > -1e-6 && a.x + a.w < s.w + 1e-6 && a.y + a.h < s.h + 1e-6).toBe(true);
          for (const b of all.slice(i + 1)) expect(a.x + a.w < b.x + 1e-3 || b.x + b.w < a.x + 1e-3 || a.y + a.h < b.y + 1e-3 || b.y + b.h < a.y + 1e-3, 'frames apart').toBe(true);
        }
        // every line of the frames is cut once: no two lie on each other
        const lines = s.contours.filter((c) => c.op === 'leftover').map((c) => contourBBox(c.contour));
        for (const [i, a] of lines.entries())
          for (const b of lines.slice(i + 1)) {
            const w = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX), h = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
            expect((w > 1e-3 && h > -1e-6) || (h > 1e-3 && w > -1e-6), 'a line cut twice').toBe(false);
          }
        const byPiece = new Map<string, TaggedContour[]>();
        for (const c of s.contours) if (c.ref?.pieceKey) byPiece.set(c.ref.pieceKey, [...(byPiece.get(c.ref.pieceKey) ?? []), c]);
        for (const [key, cs] of byPiece) {
          seen.set(key, (seen.get(key) ?? 0) + 1);
          const b = box(cs), id = `s${key.split(':')[0]}`;
          const f = s.kits!.find((k) => k.id === id && b.minX > k.x && b.maxX < k.x + k.w && b.minY > k.y && b.maxY < k.y + k.h);
          expect(f, `${key} is in its own frame`).toBeTruthy();
          const side = Math.min(b.minX - f!.x, f!.x + f!.w - b.maxX, b.minY - f!.y, f!.y + f!.h - b.maxY);
          expect(side).toBeGreaterThan(5 - m.kerf);
          // no outline is closed: a part cut all round would fall out
          const outer = cs.filter((c) => c.op === 'cut' && c.role === 'outer');
          expect(outer.length).toBeGreaterThan(0);
          expect(outer.every((c) => !c.contour.closed), `${key} is held`).toBe(true);
          for (const g of gaps(outer.map((c) => c.contour))) expect(g.w).toBeCloseTo(set.tab + m.kerf, 2);
        }
        // each frame has its name engraved, inside it
        for (const k of s.kits!) {
          const name = s.contours.filter((c) => c.op === 'engrave' && c.ref?.detailId === `kit-${k.id.slice(1)}-${k.n}`);
          expect(name.length, k.label).toBeGreaterThan(0);
          const b = box(name);
          expect(b.minX > k.x && b.maxX < k.x + k.w && b.minY > k.y && b.maxY < k.y + k.h).toBe(true);
        }
      }
      expect(seen.size).toBe(items.reduce((n, x) => n + pieceCopies(x.design).length, 0));
      expect([...seen.values()].every((n) => n === 1)).toBe(true);
    });

  it('the parts in a frame are as far apart as on any sheet, and no board with a grain is turned', { timeout: 30_000 }, () => {
    for (const m of [CARD, CORR]) {
      const ds = customPackages(m).filter((p) => /ividers|liftOff|twoBoxes/.test(p.kind)).filter((_, i) => i % 3 === 0).map((p) => p.design), synth = createDesign(m);
      const { frames } = layKits(synth, ds.map((d, i) => pieceCopies(d).map((c) => ({ ...c, mat: m.id, key: `${i}:${c.key}` }))), kitDefaults(m));
      expect(frames.length).toBeGreaterThanOrEqual(ds.length);
      for (const f of frames) for (const c of f.copies) expect(tooNear(synth, f.copies, f.shape.at, c.key), c.key).toEqual([]);
      if (m.grain !== 'none') for (const f of frames) for (const p of [f.place, ...Object.values(f.shape.at)]) expect(p.rot % 180).toBe(0);
    }
  });

  it('a design too large for one frame has two, numbered', () => {
    const r = done([{ id: 'a', label: 'Dana', design: board(CARD, [400, 300], [400, 300], [100, 80]) }]);
    const ks = r.sheets.flatMap((s) => s.kits!);
    expect(ks.map((k) => `${k.n}/${k.of}`).sort()).toEqual(['1/2', '2/2']);
  });

  it('a part as long as the sheet lets has a thinner frame at its ends; a longer one is left out and named', () => {
    const r = done([{ id: 'a', label: 'Long', design: board(CARD, [CARD.sheetW - 10, 100]) }, { id: 'b', label: 'Longer', design: board(CARD, [CARD.sheetW + 10, 100]) }]);
    expect(r.big).toEqual(['b']);
    expect(r.sheets).toHaveLength(1);
    expect(r.sheets[0].kits).toMatchObject([{ id: 'a', x: 0, w: CARD.sheetW, h: 100 + 2 * kitDefaults(CARD).frame }]);
  });

  it('small kits share a sheet, their frames touching; loose parts are laid as they were', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, label: `S${i}`, design: board(CORR, [150, 100]) }));
    const r = done(items);
    // 166 × 116 with their frames: four across and four down
    expect(r.sheets).toHaveLength(1);
    const xs = new Set(r.sheets[0].kits!.map((k) => Math.round(k.x)));
    expect([...xs].sort((a, b) => a - b)).toEqual([0, 166, 332, 498]);
    const loose = sharedBatches(items, 'compensated').batches[0].result;
    expect('error' in loose ? 0 : loose.sheets[0].contours.filter((c) => c.role === 'outer').every((c) => c.contour.closed)).toBe(true);
  });

  it('a chosen leftover holds a kit before a whole sheet does', () => {
    const r = done([{ id: 'a', label: 'A', design: board(CORR, [150, 100]) }], { from: [{ id: 'l', board: 'corrugated-1.6', w: 220, h: 160 }] });
    expect(r.sheets).toMatchObject([{ leftover: 'l', w: 220, h: 160 }]);
  });

  it('frames of every width stay on the sheet, and the frame is as wide as asked', () => {
    for (const frame of [4, 6, 12, 25]) {
      const { frames } = layKits(createDesign(CARD), [pieceCopies(board(CARD, [200, 100]))], { ...kitDefaults(CARD), frame });
      const r = frameRect(frames[0]);
      expect([r.w, r.h].sort((a, b) => b - a)).toEqual([200 + 2 * frame, 100 + 2 * frame]);
      // a frame thinner than the sheet's margin is moved in from its edge
      expect(r.x).toBeCloseTo(Math.max(0, 5 - frame), 6);
    }
  });
});

describe('rectangles that touch', () => {
  it('lie on the sheet and on none of each other, the same every time', () => {
    let s = 5;
    const r = () => (s = (s * 48271) % 2147483647) / 2147483647, W = 688, H = 488;
    for (let k = 0; k < 6; k++) {
      const items = Array.from({ length: 24 }, () => [{ w: 110 + r() * 290, h: 80 + r() * 220 }, { w: 120 + r() * 200, h: 120 + r() * 200 }]);
      const puts = packRects(items, (n) => (n === 0 ? { w: 200, h: 150 } : { w: W, h: H }), 1, k % 2 === 0);
      expect(puts).toEqual(packRects(items, (n) => (n === 0 ? { w: 200, h: 150 } : { w: W, h: H }), 1, k % 2 === 0));
      const at = puts.map((p, i) => ((q) => ({ sheet: p.sheet, x0: p.x, y0: p.y, x1: p.x + (p.turned ? q.h : q.w), y1: p.y + (p.turned ? q.w : q.h) }))(items[i][p.shape]));
      for (const [i, a] of at.entries()) {
        expect(a.x0 > -1e-6 && a.y0 > -1e-6 && a.x1 <= (a.sheet ? W : 200) + 1e-6 && a.y1 <= (a.sheet ? H : 150) + 1e-6).toBe(true);
        for (const b of at.slice(i + 1)) expect(a.sheet !== b.sheet || a.x1 <= b.x0 + 1e-6 || b.x1 <= a.x0 + 1e-6 || a.y1 <= b.y0 + 1e-6 || b.y1 <= a.y0 + 1e-6).toBe(true);
      }
      if (k % 2) expect(puts.every((p) => !p.turned)).toBe(true);
      const n = new Set(at.map((a) => a.sheet)).size;
      expect(n).toBeLessThanOrEqual(8);
    }
  });
});

describe('the tabs', () => {
  const rect = polygonContour([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }]);
  it('are as wide and about as far apart as asked, clear of the corners', () => {
    for (const [every, n] of [[150, 4], [100, 6], [60, 10]]) {
      const parts = tabbed(rect, { gap: 1, every });
      expect(parts).toHaveLength(n);
      expect(parts.reduce((a, c) => a + long(c), 0)).toBeCloseTo(600 - n, 4);
      for (const g of gaps(parts)) expect(Math.min(Math.min(g.x, 200 - g.x) + Math.min(g.y, 100 - g.y))).toBeGreaterThan(4);
    }
  });
  it('hold a round part, and a very small one by one', () => {
    const ring = tabbed(circleContour(0, 0, 30), { gap: 1, every: 60 });
    expect(ring.length).toBeGreaterThanOrEqual(2);
    expect(ring.flatMap((c) => flattenContour(c, 0.05)).every((q) => Math.abs(Math.hypot(q.x, q.y) - 30) < 0.06)).toBe(true);
    expect(tabbed(polygonContour([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }]), { gap: 0.6, every: 120 })).toHaveLength(1);
  });
  it('keep off a slot, a crease’s end and a glue flap', () => {
    const slotted = polygonContour([{ x: 0, y: 0 }, { x: 98, y: 0 }, { x: 98, y: 70 }, { x: 102, y: 70 }, { x: 102, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }]);
    const flap = [{ x: 0, y: 100 }, { x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.1, y: 100 }], creases = [{ x: 50, y: 0 }, { x: 50, y: 100 }];
    const at = gaps(tabbed(slotted, { gap: 1, every: 50, creases, flaps: [flap] }));
    expect(at.length).toBeGreaterThan(6);
    for (const g of at) {
      expect(g.x > 97 && g.x < 103 && g.y > 0.5 && g.y < 71, 'in the slot').toBe(false);
      expect(creases.every((q) => Math.hypot(q.x - g.x, q.y - g.y) > 3), 'on a crease').toBe(true);
      expect(g.x, 'on the flap').toBeGreaterThan(0.6);
    }
  });
  it('start from usual sizes for the board, and a teacher’s own stay inside their limits', () => {
    expect(kitDefaults(CARD)).toEqual({ tab: 0.5, every: 120, frame: 6 });
    expect(kitDefaults(CORR)).toEqual({ tab: 1, every: 120, frame: 8 });
    expect(kitDefaults(PLY).tab).toBe(0.5);
    expect(kitSettings(CARD, { 'card-0.5': { tab: 0.8 } })).toEqual({ tab: 0.8, every: 120, frame: 6 });
    expect(kitSettings(CARD, { 'card-0.5': { tab: 99, frame: NaN } })).toEqual({ tab: 5, every: 120, frame: 6 });
    // nothing changes for a box with its own dieline: the tabs are in the file alone
    const d = createDesign(CARD);
    addTray(d, addRootPanel(d, 0, 0, 100, 80), 40);
    solve(d);
    const was = JSON.stringify(d);
    done([{ id: 'a', label: 'A', design: d }]);
    expect(JSON.stringify(d)).toBe(was);
  });
});
