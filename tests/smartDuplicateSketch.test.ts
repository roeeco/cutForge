// Smart duplicate in the sketch view (src/sketch/repeat.ts).
import { describe, expect, it } from 'vitest';
import { emptySketch, withAdded, type Sketch, type SkSel } from '../src/sketch/model';
import { rotateSel, scaleSel, stamp } from '../src/sketch/ops';
import { nudge } from '../src/sketch/select';
import { allCuts, flatChain } from '../src/sketch/flatten';
import { chains } from '../src/sketch/model';
import { copyReady, smartDuplicate, type SkCopy } from '../src/sketch/repeat';

/** Each outline's box, in the order they were made. */
const boxes = (sk: Sketch) => chains(sk).map((c) => {
  const p = flatChain(sk, c, 0.001, allCuts(sk));
  const x = p.map((q) => q.x), y = p.map((q) => q.y);
  return { cx: (Math.min(...x) + Math.max(...x)) / 2, cy: (Math.min(...y) + Math.max(...y)) / 2, w: Math.max(...x) - Math.min(...x), h: Math.max(...y) - Math.min(...y) };
});
function run(kind: 'rect' | 'circle' | 'hexagon', size: { w: number; h: number }, change: (sk: Sketch, sel: SkSel) => void, n: number) {
  const sk = emptySketch();
  let sel = stamp(sk, kind, { x: 0, y: 0 }, size);
  let copy: SkCopy | null = null;
  const dup = () => {
    const r = smartDuplicate(sk, sel, copy)!;
    (sel = r.sel), (copy = r.copy);
  };
  dup();
  expect(copyReady(sk, copy!)).toBe(false);
  const was = structuredClone(sk);
  change(sk, sel);
  // as the store does after every edit
  sel = withAdded(sk, sel, was);
  expect(copyReady(sk, copy!)).toBe(true);
  for (let i = 0; i < n; i++) dup();
  return { sk, sel };
}
const move = (sk: Sketch, sel: SkSel, x: number, y: number) => {
  const b = boxes(sk).at(-1)!;
  nudge(sk, sel, x - b.cx, y - b.cy);
};

describe('smart duplicate in a sketch', () => {
  it.each(['rect', 'circle', 'hexagon'] as const)('a %s moved: an even row', (kind) => {
    const { sk } = run(kind, { w: 10, h: 10 }, (s, sel) => move(s, sel, 25, 5), 4);
    const b = boxes(sk);
    expect(b).toHaveLength(6);
    b.forEach((x, i) => (expect(x.cx).toBeCloseTo(b[0].cx + 25 * i + (i ? -b[0].cx : 0) * i, 4), expect(x.cy).toBeCloseTo(b[0].cy + (5 - b[0].cy) * i, 4)));
  });

  it('turned about a point: a ring', () => {
    const { sk } = run('rect', { w: 10, h: 10 }, (s, sel) => {
      move(s, sel, 0, 0);
      rotateSel(s, sel, { x: 0, y: 40 }, 60);
    }, 4);
    const b = boxes(sk);
    expect(b).toHaveLength(6);
    b.forEach((x, i) => (expect(x.cx).toBeCloseTo(40 * Math.sin((i * Math.PI) / 3), 4), expect(x.cy).toBeCloseTo(40 - 40 * Math.cos((i * Math.PI) / 3), 4)));
  });

  it('made half as large beside the last: each half the one before', () => {
    const { sk } = run('circle', { w: 40, h: 40 }, (s, sel) => {
      scaleSel(s, sel, { x: 0, y: 0 }, 0.5, 0.5);
      move(s, sel, 40, 0);
    }, 3);
    const b = boxes(sk);
    expect(b.map((x) => +x.w.toFixed(2))).toEqual([40, 20, 10, 5, 2.5]);
    expect(b.map((x) => +x.cx.toFixed(2))).toEqual([0, 40, 60, 70, 75]);
  });

  it('a rectangle and a circle stretched one way', () => {
    for (const kind of ['rect', 'circle'] as const) {
      const { sk } = run(kind, { w: 10, h: 10 }, (s, sel) => {
        const was = structuredClone(s);
        scaleSel(s, sel, { x: 0, y: 0 }, 1, 2);
        move(s, withAdded(s, sel, was), 20, 0);
      }, 2);
      const b = boxes(sk).sort((x, y) => x.h - y.h);
      b.forEach((x, i) => (expect(x.w).toBeCloseTo(10, 1), expect(x.h).toBeCloseTo(10 * 2 ** i, 0)));
      expect(b.map((x) => Math.round(x.cx))).toEqual([0, 20, 40, 60]);
    }
  });

  it('a copy not changed, or another shape selected: a plain copy beside it', () => {
    const sk = emptySketch();
    const first = stamp(sk, 'rect', { x: 0, y: 0 }, { w: 10, h: 10 });
    const a = smartDuplicate(sk, first, null)!;
    nudge(sk, a.sel, 50, 0);
    const b = smartDuplicate(sk, first, a.copy)!;
    expect(b.copy.again).toBeUndefined();
    const c = smartDuplicate(sk, b.sel, b.copy)!;
    expect(c.copy.again).toBeUndefined();
  });
});
