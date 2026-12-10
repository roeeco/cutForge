// The folded strip's table (STANDARD_LIBRARY_PLAN.md L7): pacxio's rows (pacxio-dev/pacxio at 378fcc1,
// src/pacxio/engine/fefco.py `SHEETS`, `INSERTS` and `_sheet`, MIT), copied as data. No imports: the library's entries
// read it without loading the templates. The structure that builds a row is `foldedStrip.ts`.

export type StripKind =
  | 'sheet' | 'angle' | 'channel' | 'channelLip' | 'channelFlange' | 'fanfold' | 'padStrip' | 'pad' | 'divider' | 'liner' | 'linerDivided' | 'sLiner'
  | 'doubleDivider' | 'squareWave' | 'tubeInsert' | 'thickPad' | 'bottleHolder' | 'foldedPad' | 'wrappedPad' | 'cornerGuard' | 'canSleeve' | 'header';

/**
 * A row: the size the creases run along, the panels' widths, the bends (default 90 each), holes in one panel, and
 * `ring`: the strip closes on itself (a liner wrapped round), its last panel stopping a board's thickness and 1 mm
 * short, so the unglued seam (pacxio: 不粘) is a gap the liner slips in with, not two boards touching unjoined.
 */
export type StripRow = { along: 'L' | 'W' | 'H'; panels: string[]; folds?: number[]; holes?: { panel: number; count: number }; ring?: boolean; kind: StripKind };

const r = (along: StripRow['along'], panels: string[], folds: number[] | undefined, kind: StripKind, holes?: StripRow['holes']): StripRow => ({ along, panels, ...(folds ? { folds } : {}), kind, ...(holes ? { holes } : {}), ...(kind === 'liner' || kind === 'linerDivided' || kind === 'sLiner' ? { ring: true } : {}) });

/** The table (pacxio's rows; 0100, the roll, is no strip, and 0881, 0882 need slots the strip does not cut yet). */
export const STRIPS: Record<string, StripRow> = {
  // 01: sheets and wraps (`_sheet`: the lip is v; along W the base is L)
  '0110': r('L', ['W'], undefined, 'sheet'),
  '0111': r('L', ['H', 'W'], [90], 'angle'),
  '0112': r('L', ['H', 'W', 'H'], [90, 90], 'channel'),
  '0113': r('L', ['v', 'H', 'W', 'H'], [90, 90, 90], 'channelLip'),
  '0119': r('L', ['v', 'H', 'W', 'H', 'v'], [90, 90, 90, -90], 'channelFlange'),
  '0121': r('W', ['H', 'L'], [90], 'angle'),
  '0122': r('W', ['H', 'L', 'H'], [90, 90], 'channel'),
  '0123': r('W', ['v', 'H', 'L', 'H'], [90, 90, 90], 'channelLip'),
  '0129': r('W', ['v', 'H', 'L', 'H', 'v'], [90, 90, 90, -90], 'channelFlange'),
  '0130': r('W', ['L', 'L', 'L', 'L', 'L', 'L'], [180, -180, 180, -180, 180], 'fanfold'),
  // 09: liners, pads, dividers and guards (`INSERTS`)
  '0900': r('W', ['v'], undefined, 'padStrip'),
  '0901': r('L', ['W'], undefined, 'pad'),
  '0902': r('H', ['W'], undefined, 'divider'),
  '0903': r('H', ['L'], undefined, 'divider'),
  '0904': r('H', ['W', 'L', 'W', 'L'], [90, 90, 90], 'liner'),
  '0905': r('W', ['H', 'L', 'H', 'L'], [90, 90, 90], 'liner'),
  '0906': r('L', ['W', 'H', 'W', 'H'], [90, 90, 90], 'liner'),
  '0907': r('W', ['L/2', 'H', 'L', 'H', 'L/2'], [90, 90, 90, 90], 'liner'),
  '0908': r('H', ['L/2', 'W', 'L', 'W', 'L/2'], [90, 90, 90, 90], 'liner'),
  '0909': r('W', ['H/2', 'L', 'H', 'L', 'H/2'], [90, 90, 90, 90], 'liner'),
  '0910': r('L', ['W/2', 'H', 'W', 'H', 'W/2'], [90, 90, 90, 90], 'liner'),
  '0914': r('L', ['H', 'W', 'H', 'W', 'H'], [90, 90, 90, 90], 'liner'),
  '0920': r('H', ['W', 'L/2', 'W', 'L', 'W', 'L/2', 'W'], [90, 90, 90, 90, 90, 90], 'linerDivided'),
  '0921': r('H', ['L/2', 'W', 'L/2', 'W', 'L/2', 'W', 'L/2'], [90, 90, 90, -90, -90, -90], 'sLiner'),
  '0936': r('H', ['v', 'W', 'W', 'v'], [90, 180, -90], 'doubleDivider'),
  '0937': r('H', ['v', 'L', 'L', 'v'], [90, 180, -90], 'doubleDivider'),
  '0938': r('W', ['v', 'H', 'H', 'v'], [90, 180, -90], 'doubleDivider'),
  '0939': r('H', ['W/2', 'W/2', 'W/2', 'W/2', 'W/2', 'W/2', 'W/2', 'W/2'], [90, 90, -90, -90, 90, 90, -90], 'squareWave'),
  '0940': r('L', ['H', 'W/2', 'H', 'W', 'H', 'W/2', 'H'], [90, 90, 90, 90, 90, 90], 'tubeInsert'),
  '0941': r('L', ['H', 'H', 'H', 'H', 'W', 'H', 'H', 'H', 'H'], [90, 90, 90, 90, 90, 90, 90, 90], 'tubeInsert'),
  '0942': r('L', ['1.414H', 'H', 'H', 'W', 'H', 'H', '1.414H'], [135, 90, 90, 90, 90, 135], 'tubeInsert'),
  '0943': r('L', ['H', 'H', 'H', 'W', 'H', 'H', 'H'], [-150, 150, 105, 105, 150, -150], 'tubeInsert'),
  '0944': r('L', ['H', 'H', 'W', 'H', 'H'], [120, 120, 120, 120], 'tubeInsert'),
  '0945': r('L', ['1.414H', 'H', 'W', 'H', '1.414H'], [135, 90, 90, 135], 'tubeInsert'),
  '0946': r('L', ['H', 'H', 'H', 'W', 'H', 'H', 'H'], [90, 90, 90, 90, 90, 90], 'tubeInsert'),
  '0947': r('L', ['H', 'H', 'H', 'H', 'v', 'H', 'H', 'H', 'H'], [90, 90, 90, 90, 90, 90, 90, 90], 'tubeInsert'),
  '0948': r('L', ['1.414H', 'H', 'H', 'H', 'v', 'H', 'H', 'H', '1.414H'], [135, 90, 90, -90, -90, 90, 90, 135], 'tubeInsert'),
  '0949': r('L', ['v', 'W', 'v'], [180, 180], 'thickPad'),
  '0950': r('L', ['v', 'v', 'W', 'v', 'v'], [-180, 180, 180, -180], 'thickPad'),
  '0952': r('W', ['H', 'L', 'H'], [90, 90], 'bottleHolder', { panel: 1, count: 2 }),
  '0953': r('L', ['H', 'W', 'H'], [90, 90], 'bottleHolder', { panel: 1, count: 2 }),
  '0965': r('L', ['W', 'W', 'W', 'W', 'W'], [180, -180, 180, -180], 'foldedPad'),
  '0966': r('L', ['W', 'W', 'W', 'W', 'W'], [180, 180, 180, 180], 'foldedPad'),
  '0967': r('L', ['v', 'v', 'v', 'v', 'v', 'v', 'W/2', 'W', 'W/2'], [180, -180, 180, -180, 180, 90, 180, 180], 'wrappedPad'),
  '0971': r('L', ['v', 'v', 'v', 'v'], [180, 90, 180], 'cornerGuard'),
  '0972': r('L', ['v', 'v', 'v', 'v'], [-180, 90, -180], 'cornerGuard'),
  '0973': r('L', ['v', '1.414v', 'v', 'v', '1.414v', 'v'], [135, 135, 180, 135, 135], 'cornerGuard'),
  '0974': r('L', ['v', '1.414v', '1.414v', 'v'], [135, 90, 135], 'cornerGuard'),
  '0975': r('L', ['v', 'v', '1.414v', '1.414v', 'v', 'v'], [180, 135, 90, 135, 180], 'cornerGuard'),
  '0976': r('L', ['v', 'v', 'v', 'v', 'v', 'v'], [180, 180, 90, 180, 180], 'cornerGuard'),
  '0752': r('L', ['W', 'H', 'W'], [90, 90], 'canSleeve', { panel: 0, count: 6 }),
  '0880': r('L', ['H', 'H'], [180], 'header'),
};

/** pacxio's narrow strip v (and lip): half the height, at most 30 mm. */
export const stripV = (H: number) => Math.min(0.5 * H, 30);

/** An expression's value: a number, then a size letter, then a divisor (*1.414H*, *W/2*, *v*). */
export function stripValue(token: string, L: number, W: number, H: number): number {
  const m = /^(\d+(?:\.\d+)?)?([LWHv])(?:\/(\d+))?$/.exec(token);
  if (!m) throw new Error(`bad strip width ${token}`);
  const base = { L, W, H, v: stripV(H) }[m[2] as 'L' | 'W' | 'H' | 'v'];
  return (m[1] ? Number(m[1]) : 1) * base / (m[3] ? Number(m[3]) : 1);
}

/** The sizes a row uses (v is a share of H). */
export function stripUses(row: StripRow): Set<'L' | 'W' | 'H'> {
  const out = new Set<'L' | 'W' | 'H'>([row.along]);
  for (const p of row.panels) {
    const c = p.replace(/[^LWHv]/g, '');
    out.add(c === 'v' ? 'H' : (c as 'L' | 'W' | 'H'));
  }
  return out;
}

/** A row as the student reads it: its panels joined (*H · W · H*), 1.414 said as 1.41. */
export const stripPanelsText = (row: StripRow) => row.panels.map((p) => p.replace('1.414', '1.41')).join(' · ');


/**
 * The rows the engine folds clean on card and corrugated at two sizes (tests/foldedStrip.test.ts builds every row and
 * checks this list both ways); the library lists those in its scope (`standards/scope.ts`). The others are counted for the owner: a tube closed on itself
 * with its ends overlapping (0914), a liner with a divider or an S (0920, 0921), layers folded flat onto each other
 * (fanfolds, double dividers and pads, double guards), and tubes and triangles folded into each other (0939–0948, 0950,
 * 0973–0976), which the strip builder cannot fold yet without one board running into another.
 */
export const STRIP_CLEAN = ['0110', '0111', '0112', '0113', '0119', '0121', '0122', '0123', '0129', '0900', '0901', '0902', '0903', '0904', '0905', '0906', '0907', '0908', '0909', '0910', '0949', '0952', '0953', '0752', '0880'];
