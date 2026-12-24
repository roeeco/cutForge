// Fuzz: nesting random designs, some pieces placed by hand (NESTING_PLAN.md N1), some cut from leftovers, and what is
// left of their sheets (N6).
import { beforeAll, describe, expect, it } from 'vitest';
import { loadFonts, randomDesign, rng, seedMath } from './gen';
import { nest } from '../../src/model/nest';
import { pack, pieceCopies, placedRect, placementXform, sheetCount } from '../../src/model/pack';
import { profileOf } from '../../src/model/materials';
import { leftOn } from '../../src/model/leftovers';
import { boardOf, sheetAt, worthKeeping } from '../../src/model/sheets';
import { applyX, flattenContour } from '../../src/geom/vec';
import { gapBetween } from '../nestGeom';

const N = Number(process.env.FUZZ_N ?? 25);
beforeAll(loadFonts);

describe('fuzz: nest', () => {
  it(`random designs (${N})`, { timeout: 60_000 + N * 2000 }, () => {
    const fails: string[] = [];
    for (let seed = 1; seed <= N; seed++) {
      const r = rng(31_000 + seed);
      seedMath(31_000 + seed);
      const d = randomDesign(r, { maxRoots: 3, materials: r.chance(0.3) }).d;
      for (const k of Object.keys(d.pieces)) d.pieces[k].quantity = r.int(1, 4);
      d.sheetSpacing = r.pick([0, 0.5, 1, 3, 3, 3, 7.3]);
      d.sheetMargin = r.pick([0, 5, 5, 8.7]);
      d.allowRotate = r.chance(0.3);
      d.placements = {};
      const copies = pieceCopies(d);
      if (!copies.length) continue;
      const s = rng(77_000 + seed);
      if (s.chance(0.5)) d.leftovers = Array.from({ length: s.int(1, 3) }, (_, i) => ({ id: `l${i}`, board: boardOf(profileOf(d, s.pick(copies).mat)), w: s.int(40, 600), h: s.int(40, 400) }));
      const boxes = pack(d, copies);
      // a few stay where the packer put them, as moves by hand
      const hand = new Set(copies.filter(() => r.chance(0.2)).map((c) => c.key));
      for (const k of hand) d.placements[k] = { ...boxes[k], manual: true };
      const pl = nest(d, copies);
      if (JSON.stringify(nest(d, copies)) !== JSON.stringify(pl)) fails.push(`seed ${seed}: two layouts of one design`);
      for (const mat of new Set(copies.map((c) => c.mat))) {
        const of = (p: typeof pl) => sheetCount(Object.fromEntries(copies.filter((c) => c.mat === mat).map((c) => [c.key, p[c.key]])));
        if (of(pl) > of(pack(d, copies))) fails.push(`seed ${seed}: more sheets than boxes`);
      }
      const placed = copies.map((c) => {
        const p = pl[c.key], m = profileOf(d, c.mat), rect = placedRect(p, c.w, c.h), on = sheetAt(d, c.mat, p.sheet);
        const W = m.sheetW - 2 * d.sheetMargin + 1e-9, H = m.sheetH - 2 * d.sheetMargin + 1e-9, turn = m.grain === 'none' || !!d.allowRotate;
        const fits = (c.w <= W && c.h <= H) || (turn && c.h <= W && c.w <= H);
        if (hand.has(c.key) && JSON.stringify(p) !== JSON.stringify(d.placements[c.key])) fails.push(`seed ${seed}: ${c.key} moved from its place by hand`);
        if (fits && (rect.x0 < d.sheetMargin - 1e-6 || rect.y0 < d.sheetMargin - 1e-6 || rect.x1 > on.w - d.sheetMargin + 1e-6 || rect.y1 > on.h - d.sheetMargin + 1e-6)) fails.push(`seed ${seed}: ${c.key} outside its margin`);
        if (!turn && p.rot % 180) fails.push(`seed ${seed}: ${c.key} turned against the grain`);
        const ways = [false, ...(c.mirror ? [true] : [])].map((flip) => c.contours.filter((t) => t.role === 'outer').map((t) => flattenContour(t.contour, 0.1).map((q) => applyX(placementXform(p, c.h, c.w), flip ? { x: c.w - q.x, y: q.y } : q))));
        return { c, fits, rect, sheet: `${c.mat}#${p.sheet}`, ways };
      });
      for (const sheet of new Set(placed.map((a) => a.sheet))) {
        const [mat, n] = sheet.split('#'), z = sheetAt(d, mat, Number(n));
        for (const q of leftOn(d, copies, pl, mat, Number(n))) {
          const ring = [{ x: q.x, y: q.y }, { x: q.x + q.w, y: q.y }, { x: q.x + q.w, y: q.y + q.h }, { x: q.x, y: q.y + q.h }];
          if (!worthKeeping(q.w, q.h) || q.x < 0 || q.y < -1e-9 || q.x + q.w > z.w + 1e-9 || q.y + q.h > z.h + 1e-9) fails.push(`seed ${seed}: a leftover off its sheet or too small`);
          for (const a of placed) if (a.sheet === sheet) for (const x of a.ways) if (gapBetween(x, [ring]) < Math.max(1, d.sheetSpacing) - 0.01) fails.push(`seed ${seed}: a leftover ${gapBetween(x, [ring]).toFixed(3)} from ${a.c.key}`);
        }
      }
      for (let i = 0; i < placed.length; i++)
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i], b = placed[j], g = d.sheetSpacing;
          if (a.sheet !== b.sheet || !a.fits || !b.fits) continue;
          if (a.rect.x0 > b.rect.x1 + g || b.rect.x0 > a.rect.x1 + g || a.rect.y0 > b.rect.y1 + g || b.rect.y0 > a.rect.y1 + g) continue;
          // pieces laid side by side with no spacing may touch, never cross: a hair apart is asked of the rest
          if (g < 0.2) continue;
          for (const x of a.ways) for (const y of b.ways) if (gapBetween(x, y) < g - 0.01) fails.push(`seed ${seed}: ${a.c.key} / ${b.c.key} ${gapBetween(x, y).toFixed(3)} apart, ${g} asked`);
        }
    }
    expect(fails.slice(0, 10)).toEqual([]);
  });
});
