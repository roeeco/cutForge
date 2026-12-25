// The number of copies set on a design is what is cut of its optimised dieline too. It is set as the card sets it: on the
// piece, under one board of it, which is often another board once the piece is folded another way (25 December 2026: a
// design of twelve boxes was cut as one).
import { describe, expect, it } from 'vitest';
import { CUSTOM_MATERIALS, SIZES, customPackages } from './customPackages';
import { pieceCopies, quantityRoot } from '../src/model/pack';
import { pieceKeyOf } from '../src/model/pieces';
import { cutDesign, dielineIn } from '../src/templates/optimise';
import { prepareExport } from '../src/export/prepare';
import type { Design } from '../src/model/types';

/** As *Copies to cut* on a board's card does. */
const setCopies = (d: Design, id: string, quantity: number) => void (d.pieces[quantityRoot(d, pieceKeyOf(d, id))] = { quantity });

describe('copies of an optimised dieline', () => {
  for (const m of CUSTOM_MATERIALS.slice(0, 2)) {
    const size = SIZES[m.id][0].join('×');
    for (const p of customPackages(m).filter((x) => x.name.includes(size) && ['open', 'wallByWall', 'hingedLid', 'liftOffLid', 'twoDividers', 'twoBoxes'].includes(x.kind)))
      it(`${p.kind} on ${m.id}: five of everything`, () => {
        const one = structuredClone(p.design), five = structuredClone(p.design);
        for (const id of five.order) setCopies(five, id, 5);
        const was = JSON.stringify(five);
        for (const form of ['strip', 'net'] as const) {
          const a = dielineIn(one, form), b = dielineIn(five, form);
          expect(b.ok).toBe(a.ok);
          if (a.ok && b.ok) expect(pieceCopies(b.design)).toHaveLength(5 * pieceCopies(a.design).length);
        }
        expect(JSON.stringify(five)).toBe(was);
      });
  }

  it('is what the file holds; one box of two set to three leaves the other at one', () => {
    const m = CUSTOM_MATERIALS[0], kinds = customPackages(m), size = SIZES[m.id][0].join('×');
    const d = structuredClone(kinds.find((x) => x.kind === 'open' && x.name.includes(size))!.design);
    setCopies(d, d.order[2], 4);
    d.dieline = { use: 'optimised', form: 'strip' };
    expect(prepareExport(cutDesign(d)).sheets.flatMap((s) => s.contours.filter((c) => c.op === 'cut' && c.role === 'outer'))).toHaveLength(4);
    const two = structuredClone(kinds.find((x) => x.kind === 'twoBoxes' && x.name.includes(size))!.design);
    setCopies(two, two.order[0], 3);
    const o = dielineIn(two, 'strip');
    expect(o.ok && pieceCopies(o.design).length).toBe(4);
  });
});
