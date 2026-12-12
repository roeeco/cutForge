// M4-M5: Spur gear pairs (a = m*(z1+z2)/2 + play, ratio = -z1/z2), Rack & Pinion (dx = sign*(m*z/2)*dtheta + clamping),
// and 2D laser-cuttable 90° Crown Gear + spur pinion coupling.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addPartBoard, addRootPanel, createDesign, solve } from '../src/model/ops';
import { partOutline } from '../src/model/parts';
import { addSlideMotion, addSpinMotion } from '../src/model/motion';
import { addMatchingGear, addMatchingRack, coupleCrownGear, coupleRackPinion, coupleSpurGears, spurCenterDistance } from '../src/model/gearMesh';
import { resolveTrialValues } from '../src/views/motionPose';
import { prepareExport } from '../src/export/prepare';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('M4-M5: spur gears, edge rack, and 90° crown gear', () => {
  it('couples 18/36-tooth module-2 spur gears at 54.3 mm center distance with Δθ₂ = -0.5·Δθ₁ and via addMatchingGear', () => {
    expect(spurCenterDistance(2, 18, 36, 0.3)).toBeCloseTo(54.3, 4);

    const d = createDesign(PLY);
    const frame = addRootPanel(d, 0, 0, 160, 120);
    const g1Id = addPartBoard(d, { kind: 'gear', p: { module: 2, teeth: 18, angle: 20, bore: 4.6, boreKind: 'round', backlash: 0.2 } }, 0, 200)!;
    const g2Id = addPartBoard(d, { kind: 'gear', p: { module: 2, teeth: 36, angle: 20, bore: 4.6, boreKind: 'round', backlash: 0.2 } }, 100, 200)!;
    solve(d);

    const m1 = addSpinMotion(d, frame, g1Id, { at: { x: 40, y: 60 }, moverAt: d.panels[g1Id].part!.center })!;
    const m2 = addSpinMotion(d, frame, g2Id, { at: { x: 80, y: 60 }, moverAt: d.panels[g2Id].part!.center })!;
    const cp = coupleSpurGears(d, m1.id, m2.id, { meshPlay: 0.3 })!;

    expect(cp.kind).toBe('spurGear');
    expect(cp.ratio).toBeCloseTo(-0.5, 4);
    expect(Math.hypot(m2.at.x - m1.at.x, m2.at.y - m1.at.y)).toBeCloseTo(54.3, 3);

    const resolved = resolveTrialValues(d, { [m1.id]: 60 });
    expect(resolved[m2.id]).toBeCloseTo(-30, 3);

    // One-click addMatchingGear builds a coupled matching spur gear board
    const matched = addMatchingGear(d, m1.id, 24, { angleDeg: 90 })!;
    expect(matched).toBeTruthy();
    expect(d.panels[matched.panelId]?.part?.kind).toBe('gear');
    const mMatched = d.motions![matched.motionId]!;
    expect(mMatched.kind).toBe('spin');
    if (mMatched.kind === 'spin') {
      expect(Math.hypot(mMatched.at.x - m1.at.x, mMatched.at.y - m1.at.y)).toBeCloseTo(
        spurCenterDistance(2, 18, 24, 0.3),
        3,
      );
    }
    // One-click addMatchingRack builds a coupled rack slider below the pinion
    const rack = addMatchingRack(d, m1.id)!;
    expect(rack).toBeTruthy();
    expect(d.panels[rack.panelId]?.part?.kind).toBe('rack');
    expect(d.couplings![rack.couplingId]?.kind).toBe('rackPinion');
  });

  it('couples spur pinion to rack slide with Δx = (mz/2)·Δθ (~31.416 mm over 90°) and back-clamps at travel limit', () => {
    const d = createDesign(PLY);
    const track = addRootPanel(d, 0, 0, 220, 120);
    const pinionId = addPartBoard(d, { kind: 'gear', p: { module: 2, teeth: 20, angle: 20, bore: 4.6, boreKind: 'round', backlash: 0.2 } }, 0, 200)!;
    const rackId = addPartBoard(d, { kind: 'rack', p: { module: 2, teeth: 16, angle: 20, backlash: 0.2, backing: 8 } }, 100, 200)!;
    solve(d);

    const mGear = addSpinMotion(d, track, pinionId, { at: { x: 110, y: 80 }, moverAt: d.panels[pinionId].part!.center })!;
    const mRack = addSlideMotion(d, track, rackId, { style: 'rails', origin: { x: 110, y: 40 }, travel: [-40, 40] })!;
    const cp = coupleRackPinion(d, mGear.id, mRack.id, { sign: 1 })!;
    expect(cp.kind).toBe('rackPinion');

    // 90 deg rotation for z = 20, m = 2 => r = 20 mm => arc = 20 * pi/2 = 31.4159 mm
    const at90 = resolveTrialValues(d, { [mGear.id]: 90 });
    expect(at90[mRack.id]).toBeCloseTo(10 * Math.PI, 3);

    // Over-rotating to 180 deg hits rack +40 mm end-stop and back-clamps driver gear cleanly
    const overTravel = resolveTrialValues(d, { [mGear.id]: 180 });
    expect(overTravel[mRack.id]).toBeCloseTo(40, 3);
    expect(overTravel[mGear.id]).toBeLessThan(120);
  });

  it('builds 2D laser-cuttable crownGear & rack outlines that export cleanly and couples 90° crownGear + pinion', () => {
    const crownOutline = partOutline({ kind: 'crownGear', p: { module: 2, teeth: 20, bore: 6, boreKind: 'round', slotWidth: 3.4, backlash: 0.2 } });
    expect(crownOutline.piece).toBe(true);
    // 1 radial-notched contrate outer contour + 1 center bore = 2 closed polygons
    expect(crownOutline.polys.length).toBe(2);

    const rackPoly = partOutline({ kind: 'rack', p: { module: 2, teeth: 16, angle: 20, backlash: 0.2, backing: 8 } });
    expect(rackPoly.piece).toBe(true);
    expect(rackPoly.polys[0].length).toBeGreaterThan(30);

    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 160, 160);
    const crownId = addPartBoard(d, { kind: 'crownGear', p: { module: 2, teeth: 20, bore: 4.6, boreKind: 'round', slotWidth: 3.4, backlash: 0.2 } }, 0, 200)!;
    const pinionId = addPartBoard(d, { kind: 'gear', p: { module: 2, teeth: 10, angle: 20, bore: 4.6, boreKind: 'round', backlash: 0.2 } }, 120, 200)!;
    solve(d);

    const mCrown = addSpinMotion(d, base, crownId, { at: { x: 80, y: 80 }, moverAt: d.panels[crownId].part!.center })!;
    const mPinion = addSpinMotion(d, base, pinionId, { at: { x: 100, y: 80 }, moverAt: d.panels[pinionId].part!.center })!;
    const cp = coupleCrownGear(d, mCrown.id, mPinion.id, { sign: 1 })!;
    expect(cp.kind).toBe('crownGear');
    expect(cp.ratio).toBeCloseTo(2, 4);

    const resolved = resolveTrialValues(d, { [mCrown.id]: 45 });
    expect(resolved[mPinion.id]).toBeCloseTo(90, 3);

    // Export preflight produces sheets without error
    const prep = prepareExport(d);
    expect(prep.errors).toEqual([]);
    expect(prep.sheets.length).toBeGreaterThanOrEqual(1);
  });
});
