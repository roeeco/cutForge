// Poses of moving boards (mech_and_optimise plan M1 item 4): pure, shared by the renderer and the sweep check. For a
// pivot: T(axisPoint) · R(axis, θ) · T(−axisPoint), θ in degrees (converted to radians here), positive
// counter-clockwise looking at the fixed board's face the moving board lies on.
import type { Design, V3 } from './types';
import type { Motion } from './motionTypes';
import { resolveFeature } from './featureRefs';
import { motionGroup } from './motionOps';
import { swingAxis } from './edgeHinge';
import { hingeAxis } from './existingHinge';

/**
 * A motion's axis in the world (a point on it and its direction), or null when it does not resolve. A pivot: a point
 * on the fixed board's face and the direction out of it. A swing: its hinge line (src/model/edgeHinge.ts). A hinge
 * the design already has: its crease or the lid's pin, turned so a positive turn opens (src/model/existingHinge.ts).
 */
export function pivotAxis(d: Design, m: Motion): { p: V3; n: V3 } | null {
  if (m.kind === 'swing') return swingAxis(d, m);
  if (m.kind === 'hinge') return hingeAxis(d, m);
  const f = resolveFeature(d, m.axis.fixedRef);
  return f ? { p: f.origin, n: f.n } : null;
}

/** The 4 × 4 matrix (column-major, as THREE.Matrix4.fromArray reads it) turning `deg` about the line through `p` along unit `n`. */
export function rotationAbout(p: V3, n: V3, deg: number): number[] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  const [x, y, z] = n;
  // Rodrigues: R = cI + s[n]× + k nnᵀ (row-major entries rij)
  const r = [
    [c + k * x * x, k * x * y - s * z, k * x * z + s * y],
    [k * y * x + s * z, c + k * y * y, k * y * z - s * x],
    [k * z * x - s * y, k * z * y + s * x, c + k * z * z],
  ];
  // translation t = p − R p
  const t = [0, 1, 2].map((i) => p[i] - (r[i][0] * p[0] + r[i][1] * p[1] + r[i][2] * p[2]));
  return [r[0][0], r[1][0], r[2][0], 0, r[0][1], r[1][1], r[2][1], 0, r[0][2], r[1][2], r[2][2], 0, t[0], t[1], t[2], 1];
}

/** Apply a column-major 4 × 4 matrix to a point. */
export function applyM(M: number[], q: V3): V3 {
  return [M[0] * q[0] + M[4] * q[1] + M[8] * q[2] + M[12], M[1] * q[0] + M[5] * q[1] + M[9] * q[2] + M[13], M[2] * q[0] + M[6] * q[1] + M[10] * q[2] + M[14]];
}

/**
 * The boards a motion moves at a value (degrees for a pivot) and the one matrix that moves them all (riders and
 * decoration go with their board). Null when the motion does not resolve.
 */
export function motionPose(d: Design, m: Motion, value: number): { ids: Set<string>; M: number[] } | null {
  const ax = pivotAxis(d, m);
  if (!ax) return null;
  const ids = motionGroup(d, m);
  if (ids.has(m.fixed)) return null;
  return { ids, M: rotationAbout(ax.p, ax.n, value) };
}
