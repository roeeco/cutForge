// F0 (mech_and_optimise plan): the fastener for a new mechanism follows the stock; the same-sheet rules as evaluated.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { boreSizes, pivotFastener, snapPostArm, snapPostMinWidth, splitPin, splitPinFits, squarePostBore } from '../src/model/mechanismFit';

const [CARD, CORR16, CORR4, PLY3] = MATERIALS;

describe('fasteners by stock', () => {
  it('thin card and corrugated take the split pin: 3.7 mm fixed and 4.0 mm moving bores for a 3.5 mm pin', () => {
    for (const [a, b] of [[CARD, CARD], [CORR16, CARD], [CORR16, CORR16]]) {
      const p = pivotFastener(a, b);
      expect(p.why).toBe('thin');
      expect(p.problem).toBeNull();
      expect(boreSizes(p.fastener)).toEqual({ fixed: 3.7, moving: 4 });
    }
  });
  it('3 mm plywood and 4 mm corrugated target a same-sheet pin, not verified yet: the split pin is the stated alternative', () => {
    expect(pivotFastener(PLY3, PLY3).why).toBe('sameSheetUnverified');
    expect(pivotFastener(CORR4, PLY3).why).toBe('sameSheetUnverified');
    // mixed stock between the thresholds: the whole stack is checked
    expect(pivotFastener(CARD, PLY3).why).toBe('mixed');
  });
  it('the pin must pass the whole stack with room for its legs; never a substitute', () => {
    expect(splitPinFits(splitPin(3.5, 12), 8)).toBe(true);
    expect(splitPinFits(splitPin(3.5, 10), 8)).toBe(false);
    expect(pivotFastener(CORR4, CORR4, { length: 10 }).problem).toBe('tooShort');
    expect(pivotFastener(CORR4, CORR4, { length: 10 }).fastener.kind).toBe('splitPin');
    // the diameter stays in the classroom pin's range
    expect(pivotFastener(CARD, CARD, { diameter: 8 }).fastener.diameter).toBe(5);
    expect(pivotFastener(CARD, CARD, { diameter: 1 }).fastener.diameter).toBe(3);
  });
});

describe('same-sheet candidates: the existing rules, evaluated', () => {
  it('the snap-tab rule needs 5.2 mm on 3 mm plywood and 7.8 mm on 4 mm corrugated: the proposed 3 and 4 mm posts do not split', () => {
    expect(snapPostMinWidth(PLY3)).toBe(5.2);
    expect(snapPostMinWidth(CORR4)).toBe(7.8);
    expect(snapPostArm(PLY3, 3)).toBe(0.9);
    expect(snapPostArm(CORR4, 4)).toBe(1.1);
    // under one web each: the tab rule falls back to the unsplit tab
    expect(snapPostArm(PLY3, 3)).toBeLessThan(2);
    expect(snapPostArm(CORR4, 4)).toBeLessThan(3);
  });
  it('a 3 × 3 mm post with 0.4 mm play turns in a 4.643 mm bore (its diagonal)', () => {
    expect(squarePostBore(3, 3, 0.4)).toBe(4.643);
  });
});
