// What a board being dragged lands on and will be joined to, and a shape snapping to the other boards on a face (the
// owner, 22 December 2026).
import { beforeEach, describe, expect, it } from 'vitest';
import { addDivider, addPlacedPanel, addRootPanel, autoConnect, createDesign, growPanel, solve } from '../src/model/ops';
import { movePlaced } from '../src/model/ops';
import { joinsMade } from '../src/model/landing';
import { onionSkin } from '../src/model/onion';
import { resizeFrom, sizeLanding } from '../src/model/resize';
import { snapBox, snapContext } from '../src/model/snap';
import { MATERIALS } from '../src/model/materials';
import type { Design } from '../src/model/types';

const PLY = MATERIALS[3], T = PLY.thickness;
let d: Design, base: string, wall: string, id: string;
const copy = (x: Design): Design => JSON.parse(JSON.stringify(x));
beforeEach(() => {
  d = createDesign(PLY);
  base = addRootPanel(d, 0, 0, 200, 120);
  wall = growPanel(d, base, 'e1', { height: 60, angle: 90, dir: 'up', kind: 'finger' })!.panelId;
  solve(d);
  id = addPlacedPanel(d, { host: base, face: 1, x: 60, y: 50, rot: 0, pose: 'standing', side: 1 }, 100, 40)!;
  autoConnect(d);
});

describe('what a dragged board will be joined to', () => {
  const moved = (dx: number) => {
    const x = copy(d);
    movePlaced(x, id, dx, 0);
    solve(x);
    autoConnect(x);
    return x;
  };
  it('names the wall it lands on, once, and not the base it was joined to already', () => {
    expect(joinsMade(d, moved(10), [id])).toEqual([]);
    const j = joinsMade(d, moved(200 - T - 160), [id]);
    expect(j.map((x) => x.other)).toEqual([wall]);
  });
  it('dragged from the start joined, says nothing new', () => {
    const on = moved(200 - T - 160);
    expect(joinsMade(on, copy(on), [id])).toEqual([]);
  });
});

describe('the line a resized board lands on', () => {
  it('is the top of the wall it runs through, at that height only', () => {
    const y = copy(d);
    movePlaced(y, id, 60, 0); // through the wall
    const size = resizeFrom(copy(y), id, 'top', 58, 4);
    const top = sizeLanding(y, id, 'top', size, 4);
    expect(top.length).toBeGreaterThan(0);
    const level = y.panels[id].frame.o[1] + size;
    for (const [a, b] of top) expect([a[1], b[1]]).toEqual([expect.closeTo(level, 5), expect.closeTo(level, 5)]);
    expect(sizeLanding(y, id, 'top', 50, 4)).toEqual([]);
    // let go with Shift: nothing is lit, even at that very height
    expect(sizeLanding(y, id, 'top', size, 0)).toEqual([]);
  });
});

describe('a shape on a face, by the other boards', () => {
  it('lines up with a divider’s side and middle, and centres between it and a wall; without them, does not', () => {
    addDivider(d, base, 'e3', 80, 40);
    const on = onionSkin(d, base);
    const band = on.find((o) => o.id !== wall && o.id !== id)!;
    const xs = band.pts.map((q) => q.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const box = (cx: number, w = 10) => ({ minX: cx - w / 2, maxX: cx + w / 2, minY: 80, maxY: 90 });
    const at = (cx: number, boards = on, w = 10) => cx + snapBox(snapContext(d, base, new Set(), boards)!, box(cx, w), 1.5).dx;
    expect(at(x1 + 6)).toBeCloseTo(x1 + 5, 6);
    expect(at((x0 + x1) / 2 + 0.4)).toBeCloseTo((x0 + x1) / 2, 6);
    expect(at(x1 + 6, [])).toBeCloseTo(x1 + 6, 6);
    // midway between the divider and the wall on the right
    const right = Math.min(...on.find((o) => o.id === wall)!.pts.map((q) => q.x));
    const mid = (x1 + right) / 2;
    expect(at(mid + 0.8, on, 17)).toBeCloseTo(mid, 6);
  });
});
