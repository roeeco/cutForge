// Test motion on the stage (mech_and_optimise plan M1 item 4): the trial's pose composed once onto each moving board's
// display matrix (and the bends inside the moving group), view only. Beside lidPose.ts.
import * as THREE from 'three';
import type { Design } from '../model/types';
import type { MotionTrial } from '../store/motionTrial';
import { motionPose } from '../model/motionPose';
import type { Bend } from './foldView';

/** Move the trial's boards to its pose (in place, on the display's matrices and bends). Returns the boards moved. */
export function applyMotionTrial(d: Design, r: { xf: Map<string, THREE.Matrix4>; bends: Bend[] }, trial: MotionTrial | null): Set<string> {
  const m = trial && trial.design === d.id ? d.motions?.[trial.motion] : undefined;
  if (!m || !trial!.value) return new Set();
  const pose = motionPose(d, m, trial!.value);
  if (!pose) return new Set();
  const X = new THREE.Matrix4().fromArray(pose.M);
  for (const id of pose.ids) r.xf.set(id, X.clone().multiply(r.xf.get(id) ?? new THREE.Matrix4()));
  for (const b of r.bends)
    if (pose.ids.has(b.panelId)) {
      b.pivot.applyMatrix4(X);
      b.axis.transformDirection(X);
      b.crease.transformDirection(X);
    }
  return pose.ids;
}
