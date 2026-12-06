// PACXIO_PORT_PLAN.md §3.7: pacxio's insert_card, the insert platform: a U turned over, standing on its two legs,
// with locating holes in columns and rows kept 3 from the creases and from one another.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { styleById, styleListed, styleOf } from '../src/templates/styles';
import { recognise } from '../src/templates/catalogue';
import { recordOf } from '../src/templates/records';
import { INSERT, insertHoles } from '../src/model/cartonRules';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { toWorld } from '../src/model/frame';
import { choose, resolve } from '../src/sentence/resolve';
import { clausesOf } from '../src/sentence/model';
import type { Design } from '../src/model/types';
import type { Params } from '../src/templates/types';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!, C16 = MATERIALS.find((m) => m.id === 'corr-1.6')!, PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const INSERT_DEF = templateById('insert')!;
const P0: Params = { ...defaults(INSERT_DEF), profile: 'platform' };
const clean = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);
const ys = (d: Design, id: string) => {
  const P = d.panels[id];
  return [[0, 0], [P.w, 0], [0, P.h], [P.w, P.h]].map(([x, y]) => toWorld(P.frame, x, y, 0)[1]);
};
const range = (key: string, p: Params) => resolve(INSERT_DEF, CARD, p).find((w) => w.key === key)!;

describe('insertHoles: where the holes go and how large they can be', () => {
  it('evenly spaced, the pitch the length over one more than the count', () => {
    const g = insertHoles(120, 60, 3, 2);
    expect(g.at.map((q) => [q.x, q.y])).toEqual([[30, 20], [60, 20], [90, 20], [30, 40], [60, 40], [90, 40]]);
    // 3 between neighbours: a pitch less the margin
    expect(g.maxW).toBeCloseTo(27, 9);
    expect(g.maxH).toBeCloseTo(17, 9);
  });

  it('a single column or row is kept 3 from the creases', () => {
    const g = insertHoles(120, 60, 1, 1);
    expect(g.at).toEqual([{ x: 60, y: 30 }]);
    expect(g.maxW).toBeCloseTo(120 - 2 * INSERT.margin, 9);
    expect(g.maxH).toBeCloseTo(60 - 2 * INSERT.margin, 9);
  });
});

describe('the insert platform (after pacxio)', () => {
  const style = styleById('insertPlatform')!;

  it('is the platform word, listed on card and corrugated, not on plywood', () => {
    expect(styleOf('insert', P0)?.id).toBe('insertPlatform');
    expect(styleOf('insert', defaults(INSERT_DEF))?.id).not.toBe('insertPlatform');
    for (const m of [CARD, C16]) expect(styleListed(style, m, P0, templateById)).toBe(true);
    expect(styleListed(style, PLY, P0, templateById)).toBe(false);
  });

  for (const holes of ['none', 'round', 'rect'] as const)
    it(`${holes === 'none' ? 'without holes' : `with ${holes} holes`}: clean, standing on its legs, recognised`, () => {
      const d = generate(INSERT_DEF, CARD, { ...P0, holes, cols: 3, rows: 2, holeW: 15, holeH: 10 });
      expect(clean(d)).toEqual([]);
      // the strip's sections by role: a leg, the platform, the other leg
      const ids = ['t:panel-1', 't:panel-2', 't:panel-3'];
      expect([...d.order].sort()).toEqual(ids);
      const H = Number(P0.height);
      // the platform lifted to the legs' height, the legs from there down to the floor
      for (const y of ys(d, ids[1])) expect(y).toBeCloseTo(H, 6);
      for (const id of [ids[0], ids[2]]) {
        const y = ys(d, id);
        expect(Math.max(...y)).toBeCloseTo(H, 6);
        expect(Math.min(...y)).toBeCloseTo(0, 6);
      }
      expect(recordOf(d).folds).toBe('-90,-90');
      expect(recognise(d)?.v.id).toBe('insertPlatform');
      const cut = d.panels[ids[1]].details.filter((x) => x.shape === 'circle' || x.shape === 'rect');
      expect(cut).toHaveLength(holes === 'none' ? 0 : 6);
      if (holes !== 'none') {
        expect(cut.every((x) => x.shape === (holes === 'round' ? 'circle' : 'rect'))).toBe(true);
        expect(cut.every((x) => Math.abs(x.w - 15) < 1e-9 && Math.abs(x.h - (holes === 'round' ? 15 : 10)) < 1e-9)).toBe(true);
      }
    });

  it("the U liner still folds up: its record is not the platform's", () => {
    const d = generate(INSERT_DEF, CARD, defaults(INSERT_DEF));
    expect(recordOf(d).folds).toBe('+90,+90');
    expect(recognise(d)?.v.id).not.toBe('insertPlatform');
  });
});

describe("the platform's words and their limits", () => {
  it('at least 30 each way; legs no taller than half the smaller side', () => {
    expect(range('length', P0).min).toBe(INSERT.platformMin);
    expect(range('width', P0).min).toBe(INSERT.platformMin);
    const h = range('height', { ...P0, length: 120, width: 60 });
    expect(h.max).toBe(30);
    expect(h.limitWhy).toBe('sen.why.platformLegs');
    // the U liner keeps its own range
    expect(range('height', defaults(INSERT_DEF)).max).toBe(200);
  });

  it('holes no larger than fit 3 from the creases and from one another; round ones fit both ways', () => {
    const rect = { ...P0, holes: 'rect', cols: 3, rows: 2 };
    expect(range('holeW', rect).max).toBeCloseTo(27, 9);
    expect(range('holeH', rect).max).toBeCloseTo(17, 9);
    expect(range('holeW', rect).limitWhy).toBe('sen.why.holesFit');
    expect(range('holeW', { ...rect, holes: 'round' }).max).toBeCloseTo(17, 9);
    // as many columns as leave room for the smallest hole: 120 / 8 − 1 = 14, held to 8; 40 / 8 − 1 = 4
    expect(range('cols', rect).max).toBe(8);
    expect(range('rows', { ...rect, width: 40 }).max).toBe(4);
  });

  it('round after rectangular brings the size down to what fits across', () => {
    const p = { ...P0, holes: 'rect', cols: 3, rows: 2, holeW: 27, holeH: 17 };
    const r = choose(INSERT_DEF, CARD, p, 'holes', 'round');
    expect('refused' in r).toBe(false);
    if ('refused' in r) return;
    expect(r.params.holeW).toBeCloseTo(17, 9);
    expect(r.changes.map((c) => c.key)).toEqual(['holeW']);
  });

  it('more columns shrink the holes to fit', () => {
    const p = { ...P0, holes: 'round', cols: 2, rows: 1, holeW: 30 };
    const r = choose(INSERT_DEF, CARD, p, 'cols', 4);
    if ('refused' in r) throw new Error('refused');
    // a pitch of 24, less 3
    expect(r.params.holeW).toBeCloseTo(21, 9);
  });

  it('the holes read as one clause, its words by shape', () => {
    const text = (p: Params) => clausesOf(INSERT_DEF, CARD, p).map((c) => c.text);
    expect(text(P0)).toEqual([]);
    expect(text({ ...P0, holes: 'round' })).toEqual(['sen.add.holes.round']);
    expect(text({ ...P0, holes: 'rect' })).toEqual(['sen.add.holes.rect']);
    // the U liner has no holes to add
    expect(text({ ...defaults(INSERT_DEF), holes: 'round' })).toEqual([]);
  });
});
