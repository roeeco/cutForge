// The folder box with end walls (STANDARD_LIBRARY_PLAN.md L9, the owner's list: FEFCO 0443, 0444; after pacxio's
// `corners: strip` folders): base, back wall and lid in one strip, the front on the base's other edge, full end walls
// hinged on the back wall's ends, wings on the front and the base folded inside them, the lid with dust ears and a tuck,
// hinged on the back (0443) or the front (0444). No glue.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { buildsClean, buildStd } from '../src/standards/build';
import { findEdge, segLength } from '../src/model/edges';
import { recognise } from '../src/templates/catalogue';
import { stdById } from '../src/standards/entries';
import { standardOf } from '../src/standards/name';
import { traitsOf } from '../src/templates/dielines';
import { frontWing } from '../src/templates/structures/folderBox';
import type { Design } from '../src/model/types';
import { closureOf } from '../src/model/closures';

const fb = templateById('folderBox')!;
const at = (id: string) => MATERIALS.find((m) => m.id === id)!;
const made = MATERIALS.filter((m) => fb.canMake!(m));
const make = (p: Record<string, string | number> = {}, m = at('corr-1.6')) => generate(fb, m, { ...defaults(fb), ...p });
const parentOf = (d: Design, id: string) => Object.values(d.connections).find((c) => c.grown && c.b.panelId === id)?.a.panelId;

describe('the folder box', () => {
  for (const hinge of ['back', 'front'])
    for (const s of [{} as Record<string, number>, { width: 220, depth: 60, height: 120 }, { width: 100, depth: 100, height: 40 }, { width: 160, depth: 110, height: 60 }])
      it(`lid on the ${hinge}, ${JSON.stringify(s)}: builds clean on every board it is made of, one piece, no glue`, () => {
        for (const m of made) {
          const d = make({ ...s, hinge }, m);
          expect(buildsClean(d), m.id).toBe(true);
          // (card's sheet is 500 by 300: a bigger net is cut into pieces glued together, as any net too big for it)
          if (m.kind === 'card' && Object.keys(s).length) continue;
          // (a closure is how a lid closes, not a joint: the lid's tuck, the end walls resting on the front)
          expect(Object.values(d.connections).every((c) => (c.grown && c.kind === 'fold') || c.kind === 'closure'), m.id).toBe(true);
          expect(traitsOf(d), m.id).toContain('noGlue');
        }
      });

  it('card and corrugated, not plywood', () => {
    expect(made.map((m) => m.kind).sort()).toEqual(['card', 'corrugated', 'corrugated']);
  });

  it("the end walls hang off the back wall's ends, the lid off the back (0443) or the front (0444)", () => {
    for (const hinge of ['back', 'front']) {
      const d = make({ hinge });
      expect(parentOf(d, 't:end-1')).toBe('t:back');
      expect(parentOf(d, 't:end-2')).toBe('t:back');
      expect(parentOf(d, 't:front')).toBe('t:base');
      expect(parentOf(d, 't:lid')).toBe(`t:${hinge}`);
    }
  });

  it('the base, the front and the lid are a board and a clearance narrower each side than the back, between the end walls', () => {
    const m = at('corr-4'), g = m.thickness + m.clearance;
    for (const hinge of ['back', 'front']) {
      const d = make({ hinge, width: 160, depth: 60, height: 100 }, m);
      const w = (id: string) => segLength(findEdge(d.panels[id], 'e0')!);
      expect(segLength(findEdge(d.panels['t:back'], 'e2')!)).toBeCloseTo(160, 6);
      for (const id of ['t:base', 't:front', 't:lid']) expect(w(id) <= 160 - 2 * g + 1e-6, id).toBe(true);
      // the end walls run from the back wall's inner face to the front's outer face; the lid stops short of the far wall
      expect(d.panels['t:end-1'].h).toBeCloseTo(60 - m.thickness, 6);
      expect(d.panels['t:lid'].h).toBeCloseTo(60 - 2 * m.thickness - m.clearance, 6);
    }
  });

  it('the wings: the base takes the lower half, the front a strip at the front, the lid its ears; a tuck on the lid', () => {
    const d = make({ height: 100, depth: 80 });
    const c = at('corr-1.6').clearance;
    const shapes = (id: string) => (d.panels[id].edgeFlaps ?? []).map((f) => [f.edge, f.shape, Math.round(f.len * 10) / 10]).sort();
    expect(shapes('t:base')).toEqual([['e1', 'dust', Math.round((50 - c) * 10) / 10], ['e3', 'dust', Math.round((50 - c) * 10) / 10]]);
    expect(shapes('t:front')).toEqual([['e1', 'dust', frontWing(80)], ['e3', 'dust', frontWing(80)]]);
    expect(shapes('t:lid').map((x) => x[1])).toEqual(['dust', 'dust']);
    // the lid's tuck is its closure, down inside the other wall; the end walls rest against the front with no lip
    expect(closureOf(d, 't:lid').style).toBe('tuck');
    expect(['t:end-1', 't:end-2'].map((e) => closureOf(d, e).style)).toEqual(['rest', 'rest']);
    expect(frontWing(80)).toBe(20);
    expect(frontWing(200)).toBe(30);
  });

  it('its ids are stable: generated twice, the same', () => {
    expect(Object.keys(make().connections).sort()).toEqual(Object.keys(make().connections).sort());
  });

  it('the catalogue names each, and they are FEFCO 0443 and 0444 in the library, their traits measured', () => {
    expect(recognise(make())?.v.id).toBe('folderBox');
    expect(recognise(make({ hinge: 'front' }))?.v.id).toBe('folderBoxFront');
    for (const code of ['0443', '0444']) {
      const e = stdById(`fefco-${code}`)!;
      const m = at('corr-1.6');
      const d = buildStd(e, m)!;
      expect(buildsClean(d)).toBe(true);
      expect([...traitsOf(d)].sort()).toEqual([...e.traits.corrugated!].sort());
      expect(standardOf({ template: d.template!, material: m })?.code).toBe(`FEFCO ${code}`);
    }
  });
});
