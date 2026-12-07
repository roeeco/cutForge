// The owner's list (STANDARD_LIBRARY_PLAN.md, FEFCO 0873; after pacxio's `corner_side: out`): a tray's glued corner
// flaps on the other walls' outside. The carrying wall runs on to the other's outer face, the other is cut back to the
// carrier's inner face, and the flap wraps round the corner onto it.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseStructure, listOf } from '../src/sentence/resolve';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { boxSize } from '../src/model/boxSize';
import { checkDesign } from '../src/model/check';
import { standardOf } from '../src/standards/name';
import { FACE } from '../src/model/edges';
import type { Design } from '../src/model/types';

const box = templateById('tray')!;
const blocking = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);
const params = (m: (typeof MATERIALS)[number], over: Record<string, string | number> = {}) => ({ ...chooseStructure(box, m, defaults(box)).params, lid: 'none', width: 200, depth: 120, height: 70, ...over });
const corners = (d: Design) => Object.values(d.connections).filter((c) => !c.grown && c.kind === 'glue' && c.b.edge !== FACE && c.trayId);

describe('corner flaps glued outside', () => {
  for (const m of MATERIALS.filter((x) => x.kind === 'card' || x.kind === 'corrugated'))
    for (const on of ['long', 'end'])
      it(`on the ${on} walls, ${m.id}: clean, the same outside size, each flap on the other face`, () => {
        const pin = params(m, { flapsOn: on, flapSide: 'in' }), pout = params(m, { flapsOn: on, flapSide: 'out' });
        expect(listOf(box, m, pout, 'flapSide')).toEqual(['in', 'out']);
        const din = generate(box, m, pin), dout = generate(box, m, pout);
        expect(blocking(dout)).toEqual([]);
        const tr = Object.keys(dout.trays!)[0];
        const a = boxSize(din, tr, 'outside')!, b = boxSize(dout, tr, 'outside')!;
        expect([b.w, b.d, b.h].map((x) => Math.round(x * 100) / 100)).toEqual([a.w, a.d, a.h].map((x) => Math.round(x * 100) / 100));
        const ci = corners(din), co = corners(dout);
        expect(co.length).toBe(4);
        expect(co.every((c) => c.flapOut)).toBe(true);
        for (const c of co) {
          const i = ci.find((x) => x.a.panelId === c.a.panelId && x.b.panelId === c.b.panelId)!;
          const fi = i.geom!.flaps3d[0], fo = c.geom!.flaps3d[0];
          // inside on one face of the receiver, outside on the other
          expect(fi.panelId).toBe(fo.panelId);
          expect(Math.sign(fo.z0 + fo.z1 - dout.material.thickness)).toBe(-Math.sign(fi.z0 + fi.z1 - din.material.thickness));
          // the receiver cut back at that corner
          expect((c.geom!.edges ?? []).some((e) => e.panelId === fo.panelId)).toBe(true);
        }
      });

  it('is FEFCO 0873, the inside version 0802; a stored flapOut that is not true is dropped', () => {
    const m = MATERIALS[1];
    const words = { display: 'low', flapsOn: 'end', backWall: 'double' };
    expect(standardOf(generate(box, m, params(m, { ...words, flapSide: 'out' })))?.code).toBe('FEFCO 0873');
    expect(standardOf(generate(box, m, params(m, words)))?.code).toBe('FEFCO 0802');
    const d = structuredClone(generate(box, m, params(m, { flapsOn: 'end', flapSide: 'out' })));
    const c = corners(d)[0] as unknown as Record<string, unknown>;
    c.flapOut = 'yes';
    for (const x of Object.values(d.connections)) delete x.geom;
    checkDesign(d);
    expect('flapOut' in c).toBe(false);
  });
});

describe('the display box with dividers', () => {
  it('is FEFCO 0854: the low front and a grid of three by two, on corrugated', () => {
    const m = MATERIALS[1];
    const d = generate(box, m, params(m, { display: 'low', spacesBy: 'count', nx: 3, ny: 2, height: 80 }));
    expect(blocking(d)).toEqual([]);
    expect(standardOf(d)?.code).toBe('FEFCO 0854');
  });
});

describe('a lift-off lid and its box, both with the flaps outside', () => {
  const full = templateById('box')!;
  for (const m of MATERIALS.filter((x) => x.kind === 'card' || x.kind === 'corrugated'))
    it(`${m.id}: clean, flaps outside on both trays, the lid's inside clear of the box and its flaps`, () => {
      const p = { ...chooseStructure(full, m, defaults(full)).params, lid: 'liftoff', flapsOn: 'long', flapSide: 'out' };
      expect(listOf(full, m, p, 'flapSide')).toEqual(['in', 'out']);
      const d = generate(full, m, p);
      expect(blocking(d)).toEqual([]);
      const [a, b] = Object.keys(d.trays!);
      for (const t of [a, b]) expect(corners(d).filter((c) => c.trayId === t && c.flapOut).length).toBe(4);
      const t = m.thickness, box = boxSize(d, a, 'outside')!, lid = boxSize(d, b, 'inside')!;
      expect(lid.w).toBeGreaterThan(box.w + 2 * t);
      expect(lid.d).toBeGreaterThan(box.d + 2 * t);
      if (m.kind === 'corrugated') expect(standardOf(d)?.code).toBe('FEFCO 0307');
    });
});
