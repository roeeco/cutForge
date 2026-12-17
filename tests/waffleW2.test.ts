// SHAPES_STUDIO_PLAN.md W2: slices turned by hand. A tilted or rolled slice is recut in its own plane, and its
// crossings get slots along the slanted line where the planes meet, as wide as a sheet met at that angle needs.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { waffleParts } from '../src/waffle/pieces';
import { crossLine, fromLine, toLine } from '../src/waffle/finish';
import { deriveWaffle, famFrames, sliceFrame } from '../src/waffle/derive';
import { kernelNow } from '../src/sculpt/kernel';
import { setAngle, setBase, setPartnerLines, setRatio, setSliceAngles, setWindows } from '../src/waffle/ops';
import { waffleResult } from '../src/waffle/pieces';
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
    // one distance along the line is one world point, from either plane (the shared stretch is measured in it)
    for (const k of [-12, 0, 30]) {
      const pa = w(A, X.a, k), pb = w(B, X.b, k);
      pa.forEach((v, j) => expect(v).toBeCloseTo(pb[j], 6));
    }
    // and it lies in both planes, at height 0 where the distance is 0
    const dot = (p: number[], F: typeof A) => (p[0] - F.o[0]) * F.n[0] + (p[1] - F.o[1]) * F.n[1] + (p[2] - F.o[2]) * F.n[2];
    expect(dot(w(A, X.a, 30), B)).toBeCloseTo(0);
    expect(w(A, X.a, 0)[1]).toBeCloseTo(0);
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

const area = (polys: [number, number][][]) =>
  polys.reduce((a, r) => a + r.reduce((s, [x, y], i) => s + (x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y), 0) / 2, 0);

describe('W2: windows, slot ratio, partner lines, rim', () => {
  it('ring slices: one hole each, no part split, every slot still in material', () => {
    const d = box();
    const solid = waffleParts(d).parts;
    setWindows(d, model(d), { style: 'ring', wall: 10 });
    const r = waffleParts(d);
    expect(bad(d)).toEqual([]);
    for (const p of r.parts) {
      const was = solid.find((q) => q.key === p.key)!;
      expect(p.polys.length).toBeGreaterThan(was.polys.length);
      expect(area(p.polys)).toBeLessThan(area(was.polys) * 0.6);
    }
    // the slots are where they were (the same crossings and split heights)
    expect(r.crossings.map((c) => c.m)).toEqual(waffleParts(box()).crossings.map((c) => c.m));
  });

  it('a hexagon pattern: many whole windows, kept off the edge', () => {
    const d = box();
    setWindows(d, model(d), { style: 'hexagon', wall: 6, size: 10 });
    const r = waffleParts(d);
    expect(bad(d)).toEqual([]);
    const p = r.parts[0];
    expect(p.polys.length).toBeGreaterThan(10);
    // every window is a hexagon of the size asked (6 corners), well inside
    const wins = p.polys.slice(1).filter((h) => h.length === 6);
    expect(wins.length).toBeGreaterThan(5);
    for (const h of wins) for (const [x, y] of h) expect(x).toBeGreaterThan(p.bbox.x0 + 5.9), expect(y).toBeGreaterThan(p.bbox.y0 + 5.9);
  });

  it('a split height by hand, and back to automatic', () => {
    const d = box();
    setRatio(d, model(d), 'a1', 'b1', 0.4);
    let c = waffleParts(d).crossings.find((x) => x.a === 'a1' && x.b === 'b1')!;
    expect(c.forced).toBe(true);
    expect(c.ratio).toBeCloseTo(0.4);
    expect(waffleParts(d).crossings.find((x) => x.a === 'a2' && x.b === 'b2')!.forced).toBe(false);
    setRatio(d, model(d), 'a1', 'b1', 0.9);
    expect(d.waffle!.ratios!['a1|b1']).toBe(0.65);
    setRatio(d, model(d), 'a1', 'b1', null);
    expect(d.waffle!.ratios).toBeUndefined();
    c = waffleParts(d).crossings.find((x) => x.a === 'a1' && x.b === 'b1')!;
    expect(c.forced).toBe(false);
    expect(c.ratio).toBeCloseTo(0.5);
  });

  it('partner lines: two engraved lines on each part at each crossing, only when asked', () => {
    const d = box();
    const lines = (dd: Design) => waffleResult(dd).pieces.flatMap((p) => p.contours.filter((c) => c.op === 'engrave' && c.contour.segs.length === 1 && !c.contour.closed));
    expect(lines(d)).toHaveLength(0);
    setPartnerLines(d, model(d), true);
    const r = waffleResult(d);
    expect(lines(d)).toHaveLength(r.crossings.length * 2 * 2);
    // each runs along the crossing line, t apart from its twin
    const m = model(d);
    const c = r.crossings[0];
    const onA = lines(d).filter((x) => x.ref?.pieceKey === c.aParts[0]);
    const xs = onA.map((x) => (x.contour.segs[0].a.x)).sort((a, b) => a - b);
    expect(xs.some((x, i) => i > 0 && Math.abs(x - xs[i - 1] - m.t) < 1e-6)).toBe(true);
  });

  it('a rim on the plate: its own piece, no wider than the margin less 1 mm', () => {
    const d = box();
    setBase(d, model(d), { margin: 12, rim: 8 });
    let r = waffleResult(d);
    expect(r.pieces.map((p) => p.key).slice(0, 2)).toEqual(['w:base', 'w:rim']);
    const rimArea = area(r.plate!.rim!.polys);
    setBase(d, model(d), { rim: 50 });
    r = waffleResult(d);
    expect(area(r.plate!.rim!.polys)).toBeGreaterThan(rimArea);
    // 11 mm wide at most: the plate is 120 + 2·12 square, the rim's hole 144 − 22 = 122
    const hole = r.plate!.rim!.polys[1];
    const xs = hole.map(([x]) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(122, 0);
    expect(bad(d)).toEqual([]);
  });
});
