// The library's filter (STANDARD_LIBRARY_PLAN.md L3): rows *and*, chips in a row *or*, chips that would leave nothing
// hidden, a search by code with or without its dots.
import { describe, expect, it } from 'vitest';
import { STD_ORDER, traitsFor } from '../src/standards/entries';
import { facetCounts, filterStd, matchesQuery, NO_FILTER, picked, toggle, type StdFacets } from '../src/standards/filter';
import { en } from '../src/i18n/en';

const words = (e: (typeof STD_ORDER)[number]) => `${en[e.name as keyof typeof en]} ${en[e.desc as keyof typeof en]}`;
const ids = (f: typeof NO_FILTER) => filterStd(STD_ORDER, f, words).map((e) => e.id);

describe('the library filter', () => {
  it('no filter: every entry, the common ones first', () => {
    expect(ids(NO_FILTER).length).toBe(STD_ORDER.length);
    expect(ids(NO_FILTER).slice(0, 3)).toEqual(['fefco-0201', 'fefco-0427', 'fefco-0711']);
  });
  it('chips in one row are or, rows are and', () => {
    const mailers = ids({ ...NO_FILTER, families: ['mailer'] });
    const trays = ids({ ...NO_FILTER, families: ['tray'] });
    expect(ids({ ...NO_FILTER, families: ['mailer', 'tray'] }).sort()).toEqual([...mailers, ...trays].sort());
    const corr = ids({ ...NO_FILTER, families: ['mailer'], kinds: ['corrugated'] });
    expect(corr.every((id) => mailers.includes(id))).toBe(true);
    // no glue and corrugated: the roll-end mailer is there, the card tuck cartons are not
    const f = { ...NO_FILTER, traits: ['noGlue' as const], kinds: ['corrugated' as const] };
    const got = ids(f);
    expect(got).toContain('fefco-0427');
    expect(got).not.toContain('ecma-a20-20-03-01');
    // a tuck mailer needs no glue on either board (on card it did, cut in two for the 600 × 400 sheet)
    expect(got).toContain('tuckMailer');
    expect(ids({ ...NO_FILTER, traits: ['noGlue'], kinds: ['card'] })).toContain('tuckMailer');
    // a trait is asked of the boards picked: one that glues on card and not on corrugated (no entry does now, so a made one)
    const e = { ...STD_ORDER.find((x) => x.id === 'tuckMailer')!, traits: { card: [], corrugated: ['noGlue' as const] } };
    expect(traitsFor(e, ['card']).has('noGlue')).toBe(false);
    const has = (kind: 'card' | 'corrugated') => filterStd([e], { ...NO_FILTER, traits: ['noGlue'], kinds: [kind] }, words).length;
    expect([has('card'), has('corrugated')]).toEqual([0, 1]);
  });
  it('the catalogue row: FEFCO, ECMA, no code', () => {
    expect(ids({ ...NO_FILTER, catalogues: ['ECMA'] }).length).toBe(130);
    expect(ids({ ...NO_FILTER, catalogues: ['FEFCO'] }).length).toBe(49);
    expect(ids({ ...NO_FILTER, catalogues: ['none'] }).length).toBe(17);
  });
  it('search by code with or without dots, or by words', () => {
    const e = STD_ORDER.find((x) => x.id === 'ecma-a20-20-03-01')!;
    for (const q of ['A20.20.03.01', 'a20200301', 'A20 20 03 01', 'ECMA A20.20']) expect(matchesQuery(e, q, words), q).toBe(true);
    expect(ids({ ...NO_FILTER, q: '0427' })).toEqual(['fefco-0427']);
    expect(ids({ ...NO_FILTER, q: '04.27' })).toEqual(['fefco-0427']);
    expect(ids({ ...NO_FILTER, q: 'mailer' })).toContain('tuckMailer');
    expect(ids({ ...NO_FILTER, q: 'zzzz' })).toEqual([]);
  });
  it('each option says how many it leaves; one that would leave nothing says 0 (greyed, not hidden)', () => {
    const n = (c: StdFacets, row: keyof StdFacets, v: string) => c[row].find((x) => x.value === v)?.n;
    const all = facetCounts(STD_ORDER, NO_FILTER, words);
    expect(all.catalogues.map((x) => x.value)).toEqual(['FEFCO', 'ECMA', 'none']);
    expect(n(all, 'catalogues', 'ECMA')).toBe(130);
    expect(all.families.map((x) => x.value)).toContain('mailer');
    // ECMA cartons are on card only: with ECMA ticked, corrugated and the shipping boxes leave nothing
    const f = toggle(NO_FILTER, 'catalogues', 'ECMA');
    const c = facetCounts(STD_ORDER, f, words);
    expect(n(c, 'kinds', 'corrugated')).toBe(0);
    expect(n(c, 'kinds', 'card')).toBe(130);
    expect(n(c, 'families', 'shipping')).toBe(0);
    expect(n(c, 'traits', 'doubleWalls')).toBe(0);
    // a count is what that option alone in its group leaves: FEFCO still counts its own with ECMA ticked
    expect(n(c, 'catalogues', 'FEFCO')).toBe(49);
    expect(picked({ ...f, kinds: ['card'] })).toEqual([{ row: 'kinds', value: 'card' }, { row: 'catalogues', value: 'ECMA' }]);
  });
});
