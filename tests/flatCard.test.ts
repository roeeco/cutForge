// PACXIO_PORT_PLAN.md §3.7: pacxio's flat cards: a card or tag (`card`), its corners square or rounded, with a round
// hang hole or a euro slot; and a header card (`header_card`), folded over at its top, the slot through both layers.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseStyle, styleById, styleListed, styleOf } from '../src/templates/styles';
import { recognise } from '../src/templates/catalogue';
import { recordOf } from '../src/templates/records';
import { HANGER } from '../src/model/cartonRules';
import { foldLay } from '../src/model/crease';
import { addRootPanel, createDesign } from '../src/model/ops';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { choose, resolve } from '../src/sentence/resolve';
import { clausesOf } from '../src/sentence/model';
import { flatCardHole, flatCardRadius } from '../src/templates/structures/flat';
import type { Design } from '../src/model/types';
import type { Params } from '../src/templates/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5');
const FLAT = templateById('flatCard')!;
const P0 = defaults(FLAT);
const clean = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);
const header = (): Params => chooseStyle(styleById('headerCard')!, CARD, P0, templateById)!.params;
const rounded = (d: Design, id: string) => {
  const s = d.panels[id].sketch;
  return s.kind === 'poly' ? s.pts.map((q) => (q.curve === 'round' ? q.r : 0)) : [0, 0, 0, 0];
};

describe('the flat card (after pacxio’s card)', () => {
  it('made of card only; the header card listed on card', () => {
    expect(FLAT.canMake!(CARD)).toBe(true);
    for (const id of ['corr-1.6', 'corr-4', 'ply-3']) expect(FLAT.canMake!(mat(id)), id).toBe(false);
    expect(styleListed(styleById('headerCard')!, CARD, P0, templateById)).toBe(true);
    expect(styleListed(styleById('headerCard')!, mat('corr-1.6'), P0, templateById)).toBe(false);
  });

  it('one board, clean; recorded as a tag and recognised as the flat card', () => {
    const d = generate(FLAT, CARD, P0);
    expect(clean(d)).toEqual([]);
    expect(d.order).toHaveLength(1);
    expect([d.panels[d.order[0]].w, d.panels[d.order[0]].h]).toEqual([P0.width, P0.height]);
    expect(recordOf(d)).toEqual({ body: 'flat', tag: true });
    expect(recognise(d)?.v.id).toBe('flatCard');
  });

  it("a lone board of plywood is no tag; an envelope's flaps keep it an envelope", () => {
    const d = createDesign(mat('ply-3'));
    addRootPanel(d, 0, 0, 80, 50);
    expect(recordOf(d).tag).toBeUndefined();
    const env = generate(templateById('envelope')!, CARD, defaults(templateById('envelope')!));
    expect(recordOf(env).tag).toBeUndefined();
    expect(recognise(env)?.card.id).toBe('envelope');
  });

  it('its corners rounded (true arcs), a round hole 10 below its top', () => {
    const d = generate(FLAT, CARD, { ...P0, rounded: 'round', cornerR: 8, hangHole: 'round' });
    expect(clean(d)).toEqual([]);
    const id = d.order[0], P = d.panels[id];
    expect(rounded(d, id)).toEqual([8, 8, 8, 8]);
    const [hole] = P.details;
    expect(hole).toMatchObject({ shape: 'circle', op: 'cut', w: HANGER.round, h: HANGER.round });
    expect(hole.cx).toBeCloseTo(P.w / 2, 9);
    expect(hole.cy).toBeCloseTo(P.h - HANGER.top - HANGER.round / 2, 9);
    expect(recognise(d)?.v.id).toBe('flatCard');
  });

  it('a euro slot: 32 × 6 with a rise of 3, its top 10 below the card’s', () => {
    const d = generate(FLAT, CARD, { ...P0, hangHole: 'euro' });
    expect(clean(d)).toEqual([]);
    const P = d.panels[d.order[0]], [slot] = P.details;
    const tall = HANGER.euro.h + HANGER.euro.rise;
    expect(slot).toMatchObject({ shape: 'polygon', op: 'cut', w: HANGER.euro.w, h: tall });
    expect(slot.cy + tall / 2).toBeCloseTo(P.h - HANGER.top, 9);
  });
});

describe('the header card (after pacxio’s header_card)', () => {
  it('chosen: folded over at its top with a euro slot, 100 × 50', () => {
    const p = header();
    expect(p).toMatchObject({ fold: 'half', hangHole: 'euro', width: 100, height: 50 });
    expect(styleOf('flatCard', p)?.id).toBe('headerCard');
    expect(styleOf('flatCard', P0)).toBeNull();
  });

  it('two halves folded flat: clean, recognised, the net twice its height and the crease\'s bend, the score in its middle', () => {
    const d = generate(FLAT, CARD, header());
    expect(clean(d)).toEqual([]);
    expect(d.order).toHaveLength(2);
    expect(recordOf(d)).toMatchObject({ body: 'folded', boards: 2, strip: true, folds: '+180' });
    expect(recognise(d)?.v.id).toBe('headerCard');
    const c = Object.values(d.connections).find((x) => x.grown)!;
    expect(c.kind).toBe('fold');
    // folded flat, the crease bends round a half circle (DECISIONS.md, "An acute fold bends"): π·t/2 in the net
    const lay = foldLay(d, d.panels[c.a.panelId], c.a.edge, d.panels[c.b.panelId], c.b.edge);
    const bend = (Math.PI / 2) * CARD.thickness;
    expect(lay.a).toBeCloseTo(bend, 9);
    expect(lay.score).toBeCloseTo(-bend / 2, 9);
  });

  it('the slot through both layers by the fold, mirrored so they meet folded; the outer corners rounded', () => {
    const d = generate(FLAT, CARD, { ...header(), rounded: 'round', cornerR: 6 });
    expect(clean(d)).toEqual([]);
    const [front, back] = d.order.map((id) => d.panels[id]);
    const tall = HANGER.euro.h + HANGER.euro.rise;
    const [a] = front.details, [b] = back.details;
    // the front's crease at its top, the back's at its bottom (its edge e0)
    expect(a.cy).toBeCloseTo(front.h - HANGER.top - tall / 2, 9);
    expect(b.cy).toBeCloseTo(HANGER.top + tall / 2, 9);
    // the back's slot turned over: its rise towards the fold
    const ys = (x: typeof a) => x.path!.polys[0].map((q) => q.y);
    expect(ys(b).sort()).toEqual(ys(a).map((y) => -y).sort());
    expect(rounded(d, front.id)).toEqual([6, 6, 0, 0]);
    expect(rounded(d, back.id)).toEqual([0, 0, 6, 6]);
  });
});

describe("the flat card's words", () => {
  it('a hang hole only where it and 3 mm round it fit inside the card', () => {
    expect(flatCardHole(90, 55, 0, 'euro')).toBe(true);
    expect(flatCardHole(30, 20, 0, 'euro')).toBe(false);
    expect(flatCardHole(30, 20, 0, 'round')).toBe(true);
    // a disc 20 across: the round hole fits, the slot not
    expect(flatCardHole(20, 20, 10, 'round')).toBe(true);
    expect(flatCardHole(20, 20, 10, 'euro')).toBe(false);
    const small = { ...P0, width: 30, height: 20 };
    // a choice not offered changes nothing
    const to = (v: string) => {
      const r = choose(FLAT, CARD, small, 'hangHole', v);
      return 'refused' in r ? null : r.params.hangHole;
    };
    expect(to('euro')).toBe('none');
    expect(to('round')).toBe('round');
  });

  it('corners rounded at most half the smaller side; a header card’s outer two, its half', () => {
    expect(flatCardRadius(90, 55, false)).toBe(27.5);
    expect(flatCardRadius(100, 50, true)).toBe(50);
    const r = (p: Params) => resolve(FLAT, CARD, p).find((w) => w.key === 'cornerR')!;
    expect(r({ ...P0, rounded: 'round' }).max).toBe(27.5);
    expect(r({ ...P0, rounded: 'round' }).limitWhy).toBe('sen.why.cornerHalf');
    expect(r({ ...header(), rounded: 'round' }).max).toBe(50);
    expect(r({ ...P0, rounded: 'round' }).min).toBe(1);
  });

  it('read as clauses: the corners, the hole, the fold', () => {
    const text = (p: Params) => clausesOf(FLAT, CARD, p).map((c) => c.text);
    expect(text(P0)).toEqual([]);
    expect(text({ ...header(), rounded: 'round' })).toEqual(['sen.add.rounded', 'sen.add.hangHole', 'sen.add.fold']);
  });
});
