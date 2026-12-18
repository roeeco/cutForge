import type { Frame, V3 } from '../model/types';
import { v3add, v3cross, v3dot, v3mul, v3sub } from '../geom/v3';

export type Rigid = Omit<Frame, 'side'> & { n: V3 };
export const identity: Rigid = { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] };
export const degrees = (angle: number) => angle * Math.PI / 180;

export function vector(r: Rigid, [x, y, z]: V3): V3 {
  return v3add(v3add(v3mul(r.u, x), v3mul(r.v, y)), v3mul(r.n, z));
}

export const point = (r: Rigid, p: V3): V3 => v3add(r.o, vector(r, p));

export function compose(a: Rigid, b: Rigid): Rigid {
  return { o: point(a, b.o), u: vector(a, b.u), v: vector(a, b.v), n: vector(a, b.n) };
}

/** Exact inverse for orthonormal rigid transforms (`rotation` and compositions of `rotation`). */
export function inverse(r: Rigid): Rigid {
  return {
    o: [-v3dot(r.u, r.o), -v3dot(r.v, r.o), -v3dot(r.n, r.o)],
    u: [r.u[0], r.v[0], r.n[0]],
    v: [r.u[1], r.v[1], r.n[1]],
    n: [r.u[2], r.v[2], r.n[2]],
  };
}

export function rotation(pivot: V3, axis: V3, angle: number): Rigid {
  const radians = degrees(angle), c = Math.cos(radians), s = Math.sin(radians);
  const rotate = (v: V3) => v3add(v3add(v3mul(v, c), v3mul(v3cross(axis, v), s)), v3mul(axis, v3dot(axis, v) * (1 - c)));
  return { o: v3sub(pivot, rotate(pivot)), u: rotate(identity.u), v: rotate(identity.v), n: rotate(identity.n) };
}

export function poseFrame(frame: Frame, delta: Rigid): Frame {
  return { ...frame, o: point(delta, frame.o), u: vector(delta, frame.u), v: vector(delta, frame.v) };
}
