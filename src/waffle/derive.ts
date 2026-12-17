// Stage 2's derivation (WAFFLE_MODE.md §3.3, §6.1–6.2): the solid → two
// crossing families of slice planes → each plane's section → regions → parts.
// Everything here is derived at render time from the saved shapes and
// settings, and cached under the solid's key, the settings and the material.
import type { Design, P2, V3, WaffleFamily, WaffleSpec } from '../model/types';
import { buildSolid, shapeOfOriginal, solidKey } from '../sculpt/build';
import { circleSegments, scope, type CrossSection, type Kernel, type Manifold } from '../sculpt/kernel';
import { matOf } from '../model/materials';

export type Fam = 'a' | 'b';
/** A family's frame in top view: `s` along its slices, `n` their normal; `c` the solid's centre on the floor. */
export type FamFrame = { s: V3; n: V3; c: V3 };
export type Poly = [number, number][];
/**
 * A slice's own frame (W2): a point `o` of its plane, its in-plane axes `s` (along the slice) and `u` (up the slice), and
 * its normal `n`. A part's (x, y) is the world point o + x·s + y·u. Upright and unturned, u is the vertical and o is on
 * the floor, so y is the height, as before the slice gizmo.
 */
export type SliceFrame = { o: V3; s: V3; u: V3; n: V3 };
/** One slice plane: its family, stable id, position along the family's normal (mm from the centre), its turns, label number and frame. */
export type SliceDef = { fam: Fam; id: string; at: number; tilt: number; roll: number; num: number; label: string; frame: SliceFrame };
/** One region of a slice's section: a part to cut (outer ring CCW first, then holes), in its slice's frame (mm). */
export type Part = { key: string; label: string; fam: Fam; sliceId: string; sliceLabel: string; at: number; polys: Poly[]; area: number; frame: SliceFrame };

export type WaffleModel = {
  spec: WaffleSpec;
  frames: Record<Fam, FamFrame>;
  /** The solid's extent along each family's normal (mm from the centre). */
  ext: Record<Fam, [number, number]>;
  slices: SliceDef[];
  parts: Part[];
  /** Regions left out as too small or too thin. */
  tiny: number;
  empty: boolean;
  /** Material thickness and slot width (thickness + clearance). */
  t: number;
  slot: number;
  /** The solid's lowest and highest points (mm), after a base plate cut it flat. */
  y0: number;
  y1: number;
  /** With a base plate: the height of its top (the sculpture is cut flat there) and its outline in floor coordinates (x, −z). */
  plateY: number | null;
  plate: Poly[] | null;
  /** W3, coverage: shapes whose surface no kept part crosses (left out of the waffle), each with its middle. */
  missed: { shape: string; at: V3 }[];
};

export const LETTER: Record<Fam, string> = { a: 'A', b: 'B' };
/** The separator in part labels and keys (`A3·2`): not one of the piece-key separators (`@`, `#`, `~`). */
export const PART_SEP = '·';

/**
 * Family frames for a turn (degrees about the vertical): at 0°, A is seen face-on from the front and B from the side.
 * `angle`: between the families in top view (W2; 90 unless set).
 */
export function famFrames(turn: number, c: V3, angle = 90): Record<Fam, FamFrame> {
  const at = (deg: number) => {
    const r = (deg * Math.PI) / 180, co = Math.cos(r), si = Math.sin(r);
    return { s: [co, 0, -si] as V3, n: [si, 0, co] as V3 };
  };
  return { a: { ...at(turn), c }, b: { ...at(turn + angle), c } };
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const UP: V3 = [0, 1, 0];

/**
 * A slice's frame (W2): its family's plane at `at`, turned about its own middle (the point at height `ym` on it) by
 * `roll` about the vertical, then by `tilt` about its own horizontal axis (degrees; a positive tilt leans its top
 * towards +n).
 */
export function sliceFrame(f: FamFrame, at: number, tilt: number, roll: number, ym: number): SliceFrame {
  const p = add(add(f.c, f.n, at), UP, ym);
  const r = (roll * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r);
  // about the vertical: (x, z) → (x cos + z sin, −x sin + z cos)
  const yaw = (v: V3): V3 => [v[0] * cr + v[2] * sr, v[1], -v[0] * sr + v[2] * cr];
  const s1 = yaw(f.s), n1 = yaw(f.n);
  const t = (tilt * Math.PI) / 180, ct = Math.cos(t), st = Math.sin(t);
  const u: V3 = add([UP[0] * ct, UP[1] * ct, UP[2] * ct], n1, st);
  const n: V3 = add([n1[0] * ct, n1[1] * ct, n1[2] * ct], UP, -st);
  return { o: add(p, u, -ym), s: s1, u, n };
}
/** World → a slice's frame (x along s, y along u, z along n from the plane), as manifold's column-major Mat4. */
export function frameXform(F: SliceFrame): number[] {
  const { o, s, u, n } = F;
  return [s[0], u[0], n[0], 0, s[1], u[1], n[1], 0, s[2], u[2], n[2], 0, -dot(s, o), -dot(u, o), -dot(n, o), 1];
}
/** A point of a slice (x along it, y up it) in the world. */
export function slicePoint(F: SliceFrame, p: P2): V3 {
  return add(add(F.o, F.s, p.x), F.u, p.y);
}
/** Whether a slice stands upright (no tilt): its up is the vertical. */
export const upright = (F: SliceFrame) => Math.abs(F.u[1] - 1) < 1e-9;

/** World → a slice plane's frame: x along the slice, y up, z along the normal from the plane (manifold's Mat4). */
export function planeXform(f: FamFrame, at: number): number[] {
  const { s, n, c } = f;
  const tx = -(s[0] * c[0] + s[2] * c[2]), tz = -(n[0] * c[0] + n[2] * c[2]) - at;
  // rows: s, up, n (column-major storage)
  return [s[0], 0, n[0], 0, s[1], 1, n[1], 0, s[2], 0, n[2], 0, tx, 0, tz, 1];
}
/** A point of a slice plane (x along the slice, y up) in the world. */
export function planePoint(f: FamFrame, at: number, p: P2): V3 {
  return [f.c[0] + f.s[0] * p.x + f.n[0] * at, p.y, f.c[2] + f.s[2] * p.x + f.n[2] * at];
}

/** Slices per family by default: one per 35 mm of extent, 3 to 9. */
export const defaultCount = (extent: number) => Math.max(3, Math.min(9, Math.round(extent / 35)));

/** The settings in force: the saved ones, or the defaults for this solid. */
export function effectiveSpec(spec: WaffleSpec | undefined, ext: Record<Fam, [number, number]>): WaffleSpec {
  if (spec) return spec;
  return { turn: 0, a: { spacing: { by: 'count', n: defaultCount(ext.a[1] - ext.a[0]) } }, b: { spacing: { by: 'count', n: defaultCount(ext.b[1] - ext.b[0]) } } };
}

/** A family's slice positions: the student's, or evenly spaced (centred in equal bands, never at the very tip). */
export function familyPositions(fam: Fam, f: WaffleFamily, ext: [number, number]): { id: string; at: number; tilt?: number; roll?: number }[] {
  if (f.slices) return [...f.slices].sort((x, y) => x.at - y.at);
  const [lo, hi] = ext, w = hi - lo;
  if (!(w > 0)) return [];
  let ats: number[];
  if (f.spacing.by === 'count') {
    const n = Math.max(1, Math.min(60, Math.round(f.spacing.n)));
    ats = Array.from({ length: n }, (_, i) => lo + ((i + 0.5) * w) / n);
  } else {
    const g = Math.max(1, f.spacing.mm);
    const n = Math.max(1, Math.min(60, Math.floor(w / g)));
    ats = Array.from({ length: n }, (_, i) => (lo + hi) / 2 + (i - (n - 1) / 2) * g);
  }
  return ats.map((at, i) => ({ id: `${fam}${i + 1}`, at: Math.round(at * 1000) / 1000 }));
}

/** A slice's section in its plane, as a kernel CrossSection (the caller's scope frees it). */
export function sectionAt(solid: Manifold, f: FamFrame, at: number): CrossSection {
  return solid.transform(planeXform(f, at) as never).slice(0).simplify(0.01);
}

function polysOf(cs: CrossSection): Poly[] {
  return cs.toPolygons().map((p) => p.map(([x, y]) => [x, y] as [number, number]));
}
const ringArea = (r: Poly) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
};
/** Outer ring first (CCW), then holes (CW). */
export function orderRings(polys: Poly[]): Poly[] {
  const rings = polys.map((r) => ({ r, a: ringArea(r) }));
  const outer = rings.filter((x) => x.a > 0).sort((x, y) => y.a - x.a);
  const holes = rings.filter((x) => x.a <= 0);
  return [...outer.map((x) => x.r), ...holes.map((x) => x.r)];
}

const cache = new Map<string, WaffleModel>();

/** The waffle of a design: frames, slices and parts (no slots yet: see slots.ts). */
export function deriveWaffle(k: Kernel, d: Design): WaffleModel {
  const sc = d.sculpt;
  const mat = d.material;
  const t = mat.thickness;
  const clearance = d.waffle?.clearance ?? mat.clearance;
  const key = JSON.stringify([sc ? solidKey(sc) : '', d.waffle ?? null, t, clearance]);
  const hit = cache.get(key);
  if (hit) return hit;
  const model = scope(() => {
    const whole = buildSolid(k, sc);
    // a base plate: the sculpture is cut flat `flat` mm above its lowest point, and stands on the plate there
    const base = d.waffle?.base;
    const low = whole.isEmpty() ? 0 : whole.boundingBox().min[1];
    const plateY = base ? low + Math.max(0, base.flat) : null;
    const solid = base && base.flat > 0 ? whole.trimByPlane([0, 1, 0], plateY!) : whole;
    const empty = solid.isEmpty();
    const bb = empty ? { min: [0, 0, 0], max: [0, 0, 0] } : solid.boundingBox();
    const c: V3 = [(bb.min[0] + bb.max[0]) / 2, 0, (bb.min[2] + bb.max[2]) / 2];
    // extents along each family's normal: the solid's box in the family's frame
    const extOf = (f: FamFrame): [number, number] => {
      if (empty) return [0, 0];
      const b2 = solid.transform(planeXform(f, 0) as never).boundingBox();
      return [b2.min[2], b2.max[2]];
    };
    let frames = famFrames(d.waffle?.turn ?? 0, c, d.waffle?.angle ?? 90);
    const ext = { a: extOf(frames.a), b: extOf(frames.b) };
    const spec = effectiveSpec(d.waffle, ext);
    frames = famFrames(spec.turn, c, spec.angle ?? 90);
    // the middle a slice turns about: halfway up the solid
    const ym = (bb.min[1] + bb.max[1]) / 2;
    const slices: SliceDef[] = [];
    const parts: Part[] = [];
    let tiny = 0;
    for (const fam of ['a', 'b'] as Fam[]) {
      const pos = familyPositions(fam, spec[fam], ext[fam]);
      pos.forEach((p, i) => {
        const tilt = p.tilt ?? 0, roll = p.roll ?? 0;
        slices.push({ fam, id: p.id, at: p.at, tilt, roll, num: i + 1, label: `${LETTER[fam]}${i + 1}`, frame: sliceFrame(frames[fam], p.at, tilt, roll, ym) });
      });
    }
    // the solid turned once per family (the transform builds its search structure once), then cut at each height
    const turned = empty ? null : { a: solid.transform(planeXform(frames.a, 0) as never), b: solid.transform(planeXform(frames.b, 0) as never) };
    for (const sl of slices) {
      if (!turned) break;
      // an upright, unturned slice is cut from its family's turned solid; a turned one from the solid in its own frame
      const sec = (sl.tilt || sl.roll ? solid.transform(frameXform(sl.frame) as never).slice(0) : turned[sl.fam].slice(sl.at)).simplify(0.01);
      const regions = sec.decompose();
      const kept: { polys: Poly[]; area: number; x: number }[] = [];
      for (const r of regions) {
        const area = r.area();
        // too small, or narrower than 2t everywhere: left out (an info line, not a problem)
        if (area < (3 * t) ** 2 || r.offset(-t * 0.999, 'Miter').isEmpty()) {
          tiny++;
          continue;
        }
        const b = r.bounds();
        kept.push({ polys: orderRings(polysOf(r)), area, x: (b.min[0] + b.max[0]) / 2 });
      }
      kept.sort((p, q) => p.x - q.x);
      kept.forEach((r, i) => {
        const label = kept.length > 1 ? `${sl.label}${PART_SEP}${i + 1}` : sl.label;
        parts.push({ key: `w:${label}`, label, fam: sl.fam, sliceId: sl.id, sliceLabel: sl.label, at: sl.at, polys: r.polys, area: r.area, frame: sl.frame });
      });
    }
    let plate: Poly[] | null = null;
    if (base && !empty) {
      // the top view: world (x, y, z) → floor (x, −z), up becomes the projection's depth
      const foot = solid.transform([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1] as never).project();
      const fb = foot.bounds();
      const mg = Math.max(0, base.margin);
      if (base.shape === 'rect') plate = [[[fb.min[0] - mg, fb.min[1] - mg], [fb.max[0] + mg, fb.min[1] - mg], [fb.max[0] + mg, fb.max[1] + mg], [fb.min[0] - mg, fb.max[1] + mg]]];
      else if (base.shape === 'round') {
        const cx = (fb.min[0] + fb.max[0]) / 2, cy = (fb.min[1] + fb.max[1]) / 2;
        let r = 0;
        for (const ring of foot.toPolygons()) for (const [x, y] of ring) r = Math.max(r, Math.hypot(x - cx, y - cy));
        r += mg;
        plate = polysOf(k.CrossSection.circle(r, circleSegments(r)).translate([cx, cy]));
      } else plate = orderRings(polysOf(foot.offset(mg, 'Round', 2, circleSegments(Math.max(mg, 1))).simplify(0.01)));
    }
    const missed = empty ? [] : missedShapes(solid, slices, parts);
    return { spec, frames, ext, slices, parts, tiny, empty, t, slot: t + clearance, y0: bb.min[1], y1: bb.max[1], plateY, plate, missed } as WaffleModel;
  });
  cache.set(key, model);
  if (cache.size > 30) cache.delete(cache.keys().next().value as string);
  return model;
}

/**
 * W3, coverage (E2's idea, for a waffle): a shape is in the waffle when some slice crosses its surface where a part
 * was kept. Each triangle of the solid knows the shape it came from; where one straddles a slice's plane, the point it
 * crosses at is on that slice's section outline, so it is on a kept part's outline unless that bit was left out.
 */
function missedShapes(solid: Manifold, slices: SliceDef[], parts: Part[]): { shape: string; at: V3 }[] {
  const mesh = solid.getMesh();
  const np = mesh.numProp, vp = mesh.vertProperties, tv = mesh.triVerts;
  const P = (i: number): V3 => [vp[i * np], vp[i * np + 1], vp[i * np + 2]];
  const byShape = new Map<string, number[]>();
  for (let r = 0; r < mesh.runOriginalID.length; r++) {
    const id = shapeOfOriginal(mesh.runOriginalID[r]);
    // a shape with none of its surface left on the solid (inside another) is not asked for
    if (!id || mesh.runIndex[r + 1] <= mesh.runIndex[r]) continue;
    const list = byShape.get(id) ?? [];
    for (let t = mesh.runIndex[r] / 3; t < mesh.runIndex[r + 1] / 3; t++) list.push(t);
    byShape.set(id, list);
  }
  const keptOf = new Map(slices.map((sl) => [sl, parts.filter((p) => p.fam === sl.fam && p.sliceId === sl.id).flatMap((p) => p.polys)]));
  const near = (rings: Poly[], x: number, y: number) => {
    for (const r of rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [ax, ay] = r[j], [bx, by] = r[i];
        const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
        const u = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0;
        if (Math.hypot(x - ax - u * dx, y - ay - u * dy) < 0.6) return true;
      }
    return false;
  };
  const out: { shape: string; at: V3 }[] = [];
  for (const [shape, tris] of byShape) {
    let hit = false;
    for (const sl of slices) {
      const rings = keptOf.get(sl)!;
      if (!rings.length) continue;
      const F = sl.frame;
      const h = (q: V3) => dot([q[0] - F.o[0], q[1] - F.o[1], q[2] - F.o[2]], F.n);
      for (const t of tris) {
        const v = [P(tv[3 * t]), P(tv[3 * t + 1]), P(tv[3 * t + 2])];
        const hs = v.map(h);
        for (let e = 0; e < 3 && !hit; e++) {
          const a = v[e], b = v[(e + 1) % 3], ha = hs[e], hb = hs[(e + 1) % 3];
          if (ha > 0 === hb > 0 || ha === hb) continue;
          const k = ha / (ha - hb);
          const q: V3 = [a[0] + (b[0] - a[0]) * k - F.o[0], a[1] + (b[1] - a[1]) * k - F.o[1], a[2] + (b[2] - a[2]) * k - F.o[2]];
          if (near(rings, dot(q, F.s), dot(q, F.u))) hit = true;
        }
        if (hit) break;
      }
      if (hit) break;
    }
    if (!hit) {
      const c: V3 = [0, 0, 0];
      for (const t of tris) for (let j = 0; j < 3; j++) for (let x = 0; x < 3; x++) c[x] += P(tv[3 * t + j])[x] / (3 * tris.length);
      out.push({ shape, at: c });
    }
  }
  return out;
}

/** The material a waffle is cut from (the working one). */
export const waffleMat = (d: Design) => matOf(d, '');
