export type SpreadSize = { width: number; depth: number };
export const DEFAULT_SPREAD: SpreadSize = { width: 180, depth: 120 };
export const MIN_SPREAD: SpreadSize = { width: 120, depth: 80 };
export const MAX_SPREAD: SpreadSize = { width: 370, depth: 270 };

/** Each flat preset fits its named portrait sheet with a 10 mm print margin. */
export const SPREAD_PRESETS = {
  a4: { width: 190, depth: 138.5 },
  a3: { width: 277, depth: 200 },
} satisfies Record<string, SpreadSize>;

export function validSpread(s: SpreadSize) {
  return !!s && Number.isFinite(s.width) && Number.isFinite(s.depth)
    && s.width >= MIN_SPREAD.width && s.width <= MAX_SPREAD.width
    && s.depth >= MIN_SPREAD.depth && s.depth <= MAX_SPREAD.depth;
}
