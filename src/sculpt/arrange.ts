// Line up and mirror (milestone 132, SHAPES_TO_DIELINES_PLAN.md R13): shapes moved so their
// boxes' min, centre or max meet the anchor's (the last clicked) on one axis; mirrored across
// the selection's middle on one axis (its position reflected and its turn reflected).
import type { Design, Quat, V3 } from '../model/types';
import { worldBox, unionBox } from './box';
import { moveShapes, turnShapes, worldPose } from './ops';
import { alignedAxes, scaleShape } from './scale';
import { dropDistance } from './workplane';
import { qNorm, qRot, Q_ID } from './xform';

export type AlignAt = 'min' | 'mid' | 'max';

const vDot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vSub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vAdd = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vMul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const vCross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vNorm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Minimal unit quaternion rotating unit vector `from` to unit vector `to`. */
export function vecToVec(from: V3, to: V3): Quat {
  const a = vNorm(from), b = vNorm(to);
  const c = vDot(a, b);
  if (c > 1 - 1e-8) return [...Q_ID] as Quat;
  if (c < -1 + 1e-8) {
    const ortho: V3 = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    const ax = vNorm(vCross(a, ortho));
    return [ax[0], ax[1], ax[2], 0];
  }
  const cr = vCross(a, b);
  return qNorm([cr[0], cr[1], cr[2], 1 + c]);
}

function quatAxisDeg(q: Quat): { axis: V3; deg: number } {
  const nq = qNorm(q);
  const w = Math.max(-1, Math.min(1, nq[3]));
  const rad = 2 * Math.acos(w);
  const s = Math.sqrt(Math.max(0, 1 - w * w));
  const axis: V3 = s > 1e-6 ? [nq[0] / s, nq[1] / s, nq[2] / s] : [0, 1, 0];
  return { axis, deg: (rad * 180) / Math.PI };
}

/** Move every shape but the anchor so its box meets the anchor's on `axis` (0 x, 1 up, 2 z). Locked shapes become the preferred anchor. */
export function alignShapes(d: Design, ids: string[], anchor: string, axis: 0 | 1 | 2, at: AlignAt) {
  const sc = d.sculpt;
  if (!sc) return;
  const effAnchor = sc.shapes[anchor]?.locked ? anchor : (ids.find((id) => sc.shapes[id]?.locked) ?? anchor);
  const ab = worldBox(sc, effAnchor);
  if (!ab) return;
  const pick = (b: { min: V3; max: V3 }) => (at === 'min' ? b.min[axis] : at === 'max' ? b.max[axis] : (b.min[axis] + b.max[axis]) / 2);
  const target = pick(ab);
  for (const id of ids) {
    if (id === effAnchor || sc.shapes[id]?.locked) continue;
    const b = worldBox(sc, id);
    if (!b) continue;
    const off: V3 = [0, 0, 0];
    off[axis] = target - pick(b);
    if (Math.abs(off[axis]) > 1e-9) moveShapes(d, [id], off);
  }
}

/**
 * Mirror the shapes across the middle of their box on `axis`: each one's position is reflected
 * and its turn reflected (S R S, a turn again); an extrusion's sketch is reflected too. Groups
 * are expanded to their leaf descendants so mirroring a grouped half-sculpture reflects every
 * member cleanly across the shared midpoint.
 */
export function mirrorShapes(d: Design, ids: string[], axis: 0 | 1 | 2) {
  const sc = d.sculpt;
  if (!sc) return;
  const targets: string[] = [];
  const collect = (id: string) => {
    const s = sc.shapes[id];
    if (!s || s.locked) return;
    if (s.kind === 'group') {
      const unrotated = Math.abs(s.q[0]) + Math.abs(s.q[1]) + Math.abs(s.q[2]) < 1e-6;
      const unstretched = !s.stretch || s.stretch.every((x) => Math.abs(x - 1) < 1e-6);
      if (unrotated && unstretched && s.children?.length) {
        for (const cid of s.children) collect(cid);
        return;
      }
    }
    if (!targets.includes(id)) targets.push(id);
  };
  for (const id of ids) collect(id);
  if (!targets.length) return;
  const box = unionBox(targets.map((id) => worldBox(sc, id)));
  if (!box) return;
  const mid = (box.min[axis] + box.max[axis]) / 2;
  for (const id of targets) {
    const s = sc.shapes[id];
    if (!s) continue;
    const before = worldBox(sc, id);
    // the turn: S R S with S the reflection, as a quaternion: the axis's own component kept, the others negated
    const q = s.q;
    s.q = [axis === 0 ? q[0] : -q[0], axis === 1 ? q[1] : -q[1], axis === 2 ? q[2] : -q[2], q[3]] as Quat;
    if (s.sketch && (s.kind === 'extrude' || s.kind === 'revolve')) {
      // the sketch's own axis along the mirror's: x is x; y is −z on the floor and up on an upright plane.
      // Along the sketch's normal an extrusion is the same both ways: its place is enough.
      const flip = axis === 0 ? 'x' : (s.sketch.plane === 'floor' ? axis === 2 : axis === 1) ? 'y' : null;
      if (flip) {
        for (const p of Object.values(s.sketch.pts)) p[flip] = -p[flip];
        // reflected, arcs turn the other way and handles follow
        for (const g of Object.values(s.sketch.segs)) {
          if (g.k === 'arc') g.bulge = -g.bulge;
          if (g.k === 'bez') (g.ha = { ...g.ha, [flip]: -g.ha[flip] }), (g.hb = { ...g.hb, [flip]: -g.hb[flip] });
        }
      }
    }
    // its box's middle reflected across the selection's middle
    const after = worldBox(sc, id);
    if (!before || !after) continue;
    const c0 = (before.min[axis] + before.max[axis]) / 2, c1 = (after.min[axis] + after.max[axis]) / 2;
    const off: V3 = [0, 0, 0];
    off[axis] = 2 * mid - c0 - c1;
    moveShapes(d, [id], off);
  }
}

/**
 * A quarter turn from the card (SHAPES_STUDIO_PLAN.md S1, the S0 run's torus that could not stand on its side): the
 * selection turned `deg`° about a world (or single-shape local) axis through its box's middle, its lowest point kept
 * where it was, so a shape on the floor stays on the floor.
 */
export function turnQuarter(d: Design, ids: string[], axis: 0 | 1 | 2, deg = 90, opts?: { local?: boolean }) {
  const sc = d.sculpt;
  if (!sc || !ids.length) return;
  const b = unionBox(ids.map((id) => worldBox(sc, id)));
  if (!b) return;
  const centre: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  const baseAx: V3 = axis === 0 ? [1, 0, 0] : axis === 1 ? [0, 1, 0] : [0, 0, 1];
  const ax: V3 = opts?.local && ids.length === 1 && sc.shapes[ids[0]] ? qRot(worldPose(sc, ids[0]).q, baseAx) : baseAx;
  turnShapes(d, ids, ax, deg, centre);
  const after = unionBox(ids.map((id) => worldBox(sc, id)));
  if (after && Math.abs(after.min[1] - b.min[1]) > 1e-6) moveShapes(d, ids, [0, b.min[1] - after.min[1], 0]);
}

/**
 * Extended 3D alignment (Phase A): supports matching size (`Alt`) and centering each object on the reference edge
 * (`Ctrl`), plus aligning to a union box when `anchor` is null.
 */
export function alignShapesExtended(
  d: Design,
  ids: string[],
  anchor: string | null,
  axis: 0 | 1 | 2,
  at: AlignAt,
  opts?: { centerOnEdge?: boolean; matchSize?: boolean },
) {
  const sc = d.sculpt;
  if (!sc || !ids.length) return;
  const lockedAnchor = ids.find((id) => sc.shapes[id]?.locked);
  const effAnchor = anchor && sc.shapes[anchor]?.locked ? anchor : lockedAnchor ?? anchor;
  const ab = effAnchor ? worldBox(sc, effAnchor) : unionBox(ids.map((id) => worldBox(sc, id)));
  if (!ab) return;
  if (opts?.matchSize) {
    const want = ab.max[axis] - ab.min[axis];
    if (want > 1e-6) {
      for (const id of ids) {
        if (id === effAnchor || sc.shapes[id]?.locked) continue;
        const b = worldBox(sc, id);
        const s = sc.shapes[id];
        if (!b || !s) continue;
        const curSpan = b.max[axis] - b.min[axis];
        if (curSpan <= 1e-6) continue;
        const k = want / curSpan;
        const axMap = alignedAxes(s.q);
        const f: V3 = [1, 1, 1];
        if (axMap) {
          const ownAxis = axMap.indexOf(axis);
          if (ownAxis >= 0) f[ownAxis] = k;
        } else {
          f[0] = f[1] = f[2] = k;
        }
        scaleShape(d, id, f, [0, (b.max[1] - b.min[1]) / 2, 0]);
      }
    }
  }
  const abAfter = effAnchor ? worldBox(sc, effAnchor) : ab;
  if (!abAfter) return;
  const pickRef = (b: { min: V3; max: V3 }) => (at === 'min' ? b.min[axis] : at === 'max' ? b.max[axis] : (b.min[axis] + b.max[axis]) / 2);
  const target = pickRef(abAfter);
  for (const id of ids) {
    if ((effAnchor && id === effAnchor) || sc.shapes[id]?.locked) continue;
    const b = worldBox(sc, id);
    if (!b) continue;
    const cur = opts?.centerOnEdge && at !== 'mid' ? (b.min[axis] + b.max[axis]) / 2 : pickRef(b);
    const off: V3 = [0, 0, 0];
    off[axis] = target - cur;
    if (Math.abs(off[axis]) > 1e-9) moveShapes(d, [id], off);
  }
}

/** Space 3+ shapes equally between the outermost two along `axis` with equal clear gaps. */
export function distributeGaps(d: Design, ids: string[], axis: 0 | 1 | 2) {
  const sc = d.sculpt;
  if (!sc || ids.length < 3) return;
  const items = ids
    .map((id) => ({ id, b: worldBox(sc, id) }))
    .filter((x): x is { id: string; b: { min: V3; max: V3 } } => !!x.b)
    .sort((a, b) => (a.b.min[axis] + a.b.max[axis]) / 2 - (b.b.min[axis] + b.b.max[axis]) / 2);
  if (items.length < 3) return;
  const first = items[0], last = items[items.length - 1];
  const innerSpan = items.slice(1, -1).reduce((s, it) => s + (it.b.max[axis] - it.b.min[axis]), 0);
  const gap = (last.b.min[axis] - first.b.max[axis] - innerSpan) / (items.length - 1);
  let cursor = first.b.max[axis] + gap;
  for (let i = 1; i < items.length - 1; i++) {
    const it = items[i];
    if (!sc.shapes[it.id]?.locked) {
      const delta = cursor - it.b.min[axis];
      if (Math.abs(delta) > 1e-9) {
        const off: V3 = [0, 0, 0];
        off[axis] = delta;
        moveShapes(d, [it.id], off);
      }
    }
    cursor += (it.b.max[axis] - it.b.min[axis]) + gap;
  }
}

/**
 * Align `moving`'s clicked face to `fixed`'s clicked face: touching opposite normals by default, or flush same-side
 * normals (`mode: 'flush'`), plus optional `gap` along `fixed.n`.
 */
export function alignFaces(
  d: Design,
  fixed: { id: string; p: V3; n: V3 },
  moving: { id: string; p: V3; n: V3 },
  opts?: { mode?: 'touch' | 'flush'; gap?: number },
) {
  const sc = d.sculpt;
  if (!sc || !sc.shapes[moving.id] || fixed.id === moving.id) return;
  const fn = vNorm(fixed.n);
  const mn = vNorm(moving.n);
  const wantN: V3 = opts?.mode === 'flush' ? fn : [-fn[0], -fn[1], -fn[2]];
  const q = vecToVec(mn, wantN);
  const { axis, deg } = quatAxisDeg(q);
  if (deg > 1e-4) turnShapes(d, [moving.id], axis, deg, moving.p);
  const dist = vDot(vSub(moving.p, fixed.p), fn);
  const delta = (opts?.gap ?? 0) - dist;
  if (Math.abs(delta) > 1e-9) moveShapes(d, [moving.id], vMul(fn, delta));
}

/**
 * Carry an existing selection onto `target`'s face point & normal, orienting its bottom onto the face; `sink: true`
 * (`Shift`) recesses it halfway into the face.
 */
export function carryShapesOntoFace(d: Design, ids: string[], target: { p: V3; n: V3 }, opts?: { sink?: boolean }) {
  const sc = d.sculpt;
  if (!sc || !ids.length) return;
  const box = unionBox(ids.map((id) => worldBox(sc, id)));
  if (!box) return;
  const base: V3 = [(box.min[0] + box.max[0]) / 2, box.min[1], (box.min[2] + box.max[2]) / 2];
  const height = box.max[1] - box.min[1];
  const tn = vNorm(target.n);
  const curUp: V3 = ids.length === 1 ? vNorm(qRot(worldPose(sc, ids[0]).q, [0, 1, 0])) : [0, 1, 0];
  const { axis, deg } = quatAxisDeg(vecToVec(curUp, tn));
  if (deg > 1e-4) turnShapes(d, ids, axis, deg, base);
  const rel = vSub(target.p, base);
  const along = vDot(rel, tn);
  const lat = vSub(rel, vMul(tn, along));
  const drop = dropDistance(sc, ids, { o: target.p, n: tn });
  const normalShift = -(drop ?? vDot(vSub(base, target.p), tn)) + (opts?.sink ? -height / 2 : 0);
  const off = vAdd(lat, vMul(tn, normalShift));
  if (Math.hypot(off[0], off[1], off[2]) > 1e-9) moveShapes(d, ids, off);
}
