// M6 (mech_and_optimise plan), experimental: a crown wheel and a perpendicular pinion cut from sheet. Engagement is
// sampled on the actual material (sections across the pinion's stock, both ways from rest), never taken from the ratio:
// 90° axes, a rotated assembly, wrong offsets, a wrong tooth phase, reversals, the signed tooth-count relation, the
// straight-sided variant kept out, the live check after a pin moves.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { createDesign, rotatePanel, rotatePlaced, solve } from '../src/model/ops';
import { crownMesh, crownPair, crownPitchRadius, crownWebs, type CrownPinion } from '../src/model/crown';
import { crownFixture, crownGeometry, crownRatio, crownState } from '../src/model/crownDrive';
import { pivotAxis } from '../src/model/motionPose';
import { coupledValues } from '../src/model/motion';
import { motionIssues } from '../src/model/motionChecks';
import { validate } from '../src/model/validate';
import { checkDesign } from '../src/model/check';
import { frameNormal } from '../src/model/frame';
import type { Design, V3 } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.kind === 'plywood' && m.thickness === 3)!;
const PIN: CrownPinion = { profile: 'involute', module: 2, teeth: 10, thick: 3, backlash: 0.2, angle: 20 };
const pair = crownPair(PIN, 30, 3)!;

/** A point turned `deg` about the line through `p` along unit `n` (right-handed). */
function turn(q: V3, p: V3, n: V3, deg: number): V3 {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const dot = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
  const cr = [n[1] * v[2] - n[2] * v[1], n[2] * v[0] - n[0] * v[2], n[0] * v[1] - n[1] * v[0]];
  return [0, 1, 2].map((i) => p[i] + v[i] * c + cr[i] * s + n[i] * dot * (1 - c)) as V3;
}

/** The pinion's turn moves the point of contact the way the wheel's coupled turn moves it (the signed relation). */
function contactAgrees(d: Design, f: { wheel: string; pinion: string; coupling: string }): boolean {
  const G = crownGeometry(d, f.wheel, f.pinion)!;
  const c = d.couplings![f.coupling];
  const ap = pivotAxis(d, d.motions![c.a])!, aw = pivotAxis(d, d.motions![c.b])!;
  const r = (G.g.module * G.g.teeth) / 2;
  // the pitch point under the pinion: on the wheel's pitch circle, r below the pinion's axis
  const R = 30;
  const up = [0, 1, 2].reduce((k, i) => k + (ap.p[i] - aw.p[i]) * G.z[i], 0);
  const pitchPt = [0, 1, 2].map((i) => aw.p[i] + G.u[i] * R + G.z[i] * (up - r)) as V3;
  const eps = 0.5;
  const byPinion = turn(pitchPt, ap.p, ap.n, eps);
  const byWheel = turn(pitchPt, aw.p, aw.n, eps * c.ratio);
  const dp = byPinion.map((v, i) => v - pitchPt[i]), dw = byWheel.map((v, i) => v - pitchPt[i]);
  const along = dp[0] * dw[0] + dp[1] * dw[1] + dp[2] * dw[2];
  return along > 0 && Math.abs(Math.hypot(...dp) - Math.hypot(...dw)) < 0.05 * Math.hypot(...dp);
}

describe('a crown wheel and a perpendicular pinion (experimental)', () => {
  it('a module-2 pinion of 10 meshes a 30-space wheel on 3 mm stock: no clash, no loss of drive, both ways', () => {
    expect(pair).toBeTruthy();
    const { wheel, place, report } = pair;
    expect(crownPitchRadius(wheel)).toBe(30);
    expect(report.ok).toBe(true);
    expect(report.least).toBeGreaterThanOrEqual(0.3);
    expect(report.play).toBeLessThan(0.3 * Math.PI * 2);
    // the tips stay in the wheel's thickness (never down to its support) and the webs hold
    expect(report.depth).toBeLessThan(3);
    expect(crownWebs(wheel).web).toBeGreaterThanOrEqual(2.4);
    // the same pair sampled finer, and once round the whole wheel for clashes
    expect(crownMesh(wheel, PIN, place, { step: 0.5 }).ok).toBe(true);
    expect(crownMesh(wheel, PIN, place, { step: 2, cycles: 30, clashOnly: true }).failures).toEqual([]);
  });

  it('wrong offsets, a wrong phase and an axis off the radius are refused, each naming what fails', () => {
    const { wheel, place } = pair;
    const kinds = (pl: Partial<typeof place>, p = PIN) => crownMesh(wheel, p, { ...place, ...pl }, { step: 2 }).failures.map((f) => f.kind);
    // too low: the tips reach the support, the wheel meets the pinion's roots
    expect(kinds({ height: place.height - 1.5 })).toEqual(expect.arrayContaining(['support']));
    expect(kinds({ height: place.height - 0.6 })).toContain('blocked');
    // too high: it no longer drives
    expect(kinds({ height: place.height + 1.6 }).some((k) => k === 'shallow' || k === 'loose' || k === 'skip')).toBe(true);
    // off the spaces' band; off the radius
    expect(kinds({ reach: place.reach + 3 })).toContain('band');
    expect(kinds({ side: 1 })).toContain('axes');
    // half a pinion pitch out: a tooth on a web
    expect(kinds({ phase: 18 })).toContain('blocked');
    // spaces cut wider than the webs allow
    expect(crownMesh({ ...wheel, half: wheel.half * 1.6 }, PIN, place, { step: 3 }).failures.map((f) => f.kind)).toContain('web');
  });

  it('the straight-sided pinion is a separate variant, and is not offered where it does not mesh', () => {
    expect(crownPair({ profile: 'straight', module: 2, teeth: 10, thick: 3 }, 30, 3)).toBeNull();
    const ok = crownPair({ profile: 'straight', module: 2, teeth: 8, thick: 3 }, 32, 3);
    // where it passes it is looser than the involute pinion
    if (ok) expect(ok.report.play).toBeGreaterThan(pair.report.play);
  });

  it('the test fixture: 90° axes, the pinion on the radius where it was checked, ±z/N, the contact moving as one', () => {
    const d = createDesign(PLY);
    const f = crownFixture(d);
    expect(f.ok).toBe(true);
    if (!f.ok) return;
    const G = crownGeometry(d, f.wheel, f.pinion)!;
    expect(G.axisOff).toBeLessThan(1e-6);
    const nP = frameNormal(d.panels[f.pinion].frame), nW = frameNormal(d.panels[f.wheel].frame);
    expect(Math.abs(nP[0] * nW[0] + nP[1] * nW[1] + nP[2] * nW[2])).toBeLessThan(1e-9);
    expect(G.reach).toBeCloseTo(30, 6);
    expect(G.height).toBeCloseTo(d.panels[f.wheel].crown!.pinion.height, 6);
    expect(crownState(d, d.couplings![f.coupling])).toEqual({ ok: true });
    const c = d.couplings![f.coupling];
    expect(Math.abs(c.ratio)).toBeCloseTo(1 / 3, 5);
    expect(coupledValues(d, c.a, 90).get(c.b)).toBeCloseTo(90 * c.ratio, 9);
    expect(coupledValues(d, c.b, -30).get(c.a)).toBeCloseTo(-30 / c.ratio, 6);
    expect(contactAgrees(d, f)).toBe(true);
    // the other sign would drive the contact two ways at once
    c.ratio = -c.ratio;
    expect(contactAgrees(d, f)).toBe(false);
    c.ratio = -c.ratio;
    // the wheel's rim passes under the upright through its notch: nothing in the way, nothing to fix
    expect(motionIssues(d)).toEqual([]);
    expect(validate(d).filter((i) => i.key.startsWith('val.motion') || i.key === 'val.crownOff')).toEqual([]);
    expect(() => checkDesign(JSON.parse(JSON.stringify(d)))).not.toThrow();
  });

  it('turned on the floor, the assembly keeps its check and its signed ratio', () => {
    const d = createDesign(PLY);
    const f = crownFixture(d);
    if (!f.ok) throw new Error(f.reason);
    const r0 = d.couplings![f.coupling].ratio;
    rotatePanel(d, f.base, 37);
    solve(d);
    expect(crownState(d, d.couplings![f.coupling])).toEqual({ ok: true });
    expect(crownRatio(d, f.wheel, f.pinion)).toBeCloseTo(r0, 6);
    expect(contactAgrees(d, f)).toBe(true);
  });

  it('a pin moved or a wheel turned off its phase is reported', () => {
    const d = createDesign(PLY);
    const f = crownFixture(d);
    if (!f.ok) throw new Error(f.reason);
    const c = d.couplings![f.coupling];
    // the wheel turned half a space on its own
    rotatePlaced(d, f.wheel, 6);
    const st = crownState(d, c);
    expect(st.ok).toBe(false);
    expect(motionIssues(d).map((i) => i.key)).toContain('val.crownOff');
  });
});
