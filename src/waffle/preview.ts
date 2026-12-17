// *Slice it* on the workbench's choices (ONE_FRAME_PLAN.md U5, SHAPES_STUDIO_PLAN.md W0): how many parts the waffle
// cuts, in the design's material, and its three-quarter picture. The design is not changed.
import type { Design } from '../model/types';
import { kernelNow } from '../sculpt/kernel';
import { solidKey } from '../sculpt/build';
import { waffleParts } from './pieces';
import { waffleThumbSvg } from './thumb';

export const wafflePreviewKey = (d: Design) => `waffle|${d.sculpt ? solidKey(d.sculpt) : ''}|${d.material.id}:${d.material.thickness}|${JSON.stringify(d.waffle ?? null)}`;

export function wafflePreview(d: Design): Promise<{ n: number; material: Design['material']; picture: string | null } | null> {
  if (!d.sculpt?.order.length || !kernelNow()) return Promise.resolve(null);
  try {
    const x: Design = { ...d, outcome: 'waffle' };
    const f = waffleParts(x);
    const n = f.parts.length + (f.plate ? 1 : 0);
    if (!n) return Promise.resolve(null);
    const svg = waffleThumbSvg(x);
    return Promise.resolve({ n, material: d.material, picture: svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null });
  } catch {
    return Promise.resolve(null);
  }
}
