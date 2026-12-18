// Arbitrary-plane Split (Phase C): divides a shape across a plane into two
// editable parametric groups (each keeping the original shape plus a half-space
// cutter box), optionally separated by a gap.
import type { Design, Sculpt, V3 } from '../model/types';
import { vecToVec } from './arrange';
import { kernelNow } from './kernel';
import { addShape, duplicateShapes, groupShapes, moveShapes, parentOf, worldPose } from './ops';
import { worldBox } from './ui/geom';

export type SplitAxis = 'x' | 'y' | 'z' | 'work';
export type SplitPlane = { o: V3; n: V3 };

const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Compute the center/bounding box center of a shape, falling back to pose if kernel isn't loaded. */
function shapeCenterAndSpan(sc: Sculpt, id: string): { center: V3; span: number } {
  if (kernelNow()) {
    const b = worldBox(sc, id);
    if (b) {
      const center: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
      const span = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
      return { center, span };
    }
  }
  return { center: [...worldPose(sc, id).at] as V3, span: 100 };
}

/** Build a split plane passing near the shape center + offset along the chosen axis. */
export function splitPlaneOf(
  d: Design,
  id: string,
  axis: SplitAxis,
  offset: number,
  work?: { o: V3; n: V3 } | null,
): SplitPlane | null {
  const sc = d.sculpt;
  if (!sc?.shapes[id]) return null;
  const { center } = shapeCenterAndSpan(sc, id);
  const n: V3 =
    axis === 'x' ? [1, 0, 0]
      : axis === 'y' ? [0, 1, 0]
        : axis === 'z' ? [0, 0, 1]
          : norm(work?.n ?? [0, 1, 0]);
  const o: V3 = [round6(center[0] + n[0] * offset), round6(center[1] + n[1] * offset), round6(center[2] + n[2] * offset)];
  return { o, n };
}

/** Split `id` across `plane` into two editable groups; returns `[negHalfId, posHalfId]` or null. */
export function splitShape(d: Design, id: string, plane: SplitPlane, gap = 0): [string, string] | null {
  const sc = d.sculpt;
  const s = sc?.shapes[id];
  if (!sc || !s || s.locked) return null;

  const n = norm(plane.n);
  const { span } = shapeCenterAndSpan(sc, id);
  const R = Math.max(2000, span * 4);

  const [copyId] = duplicateShapes(d, [id], [0, 0, 0]);
  if (!copyId) return null;

  const parent = parentOf(sc, id);
  // Cutter boxes stand on their base in local +Y (0..R), so rotating local +Y to +n
  // covers the +n half-space cleanly from plane.o onward!
  const qKeepNeg = vecToVec([0, 1, 0], n);
  const qKeepPos = vecToVec([0, 1, 0], [-n[0], -n[1], -n[2]]);
  // `addShape(d, ..., parent)` converts world pose `[at, q]` into `parent` automatically.
  const oWorld = plane.o;
  const cutterProps = (q: ReturnType<typeof vecToVec>) => ({
    kind: 'box' as const,
    size: [R, R, R] as V3,
    at: [...oWorld] as V3,
    q,
    hole: true as const,
    color: s.color,
  });

  const holeA = addShape(d, cutterProps(qKeepNeg), parent);
  const holeB = addShape(d, cutterProps(qKeepPos), parent);

  const negGroup = groupShapes(d, [id, holeA]);
  const posGroup = groupShapes(d, [copyId, holeB]);
  if (!negGroup || !posGroup) return null;

  if (gap > 0) {
    const half = gap / 2;
    moveShapes(d, [negGroup], [-n[0] * half, -n[1] * half, -n[2] * half]);
    moveShapes(d, [posGroup], [n[0] * half, n[1] * half, n[2] * half]);
  }
  return [negGroup, posGroup];
}
