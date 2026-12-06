// STANDARD_LIBRARY_PLAN.md L5: every class A code on the closures the engine has (bottoms 01, 20, 55, 60 under tops
// 01, 20, 21, on either wall) is a carton's words; it builds clean on card at two sizes and says its code back, from
// the built tray and from the words alone. The new words turn the top, the bottom, or leave the bottom open.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { ECMA_LISTED, ecmaCode, ecmaOfWords } from '../src/templates/ecma';
import { ecmaWords } from '../src/standards/ecmaWords';
import { buildsClean } from '../src/standards/build';
import { mainTray } from '../src/templates/structures/box';
import { checkDesign } from '../src/model/check';
import { recordOf } from '../src/templates/records';
import { clausesOf } from '../src/sentence/model';
import { translate } from '../src/i18n';

const card = MATERIALS.find((m) => m.kind === 'card')!;
const carton = templateById('carton')!;
const grammar = [...ECMA_LISTED].filter((c) => ecmaWords(c)).sort();

describe('ECMA codes as carton words (L5)', () => {
  it('29 codes have words (the sleeve, A01.01.00.00, is its own structure); the others need L6 closures', () => {
    expect(grammar.length).toBe(29);
    expect(ecmaWords('A01.01.00.00')).toBeNull();
    expect(ecmaWords('A10.20.01.01')).toBeNull();
    expect(ecmaWords('A40.20.01.01')).toBeNull();
    expect(ecmaWords('A20.01.01.01')).toBeNull(); // an open top has no wall
  });
  for (const code of grammar)
    it(code, () => {
      const w = ecmaWords(code)!;
      for (const s of [1, 0.8]) {
        const p = { ...defaults(carton), width: 80 * s, depth: 55 * s, height: 100 * s, ...w };
        expect(ecmaOfWords(p)).toBe(code);
        const d = generate(carton, card, p);
        expect(buildsClean(d), `${code} at ${s}`).toBe(true);
        expect(ecmaCode(d.trays[mainTray(d)!], d)?.code).toBe(code);
      }
    });
});

describe('the turned ends', () => {
  it('a top turned front to back folds its lid off the front, and a hang tab stands on the front', () => {
    const p = { ...defaults(carton), top: 'tuck', bottom: 'snap', topFrom: 'front' };
    const d = generate(carton, card, p);
    const t = d.trays[mainTray(d)!];
    expect(t.topWall).toBe('front');
    expect(recordOf(d).turned).toBe(true);
    const h = generate(carton, card, { ...p, hanger: 'euro' });
    expect(ecmaCode(h.trays[mainTray(h)!], h)?.code).toBe('A55.21.03.03');
  });
  it('a saved turned carton, a snap-lock with its tongue on the back, and full or overlapping flaps load back', () => {
    for (const p of <Record<string, string>[]>[
      { top: 'tuck', topFrom: 'front', bottom: 'snap', bottomFrom: 'back' },
      { top: 'full', bottom: 'full' },
      { top: 'overlap', bottom: 'overlap' },
    ]) {
      const d = generate(carton, MATERIALS.find((m) => m.id === 'corr-1.6')!, { ...defaults(carton), ...p });
      const t0 = d.trays[mainTray(d)!];
      const raw = JSON.parse(JSON.stringify(d));
      checkDesign(raw);
      const t1 = raw.trays[t0.id];
      expect([t1.top, t1.bottom, t1.topWall], JSON.stringify(p)).toEqual([t0.top, t0.bottom, t0.topWall]);
    }
  });
  it('the sentence says where a turned end closes, in English and Hebrew', () => {
    const say = (p: Record<string, string>) => clausesOf(carton, card, { ...defaults(carton), ...p }).map((c) => c.text);
    expect(say({ top: 'tuck', topFrom: 'front' })).toContain('sen.add.topFrom');
    expect(say({ top: 'tuck', topFrom: 'front', hanger: 'euro' })).toEqual(expect.arrayContaining(['sen.add.hanger.only', 'sen.add.topFrom.hanger']));
    expect(say({ top: 'tuck', bottom: 'snap', bottomFrom: 'back' })).toContain('sen.add.bottomFrom.snap');
    expect(say({ top: 'seal', bottom: 'tuck', bottomFrom: 'back' })).toContain('sen.add.bottomFrom');
    for (const k of ['sen.add.topFrom', 'sen.add.bottomFrom.snap', 'sen.bottom.open'] as const) expect(translate('he', k)).not.toBe(translate('en', k));
  });
  it('a carton open at both ends is the sleeve, not a carton', () => {
    const b = carton.params.find((x) => x.key === 'bottom')!;
    expect(b.allowed!('open', { ...defaults(carton), top: 'open' }, card)).toBe(false);
  });
});
