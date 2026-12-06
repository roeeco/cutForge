// PACXIO_PORT_PLAN.md §3.7: pacxio's belly band (its sleeve, short along the tube) and the sleeve's thumb notch.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseStyle, isAlias, styleById, styleListed, styleOf } from '../src/templates/styles';
import { recognise, siblingsOf } from '../src/templates/catalogue';
import { recordOf } from '../src/templates/records';
import { isBellyBand, sleeveNotch } from '../src/model/cartonRules';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { frontWall, mainTray } from '../src/templates/structures/box';
import { trayRing } from '../src/model/cartons';
import { isOutlineShape } from '../src/model/outline';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!, C16 = MATERIALS.find((m) => m.id === 'corr-1.6')!, PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const SLEEVE = templateById('sleeve')!;
const P0 = defaults(SLEEVE);
const clean = (d: ReturnType<typeof generate>) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);

describe('the belly band (after pacxio)', () => {
  const band = styleById('bellyBand')!;

  it('is a sleeve at most half as long along its tube as its smaller side, named by its sizes, not a word', () => {
    expect(isBellyBand(80, 55, 27.5)).toBe(true);
    expect(isBellyBand(80, 55, 28)).toBe(false);
    expect(isAlias(band)).toBe(false);
    expect(styleOf('sleeve', P0)?.id).toBe('openSleeve');
    expect(styleOf('sleeve', { ...P0, height: 25 })?.id).toBe('bellyBand');
  });

  it('listed on card and corrugated, not on plywood; chosen, it starts 25 long', () => {
    for (const m of [CARD, C16]) expect(styleListed(band, m, P0, templateById)).toBe(true);
    expect(styleListed(band, PLY, P0, templateById)).toBe(false);
    const r = chooseStyle(band, CARD, P0, templateById)!;
    expect(r.id).toBe('sleeve');
    expect(r.params.height).toBe(25);
    expect(r.changes).toEqual([]);
  });

  it('recognised by its record, and its card row goes back to a sleeve 60 long', () => {
    const d = generate(SLEEVE, CARD, { ...P0, height: 25 });
    expect(recordOf(d).band).toBe(true);
    expect(recognise(d)?.v.id).toBe('bellyBand');
    expect(clean(d)).toEqual([]);
    const row = siblingsOf(d);
    expect(row.map((s) => s.v.id)).toEqual(['sleeve', 'bellyBand']);
    expect(row[0].params.height).toBe(60);
    const tall = generate(SLEEVE, CARD, P0);
    expect(recordOf(tall).band).toBeUndefined();
    expect(recognise(tall)?.v.id).toBe('sleeve');
  });
});

describe("the sleeve's thumb notch (pacxio's sleeve pull)", () => {
  it('min(12, a quarter of the wall, 0.3 of the length)', () => {
    expect(sleeveNotch(80, 60)).toBe(12);
    expect(sleeveNotch(80, 25)).toBeCloseTo(7.5, 9);
    expect(sleeveNotch(30, 60)).toBe(7.5);
  });

  for (const [pull, n] of [['front', 1], ['both', 2]] as const)
    it(`${pull}: a half-round in the middle of the top edge of ${n === 1 ? 'the front' : 'the front and the back'}, clean`, () => {
      const d = generate(SLEEVE, CARD, { ...P0, height: 25, pull });
      expect(clean(d)).toEqual([]);
      const tray = mainTray(d)!, front = frontWall(d, tray)!;
      const back = trayRing(d, d.trays[tray]).find((r) => r.edge === 'e2')!.wall;
      const walls = [front, back].slice(0, n);
      for (const id of trayRing(d, d.trays[tray]).map((r) => r.wall)) {
        const P = d.panels[id];
        const notch = P.details.filter((x) => x.shape === 'circle');
        if (!walls.includes(id)) {
          expect(notch).toHaveLength(0);
          continue;
        }
        // a circle centred on the top edge's middle, cut into the outline as a half-round
        expect(notch).toHaveLength(1);
        expect(notch[0].cx).toBeCloseTo(P.w / 2);
        expect(notch[0].cy).toBeCloseTo(P.h);
        expect(notch[0].w / 2).toBeCloseTo(sleeveNotch(P.w, P.h)!);
        expect(isOutlineShape(P, notch[0].id)).toBe(true);
      }
    });
});
