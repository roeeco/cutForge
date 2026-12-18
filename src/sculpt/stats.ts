// Purely geometric solid statistics (volume, surface area, mass, bounding box)
// computed directly from the manifold-3d solid and material density.
import type { Design, Sculpt, V3 } from '../model/types';
import { densityOf } from '../model/materials';
import { buildShape, buildSolid } from './build';
import { scope, type Kernel, type Manifold } from './kernel';
import { parentMatrix, parentOf } from './tree';

export type SolidMetrics = {
  volumeCm3: number;
  surfaceAreaCm2: number;
  massG: number;
  bbox: { w: number; d: number; h: number; min: V3; max: V3 };
};

export type SculptStats = {
  total: SolidMetrics | null;
  selection: SolidMetrics | null;
  solidOnlyVolumeCm3: number;
  density: number;
};

/** Compute volume, surface area, mass, and bounding box for a Manifold (without deleting `m`). */
export function metricsOf(m: Manifold, density: number): SolidMetrics | null {
  if (m.isEmpty()) return null;
  const volMm3 = m.volume();
  const areaMm2 = m.surfaceArea();
  const bb = m.boundingBox();
  if (!Number.isFinite(volMm3) || !Number.isFinite(areaMm2)) return null;
  const volumeCm3 = Math.max(0, volMm3 / 1000);
  const surfaceAreaCm2 = Math.max(0, areaMm2 / 100);
  const min: V3 = [bb.min[0], bb.min[1], bb.min[2]];
  const max: V3 = [bb.max[0], bb.max[1], bb.max[2]];
  return {
    volumeCm3,
    surfaceAreaCm2,
    massG: volumeCm3 * density,
    bbox: {
      min,
      max,
      w: Math.max(0, max[0] - min[0]),
      h: Math.max(0, max[1] - min[1]),
      d: Math.max(0, max[2] - min[2]),
    },
  };
}

function stripHoles(sc: Sculpt): Sculpt {
  const shapes: Sculpt['shapes'] = {};
  for (const [id, s] of Object.entries(sc.shapes)) {
    shapes[id] = s.hole ? { ...s, hole: undefined } : s;
  }
  return { ...sc, shapes };
}

function withoutHoles(sc: Sculpt): Sculpt {
  const shapes: Sculpt['shapes'] = {};
  for (const [id, s] of Object.entries(sc.shapes)) {
    if (s.hole) continue;
    shapes[id] =
      s.kind === 'group' && s.children
        ? { ...s, children: s.children.filter((c) => !sc.shapes[c]?.hole) }
        : s;
  }
  return { ...sc, order: sc.order.filter((id) => !sc.shapes[id]?.hole), shapes };
}

/**
 * Compute live statistics for a sculpture design and optional selected shape IDs.
 * - `total`: net solid (top-level solids minus grouped holes).
 * - `selection`: union of selected shapes in world space (a single selected hole is measured as its solid volume).
 * - `solidOnlyVolumeCm3`: total volume of solid shapes only, ignoring all `hole: true` cutters (for hole-removal % math).
 */
export function computeSculptStats(k: Kernel, d: Design, selectedIds: string[] = []): SculptStats {
  const density = densityOf(d.material);
  const sc = d.sculpt;
  if (!sc || !sc.order.length) {
    return { total: null, selection: null, solidOnlyVolumeCm3: 0, density };
  }

  const total = metricsOf(buildSolid(k, sc), density);

  let selection: SolidMetrics | null = null;
  const validSel = selectedIds.filter((id) => !!sc.shapes[id]);
  if (validSel.length > 0) {
    selection = scope(() => {
      const stripped = validSel.some((id) => sc.shapes[id]?.hole) ? stripHoles(sc) : sc;
      const parts = validSel.map((id) => {
        const useSc = validSel.length === 1 && sc.shapes[id]?.hole ? stripped : sc;
        const m = buildShape(k, useSc, id);
        if (parentOf(sc, id)) {
          return m.transform(parentMatrix(sc, id) as never);
        }
        return m;
      });
      const combined = parts.length === 1 ? parts[0] : k.Manifold.union(parts);
      return metricsOf(combined, density);
    });
  }

  const hasHole = Object.values(sc.shapes).some((s) => !!s.hole);
  let solidOnlyVolumeCm3 = total?.volumeCm3 ?? 0;
  if (hasHole) {
    solidOnlyVolumeCm3 = scope(() => {
      const solidsOnly = withoutHoles(sc);
      const topIds = solidsOnly.order.filter((id) => !!solidsOnly.shapes[id]);
      if (!topIds.length) return 0;
      const combined =
        topIds.length === 1
          ? buildShape(k, solidsOnly, topIds[0])
          : k.Manifold.union(topIds.map((id) => buildShape(k, solidsOnly, id)));
      return combined.isEmpty() ? 0 : Math.max(0, combined.volume() / 1000);
    });
  }

  return { total, selection, solidOnlyVolumeCm3, density };
}
