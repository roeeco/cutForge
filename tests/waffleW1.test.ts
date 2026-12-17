// SHAPES_STUDIO_PLAN.md W1: slots that hold in production. Two sheets that overlap at an inside corner, where their
// middles miss the solid, still get their slots (*give way*); and the fit test of a waffle is its crossing slots.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { waffleParts } from '../src/waffle/pieces';
import { waffleChecks } from '../src/waffle/checks';
import { acrossSheet, lineIntervals } from '../src/waffle/finish';
import { coupon, fitKinds, fitTestSheet } from '../src/export/fitTest';
import { MATERIALS } from '../src/model/materials';
import { flattenContour } from '../src/geom/vec';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
beforeAll(async () => {
  await kernel();
});

/** An L in plan: x 0–100 by z 0–50, and x 0–50 by z 50–100, 60 high; centred, so its inside corner is at (0, 0). */
function ell(): Design {
  const d: Design = { ...createWaffleDesign(PLY), outcome: 'waffle' };
  const a = addShape(d, primitiveShape('box', { x: 0, z: -25, w: 100, d: 50 }, 60));
  const b = addShape(d, primitiveShape('box', { x: -25, z: 25, w: 50, d: 50 }, 60));
  groupShapes(d, [a, b]);
  return d;
}

describe('W1: give way', () => {
  it('the band across a sheet finds material the middle line misses', () => {
    const sq: [number, number][][] = [[[0, 0], [10, 0], [10, 20], [0, 20]]];
    expect(lineIntervals(sq, 11)).toEqual([]);
    expect(acrossSheet(sq, 11, 3)).toEqual([[0, 20]]);
  });

  it('two slices meeting just past the inside corner of an L: slotted, held, nothing in the way', () => {
    const d = ell();
    // A at z = +0.5 (its section x −50…0), B at x = +0.5 (z −50…0): their line misses the L, their sheets overlap
    d.waffle = { turn: 0, a: { spacing: { by: 'count', n: 1 }, slices: [{ id: 'a1', at: 0.5 }, { id: 'a2', at: -25 }] }, b: { spacing: { by: 'count', n: 1 }, slices: [{ id: 'b1', at: 0.5 }, { id: 'b2', at: -25 }] } };
    const r = waffleParts(d);
    const corner = r.crossings.find((c) => c.a === 'a1' && c.b === 'b1');
    expect(corner, 'the corner crossing').toBeDefined();
    expect(corner!.aParts.length).toBe(1);
    expect(corner!.bParts.length).toBe(1);
    expect(waffleChecks(d, r).map((i) => i.key)).toEqual([]);
  });
});

describe('W1: the fit test of a waffle', () => {
  it('is its crossing slots: a strip slotted from the top and one from the bottom, each slot t + clearance', () => {
    expect(fitKinds({ connections: {}, material: PLY, outcome: 'waffle' })).toEqual(['halflap']);
    for (const c of [0.1, 0.2]) {
      const [top, bottom] = coupon(PLY, 'halflap', c);
      for (const p of [top, bottom]) {
        const pts = flattenContour(p.contours[0].contour, 0.01);
        const xs = [...new Set(pts.map((q) => Math.round(q.x * 1000) / 1000))].sort((a, b) => a - b);
        // the outline's x stops: 0, the slot's two sides, the far end
        expect(xs.length).toBe(4);
        expect(xs[2] - xs[1]).toBeCloseTo(PLY.thickness + c, 9);
      }
    }
    const sheet = fitTestSheet({ connections: {}, material: PLY, outcome: 'waffle' }, (k, c) => `${k} ${c}`);
    expect(sheet.contours.filter((x) => x.op === 'cut')).toHaveLength(6);
  });
});
