// PACXIO_PORT_PLAN.md §3.7: pacxio's counter display: an open tray with rolled side walls, a scoop cut out of its
// front, its back carried up into a header card folded over at its top and down its inner face to the base.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseStyle, styleById, styleListed, styleOf } from '../src/templates/styles';
import { recognise } from '../src/templates/catalogue';
import { recordOf } from '../src/templates/records';
import { frontScoop, HEADER } from '../src/model/cartonRules';
import { foldOverGeom, linerRect } from '../src/model/foldover';
import { hasHeaderCard } from '../src/model/rollEnd';
import { trayRing } from '../src/model/cartons';
import { segLength, findEdge } from '../src/model/edges';
import { isOutlineShape } from '../src/model/outline';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { frontWall, mainTray } from '../src/templates/structures/box';
import { resolve } from '../src/sentence/resolve';
import { clausesOf } from '../src/sentence/model';
import type { Design, MaterialProfile } from '../src/model/types';
import type { Params } from '../src/templates/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5'), C16 = mat('corr-1.6');
const BOX = templateById('box')!;
const style = styleById('counterDisplay')!;
const clean = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);
const chosen = (m: MaterialProfile): Params => chooseStyle(style, m, defaults(BOX), templateById)!.params;
const walls = (d: Design) => {
  const t = d.trays[mainTray(d)!];
  const at = (e: string) => d.panels[trayRing(d, t).find((r) => r.edge === e)!.wall];
  return { t, front: at('e0'), sides: [at('e1'), at('e3')], back: at('e2') };
};

describe('frontScoop: the front’s scoop (pacxio’s counter display)', () => {
  it('0.35 of the wall deep, 0.6 of the front wide at the bottom, but 10 clear beside each slope', () => {
    expect(frontScoop(200, 50)).toEqual({ depth: 17.5, bottom: 120 });
    expect(frontScoop(120, 50)!.bottom).toBeCloseTo(120 - 35 - 20, 9);
  });

  it('none narrower than 20, or leaving less than 15 of wall under it', () => {
    expect(frontScoop(60, 50)).toBeNull();
    expect(frontScoop(200, 20)).toBeNull();
  });
});

describe('the counter display (after pacxio)', () => {
  it('listed on card and thin corrugated; not on 4 mm corrugated (a fold-over across its flutes) nor on plywood', () => {
    for (const m of [CARD, C16]) expect(styleListed(style, m, defaults(BOX), templateById), m.id).toBe(true);
    for (const id of ['corr-4', 'ply-3']) expect(styleListed(style, mat(id), defaults(BOX), templateById), id).toBe(false);
  });

  for (const m of [CARD, C16])
    it(`on ${m.id}: an open tray, rolled at the sides, scooped at the front, a header card at the back; clean and recognised`, () => {
      const p = chosen(m);
      expect(p).toMatchObject({ lid: 'none', double: 'sides', header: 'card', finger: 'scoop' });
      expect(styleOf('box', p)?.id).toBe('counterDisplay');
      const d = generate(BOX, m, p);
      expect(clean(d)).toEqual([]);
      const rec = recordOf(d);
      expect(rec.rolled).toBe(true);
      expect(rec.header).toBe(true);
      expect(recognise(d)?.v.id).toBe('counterDisplay');
      const { t, front, sides, back } = walls(d);
      expect(hasHeaderCard(d, t.id)).toBe(true);
      // the back carried up the header's height past the sides, folded over at its top all the way down to the base
      expect(back.h).toBeCloseTo(sides[0].h + Number(p.headerH), 6);
      expect(back.foldOvers?.map((f) => [f.edge, f.lock, f.depth])).toEqual([['e2', 'tabs', null]]);
      // the scoop: a cut across the front's top edge, so part of its outline
      const cut = front.details.filter((x) => x.op === 'cut');
      expect(cut).toHaveLength(1);
      expect(isOutlineShape(front, cut[0].id)).toBe(true);
    });

  for (const m of [CARD, C16])
    it(`on ${m.id}: the side walls' rims stop where their liners do at the back, clear of the header; full length at the front`, () => {
      const d = generate(BOX, m, chosen(m));
      const { sides } = walls(d);
      for (const S of sides) {
        const f = S.foldOvers!.find((x) => x.edge === 'e2')!;
        const lr = linerRect(d, S, f)!;
        const L = segLength(lr.e);
        // exactly one end cut short, to the liner's end there
        const short = [lr.r0 > 1e-9, lr.r1 < L - 1e-9];
        expect(short.filter(Boolean)).toHaveLength(1);
        if (short[0]) expect(lr.r0).toBeCloseTo(lr.x0, 9);
        else expect(lr.r1).toBeCloseTo(lr.x1, 9);
        // the rim strip spans r0..r1
        const g = foldOverGeom(d, S, f)!;
        const rim = g.adds[0].poly;
        const along = (q: { x: number; y: number }) => ((q.x - lr.e.a.x) * (lr.e.b.x - lr.e.a.x) + (q.y - lr.e.a.y) * (lr.e.b.y - lr.e.a.y)) / L;
        expect(Math.min(...rim.map(along))).toBeCloseTo(lr.r0, 6);
        expect(Math.max(...rim.map(along))).toBeCloseTo(lr.r1, 6);
      }
    });

  it('a plain rolled tray (no header card) keeps its rims the whole length of its side walls', () => {
    const d = generate(BOX, C16, { ...chosen(C16), header: 'none' });
    expect(clean(d)).toEqual([]);
    expect(recordOf(d).header).toBeUndefined();
    expect(recognise(d)?.v.id).not.toBe('counterDisplay');
    for (const S of walls(d).sides) {
      const lr = linerRect(d, S, S.foldOvers!.find((x) => x.edge === 'e2')!)!;
      expect([lr.r0, lr.r1]).toEqual([0, segLength(findEdge(S, 'e2')!)]);
    }
  });

  it("where the back is cut as its own piece (on card's smaller sheet before 24 December 2026): its foot flap's notch is taken from the piece, not left a hole on an edge", () => {
    const small = { ...CARD, sheetW: 500, sheetH: 300 };
    const d = generate(BOX, small, chosen(small));
    const { back } = walls(d);
    const g = foldOverGeom(d, back, back.foldOvers![0])!;
    expect(g.cuts?.length ?? 0).toBeGreaterThan(0);
    expect(g.holes.filter((h) => h.panelId === back.id)).toEqual([]);
    expect(clean(d)).toEqual([]);
  });

  it('the scoop is offered on a straight box tall and wide enough for one', () => {
    const fp = (p: Params, m = CARD) => resolve(BOX, m, p).find((w) => w.key === 'finger');
    const p = chosen(CARD);
    expect(fp(p)).toBeDefined();
    const opt = (q: Params) => BOX.params.find((x) => x.key === 'finger')!.allowed!('scoop', q, CARD);
    expect(opt(p)).toBe(true);
    expect(opt({ ...p, width: 50 })).toBe(false);
    expect(opt({ ...p, shape: 'round' })).toBe(false);
  });
});

describe("the header card's words", () => {
  it('only over rolled side walls with no lid', () => {
    const p = chosen(CARD);
    const shown = (q: Params) => resolve(BOX, CARD, q).some((w) => w.key === 'header' && w.shown);
    expect(shown(p)).toBe(true);
    expect(shown({ ...p, double: 'none' })).toBe(false);
    expect(shown({ ...p, lid: 'hinged' })).toBe(false);
  });

  it('its height from 20 to three times the depth, or what fits on a sheet', { timeout: 20_000 }, () => {
    const h = (q: Params, m = CARD) => resolve(BOX, m, q).find((w) => w.key === 'headerH')!;
    const p = chosen(CARD);
    expect(h(p).min).toBe(HEADER.min);
    // a shallow box: three times its depth
    const shallow = h({ ...p, depth: 40, headerH: 40 });
    expect(shallow.limitWhy).toBe('sen.why.headerTall');
    expect(shallow.max).toBeLessThanOrEqual(3 * 40);
    expect(shallow.max).toBeGreaterThan(3 * 40 - 3 * 2 * CARD.thickness - 1);
    // thin corrugated: the back, folded over down to the base, must fit on a sheet first
    const corr = h(chosen(C16), C16);
    expect(corr.limitWhy).toBe('sen.why.sheet');
    expect(corr.max).toBeGreaterThanOrEqual(Number(chosen(C16).headerH));
    expect(clean(generate(BOX, C16, { ...chosen(C16), headerH: corr.max! }))).toEqual([]);
  });

  it('read as one clause each: the scoop, the rolled sides, the header card', () => {
    const text = clausesOf(BOX, CARD, chosen(CARD)).map((c) => c.text);
    expect(text).toEqual(expect.arrayContaining(['sen.add.header']));
    expect(text.some((k) => k.startsWith('sen.add.finger'))).toBe(true);
  });
});
