// Linear, Grid & Circular Array Patterns (Phase C): computes exact world copy
// offsets/rotations for live 3D previews and applies them as one undoable edit.
import type { Design, Sculpt, V3 } from '../model/types';
import { kernelNow } from './kernel';
import { duplicateShapes, moveShapes, turnShapes, worldPose } from './ops';
import { unionBox, worldBox } from './ui/geom';
import { qAxis, qRot } from './xform';

export type LinearPattern = { kind: 'linear'; count: number; axis: 0 | 1 | 2; spacing: number };
export type GridPattern = { kind: 'grid'; nx: number; nz: number; dx: number; dz: number };
export type CirclePattern = { kind: 'circle'; count: number; radius: number; axis: 0 | 1 | 2; rotateCopies: boolean };
export type PatternSpec = LinearPattern | GridPattern | CirclePattern;

export type PatternCopy = {
  shift: V3;
  rot?: { axis: V3; deg: number; pivot: V3 };
};

export const MAX_PATTERN_COPIES = 64;

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
const axisVec = (ax: 0 | 1 | 2): V3 => (ax === 0 ? [1, 0, 0] : ax === 1 ? [0, 1, 0] : [0, 0, 1]);

/** Selection bounding-box center in world coordinates. */
export function selectionCenter(sc: Sculpt, ids: string[]): V3 {
  if (kernelNow()) {
    const b = unionBox(ids.map((id) => worldBox(sc, id)));
    if (b) return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  }
  const pts = ids.map((id) => worldPose(sc, id).at);
  const n = Math.max(1, pts.length);
  return [
    pts.reduce((s, p) => s + p[0], 0) / n,
    pts.reduce((s, p) => s + p[1], 0) / n,
    pts.reduce((s, p) => s + p[2], 0) / n,
  ];
}

/** Pure transforms for each pattern copy (excludes index 0 / original). */
export function patternCopies(sc: Sculpt, ids: string[], spec: PatternSpec): PatternCopy[] {
  const live = ids.filter((id) => sc.shapes[id]);
  if (!live.length) return [];

  const out: PatternCopy[] = [];
  if (spec.kind === 'linear') {
    const n = Math.max(2, Math.min(MAX_PATTERN_COPIES, Math.round(spec.count)));
    for (let i = 1; i < n; i++) {
      const s: V3 = [0, 0, 0];
      s[spec.axis] = round6(i * spec.spacing);
      out.push({ shift: s });
    }
    return out;
  }

  if (spec.kind === 'grid') {
    const nx = Math.max(1, Math.min(16, Math.round(spec.nx)));
    const nz = Math.max(1, Math.min(16, Math.round(spec.nz)));
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        if (ix === 0 && iz === 0) continue;
        if (out.length >= MAX_PATTERN_COPIES - 1) return out;
        out.push({ shift: [round6(ix * spec.dx), 0, round6(iz * spec.dz)] });
      }
    }
    return out;
  }

  // Circular array around a ring center displaced by `radius` perpendicular to `axis`.
  const n = Math.max(2, Math.min(MAX_PATTERN_COPIES, Math.round(spec.count)));
  const center = selectionCenter(sc, live);
  const ax = axisVec(spec.axis);
  const rad: V3 = spec.axis === 0 ? [0, 0, 1] : [1, 0, 0];
  const ringCenter: V3 = [
    center[0] - rad[0] * spec.radius,
    center[1] - rad[1] * spec.radius,
    center[2] - rad[2] * spec.radius,
  ];
  const rel: V3 = [center[0] - ringCenter[0], center[1] - ringCenter[1], center[2] - ringCenter[2]];
  for (let i = 1; i < n; i++) {
    const deg = (360 * i) / n;
    const q = qAxis(ax, deg);
    const rotRel = qRot(q, rel);
    const p: V3 = [ringCenter[0] + rotRel[0], ringCenter[1] + rotRel[1], ringCenter[2] + rotRel[2]];
    const shift: V3 = [round6(p[0] - center[0]), round6(p[1] - center[1]), round6(p[2] - center[2])];
    out.push({
      shift,
      ...(spec.rotateCopies ? { rot: { axis: ax, deg, pivot: center } } : {}),
    });
  }
  return out;
}

/** Duplicate `ids` across the requested pattern, returning all newly created shape IDs. */
export function patternShapes(d: Design, ids: string[], spec: PatternSpec): string[] {
  const sc = d.sculpt;
  if (!sc) return [];
  const live = ids.filter((id) => sc.shapes[id]);
  if (!live.length) return [];
  const copies = patternCopies(sc, live, spec);
  const created: string[] = [];
  for (const c of copies) {
    const dup = duplicateShapes(d, live, [0, 0, 0]);
    if (!dup.length) continue;
    for (const cid of dup) if (sc.shapes[cid]?.locked) delete sc.shapes[cid].locked;
    if (c.rot) turnShapes(d, dup, c.rot.axis, c.rot.deg, c.rot.pivot);
    moveShapes(d, dup, c.shift);
    created.push(...dup);
  }
  return created;
}
