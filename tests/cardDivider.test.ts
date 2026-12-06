// PACXIO_PORT_PLAN.md §3.7: pacxio's divider (a card divider kit) is the grid insert on card and corrugated: two sets
// of strips crossing in half-height slots, one set slotted from the top, the other from the bottom.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { recognise } from '../src/templates/catalogue';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import type { Design } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const GRID = templateById('gridInsert')!;
const clean = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);

describe('the card divider kit (pacxio’s divider): the grid insert on card and corrugated', () => {
  it('offered on card and on corrugated of any thickness, as on plywood', () => {
    for (const id of ['card-0.5', 'corr-1.6', 'corr-4', 'ply-3']) expect(GRID.canMake!(mat(id)), id).toBe(true);
    expect(GRID.materials).toEqual(expect.arrayContaining(['card', 'corrugated', 'plywood']));
  });

  // plywood too: the strips across stood a board too far forward before, the front spaces a board short
  for (const id of ['card-0.5', 'corr-1.6', 'ply-3'])
    it(`on ${id}: strips crossing in half-height slots, the board and its clearance wide, the spaces equal`, () => {
      const m = mat(id), t = m.thickness;
      const p = { ...defaults(GRID), width: 150, depth: 100, height: 40, nx: 4, ny: 3 };
      const d = generate(GRID, m, p);
      expect(clean(d)).toEqual([]);
      expect(recognise(d)?.v.id).toBe('gridInsert');
      // nx − 1 strips running front to back, ny − 1 across
      const across = d.order.filter((x) => x.includes('across-')), rows = d.order.filter((x) => x.includes('row-'));
      expect(across).toHaveLength(3);
      expect(rows).toHaveLength(2);
      for (const x of across) expect([d.panels[x].w, d.panels[x].h]).toEqual([100, 40]);
      for (const x of rows) expect([d.panels[x].w, d.panels[x].h]).toEqual([150, 40]);
      const laps = Object.values(d.connections).filter((c) => c.kind === 'halflap');
      expect(laps).toHaveLength(3 * 2);
      // each strip's slots, along it from its first end
      const slots = new Map<string, { at: number; w: number; depth: number; edge: string }[]>();
      for (const c of laps)
        for (const e of c.geom!.edges)
          for (const n of e.notches) {
            const P = d.panels[e.panelId], mid = (n.s0 + n.s1) / 2;
            const at = e.edge === 'e2' ? P.w - mid : mid;
            slots.set(e.panelId, [...(slots.get(e.panelId) ?? []), { at, w: n.s1 - n.s0, depth: n.depth, edge: e.edge }]);
          }
      const fromTop = (x: string) => slots.get(x)!.every((s) => s.edge === 'e2');
      const fromBottom = (x: string) => slots.get(x)!.every((s) => s.edge === 'e0');
      // one set slotted from the top, the other from the bottom
      expect(across.every(fromTop) && rows.every(fromBottom) || across.every(fromBottom) && rows.every(fromTop)).toBe(true);
      for (const [x, ss] of slots) {
        const L = d.panels[x].w, n = x.includes('across-') ? 3 : 4;
        expect(ss).toHaveLength(n - 1);
        for (const s of ss) {
          expect(s.w).toBeCloseTo(t + m.clearance, 9);
          expect(s.depth).toBeCloseTo(20, 9);
        }
        // equal spaces between the strips: a pitch of (L + t) / n
        const at = ss.map((s) => s.at).sort((a, b) => a - b);
        at.forEach((a, k) => expect(a).toBeCloseTo((k + 1) * ((L + t) / n) - t / 2, 6));
      }
    });
});
