// Transient 3D trial posing (`Try it` motion scrubber, M1):
// Resolves motion limits and gear/rack/crown couplings, then composes rigid transforms `T(p) * R(axis, θ) * T(-p)`
// directly into `foldDisplay`'s transform map without mutating `Design`.
import * as THREE from 'three';
import type { Design } from '../model/types';
import { motionDelta, motionGraph } from '../model/motionGraph';
import { identity } from '../kinematics/pose';
import { resolveTrialValues } from '../model/trialValues';

export { clampMotionValue, resolveTrialValues } from '../model/trialValues';

/** Boards engaged by a trial, including fixed riders and coupled outputs. */
export function trialBoards(d: Design, trial: Record<string, number>): string[] {
  if (!Object.keys(trial).length) return [];
  const values = resolveTrialValues(d, trial);
  const out = new Set<string>();
  for (const { motion, riders } of motionGraph(d).ordered) {
    if (Math.abs(values[motion.id] ?? 0) <= 1e-6) continue;
    out.add(motion.anchorId);
    for (const id of riders) out.add(id);
  }
  return [...out];
}

/** Compose each local movement in its host's current display frame. */
export function applyMotionPose(d: Design, xf: Map<string, THREE.Matrix4>, trial: Record<string, number>): void {
  if (!Object.keys(trial).length) return;
  const values = resolveTrialValues(d, trial);
  for (const { motion, riders } of motionGraph(d).ordered) {
    const delta = motionDelta(d, motion, values[motion.id] ?? 0);
    if (delta === identity) continue;
    const local = new THREE.Matrix4().makeBasis(new THREE.Vector3(...delta.u), new THREE.Vector3(...delta.v), new THREE.Vector3(...delta.n)).setPosition(...delta.o);
    const anchor = xf.get(motion.anchorId);
    const world = anchor ? anchor.clone().multiply(local).multiply(anchor.clone().invert()) : local;
    for (const id of riders) xf.set(id, world.clone().multiply(xf.get(id) ?? new THREE.Matrix4()));
  }
}
