// The library's filter (STANDARD_LIBRARY_PLAN.md L3): rows *and*, chips in a row *or*, chips that would leave nothing
// hidden, a search by code with or without its dots.
import { describe, expect, it } from 'vitest';
import { STD_ORDER, traitsFor } from '../src/standards/entries';
import { chipsShown, filterStd, matchesQuery, NO_FILTER, toggle } from '../src/standards/filter';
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
    // a trait is asked of the boards picked: a tuck mailer glues on card, not on corrugated
    expect(traitsFor(STD_ORDER.find((e) => e.id === 'tuckMailer')!, ['card']).has('noGlue')).toBe(false);
    expect(ids({ ...NO_FILTER, traits: ['noGlue'], kinds: ['card'] })).not.toContain('tuckMailer');
    expect(got).toContain('tuckMailer');
  });
  it('the catalogue row: FEFCO, ECMA, no code', () => {
    expect(ids({ ...NO_FILTER, catalogues: ['ECMA'] }).length).toBe(30);
    expect(ids({ ...NO_FILTER, catalogues: ['FEFCO'] }).length).toBe(19);
    expect(ids({ ...NO_FILTER, catalogues: ['none'] }).length).toBe(19);
  });
  it('search by code with or without dots, or by words', () => {
    const e = STD_ORDER.find((x) => x.id === 'ecma-a20-20-03-01')!;
    for (const q of ['A20.20.03.01', 'a20200301', 'A20 20 03 01', 'ECMA A20.20']) expect(matchesQuery(e, q, words), q).toBe(true);
    expect(ids({ ...NO_FILTER, q: '0427' })).toEqual(['fefco-0427']);
    expect(ids({ ...NO_FILTER, q: '04.27' })).toEqual(['fefco-0427']);
    expect(ids({ ...NO_FILTER, q: 'mailer' })).toContain('tuckMailer');
    expect(ids({ ...NO_FILTER, q: 'zzzz' })).toEqual([]);
  });
  it('a chip that would leave nothing is hidden; one picked stays', () => {
    const all = chipsShown(STD_ORDER, NO_FILTER, words);
    expect(all.catalogues).toEqual(['FEFCO', 'ECMA', 'none']);
    expect(all.families).toContain('mailer');
    // ECMA cartons are on card only: with ECMA picked, the corrugated chip and the shipping boxes go
    const f = toggle(NO_FILTER, 'catalogues', 'ECMA');
    const c = chipsShown(STD_ORDER, f, words);
    expect(c.kinds).toEqual(['card']);
    expect(c.families).not.toContain('shipping');
    expect(c.catalogues).toContain('ECMA');
    expect(c.traits).not.toContain('doubleWalls');
    // picked, it stays even when it would leave nothing with the other rows
    const g = { ...f, kinds: ['corrugated' as const] };
    expect(filterStd(STD_ORDER, g, words)).toEqual([]);
    expect(chipsShown(STD_ORDER, g, words).kinds).toContain('corrugated');
  });
});
