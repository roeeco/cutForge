// Fasteners for new mechanisms (mech_and_optimise plan, F0). Only sheet-cut parts or a classroom split pin are
// offered: no dowels, wire, skewers, bolts or bought shafts. The stock at the actual interface decides (each board's
// own material). These are starting geometries for test coupons, not measured strength.
import type { MaterialProfile } from './types';
import type { Fastener } from './motionTypes';
import { barbHeight } from './seams';
import { minWeb } from './materials';

/** The classroom split pin's defaults: 3.5 mm across (3–5 editable), +0.2 on the fixed board, +0.5 on the moving one. */
export const SPLIT_PIN = { diameter: 3.5, min: 3, max: 5, fixedPlay: 0.2, movingPlay: 0.5, length: 12 } as const;
/** Shank a split pin needs past the stack so its legs can be folded flat (mm). */
export const SPLIT_PIN_LEGS = 4;
/** Thin stock (card, corrugated to this thickness) defaults to the split pin; from 3 mm a same-sheet pin is the target. */
export const THIN_STOCK = 2;
export const SAME_SHEET_FROM = 3;

export const splitPin = (diameter: number = SPLIT_PIN.diameter, length: number = SPLIT_PIN.length): Fastener => ({ kind: 'splitPin', diameter, fixedPlay: SPLIT_PIN.fixedPlay, movingPlay: SPLIT_PIN.movingPlay, length });

/** The two bores a fastener needs (diameters, mm): the fixed board's and the moving board's. */
export function boreSizes(f: Fastener): { fixed: number; moving: number } {
  return { fixed: round2(f.diameter + f.fixedPlay), moving: round2(f.diameter + f.movingPlay) };
}

export type FastenerPlan = {
  fastener: Fastener;
  /** Stack the pin passes through (mm). */
  stack: number;
  /** Why the split pin is offered: thin stock (the default), or the same-sheet construction is not verified on this stock yet. */
  why: 'thin' | 'sameSheetUnverified' | 'mixed';
  /** Null when it fits; otherwise what fails. */
  problem: null | 'tooShort';
};

/**
 * The fastener for a pivot through these two boards' stock (fixed first). Thin stock takes the split pin. Thicker
 * stock targets a same-sheet pin and keeper, which is offered only after its own coupon trial (none has passed yet),
 * so the split pin is offered as the explicit alternative. The pin must be long enough for the stack and its legs.
 */
export function pivotFastener(fixed: MaterialProfile, moving: MaterialProfile, want?: Partial<Pick<Fastener, 'diameter' | 'length'>>): FastenerPlan {
  const stack = fixed.thickness + moving.thickness;
  const thin = fixed.thickness <= THIN_STOCK + 1e-9 && moving.thickness <= THIN_STOCK + 1e-9;
  const thick = fixed.thickness >= SAME_SHEET_FROM - 1e-9 && moving.thickness >= SAME_SHEET_FROM - 1e-9;
  const d = clamp(want?.diameter ?? SPLIT_PIN.diameter, SPLIT_PIN.min, SPLIT_PIN.max);
  const fastener = splitPin(d, want?.length ?? SPLIT_PIN.length);
  return { fastener, stack, why: thin ? 'thin' : thick ? 'sameSheetUnverified' : 'mixed', problem: splitPinFits(fastener, stack) ? null : 'tooShort' };
}

/** Does the pin's shank pass the stack with room to fold its legs? */
export const splitPinFits = (f: Fastener, stack: number) => f.length >= stack + SPLIT_PIN_LEGS - 1e-9;

// ---- same-sheet candidates (F0 coupons): rules evaluated, not proven ----

/**
 * The narrowest flat post that the existing self-locking tab rule (`snapTab` in seams.ts) still splits into two
 * springing arms: two webs and its slit. Narrower posts fall back to the unsplit tab, which does not prove a washer can
 * snap over it.
 */
export function snapPostMinWidth(m: MaterialProfile): number {
  return round2(2 * minWeb(m) + Math.max(2 * barbHeight(m) + 0.2, 0.8));
}

/** Material left in each arm of a split post `w` wide (mm): negative or under one web means it does not split. */
export function snapPostArm(m: MaterialProfile, w: number): number {
  return round2((w - Math.max(2 * barbHeight(m) + 0.2, 0.8)) / 2);
}

/**
 * The bore a rectangular sheet-cut axle (cut width `w`, stock `t`) turns in: its diagonal sweeps the section, plus
 * diametral play. Says nothing about retention, runout or wear.
 */
export function squarePostBore(w: number, t: number, play: number): number {
  return Math.round((Math.hypot(w, t) + play) * 1000) / 1000;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const round2 = (v: number) => Math.round(v * 100) / 100;
