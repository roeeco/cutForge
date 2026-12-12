// M4 (mech_and_optimise plan): two gears turning together. Spacing m(z₁ + z₂)/2 + play, a tooth facing a gap on the line
// of centres, the follower turning −z₁/z₂ (one turn of an 18 makes a 36 turn −180°), on a support at any angle.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, growPanel, solve } from '../src/model/ops';
import { gearCentres } from '../src/model/parts';
import { addPivot, movePivot, pivotCandidate, removeMotion, type PivotCandidate } from '../src/model/motionOps';
import { addGearOn, addMatchingGear, couplingsOf, linkGears, meshGeometry, meshState, MESH_PLAY, pivotOf, snapMesh, unlinkCoupling } from '../src/model/gears';
import { coupledValues } from '../src/model/motion';
import { motionIssues, sweepOf } from '../src/model/motionChecks';
import { checkDesign } from '../src/model/check';
import { removePanelRecord } from '../src/model/place';
import type { Design } from '../src/model/types';
import { gearOutline } from '../src/model/parts';
import { gearOnSupport } from '../src/model/gears';
import polygonClipping from 'polygon-clipping';

/** A gear's teeth on its support, turned `deg` more. */
function teethAt(d: Design, id: string, deg: number): [number, number][] {
  const G = gearOnSupport(d, id)!;
  const a = ((G.rot + deg) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return gearOutline(G.g.module, G.g.teeth, G.g.angle, G.g.backlash).map((q) => [G.c.x + c * q.x - s * q.y, G.c.y + s * q.x + c * q.y]);
}
function overlap(a: [number, number][], b: [number, number][]): number {
  let sum = 0;
  for (const poly of polygonClipping.intersection([[...a, a[0]]], [[...b, b[0]]]))
    for (const [i, r] of poly.entries()) {
      let ar = 0;
      for (let k = 0; k < r.length - 1; k++) ar += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1];
      sum += (i ? -1 : 1) * Math.abs(ar / 2);
    }
  return sum;
}

const PLY = MATERIALS.find((m) => m.kind === 'plywood')!;
const G18 = { module: 2, teeth: 18, angle: 20, backlash: 0.2 };

function pinned(d: Design, host: string, c: { x: number; y: number }, g = G18, rot = 0) {
  const id = addGearOn(d, host, 1, c, g, rot)!;
  addPivot(d, pivotCandidate(d, id, d.panels[id].gear!.at) as PivotCandidate);
  return id;
}

describe('gears in mesh', () => {
  it('the plan\'s figures: 18 and 36 teeth at module 2 stand 54 mm apart, 54.3 with the preset\'s play', () => {
    expect(gearCentres(2, 18, 36)).toBe(54);
    expect(gearCentres(2, 18, 36) + MESH_PLAY).toBeCloseTo(54.3, 9);
  });

  it('Add gear at half speed: a 36 at 54.3 mm, phased, coupled −1/2; one turn turns it −180°', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 200, 140);
    const a = pinned(d, base, { x: 50, y: 70 });
    const b = addMatchingGear(d, a, 0.5)!;
    expect(b).toBeTruthy();
    expect(d.panels[b].gear).toMatchObject({ module: 2, teeth: 36, angle: 20 });
    const g = meshGeometry(d, a, b)!;
    expect(g.distance).toBeCloseTo(54.3, 6);
    expect(g.phaseOff).toBeLessThan(1e-6);
    const [c] = couplingsOf(d, pivotOf(d, a)!.id);
    expect(c).toMatchObject({ kind: 'mesh', ratio: -0.5 });
    expect(coupledValues(d, pivotOf(d, a)!.id, 360).get(pivotOf(d, b)!.id)).toBeCloseTo(-180, 9);
    // either drives the other
    expect(coupledValues(d, pivotOf(d, b)!.id, 90).get(pivotOf(d, a)!.id)).toBeCloseTo(-180, 9);
    // the meshing teeth are the drive, not a collision
    expect(sweepOf(d, pivotOf(d, a)!).status).toBe('clear');
    expect(motionIssues(d)).toEqual([]);
    expect(() => checkDesign(JSON.parse(JSON.stringify(d)))).not.toThrow();
    expect(meshState(d, a, b)).toMatchObject({ ok: false, reason: 'linked' });
  });

  it('the teeth really mesh: no overlap at rest or while turning, and they would clash half a pitch out of phase', () => {
    for (const [za, speed] of [[18, 0.5], [13, 1], [20, 0.5]] as const) {
      const d = createDesign(PLY);
      const base = addRootPanel(d, 0, 0, 260, 180);
      const a = pinned(d, base, { x: 70, y: 90 }, { ...G18, teeth: za }, 7);
      const b = addMatchingGear(d, a, speed)!;
      const r = coupledValues(d, pivotOf(d, a)!.id, 1).get(pivotOf(d, b)!.id)!;
      for (let th = 0; th <= 40; th += 2.5) expect(overlap(teethAt(d, a, th), teethAt(d, b, r * th))).toBeLessThan(0.05);
      // out of phase by half a pitch of the driven gear: they collide
      expect(overlap(teethAt(d, a, 0), teethAt(d, b, 180 / d.panels[b].gear!.teeth))).toBeGreaterThan(1);
    }
  });

  it('on a standing wall (a support at another angle) the spacing and ratio hold', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 200, 60);
    const wall = growPanel(d, base, 'e0', { height: 140, angle: 90, dir: 'up', kind: 'finger' })!.panelId;
    solve(d);
    const a = pinned(d, wall, { x: 60, y: 70 }, G18, 17);
    const b = addMatchingGear(d, a, 1)!;
    const g = meshGeometry(d, a, b)!;
    expect(g.distance).toBeCloseTo(gearCentres(2, 18, 18) + MESH_PLAY, 6);
    expect(g.phaseOff).toBeLessThan(1e-6);
    expect(couplingsOf(d, pivotOf(d, a)!.id)[0].ratio).toBe(-1);
  });

  it('two gears drawn apart: Move to mesh brings the driven one, its pin with it, and links them', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 220, 140);
    const a = pinned(d, base, { x: 50, y: 70 });
    const b = pinned(d, base, { x: 130, y: 75 }, { ...G18, teeth: 24 }, 5);
    const st = meshState(d, a, b);
    expect(st).toMatchObject({ ok: false, reason: 'spacing', fixable: true });
    const aAt = { ...pivotOf(d, a)!.axis.fixedRef.at };
    expect(snapMesh(d, a, b)).toBe(true);
    // the driving gear's pin did not move
    expect(pivotOf(d, a)!.axis.fixedRef.at).toEqual(aAt);
    expect(meshState(d, a, b)).toMatchObject({ ok: true, ratio: -18 / 24 });
    const k = linkGears(d, a, b)!;
    expect(motionIssues(d)).toEqual([]);
    // moved off by hand: reported, not undone
    movePivot(d, pivotOf(d, b)!.id, { x: 140, y: 75 });
    expect(motionIssues(d).map((i) => i.key)).toContain('val.meshOff');
    unlinkCoupling(d, k);
    expect(d.couplings).toBeUndefined();
  });

  it('refuses what cannot mesh, and says why', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 300, 140);
    const other = addRootPanel(d, 0, 200, 100, 100);
    const a = pinned(d, base, { x: 50, y: 70 });
    const m15 = pinned(d, base, { x: 150, y: 70 }, { ...G18, module: 1.5 });
    const p25 = pinned(d, base, { x: 250, y: 70 }, { ...G18, angle: 25 });
    const elsewhere = pinned(d, other, { x: 50, y: 50 });
    const loose = addGearOn(d, base, 1, { x: 150, y: 120 }, G18)!;
    expect(meshState(d, a, m15)).toMatchObject({ reason: 'module' });
    expect(meshState(d, a, p25)).toMatchObject({ reason: 'angle' });
    expect(meshState(d, a, elsewhere)).toMatchObject({ reason: 'support' });
    expect(meshState(d, a, loose)).toMatchObject({ reason: 'noPivot', other: loose });
    expect(meshState(d, a, base)).toMatchObject({ reason: 'notGear' });
    expect(meshState(d, a, a)).toMatchObject({ reason: 'same' });
  });

  it('no accidental loops; removing either gear or its pin removes the mesh', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 300, 200);
    const a = pinned(d, base, { x: 60, y: 60 });
    const b = addMatchingGear(d, a, 1)!;
    const c = addMatchingGear(d, b, 1)!;
    expect(c).toBeTruthy();
    // a and c are coupled through b already
    expect(meshState(d, a, c)).toMatchObject({ ok: false, reason: 'cycle' });
    removeMotion(d, pivotOf(d, b)!.id);
    expect(d.couplings).toBeUndefined();
    const d2 = createDesign(PLY);
    const b2 = addRootPanel(d2, 0, 0, 200, 140);
    const x = pinned(d2, b2, { x: 50, y: 70 });
    const y = addMatchingGear(d2, x, 1)!;
    removePanelRecord(d2, y);
    solve(d2);
    expect(d2.couplings).toBeUndefined();
    expect(pivotOf(d2, x)).toBeTruthy();
  });
});
