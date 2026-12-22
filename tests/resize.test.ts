// Resizing a board from any of its sides (the owner, 5 December 2026: "change its size from all edges (can be
// overridden with shift)"): the side across stays put; the side pulled snaps to the host's edges and the boards
// around it, Shift: not.
import { describe, expect, it } from 'vitest';
import { addDividerLine, addPlacedPanel, addRootPanel, autoConnect, createDesign, growPanel, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { toWorld } from '../src/model/frame';
import { pullHeight, resizableFromAnySide, resizeFrom, resizeSides, snapSize } from '../src/model/resize';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

/** A 200 × 150 base with a 60 × 40 board lying on it at (50, 40). */
function board() {
  const d = createDesign(PLY);
  const base = addRootPanel(d, 0, 0, 200, 150);
  solve(d);
  const id = addPlacedPanel(d, { host: base, face: 1, x: 50, y: 40, rot: 0, pose: 'flat', side: 1 }, 60, 40)!;
  solve(d);
  return { d, base, id };
}
/** A board's corners in world coordinates, rounded. */
const corners = (d: Design, id: string) => {
  const p = d.panels[id];
  return [toWorld(p.frame, 0, 0), toWorld(p.frame, p.w, p.h)].map((w) => w.map((x) => Math.round(x * 100) / 100));
};

describe('from any side', () => {
  it('which boards, and which sides', () => {
    const { d, base, id } = board();
    expect(resizableFromAnySide(d, id)).toBe(true);
    expect(resizableFromAnySide(d, base)).toBe(true);
    expect(resizeSides(d.panels[id])).toEqual(['left', 'right', 'bottom', 'top']);
  });

  it('the right side: the left stays; the left side: the right stays', () => {
    const { d, id } = board();
    const [a0, b0] = corners(d, id);
    expect(resizeFrom(d, id, 'right', 80)).toBe(80);
    let [a, b] = corners(d, id);
    expect(a).toEqual(a0);
    expect(b[0] - a[0]).toBeCloseTo(80, 2);
    expect(resizeFrom(d, id, 'left', 100)).toBe(100);
    [a, b] = corners(d, id);
    // the right side where it was after the first pull
    expect(b[0]).toBeCloseTo(a0[0] + 80, 2);
    expect(b[0] - a[0]).toBeCloseTo(100, 2);
    void b0;
  });

  it('the front and back: the other one stays', () => {
    const { d, id } = board();
    const [, b0] = corners(d, id);
    resizeFrom(d, id, 'bottom', 70);
    const [a, b] = corners(d, id);
    expect(b).toEqual(b0);
    expect(Math.abs(b[2] - a[2])).toBeCloseTo(70, 2);
  });

  it("snaps to the host's edge within the tolerance; with none (Shift) it does not", () => {
    const { d, id } = board();
    // the base's right edge is 150 mm from the board's left side
    expect(snapSize(d, d.panels[id], 'right', 147, 4)).toBeCloseTo(150, 3);
    expect(snapSize(d, d.panels[id], 'right', 140, 4)).toBeNull();
    expect(resizeFrom(d, id, 'right', 147, 4)).toBeCloseTo(150, 3);
    const e = board();
    expect(resizeFrom(e.d, e.id, 'right', 147, 0)).toBe(147);
    // from the left: the base's left edge is 50 + 60 = 110 from its right side
    const f = board();
    expect(resizeFrom(f.d, f.id, 'left', 108, 4)).toBeCloseTo(110, 3);
    expect(f.d.panels[f.id].place!.x).toBeCloseTo(0, 3);
  });

  it('snaps to a board standing beside it', () => {
    const { d, base, id } = board();
    addPlacedPanel(d, { host: base, face: 1, x: 140, y: 10, rot: 90, pose: 'standing', side: 1 }, 100, 30);
    solve(d);
    const v = snapSize(d, d.panels[id], 'right', 88, 4);
    expect(v).not.toBeNull();
    expect(Math.abs(v! - 90)).toBeLessThan(3.5);
  });

  it('pulled from its left or front, what stands on it and what is cut into it stay where they are', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 200, 150);
    solve(d);
    const dv = addDividerLine(d, base, { x: 80, y: 10 }, { x: 80, y: 140 }, 30)!;
    const on = addPlacedPanel(d, { host: base, face: 1, x: 120, y: 30, rot: 0, pose: 'flat', side: 1 }, 40, 30)!;
    solve(d);
    d.panels[base].details.push({ id: 'h1', shape: 'circle', op: 'cut', cx: 160, cy: 100, w: 10, h: 10 });
    // the divider's line (its ends run to the base's edges, so they move with them)
    const world = () => [toWorld(d.panels[base].frame, d.panels[dv].divider!.at.x, d.panels[dv].divider!.at.y), toWorld(d.panels[on].frame, 0, 0), toWorld(d.panels[base].frame, d.panels[base].details[0].cx, d.panels[base].details[0].cy)].map((w) => w.map((x) => Math.round(x * 100) / 100));
    const w0 = world();
    resizeFrom(d, base, 'left', 230);
    resizeFrom(d, base, 'bottom', 170);
    expect(d.panels[base].w).toBeCloseTo(230, 6);
    expect(world()).toEqual(w0);
  });

  it('a board lying on the floor, from its left: its right side stays', () => {
    const d = createDesign(PLY);
    const id = addRootPanel(d, 0, 0, 100, 60);
    solve(d);
    const [, b0] = corners(d, id);
    resizeFrom(d, id, 'left', 130);
    const [a, b] = corners(d, id);
    expect(b[0]).toBeCloseTo(b0[0], 2);
    expect(b[0] - a[0]).toBeCloseTo(130, 2);
  });
});

// The owner, 22 December 2026: "resizing should snap to edges even when board is crossing snapping point from one axis"
// (a board run through two walls, its top a little under theirs).
describe('a board that touches or crosses others', () => {
  /** A 90-high wall across a 200 × 150 base at x = 100, and a 200-long board standing at y = 70, through it and past it. */
  function crossed() {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 200, 150);
    solve(d);
    const wall = addPlacedPanel(d, { host: base, face: 1, x: 100, y: 0, rot: 90, pose: 'standing', side: 1 }, 150, 90)!;
    const id = addPlacedPanel(d, { host: base, face: 1, x: 30, y: 70, rot: 0, pose: 'standing', side: 1 }, 120, 60)!;
    solve(d);
    autoConnect(d);
    return { d, base, wall, id };
  }

  it('its top snaps to the top of the wall it runs through; not with Shift, not out of reach', () => {
    const { d, id } = crossed();
    expect(resizeFrom(d, id, 'top', 87.5, 4)).toBeCloseTo(90, 6);
    expect(resizeFrom(d, id, 'top', 87.5, 0)).toBeCloseTo(87.5, 6);
    expect(resizeFrom(d, id, 'top', 80, 4)).toBeCloseTo(80, 6);
  });

  it('its ends snap to both faces of that wall, pulled back over it', () => {
    const { d, wall, id } = crossed();
    // the board starts at x = 30; the wall is 3 mm thick, with one face at x = 100
    const q = d.panels[wall], xs = [0, 3].map((z) => toWorld(q.frame, 0, 0, z)[0] - toWorld(d.panels[id].frame, 0, 0)[0]).sort((m, n) => m - n);
    expect(xs[1] - xs[0]).toBeCloseTo(3, 6);
    expect(snapSize(d, d.panels[id], 'right', xs[0] - 1, 4)).toBeCloseTo(xs[0], 6);
    expect(snapSize(d, d.panels[id], 'right', xs[1] + 1, 4)).toBeCloseTo(xs[1], 6);
  });

  it('a wall somewhere else on the base is no target for its height', () => {
    const { d, base, id } = crossed();
    addPlacedPanel(d, { host: base, face: 1, x: 10, y: 0, rot: 90, pose: 'standing', side: 1 }, 40, 75);
    solve(d);
    expect(resizeFrom(d, id, 'top', 74, 4)).toBeCloseTo(74, 6);
  });

  it('a wall grown on the base: its height snaps to the board it meets, and does not cling to its own', () => {
    const { d, base } = crossed();
    const w = growPanel(d, base, 'e0', { height: 60, angle: 90, dir: 'up', kind: 'finger' })!.panelId;
    autoConnect(d);
    // it starts under the 3 mm base, the other wall on top of it: level at 93
    expect(pullHeight(d, w, 91, 4)).toBeCloseTo(93, 6);
    expect(pullHeight(d, w, 91, 4)).toBeCloseTo(91, 6);
  });
});
