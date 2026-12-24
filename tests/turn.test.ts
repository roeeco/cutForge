// A board placed on another, turned about all three axes (the owner, 5 December 2026: "rotate added boards and dividers
// in all axes (gizmo needs an update as well)"): besides its turn on its host, it rolls (one end lifted, pivoting on
// the other) and tilts (a standing board leans on its bottom line; a flat one lifts its back or front), never sinking
// into its host; a divider only leans, and one crossing another only on
// plywood or thick corrugated (22 December 2026; what the slots do then: leaningCross.test.ts).
import { describe, expect, it } from 'vitest';
import { addDividerLine, addPlacedPanel, addRootPanel, autoConnect, createDesign, dividerCrossing, growPanel, leanBlocked, setPlacedTurn, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { frameNormal, matDir, toWorld } from '../src/model/frame';
import { TURN_MAX } from '../src/model/turn';
import { v3dot } from '../src/geom/v3';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const T = 3;

/** A 200 × 150 base, a 60 × 40 board lying on it at (50, 40), and a 80 × 50 board standing on it along y = 100. */
function boards() {
  const d = createDesign(PLY);
  const base = addRootPanel(d, 0, 0, 200, 150);
  solve(d);
  const flat = addPlacedPanel(d, { host: base, face: 1, x: 50, y: 40, rot: 0, pose: 'flat', side: 1 }, 60, 40)!;
  const stand = addPlacedPanel(d, { host: base, face: 1, x: 60, y: 100, rot: 0, pose: 'standing', side: 1 }, 80, 50)!;
  solve(d);
  autoConnect(d);
  return { d, base, flat, stand };
}
/** Height above the base's top face of a board's local point (x, y, z). */
const above = (d: Design, base: string, id: string, x: number, y: number, z = 0) => {
  const B = d.panels[base], p = d.panels[id];
  const top = toWorld(B.frame, 0, 0, T);
  const w = toWorld(p.frame, x, y, z);
  return v3dot([w[0] - top[0], w[1] - top[1], w[2] - top[2]], matDir(B.frame));
};
const sin = (deg: number) => Math.sin((deg * Math.PI) / 180), cos = (deg: number) => Math.cos((deg * Math.PI) / 180);

describe('a flat board', () => {
  it('tilted +: its front edge stays down, its back rises; −: the other way round', () => {
    const { d, base, flat } = boards();
    expect(setPlacedTurn(d, flat, { tilt: 30 })).toBe(true);
    expect(above(d, base, flat, 0, 0)).toBeCloseTo(0, 6);
    expect(above(d, base, flat, 60, 0)).toBeCloseTo(0, 6);
    expect(above(d, base, flat, 30, 40)).toBeCloseTo(40 * sin(30), 6);
    expect(setPlacedTurn(d, flat, { tilt: -30 })).toBe(true);
    expect(above(d, base, flat, 30, 40)).toBeCloseTo(0, 6);
    expect(above(d, base, flat, 30, 0)).toBeCloseTo(40 * sin(30), 6);
    // its back edge stays where it was on the base
    const p = d.panels[flat];
    expect(toWorld(p.frame, 0, 40)[0]).toBeCloseTo(toWorld(d.panels[base].frame, 50, 80)[0], 6);
  });

  it('rolled +: its left side stays down, its right rises; −: the other way round', () => {
    const { d, base, flat } = boards();
    setPlacedTurn(d, flat, { roll: 20 });
    expect(above(d, base, flat, 0, 20)).toBeCloseTo(0, 6);
    expect(above(d, base, flat, 60, 20)).toBeCloseTo(60 * sin(20), 6);
    setPlacedTurn(d, flat, { roll: -20 });
    expect(above(d, base, flat, 60, 20)).toBeCloseTo(0, 6);
    expect(above(d, base, flat, 0, 20)).toBeCloseTo(60 * sin(20), 6);
  });

  it('never sinks into its host, rolled and tilted together', () => {
    const { d, base, flat } = boards();
    for (const [roll, tilt] of [[15, 25], [-15, 25], [15, -25], [-40, -10]]) {
      setPlacedTurn(d, flat, { roll, tilt });
      for (const [x, y] of [[0, 0], [60, 0], [60, 40], [0, 40]]) for (const z of [0, T]) expect(above(d, base, flat, x, y, z)).toBeGreaterThan(-1e-6);
    }
  });
});

describe('a standing board', () => {
  it('tilted: it leans on its bottom line, toward its material side for +', () => {
    const { d, base, stand } = boards();
    const m0 = matDir(d.panels[stand].frame);
    const o0 = [...d.panels[stand].frame.o];
    expect(setPlacedTurn(d, stand, { tilt: 20 })).toBe(true);
    const p = d.panels[stand];
    expect(p.frame.o).toEqual(o0);
    expect(v3dot(p.frame.v, m0)).toBeCloseTo(sin(20), 9);
    expect(above(d, base, stand, 40, 50)).toBeCloseTo(50 * cos(20), 6);
    // still joined to its base, at an angle
    autoConnect(d);
    expect(Object.values(d.connections).some((c) => [c.a.panelId, c.b.panelId].includes(stand) && [c.a.panelId, c.b.panelId].includes(base))).toBe(true);
  });

  it('rolled: it stands on one end, the other lifted', () => {
    const { d, base, stand } = boards();
    setPlacedTurn(d, stand, { roll: 10 });
    expect(above(d, base, stand, 0, 0)).toBeCloseTo(0, 6);
    expect(above(d, base, stand, 80, 0)).toBeCloseTo(80 * sin(10), 6);
    // its plane is still upright: rolled in it
    expect(Math.abs(v3dot(frameNormal(d.panels[stand].frame), matDir(d.panels[base].frame)))).toBeLessThan(1e-9);
  });
});

describe('the turn itself', () => {
  it('is kept within ±TURN_MAX, and a turn back to 0 leaves nothing stored', () => {
    const { d, flat } = boards();
    setPlacedTurn(d, flat, { tilt: 120, roll: -100 });
    expect(d.panels[flat].place!.tilt).toBe(TURN_MAX);
    expect(d.panels[flat].place!.roll).toBe(-TURN_MAX);
    setPlacedTurn(d, flat, { tilt: 0 });
    expect('tilt' in d.panels[flat].place!).toBe(false);
    expect(d.panels[flat].place!.roll).toBe(-TURN_MAX);
    setPlacedTurn(d, flat, { roll: 0 });
    expect(d.panels[flat].place).toEqual({ host: d.panels[flat].place!.host, face: 1, x: 50, y: 40, rot: 0, pose: 'flat', side: 1 });
  });

  it('keeps the board its own size and outline (its parts are cut as before)', () => {
    const { d, stand } = boards();
    const before = JSON.stringify(d.panels[stand].sketch);
    setPlacedTurn(d, stand, { tilt: 25 });
    expect(d.panels[stand].w).toBe(80);
    expect(d.panels[stand].h).toBe(50);
    expect(JSON.stringify(d.panels[stand].sketch)).toBe(before);
  });
});

describe('a divider', () => {
  /** A 160 × 110 box with walls. */
  function box(m = PLY) {
    const d = createDesign(m);
    const base = addRootPanel(d, 0, 0, 160, 110);
    for (const e of [0, 1, 2, 3]) growPanel(d, base, e, { height: 50, angle: 90, dir: 'up', kind: 'finger' });
    autoConnect(d);
    return { d, base };
  }

  it('leans, still running from wall to wall; it does not roll', () => {
    const { d, base } = box();
    const a = addDividerLine(d, base, { x: 60, y: 10 }, { x: 60, y: 100 }, 35)!;
    solve(d);
    autoConnect(d);
    const w = d.panels[a].w;
    expect(setPlacedTurn(d, a, { tilt: 15 })).toBe(true);
    solve(d);
    expect(d.panels[a].place!.tilt).toBe(15);
    expect(d.panels[a].w).toBeCloseTo(w, 6);
    expect(setPlacedTurn(d, a, { roll: 10 })).toBe(false);
    expect(d.panels[a].place!.roll).toBeUndefined();
  });

  it.each([['ply-3', true], ['corr-4', true], ['corr-1.6', false], ['card-0.5', false]])('one crossing another in half-slots, on %s: %s', (m, leans) => {
    const { d, base } = box(MATERIALS.find((x) => x.id === m)!);
    const a = addDividerLine(d, base, { x: 60, y: 10 }, { x: 60, y: 100 }, 35)!;
    addDividerLine(d, base, { x: 10, y: 50 }, { x: 150, y: 50 }, 35);
    solve(d);
    autoConnect(d);
    expect(dividerCrossing(d, a)).toBe(true);
    expect(leanBlocked(d, a)).toBe(!leans);
    expect(setPlacedTurn(d, a, { tilt: 15 })).toBe(leans);
    expect(d.panels[a].place!.tilt).toBe(leans ? 15 : undefined);
  });
});
