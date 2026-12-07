// Display trays (STANDARD_LIBRARY_PLAN.md L9, the owner's list: FEFCO 0802, 0803, 0817, 0826; after pacxio's
// extend_display and _front_double): a low front with the end walls sloping down to it, the glued corner flaps on the
// long walls or the end walls, the back rolled double. Built clean on card and corrugated at two sizes; each a code.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { buildsClean } from '../src/standards/build';
import { flapsOn, hasDoubleBack, hasLowFront, LOW_FRONT, longWalls } from '../src/model/displayTray';
import { mainTray } from '../src/templates/structures/box';
import { wallsOf } from '../src/templates/structures/shaped';
import { standardOf } from '../src/standards/name';
import { stdById } from '../src/standards/entries';

const tray = templateById('tray')!;
const box = templateById('box')!;
const at = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = at('card-0.5'), CORR = at('corr-1.6');
const SIZES = { width: 200, depth: 120, height: 70 };

describe('the words', () => {
  for (const m of [CARD, CORR])
    for (const on of ['long', 'end'] as const)
      for (const back of ['single', 'double'] as const)
        for (const k of [1, 0.8])
          it(`${m.id}: flaps on the ${on} walls, a ${back} back, at ${k}`, () => {
            const p = { ...defaults(tray), width: SIZES.width * k, depth: SIZES.depth * k, height: SIZES.height * k, display: 'low', flapsOn: on, backWall: back };
            const d = generate(tray, m, p);
            expect(buildsClean(d)).toBe(true);
            const t = mainTray(d)!;
            expect(hasLowFront(d, t)).toBe(true);
            expect(flapsOn(d, t)).toBe(on);
            expect(hasDoubleBack(d, t)).toBe(back === 'double');
            const w = wallsOf(d);
            // the front 0.4 of the side's height at the back, the sides' tops sloping down to it
            expect(d.panels[w.e0].h).toBeCloseTo(LOW_FRONT * d.panels[w.e1].h, 6);
          });

  it('the long walls are the front and back of a wide tray, the sides of a deep one', () => {
    const wide = generate(tray, CARD, { ...defaults(tray), ...SIZES });
    expect(longWalls(wide, mainTray(wide)!)).toEqual([wallsOf(wide).e0, wallsOf(wide).e2]);
    const deep = generate(tray, CARD, { ...defaults(tray), width: 100, depth: 180, height: 50 });
    expect(longWalls(deep, mainTray(deep)!)).toEqual([wallsOf(deep).e1, wallsOf(deep).e3]);
  });

  it('offered on an open box of four straight walls, not with a lid, rolled sides or locking corners', () => {
    const when = (p: Record<string, unknown>, m = CORR) => box.params.find((x) => x.key === 'display')!.when!(p as never, m);
    expect(when({ ...defaults(box), lid: 'none' })).toBe(true);
    expect(when({ ...defaults(box), lid: 'hinged' })).toBe(false);
    expect(when({ ...defaults(box), lid: 'none', double: 'sides' })).toBe(false);
    expect(when({ ...defaults(box), lid: 'none', cornerLock: 'lock' }, CARD)).toBe(false);
    expect(when({ ...defaults(box), lid: 'none' }, at('ply-3'))).toBe(false);
  });

  it('off, the tray is as before', () => {
    const d = generate(tray, CARD, { ...defaults(tray) });
    const t = mainTray(d)!;
    expect(hasLowFront(d, t)).toBe(false);
    expect(hasDoubleBack(d, t)).toBe(false);
  });
});

describe('in the library', () => {
  it('each display tray is its code, on corrugated, and the design says it', () => {
    for (const [code, on, back] of [['0817', 'long', 'single'], ['0803', 'long', 'double'], ['0826', 'end', 'single'], ['0802', 'end', 'double']]) {
      const e = stdById(`fefco-${code}`)!;
      expect(e.family).toBe('display');
      expect(e.words).toEqual({ display: 'low', flapsOn: on, backWall: back });
      const params = { ...defaults(tray), ...e.sizes, ...e.words };
      expect(standardOf({ template: { id: 'tray', version: 1, params }, material: CORR })?.code).toBe(`FEFCO ${code}`);
      expect(standardOf({ template: { id: 'tray', version: 1, params }, material: CARD })).toBeNull();
    }
  });
});
