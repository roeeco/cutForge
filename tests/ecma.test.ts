// ECMA codes for cartons (PACXIO_PORT_PLAN.md §3.1, after pacxio's grammar): a carton says its code from how its
// ends close and which wall each closes from; the named styles' codes are the ones their cartons say.
import { describe, expect, it } from 'vitest';
// the registry first: it loads every structure, the carton's among them, in order
import { defaults, generate, templateById } from '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { cartonDesign } from '../src/templates/structures/carton';
import { ECMA_LISTED, ecmaCode } from '../src/templates/ecma';
import { STYLES } from '../src/templates/styles';
import type { Design, TrayBottom, TrayTop } from '../src/model/types';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const tray = (d: Design) => Object.values(d.trays)[0];
const code = (top: TrayTop | undefined, bottom: TrayBottom | undefined) => {
  const d = cartonDesign(CARD, top as TrayTop, bottom as TrayBottom);
  return ecmaCode(tray(d), d);
};

describe('a carton says its ECMA code', () => {
  it('a straight tuck: both lids off the back', () => expect(code('tuck', 'tuckBack')).toEqual({ code: 'A20.20.01.01', listed: true }));
  it('a reverse tuck: the top off the back, the bottom off the front', () => expect(code('tuck', 'tuck')).toEqual({ code: 'A20.20.03.01', listed: true }));
  it('a tuck top on a snap-lock bottom (the tongue on the front)', () => expect(code('tuck', 'snap')).toEqual({ code: 'A55.20.03.01', listed: true }));
  it('a tuck top on an auto-lock bottom (no wall of its own)', () => expect(code('tuck', 'crash')).toEqual({ code: 'A60.20.00.01', listed: true }));
  it('a sleeve: both ends open', () => expect(code(undefined, undefined)).toEqual({ code: 'A01.01.00.00', listed: true }));
  it('an open top on a snap-lock bottom', () => expect(code(undefined, 'snap')).toEqual({ code: 'A55.01.03.00', listed: true }));
  it("a hanger: a tuck with a hanger, numbered by the hanger's wall (the back), its lid off the front", () => {
    const d = cartonDesign(CARD, 'tuck', 'tuckBack');
    tray(d).hanger = { h: 35, hole: 'euro' };
    expect(ecmaCode(tray(d), d)).toEqual({ code: 'A20.21.01.01', listed: true });
    const e = cartonDesign(CARD, 'tuck', 'tuck');
    tray(e).hanger = { h: 35, hole: 'euro' };
    expect(ecmaCode(tray(e), e)).toEqual({ code: 'A20.21.03.01', listed: true });
  });
  it('a gable top has no number (its roofs are not an open top)', () => {
    const t = templateById('carton')!;
    const d = generate(t, CARD, { ...defaults(t), top: 'gable', bottom: 'snap', depth: 60 });
    expect(ecmaCode(tray(d), d)).toBeNull();
  });
  it('seal ends and slotted flaps have none', () => {
    expect(code('seal', 'seal')).toBeNull();
    expect(code('rsc', 'rsc')).toBeNull();
    expect(code('tuck', 'seal')).toBeNull();
  });
  it('a box with a base that is cut is not a carton', () => {
    const d = cartonDesign(CARD, 'tuck', 'tuck');
    delete tray(d).base;
    expect(ecmaCode(tray(d), d)).toBeNull();
  });
});

describe('the index', () => {
  it('lists 130 class A codes', () => expect(ECMA_LISTED.size).toBe(130));
});

describe("the named styles' codes", () => {
  const ecmaStyles = STYLES.filter((x) => x.codeChecked && x.code?.card?.startsWith('ECMA A'));
  it('every checked ECMA code is in the index', () => {
    for (const s of ecmaStyles) expect(ECMA_LISTED.has(s.code!.card!.slice(5))).toBe(true);
  });
  // each checked ECMA code is the one its own carton says, built on card from the style's words
  for (const s of ecmaStyles)
    it(`${s.id}: ${s.code!.card}`, () => {
      const t = templateById(s.structure)!;
      const d = generate(t, CARD, { ...defaults(t), ...(s.sizes ?? {}), ...s.words });
      expect(`ECMA ${ecmaCode(tray(d), d)?.code}`).toBe(s.code!.card);
    });
});
