// PLYWOOD_ENGINE_PLAN.md G3: a base plate's corners (square as before, rounded, cut off) and a field engraved on a lid's
// top. Both off by default: the box builds as before (tests/fingerprints).
import { describe, expect, it } from 'vitest';
import { materialById } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { lidFieldOf } from '../src/templates/structures/box';
import { plateCorners } from '../src/model/ops';
import type { MaterialProfile } from '../src/model/types';
import type { Params, TemplateDef } from '../src/templates/types';

const PLY = materialById('ply-3')!;
const allowedNow = (t: TemplateDef, m: MaterialProfile, p: Params, key: string, v: string) => {
  const def = t.params.find((x) => x.key === key)!;
  return def.allowed ? def.allowed(v, p, m) : true;
};
const box = templateById('box')!;
const build = (over: Record<string, string | number>) => generate(box, PLY, { ...defaults(box), width: 120, depth: 90, height: 50, ...over });
const plate = (d: ReturnType<typeof build>) => d.order.map((id) => d.panels[id]).find((P) => P.place?.pose === 'flat' && P.sketch.kind === 'poly' && P.w > 120)!;

describe('base plate corners (G3)', () => {
  it('square is the plate as before; rounded keeps four corners, each round about the box corner', () => {
    const sq = build({ overhang: 'plate' });
    const rd = build({ overhang: 'plate', plateCorner: 'round' });
    expect(validate(rd)).toEqual([]);
    const P = plate(rd);
    expect(P.sketch.kind === 'poly' && P.sketch.pts.every((q) => q.curve === 'round' && q.r === 6)).toBe(true);
    const S = plate(sq).sketch;
    expect(S.kind === 'poly' && S.pts.some((q) => q.curve)).toBe(false);
  });

  it('cut off: eight corners, each cut 6 mm along its edges, clean', () => {
    const d = build({ overhang: 'plate', plateCorner: 'chamfer' });
    expect(validate(d)).toEqual([]);
    const P = plate(d);
    expect(P.sketch.kind === 'poly' && P.sketch.pts.length).toBe(8);
  });

  it('plateCorners leaves a square outline as it is, and cuts no edge by more than a third', () => {
    const sq = [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 100 }, { x: 0, y: 100 }];
    expect(plateCorners(sq, 6, 'square')).toBe(sq);
    const c = plateCorners(sq, 6, 'chamfer');
    expect(c[1]).toEqual({ x: 4, y: 0 });
  });
});

describe('a field engraved on the lid (G3)', () => {
  for (const lid of ['liftoff', 'pins', 'closed']) {
    it(`on a lid that ${lid}: one rounded field inside the top, nothing else changed`, { timeout: 60_000 }, () => {
      const plain = build({ lid });
      const d = build({ lid, lidField: 'field' });
      expect(validate(d)).toEqual([]);
      const id = lidFieldOf(d)!;
      expect(id).toBeTruthy();
      const P = d.panels[id];
      const f = P.details.find((x) => x.op === 'engrave')!;
      expect(f.shape).toBe('roundrect');
      expect(f.w).toBeLessThan(P.w - 19);
      expect(d.order.length).toBe(plain.order.length);
      expect(lidFieldOf(plain)).toBeNull();
    });
  }

  it('offered on plywood with a lid, not without one, not on card', { timeout: 120_000 }, () => {
    expect(allowedNow(box, PLY, { ...defaults(box), lid: 'pins' }, 'lidField', 'field')).toBe(true);
    expect(allowedNow(box, PLY, { ...defaults(box), lid: 'none' }, 'lidField', 'field')).toBe(false);
    expect(allowedNow(box, materialById('card-0.5')!, { ...defaults(box), lid: 'liftoff' }, 'lidField', 'field')).toBe(false);
  });
});
