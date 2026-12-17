// SHAPES_STUDIO_PLAN.md E2: does the made model cover the shape? Points are sampled over each face of the shape and
// each is looked for on a board or a fold panel of the made model, as the model stands put together. Lamina's idea
// (a coverage measure), written fresh: no code of theirs.
import * as THREE from 'three';
import type { Design, MakeSpec, V3 } from '../model/types';
import type { FaceKey, PFace, Polyhedron } from '../model/polyhedron';
import { keyParts } from '../model/polyhedron';
import { panelEdges } from '../model/edges';
import { matDir } from '../model/frame';
import { tOf } from '../model/materials';
import { foldDisplay } from '../views/foldView';

/** Below this share of the shape's area covered, the made model is a problem (plan E2: 99%). */
export const COVER_MIN = 0.99;

type P2 = { x: number; y: number };
export type Coverage = { pct: number; faces: { key: FaceKey; area: number; covered: number }[] };

const faceAt = (f: PFace, q: P2): V3 => [0, 1, 2].map((i) => f.frame.o[i] + f.frame.u[i] * q.x + f.frame.v[i] * q.y) as V3;

function inRing(r: P2[], p: P2): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i].y > p.y !== r[j].y > p.y && p.x < ((r[j].x - r[i].x) * (p.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) inside = !inside;
  return inside;
}

function segDist(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

const ringDist = (r: P2[], p: P2) => r.reduce((m, a, i) => Math.min(m, segDist(p, a, r[(i + 1) % r.length])), Infinity);

/**
 * Points on a face, about `n` of them on a grid, each at least `inset(ring, i)` in from edge i of the ring (0 the
 * outline, k hole k − 1) where the face leaves room; a narrow face keeps the points that come nearest to that.
 */
export function facePoints(f: PFace, n: number, inset: (ring: number, i: number) => number): P2[] {
  const xs = f.outer.map((p) => p.x), ys = f.outer.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.max(0.5, Math.sqrt(Math.max(f.area, 1e-6) / n));
  const rings = [f.outer, ...f.holes];
  // how far a point is clear of each edge's reach (negative: inside it)
  const slack = (p: P2) => Math.min(...rings.map((r, k) => r.reduce((m, a, i) => Math.min(m, segDist(p, a, r[(i + 1) % r.length]) - inset(k, i)), Infinity)));
  const cands: { p: P2; d: number }[] = [];
  for (let y = y0 + s / 2; y < y1; y += s)
    for (let x = x0 + s / 2; x < x1; x += s) {
      const p = { x, y };
      if (!inRing(f.outer, p) || f.holes.some((h) => inRing(h, p))) continue;
      cands.push({ p, d: slack(p) });
    }
  // a face smaller than the grid: its outline's middle, when it is inside
  if (!cands.length) {
    const c = f.outer.reduce((m, q) => ({ x: m.x + q.x / f.outer.length, y: m.y + q.y / f.outer.length }), { x: 0, y: 0 });
    if (inRing(f.outer, c)) cands.push({ p: c, d: slack(c) });
  }
  const deep = cands.filter((c) => c.d >= 0);
  if (deep.length) return deep.map((c) => c.p);
  const best = Math.max(...cands.map((c) => c.d));
  return cands.filter((c) => c.d >= best - 1e-6).map((c) => c.p);
}

/**
 * How far back from an edge a board's joint may leave the face bare: where two boards meet at a dihedral θ (inside
 * the solid), the one that stops short of the other stops t·cot(θ/2) back (a 90° corner: t; a sharp 30° tip: 3.7·t),
 * the same reach as E6's dᵢ = t·tan(bend/2). An inside corner (over 180°): t. Plus a millimetre, and never past 12·t.
 */
export function edgeReach(t: number, dihedral: number): number {
  const th = Math.min(Math.max(dihedral, 1), 180);
  return Math.min(dihedral > 180 ? t : t / Math.tan((th * Math.PI) / 360), 12 * t) + 1;
}

/** A face that belongs to hole shapes alone: a hole's wall, which a model leaves out on purpose (its rim is cut out). */
export const holeOnly = (key: FaceKey) => keyParts(key.replace(/^lid\//, '').replace(/\*\d+$/, '')).every((p) => p.startsWith('hole:'));

/** The faces a model is meant to cover: not those left open, nor a hole's walls. */
export function coveredFaces(P: Polyhedron, spec: Pick<MakeSpec, 'open'>): PFace[] {
  const open = new Set(spec.open ?? []);
  return Object.values(P.faces).filter((f) => !open.has(f.key) && !holeOnly(f.key));
}

/**
 * How much of the shape's faces the made model covers: each face's share of its sample points that lie on a board or
 * a fold panel (within the board's thickness of its plane, inside its outline give or take the thickness, where joints
 * and reliefs trim it), and the whole weighed by area.
 */
export function coverage(d: Design, P: Polyhedron, spec: Pick<MakeSpec, 'open'>, perFace = 30): Coverage {
  const shown = foldDisplay(d, 1);
  const boards = d.order
    .map((id) => d.panels[id])
    .filter((p) => !!p)
    .map((p) => {
      const t = tOf(d, p.id);
      const ring = panelEdges(p).map((e) => e.a);
      const m = shown.xf.get(p.id) ?? new THREE.Matrix4();
      const inv = m.clone().invert();
      const o = new THREE.Vector3(...p.frame.o), u = new THREE.Vector3(...p.frame.u), v = new THREE.Vector3(...p.frame.v), w = new THREE.Vector3(...matDir(p.frame));
      // the board's box in the world, to pass by most boards at once
      const box = new THREE.Box3();
      for (const q of ring) for (const z of [-t, t]) box.expandByPoint(o.clone().addScaledVector(u, q.x).addScaledVector(v, q.y).addScaledVector(w, z).applyMatrix4(m));
      box.expandByScalar(t + 1);
      return { ring, inv, o, u, v, w, t, box };
    });
  const tol = Math.max(...boards.map((b) => b.t), 1);
  const on = (wp: THREE.Vector3) =>
    boards.some((b) => {
      if (!b.box.containsPoint(wp)) return false;
      const q = wp.clone().applyMatrix4(b.inv).sub(b.o);
      if (Math.abs(q.dot(b.w)) > b.t + 0.6) return false;
      const p = { x: q.dot(b.u), y: q.dot(b.v) };
      return inRing(b.ring, p) || ringDist(b.ring, p) <= b.t + 0.6;
    });
  // each face's edges by ring and index, with their dihedral
  const dih = new Map<string, number>();
  for (const e of Object.values(P.edges)) {
    dih.set(`${e.a}|${e.ea.ring}|${e.ea.i}`, e.dihedral);
    dih.set(`${e.b}|${e.eb.ring}|${e.eb.i}`, e.dihedral);
  }
  const faces = coveredFaces(P, spec).map((f) => {
    const pts = facePoints(f, perFace, (ring, i) => edgeReach(tol, dih.get(`${f.key}|${ring}|${i}`) ?? 90));
    const hit = pts.filter((q) => on(new THREE.Vector3(...faceAt(f, q)))).length;
    return { key: f.key, area: f.area, covered: pts.length ? hit / pts.length : 1 };
  });
  const total = faces.reduce((s, f) => s + f.area, 0);
  const pct = total ? faces.reduce((s, f) => s + f.area * f.covered, 0) / total : 1;
  return { pct, faces };
}

/**
 * What `MakeSpec.uncovered` keeps of a coverage below COVER_MIN: the share covered and each face mostly left out, by
 * its outline in the world (so the stage can light it with no kernel). Null when the model covers the shape.
 */
export function uncoveredOf(P: Polyhedron, c: Coverage): NonNullable<MakeSpec['uncovered']> | null {
  if (c.pct >= COVER_MIN) return null;
  const faces = c.faces.filter((f) => f.covered < 0.5).map((f) => ({ key: f.key, pts: P.faces[f.key].outer.map((q) => faceAt(P.faces[f.key], q).map((x) => Math.round(x * 100) / 100) as V3) }));
  return { pct: Math.floor(c.pct * 1000) / 10, faces };
}
