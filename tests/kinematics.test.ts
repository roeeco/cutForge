import { Matrix4, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { mountGraph } from '../src/kinematics/graph';
import { point } from '../src/kinematics/pose';
import { motionTransforms } from '../src/model/motionGraph';
import { addSlideMotion, addSpinMotion } from '../src/model/motion';
import { motionIssues } from '../src/model/motionChecks';
import { addRootPanel, addRoundPanel, createDesign, setPanelYaw, solve } from '../src/model/ops';
import { parseProject, serializeProject } from '../src/model/serialize';
import { MATERIALS } from '../src/model/materials';
import { toWorld } from '../src/model/frame';
import { applyMotionPose, trialBoards } from '../src/views/motionPose';
import type { V3 } from '../src/model/types';

it('rejects cycles, repeated IDs, and missing mounts', () => {
  const g = mountGraph([{ id: 'a', host: 'b' }, { id: 'b', host: 'a' }, { id: 'b' }, { id: 'c', host: 'missing' }]);
  expect(g.ordered).toEqual([]);
  expect(g.issues.map((i) => i.reason)).toEqual(expect.arrayContaining(['cycle', 'duplicate', 'missing']));
});

it('carries a wheel and mated rider through a reversed-order slide and zero local rotation', () => {
  const d = createDesign(MATERIALS[3]);
  const base = addRootPanel(d, 0, 0, 110, 90);
  const tray = addRootPanel(d, 140, 0, 32, 32);
  const wheel = addRoundPanel(d, 200, 0, 24, 24, { shape: 'circle' })!;
  const rider = addRootPanel(d, 250, 0, 6, 6);
  const slide = addSlideMotion(d, base, tray, { origin: { x: 30, y: 20 }, axis: { x: 1, y: 0 }, travel: [0, 20], style: 'rails' })!;
  const spin = addSpinMotion(d, tray, wheel, { at: { x: 16, y: 16 } })!;
  d.panels[rider].mate = {
    id: 'fixture-mate', mode: 'fixed',
    anchor: { kind: 'face', panelId: wheel, at: { x: 20, y: 12 }, side: 1 },
    mover: { kind: 'face', panelId: rider, at: { x: 3, y: 3 }, side: -1 },
  };
  solve(d);
  d.motions = { [spin.id]: spin, [slide.id]: slide };
  const before = JSON.stringify(d);
  const frame = d.panels[tray].frame;
  const origin = toWorld(frame, 16, 16);
  const dot: V3 = [origin[0] + 10, origin[1], origin[2]];
  for (const turn of [0, 90]) {
    const inputs = { [slide.id]: 20, [spin.id]: turn };
    const transforms = motionTransforms(d, inputs);
    const shown = new Map<string, Matrix4>();
    applyMotionPose(d, shown, inputs);
    for (const id of [wheel, rider]) {
      const expected = turn ? [origin[0] + 20, origin[1], origin[2] - 10] : [origin[0] + 30, origin[1], origin[2]];
      const posed = point(transforms.get(id)!, dot);
      posed.forEach((n, i) => expect(n).toBeCloseTo(expected[i]));
      new Vector3(...dot).applyMatrix4(shown.get(id)!).toArray().forEach((n, i) => expect(n).toBeCloseTo(expected[i]));
    }
    expect(trialBoards(d, inputs)).toEqual(expect.arrayContaining([base, tray, wheel, rider]));
  }
  expect(JSON.stringify(d)).toBe(before);
  const p = d.panels[rider], obstacle = addRootPanel(d, 300, 0, 6, 6);
  d.panels[obstacle].frame = { ...p.frame, o: [p.frame.o[0] + 20, p.frame.o[1], p.frame.o[2]] };
  expect(motionIssues(d).some((i) => i.pair?.includes(rider) && i.pair?.includes(obstacle))).toBe(true);

  setPanelYaw(d, base, 37);
  const loaded = parseProject(serializeProject(d));
  const rotatedFrame = loaded.panels[tray].frame;
  const rest = toWorld(rotatedFrame, 26, 16);
  const expected = toWorld(rotatedFrame, 36, 26);
  const transform = motionTransforms(loaded, { [slide.id]: 20, [spin.id]: 90 }).get(wheel)!;
  point(transform, rest).forEach((n, i) => expect(n).toBeCloseTo(expected[i]));
});

it('sizes a slide from the receiving track profile in a mixed-material design', () => {
  const ply = MATERIALS.find((m) => m.id === 'ply-3')!;
  const d = createDesign({ ...ply, clearance: 0.02 });
  const track = addRootPanel(d, 0, 0, 100, 80);
  const carriage = addRootPanel(d, 180, 0, 24, 15);
  d.materials = { track: { ...ply, id: 'track', clearance: 0.2 } };
  d.panels[track].material = 'track';
  const m = addSlideMotion(d, track, carriage, { style: 'tFoot', travel: [0, 10] })!;
  expect(d.panels[track].details.find((detail) => detail.id === `mot:${m.id}:tslot`)?.h).toBe(4);
  d.materials.track.thickness = 4;
  solve(d);
  expect(motionIssues(d).some((issue) => issue.key === 'val.motionStock')).toBe(true);
});
