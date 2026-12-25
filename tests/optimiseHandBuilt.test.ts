// A box raised wall by wall on the stage, as the app does it (`src/views/ghost.ts`): each wall says it was made by hand
// (`Connection.slant`, the angled joints of 25 December 2026). *Optimise* reads it like any box.
import { describe, expect, it } from 'vitest';
import { autoConnect, growPanel, addRootPanel, createDesign, setConnection, solve } from '../src/model/ops';
import { dielineIn } from '../src/templates/optimise';
import { CUSTOM_MATERIALS } from './customPackages';
import { loadFonts } from './fuzz/gen';
import type { Design, MaterialProfile } from '../src/model/types';

loadFonts();
const raised = (m: MaterialProfile, slant: boolean): Design => {
  const d = createDesign(m), base = addRootPanel(d, 0, 0, 120, 90);
  for (const e of [0, 1, 2, 3]) growPanel(d, base, e, { height: 60, angle: 90, dir: 'up', kind: 'fold', ...(slant ? { slant: true } : {}) });
  autoConnect(d);
  solve(d);
  return d;
};
const seen = (d: Design, form: 'strip' | 'net') => {
  const x = dielineIn(d, form);
  return x.ok ? [x.next.pieces, x.next.glue, Math.round(x.next.board)] : x.reason;
};

describe('Optimise on a box raised by hand', () => {
  for (const m of CUSTOM_MATERIALS) {
    it(`takes the same dielines as one that is not marked so: ${m.id}`, () => {
      const by = raised(m, true);
      for (const form of ['strip', 'net'] as const) expect(seen(by, form), form).toEqual(seen(raised(m, false), form));
      const s = dielineIn(by, 'strip');
      expect(s.ok && s.next.pieces, 'one piece').toBe(1);
    });
    it(`and with one glue flap kept regular, or a wall turned and set upright again: ${m.id}`, () => {
      const was = seen(raised(m, false), 'strip');
      const one = raised(m, true);
      setConnection(one, Object.values(one.connections).find((c) => c.kind === 'glue')!.id, { flapSquare: false });
      solve(one);
      expect(seen(one, 'strip')).toEqual(was);
      const back = raised(m, true), foot = Object.values(back.connections).find((c) => c.grown)!.id;
      for (const angle of [80, 90]) setConnection(back, foot, { angle, slant: true }), solve(back);
      expect(seen(back, 'strip')).toEqual(was);
    });
  }
});
