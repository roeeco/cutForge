// The number sheet's rules (PHONE_SENTENCE_PLAN.md §2.3, milestone PS1): the ruler snaps to 1 mm, to 5 mm when it is
// moved fast; − and + repeat while held, faster as they are held; a typed number outside the range is refused with
// the range and why, never corrected silently. Pure, so it is tested without a browser.
import { evalNumber } from '../ui/NumField';
import type { MsgKey } from '../i18n';

export type NumRange = { min: number; max: number; why?: MsgKey };

/** Pixels per millimetre on the ruler. */
export const RULER_PX = 8;

/** The ruler's snap: 1 (a count or a slow drag), 5 when the ruler moves faster than this many mm a second. */
export const FAST_MM_S = 80;
export function snapOf(speedMmPerS: number, int = false): number {
  return !int && Math.abs(speedMmPerS) > FAST_MM_S ? 5 : 1;
}

const clamp = (v: number, r: NumRange) => Math.min(Math.max(v, r.min), r.max);

/** A value rounded to a step (and to 0.1 mm, so 0.1 + 0.2 stays 0.3). */
export function snapTo(v: number, step: number): number {
  return Math.round(Math.round(v / step) * step * 10) / 10;
}

/**
 * The value under the ruler's needle after a drag of `dx` pixels from where it was at `start`: dragging the ruler
 * towards the start of the line brings larger numbers under the needle (in Hebrew, `dir` −1, the other way). Kept in
 * the range: the ruler stops at its ends.
 */
export function rulerValue(start: number, dx: number, step: number, r: NumRange, dir: 1 | -1 = 1, pxPerMm = RULER_PX): number {
  const v = start - (dx * dir) / pxPerMm;
  // the ends are values too, even when they are not on the step
  if (v <= r.min) return r.min;
  if (v >= r.max) return r.max;
  return clamp(snapTo(v, step), r);
}

/** − or +: one step, kept in the range (the buttons stop at its ends). */
export function stepBy(v: number, by: number, r: NumRange, int = false): number {
  const n = int ? Math.round(v + by) : Math.round((v + by) * 10) / 10;
  return clamp(n, r);
}

/** How long a held − or + waits before its `i`th repeat (ms): a pause, then quicker and quicker. */
export function holdDelay(i: number): number {
  return i === 0 ? 420 : Math.max(45, 160 - i * 12);
}

export type Typed = { value: number } | { refused: NumRange } | null;

/**
 * A number typed on the keypad: its value, rounded as the word is (a count to whole numbers, a size to 0.1 mm); the
 * range it was refused with when it is outside; null when it is not a number (the old value stays).
 */
export function typed(raw: string, r: NumRange, int = false, base?: number): Typed {
  const v = evalNumber(raw, base);
  if (v === null || !Number.isFinite(v)) return null;
  const n = int ? Math.round(v) : Math.round(v * 10) / 10;
  if (n < r.min - 1e-9 || n > r.max + 1e-9) return { refused: r };
  return { value: n };
}

/** The ruler's ticks around a value: every mm, longer each 5 and 10, the ones outside the range shown faded. */
export function ticks(v: number, halfWidthPx: number, r: NumRange, pxPerMm = RULER_PX): { mm: number; x: number; kind: 'mm' | 'five' | 'ten'; out: boolean }[] {
  const span = Math.ceil(halfWidthPx / pxPerMm) + 1;
  const out: ReturnType<typeof ticks> = [];
  for (let mm = Math.floor(v) - span; mm <= Math.ceil(v) + span; mm++) {
    out.push({ mm, x: (mm - v) * pxPerMm, kind: mm % 10 === 0 ? 'ten' : mm % 5 === 0 ? 'five' : 'mm', out: mm < r.min || mm > r.max });
  }
  return out;
}
