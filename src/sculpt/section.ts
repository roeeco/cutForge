// On-demand visual Section View helpers (Phase D): pure Three.js clipping plane math
// and bounding box limits; never modifies the Design.
import type { V3 } from '../model/types';

export type SectionAxis = 'x' | 'y' | 'z';
export type SectionState = { axis: SectionAxis; pos: number; flip?: boolean };

/**
 * Normal and plane constant matching Three.js clipping (`dot(normal, p) + constant >= 0` is kept).
 * `flip = false` keeps `coord <= pos`; `flip = true` keeps `coord >= pos`.
 */
export function sectionPlaneValues(s: SectionState): { normal: V3; constant: number } {
  const sign = s.flip ? 1 : -1;
  const normal: V3 =
    s.axis === 'x' ? [sign, 0, 0]
      : s.axis === 'y' ? [0, sign, 0]
        : [0, 0, sign];
  return { normal, constant: s.flip ? -s.pos : s.pos };
}

/** Padded slider bounds and midpoint for a bounding box along `axis`. */
export function sectionBounds(
  box: { min: V3; max: V3 } | null,
  axis: SectionAxis,
): { min: number; max: number; mid: number } {
  if (!box) return { min: -100, max: 100, mid: 0 };
  const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const min = Math.floor(box.min[idx] - 5);
  const max = Math.ceil(box.max[idx] + 5);
  const mid = Math.round((box.min[idx] + box.max[idx]) / 2);
  return { min, max: Math.max(min + 1, max), mid };
}
