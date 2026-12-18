// Small 3D maths for waffle shapes: unit quaternions [x, y, z, w] and
// column-major 4×4 matrices (manifold's Mat4 and three's Matrix4 elements).
import type { Quat, V3 } from '../model/types';

export type M4 = number[];

export const Q_ID: Quat = [0, 0, 0, 1];

export function qMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}
export function qAxis(axis: V3, deg: number): Quat {
  const l = Math.hypot(...axis) || 1, h = (deg * Math.PI) / 360, s = Math.sin(h);
  return [(axis[0] / l) * s, (axis[1] / l) * s, (axis[2] / l) * s, Math.cos(h)];
}
export function qNorm(q: Quat): Quat {
  const l = Math.hypot(...q) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
export function qConj(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}
export function qRot(q: Quat, v: V3): V3 {
  const [x, y, z, w] = q;
  // v + 2w(q×v) + 2 q×(q×v)
  const cx = y * v[2] - z * v[1], cy = z * v[0] - x * v[2], cz = x * v[1] - y * v[0];
  const dx = y * cz - z * cy, dy = z * cx - x * cz, dz = x * cy - y * cx;
  return [v[0] + 2 * (w * cx + dx), v[1] + 2 * (w * cy + dy), v[2] + 2 * (w * cz + dz)];
}
export const isIdQ = (q: Quat) => Math.abs(q[0]) < 1e-12 && Math.abs(q[1]) < 1e-12 && Math.abs(q[2]) < 1e-12;

const RAD_TO_DEG = 180 / Math.PI;
const cleanZero = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n);

/** Convert intrinsic XYZ Euler angles (degrees) into a unit quaternion. */
export function eulerDegToQuat(deg: V3): Quat {
  const qx = qAxis([1, 0, 0], deg[0]);
  const qy = qAxis([0, 1, 0], deg[1]);
  const qz = qAxis([0, 0, 1], deg[2]);
  return qNorm(qMul(qMul(qx, qy), qz));
}

/** Convert a unit quaternion into intrinsic XYZ Euler angles (degrees). */
export function quatToEulerDeg(q: Quat): V3 {
  const [x, y, z, w] = qNorm(q);
  // Row-major entries of rotation matrix R = Rx(rx) * Ry(ry) * Rz(rz)
  const r02 = 2 * (x * z + w * y);
  const sinY = Math.max(-1, Math.min(1, r02));
  const ry = Math.asin(sinY);
  let rx: number;
  let rz: number;
  if (Math.abs(sinY) < 0.999999) {
    const r12 = 2 * (y * z - w * x);
    const r22 = 1 - 2 * (x * x + y * y);
    const r01 = 2 * (x * y - w * z);
    const r00 = 1 - 2 * (y * y + z * z);
    rx = Math.atan2(-r12, r22);
    rz = Math.atan2(-r01, r00);
  } else {
    const r10 = 2 * (x * y + w * z);
    const r11 = 1 - 2 * (x * x + z * z);
    rx = Math.atan2(r10, r11);
    rz = 0;
  }
  return [cleanZero(rx * RAD_TO_DEG), cleanZero(ry * RAD_TO_DEG), cleanZero(rz * RAD_TO_DEG)];
}

/** Translation by `at` after the turn `q`. */
export function m4(at: V3, q: Quat): M4 {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy), 0, 2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx), 0, 2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy), 0, at[0], at[1], at[2], 1];
}
export function m4Mul(a: M4, b: M4): M4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
export function m4Apply(m: M4, p: V3): V3 {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}
/** Inverse of a rigid transform. */
export function m4Inv(m: M4): M4 {
  const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  const t = m4Apply(r, [m[12], m[13], m[14]]);
  r[12] = -t[0];
  r[13] = -t[1];
  r[14] = -t[2];
  return r;
}
/** The rotation part of a rigid transform as a quaternion. */
export function m4Quat(m: M4): Quat {
  const [m00, m10, m20, , m01, m11, m21, , m02, m12, m22] = m;
  const tr = m00 + m11 + m22;
  let q: Quat;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return qNorm(q);
}

/** Built z-up (manifold's extrude and revolve axis) to the world's y-up: (x, y, z) → (x, z, −y). */
export const Z_TO_Y: M4 = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];

/** A scale along the axes. */
export function m4Scale(v: V3): M4 {
  return [v[0], 0, 0, 0, 0, v[1], 0, 0, 0, 0, v[2], 0, 0, 0, 0, 1];
}
/** Inverse of any affine transform (rotation, scale and shear allowed). */
export function m4InvAffine(m: M4): M4 {
  const M = (r: number, c: number) => m[c * 4 + r];
  const cof = (r: number, c: number) => {
    const rs = [0, 1, 2].filter((x) => x !== r), cs = [0, 1, 2].filter((x) => x !== c);
    const v = M(rs[0], cs[0]) * M(rs[1], cs[1]) - M(rs[0], cs[1]) * M(rs[1], cs[0]);
    return (r + c) % 2 ? -v : v;
  };
  const det = M(0, 0) * cof(0, 0) + M(0, 1) * cof(0, 1) + M(0, 2) * cof(0, 2);
  if (Math.abs(det) < 1e-15) return m4Inv(m);
  const r = new Array<number>(16).fill(0);
  r[15] = 1;
  // inverse[i][j] = cof(j, i) / det, stored column-major
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[j * 4 + i] = cof(j, i) / det;
  const t = m4Apply(r, [m[12], m[13], m[14]]);
  r[12] = -t[0];
  r[13] = -t[1];
  r[14] = -t[2];
  return r;
}
/** The matrix with its three columns made unit length (the turn of a scaled turn). */
export function m4Unscaled(m: M4): M4 {
  const o = [...m];
  for (let c = 0; c < 3; c++) {
    const l = Math.hypot(m[c * 4], m[c * 4 + 1], m[c * 4 + 2]) || 1;
    for (let r = 0; r < 3; r++) o[c * 4 + r] = m[c * 4 + r] / l;
  }
  return o;
}
