// PACXIO_PORT_PLAN.md §3.3.4: the roll-end mailer's body (pacxio's `fefco_0427`): side walls folded over at the top,
// their inner layer locked into the base with lugs, the front's and back's ears held between the layers, no glue.
import '../src/templates/registry';
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { earDepth, lugSlot } from '../src/model/cartonRules';
import { allFoldOvers, heldBy } from '../src/model/foldover';
import { hasRollEnds, rollSides, setRollEnds } from '../src/model/rollEnd';
import { findEdge, segInward } from '../src/model/edges';
import { pieceCopies } from '../src/model/pack';
import { annotations } from '../src/export/annotate';
import { buildPieces } from '../src/model/pieces';

const [CARD, CORR16] = MATERIALS;
const box = templateById('box')!;

describe("pacxio's roll-end sizes", () => {
  it('ears 0.4 of the inside width, at least 15, at most half of it less 2', () => {
    expect(earDepth(110)).toBeCloseTo(44);
    expect(earDepth(50)).toBeCloseTo(20);
    expect(earDepth(30)).toBeCloseTo(13);
    expect(earDepth(200)).toBeCloseTo(80);
  });
  it('a lug slot max(5, t + 2) across on corrugated (at least 1.75t), max(1, 2t + 0.5) on card', () => {
    expect(lugSlot('corrugated', 1.6)).toBe(5);
    expect(lugSlot('corrugated', 4)).toBeCloseTo(7);
    expect(lugSlot('card', 0.5)).toBeCloseTo(1.5);
  });
});

describe('rolled side walls', () => {
  for (const m of [CORR16, CARD])
    it(`on ${m.id}: ears on the front and back held in the side walls' pockets, lugs through wide slots, clean`, () => {
      const d = generate(box, m, { ...defaults(box), lid: 'hinged', width: 160, depth: 110, height: 45 });
      const tray = Object.keys(d.trays)[0];
      expect(hasRollEnds(d, tray)).toBe(false);
      expect(setRollEnds(d, tray)).toBe(true);
      expect(hasRollEnds(d, tray)).toBe(true);
      const sides = rollSides(d, tray)!;
      const corners = Object.values(d.connections).filter((c) => !c.grown && c.trayId === tray);
      expect(corners.length).toBe(4);
      for (const c of corners) {
        expect(c.kind).toBe('glue');
        // the front or the back carries it, onto a side wall, whose double wall holds it
        expect(sides).toContain(c.b.panelId);
        expect(heldBy(d, c)).toBe(c.b.panelId);
        expect(c.flap).toBeCloseTo(earDepth(d.panels[c.b.panelId].w - 2 * m.thickness), 0);
      }
      // the lock tabs' slots in the base, pacxio's lug slot across
      const base = d.panels[d.trays[tray].baseId];
      for (const fo of allFoldOvers(d)) {
        const pc = Object.values(d.connections).find((c) => c.grown && c.b.panelId === fo.panelId)!;
        const e = findEdge(base, pc.a.edge)!, bi = segInward(e);
        for (const h of fo.g.holes.filter((x) => x.panelId === base.id)) {
          const a = h.poly.map((q) => (q.x - e.a.x) * bi.x + (q.y - e.a.y) * bi.y);
          expect(Math.max(...a) - Math.min(...a)).toBeGreaterThanOrEqual(lugSlot(m.kind, m.thickness) - 1e-6);
        }
      }
      expect(validate(d).map((i) => i.key)).toEqual([]);
      // the word "glue" on the cut plan only on flaps that are glued (on card the back's seam to the base, two pieces): the ears need none
      const glued = Object.values(d.connections).filter((c) => c.kind === 'glue' && !heldBy(d, c)).reduce((n, c) => n + (c.geom?.adds.length ?? 0), 0);
      expect(pieceCopies(d).reduce((n, c) => n + annotations(d, c, (id) => id).filter((a) => a.kind === 'glue').length, 0)).toBe(glued);
      if (m.kind === 'corrugated') expect(glued).toBe(0);
      expect(buildPieces(d).length).toBeGreaterThanOrEqual(1);
    });

  it('a flap is held only by a fold-over locked with tabs, down to the base', () => {
    const d = generate(box, CORR16, { ...defaults(box), lid: 'hinged' });
    const tray = Object.keys(d.trays)[0];
    setRollEnds(d, tray);
    const c = Object.values(d.connections).find((x) => !x.grown && x.trayId === tray)!;
    const S = d.panels[c.b.panelId];
    S.foldOvers![0].lock = 'glue';
    expect(heldBy(d, c)).toBe(null);
  });
});
