// A closed box in one pick (the owner, 20 December 2026: it was Workshop only, in several steps): *closed* is the Lid
// word's second choice on every board, and Closed the design card's second lid at every level.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { boxLid, lidWhy, setBoxLid } from '../src/easy/lid';
import { defaults, generate, templateById } from '../src/templates/registry';
import { variantOfWords } from '../src/templates/catalogue';
import { validate } from '../src/model/validate';

const box = templateById('box')!;
const lidWord = box.params.find((p) => p.key === 'lid')!;

describe('a closed box', () => {
  it('is the Lid word\'s second choice, after no lid', () => {
    expect(lidWord.type === 'choice' ? lidWord.options.map((o) => o.value).slice(0, 2) : null).toEqual(['none', 'closed']);
  });

  for (const m of MATERIALS)
    it(`is made in one pick on ${m.id}: a top that does not open, recognised as a closed box`, () => {
      const p = { ...defaults(box), lid: 'closed' };
      expect(lidWord.allowed!('closed', defaults(box), m)).toBe(true);
      const d = generate(box, m, p);
      const tray = Object.keys(d.trays)[0];
      expect(boxLid(d, tray).kind).toBe('fixed');
      expect(variantOfWords(box, p)?.v.id).toBe('closedBox');
      expect(validate(d).map((x) => x.key)).toEqual([]);
    });

  it('is still refused on a round box, with why', () => {
    const p = { ...defaults(box), shape: 'round' };
    expect(lidWord.allowed!('closed', p, MATERIALS[0])).toBe(false);
    expect(lidWord.why!('closed', p, MATERIALS[0])).toBe('sen.why.closedShape');
  });

  it('on a box made in the app, Closed fixes a top on that the card offers', () => {
    const d = generate(box, MATERIALS[0], defaults(box));
    const tray = Object.keys(d.trays)[0];
    expect(lidWhy(d, tray, 'fixed')).toBeNull();
    expect(setBoxLid(d, tray, 'fixed').ok).toBe(true);
    expect(boxLid(d, tray).kind).toBe('fixed');
  });
});
