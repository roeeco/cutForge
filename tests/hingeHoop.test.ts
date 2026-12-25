// The hoop a grown wall is bent by: where the wall can go, and where it stops.
import { describe, expect, it } from 'vitest';
import { checkHinge, hingeRuns, norm360, turnHinge, type HingeZone } from '../src/model/hinge';
import { onArcs, openArcs } from '../src/views/HingeHoop';
import { addRootPanel, createDesign } from '../src/model/ops';

/** A board on the floor: 10° to 180° is open. */
const floor = (h: number): HingeZone => (h < 10 || h > 180 ? 'bad' : h <= 90 ? 'ok' : 'support');
/** A board up in the air: all but the 20° through itself. */
const air = (h: number): HingeZone => (h < 10 || h > 350 ? 'bad' : 'ok');

describe('turning a wall on its hinge', () => {
  it('goes where it is asked, and stops at the board and at the floor', () => {
    expect(turnHinge(90, 45, floor)).toEqual({ at: 45, stopped: false });
    expect(turnHinge(90, -40, floor)).toEqual({ at: 10, stopped: true });
    expect(turnHinge(90, 300, floor)).toEqual({ at: 180, stopped: true });
    // an angle between whole degrees
    expect(turnHinge(79.995, 80.5, floor)).toEqual({ at: 80.5, stopped: false });
    expect(turnHinge(90, 90, floor)).toEqual({ at: 90, stopped: false });
  });
  it('does not pass through its own board to hang on the other side, but goes round the outside', () => {
    expect(turnHinge(90, -90, air)).toEqual({ at: 10, stopped: true });
    expect(turnHinge(90, 270, air)).toEqual({ at: 270, stopped: false });
    // hanging down, on past 360
    expect(turnHinge(270, 400, air)).toEqual({ at: 350, stopped: true });
  });
  it('a wall already where it cannot be can be turned out of there', () => {
    expect(turnHinge(5, 60, floor)).toEqual({ at: 60, stopped: false });
    expect(turnHinge(5, 2, floor)).toEqual({ at: 5, stopped: true });
  });
});

describe('the hoop is drawn where the wall can go', () => {
  it('finds the ends to half a degree', () => {
    const arcs = openArcs(hingeRuns(floor));
    expect(arcs).toHaveLength(1);
    expect(Math.abs(arcs[0][0] - 10)).toBeLessThanOrEqual(0.6);
    expect(Math.abs(arcs[0][1] - 180)).toBeLessThanOrEqual(0.6);
    const all = hingeRuns(floor);
    expect(all[0].a0).toBe(0);
    expect(all[all.length - 1].a1).toBe(360);
    all.slice(1).forEach((r, i) => expect(r.a0).toBe(all[i].a1));
  });
  it('joins an arc across 0°', () => {
    const arcs = openArcs(hingeRuns((h) => (h > 100 && h < 300 ? 'bad' : 'ok')));
    expect(arcs).toHaveLength(1);
    expect(arcs[0][1]).toBeGreaterThan(360);
    expect(onArcs(20, arcs)).toBe(20);
    expect(onArcs(-10, arcs)).toBe(-10);
    expect(Math.abs(norm360(onArcs(130, arcs)) - 100)).toBeLessThanOrEqual(0.6);
  });
  it('puts a place off the hoop at its nearest end', () => {
    const arcs = openArcs(hingeRuns(floor));
    expect(onArcs(200, arcs)).toBe(arcs[0][1]);
    expect(onArcs(-30, arcs)).toBe(arcs[0][0]);
    expect(onArcs(5, [])).toBe(5);
  });
  it('a real board on the floor: open from just off the board to flat', () => {
    const d = createDesign();
    const base = addRootPanel(d, 0, 0, 160, 110);
    const arcs = openArcs(hingeRuns((h) => checkHinge(d, base, 'e0', h, 60).zone));
    expect(arcs).toHaveLength(1);
    expect(Math.abs(arcs[0][0] - 10)).toBeLessThanOrEqual(0.6);
    expect(Math.abs(arcs[0][1] - 180)).toBeLessThanOrEqual(1.5);
  });
});
