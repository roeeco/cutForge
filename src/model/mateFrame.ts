// The rest pose a mate gives its root (mech_and_optimise plan A1 item 1): pure geometry, called by `solveOnce` once
// the fixed board's frame is known. Feature frames are right-handed (x × y = n, n out of the picked face). The moving
// feature's frame is laid on the fixed one face to face: n_d = −n_f, x_d = R(n_f, turn)·x_f, y_d = n_d × x_d, its origin
// `gap` out along n_f. With D = [x y n] (columns), R = D_desired · D_currentᵀ (a proper rotation, det +1), and the root
// moves by Δ = T(o_d) · R · T(−o_m). Flip lays the other face down (the moving reference's face reversed).
import type { Design, Frame, Panel, V3 } from './types';
import type { FeatureRef, MateSpec } from './motionTypes';
import { featureLocal, resolveFeature, type ResolvedFeature } from './featureRefs';
import { tOf } from './materials';
import { v3add, v3clean, v3cross, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';

/** The moving reference as the mate uses it: its face reversed when flipped. */
export const movingRefOf = (m: MateSpec): FeatureRef => (m.flip ? { ...m.moving, face: (m.moving.face === 1 ? -1 : 1) as 1 | -1 } : m.moving);

/** Rotate `a` about unit `n` by `deg`. */
export function rotV(a: V3, n: V3, deg: number): V3 {
  const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return v3add(v3add(v3mul(a, c), v3mul(v3cross(n, a), s)), v3mul(n, v3dot(n, a) * (1 - c)));
}

type Rigid = { R: [V3, V3, V3]; /** R as rows */ t: V3 };
const apply = (X: Rigid, p: V3): V3 => v3add([v3dot(X.R[0], p), v3dot(X.R[1], p), v3dot(X.R[2], p)], X.t);
const rotate = (X: Rigid, p: V3): V3 => [v3dot(X.R[0], p), v3dot(X.R[1], p), v3dot(X.R[2], p)];

/** The rigid move that lays feature `m` on feature `f` (face to face, turned, gapped). */
export function layOn(f: ResolvedFeature, m: ResolvedFeature, turnDeg: number, gapMm: number): Rigid {
  const nd = v3mul(f.n, -1);
  const xd = v3norm(rotV(f.x, f.n, turnDeg));
  const yd = v3cross(nd, xd);
  const od = v3add(f.origin, v3mul(f.n, gapMm));
  // R = Dd · Dmᵀ: row i = Σ_k Dd[i][k] Dm[:,k]ᵀ
  const Dd = [xd, yd, nd], Dm = [m.x, m.y, m.n];
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => Dd[0][i] * Dm[0][j] + Dd[1][i] * Dm[1][j] + Dd[2][i] * Dm[2][j]) as V3) as [V3, V3, V3];
  const t = v3sub(od, [v3dot(R[0], m.origin), v3dot(R[1], m.origin), v3dot(R[2], m.origin)]);
  return { R, t };
}

/** The determinant of a rotation's rows (+1 for a proper rotation). */
export const detOf = (X: Rigid) => v3dot(X.R[0], v3cross(X.R[1], X.R[2]));

/** The rigid move from where a mated root is to where its mate puts it, or null when a reference does not resolve. */
export function mateDelta(d: Design, root: Panel, m: MateSpec): Rigid | null {
  if (m.moving.panel !== root.id) return null;
  const f = resolveFeature(d, m.fixed), mv = resolveFeature(d, movingRefOf(m));
  if (!f || !mv) return null;
  return layOn(f, mv, m.turnDeg, m.gapMm);
}

/** The frame a mate gives its root, or null when a reference does not resolve (the root then stays where it was). */
export function mateFrame(d: Design, root: Panel): Frame | null {
  const m = root.mate;
  if (!m || m.moving.panel !== root.id) return null;
  const f = resolveFeature(d, m.fixed), ref = movingRefOf(m), loc = featureLocal(d, ref);
  if (!f || !loc) return null;
  // worked out from the anchor alone (never from where the root was), so a second solve gives the same numbers:
  // the feature's x is the root's u, its outward normal is face · side · (u × v), its depth 0 or t
  const nd = v3mul(f.n, -1);
  const u = v3norm(rotV(f.x, f.n, m.turnDeg));
  const N = v3mul(nd, ref.face * root.frame.side);
  const v = v3cross(N, u);
  const depth = ref.face === 1 ? tOf(d, root.id) : 0;
  const od = v3add(f.origin, v3mul(f.n, m.gapMm));
  const o = v3sub(v3sub(v3sub(od, v3mul(u, loc.x)), v3mul(v, loc.y)), v3mul(N, root.frame.side * depth));
  return { o: v3clean(o), u: v3clean(u), v: v3clean(v), side: root.frame.side };
}

/** A rigid move as a column-major 4 × 4 matrix. */
export function rigidMatrix(X: Rigid): number[] {
  const R = X.R;
  return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, X.t[0], X.t[1], X.t[2], 1];
}

/** The turn (degrees) and gap (mm) that describe how feature `m` lies on feature `f` now, or null when not face to face on one line. */
export function measuredLay(f: ResolvedFeature, m: ResolvedFeature, tol = 0.01): { turnDeg: number; gapMm: number } | null {
  if (v3dot(f.n, m.n) > -1 + 1e-6) return null;
  const off = v3sub(m.origin, f.origin);
  const gap = v3dot(off, f.n);
  if (Math.hypot(...v3sub(off, v3mul(f.n, gap))) > tol) return null;
  const turn = (Math.atan2(v3dot(v3cross(f.x, m.x), f.n), v3dot(f.x, m.x)) * 180) / Math.PI;
  return { turnDeg: Math.round(turn * 1e6) / 1e6, gapMm: Math.round(gap * 1e6) / 1e6 };
}

/** Are these two boards a mated pair that stays apart (Align only, Moving part): never glued by the automatic seams. */
export function matedApart(d: Design, a: string, b: string): boolean {
  const pa = d.panels[a], pb = d.panels[b];
  return (!!pa?.mate && pa.mate.mode !== 'fixed' && pa.mate.fixed.panel === b) || (!!pb?.mate && pb.mate.mode !== 'fixed' && pb.mate.fixed.panel === a);
}
