// PLYWOOD_ENGINE_PLAN.md 4d(ii): a rounded box's strip keyed shut in the middle of a straight wall.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { mainTray } from '../src/templates/structures/box';
import { buildPieces } from '../src/model/pieces';
import { flatSeam } from '../src/model/wings';
import { flattenContour } from '../src/geom/vec';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const box = templateById('box')!;
const kinds = (d: Design) => Object.values(d.connections).filter((c) => c.wing).map((c) => c.kind);
const span = (d: Design) => {
  const strip = buildPieces(d).find((p) => p.panels.length > 1)!;
  const xs = flattenContour(strip.contours[0].contour, 1).map((q) => q.x);
  return { strip, len: Math.max(...xs) - Math.min(...xs) };
};

describe('the strip keyed mid-wall (4d(ii))', () => {
  const at = { ...defaults(box), width: 120, depth: 90, height: 50, shape: 'rounded', bendRadius: 30 };

  it('corner is as today; mid-wall bends every corner and keys the strip in the middle of the wall after the closing one', { timeout: 120_000 }, () => {
    const c = generate(box, PLY, at);
    expect(c.trays[mainTray(c)!].seamRun).toBeUndefined();
    expect(kinds(c).filter((k) => k === 'key')).toHaveLength(1);
    const f = generate(box, PLY, { ...at, seamRun: 'flat' });
    expect(validate(f).map((i) => i.key)).toEqual([]);
    expect(kinds(f).every((k) => k === 'fold')).toBe(true);
    const seam = flatSeam(f, f.trays[mainTray(f)!])!;
    expect(seam).toBeTruthy();
    // one strip as before, laid out from the keyed wall, about as long (the key on its end, not on a band's)
    expect(buildPieces(f)).toHaveLength(buildPieces(c).length);
    const a = span(c), b = span(f);
    expect(b.strip.panels[0].panelId).toBe(seam.wall);
    expect(Math.abs(b.len - a.len)).toBeLessThan(2 * 3 + 1);
    expect(box.params.find((x) => x.key === 'seamRun')!.allowed!('flat', at, PLY)).toBe(true);
  });

  it('only on a rounded box of plywood', () => {
    const w = box.params.find((x) => x.key === 'seamRun')!;
    expect(w.when!({ ...at, shape: 'rect' }, PLY)).toBe(false);
    expect(w.when!(at, MATERIALS.find((m) => m.kind === 'card')!)).toBe(false);
  });
});
