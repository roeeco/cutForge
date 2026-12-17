/** Include endpoints and rest. Bound sample count independently of input magnitude. */
export function sweepInputs(lo: number, hi: number, maxStep: number, cap = 144): number[] {
  const count = Math.max(4, Math.min(cap, Math.ceil(Math.abs(hi - lo) / maxStep)));
  const values = Array.from({ length: count + 1 }, (_, i) => lo + (hi - lo) * i / count);
  if (lo < 0 && hi > 0 && !values.includes(0)) values.push(0);
  return values.sort((a, b) => a - b);
}

export type Bounds = { min: [number, number, number]; max: [number, number, number] };

export function boundsOf(points: readonly [number, number, number][]): Bounds {
  const min: Bounds['min'] = [Infinity, Infinity, Infinity], max: Bounds['max'] = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let i = 0; i < 3; i++) {
    min[i] = Math.min(min[i], p[i]);
    max[i] = Math.max(max[i], p[i]);
  }
  return { min, max };
}

/** Union of endpoint boxes expanded by the maximum movement between samples. */
export function sweptOverlap(a: Bounds, endA: Bounds, b: Bounds, endB: Bounds, padding: Bounds['min']) {
  return padding.every((p, i) =>
    Math.min(Math.max(a.max[i], endA.max[i]), Math.max(b.max[i], endB.max[i])) + p
      - Math.max(Math.min(a.min[i], endA.min[i]), Math.min(b.min[i], endB.min[i])) > 0.15);
}
