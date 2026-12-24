// Moving a panel sticks to other panels' planes (flush faces, edges in line).
import { describe, expect, it } from 'vitest';
import { addPlacedPanel, addRootPanel, addTray, autoConnect, createDesign, growPanel, movePlaced, setMaterial, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { FLOOR_FRAME } from '../src/model/place';
import { moverSet, planeLines, snapFlush } from '../src/model/planeSnap';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('flush snapping', () => {
  it('a box moved towards another stops flush against its wall, and in line with it', () => {
    const d = createDesign();
    setMaterial(d, PLY);
    const a = addRootPanel(d, 0, 100, 100, 100);
    addTray(d, a, 40);
    const b = addRootPanel(d, 103, 100, 60, 100);
    solve(d);
    const movers = moverSet(d, [b]);
    expect(movers.has(b)).toBe(true);
    expect(movers.has(a)).toBe(false);
    const moving = planeLines(d, FLOOR_FRAME, (id) => movers.has(id)), targets = planeLines(d, FLOOR_FRAME, (id) => !movers.has(id));
    // 3 mm right of the box; dragged 2 mm towards it (and 1.2 mm off its front line): it lands touching, its front edge in line
    const s = snapFlush(moving, targets, -2, 1.2, 4)!;
    expect(s).toBeTruthy();
    expect(s.dx).toBeCloseTo(-3, 6);
    expect(s.dy).toBeCloseTo(0, 6);
    expect(s.lines).toHaveLength(2);
    // out of reach: nothing
    expect(snapFlush(moving, targets, 20, 30, 4)).toBeNull();
  });

  it('a panel standing on a base slides flush against a wall', () => {
    const d = createDesign();
    setMaterial(d, PLY);
    const base = addRootPanel(d, 0, 100, 150, 100);
    addTray(d, base, 40);
    const st = addPlacedPanel(d, { host: base, face: 1, x: 60, y: 20, rot: 90, pose: 'standing', side: 1 }, 40, 30)!;
    solve(d);
    const H = d.panels[base].frame;
    const movers = moverSet(d, [st]);
    const moving = planeLines(d, H, (id) => movers.has(id)), targets = planeLines(d, H, (id) => !movers.has(id) && id !== base);
    // the left wall's inside face is at x = 3; the panel's faces at 60 and 63: dragged to 4.5 mm away it lands on 3
    const s = snapFlush(moving, targets, -55.5, 0, 3)!;
    expect(s.dx).toBeCloseTo(-57, 6);
  });

  // the owner, 22 December 2026: "when moving a board it should snap to others then connect to them, such as happening
  // when sizing the board"
  it('a standing board moved up to a wall end first lands on the wall and is joined to it', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 200, 120);
    const wall = growPanel(d, base, 'e1', { height: 60, angle: 90, dir: 'up', kind: 'finger' })!.panelId;
    const id = addPlacedPanel(d, { host: base, face: 1, x: 90, y: 50, rot: 0, pose: 'standing', side: 1 }, 100, 40)!;
    solve(d);
    autoConnect(d);
    const joined = () => Object.values(d.connections).some((c) => [c.a.panelId, c.b.panelId].sort().join() === [id, wall].sort().join() && !c.broken);
    expect(joined()).toBe(false);
    const H = d.panels[base].frame, movers = moverSet(d, [id]);
    // its end is at 190, the wall's inside face at 197: dragged to 1.6 mm short of it, and 5.3 mm along the wall
    const s = snapFlush(planeLines(d, H, (x) => movers.has(x)), planeLines(d, H, (x) => !movers.has(x)), 5.4, 5.3, 3, Math.round)!;
    expect(s.dx).toBeCloseTo(7, 6);
    // along the wall it keeps to the grid
    expect(s.dy).toBeCloseTo(5, 6);
    movePlaced(d, id, s.dx, s.dy);
    autoConnect(d);
    expect(joined()).toBe(true);
    // and moved away, it comes off
    movePlaced(d, id, -20, 0);
    autoConnect(d);
    expect(joined()).toBe(false);
  });

  it('a contact that makes a joint wins over a line-up a little nearer', () => {
    const moving: [{ x: number; y: number }, { x: number; y: number }, 'end'][] = [[{ x: 0, y: 0 }, { x: 0, y: 3 }, 'end']];
    const face = [{ x: 2, y: -20 }, { x: 2, y: 20 }, 'face'] as const, end = [{ x: -1.5, y: 0 }, { x: -1.5, y: 3 }, 'end'] as const;
    expect(snapFlush(moving, [[...face], [...end]], 0, 0, 3)!.dx).toBeCloseTo(2, 9);
    // but not over one that is much nearer
    expect(snapFlush(moving, [[...face], [{ x: -0.2, y: 0 }, { x: -0.2, y: 3 }, 'end']], 0, 0, 3)!.dx).toBeCloseTo(-0.2, 9);
  });
});
