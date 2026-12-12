// The rest pose a mate gives its root (mech_and_optimise plan A1 item 1): pure geometry, called by `solveOnce` once
// the fixed board's frame is known. Feature frames are right-handed (x × y = n, n out of the picked face). The moving
// feature's frame is laid on the fixed one face to face: n_d = −n_f, x_d = R(n_f, turn)·x_f, y_d = n_d × x_d, its origin
// `gap` out along n_f. With D = [x y n] (columns), R = D_desired · D_currentᵀ (a proper rotation, det +1), and the root
// moves by Δ = T(o_d) · R · T(−o_m). Flip lays the other face down (the moving reference's face reversed).
// Two edges are the exception: they meet along one line and Turn folds about it (`layFrame`).
import type { Design, Frame, Panel, V3 } from './types';
import type { FeatureRef, MateSpec } from './motionTypes';
import { edgeAxes, edgeOf, featureLocal, resolveFeature, type ResolvedFeature } from './featureRefs';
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

type Lay = Pick<MateSpec, 'turnDeg' | 'gapMm' | 'alongMm'>;

/**
 * Where the moving feature's frame goes on the fixed one. Most pairs lie face to face: n_d = −n_f, x_d = R(n_f, turn)·x_f.
 * Two edges meet along one line instead: x_d = −x_f (the edges run against each other, as two outlines that meet do),
 * and the turn swings the moving board about that line (0: side by side in one plane, the picked faces flush; +90:
 * folded up towards the picked face). Gap moves out along n_f; along slides along a fixed edge.
 */
export function layFrame(f: ResolvedFeature, movingKind: FeatureRef['kind'], o: Lay): { x: V3; y: V3; n: V3; o: V3 } {
  const along = f.kind === 'edge' ? (o.alongMm ?? 0) : 0;
  const od = v3add(v3add(f.origin, v3mul(f.n, o.gapMm)), v3mul(f.x, along));
  if (f.kind === 'edge' && movingKind === 'edge') {
    const x = v3mul(f.x, -1);
    // a positive turn folds the board up off the picked face (about −x: the board lies on the far side of its edge)
    const n = v3norm(rotV(v3mul(f.n, -1), f.x, -o.turnDeg));
    return { x, y: v3cross(n, x), n, o: od };
  }
  const n = v3mul(f.n, -1);
  const x = v3norm(rotV(f.x, f.n, o.turnDeg));
  return { x, y: v3cross(n, x), n, o: od };
}

/** The rigid move that lays feature `m` on feature `f` (`layFrame`). */
export function layOn(f: ResolvedFeature, m: ResolvedFeature, o: Lay): Rigid {
  const D = layFrame(f, m.kind, o);
  // R = Dd · Dmᵀ: row i = Σ_k Dd[k][i] Dm[k]
  const Dd = [D.x, D.y, D.n], Dm = [m.x, m.y, m.n];
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => Dd[0][i] * Dm[0][j] + Dd[1][i] * Dm[1][j] + Dd[2][i] * Dm[2][j]) as V3) as [V3, V3, V3];
  const t = v3sub(D.o, [v3dot(R[0], m.origin), v3dot(R[1], m.origin), v3dot(R[2], m.origin)]);
  return { R, t };
}

/** The determinant of a rotation's rows (+1 for a proper rotation). */
export const detOf = (X: Rigid) => v3dot(X.R[0], v3cross(X.R[1], X.R[2]));

/** The rigid move from where a mated root is to where its mate puts it, or null when a reference does not resolve. */
export function mateDelta(d: Design, root: Panel, m: MateSpec): Rigid | null {
  if (m.moving.panel !== root.id) return null;
  const f = resolveFeature(d, m.fixed), mv = resolveFeature(d, movingRefOf(m));
  if (!f || !mv) return null;
  return layOn(f, mv, m);
}

/** A feature's axes as coefficients of its board's (u, v, W), W its material direction: from the outline alone. */
function localAxes(d: Design, ref: FeatureRef, side: 1 | -1): { x: V3; y: V3; n: V3 } | null {
  if (ref.kind === 'edge') {
    const e = edgeOf(d, ref.panel, ref.edge);
    return e ? edgeAxes(e, ref.face, side) : null;
  }
  // x along u, n out of the face (face · W), y = n × x = face · side · v
  return { x: [1, 0, 0], y: [0, ref.face * side, 0], n: [0, 0, ref.face] };
}

/** The frame a mate gives its root, or null when a reference does not resolve (the root then stays where it was). */
export function mateFrame(d: Design, root: Panel): Frame | null {
  const m = root.mate;
  if (!m || m.moving.panel !== root.id) return null;
  const f = resolveFeature(d, m.fixed), ref = movingRefOf(m), loc = featureLocal(d, ref), C = localAxes(d, ref, root.frame.side);
  if (!f || !loc || !C) return null;
  // worked out from the anchor and the moving board's outline alone (never from where the root was), so a second solve
  // gives the same numbers. The feature's axes are C · (u, v, W), so (u, v, W) = Cᵀ · (its desired axes).
  const D = layFrame(f, ref.kind, m);
  const col = (j: number): V3 => v3add(v3add(v3mul(D.x, C.x[j]), v3mul(D.y, C.y[j])), v3mul(D.n, C.n[j]));
  const u = v3norm(col(0)), v = v3norm(col(1)), W = v3norm(col(2));
  const depth = ref.face === 1 ? tOf(d, root.id) : 0;
  const o = v3sub(v3sub(v3sub(D.o, v3mul(u, loc.x)), v3mul(v, loc.y)), v3mul(W, depth));
  return { o: v3clean(o), u: v3clean(u), v: v3clean(v), side: root.frame.side };
}

/** A rigid move as a column-major 4 × 4 matrix. */
export function rigidMatrix(X: Rigid): number[] {
  const R = X.R;
  return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, X.t[0], X.t[1], X.t[2], 1];
}

/**
 * The turn (degrees), gap and slide along (mm) that describe how feature `m` lies on feature `f` now (`layFrame`'s
 * inverse), or null when it does not lie on it that way.
 */
export function measuredLay(f: ResolvedFeature, m: ResolvedFeature, tol = 0.01): { turnDeg: number; gapMm: number; alongMm: number } | null {
  const off = v3sub(m.origin, f.origin);
  const gap = v3dot(off, f.n), along = f.kind === 'edge' ? v3dot(off, f.x) : 0;
  if (Math.hypot(...v3sub(v3sub(off, v3mul(f.n, gap)), v3mul(f.x, along))) > tol) return null;
  let turn: number;
  if (f.kind === 'edge' && m.kind === 'edge') {
    if (v3dot(f.x, m.x) > -1 + 1e-6) return null;
    const back = v3mul(f.n, -1);
    turn = -Math.atan2(v3dot(v3cross(back, m.n), f.x), v3dot(back, m.n));
  } else {
    if (v3dot(f.n, m.n) > -1 + 1e-6) return null;
    turn = Math.atan2(v3dot(v3cross(f.x, m.x), f.n), v3dot(f.x, m.x));
  }
  const r6 = (x: number) => Math.round(x * 1e6) / 1e6 + 0;
  return { turnDeg: r6((turn * 180) / Math.PI), gapMm: r6(gap), alongMm: r6(along) };
}

/** Are these two boards a mated pair that stays apart (Align only, Moving part): never glued by the automatic seams. */
export function matedApart(d: Design, a: string, b: string): boolean {
  const pa = d.panels[a], pb = d.panels[b];
  return (!!pa?.mate && pa.mate.mode !== 'fixed' && pa.mate.fixed.panel === b) || (!!pb?.mate && pb.mate.mode !== 'fixed' && pb.mate.fixed.panel === a);
}
