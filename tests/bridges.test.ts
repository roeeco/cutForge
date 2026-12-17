// SHAPES_STUDIO_PLAN.md E8: holding bridges, gaps left uncut in plywood outlines so pieces stay in the sheet.
import { describe, expect, it } from 'vitest';
import { bridged, bridgeWidth, withBridges } from '../src/export/bridges';
import { prepareExport } from '../src/export/prepare';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, growPanel, setMaterial, solve } from '../src/model/ops';
import type { Contour, Seg, TaggedContour } from '../src/geom/types';
import { L } from '../src/geom/vec';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.kind === 'card')!;

const rect = (w: number, h: number): Contour => ({
  closed: true,
  segs: [L({ x: 0, y: 0 }, { x: w, y: 0 }), L({ x: w, y: 0 }, { x: w, y: h }), L({ x: w, y: h }, { x: 0, y: h }), L({ x: 0, y: h }, { x: 0, y: 0 })],
});
const segLen = (s: Seg) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
const cutLen = (cs: Contour[]) => cs.reduce((a, c) => a + c.segs.reduce((b, s) => b + segLen(s), 0), 0);

describe('E8: holding bridges', () => {
  it('is thin enough to snap and thick enough to hold', () => {
    expect(bridgeWidth(0.5)).toBe(0.4);
    expect(bridgeWidth(3)).toBe(0.5);
    expect(bridgeWidth(6)).toBe(0.9);
  });

  it('leaves about one gap per 150 mm, at least 2, at most 8, each w wide', () => {
    for (const [w, h, n] of [
      [60, 40, 2], // 200 mm round
      [200, 100, 4], // 600 mm
      [1000, 600, 8], // 3200 mm: capped
    ] as const) {
      const parts = bridged(rect(w, h), 0.5)!;
      expect(parts, `${w}x${h}`).toHaveLength(n);
      expect(parts.every((p) => !p.closed)).toBe(true);
      expect(cutLen(parts)).toBeCloseTo(2 * (w + h) - n * 0.5, 6);
      // the chains run on, end to start, round the outline: each gap is 0.5 across
      for (let i = 0; i < n; i++) {
        const end = parts[i].segs[parts[i].segs.length - 1].b, next = parts[(i + 1) % n].segs[0].a;
        expect(Math.hypot(next.x - end.x, next.y - end.y)).toBeCloseTo(0.5, 6);
      }
    }
  });

  it('keeps gaps clear of corners', () => {
    const parts = bridged(rect(200, 100), 0.5)!;
    const corners = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }];
    for (const p of parts) {
      const a = p.segs[0].a;
      expect(Math.min(...corners.map((c) => Math.hypot(c.x - a.x, c.y - a.y)))).toBeGreaterThanOrEqual(3);
    }
  });

  it("prefers a board's plain edges to its fingers' sides", () => {
    // a 200 x 60 board: plain bottom and sides, its top 10 mm fingers 3 mm deep
    const pts = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 60 }];
    for (let x = 200; x > 0; x -= 20) pts.push({ x, y: 63 }, { x: x - 10, y: 63 }, { x: x - 10, y: 60 }, { x: x - 20, y: 60 });
    const c: Contour = { closed: true, segs: pts.map((a, i) => L(a, pts[(i + 1) % pts.length])) };
    const parts = bridged(c, 0.5)!;
    expect(parts.length).toBeGreaterThanOrEqual(2);
    // every gap starts on the bottom (y 0) or a side (x 0 or 200), never among the fingers
    for (const p of parts) {
      const a = p.segs[0].a;
      expect(a.y < 1e-6 || Math.abs(a.x) < 1e-6 || Math.abs(a.x - 200) < 1e-6, `${a.x},${a.y}`).toBe(true);
    }
  });

  it('leaves an outline with no straight run long enough whole', () => {
    const circle: Contour = { closed: true, segs: [{ k: 'A', a: { x: 10, y: 0 }, b: { x: -10, y: 0 }, c: { x: 0, y: 0 }, r: 10, ccw: true }, { k: 'A', a: { x: -10, y: 0 }, b: { x: 10, y: 0 }, c: { x: 0, y: 0 }, r: 10, ccw: true }] };
    expect(bridged(circle, 0.5)).toBeNull();
    expect(bridged(rect(5, 5), 0.5)).toBeNull();
  });

  it('bridges outlines only: holes, scores and guides are cut whole', () => {
    const tcs: TaggedContour[] = [
      { op: 'cut', role: 'outer', contour: rect(200, 100) },
      { op: 'cut', role: 'hole', contour: rect(50, 50) },
      { op: 'score', role: 'line', contour: { closed: false, segs: [L({ x: 0, y: 50 }, { x: 200, y: 50 })] } },
    ];
    const out = withBridges(tcs, 0.5);
    expect(out.filter((c) => c.role === 'outer')).toHaveLength(4);
    expect(out.filter((c) => c.role === 'hole')).toEqual([tcs[1]]);
    expect(out.filter((c) => c.op === 'score')).toEqual([tcs[2]]);
  });

  it('is an export option, on plywood only; the design is not changed', () => {
    const make = (m: typeof PLY) => {
      const d = createDesign();
      setMaterial(d, m);
      const b = addRootPanel(d, 0, 0, 160, 100);
      growPanel(d, b, 'e0', { height: 60, angle: 90, dir: 'up', kind: m.kind === 'plywood' ? 'finger' : 'fold' });
      solve(d);
      return d;
    };
    const outers = (p: ReturnType<typeof prepareExport>) => p.sheets.flatMap((s) => s.contours).filter((c) => c.op === 'cut' && c.role === 'outer');
    const ply = make(PLY);
    const before = JSON.stringify(ply);
    const plain = outers(prepareExport(ply));
    const held = outers(prepareExport(ply, 'nominal', undefined, undefined, { bridges: true }));
    expect(plain.every((c) => c.contour.closed)).toBe(true);
    expect(held.some((c) => !c.contour.closed)).toBe(true);
    expect(held.length).toBeGreaterThan(plain.length);
    // with kerf compensation too: the compensated outline is the one bridged
    const comp = outers(prepareExport(ply, 'compensated', undefined, undefined, { bridges: true }));
    expect(comp.some((c) => !c.contour.closed)).toBe(true);
    expect(JSON.stringify(ply)).toBe(before);
    // card is not bridged
    const card = make(CARD);
    expect(outers(prepareExport(card, 'nominal', undefined, undefined, { bridges: true })).every((c) => c.contour.closed)).toBe(true);
  });
});
