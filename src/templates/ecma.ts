// ECMA codes for cartons (PACXIO_PORT_PLAN.md §3.1), after pacxio's grammar (pacxio-dev/pacxio at e33ff31,
// src/pacxio/engine/ecma.py, MIT; the rule written fresh here, the list of codes copied as data): a class A carton
// (a rectangular tube glued at a side seam) is `A{bottom}.{top}.{bottom wall}.{top wall}`. Its ends are numbered by
// how they close (01 open, 10 four flaps overlapping, 11 reduced flaps, 20 a tuck lid with dust flaps, 21 a tuck with a
// hanger, 40 a side tuck, 55 a snap-lock (1-2-3) bottom, 60 an auto-lock bottom); its walls from the one beside the
// glue seam: 01 the back, 03 the front, 00 when the end has no wall of its own. A tuck's wall is the one its lid folds
// off, a snap-lock's the one with its tongue, and a tuck with a hanger's (21) the one the hanger stands on, its lid
// folding off the opposite wall (pacxio's `slotted.py` and `ecma.py`; STANDARD_LIBRARY_PLAN.md §1.3).
//
// CutForge's carton glues its strip at the back left corner, so the back wall is beside the seam (01) and the front
// is opposite it (03), as pacxio numbers them. A carton says its code only when both its ends are a closure the
// grammar has; seal ends, slotted flaps and flaps chosen wall by wall have none.
import type { Design, Tray } from '../model/types';
import { endSpec, endStyleOf, trayRing } from '../model/cartons';
import { cartonEnds } from './structures/cartonEnds';
import type { Params } from './types';

export type EcmaClosure = '01' | '10' | '11' | '20' | '21' | '40' | '55' | '60';
export type EcmaWall = '00' | '01' | '03';

/** The class A codes in the public dieline index pacxio lists (130): a code outside it is well formed but unlisted. */
export const ECMA_LISTED: ReadonlySet<string> = new Set(
  [
    '01.01.00.00', '01.10.00.01', '01.10.00.03', '01.11.00.01', '01.11.00.03', '01.20.00.01', '01.20.00.03', '01.21.00.01', '01.21.00.03', '01.40.00.01', '01.40.00.03',
    ...['10', '11', '20', '40', '55'].flatMap((b) => [
      `${b}.01.01.00`, `${b}.01.03.00`,
      ...['10', '11', '20', '21', '40'].flatMap((tp) => [`${b}.${tp}.01.01`, `${b}.${tp}.01.03`, `${b}.${tp}.03.01`, `${b}.${tp}.03.03`]),
    ]),
    '60.01.00.00', '60.10.00.01', '60.10.00.03', '60.11.00.01', '60.11.00.03', '60.20.00.01', '60.20.00.03', '60.21.00.01', '60.21.00.03', '60.40.00.01', '60.40.00.03',
  ]
    // pacxio's list has no A11.11.01.01 or A11.11.03.03 (a reduced end over a reduced end on the same wall)
    .filter((c) => c !== '11.11.01.01' && c !== '11.11.03.03')
    .map((c) => `A${c}`),
);

/** An end as the grammar numbers it. */
type End = { closure: EcmaClosure; wall: EcmaWall };

/** How a carton's end closes, as the grammar numbers it; null when the grammar has no number for it. */
function endOf(t: Tray, end: 'top' | 'bottom'): End | null {
  // a tuck top is a lid of its own, folded off the back wall; under a hanger (a header on the back) a tuck with a hanger,
  // its lid off the front: closure 21 is numbered by the hanger's wall, the back (01)
  // (L5: a top turned front to back, `Tray.topWall`, is numbered by the front, 03)
  if (end === 'top' && t.top === 'tuck') return { closure: t.hanger ? '21' : '20', wall: t.topWall === 'front' ? '03' : '01' };
  const spec = endSpec(t, end);
  if (!spec) return (end === 'top' ? !t.top : !t.bottom) ? { closure: '01', wall: '00' } : null;
  switch (endStyleOf(spec)) {
    case 'tuck':
      return { closure: '20', wall: '03' };
    case 'tuckBack':
      return { closure: '20', wall: '01' };
    case 'snap':
      return { closure: '55', wall: '03' };
    case 'snapBack':
      return { closure: '55', wall: '01' };
    case 'crash':
      return { closure: '60', wall: '00' };
    // L6: four flaps overlapping (10) and reduced flaps (11), numbered by the wall whose flap is outside
    case 'fullLong':
      return { closure: '10', wall: '03' };
    case 'fullLongBack':
      return { closure: '10', wall: '01' };
    case 'reduced':
      return { closure: '11', wall: '03' };
    case 'reducedBack':
      return { closure: '11', wall: '01' };
    // a side tuck (40), numbered by the wall its lid hangs on
    case 'sideTuck':
      return { closure: '40', wall: '03' };
    case 'sideTuckBack':
      return { closure: '40', wall: '01' };
    default:
      return null;
  }
}

/** Boards grown off the top of a tray's walls (a gable top's roofs): its top is not open, though `Tray.top` is empty. */
function grownOnTop(d: Design, t: Tray): boolean {
  const walls = new Set(trayRing(d, t).map((r) => r.wall));
  return Object.values(d.connections).some((c) => c.grown && walls.has(c.a.panelId) && c.a.edge === 'e2');
}

/**
 * A carton's ECMA code and whether the public index lists it; null for a tray that is not a carton the grammar names.
 * `d` is the design the tray is in: a gable top (roofs grown off the walls) has no number in the grammar.
 */
export function ecmaCode(t: Tray, d: Design): { code: string; listed: boolean } | null {
  if (t.base !== 'open') return null;
  if (!t.top && grownOnTop(d, t)) return null;
  return ecmaOfEnds(t);
}

/** The code of a carton's ends as a tray records them, with nothing grown off its walls (the words alone can say it). */
export function ecmaOfEnds(t: Pick<Tray, 'top' | 'bottom' | 'hanger' | 'topWall' | 'ends' | 'base'>): { code: string; listed: boolean } | null {
  const b = endOf(t as Tray, 'bottom'), tp = endOf(t as Tray, 'top');
  if (!b || !tp) return null;
  const code = `A${b.closure}.${tp.closure}.${b.wall}.${tp.wall}`;
  return { code, listed: ECMA_LISTED.has(code) };
}

/** The class A code a carton's words say, without building it (L5); null for a gable top or ends the grammar has no number for. */
export function ecmaOfWords(p: Params): string | null {
  if (p.top === 'gable') return null;
  const { hanger, ...ends } = cartonEnds(p);
  return ecmaOfEnds({ base: 'open', ...ends, ...(hanger ? { hanger: { h: 1, hole: hanger } } : {}) })?.code ?? null;
}
