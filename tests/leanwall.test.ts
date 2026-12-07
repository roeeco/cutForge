// A wall kept at the edge by a design-wide joint change stays seated on its neighbours (milestones 23–24, 135).
// On card, a wall leaning at 70° between two side walls cannot take tabs and slots; the side walls can, and stand in
// from the base's edge for their slots. The leaning wall used to keep running to the base's corners, through the
// side walls: its two edge-on-face joints with them were dropped and the two collided.
import { describe, expect, it } from 'vitest';
import { addRootPanel, autoConnect, createDesign, growPanel, setAllJoints, setConnection, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { validate } from '../src/model/validate';
import { seamTypeOf } from '../src/model/seams';
import { maxOverlap } from './solid';
import type { Design } from '../src/model/types';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;

/** What the store does after every edit (`guarded` in store.ts). */
const settle = (d: Design) => {
  solve(d);
  autoConnect(d);
};

function leaningBox() {
  const d = createDesign(CARD);
  const base = addRootPanel(d, -40, 30, 80, 60);
  const sides: string[] = [];
  for (const e of [1, 2, 3]) sides.push(growPanel(d, base, e, { height: 40, angle: 90, dir: 'up', kind: 'fold' })!.panelId);
  const lean = growPanel(d, base, 0, { height: 30, angle: 70, dir: 'up', kind: 'fold' })!;
  settle(d);
  return { d, base, sides, lean };
}
/** The leaning wall's edge-on-face joints: its ends standing on the side walls' faces. */
const leanSeats = (d: Design, lean: string) =>
  Object.values(d.connections)
    .filter((c) => !c.grown && seamTypeOf(c) === 'face' && c.a.panelId === lean)
    .map((c) => c.b.panelId)
    .sort();
const BOX: [[number, number, number], [number, number, number]] = [[-42, -1, -32], [42, 42, 32]];

describe('a wall kept at the edge by Wall to base → Tabs and slots', () => {
  it('stays seated on the side walls that stand in, without colliding', () => {
    const { d, sides, lean } = leaningBox();
    const [right, , left] = sides;
    expect(leanSeats(d, lean.panelId)).toEqual([left, right].sort());
    expect(validate(d)).toEqual([]);
    expect(d.panels[lean.panelId].w).toBeCloseTo(80, 6);

    const r = setAllJoints(d, 'base', 'tabslot');
    settle(d);
    // the three square walls change and stand in, and so do the 70° wall's two seats on the side walls (glued by
    // default since 6 December 2026); the 70° wall keeps its fold
    expect(r).toMatchObject({ changed: 5, kept: 1 });
    expect(d.connections[lean.connectionId].kind).toBe('fold');
    expect(d.panels[right].frame.o[0]).toBeCloseTo(38.45, 6);
    // its ends move in with the side walls' outer faces, and stand on them again
    expect(d.panels[lean.panelId].w).toBeCloseTo(80 - 2 * 1.55, 6);
    expect(d.panels[lean.panelId].frame.o[0]).toBeCloseTo(-38.45, 6);
    expect(leanSeats(d, lean.panelId)).toEqual([left, right].sort());
    expect(Object.values(d.connections).filter((c) => c.a.panelId === lean.panelId || c.b.panelId === lean.panelId).every((c) => !c.broken)).toBe(true);
    expect(validate(d).filter((m) => m.key === 'val.collide')).toEqual([]);
    expect(validate(d)).toEqual([]);
    expect(maxOverlap(d, ...BOX, 0.5)).toBe(1);
    // solving again changes nothing
    const once = JSON.stringify(d);
    settle(d);
    expect(JSON.stringify(d)).toBe(once);
  });

  it('follows the side walls back out when they fold again', () => {
    const { d, sides, lean } = leaningBox();
    setAllJoints(d, 'base', 'tabslot');
    settle(d);
    setAllJoints(d, 'base', 'fold');
    settle(d);
    expect(d.panels[sides[0]].frame.o[0]).toBeCloseTo(40, 6);
    expect(d.panels[lean.panelId].w).toBeCloseTo(80, 6);
    expect(d.connections[lean.connectionId].span).toBeUndefined();
    expect(leanSeats(d, lean.panelId)).toEqual([sides[0], sides[2]].sort());
    expect(validate(d)).toEqual([]);
  });

  it('a partial width set by hand is kept as it is', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, -40, 30, 80, 60);
    for (const e of [1, 3]) growPanel(d, base, e, { height: 40, angle: 90, dir: 'up', kind: 'fold' });
    const lean = growPanel(d, base, 0, { height: 30, angle: 70, dir: 'up', kind: 'fold', span: [20, 60] })!;
    settle(d);
    setAllJoints(d, 'base', 'tabslot');
    settle(d);
    expect(d.panels[lean.panelId].w).toBeCloseTo(40, 6);
    expect(d.panels[lean.panelId].frame.o[0]).toBeCloseTo(-20, 6);
  });

  it('an upright wall beside one that stands in runs on past it: the other ends on its face, as before', () => {
    const { d, sides } = leaningBox();
    const [right, back] = sides;
    const backJoint = Object.values(d.connections).find((c) => c.grown && c.b.panelId === back)!;
    setConnection(d, backJoint.id, { kind: 'tabslot' });
    settle(d);
    expect(d.panels[back].frame.o[2]).toBeCloseTo(-28.45, 6);
    expect(d.panels[right].w).toBeCloseTo(60, 6);
    expect(Object.values(d.connections).some((c) => !c.grown && seamTypeOf(c) === 'face' && c.a.panelId === back && c.b.panelId === right)).toBe(true);
    expect(validate(d)).toEqual([]);
  });
});

