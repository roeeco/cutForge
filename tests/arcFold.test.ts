// A crease along an arc (STANDARD_LIBRARY_PLAN.md L12): the board bends without stretching, its flap the mirror image
// in the crease's plane. Lengths kept, the closed flap's tip on the other board's crease, the plan's table, refusal
// past the limit, the bulge growing steadily along the slider, and the blank found from the closed sizes.
import { describe, expect, it } from 'vitest';
import { arcDepth, blankFor, bowPoint, closedSize, crossSection, fits, sagLimit, type ArcBoard } from '../src/model/arcFold';
import { flapOutline } from '../src/model/edgeFeatures';

const dist = (p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

describe('a crease along an arc', () => {
  const b: ArcBoard = { width: 80, sag: 16, y0: 0, y1: 120 };

  it('keeps every length: neighbouring points along the bowed board are as far apart as flat', () => {
    for (const a of [8, 2, 1.3, 1]) {
      // across the board (on the cylinder), and along a ruling into a flap past its crease
      const n = 400;
      let bowed = 0;
      for (let i = 0; i < n; i++) {
        const u0 = -40 + (80 * i) / n, u1 = -40 + (80 * (i + 1)) / n;
        bowed += dist(bowPoint(b, { x: u0, y: 60 }, a), bowPoint(b, { x: u1, y: 60 }, a));
      }
      expect(bowed).toBeCloseTo(80, 3);
      for (const u of [-30, -5, 0, 12, 33]) {
        const c = arcDepth(80, 16, u);
        // from the crease out to the flap's outer edge (2·depth) and in along the board
        expect(dist(bowPoint(b, { x: u, y: c }, a), bowPoint(b, { x: u, y: -c }, a))).toBeCloseTo(2 * c, 6);
        expect(dist(bowPoint(b, { x: u, y: c }, a), bowPoint(b, { x: u, y: c + 20 }, a))).toBeCloseTo(20, 6);
        // and two points of one flap stay as far apart as flat
        const p = { x: u, y: -c * 0.5 }, q = { x: u + 3, y: -arcDepth(80, 16, u + 3) * 0.2 };
        expect(dist(bowPoint(b, p, a), bowPoint(b, q, a))).toBeLessThanOrEqual(Math.hypot(3, p.y - q.y) + 1e-6);
      }
    }
  });

  it("closed, each flap's tip lands on the other board's crease (the pack's other board is this one turned over)", () => {
    for (const u of [-35, -20, 0, 10, 30]) {
      const c = arcDepth(80, 16, u);
      const tip = bowPoint(b, { x: u, y: -c }, 1);
      const crease = bowPoint(b, { x: u, y: c }, 1);
      const other = { ...crease, z: -crease.z };
      expect(dist(tip, other)).toBeLessThan(1e-3);
      const tip1 = bowPoint(b, { x: u, y: 120 + c }, 1), crease1 = bowPoint(b, { x: u, y: 120 - c }, 1);
      expect(dist(tip1, { ...crease1, z: -crease1.z })).toBeLessThan(1e-3);
    }
  });

  it("the plan's table: the closed pack across and thick, and halfway along the slider", () => {
    const rows: [number, number, number, number][] = [[80, 16, 69.1, 32], [80, 12, 74.7, 24], [80, 8, 77.8, 16], [120, 24, 103.6, 48]];
    for (const [w, s, across, thick] of rows) {
      const c = closedSize(w, s);
      expect(c.across).toBeCloseTo(across, 1);
      expect(c.thick).toBe(thick);
    }
    // halfway (a = 2): 77.6 across, 16 thick, the flaps leaning 37° out from square
    const half = crossSection(80, 16, 2);
    expect(half.across).toBeCloseTo(77.6, 1);
    expect(2 * Math.max(...half.pts.map((p) => p.z))).toBeCloseTo(16, 6);
    const p = bowPoint(b, { x: 0, y: 16 }, 2), q = bowPoint(b, { x: 0, y: 0 }, 2);
    const lean = (Math.atan2(q.y - p.y, p.z - q.z) * 180) / Math.PI;
    expect(Math.abs(lean)).toBeCloseTo(36.87, 1);
  });

  it('refuses an arc too deep to close, and says the deepest that works', () => {
    expect(sagLimit(80)).toBeCloseTo(16.57, 2);
    expect(fits(80, 16.5, 1)).toBe(true);
    expect(fits(80, 17, 1)).toBe(false);
    expect(() => crossSection(80, 17, 1)).toThrow();
    // a shallower slope takes it until a = 1 is reached
    expect(fits(80, 17, 1.2)).toBe(true);
  });

  it('the bulge grows steadily along the slider (a from large to 1)', () => {
    let last = 0;
    for (const a of [50, 20, 8, 4, 2, 1.5, 1.2, 1]) {
      const z = bowPoint(b, { x: 0, y: 60 }, a).z;
      expect(z).toBeGreaterThan(last);
      last = z;
    }
    expect(last).toBeCloseTo(16, 9);
  });

  it('blankFor(closedSize(w, s)) gives back w and s; past the limit, none', () => {
    for (const [w, s] of [[80, 16], [80, 8], [120, 24], [60, 6]]) {
      const c = closedSize(w, s);
      const r = blankFor(c.across, c.thick)!;
      expect(r.width).toBeCloseTo(w, 4);
      expect(r.sag).toBeCloseTo(s, 9);
    }
    // a pack as thick as it is wide cannot close
    expect(blankFor(40, 40)).toBeNull();
  });

  it("a lens flap: the crease an arc into the board, the outer edge its mirror, no straight score; refused past the limit", () => {
    // an edge along x from (0, 0) to (80, 0), the board above it (inward +y)
    const e = { key: 'e0', a: { x: 0, y: 0 }, b: { x: 80, y: 0 } } as Parameters<typeof flapOutline>[0];
    const g = flapOutline(e, { id: 'f', edge: 'e0', len: 12, shape: 'lens' }, 0.5)!;
    expect(g.score).toBeNull();
    const ys = g.arc!.map((p) => p.y);
    expect(Math.max(...ys)).toBeCloseTo(12, 6);
    expect(g.arc![0]).toEqual({ x: 0, y: 0 });
    expect(Math.min(...g.poly.map((p) => p.y))).toBeCloseTo(-12, 6);
    expect(flapOutline(e, { id: 'f', edge: 'e0', len: 12, sag: 17, shape: 'lens' }, 0.5)).toBeNull();
  });
});
