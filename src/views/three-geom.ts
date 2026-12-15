// Build three.js geometry from the design model (derived, never authoritative).
import * as THREE from 'three';
import type { Design, Frame, Notch, Panel } from '../model/types';
import type { Contour, Vec2 } from '../geom/types';
import { flattenContour, pointInPolygon } from '../geom/vec';
import { holeCuts, ownOutline } from '../model/outline';
import polygonClipping from 'polygon-clipping';
import { throughRegions } from '../model/through';
import { panelExtras, panelNotches, panelOutlines } from '../model/geometry';
import { findEdge, segLength, type EdgeSeg } from '../model/edges';
import { normalizeNotches } from '../model/seams';
import { flapGeom, flapIsFlat } from '../model/edgeFeatures';
import type { P2 } from '../model/types';
import { frameNormal } from '../model/frame';
import { profileOf, tOf } from '../model/materials';
import { stackPolys } from '../model/stack';
import { stackTabPolys } from '../model/stackTab';
import { panelCellGrid } from '../model/cellGrid';

/**
 * Matrix taking panel-local (x, y, z) to world, with z measured along the
 * plane normal (u × v). Geometry for a panel whose material lies on the
 * negative-normal side is shifted to z ∈ [-t, 0] so the basis stays right-handed.
 */
export function frameMatrix(f: Frame): THREE.Matrix4 {
  const n = frameNormal(f);
  const m = new THREE.Matrix4();
  m.makeBasis(new THREE.Vector3(...f.u), new THREE.Vector3(...f.v), new THREE.Vector3(...n));
  m.setPosition(...f.o);
  return m;
}

/** Joint additions lying in a panel's own plane (not folded like a glue flap). */
function jointFlatAdds(d: Design, p: Panel): Vec2[][] {
  const out: Vec2[][] = [];
  for (const c of Object.values(d.connections)) for (const a of c.geom?.adds ?? []) if (a.flat && a.panelId === p.id) out.push(a.poly);
  return out;
}

/**
 * Open cut lines a joint makes in a board's face that 3D draws on the board
 * (milestone 74): a slit lock's slits and a tuck lock's catches. A bend's
 * slits are drawn on its band instead; lines on a flap past the board's edge
 * (a tear-off seal's perforations) fold away with it and are not drawn here.
 */
export function faceSlits(d: Design, p: Panel): { a: Vec2; b: Vec2 }[] {
  const out: { a: Vec2; b: Vec2 }[] = [];
  const on = (q: Vec2) => q.x >= -1e-6 && q.x <= p.w + 1e-6 && q.y >= -1e-6 && q.y <= p.h + 1e-6;
  for (const c of Object.values(d.connections)) {
    if (c.wing || (c.kind !== 'lock' && c.kind !== 'closure')) continue;
    for (const l of c.geom?.lines ?? []) if (l.panelId === p.id && on(l.a) && on(l.b)) out.push({ a: l.a, b: l.b });
  }
  return out;
}

const toShapePts = (pts: Vec2[]) => pts.map((p) => new THREE.Vector2(p.x, p.y));

/**
 * What a panel's 3D slab is made from: its outline rings, the holes in them,
 * its thickness and side. Plain data, so the stage can tell whether a panel's
 * slab really changed (its joints, a neighbour's slots, a fold-over's lock
 * slots) without tracking every part of the design that feeds it.
 */
export type PanelShape = { t: number; side: 1 | -1; rings: Vec2[][]; holes: Vec2[][] };

export function panelShape(d: Design, p: Panel, opts: { joints?: boolean; extraNotches?: Record<string, Notch[]> } = {}): PanelShape {
  // its own material's thickness (a ghost: the material it would be made in)
  const t = d.panels[p.id] ? tOf(d, p.id) : profileOf(d, p.material).thickness;
  const own = ownOutline(p);
  const notches = opts.joints === false ? {} : panelNotches(d, p);
  if (opts.joints !== false && opts.extraNotches) {
    const segByKey = new Map<string, EdgeSeg>();
    for (const r of own.rings) for (const e of r) segByKey.set(e.key, e);
    for (const [k, extra] of Object.entries(opts.extraNotches)) {
      if (!extra?.length) continue;
      const e = segByKey.get(k) ?? (() => {
        const fk = findEdge(p, k)?.key;
        return fk ? segByKey.get(fk) : undefined;
      })();
      if (e) notches[e.key] = normalizeNotches([...(notches[e.key] ?? []), ...extra], segLength(e));
    }
  }
  let rings = own.rings.flatMap((r) => panelOutlines(p, notches, r));
  // material a joint adds in the panel's own plane (a locking tab's barbs), and plain flaps on free
  // edges (milestone 67): they hold nothing and fold whichever way the student likes, so they show
  // flat in the board's plane, as the cut plan has them (they were missing from the stage)
  const flatAdds = opts.joints === false ? [] : [...jointFlatAdds(d, p), ...(p.edgeFlaps ?? []).filter((f) => flapIsFlat(d, p, f)).map((f) => flapGeom(d, p, f)?.adds[0]).filter((x): x is Vec2[] => !!x)];
  if (flatAdds.length) {
    const ring = (pts: Vec2[]) => pts.map((q) => [q.x, q.y] as [number, number]);
    const res = robustClip('union', rings.map((r) => [ring(r)]), flatAdds.map((k) => [ring(k)]));
    if (res) rings = res.map((poly) => poly[0].slice(0, -1).map(([x, y]) => ({ x, y })));
  }
  const extraHoles: Vec2[][] = [];
  // milestone 177: stacking feet and a tongue (stack.ts), added after the joints; a joint's notch above a foot is
  // closed by it into a slot, a hole the union keeps
  const stackAdds = opts.joints === false ? [] : [...(p.stack ? stackPolys(p) : []), ...stackTabPolys(p)];
  if (stackAdds.length) {
    const ring = (pts: Vec2[]) => pts.map((q) => [q.x, q.y] as [number, number]);
    const res = robustClip('union', rings.map((r) => [ring(r)]), stackAdds.map((k) => [ring(k)]));
    if (res) {
      rings = res.map((poly) => poly[0].slice(0, -1).map(([x, y]) => ({ x, y })));
      for (const poly of res) for (const h of poly.slice(1)) extraHoles.push(h.slice(0, -1).map(([x, y]) => ({ x, y })));
    }
  }
  const cuts = opts.joints === false ? [] : [...panelExtras(d, p).cuts, ...throughRegions(d, p.id)];
  if (cuts.length) {
    // material a joint removes past a corner
    const ring = (pts: Vec2[]) => pts.map((q) => [q.x, q.y] as [number, number]);
    const res = robustClip('difference', rings.map((r) => [ring(r)]), cuts.map((k) => [ring(k)]));
    if (res) {
      rings = res.map((poly) => poly[0].slice(0, -1).map(([x, y]) => ({ x, y })));
      // holes the subtraction made (a through-cut inside the panel)
      for (const poly of res) for (const h of poly.slice(1)) extraHoles.push(h.slice(0, -1).map(([x, y]) => ({ x, y })));
    }
  }
  const holes: Vec2[][] = [];
  for (const h of holeCuts(p)) for (const dc of h.contours) holes.push(flattenContour(dc, 0.05).slice().reverse());
  for (const h of own.holes) holes.push(h.slice().reverse());
  holes.push(...extraHoles);
  if (p.cellGrid?.op === 'cut') {
    for (const poly of panelCellGrid(d, p).polys) holes.push(poly.slice().reverse());
  }
  if (opts.joints !== false) holes.push(...panelExtras(d, p).holes);
  return { t, side: p.frame.side === -1 ? -1 : 1, rings, holes: holes.filter((h) => h.length >= 3) };
}

type Rings = [number, number][][];
/**
 * A union or difference of outlines that does not throw (milestone 155): polygon-clipping can fail to close a ring on
 * near-degenerate input (an oval plywood base's corner slivers did, in the browser); it is tried again with the points
 * rounded to 0.1 µm, and failing that the outline is kept as it was (null), rather than losing the whole board.
 */
function robustClip(op: 'union' | 'difference', a: Rings[], b: Rings[]): ReturnType<typeof polygonClipping.union> | null {
  const run = (x: Rings[], y: Rings[]) => (op === 'union' ? polygonClipping.union(x as never, ...(y as never[])) : polygonClipping.difference(x as never, ...(y as never[])));
  try {
    return run(a, b);
  } catch {
    const r = (g: Rings[]) => g.map((poly) => poly.map((ring) => ring.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4] as [number, number])));
    try {
      return run(r(a), r(b));
    } catch {
      return null;
    }
  }
}

/** A short fingerprint of a panel shape: equal fingerprints build the same slab. */
export function shapeKey(s: PanelShape): string {
  const r = (v: number) => Math.round(v * 1000);
  const ring = (pts: Vec2[]) => pts.map((q) => `${r(q.x)},${r(q.y)}`).join(' ');
  return `${s.t}|${s.side}|${s.rings.map(ring).join('/')}|${s.holes.map(ring).join('/')}`;
}

/** The slab (an extrusion of the outline, holes cut) for a panel shape. */
export function shapeGeometry(s: PanelShape): THREE.BufferGeometry {
  const shapes = s.rings.map((r) => new THREE.Shape(toShapePts(r)));
  // each hole goes into the ring that contains it
  for (const pts of s.holes) {
    if (!shapes.length) break;
    const k = shapes.length > 1 ? Math.max(0, s.rings.findIndex((r) => pointInPolygon(pts[0], r))) : 0;
    shapes[k].holes.push(new THREE.Path(toShapePts(pts)));
  }
  const g = new THREE.ExtrudeGeometry(shapes, { depth: s.t, bevelEnabled: false, curveSegments: 24 });
  if (s.side === -1) g.translate(0, 0, -s.t);
  g.computeVertexNormals();
  return g;
}

export function panelGeometry(d: Design, p: Panel, opts: { joints?: boolean; extraNotches?: Record<string, Notch[]> } = {}): THREE.BufferGeometry {
  return shapeGeometry(panelShape(d, p, opts));
}

export function contourLinePoints(c: Contour, z: number): THREE.Vector3[] {
  const pts = flattenContour(c, 0.05);
  const out = pts.map((q) => new THREE.Vector3(q.x, q.y, z));
  if (c.closed && out.length) out.push(out[0].clone());
  return out;
}

export function contourShapeGeometry(c: Contour): THREE.ShapeGeometry {
  return new THREE.ShapeGeometry(new THREE.Shape(toShapePts(flattenContour(c, 0.05))));
}

/** z of the two faces of a panel slab in frame-matrix coordinates. */
export function faceZ(p: Panel, t: number): [number, number] {
  return p.frame.side === 1 ? [0, t] : [-t, 0];
}

/** A glue flap lying on a panel face: slab between z0 and z1 measured into the material. */
export function flapGeometry(p: Panel, poly: P2[], z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(toShapePts(poly)), { depth: z1 - z0, bevelEnabled: false });
  // material z → frame-matrix z (along u × v)
  if (p.frame.side === 1) g.translate(0, 0, z0);
  else g.translate(0, 0, -z1);
  return g;
}

const SKIP_TOL = 0.08;

function pointOnSkip(q: Vec2, sk: { a: Vec2; b: Vec2 }, tol = SKIP_TOL): boolean {
  const dx = sk.b.x - sk.a.x, dy = sk.b.y - sk.a.y;
  const L = Math.hypot(dx, dy);
  if (L < 1e-9) return false;
  const ux = dx / L, uy = dy / L;
  const perp = Math.abs((q.x - sk.a.x) * -uy + (q.y - sk.a.y) * ux);
  if (perp > tol) return false;
  const par = (q.x - sk.a.x) * ux + (q.y - sk.a.y) * uy;
  return par >= -tol && par <= L + tol;
}

function uncoveredPieces(a: Vec2, b: Vec2, skips: { a: Vec2; b: Vec2 }[], tol = SKIP_TOL): [Vec2, Vec2][] {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L = Math.hypot(dx, dy);
  if (L < 1e-9) return [];
  const ux = dx / L, uy = dy / L;
  const covered: [number, number][] = [];
  for (const sk of skips) {
    const sdx = sk.b.x - sk.a.x, sdy = sk.b.y - sk.a.y;
    const sL = Math.hypot(sdx, sdy);
    if (sL < 1e-9) continue;
    const sux = sdx / sL, suy = sdy / sL;
    const da = Math.abs((a.x - sk.a.x) * -suy + (a.y - sk.a.y) * sux);
    const db = Math.abs((b.x - sk.a.x) * -suy + (b.y - sk.a.y) * sux);
    if (da > tol || db > tol) continue;
    const pa = (sk.a.x - a.x) * ux + (sk.a.y - a.y) * uy;
    const pb = (sk.b.x - a.x) * ux + (sk.b.y - a.y) * uy;
    const t0 = Math.max(0, Math.min(pa, pb) - tol);
    const t1 = Math.min(L, Math.max(pa, pb) + tol);
    if (t1 > t0 + 1e-6) covered.push([t0, t1]);
  }
  if (!covered.length) return [[a, b]];
  covered.sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const iv of covered) {
    const last = merged[merged.length - 1];
    if (last && iv[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], iv[1]);
    else merged.push([iv[0], iv[1]]);
  }
  const out: [Vec2, Vec2][] = [];
  let cur = 0;
  for (const [t0, t1] of merged) {
    if (t0 - cur > 0.05) out.push([{ x: a.x + ux * cur, y: a.y + uy * cur }, { x: a.x + ux * t0, y: a.y + uy * t0 }]);
    cur = Math.max(cur, t1);
  }
  if (L - cur > 0.05) out.push([{ x: a.x + ux * cur, y: a.y + uy * cur }, { x: a.x + ux * L, y: a.y + uy * L }]);
  return out;
}

function ringOutline(rings: Vec2[][], z0: number, z1: number, threshold: number, skipSegments?: { a: Vec2; b: Vec2 }[]): THREE.BufferGeometry {
  const pts: number[] = [];
  const cosT = Math.cos((threshold * Math.PI) / 180);
  const skips = skipSegments?.length ? skipSegments : null;
  for (const ring of rings) {
    const n = ring.length;
    if (n < 2) continue;
    if (!skips) {
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n], p = ring[(i + n - 1) % n];
        for (const z of [z0, z1]) pts.push(a.x, a.y, z, b.x, b.y, z);
        // across the thickness where the outline turns more than the threshold
        const u = { x: a.x - p.x, y: a.y - p.y }, v = { x: b.x - a.x, y: b.y - a.y };
        const lu = Math.hypot(u.x, u.y), lv = Math.hypot(v.x, v.y);
        if (lu > 1e-9 && lv > 1e-9 && (u.x * v.x + u.y * v.y) / (lu * lv) < cosT) pts.push(a.x, a.y, z0, a.x, a.y, z1);
      }
      continue;
    }
    const pieces = ring.map((a, i) => uncoveredPieces(a, ring[(i + 1) % n], skips));
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], p = ring[(i + n - 1) % n];
      for (const [qa, qb] of pieces[i]) {
        for (const z of [z0, z1]) pts.push(qa.x, qa.y, z, qb.x, qb.y, z);
      }
      // suppress thickness verticals on fold junctions or vertices belonging only to suppressed edges
      const prevHas = pieces[(i + n - 1) % n].length > 0;
      const currHas = pieces[i].length > 0;
      if (!prevHas && !currHas) continue;
      if (skips.some((sk) => pointOnSkip(a, sk))) continue;
      const u = { x: a.x - p.x, y: a.y - p.y }, v = { x: b.x - a.x, y: b.y - a.y };
      const lu = Math.hypot(u.x, u.y), lv = Math.hypot(v.x, v.y);
      if (lu > 1e-9 && lv > 1e-9 && (u.x * v.x + u.y * v.y) / (lu * lv) < cosT) pts.push(a.x, a.y, z0, a.x, a.y, z1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

/**
 * A board's outline lines (milestone 79): its rings and holes at both faces,
 * and the edges across its thickness where the outline turns sharply. Drawn
 * from the 2D outline rather than found in the triangulated slab, whose
 * slivers (slots near an edge) made EdgesGeometry draw lines across the face.
 */
export function slabOutline(s: PanelShape, threshold = 25, skipSegments?: { a: Vec2; b: Vec2 }[]): THREE.BufferGeometry {
  const z0 = s.side === -1 ? -s.t : 0, z1 = z0 + s.t;
  return ringOutline([...s.rings, ...s.holes], z0, z1, threshold, skipSegments);
}

/** Crisp cut-edge outline for a flap slab, optionally skipping its hinged base edge. */
export function flapOutline(poly: P2[], p: Panel, z0: number, z1: number, skipEdge?: [P2, P2], threshold = 25): THREE.BufferGeometry {
  const fz0 = p.frame.side === 1 ? z0 : -z1;
  const fz1 = p.frame.side === 1 ? z1 : -z0;
  return ringOutline([poly], fz0, fz1, threshold, skipEdge ? [{ a: skipEdge[0], b: skipEdge[1] }] : undefined);
}
