// SHAPES_STUDIO_PLAN.md W2: slices turned by hand. A tilted or rolled slice is recut in its own plane, and its
// crossings get slots along the slanted line where the planes meet, as wide as a sheet met at that angle needs.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { waffleParts } from '../src/waffle/pieces';
import { crossLine, fromLine, toLine } from '../src/waffle/finish';
import { deriveWaffle, famFrames, sliceFrame } from '../src/waffle/derive';
import { kernelNow } from '../src/sculpt/kernel';
import { setAngle, setSliceAngles } from '../src/waffle/ops';
import { MATERIALS } from '../src/model/materials';
import type { Design, WaffleSpec } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
beforeAll(async () => {
  await kernel();
});

/** A box 120 × 120, 80 high, with two slices in each family. */
function box(spec?: Partial<WaffleSpec>): Design {
  const d: Design = { ...createWaffleDesign(PLY), outcome: 'waffle' };
  const a = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 120, d: 120 }, 80));
  const b = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 20, d: 20 }, 20));
  groupShapes(d, [a, b]);
  d.waffle = {
    turn: 0,
    a: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'a1', at: -30 }, { id: 'a2', at: 30 }] },
    b: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'b1', at: -30 }, { id: 'b2', at: 30 }] },
    ...spec,
  };
  return d;
}
const model = (d: Design) => deriveWaffle(kernelNow()!, d)!;
const bad = (d: Design) => waffleParts(d).problems.filter((p) => p.kind === 'split' || p.kind === 'unheld');

describe('W2: the crossing line', () => {
  it('upright and square: x = the other slice’s place, straight up', () => {
    const f = famFrames(0, [0, 0, 0]);
    const X = crossLine(sliceFrame(f.a, 10, 0, 0, 40), sliceFrame(f.b, -20, 0, 0, 40))!;
    expect(X.sin).toBeCloseTo(1);
    expect(X.a.dir[0]).toBeCloseTo(0);
    expect(X.a.dir[1]).toBeCloseTo(1);
    expect(X.a.p0[0]).toBeCloseTo(-20);
    expect(X.b.p0[0]).toBeCloseTo(-10);
  });
  it('the line maps both ways, and the two planes agree on it', () => {
    const f = famFrames(15, [3, 0, -4], 70);
    const A = sliceFrame(f.a, 12, 20, -10, 40), B = sliceFrame(f.b, -8, 0, 25, 40);
    const X = crossLine(A, B)!;
    const ring: [number, number][] = [[1, 2], [5, -7], [-3, 9]];
    const back = fromLine(toLine([ring], X.a)[0], X.a);
    back.forEach((p, i) => (expect(p[0]).toBeCloseTo(ring[i][0]), expect(p[1]).toBeCloseTo(ring[i][1])));
    // a point 30 mm along the line is the same world point from either plane
    const w = (F: typeof A, L: typeof X.a, k: number) => {
      const x = L.p0[0] + L.dir[0] * k, y = L.p0[1] + L.dir[1] * k;
      return F.o.map((o, j) => o + F.s[j] * x + F.u[j] * y);
    };
    // the two lines' p0 are different points of it: compare the direction and that each lies in the other plane
    const pa = w(A, X.a, 30);
    const dot = (p: number[], F: typeof A) => (p[0] - F.o[0]) * F.n[0] + (p[1] - F.o[1]) * F.n[1] + (p[2] - F.o[2]) * F.n[2];
    expect(dot(pa, B)).toBeCloseTo(0);
    expect(dot(w(B, X.b, -12), A)).toBeCloseTo(0);
  });
});

describe('W2: turned slices', () => {
  it('untouched slices: square slots, as wide as before', () => {
    const d = box();
    const r = waffleParts(d), m = model(d);
    expect(r.crossings).toHaveLength(4);
    for (const c of r.crossings) expect(c.ws).toBeCloseTo(m.slot);
    expect(bad(d)).toEqual([]);
  });

  it('a tilted slice is recut in its own plane and still slotted, with slanted slots in its partners', () => {
    const d = box();
    const before = waffleParts(d).parts.find((p) => p.sliceId === 'a1')!;
    setSliceAngles(d, model(d), 'a', 'a1', { tilt: 20 });
    const m = model(d);
    expect(m.slices.find((s) => s.id === 'a1')!.tilt).toBe(20);
    const r = waffleParts(d);
    const after = r.parts.find((p) => p.sliceId === 'a1')!;
    // a box cut on a slant: taller (80 / cos 20°) than the upright section
    const h = (p: typeof after) => p.bbox.y1 - p.bbox.y0;
    expect(h(after)).toBeGreaterThan(h(before) + 3);
    const cs = r.crossings.filter((c) => c.a === 'a1');
    expect(cs).toHaveLength(2);
    for (const c of cs) {
      // in the upright B the line leans by the tilt; in the tilted A it runs straight up its own face
      expect(Math.abs(c.lb.dir[0])).toBeCloseTo(Math.sin((20 * Math.PI) / 180), 3);
      expect(Math.abs(c.la.dir[0])).toBeCloseTo(0, 6);
      // tilted about its own horizontal, A still meets the B slices square: the slot is slanted, not wider
      expect(c.ws).toBeCloseTo(m.slot);
    }
    expect(bad(d)).toEqual([]);
  });

  it('60° between the families: wider slots, t(1 + cos)/sin plus the clearance', () => {
    const d = box();
    setAngle(d, model(d), 60);
    const m = model(d);
    const r = waffleParts(d);
    expect(r.crossings.length).toBeGreaterThan(0);
    const want = (m.t * 1.5) / Math.sin(Math.PI / 3) + (m.slot - m.t);
    for (const c of r.crossings) expect(c.ws).toBeCloseTo(want, 3);
    expect(r.problems.some((p) => p.kind === 'flat')).toBe(false);
    // rolled 15° further: 45°, flagged
    setSliceAngles(d, m, 'a', 'a2', { roll: 15 });
    expect(waffleParts(d).problems.filter((p) => p.kind === 'flat').map((p) => p.kind === 'flat' && p.deg)).toContain(45);
  });

  it('two slices of one family turned into each other are flagged', () => {
    const d = box();
    expect(waffleParts(d).problems.some((p) => p.kind === 'clash')).toBe(false);
    setSliceAngles(d, model(d), 'a', 'a1', { roll: 45 });
    expect(waffleParts(d).problems.some((p) => p.kind === 'clash')).toBe(true);
    // a small lean that stays clear of its neighbour is fine
    setSliceAngles(d, model(d), 'a', 'a1', { roll: 0, tilt: 10 });
    expect(waffleParts(d).problems.some((p) => p.kind === 'clash')).toBe(false);
  });

  it('turns are clamped and stored only when not zero', () => {
    const d = box();
    setSliceAngles(d, model(d), 'b', 'b2', { tilt: 99, roll: -99 });
    expect(d.waffle!.b.slices!.find((s) => s.id === 'b2')).toEqual({ id: 'b2', at: 30, tilt: 60, roll: -45 });
    setSliceAngles(d, model(d), 'b', 'b2', { tilt: 0, roll: 0 });
    expect(d.waffle!.b.slices!.find((s) => s.id === 'b2')).toEqual({ id: 'b2', at: 30 });
  });
});
