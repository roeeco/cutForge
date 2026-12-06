// The library of standard packages (STANDARD_LIBRARY_PLAN.md L1): every entry builds clean on every board it lists, at
// its own sizes and at a second size, keeps its words, says its code, and its stored traits are the measured ones.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { bareCode, STD_ENTRIES, STD_ORDER, stdById } from '../src/standards/entries';
import { boardsFor, buildsClean, isEntry, resolveStd, setSize, sizeWords } from '../src/standards/build';
import { coverage, PACXIO, PACXIO_CODES } from '../src/standards/coverage';
import { inScope } from '../src/standards/scope';
import { ecmaCode, ecmaOfWords } from '../src/templates/ecma';
import { traitsOf } from '../src/templates/dielines';
import { styleById, styleCode } from '../src/templates/styles';
import { validate } from '../src/model/validate';
import { PACKSHOT_NO, PACKSHOT_RETIRED } from '../src/standards/packshots';
import { standardOf } from '../src/standards/name';
import type { Params } from '../src/templates/types';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const CORR = MATERIALS.find((m) => m.id === 'corr-1.6')!;

describe('the entries', () => {
  it('ids and codes are unique, every code is in pacxio\'s list, on the board its catalogue is for', () => {
    expect(new Set(STD_ENTRIES.map((e) => e.id)).size).toBe(STD_ENTRIES.length);
    const codes = STD_ENTRIES.map((e) => e.code).filter(Boolean);
    expect(new Set(codes).size).toBe(codes.length);
    for (const e of STD_ENTRIES) {
      if (!e.code) {
        expect(e.catalogue, e.id).toBe('none');
        continue;
      }
      expect(PACXIO_CODES.has(bareCode(e)!), e.id).toBe(true);
      expect(e.code.startsWith(e.catalogue), e.id).toBe(true);
      // FEFCO on corrugated, ECMA on card (decision 3)
      expect(e.kinds, e.id).toEqual([e.catalogue === 'FEFCO' ? 'corrugated' : 'card']);
      // a coded entry is a style that says that code on its board (so the sentence and the box's card name it too), or
      // (L5) a carton named from its ends whose words say its code, or (L7) a structure's words the design says
      if (e.style) expect(styleCode(styleById(e.style), e.kinds[0]), e.id).toBe(e.code);
      else if (e.catalogue === 'ECMA') expect(`ECMA ${ecmaOfWords(e.words)}`, e.id).toBe(e.code);
      else expect(standardOf({ template: { id: e.structure, params: { ...defaults(templateById(e.structure)!), ...e.words } }, material: CORR } as never)?.code, e.id).toBe(e.code);
    }
    expect(STD_ORDER.length).toBe(STD_ENTRIES.length);
    expect(STD_ORDER[0].id).toBe('fefco-0201');
    expect(STD_ORDER[1].id).toBe('fefco-0427');
  });

  it('pacxio\'s index: 455 codes, 325 FEFCO and 130 ECMA, by series as §1.1 counts them', () => {
    expect(PACXIO.commit).toBe('378fcc1');
    const by: Record<string, number> = {};
    for (const r of PACXIO.codes) by[r.series] = (by[r.series] ?? 0) + 1;
    expect(by).toEqual({ '01': 11, '02': 36, '03': 25, '04': 86, '05': 10, '06': 11, '07': 42, '08': 49, '09': 55, A: 130 });
  });

  it('the coverage table: 166 of the 417 codes in scope (all 130 ECMA after L6, 36 FEFCO with four display trays and two rolled trays); 38 out of scope; 183 packages with the two pillow packs (L13) and the ring box (L11)', () => {
    const c = coverage();
    expect([c.listed, c.total, c.outOfScope.length]).toEqual([166, 417, 38]);
    expect(c.ecma).toEqual({ listed: 130, total: 130 });
    expect(c.fefco).toEqual({ listed: 36, total: 287 });
    expect(STD_ENTRIES.length).toBe(183);
    // nothing listed is out of scope
    expect(STD_ENTRIES.every((e) => !e.code || inScope(bareCode(e)!))).toBe(true);
  });
});

/** The entry's sizes made smaller by 15% (a second size, as a student types it; larger, a hinged lid's net leaves the sheet). */
function second(e: (typeof STD_ENTRIES)[number], m: (typeof MATERIALS)[number], p: Params): Params {
  const def = templateById(e.structure)!;
  const out: Params = {};
  for (const w of sizeWords(def, m, p)) out[w.key] = Math.round(Number(p[w.key]) * 0.85);
  return out;
}

describe('every entry builds clean on every board it lists', () => {
  for (const e of STD_ENTRIES)
    it(e.id, () => {
      const boards = boardsFor(e);
      expect(boards.length, e.id).toBeGreaterThan(0);
      for (const m of boards) {
        const r = resolveStd(e, m)!;
        const d = generate(r.def, m, r.params);
        expect(buildsClean(d), `${e.id} ${m.id}: ${validate(d).map((x) => x.key)}`).toBe(true);
        expect(isEntry(e, r.def, m, r.params), `${e.id} ${m.id}`).toBe(true);
        // a second size: still the entry, still clean
        const r2 = resolveStd(e, m, second(e, m, r.params));
        expect(r2, `${e.id} ${m.id} at a second size`).not.toBeNull();
        expect(buildsClean(generate(r2!.def, m, r2!.params)), `${e.id} ${m.id} at a second size`).toBe(true);
        // an ECMA entry's carton says its code
        if (e.catalogue === 'ECMA') {
          const t = Object.values(d.trays)[0];
          expect(`ECMA ${ecmaCode(t, d)?.code}`, e.id).toBe(e.code);
        }
      }
      // the stored traits are the measured ones, on the first board of each kind
      for (const k of e.kinds) {
        const m = boards.find((x) => x.kind === k);
        if (!m) continue;
        const r = resolveStd(e, m)!;
        expect(traitsOf(generate(r.def, m, r.params)), `${e.id} ${k}`).toEqual(e.traits[k]);
      }
    }, 60_000);
});

describe('sizes', () => {
  it('a size the board cannot make is refused with its range', () => {
    const e = stdById('fefco-0427')!;
    const r = resolveStd(e, CORR)!;
    const x = setSize(e, CORR, r.params, 'width', 2000);
    expect('refused' in x).toBe(true);
    if ('refused' in x) expect(x.refused.max).toBeLessThan(2000);
    const y = setSize(e, CORR, r.params, 'width', 200);
    expect('refused' in y).toBe(false);
  });
  it('a size that would lose a word of the package is refused with the range that keeps it', () => {
    // a hinged lid's net leaves the sheet on 1.6 mm board at 200 × 150
    const e = stdById('fefco-0427')!;
    const r0 = resolveStd(e, CORR)!;
    const w = setSize(e, CORR, r0.params, 'width', 200);
    if ('refused' in w) throw new Error('refused');
    const x = setSize(e, CORR, w.params, 'depth', 150);
    expect('refused' in x).toBe(true);
    if (!('refused' in x)) return;
    expect(x.refused.why).toBe('std.why.notEntry');
    expect(x.refused.max).toBeLessThan(150);
    expect(x.refused.max).toBeGreaterThanOrEqual(Number(w.params.depth));
    // its largest is taken
    expect('refused' in setSize(e, CORR, w.params, 'depth', x.refused.max)).toBe(false);
  });
  it('a size that would make another package is refused (a sleeve so short it is a belly band)', () => {
    const e = stdById('ecma-a01-01-00-00')!;
    const r = resolveStd(e, CARD)!;
    const x = setSize(e, CARD, r.params, 'height', 10);
    expect('refused' in x).toBe(true);
  });
  it('an entry is not listed on a board of another kind', () => {
    expect(resolveStd(stdById('fefco-0201')!, CARD)).toBeNull();
    expect(resolveStd(stdById('ecma-a20-20-03-01')!, CORR)).toBeNull();
    expect(boardsFor(stdById('fefco-0215')!).map((m) => m.id)).toEqual(['corr-1.6']);
    // defaults of the structure are where it starts
    expect(resolveStd(stdById('openTray')!, CARD)!.params.length).toBe(defaults(templateById(stdById('openTray')!.structure)!).length);
  });
});

describe('packshots', () => {
  it('every package has a number of its own, for good (a new one takes the next)', () => {
    const nums = STD_ENTRIES.map((e) => PACKSHOT_NO[e.id]);
    expect(nums.every((n) => Number.isInteger(n) && n > 0), 'a package without a number').toBe(true);
    expect(new Set(nums).size).toBe(nums.length);
    expect(Object.keys(PACKSHOT_NO).length).toBe(STD_ENTRIES.length);
    // a retired number is not given again
    expect(nums.some((n) => PACKSHOT_RETIRED.includes(n))).toBe(false);
  });
});
