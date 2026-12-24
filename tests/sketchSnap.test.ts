// Snapping while sketching (the owner, 22 December 2026): "auto snapping to centers / middle points, parallel lines in
// the design 90 degrees angle etc. shift overrides", and the other boards shown under a board's sketch.
import { beforeEach, describe, expect, it } from 'vitest';
import { addRootPanel, createDesign, growPanel, newId } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { onionSkin } from '../src/model/onion';
import { boardFace } from '../src/sketch/boardSketch';
import { cloneSketch, emptySketch, type SkSel, type Sketch } from '../src/sketch/model';
import { addLine, stamp } from '../src/sketch/ops';
import { linesAt, ringsUnder, snapPoint, snapTargets, type SnapCtx, type Under } from '../src/sketch/snap';
import { initTool, step, type Env, type ToolState } from '../src/sketch/tools';
import type { Design, P2 } from '../src/model/types';

const PLY = MATERIALS[3];
const NONE = { shift: false, alt: false }, SHIFT = { shift: true, alt: false };
/** 1 px = 0.1 mm here, so a snap reaches under 1 mm. */
const ctx = (sk: Sketch, o: Partial<SnapCtx> & { under?: Under } = {}): SnapCtx => ({ mmPerPx: 0.1, targets: snapTargets(sk, { under: o.under }), grid: Math.round, from: [], ...o });
const ang = (a: P2, b: P2) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;

describe('lines being drawn', () => {
  it('square to the line before, whichever way it runs', () => {
    const sk = emptySketch();
    const l = addLine(sk, { x: 0, y: 0 }, { x: 40, y: 30 });
    const p = { x: 40, y: 30 };
    // 20 mm out, half a millimetre off square
    const s = snapPoint({ x: 40 - 12.3, y: 30 + 15.8 }, ctx(sk, { from: [{ p, prev: linesAt(sk, l.b) }] }));
    expect(s.kind).toBe('square');
    expect(ang(p, s.p) - ang({ x: 0, y: 0 }, p)).toBeCloseTo(90, 6);
    expect(Math.hypot(s.p.x - p.x, s.p.y - p.y)).toBeCloseTo(20, 6);
    expect(s.guides?.some((g) => g.ref)).toBe(true);
  });

  it('parallel to a leaning line elsewhere in the design, and square to it', () => {
    const under = ringsUnder([[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 30, y: 60 }]]);
    const lean = ang({ x: 30, y: 60 }, { x: 100, y: 80 });
    const p = { x: 200, y: 200 };
    const out = (deg: number, r: number) => ({ x: p.x + r * Math.cos((deg * Math.PI) / 180), y: p.y + r * Math.sin((deg * Math.PI) / 180) });
    const a = snapPoint(out(lean + 1, 40.2), ctx(emptySketch(), { under, from: [{ p, prev: [] }] }));
    expect(a.kind).toBe('parallel');
    expect(ang(p, a.p)).toBeCloseTo(lean, 6);
    const b = snapPoint(out(lean + 89, 40.2), ctx(emptySketch(), { under, from: [{ p, prev: [] }] }));
    expect(b.kind).toBe('square');
    expect(ang(p, b.p)).toBeCloseTo(lean + 90, 6);
  });

  it('level, and at the same time in line with a point: where the two meet, off the grid', () => {
    const sk = emptySketch();
    addLine(sk, { x: 10.25, y: 0 }, { x: 60, y: -20 });
    const s = snapPoint({ x: 10.5, y: 50.4 }, ctx(sk, { from: [{ p: { x: 90, y: 50 }, prev: [] }] }));
    expect(s.p.x).toBeCloseTo(10.25, 9);
    expect(s.p.y).toBeCloseTo(50, 9);
    expect([s.kind, s.also]).toEqual(['level', 'align']);
  });

  it('onto an edge, and up to it square', () => {
    const under = ringsUnder([[{ x: 0, y: 0 }, { x: 100.5, y: 0 }, { x: 100.5, y: 80 }, { x: 0, y: 80 }]]);
    const s = snapPoint({ x: 100.2, y: 23.2 }, ctx(emptySketch(), { under }));
    expect(s.kind).toBe('edge');
    expect(s.p).toEqual({ x: 100.5, y: 23 });
    const q = snapPoint({ x: 100, y: 23.3 }, ctx(emptySketch(), { under, from: [{ p: { x: 50, y: 23 }, prev: [] }] }));
    expect(q.p.x).toBeCloseTo(100.5, 9);
    expect(q.p.y).toBeCloseTo(23, 9);
  });

  it('a middle or a centre wins over lines', () => {
    const under = ringsUnder([[{ x: 0, y: 0 }, { x: 101, y: 0 }, { x: 101, y: 80 }, { x: 0, y: 80 }]]);
    const c = ctx(emptySketch(), { under, from: [{ p: { x: 50, y: 60 }, prev: [] }] });
    expect(snapPoint({ x: 50.2, y: 0.3 }, c)).toMatchObject({ kind: 'mid', p: { x: 50.5, y: 0 } });
    expect(snapPoint({ x: 50.2, y: 40.3 }, c)).toMatchObject({ kind: 'centre', p: { x: 50.5, y: 40 } });
  });

  it('a curve underneath gives its centre, not a target at each of its short lines', () => {
    const ring = Array.from({ length: 60 }, (_, i) => ({ x: 20 * Math.cos((i * Math.PI) / 30), y: 20 * Math.sin((i * Math.PI) / 30) }));
    const u = ringsUnder([ring]);
    expect([u.points.length, u.mids.length, u.lines.length, u.centres.length]).toEqual([0, 0, 0, 1]);
  });

  it('two clicks near a rectangle’s corners close it square; with Shift they stay where they were put', () => {
    const draw = (mods: typeof NONE) => {
      let sk = emptySketch(), s: ToolState = initTool('line');
      const env: Env = { sk: () => sk, edit: (fn) => { sk = cloneSketch(sk); return fn(sk); }, preview: () => {}, commit: () => {}, cancel: () => {}, undo: () => {}, mmPerPx: 0.2, grid: (x) => Math.round(x * 10) / 10, smart: true, cons: false };
      for (const [x, y] of [[0, 0], [60, 0.7], [60.6, 40], [0.7, 40.6]]) s = step(s, { t: 'click', p: { x, y }, mods }, env);
      return Object.values(sk.pts).map((p) => [Math.round(p.x * 1e6) / 1e6 + 0, Math.round(p.y * 1e6) / 1e6 + 0]);
    };
    expect(draw(NONE)).toEqual([[0, 0], [60, 0], [60, 40], [0, 40]]);
    expect(draw(SHIFT)).toEqual([[0, 0], [60, 0.7], [60.6, 40], [0.7, 40.6]]);
  });
});

describe('dragging with the Select tool', () => {
  const drag = (sk0: Sketch, from: P2, to: P2, mods = NONE, sel0: SkSel = { pts: [], segs: [] }) => {
    let sk = sk0, sel = sel0, txn: Sketch | null = null;
    const env: Env = {
      sk: () => sk, edit: (fn) => fn(sk),
      preview: (fn) => { txn ??= sk; sk = cloneSketch(txn); fn(sk); },
      commit: () => void (txn = null), cancel: () => {}, undo: () => {},
      mmPerPx: 0.1, grid: Math.round, smart: true, cons: false, sel: () => sel, setSel: (x) => void (sel = x),
    };
    let s = initTool('select');
    s = step(s, { t: 'down', p: from }, env);
    s = step(s, { t: 'drag', p: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, mods }, env);
    s = step(s, { t: 'drag', p: to, mods }, env);
    step(s, { t: 'up', p: to, mods }, env);
    return sk;
  };

  it('a corner dragged comes square to both its neighbours', () => {
    const sk = emptySketch();
    const a = addLine(sk, { x: 0.4, y: 0 }, { x: 50, y: 0 });
    const b = addLine(sk, a.b, { x: 57, y: 33 });
    addLine(sk, b.b, { x: 0.4, y: 30.3 });
    const out = drag(sk, { x: 57, y: 33 }, { x: 50.4, y: 30.6 });
    expect(out.pts[b.b].x).toBeCloseTo(50, 9);
    expect(out.pts[b.b].y).toBeCloseTo(30.3, 9);
    const free = drag(sk, { x: 57, y: 33 }, { x: 51, y: 30.6 }, SHIFT);
    expect(free.pts[b.b]).toMatchObject({ x: 51, y: 31 });
  });

  it('a shape moved lines its side up with the board, or keeps to the line it started on', () => {
    const mk = () => {
      const sk = emptySketch();
      return { sk, r: stamp(sk, 'rect', { x: 0, y: 0 }, { size: 20 }), o: stamp(sk, 'rect', { x: 70.5, y: 60 }, { size: 10 }) };
    };
    // its right side (10) to the other's left side (65.5)
    let { sk, r } = mk();
    const xs = (s: Sketch) => r.pts.map((p) => s.pts[p].x), ys = (s: Sketch) => r.pts.map((p) => s.pts[p].y);
    let out = drag(sk, { x: 1, y: 1 }, { x: 56.3, y: 21 });
    expect(Math.max(...xs(out))).toBeCloseTo(65.5, 9);
    expect(Math.max(...ys(out))).toBeCloseTo(30, 9);
    ({ sk, r } = mk());
    out = drag(sk, { x: 1, y: 1 }, { x: 31, y: 1.7 });
    expect(Math.max(...ys(out))).toBeCloseTo(10, 9);
    ({ sk, r } = mk());
    out = drag(sk, { x: 1, y: 1 }, { x: 31, y: 1.7 }, SHIFT);
    expect(Math.max(...ys(out))).toBeCloseTo(11, 9);
  });
});

describe('a sketch on a board’s face shows the face as its own view does', () => {
  let d: Design, base: string;
  beforeEach(() => {
    d = createDesign(PLY);
    base = addRootPanel(d, 0, 0, 200, 120);
    expect(growPanel(d, base, 0, { height: 60, angle: 90, dir: 'up', kind: 'finger' })).toBeTruthy();
  });

  it('the other boards where they meet it, and the lines it is cut with', () => {
    const f = boardFace(d, { panelId: base, mirror: false });
    expect(f.onion.map((o) => o.id)).toEqual(onionSkin(d, base).map((o) => o.id));
    expect(f.onion).toHaveLength(1);
    expect(f.lines.filter((l) => l.outer)).toHaveLength(1);
  });

  it('seen mirrored, everything is mirrored alike', () => {
    d.panels[base].details.push({ id: newId('x'), shape: 'rect', op: 'cut', cx: 50, cy: 40, w: 20, h: 10 });
    const a = boardFace(d, { panelId: base, mirror: false }), b = boardFace(d, { panelId: base, mirror: true });
    const flip = (p: P2) => ({ x: -p.x, y: p.y });
    expect(b.onion.map((o) => o.pts)).toEqual(a.onion.map((o) => o.pts.map(flip)));
    expect(b.lines.map((l) => l.pts)).toEqual(a.lines.map((l) => l.pts.map(flip)));
    const has = (u: Under, x: number, y: number) => u.centres.some((c) => Math.hypot(c.x - x, c.y - y) < 1e-6);
    expect([has(a.under, 50, 40), has(a.under, 100, 60), has(b.under, -50, 40), has(b.under, -100, 60)]).toEqual([true, true, true, true]);
    expect(b.under.boxes.map((x) => [x.minX, x.maxX])).toEqual([[-60, -40]]);
  });
});
