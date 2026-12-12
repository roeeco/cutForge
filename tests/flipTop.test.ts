// PLYWOOD_ENGINE_PLAN.md 6b (a sloped split on the integrated hinge) and 6e (the flip-top box).
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { recordOf } from '../src/templates/records';
import { buildPieces } from '../src/model/pieces';
import { flattenContour } from '../src/geom/vec';
import { chestFrame, splitLine } from '../src/model/chestHinge';
import { mainTray } from '../src/templates/structures/box';
import { trayRing } from '../src/model/cartons';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const box = templateById('box')!;
const flip = templateById('flipTop')!;
const tall = (d: Design, id: string) => {
  const p = buildPieces(d).find((q) => q.panels.some((x) => x.panelId === id))!;
  const ys = flattenContour(p.contours[0].contour, 1).map((q) => q.y), xs = flattenContour(p.contours[0].contour, 1).map((q) => q.x);
  return Math.min(Math.max(...ys) - Math.min(...ys), Math.max(...xs) - Math.min(...xs));
};

describe('the sloped split (6b) and the flip-top box (6e)', () => {
  const at = { ...defaults(box), width: 160, depth: 110, height: 80, lid: 'chest' };

  it('level is as today; falling 20 mm cuts the box\'s front down and grows the lid\'s, clean', { timeout: 120_000 }, () => {
    const lvl = generate(box, PLY, at);
    const lid0 = Object.values(lvl.trays).find((x) => x.lidOf)!;
    expect(lid0.chest!.split).toBeUndefined();
    const d = generate(box, PLY, { ...at, splitDrop: 20 });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    const lid = Object.values(d.trays).find((x) => x.lidOf)!;
    expect(splitLine(d, lid)).toBeTruthy();
    const F0 = chestFrame(lvl, mainTray(lvl)!)!, F = chestFrame(d, mainTray(d)!)!;
    const lf = (x: Design, l: typeof lid) => trayRing(x, l).find((r) => r.edge === 'e0')!.wall;
    expect(tall(lvl, F0.box.front.id) - tall(d, F.box.front.id)).toBeCloseTo(20, 1);
    // the lid's front 20 taller, and its tongue
    expect(tall(d, lf(d, lid)) - tall(lvl, lf(lvl, lid0))).toBeCloseTo(20 + 3, 1);
    for (const v of [10, 30]) expect(box.params.find((x) => x.key === 'splitDrop')!.allowed!(v, at, PLY)).toBe(true);
    expect(box.params.find((x) => x.key === 'splitDrop')!.when!({ ...at, lid: 'pins' }, PLY)).toBe(false);
  });

  it('6e: the flip-top box builds clean, its lid on the sloped line, a plate with a hole inside', { timeout: 120_000 }, () => {
    const d = generate(flip, PLY, defaults(flip));
    expect(flip.accepts!(PLY, defaults(flip))).toBeNull();
    expect(validate(d).map((i) => i.key)).toEqual([]);
    expect(Object.keys(d.panels)).toHaveLength(13);
    expect(recordOf(d)).toMatchObject({ body: 'cross', lid: 'hinged', chest: true, plate: true });
    const plate = d.panels['t:plate'];
    expect(plate.details.filter((x) => x.op === 'cut' && x.shape === 'circle')).toHaveLength(1);
  });
});
