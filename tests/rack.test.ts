// M5 (mech_and_optimise plan): a pinion drives a rack. Δx = (m z / 2) Δθ: a 20-tooth module-2 pinion moves its rack
// about 31.416 mm over 90°. Pitch line tangent to the pitch circle plus play, tooth facing gap, either side of the
// pinion, both ways, stopping a tooth before the end; unlinking keeps the parts.
import { describe, expect, it } from 'vitest';
import polygonClipping from 'polygon-clipping';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign } from '../src/model/ops';
import { gearOutline, rackOutline } from '../src/model/parts';
import { addPivot, pivotCandidate, type PivotCandidate } from '../src/model/motionOps';
import { addGearOn, gearOnSupport, MESH_PLAY, pivotOf, unlinkCoupling } from '../src/model/gears';
import { addRackFor, rackEngaged, rackGeometry, rackOnSupport } from '../src/model/rack';
import { coupledValues } from '../src/model/motion';
import { motionIssues, slideRange } from '../src/model/motionChecks';
import { checkDesign } from '../src/model/check';
import type { Design } from '../src/model/types';
import type { Slide } from '../src/model/motionTypes';

const PLY = MATERIALS.find((m) => m.kind === 'plywood')!;
const Z20 = { module: 2, teeth: 20, angle: 20, backlash: 0.2 };

function pinion(d: Design, base: string, c = { x: 110, y: 90 }, rot = 0) {
  const id = addGearOn(d, base, 1, c, Z20, rot)!;
  addPivot(d, pivotCandidate(d, id, d.panels[id].gear!.at) as PivotCandidate);
  return id;
}
const ring = (pts: [number, number][]): [number, number][] => [...pts, pts[0]];
function overlap(a: [number, number][], b: [number, number][]): number {
  let sum = 0;
  for (const poly of polygonClipping.intersection([ring(a)], [ring(b)]))
    for (const [i, r] of poly.entries()) {
      let ar = 0;
      for (let k = 0; k < r.length - 1; k++) ar += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1];
      sum += (i ? -1 : 1) * Math.abs(ar / 2);
    }
  return sum;
}
function pinionAt(d: Design, id: string, deg: number): [number, number][] {
  const G = gearOnSupport(d, id)!;
  const a = ((G.rot + deg) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return gearOutline(G.g.module, G.g.teeth, G.g.angle, G.g.backlash).map((q) => [G.c.x + c * q.x - s * q.y, G.c.y + s * q.x + c * q.y]);
}
function rackAt(d: Design, id: string, x: number): [number, number][] {
  const R = rackOnSupport(d, id)!;
  const c = R.dir.x, s = R.dir.y;
  return rackOutline(R.r.module, R.r.teeth, R.r.angle, R.r.backlash, R.r.body).map((q) => [R.at.x + c * (q.x + x) - s * q.y, R.at.y + s * (q.x + x) + c * q.y]);
}

describe('a pinion driving a rack', () => {
  it('a rack has its teeth a pitch apart', () => {
    const pts = rackOutline(2, 5, 20, 0, 10);
    const tips = pts.filter((q) => Math.abs(q.y - 2) < 1e-9);
    expect(tips).toHaveLength(10);
    expect(tips[0].x - tips[2].x).toBeCloseTo(2 * Math.PI, 9);
  });

  it('Drive a rack: tangent plus play, tooth to gap, 31.416 mm over 90°, the teeth never clash', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 220, 180);
    const p = pinion(d, base);
    const rk = addRackFor(d, p)!;
    expect(rk).toBeTruthy();
    const g = rackGeometry(d, p, rk)!;
    expect(g.distance).toBeCloseTo(20 + MESH_PLAY, 6);
    expect(g.phaseOff).toBeLessThan(1e-6);
    const c = Object.values(d.couplings!)[0];
    expect(c.kind).toBe('rack');
    const sl = d.motions![c.b] as Slide;
    expect(sl.kind).toBe('slide');
    expect(Math.abs(coupledValues(d, pivotOf(d, p)!.id, 90).get(sl.id)!)).toBeCloseTo(31.416, 3);
    // the real teeth: no clash through the travel, both ways; half a pitch out they clash
    const r = slideRange(d, sl);
    expect(r.fwd + r.back).toBeGreaterThan(40);
    for (let x = -r.back; x <= r.fwd; x += 1.5) {
      const th = x / c.ratio;
      expect(overlap(pinionAt(d, p, th), rackAt(d, rk, x * Math.sign(sl.axis.dir.x * rackOnSupport(d, rk)!.dir.x + sl.axis.dir.y * rackOnSupport(d, rk)!.dir.y)))).toBeLessThan(0.05);
    }
    expect(overlap(pinionAt(d, p, 0), rackAt(d, rk, Math.PI))).toBeGreaterThan(1);
    expect(motionIssues(d)).toEqual([]);
    expect(() => checkDesign(JSON.parse(JSON.stringify(d)))).not.toThrow();
  });

  it('on the other side of the pinion it runs the other way; reversed it comes back', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 220, 180);
    // near the support's lower edge: no room below, so the rack goes above
    const p = pinion(d, base, { x: 110, y: 26 }, 9);
    const rk = addRackFor(d, p)!;
    const R = rackOnSupport(d, rk)!;
    expect(R.at.y).toBeGreaterThan(26);
    const c = Object.values(d.couplings!)[0];
    const sl = d.motions![c.b] as Slide;
    for (let th = -60; th <= 60; th += 5) {
      const x = coupledValues(d, pivotOf(d, p)!.id, th).get(sl.id)!;
      const r = slideRange(d, sl);
      if (x > r.fwd || x < -r.back) continue;
      expect(overlap(pinionAt(d, p, th), rackAt(d, rk, x))).toBeLessThan(0.05);
    }
    expect(coupledValues(d, pivotOf(d, p)!.id, -30).get(sl.id)).toBeCloseTo(-coupledValues(d, pivotOf(d, p)!.id, 30).get(sl.id)!, 9);
  });

  it('stops a tooth before the rack runs off; unlinking keeps the pinion, the rack and its slide', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 400, 180);
    const p = pinion(d, base, { x: 200, y: 90 });
    const rk = addRackFor(d, p, 8)!;
    const c = Object.values(d.couplings!)[0];
    const sl = d.motions![c.b] as Slide;
    const e = rackEngaged(d, c)!;
    const r = slideRange(d, sl);
    // the slot would let it go further than its eight teeth
    expect(sl.axis.fwd + sl.axis.back).toBeGreaterThan(e.hi - e.lo);
    expect(r.fwd).toBeCloseTo(Math.min(sl.axis.fwd, e.hi), 3);
    expect(r.back).toBeCloseTo(Math.min(sl.axis.back, -e.lo), 3);
    expect(r.fwd + r.back).toBeLessThanOrEqual(6 * Math.PI * 2 + 1e-6);
    unlinkCoupling(d, c.id);
    expect(d.couplings).toBeUndefined();
    expect(d.panels[rk]).toBeTruthy();
    expect(d.motions![sl.id]).toBeTruthy();
    expect(pivotOf(d, p)).toBeTruthy();
  });
});
