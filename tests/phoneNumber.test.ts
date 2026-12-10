// PHONE_SENTENCE_PLAN.md PS1: the number sheet's snapping, refusing and keypad.
import { describe, expect, it } from 'vitest';
import { FAST_MM_S, RULER_PX, holdDelay, rulerValue, snapOf, snapTo, stepBy, ticks, typed } from '../src/phone/number';

const r = { min: 20, max: 280, why: 'sen.why.sheet' as const };

describe('the ruler', () => {
  it('snaps to 1 mm when slow and 5 mm when fast; a count always by 1', () => {
    expect(snapOf(10)).toBe(1);
    expect(snapOf(FAST_MM_S + 1)).toBe(5);
    expect(snapOf(-(FAST_MM_S + 1))).toBe(5);
    expect(snapOf(FAST_MM_S * 3, true)).toBe(1);
  });
  it('dragged towards the start of the line brings larger numbers under the needle; in Hebrew the other way', () => {
    expect(rulerValue(160, -10 * RULER_PX, 1, r)).toBe(170);
    expect(rulerValue(160, 10 * RULER_PX, 1, r)).toBe(150);
    expect(rulerValue(160, 10 * RULER_PX, 1, r, -1)).toBe(170);
  });
  it('lands on the step, and stops at the range ends even when they are off the step', () => {
    expect(rulerValue(160, -7.4 * RULER_PX, 5, r)).toBe(165);
    expect(rulerValue(160, -1000 * RULER_PX, 1, { min: 20, max: 278.5 })).toBe(278.5);
    expect(rulerValue(160, 1000 * RULER_PX, 5, { min: 22.5, max: 280 })).toBe(22.5);
  });
  it('rounds to a tenth of a millimetre (no 0.30000000000000004)', () => {
    expect(snapTo(0.1 + 0.2, 0.1)).toBe(0.3);
    expect(snapTo(163.4, 1)).toBe(163);
  });
  it('shows its ticks around the value, longer at fives and tens, those outside the range faded', () => {
    const k = ticks(20, 5 * RULER_PX, r);
    expect(k.find((x) => x.mm === 20)).toMatchObject({ x: 0, kind: 'ten', out: false });
    expect(k.find((x) => x.mm === 15)).toMatchObject({ kind: 'five', out: true });
    expect(k.find((x) => x.mm === 21)).toMatchObject({ x: RULER_PX, kind: 'mm', out: false });
  });
});

describe('− and +', () => {
  it('step by one and stop at the range ends', () => {
    expect(stepBy(160, 1, r)).toBe(161);
    expect(stepBy(280, 1, r)).toBe(280);
    expect(stepBy(20, -1, r)).toBe(20);
    expect(stepBy(2.6, 1, { min: 0, max: 10 }, true)).toBe(4);
  });
  it('repeat when held: a pause, then quicker and quicker, never faster than 45 ms', () => {
    expect(holdDelay(0)).toBeGreaterThan(holdDelay(1));
    expect(holdDelay(1)).toBeGreaterThan(holdDelay(5));
    expect(holdDelay(100)).toBe(45);
  });
});

describe('the keypad', () => {
  it('takes a number in the range, rounded as the word is', () => {
    expect(typed('175', r)).toEqual({ value: 175 });
    expect(typed('175.26', r)).toEqual({ value: 175.3 });
    expect(typed('3.6', { min: 1, max: 11 }, true)).toEqual({ value: 4 });
  });
  it('reads a comma as a decimal point, and sums and percentages as the sentence does', () => {
    expect(typed('62,5', r)).toEqual({ value: 62.5 });
    expect(typed('100+60', r)).toEqual({ value: 160 });
    expect(typed('50%', r, false, 200)).toEqual({ value: 100 });
  });
  it('refuses a number outside the range, with the range and why (nothing corrected silently)', () => {
    expect(typed('300', r)).toEqual({ refused: r });
    expect(typed('5', r)).toEqual({ refused: r });
  });
  it('leaves the value as it was when what was typed is not a number', () => {
    expect(typed('', r)).toBeNull();
    expect(typed('abc', r)).toBeNull();
  });
});
