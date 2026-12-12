// M3: Hardware-free linear Slide mechanisms (`rails` with guide strips + cover + removable end-stop,
// standing `tFoot`, 2-pin `slot` + keeperBridge, 1-pin `pinSlot` crank-slider, and multi-marker rail clamping).
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addPlacedPanel, addRootPanel, autoConnect, createDesign, solve } from '../src/model/ops';
import { addPinSlotMotion, addSlideMotion, motionDetailPrefix, slidePlay } from '../src/model/motion';
import { motionIssues } from '../src/model/motionChecks';
import { resolveTrialValues } from '../src/views/motionPose';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;

describe('M3: hardware-free slides, captive rails & pin-in-slot', () => {
  it('builds captive rail guides, retaining cover, and removable installation end-stop without gluing carriage via autoConnect', () => {
    const d = createDesign(PLY);
    const board = addRootPanel(d, 0, 0, 200, 80);
    const carriage = addRootPanel(d, 0, 120, 30, 24);
    solve(d);

    const m = addSlideMotion(d, board, carriage, { style: 'rails', travel: [-60, 60] })!;
    expect(m.style).toBe('rails');
    expect(slidePlay(PLY.thickness)).toBeGreaterThanOrEqual(0.24);
    expect(m.helperIds).toHaveLength(4);

    const roles = m.helperIds!.map((id) => d.panels[id]?.mechHelper?.role);
    expect(roles.filter((r) => r === 'railGuide')).toHaveLength(2);
    expect(roles).toContain('railCover');
    expect(roles).toContain('railStop');

    // Non-through mounting mortises cut on anchor
    const prefix = motionDetailPrefix(m.id);
    const mortises = d.panels[board].details.filter((dt) => dt.id.startsWith(`${prefix}gm`));
    expect(mortises).toHaveLength(4);
    expect(mortises.every((dt) => !dt.through)).toBe(true);

    // autoConnect never glues moving carriage to anchor or rail helpers
    autoConnect(d);
    const helperSet = new Set([board, ...m.helperIds!]);
    const glued = Object.values(d.connections).some(
      (c) => (c.a.panelId === carriage && helperSet.has(c.b.panelId)) || (c.b.panelId === carriage && helperSet.has(c.a.panelId)),
    );
    expect(glued).toBe(false);
  });

  it('builds standing perpendicular T-foot slider slot + keeperBridge and 2-pin slot + 1-pin crank-slider', () => {
    const d = createDesign(PLY);
    const track = addRootPanel(d, 0, 0, 220, 120);
    const markerTFoot = addRootPanel(d, 0, 200, 24, 30);
    const marker2Pin = addRootPanel(d, 60, 200, 40, 20);
    const crankArm = addRootPanel(d, 120, 200, 60, 16);
    solve(d);

    // 1. Standing T-foot slider
    const mTF = addSlideMotion(d, track, markerTFoot, { style: 'tFoot', origin: { x: 110, y: 25 }, travel: [-50, 50] })!;
    expect(d.panels[track].details.some((dt) => dt.id === `${motionDetailPrefix(mTF.id)}tslot` && !dt.through)).toBe(true);
    expect(d.panels[mTF.helperIds![0]]?.mechHelper?.role).toBe('keeperBridge');
    expect(Math.abs(d.panels[markerTFoot].frame.v[1])).toBeCloseTo(1, 3); // standing perpendicular (+Y)

    // 2. 2-pin linear slot with keeper bridge
    const m2 = addSlideMotion(d, track, marker2Pin, { style: 'slot', origin: { x: 110, y: 60 }, travel: [-40, 40], fastener: 'self' })!;
    const pins2 = d.panels[marker2Pin].details.filter((dt) => dt.id.startsWith(`${motionDetailPrefix(m2.id)}p`));
    expect(pins2).toHaveLength(2);
    expect(m2.helperIds!.map((id) => d.panels[id]?.mechHelper?.role)).toEqual(['snapPin', 'snapPin', 'keeperBridge']);

    // 3. 1-pin crank-slider (simultaneous slide + pivot)
    const m1 = addPinSlotMotion(d, track, crankArm, { origin: { x: 110, y: 95 }, travel: [-40, 40], fastener: 'self' })!;
    const pins1 = d.panels[crankArm].details.filter((dt) => dt.id.startsWith(`${motionDetailPrefix(m1.id)}p`));
    expect(pins1).toHaveLength(1);
    expect(m1.helperIds!.map((id) => d.panels[id]?.mechHelper?.role)).toEqual(['snapPin', 'keeperWasher']);
  });

  it('clamps multiple markers on one 200 mm number-line rail so they never cross each other', () => {
    const d = createDesign(PLY);
    const line = addRootPanel(d, 0, 0, 200, 60);
    const mA = addRootPanel(d, 0, 100, 20, 20);
    const mB = addRootPanel(d, 50, 100, 20, 20);
    solve(d);

    const motA = addSlideMotion(d, line, mA, { style: 'rails', axis: { x: 1, y: 0 }, origin: { x: 60, y: 30 }, travel: [-40, 120] })!;
    const motB = addSlideMotion(d, line, mB, { style: 'rails', axis: { x: 1, y: 0 }, origin: { x: 140, y: 30 }, travel: [-120, 40] })!;

    // Dragging marker A by +110 mm toward stationary marker B (at x = 140, width 20) stops before crossing:
    // center of A <= 140 - (10 + 10 + 0.5) = 119.5 => max displacement for A <= 59.5 mm
    const resolved = resolveTrialValues(d, { [motA.id]: 110 });
    expect(resolved[motA.id]).toBeLessThanOrEqual(59.6);
    expect(resolved[motB.id]).toBe(0);
  });

  it('flags mid-slide collision (`val.motionClash`) and slot edge web violation (`val.motionWeb`)', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 200, 80);
    const runner = addRootPanel(d, 0, 120, 24, 24);
    // Standing obstacle block sitting mid-track across y = 25..55 at x = 96
    addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 96, y: 25, rot: 90, side: 1 }, 30, 30);
    solve(d);

    addSlideMotion(d, base, runner, { style: 'slot', origin: { x: 50, y: 40 }, travel: [-48, 100] });
    const issues = motionIssues(d);
    expect(issues.some((i) => i.key === 'val.motionClash')).toBe(true);
    expect(issues.some((i) => i.key === 'val.motionWeb')).toBe(true); // -48 hits origin 50 - 48 = 2 mm from edge!
  });
});
