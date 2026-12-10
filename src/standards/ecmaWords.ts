// ECMA class A codes as a carton's words (STANDARD_LIBRARY_PLAN.md L5): the grammar `A{bottom}.{top}.{bottom wall}.
// {top wall}` read back into the words that build it, for the closures the engine's flaps make (01 open, 20 a tuck,
// 21 a tuck with a hanger, 55 a snap-lock, 60 an auto-lock; L6: 10 four flaps overlapping, 11 reduced flaps, 40 a side
// tuck). Walls: 01
// the back (beside the glue seam), 03 the front.
// `ecmaOfWords` (`ecma.ts`) is the way back. Types only: the entries read it without loading the templates.
import type { Params } from '../templates/types';

const WALL = { '01': 'back', '03': 'front' } as const;

/** The carton's words for a class A code, or null when it is not one (or is the sleeve, open at both ends). */
export function ecmaWords(code: string): Params | null {
  const m = /^(?:ECMA )?A(\d\d)\.(\d\d)\.(\d\d)\.(\d\d)$/.exec(code);
  if (!m) return null;
  const [, b, t, bw, tw] = m;
  const p: Params = {};
  // the top
  if (t === '01') {
    if (tw !== '00') return null;
    p.top = 'open';
  } else if (t === '10' || t === '11' || t === '40') {
    // L6: flaps overlapping or reduced, the back's outside unless the front's; a side tuck's lid off the back or front
    const at = WALL[tw as keyof typeof WALL];
    if (!at) return null;
    p.top = t === '10' ? 'fullLong' : t === '11' ? 'reduced' : 'sideTuck';
    if (at === 'front') p.topFrom = 'front';
  } else if (t === '20' || t === '21') {
    const at = WALL[tw as keyof typeof WALL];
    if (!at) return null;
    p.top = 'tuck';
    if (t === '21') p.hanger = 'euro';
    if (at === 'front') p.topFrom = 'front';
  } else return null;
  // the bottom
  if (b === '01' || b === '60') {
    if (bw !== '00') return null;
    p.bottom = b === '01' ? 'open' : 'crash';
    if (b === '01' && t === '01') return null; // open at both ends: the sleeve
  } else if (b === '10' || b === '11' || b === '40') {
    const at = WALL[bw as keyof typeof WALL];
    if (!at) return null;
    p.bottom = b === '10' ? 'fullLong' : b === '11' ? 'reduced' : 'sideTuck';
    if (at === 'back') p.bottomFrom = 'back';
  } else if (b === '20' || b === '55') {
    const at = WALL[bw as keyof typeof WALL];
    if (!at) return null;
    p.bottom = b === '20' ? 'tuck' : 'snap';
    if (b === '20' && p.top === 'tuck') {
      // both ends tuck: the bottom said against the lid's wall (the top's wall, or the other under a hanger)
      const lidAt = (p.topFrom === 'front') !== !!p.hanger ? 'front' : 'back';
      p.tuckFrom = at === lidAt ? 'same' : 'opposite';
    } else if (at === 'back') p.bottomFrom = 'back';
  } else return null;
  return p;
}

