// M3 (mech_and_optimise plan), *Two guides*: a board slides on two split pins in one slot through the board under it.
// Stroke L − W − S; the slot's ends stop it; a board in the way stops it short; a drawn slot is used, not duplicated.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addDetail, addPlacedOutline, addRootPanel, createDesign, solve } from '../src/model/ops';
import { addSlide, slideOffer, type SlideOffer } from '../src/model/slide';
import { motionPose, applyM } from '../src/model/motionPose';
import { motionIssues, slideRange } from '../src/model/motionChecks';
import { hardwareList, removeMotion } from '../src/model/motionOps';
import { checkDesign } from '../src/model/check';
import { boreDiameter } from '../src/model/motion';
import { toWorld } from '../src/model/frame';
import type { Slide } from '../src/model/motionTypes';

const PLY = MATERIALS.find((m) => m.kind === 'plywood')!;
const rect = (x: number, y: number, w: number, h: number) => ({ kind: 'poly' as const, pts: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] });

function setup() {
  const d = createDesign(PLY);
  const base = addRootPanel(d, 0, 0, 200, 60);
  const car = addPlacedOutline(d, base, 1, rect(80, 15, 40, 30))!;
  return { d, base, car };
}

describe('a board sliding on two pins in a slot', () => {
  it('runs along the longer way, its slot as long as the board allows, stroke L − W − S', () => {
    const { d, base, car } = setup();
    const o = slideOffer(d, car) as SlideOffer;
    expect(o.ok).toBe(true);
    expect(o.dir).toEqual({ x: 1, y: 0 });
    expect(o.spacing).toBeGreaterThanOrEqual(2 * boreDiameter(o.plan.fastener, true));
    // symmetric on a symmetric board
    expect(Math.abs(o.back - o.fwd)).toBeLessThan(0.6);
    const id = addSlide(d, o);
    const m = d.motions![id] as Slide;
    expect(m.bores.map((b) => b.ownership)).toEqual(['generated', 'generated', 'generated']);
    const slot = d.panels[base].details.find((x) => x.id === m.bores[2].detail)!;
    expect(slot).toMatchObject({ shape: 'roundrect', op: 'cut' });
    const W = boreDiameter(m.pin, true);
    expect(slot.h).toBeCloseTo(W, 6);
    expect(slot.r).toBeCloseTo(W / 2, 6);
    expect(slot.w - slot.h - o.spacing).toBeCloseTo(o.back + o.fwd, 3);
    // the pins' holes in the carriage, S apart
    const holes = d.panels[car].details.filter((x) => x.shape === 'circle');
    expect(holes).toHaveLength(2);
    expect(Math.hypot(holes[0].cx - holes[1].cx, holes[0].cy - holes[1].cy)).toBeCloseTo(o.spacing, 6);
    // nothing in the way: the slot's ends are its stops
    const r = slideRange(d, m);
    expect(r.fwd).toBeCloseTo(m.axis.fwd, 3);
    expect(r.back).toBeCloseTo(m.axis.back, 3);
    expect(motionIssues(d)).toEqual([]);
    expect(() => checkDesign(JSON.parse(JSON.stringify(d)))).not.toThrow();
    expect(hardwareList(d)).toEqual([{ kind: 'splitPin', diameter: m.pin.diameter, length: m.pin.length, count: 2 }]);
    // the pose: straight along the base's own x
    const P = d.panels[car];
    const q = toWorld(P.frame, 0, 0, 0);
    const moved = applyM(motionPose(d, m, 25)!.M, q);
    const B = d.panels[base].frame;
    expect((moved[0] - q[0]) * B.u[0] + (moved[1] - q[1]) * B.u[1] + (moved[2] - q[2]) * B.u[2]).toBeCloseTo(25, 6);
    // Remove: the slot and the pins' holes go
    removeMotion(d, id);
    expect(d.panels[base].details).toHaveLength(0);
    expect(d.panels[car].details).toHaveLength(0);
  });

  it('a board in the way stops it short, and says which', () => {
    const { d, car } = setup();
    const wall = addPlacedOutline(d, d.order[0], 1, rect(150, 5, 10, 50))!;
    const id = addSlide(d, slideOffer(d, car) as SlideOffer);
    const m = d.motions![id] as Slide;
    const r = slideRange(d, m);
    // the carriage's right side is at 120: 30 mm to the wall
    expect(r.fwd).toBeGreaterThan(28.5);
    expect(r.fwd).toBeLessThanOrEqual(30);
    expect(r.hit).toEqual({ mover: car, obstacle: wall });
  });

  it('uses a slot the student drew, with the stroke the formula gives (L 80, S as offered)', () => {
    const { d, base, car } = setup();
    // a 4 mm slot, 80 long, under the carriage's middle
    const sid = addDetail(d, base, 'roundrect', 'cut', 100, 30, 80, 4, 'own')!;
    d.panels[base].details.find((x) => x.id === sid)!.r = 2;
    solve(d);
    const o = slideOffer(d, car) as SlideOffer;
    expect(o.ok).toBe(true);
    expect(o.slot).toBe(sid);
    expect(o.back + o.fwd).toBeCloseTo(80 - 4 - o.spacing, 3);
    const id = addSlide(d, o);
    expect(d.panels[base].details).toHaveLength(1);
    removeMotion(d, id);
    // the student's slot stays
    expect(d.panels[base].details.map((x) => x.id)).toEqual([sid]);
  });

  it('the plan\'s figure: L 80, D 4 (a 4 mm pin in its slot), S 20 gives 56 mm', () => {
    const L = 80, D = 4, S = 20;
    expect(L - D - S).toBe(56);
  });

  it('refuses a carriage too small for two pins, and a board with no room for a slot', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 40, 30);
    // a carriage too small for two pins
    const car = addPlacedOutline(d, base, 1, rect(15, 10, 9, 9))!;
    expect(slideOffer(d, car)).toMatchObject({ ok: false, reason: 'noRoomPins' });
    // and one with no room in its board for a slot any way
    const d2 = createDesign(PLY);
    const b2 = addRootPanel(d2, 0, 0, 40, 30);
    for (const y of [3, 9, 15, 21, 27]) addDetail(d2, b2, 'rect', 'cut', 20, y, 38, 1);
    const c2 = addPlacedOutline(d2, b2, 1, rect(5, 5, 30, 20))!;
    expect(slideOffer(d2, c2)).toMatchObject({ ok: false });
  });
});
