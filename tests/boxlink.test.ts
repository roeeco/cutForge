// The owner, 5 December 2026: "people are unaware you need to choose the base for changing the general settings of the
// packaging that is made of it". Every other board of a box links to its base's card (`boxBaseOf`).
import { describe, expect, it } from 'vitest';
import * as ops from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { boxBaseOf, trayWalls } from '../src/model/trays';
import { wallRecipe } from '../src/easy/recipes';
import { settle } from './qa/promises';

const [CARD, , , PLY] = MATERIALS;

describe('a board of a box links to the box', () => {
  it('walls, a divider and a lid grown off a wall lead to the base; the base and a loose board lead nowhere', () => {
    const d = ops.createDesign(PLY);
    const base = ops.addRootPanel(d, 0, 0, 160, 110);
    const tr = ops.addTray(d, base, 50)!;
    settle(d);
    const walls = trayWalls(d, tr);
    expect(walls.length).toBe(4);
    for (const w of walls) expect(boxBaseOf(d, w)).toBe(base);
    const div = ops.addDivider(d, base, 0, 50, 40)!;
    expect(boxBaseOf(d, div)).toBe(base);
    const lid = wallRecipe(d, walls[0], 'e2', 110)!;
    expect(boxBaseOf(d, lid)).toBe(base);
    expect(boxBaseOf(d, base)).toBeNull();
    const loose = ops.addRootPanel(d, 400, 0, 50, 50);
    expect(boxBaseOf(d, loose)).toBeNull();
  });

  it("a carton's tuck top leads to the carton's base", () => {
    const d = ops.createDesign(CARD);
    const base = ops.addRootPanel(d, 0, 0, 80, 60);
    const t = ops.addTray(d, base, 50)!;
    ops.setTrayEnds(d, t, { top: 'tuck' });
    settle(d);
    const parts = d.order.filter((id) => id.startsWith(`${t}/`));
    expect(parts.length).toBeGreaterThan(0);
    for (const id of parts) expect(boxBaseOf(d, id)).toBe(base);
  });
});
