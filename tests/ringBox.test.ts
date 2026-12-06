// STANDARD_LIBRARY_PLAN.md L11: the hexagonal ring box. A row of three walls folded up off a hexagonal base, a belt of
// three more standing on the base's far edges and glued to it and to the row's ends, and a lid hinged on the row's
// middle wall, smaller than the base by a board and a clearance, resting on the walls and tucked in by three flaps.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { buildsClean, buildStd } from '../src/standards/build';
import { findEdge, panelEdges, segLength } from '../src/model/edges';
import { closureCovers, REST } from '../src/model/closures';
import { edgeJoined } from '../src/model/edgeFeatures';
import { lipMax, sideMin } from '../src/templates/structures/ringBox';
import { recognise } from '../src/templates/catalogue';
import { STD_ENTRIES } from '../src/standards/entries';
import { traitsOf } from '../src/templates/dielines';
import type { Design } from '../src/model/types';

const ring = templateById('ringBox')!;
const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const made = MATERIALS.filter((m) => ring.canMake!(m));
const make = (p: Record<string, string | number> = {}, m = mat('card-0.5')) => generate(ring, m, { ...defaults(ring), ...p });
const conns = (d: Design, id: string) => Object.values(d.connections).filter((c) => c.a.panelId === id || c.b.panelId === id);

describe('the hexagonal ring box', () => {
  for (const s of [{} as Record<string, number>, { side: 33, height: 20, lip: 6 }, { side: 60, height: 20, lip: 9 }, { side: 120, height: 120, lip: 30 }])
    it(`builds clean on every material it is made of: ${JSON.stringify(s)}`, () => {
      for (const m of made) expect(buildsClean(make(s, m)), m.id).toBe(true);
    });

  it('the smallest side each board makes builds clean, and one less is refused, saying why', () => {
    for (const m of made)
      for (const height of [15, 30, 80]) {
        const s = sideMin(m);
        expect(buildsClean(make({ side: s, height, lip: 4 }, m)), `${m.id} ${s} ${height}`).toBe(true);
        if (s > 20) expect(ring.accepts!(m, { ...defaults(ring), side: s - 1, height, lip: 4 })).toBe('sen.why.ringSide');
      }
    expect(ring.limits!(mat('corr-4'), defaults(ring)).side.min).toBe(sideMin(mat('corr-4')));
  });

  it('card and corrugated, not plywood', () => {
    expect(made.map((m) => m.kind).sort()).toEqual(['card', 'corrugated', 'corrugated']);
  });

  it('eight boards: the base, six walls of the side asked, and the lid', () => {
    const d = make({ side: 40, height: 30 });
    expect(Object.keys(d.panels).length).toBe(8);
    const base = d.panels['t:base'];
    for (const e of panelEdges(base)) expect(segLength(e)).toBeCloseTo(40, 6);
    for (const w of ['back', 'front']) expect(segLength(findEdge(d.panels[`t:${w}`], 'e0')!)).toBeCloseTo(40, 6);
    // (the side walls grow off the row's ends: their hinge is as tall as the box, their length the side less the corner's mitre)
    for (const w of ['back', 'front']) expect(d.panels[`t:${w}`].h).toBeCloseTo(30, 6);
    for (const w of ['wall1', 'wall2', 'wall4', 'wall5']) {
      expect(segLength(findEdge(d.panels[`t:${w}`], 'e0')!)).toBeCloseTo(30, 6);
      expect(d.panels[`t:${w}`].h).toBeCloseTo(40 - 1 / Math.sqrt(3), 6);
    }
  });

  it('the belt carries the glue flaps at its corners; the row ends clean', () => {
    const d = make();
    for (const w of ['wall1', 'wall5']) {
      const glued = conns(d, `t:${w}`).filter((c) => !c.grown && c.kind === 'glue' && c.b.panelId !== 't:base' && c.a.panelId !== 't:base');
      expect(glued.length, w).toBe(1);
      expect(['t:wall2', 't:wall4']).toContain(glued[0].a.panelId);
    }
  });

  it('the lid rests on the five walls it does not hinge on, with no joint, and three tuck flaps hold it', () => {
    const d = make();
    const lid = d.panels['t:lid'];
    const own = conns(d, 't:lid');
    expect(own.filter((c) => c.grown).length).toBe(1);
    const rest = own.find((c) => c.kind === 'closure')!;
    expect(rest.id).toBe(REST + 't:lid');
    expect([...rest.covers!].sort()).toEqual(['t:front', 't:wall1', 't:wall2', 't:wall4', 't:wall5']);
    expect(own.length).toBe(2);
    expect(closureCovers(d).has('t:front|t:lid')).toBe(true);
    expect(lid.edgeFlaps!.map((f) => [f.edge, f.shape, f.len]).sort()).toEqual([['e2', 'tuck', 10], ['e3', 'tuck', 10], ['i1', 'tuck', 10]]);
  });

  it('the lid is smaller than the base by a board and a clearance on its five free sides', () => {
    for (const id of ['card-0.5', 'corr-1.6']) {
      const m = mat(id);
      const d = make({ side: 40 }, m);
      const g = m.thickness + m.clearance;
      // across its flats, from the hinge to the far edge: the base's less g
      expect(d.panels['t:lid'].h).toBeCloseTo(Math.sqrt(3) * 40 - g, 6);
      expect(segLength(findEdge(d.panels['t:lid'], 'e2')!)).toBeCloseTo(40 - (2 * g) / Math.sqrt(3), 6);
    }
  });

  it("its flaps are no deeper than a third of the side and half the height, and say why", () => {
    expect(lipMax(60, 30)).toBeLessThan(15);
    expect(lipMax(30, 60)).toBeLessThan(10);
    const p = { ...defaults(ring), side: 30, height: 20 };
    expect(ring.limits!(mat('card-0.5'), p).lip.max).toBeCloseTo(lipMax(30, 20), 6);
    expect(ring.limits!(mat('card-0.5'), p).lip.why).toBe('sen.why.ringLip');
    expect(ring.accepts!(mat('card-0.5'), { ...p, lip: 10 })).toBe('sen.why.ringLip');
    expect(ring.accepts!(mat('card-0.5'), { ...p, lip: 8 })).toBeNull();
  });

  it('its ids are stable: generated twice, the same', () => {
    expect(Object.keys(make().connections).sort()).toEqual(Object.keys(make().connections).sort());
  });

  it('the catalogue names it, and it is in the library, its traits measured', () => {
    expect(recognise(make())?.v.id).toBe('ringBox');
    const e = STD_ENTRIES.find((x) => x.id === 'ringBox')!;
    expect(e.kinds.sort()).toEqual(['card', 'corrugated']);
    for (const k of e.kinds) {
      const m = MATERIALS.find((x) => x.kind === k && ring.canMake!(x))!;
      const d = buildStd(e, m)!;
      expect(buildsClean(d), m.id).toBe(true);
      expect([...traitsOf(d)].sort()).toEqual([...e.traits[k]!].sort());
    }
  });
});

describe('the ring box cut', () => {
  it("cuts all three of the lid's tuck flaps: the resting closure joins none of their edges", () => {
    const d = make();
    for (const e of ['i1', 'e2', 'e3']) expect(edgeJoined(d, d.panels['t:lid'], e), e).toBe(false);
  });
});
