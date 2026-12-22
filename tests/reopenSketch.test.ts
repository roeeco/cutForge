// Opening again in the 2D sketcher what was made there (the owner, 22 December 2026): "make sure editing a shape after
// creating one in the 2d sketcher preserves all sketcher's capabilities". Finish changes it in place.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { addPlacedPanel, addRootPanel, createDesign, growPanel, setPanelSize, solve } from '../src/model/ops';
import { detailInstances } from '../src/model/geometry';
import { boardFace, reopenSketch, writeBoardSketch, type BoardSketch } from '../src/sketch/boardSketch';
import { addArc, addLine, setCorner } from '../src/sketch/ops';
import { sketchRegion } from '../src/sketch/regions';
import { checkDesign } from '../src/model/check';
import { MATERIALS } from '../src/model/materials';
import type { Design, P2, SketchGraph } from '../src/model/types';

const PLY = MATERIALS[3];
const s = () => useStore.getState();
let d: Design, base: string;
beforeEach(() => {
  d = createDesign(PLY);
  base = addRootPanel(d, 0, 0, 200, 120);
});
const sk = (o: Partial<BoardSketch> = {}): BoardSketch => ({ panelId: base, side: 1, mirror: false, op: 'cut', through: false, ...o });

/** A slot with one round end, a rounded corner, a cut corner and a construction line: what a flattened outline loses. */
function drawn(m = 1): SketchGraph {
  const g: SketchGraph = { pts: {}, segs: {}, order: [] };
  const X = (x: number) => x * m;
  const a = addLine(g, { x: X(20), y: 30 }, { x: X(60), y: 30 });
  addArc(g, a.b, { x: X(60), y: 50 }, m);
  const top = Object.keys(g.pts).find((k) => g.pts[k].y === 50)!;
  const c = addLine(g, top, { x: X(20), y: 50 });
  addLine(g, c.b, a.a);
  setCorner(g, [a.a], { r: 4 });
  setCorner(g, [c.b], { ch: 3 });
  addLine(g, { x: X(10), y: 40 }, { x: X(80), y: 40 }, { cons: true });
  return g;
}
const kinds = (g: SketchGraph) => ({
  segs: g.order.map((id) => `${g.segs[id].k}${g.segs[id].cons ? '*' : ''}`).sort(),
  r: Object.values(g.pts).map((p) => p.r ?? 0).sort(),
  ch: Object.values(g.pts).map((p) => p.ch ?? 0).sort(),
});
const near = (g: SketchGraph, h: SketchGraph) => {
  for (const id of Object.keys(h.pts)) expect(Math.hypot(g.pts[id].x - h.pts[id].x, g.pts[id].y - h.pts[id].y), id).toBeLessThan(1e-6);
};
const area = (r: P2[]) => Math.abs(r.reduce((a, q, i) => a + q.x * r[(i + 1) % r.length].y - r[(i + 1) % r.length].x * q.y, 0)) / 2;

describe('a shape made in the sketcher, opened again', () => {
  for (const mirror of [false, true])
    it(`has everything it was drawn with, where it was drawn${mirror ? ', seen from the other face' : ''}`, () => {
      const g = drawn(mirror ? -1 : 1);
      const { id } = writeBoardSketch(d, sk({ side: mirror ? -1 : 1, mirror, op: 'engrave' }), g)!;
      const o = reopenSketch(d, { kind: 'detail', id }, mirror ? -1 : 1)!;
      expect([o.board.op, o.board.mirror]).toEqual(['engrave', mirror]);
      expect(kinds(o.draft)).toEqual(kinds(g));
      near(o.draft, g);
    });

  it('finished again without a change is the same shape; changed, it is changed in place and keeps the rest', () => {
    const { id } = writeBoardSketch(d, sk({ op: 'cut', through: true }), drawn())!;
    const dt = () => d.panels[base].details.find((x) => x.id === id)!;
    // moved, turned and given copies since
    Object.assign(dt(), { rot: 30, cx: 90, array: { nx: 2, ny: 1, dx: 60, dy: 0 } });
    const was = JSON.parse(JSON.stringify(dt()));
    const o = reopenSketch(d, { kind: 'detail', id })!;
    const first = detailInstances(dt())[0];
    const box = Object.values(o.draft.pts).filter((p) => !p.lock);
    expect(Math.min(...box.map((p) => Math.hypot(p.x - first.cx, p.y - first.cy)))).toBeLessThan(45);
    expect(writeBoardSketch(d, o.board, o.draft)).toEqual({ kind: 'detail', id });
    for (const k of ['cx', 'cy', 'w', 'h'] as const) expect(dt()[k], k).toBeCloseTo(was[k], 5);
    expect([dt().rot, dt().through, dt().array]).toEqual([30, true, was.array]);
    expect(d.panels[base].details).toHaveLength(1);
    // one point moved: the drawn copy lands where it was drawn, for all the turning of the group
    const again = reopenSketch(d, { kind: 'detail', id })!;
    const far = Object.keys(again.draft.pts).find((k) => again.draft.pts[k].ch)!;
    again.draft.pts[far].x -= 7;
    writeBoardSketch(d, { ...again.board, op: 'score' }, again.draft);
    const after = reopenSketch(d, { kind: 'detail', id })!;
    near(after.draft, again.draft);
    expect([dt().op, dt().through]).toEqual(['score', undefined]);
  });

  it('is not drawn twice under itself, nor snapped to; its other copies are', () => {
    const { id } = writeBoardSketch(d, sk(), drawn())!;
    const without = boardFace(d, sk()).lines.length;
    const e = { kind: 'detail' as const, id };
    expect(boardFace(d, sk({ edit: e })).lines.length).toBe(without - 1);
    const dt = d.panels[base].details[0];
    dt.array = { nx: 3, ny: 1, dx: 50, dy: 0 };
    expect(boardFace(d, sk({ edit: e })).lines.length).toBe(without + 1);
  });

  it('a plain rectangle opens too; made a board, the shape goes', () => {
    d.panels[base].details.push({ id: 'r', shape: 'rect', op: 'cut', cx: 50, cy: 40, w: 30, h: 20 });
    const o = reopenSketch(d, { kind: 'detail', id: 'r' })!;
    expect(o.draft.order).toHaveLength(4);
    const m = writeBoardSketch(d, { ...o.board, op: 'board' }, o.draft)!;
    expect(m.kind).toBe('panel');
    expect(d.panels[base].details).toHaveLength(0);
    expect([d.panels[m.id].w, d.panels[m.id].h]).toEqual([30, 20]);
  });

  it('through the store, from the face view: Cancel and Finish both go back there with it selected; one undo step', () => {
    s().setPrefs({ mode: 'workshop' });
    const { id } = writeBoardSketch(d, sk(), drawn())!;
    s().replaceDesign(d);
    s().openSolo(base);
    expect(s().reopenBoardSketch({ kind: 'detail', id }, 1)).toBe(true);
    expect([s().view, s().sketch!.tool]).toEqual(['sketch', 'select']);
    s().cancelSketch();
    expect([s().view, s().soloPanel, (s().selection as { id: string }).id]).toEqual(['solo', base, id]);
    s().reopenBoardSketch({ kind: 'detail', id }, 1);
    const w = s().design.panels[base].details[0].w;
    s().sketchEdit((g) => void Object.values(g.pts).forEach((p) => p.r && (p.x -= 10)));
    expect(s().finishSketch()).toBe(true);
    expect([s().view, s().soloPanel]).toEqual(['solo', base]);
    expect(s().design.panels[base].details[0].w).toBeGreaterThan(w + 1);
    s().closeSolo();
    expect(s().view).toBe('3d');
    s().undo();
    expect(s().design.panels[base].details[0].w).toBeCloseTo(w, 9);
  });
});

describe('a board made in the sketcher, opened again', () => {
  for (const side of [1, -1] as const)
    it(`has its curves and corners, at the size it has now, lying on face ${side}`, () => {
      const mirror = side < 0;
      const g = drawn(mirror ? -1 : 1);
      const { id } = writeBoardSketch(d, sk({ op: 'board', side, mirror }), g)!;
      const o = reopenSketch(d, { kind: 'panel', id })!;
      expect(o.board).toMatchObject({ panelId: base, op: 'board', mirror });
      expect(kinds(o.draft)).toEqual(kinds(g));
      near(o.draft, g);
      // it outlives a save
      const file: unknown = JSON.parse(JSON.stringify(d));
      checkDesign(file);
      near(reopenSketch(file as Design, { kind: 'panel', id })!.draft, g);
      setPanelSize(d, id, d.panels[id].w * 2, d.panels[id].h * 2);
      const big = reopenSketch(d, { kind: 'panel', id })!;
      expect(kinds(big.draft).segs).toEqual(kinds(g).segs);
      // (a curve is flattened a little finer when it is bigger)
      expect(area(sketchRegion(big.draft)[0][0]) / area(sketchRegion(g)[0][0])).toBeCloseTo(4, 2);
    });

  it('changed, is the same board: its place, and the wall grown on a side that moved', () => {
    const { id } = writeBoardSketch(d, sk({ op: 'board' }), drawn())!;
    const p = () => d.panels[id];
    const flat = (p().sketch as { pts: P2[]; edgeIds: string[] });
    const i = flat.pts.findIndex((q, k) => q.y < 0.01 && flat.pts[(k + 1) % flat.pts.length].y < 0.01);
    const edge = flat.edgeIds[i];
    const wall = growPanel(d, id, edge as never, { height: 30, angle: 90, dir: 'up', kind: 'finger' })!.panelId;
    solve(d);
    const o = reopenSketch(d, { kind: 'panel', id })!;
    // its front side pulled 5 mm further out
    for (const q of Object.values(o.draft.pts)) if (Math.abs(q.y - 30) < 1e-6) q.y -= 5;
    expect(writeBoardSketch(d, o.board, o.draft)).toEqual({ kind: 'panel', id });
    solve(d);
    expect(p().h).toBeCloseTo(25, 5);
    expect(p().place!.y).toBeCloseTo(25, 5);
    const now = p().sketch as { pts: P2[]; edgeIds: string[] };
    expect(new Set(now.edgeIds).size).toBe(now.edgeIds.length);
    const k = now.edgeIds.indexOf(edge);
    expect([now.pts[k].y, now.pts[(k + 1) % now.pts.length].y].map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0]);
    expect(Object.values(d.connections).some((c) => c.b.panelId === wall && !c.broken)).toBe(true);
    // and it can be opened a third time
    expect(kinds(reopenSketch(d, { kind: 'panel', id })!.draft)).toEqual(kinds(drawn()));
  });

  it('a board not made in the sketcher is not offered there', () => {
    const id = addPlacedPanel(d, { host: base, face: 1, x: 20, y: 20, rot: 0, pose: 'flat', side: 1 }, 40, 30)!;
    expect(reopenSketch(d, { kind: 'panel', id })).toBeNull();
  });
});
