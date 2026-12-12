// M1: Transient `motionPose` tests — pure matrix transforms, zero Design mutation,
// limit clamping, and coupled follower propagation.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MATERIALS, tOf } from '../src/model/materials';
import { addRootPanel, addRoundPanel, createDesign, solve } from '../src/model/ops';
import { addSpinMotion } from '../src/model/motion';
import { foldDisplay } from '../src/views/foldView';
import { applyMotionPose, resolveTrialValues } from '../src/views/motionPose';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('M1: transient motionPose', () => {
  it('rotates mover panel matrix 90° around the pivot without mutating Design', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const arm = addRootPanel(d, 200, 0, 60, 20);
    solve(d);

    const m = addSpinMotion(d, base, arm, { at: { x: 60, y: 40 }, moverAt: { x: 10, y: 10 }, limits: [-90, 90] })!;
    const snapshot = JSON.stringify(d);

    const disp = foldDisplay(d, 1);
    // Clamp exceeds limit: passing 135 clamps to 90°
    applyMotionPose(d, disp.xf, { [m.id]: 135 });
    expect(JSON.stringify(d)).toBe(snapshot);

    // Transform an outer arm local tip (60, 10, 0) in world space before vs after 90° CCW turn
    const tipLocal = new THREE.Vector3(
      d.panels[arm].frame.o[0] + d.panels[arm].frame.u[0] * 60 + d.panels[arm].frame.v[0] * 10,
      tOf(d, base),
      d.panels[arm].frame.o[2] + d.panels[arm].frame.u[2] * 60 + d.panels[arm].frame.v[2] * 10,
    );
    const moved = tipLocal.clone().applyMatrix4(disp.xf.get(arm)!);
    // Pivot world: (60, tBase, -40); before turn tip was +50 along +X (`x=110, z=-40`); after +90° CCW around +Y (`v = -Z`!), +X rotates to -Z (`x=60, z=-90`)
    expect(moved.x).toBeCloseTo(60, 3);
    expect(moved.z).toBeCloseTo(-90, 3);
  });

  it('propagates coupled follower ratios cleanly and clamps follower limits', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 160, 100);
    const g1 = addRoundPanel(d, 200, 0, 40, 40, { shape: 'circle' })!;
    const g2 = addRoundPanel(d, 260, 0, 60, 60, { shape: 'circle' })!;
    solve(d);

    const m1 = addSpinMotion(d, base, g1, { at: { x: 40, y: 50 } })!;
    const m2 = addSpinMotion(d, base, g2, { at: { x: 95, y: 50 }, limits: [-60, 60] })!;
    d.couplings = {
      cp1: { id: 'cp1', kind: 'spurGear', driverMotionId: m1.id, followerMotionId: m2.id, ratio: -0.5 },
    };

    const resolved = resolveTrialValues(d, { [m1.id]: 90 });
    expect(resolved[m1.id]).toBe(90);
    expect(resolved[m2.id]).toBe(-45);

    const clamped = resolveTrialValues(d, { [m1.id]: 200 });
    expect(clamped[m2.id]).toBe(-60);
  });
});
