// Test motion on the stage (mech_and_optimise plan M1 item 4): the trial's pose composed once onto each moving board's
// display matrix (and the bends inside the moving group), view only. Beside lidPose.ts. A motion coupled to the one
// tried (two gears meshing, a pinion and its rack: M4–M5) moves with it by its coupling's ratio.
import * as THREE from 'three';
import type { Design } from '../model/types';
import type { MotionTrial } from '../store/motionTrial';
import { motionPose } from '../model/motionPose';
import { coupledValues } from '../model/motion';
import { motionGroup } from '../model/motionOps';
import type { Bend } from './foldView';

/** Move the trial's boards to its pose (in place, on the display's matrices and bends). Returns the boards moved. */
export function applyMotionTrial(d: Design, r: { xf: Map<string, THREE.Matrix4>; bends: Bend[] }, trial: MotionTrial | null): Set<string> {
  const m = trial && trial.design === d.id ? d.motions?.[trial.motion] : undefined;
  const moved = new Set<string>();
  if (!m || !trial!.value) return moved;
  for (const [id, value] of coupledValues(d, m.id, trial!.value)) {
    const mm = d.motions?.[id];
    const pose = mm && motionPose(d, mm, value);
    if (!pose) continue;
    const X = new THREE.Matrix4().fromArray(pose.M);
    for (const id of pose.ids) {
      if (moved.has(id)) continue;
      r.xf.set(id, X.clone().multiply(r.xf.get(id) ?? new THREE.Matrix4()));
      moved.add(id);
    }
    for (const b of r.bends)
      if (pose.ids.has(b.panelId)) {
        b.pivot.applyMatrix4(X);
        b.axis.transformDirection(X);
        b.crease.transformDirection(X);
      }
  }
  return moved;
}

/** Every board a trial moves (the tried motion's and those coupled to it), at any value. */
export function trialBoards(d: Design, trial: MotionTrial | null): string[] {
  const m = trial && trial.design === d.id ? d.motions?.[trial.motion] : undefined;
  if (!m) return [];
  return [...coupledValues(d, m.id, 1).keys()].flatMap((id) => (d.motions?.[id] ? [...motionGroup(d, d.motions[id])] : []));
}
