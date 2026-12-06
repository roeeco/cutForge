// The owner, 5 December 2026: "when I create a new board on top of an existing board it should snap to edges when
// close, for assured joint creation (can be overridden with Shift)". The Board tool's points snap to the host's
// outline edges and to the inside corners where walls meet, a standing board's material goes where it stands on
// the host and clear of the walls, and Shift draws without the targets (the grid stays).
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore, type PanelGhost } from '../src/store/store';
import * as ops from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { faceTargets, onFaceLine, snapOnFace } from '../src/model/snap';
import { boardFromGhost, standingSide } from '../src/views/board';
import { snapGhostPoint, snapLineEnd } from '../src/views/panelTool';
import type { Design, P2 } from '../src/model/types';
import { settle } from './qa/promises';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const ghost = (g: Partial<PanelGhost>): PanelGhost => ({ host: null, face: 1, pose: 'standing', a: { x: 0, y: 0 }, b: { x: 0, y: 0 }, height: 40, side: 1, drawing: true, ...g });
const joinsOf = (d: Design, id: string) => Object.values(d.connections).filter((c) => c.a.panelId === id || c.b.panelId === id);
const other = (d: Design, id: string) => joinsOf(d, id).map((c) => (c.a.panelId === id ? c.b.panelId : c.a.panelId));
const near = (p: P2, q: P2) => {
  expect(p.x).toBeCloseTo(q.x, 6);
  expect(p.y).toBeCloseTo(q.y, 6);
};
const TOL = 3;
const plain = { altKey: false, shiftKey: false };
const shift = { altKey: false, shiftKey: true };

/** Draw as the stage does: the start point, then the line's end (standing) or the far corner (flat), then release. */
function draw(d: Design, host: string, pose: 'flat' | 'standing', from: P2, to: P2, ev = plain) {
  const t = faceTargets(d, host, 1);
  const a = snapGhostPoint(t, from, TOL, ev, ev.shiftKey).p;
  const b = pose === 'standing' ? snapLineEnd(d, host, t, a, to, TOL, ev, ev.shiftKey) : snapGhostPoint(t, to, TOL, ev, ev.shiftKey).p;
  const side = pose === 'standing' ? standingSide(d, host, 1, a, b, 1) : 1;
  const g = ghost({ host, face: 1, pose, a, b, side });
  const r = boardFromGhost(d, g);
  settle(d);
  return { a, b, side, id: r?.id ?? null };
}

beforeEach(() => {
  useStore.getState().setPrefs({ mode: 'workshop', modeLocked: false, snap: true, grid: true, gridStep: 1 });
});

describe('the Board tool snaps to the host’s edges and to inside corners', () => {
  it('a point near an edge lands on it; near two walls, in their corner; Shift leaves it where it was drawn', () => {
    const d = ops.createDesign(PLY);
    const base = ops.addRootPanel(d, 0, 0, 160, 110);
    // a bare board: its outline's edges are targets
    let t = faceTargets(d, base, 1);
    expect(t.edges.length).toBe(4);
    const s = snapOnFace(t, { x: 40.4, y: 1.8 }, TOL)!;
    expect(s.kind).toBe('edge');
    near(s.p, { x: 40.4, y: 0 });
    expect(snapGhostPoint(t, { x: 40.4, y: 1.8 }, TOL, shift, true).p).toEqual({ x: 40, y: 2 });
    // walls round it: the corner where two walls' inner faces meet is a point
    ops.addTray(d, base, 50);
    settle(d);
    t = faceTargets(d, base, 1);
    const c = snapOnFace(t, { x: 4.6, y: 4.1 }, TOL)!;
    expect(c.kind).toBe('point');
    near(c.p, { x: 3, y: 3 });
    // a point near one wall's face only: on that face (a wall is joined there)
    const w = snapOnFace(t, { x: 4.4, y: 50 }, TOL)!;
    expect(w.kind).toBe('wall');
    near(w.p, { x: 3, y: 50 });
    expect(onFaceLine(t, { x: 3, y: 50 })).toBe('wall');
    expect(onFaceLine(t, { x: 80, y: 55 })).toBeNull();
  });

  it('a standing board drawn along an edge stands flush on it, its material on the board, and is joined to it', () => {
    const d = ops.createDesign(PLY);
    const base = ops.addRootPanel(d, 0, 0, 160, 110);
    // drawn 2 mm in from the front edge and a little off level
    const r = draw(d, base, 'standing', { x: 20, y: 2 }, { x: 120, y: 3.1 });
    near(r.a, { x: 20, y: 0 });
    near(r.b, { x: 120, y: 0 });
    // side 1 would put its material over the edge: it is on the board instead
    expect(r.side).toBe(-1);
    expect(other(d, r.id!)).toContain(base);
    // drawn the other way, the other side is the one on the board
    const d2 = ops.createDesign(PLY);
    const base2 = ops.addRootPanel(d2, 0, 0, 160, 110);
    const r2 = draw(d2, base2, 'standing', { x: 120, y: 2 }, { x: 20, y: 1 });
    expect(r2.side).toBe(1);
    expect(other(d2, r2.id!)).toContain(base2);
  });

  it('with Shift, the same board stays where it was drawn (on the grid), not on the edge', () => {
    const d = ops.createDesign(PLY);
    const base = ops.addRootPanel(d, 0, 0, 160, 110);
    const r = draw(d, base, 'standing', { x: 20, y: 2 }, { x: 120, y: 3.1 }, shift);
    near(r.a, { x: 20, y: 2 });
    // kept level, its length on the grid
    near(r.b, { x: 120, y: 2 });
    expect(r.side).toBe(1);
  });

  it('in a box, a standing board drawn short of both walls reaches them and is joined to the base and both walls', () => {
    const d = ops.createDesign(PLY);
    const base = ops.addRootPanel(d, 0, 0, 160, 110);
    const tr = ops.addTray(d, base, 50)!;
    settle(d);
    const r = draw(d, base, 'standing', { x: 5.2, y: 50 }, { x: 155.4, y: 50.6 });
    near(r.a, { x: 3, y: 50 });
    near(r.b, { x: 157, y: 50 });
    const walls = new Set(Object.values(d.connections).filter((c) => c.grown && c.a.panelId === base && c.trayId === tr).map((c) => c.b.panelId));
    const to = other(d, r.id!);
    expect(to).toContain(base);
    expect(to.filter((id) => walls.has(id)).length).toBe(2);
    expect(joinsOf(d, r.id!).every((c) => !c.broken)).toBe(true);
  });

  it('a standing board drawn against a wall’s inner face has its material away from the wall, either way it is drawn', () => {
    for (const [from, to] of [[{ x: 3.8, y: 20 }, { x: 3.6, y: 90 }], [{ x: 3.8, y: 90 }, { x: 3.6, y: 20 }]] as [P2, P2][]) {
      const d = ops.createDesign(PLY);
      const base = ops.addRootPanel(d, 0, 0, 160, 110);
      ops.addTray(d, base, 50);
      settle(d);
      const r = draw(d, base, 'standing', from, to);
      expect(r.a.x).toBeCloseTo(3, 6);
      const f = d.panels[r.id!].frame;
      const m = [f.u[1] * f.v[2] - f.u[2] * f.v[1], f.u[2] * f.v[0] - f.u[0] * f.v[2], f.u[0] * f.v[1] - f.u[1] * f.v[0]].map((x) => x * f.side);
      // the base's x runs along world x: the material points into the box (+x), not into the wall
      expect(m[0]).toBeCloseTo(1, 6);
    }
  });

  it('a flat board drawn into a box’s inside corner lands in it, and its sides on the walls are joined to them', () => {
    const d = ops.createDesign(PLY);
    const base = ops.addRootPanel(d, 0, 0, 160, 110);
    ops.addTray(d, base, 50);
    settle(d);
    const r = draw(d, base, 'flat', { x: 4.2, y: 4.4 }, { x: 60, y: 40 }, plain);
    near(r.a, { x: 3, y: 3 });
    const p = d.panels[r.id!];
    expect(p.place).toMatchObject({ x: 3, y: 3, pose: 'flat' });
    // two of its sides lie on walls' inner faces: joined to them (it lies on the base, which it is not joined to)
    const to = other(d, r.id!);
    expect(to).not.toContain(base);
    expect(to.length).toBe(2);
  });
});
