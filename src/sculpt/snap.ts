// Snapping on the shape stage (SHAPES_STUDIO_PLAN.md P5–P7, owner 2026-12-17): what a
// shape can be snapped to (its corners, straight edges, the middles of those edges and
// its flat faces, in the world), and where a move, a turn or a size handle lands near
// them. Pure: no React, no three.js. Written fresh; layerling (AGPL) was read for what
// it offers (snap to other parts, set shapes down on faces), not for how.
import type { Sculpt, V3 } from '../model/types';
import { buildShape, shapeKey } from './build';
import { scope, type Kernel } from './kernel';
import { parentMatrix } from './tree';
import { m4Apply, type M4 } from './xform';

/** A flat face: its normal, middle, an in-plane basis, its box in that basis (about c), its area and its triangles. */
export type SnapFace = {
  n: V3;
  c: V3;
  u: V3;
  v: V3;
  lo: [number, number];
  hi: [number, number];
  area: number;
  /** World positions, 9 numbers a triangle: drawn when the face is snapped to. */
  tri: number[];
  /** Its straight edges and their ends (suggested while a shape is dragged over it). */
  segs: [V3, V3][];
  corners: V3[];
};
export type Features = { corners: V3[]; edges: [V3, V3][]; mids: V3[]; faces: SnapFace[] };

export type SnapKind = 'vertex' | 'edge' | 'mid' | 'centre' | 'flush' | 'parallel' | 'align' | 'floor';
/** What a snap found, for the stage to draw: the point it moved (at), what it met (to), the face it lies on. */
export type SnapMark = { kind: SnapKind; at: V3; to: V3; face?: SnapFace | null };

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));

/** Edges sharper than this (degrees between the faces' normals) are a shape's edges; a cylinder's facets are not. */
const SHARP = Math.cos((30 * Math.PI) / 180);
const MAX_FACES = 40, MAX_CORNERS = 300, MAX_EDGES = 400;

/** An in-plane basis for a normal: u level where it can be (along the world's floor), v = n × u. */
export function planeBasis(n: V3): { u: V3; v: V3 } {
  const u = Math.abs(n[1]) < 0.95 ? unit(cross([0, 1, 0], n)) : unit(cross(n, [0, 0, 1]));
  return { u, v: unit(cross(n, u)) };
}

/**
 * The features of a triangle mesh (positions with `np` numbers a vertex), in the world through M. Triangles are
 * grouped into flat faces by `faceID` (manifold gives one to each flat facet), else by plane.
 */
export function meshFeatures(pos: ArrayLike<number>, np: number, tri: ArrayLike<number>, faceID: ArrayLike<number> | null, M?: M4): Features {
  // weld by position, so edges are shared whatever the mesh's own vertex list holds
  const ids = new Map<string, number>();
  const P: V3[] = [];
  const remap: number[] = [];
  for (let i = 0; i * np < pos.length; i++) {
    const raw: V3 = [pos[i * np], pos[i * np + 1], pos[i * np + 2]];
    const p = M ? m4Apply(M, raw) : raw;
    const key = `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
    let j = ids.get(key);
    if (j === undefined) ids.set(key, (j = P.push(p) - 1));
    remap.push(j);
  }
  const nTri = Math.floor(tri.length / 3);
  // the triangles' normals and areas, and their faces
  const tn: V3[] = [], ta: number[] = [], tg: number[] = [];
  type G = { n: V3; c: V3; area: number; tris: number[]; d: number };
  const groups: G[] = [];
  const byId = new Map<number, number>();
  for (let t = 0; t < nTri; t++) {
    const a = P[remap[tri[t * 3]]], b = P[remap[tri[t * 3 + 1]]], c = P[remap[tri[t * 3 + 2]]];
    const x = cross(sub(b, a), sub(c, a));
    const A = len(x) / 2;
    const n = unit(x);
    tn.push(n);
    ta.push(A);
    let g: number | undefined;
    if (faceID) {
      g = byId.get(faceID[t]);
      if (g === undefined) byId.set(faceID[t], (g = groups.push({ n: [0, 0, 0], c: [0, 0, 0], area: 0, tris: [], d: 0 }) - 1));
    } else {
      const d = dot(n, a);
      g = groups.findIndex((q) => dot(q.n, n) > 0.9999 && Math.abs(q.d - d) < 1e-3);
      if (g < 0) g = groups.push({ n, c: [0, 0, 0], area: 0, tris: [], d }) - 1;
    }
    const G0 = groups[g];
    if (faceID) G0.n = add(G0.n, mul(n, A));
    G0.c = add(G0.c, mul(add(add(a, b), c), A / 3));
    G0.area += A;
    G0.tris.push(t);
    tg.push(g);
  }
  for (const g of groups) {
    if (faceID) g.n = unit(g.n);
    g.c = g.area > 0 ? mul(g.c, 1 / g.area) : g.c;
  }
  // sharp edges: between triangles of two faces whose normals differ by more than 30°
  const edgeTris = new Map<string, number[]>();
  for (let t = 0; t < nTri; t++)
    for (let e = 0; e < 3; e++) {
      const i = remap[tri[t * 3 + e]], j = remap[tri[t * 3 + ((e + 1) % 3)]];
      const k = i < j ? `${i}_${j}` : `${j}_${i}`;
      const l = edgeTris.get(k);
      if (l) l.push(t);
      else edgeTris.set(k, [t]);
    }
  const byPair = new Map<string, { i: number; j: number }[]>();
  const sharpAt = new Map<number, V3[]>();
  for (const [k, ts] of edgeTris) {
    if (ts.length !== 2) continue;
    const [t1, t2] = ts;
    if (tg[t1] === tg[t2] || dot(tn[t1], tn[t2]) > SHARP) continue;
    const [i, j] = k.split('_').map(Number);
    const pk = tg[t1] < tg[t2] ? `${tg[t1]}_${tg[t2]}` : `${tg[t2]}_${tg[t1]}`;
    (byPair.get(pk) ?? byPair.set(pk, []).get(pk)!).push({ i, j });
    const d = unit(sub(P[j], P[i]));
    (sharpAt.get(i) ?? sharpAt.set(i, []).get(i)!).push(d);
    (sharpAt.get(j) ?? sharpAt.set(j, []).get(j)!).push(mul(d, -1));
  }
  // corners: where sharp edges turn (a box's corner; not a point on a round rim)
  const corners: V3[] = [];
  for (const [i, ds] of sharpAt) {
    let turn = false;
    for (let a = 0; a < ds.length && !turn; a++) for (let b = a + 1; b < ds.length; b++) if (dot(ds[a], ds[b]) > -SHARP) (turn = true);
    if (turn && corners.length < MAX_CORNERS) corners.push(P[i]);
  }
  // straight edges: a pair of flat faces meets along one line; its pieces are joined where they touch
  const edges: [V3, V3][] = [], mids: V3[] = [];
  const faceSegs = new Map<number, [V3, V3][]>();
  for (const [pk, es] of byPair) {
    const [ga, gb] = pk.split('_').map(Number);
    const o = P[es[0].i], dir = unit(sub(P[es[0].j], o));
    const straight = es.every(({ i, j }) => len(cross(sub(P[i], o), dir)) < 1e-3 && len(cross(sub(P[j], o), dir)) < 1e-3);
    const segs: [V3, V3][] = [];
    if (straight) {
      const iv = es.map(({ i, j }) => [dot(sub(P[i], o), dir), dot(sub(P[j], o), dir)].sort((x, y) => x - y)).sort((x, y) => x[0] - y[0]);
      let [s0, s1] = iv[0];
      for (const [a, b] of iv.slice(1)) {
        if (a <= s1 + 1e-3) s1 = Math.max(s1, b);
        else segs.push([add(o, mul(dir, s0)), add(o, mul(dir, s1))]), ([s0, s1] = [a, b]);
      }
      segs.push([add(o, mul(dir, s0)), add(o, mul(dir, s1))]);
      for (const s of segs) if (len(sub(s[1], s[0])) > 0.5) mids.push(mul(add(s[0], s[1]), 0.5));
    } else for (const { i, j } of es) segs.push([P[i], P[j]]);
    for (const s of segs) if (edges.length < MAX_EDGES) edges.push(s);
    if (straight) for (const g of [ga, gb]) (faceSegs.get(g) ?? faceSegs.set(g, []).get(g)!).push(...segs);
  }
  // flat faces worth snapping to: the big ones (a cylinder's facets are not, its ends are)
  const total = groups.reduce((s, g) => s + g.area, 0);
  const faces: SnapFace[] = groups
    .map((g, gi) => ({ g, gi }))
    .filter(({ g }) => g.area >= Math.max(1, 0.02 * total))
    .sort((a, b) => b.g.area - a.g.area)
    .slice(0, MAX_FACES)
    .map(({ g, gi }) => {
      const { u, v } = planeBasis(g.n);
      const lo: [number, number] = [Infinity, Infinity], hi: [number, number] = [-Infinity, -Infinity];
      const T: number[] = [];
      for (const t of g.tris)
        for (let e = 0; e < 3; e++) {
          const p = P[remap[tri[t * 3 + e]]];
          T.push(p[0], p[1], p[2]);
          const r = sub(p, g.c), x = dot(r, u), y = dot(r, v);
          lo[0] = Math.min(lo[0], x), lo[1] = Math.min(lo[1], y), hi[0] = Math.max(hi[0], x), hi[1] = Math.max(hi[1], y);
        }
      const segs = faceSegs.get(gi) ?? [];
      const cs: V3[] = [];
      for (const s of segs) for (const p of s) if (!cs.some((q) => len(sub(q, p)) < 1e-3)) cs.push(p);
      return { n: g.n, c: g.c, u, v, lo, hi, area: g.area, tri: T, segs, corners: cs };
    });
  return { corners, edges, mids, faces };
}

const cache = new Map<string, Features>();
/** A shape's features in the world (kept per shape and placement). */
export function featuresOf(k: Kernel, sc: Sculpt, id: string): Features | null {
  if (!sc.shapes[id]) return null;
  const P = parentMatrix(sc, id);
  const key = `${shapeKey(sc, id)}@${P.map((x) => Math.round(x * 1e5)).join(',')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const f = scope(() => {
    const m = buildShape(k, sc, id);
    if (m.isEmpty()) return null;
    const mesh = m.getMesh();
    return meshFeatures(mesh.vertProperties, mesh.numProp, mesh.triVerts, mesh.faceID ?? null, P);
  });
  if (!f) return null;
  if (cache.size > 200) cache.clear();
  cache.set(key, f);
  return f;
}

/** Several shapes' features as one. */
export function joinFeatures(fs: (Features | null)[]): Features {
  const out: Features = { corners: [], edges: [], mids: [], faces: [] };
  for (const f of fs) if (f) out.corners.push(...f.corners), out.edges.push(...f.edges), out.mids.push(...f.mids), out.faces.push(...f.faces);
  return out;
}

/** Features moved by t. */
export function moved(f: Features, t: V3): Features {
  const m = (p: V3) => add(p, t);
  return {
    corners: f.corners.map(m),
    edges: f.edges.map(([a, b]) => [m(a), m(b)]),
    mids: f.mids.map(m),
    faces: f.faces.map((x) => ({ ...x, c: m(x.c), tri: x.tri.map((v, i) => v + t[i % 3]), segs: x.segs.map(([a, b]) => [m(a), m(b)] as [V3, V3]), corners: x.corners.map(m) })),
  };
}

/** The floor, as a face to snap to (unbounded). */
export const FLOOR: SnapFace = { n: [0, 1, 0], c: [0, 0, 0], u: [1, 0, 0], v: [0, 0, -1], lo: [-Infinity, -Infinity], hi: [Infinity, Infinity], area: Infinity, tri: [], segs: [], corners: [] };

/** The closest point of a segment to p. */
export function closestOnSeg(p: V3, a: V3, b: V3): V3 {
  const ab = sub(b, a), L = dot(ab, ab);
  const t = L > 1e-12 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / L)) : 0;
  return add(a, mul(ab, t));
}

/** The face's box corners in the world. */
const boxCorners = (f: SnapFace): V3[] =>
  [[f.lo[0], f.lo[1]], [f.hi[0], f.lo[1]], [f.hi[0], f.hi[1]], [f.lo[0], f.hi[1]]].map(([x, y]) => add(f.c, add(mul(f.u, x), mul(f.v, y))));

/** Do two parallel faces (b laid on a's plane) cover some of the same ground, within tol? */
function facesFace(a: SnapFace, b: SnapFace, tol: number): boolean {
  if (!Number.isFinite(b.area) || !Number.isFinite(a.area)) return true;
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const p of boxCorners(b)) {
    const r = sub(p, a.c), x = dot(r, a.u), y = dot(r, a.v);
    lo[0] = Math.min(lo[0], x), lo[1] = Math.min(lo[1], y), hi[0] = Math.max(hi[0], x), hi[1] = Math.max(hi[1], y);
  }
  return lo[0] < a.hi[0] + tol && a.lo[0] < hi[0] + tol && lo[1] < a.hi[1] + tol && a.lo[1] < hi[1] + tol;
}

/** How far off a move's reach a point may be and still count as reached (mm). */
const REACH = 0.05;

/**
 * Where a point moving in the free directions meets a segment: the free line's (or plane's) crossing with it, or null
 * when the move cannot reach it.
 */
function meetEdge(p: V3, free: V3[], pn: V3 | null, a: V3, b: V3): V3 | null {
  const ab = sub(b, a);
  if (pn) {
    const k = dot(pn, ab);
    // the edge lies in the plane the point moves in: its nearest point
    if (Math.abs(k) < 1e-9) return Math.abs(dot(pn, sub(p, a))) < REACH ? closestOnSeg(p, a, b) : null;
    const w = dot(pn, sub(p, a)) / k;
    return w >= -1e-6 && w <= 1 + 1e-6 ? add(a, mul(ab, w)) : null;
  }
  // one free direction: where the two lines come closest, if they meet there
  const e = free[0], w0 = sub(p, a);
  const A = dot(e, e), B = dot(e, ab), C = dot(ab, ab), D = dot(e, w0), E = dot(ab, w0);
  const den = A * C - B * B;
  if (Math.abs(den) < 1e-9) return null;
  const sP = (B * E - C * D) / den, sQ = (A * E - B * D) / den;
  if (sQ < -1e-6 || sQ > 1 + 1e-6) return null;
  const q = add(a, mul(ab, sQ)), on = add(p, mul(e, sP));
  return len(sub(q, on)) < REACH ? q : null;
}

/** A snap the move could take: the change d, how good it is (lower is better), and the free direction it holds (a
 * flush face or a corner on an edge holds one; a point on a point holds them all). */
type Cand = { d: V3; score: number; marks: SnapMark[]; held?: V3 | null };

/**
 * Snap a move. `mov` are the moving shapes' features where the move started, `t` the offset so far, `free` the
 * directions the move may change (one for an arrow, two for the floor square; unit and at right angles), `tol` how near
 * (mm) a target must be. In order of strength: a point on a point (corner, edge middle, face middle), a corner on an
 * edge, a face flush with a parallel face (touching it, or level with it) or the floor; else each free direction lines
 * up with some point of another shape.
 */
export function snapTranslate(mov: Features, tgts: Features[], t: V3, free: V3[], tol: number, o: { floor?: boolean } = {}): { t: V3; marks: SnapMark[] } {
  const inFree = (r: V3): V3 => free.reduce((s, e) => add(s, mul(e, dot(r, e))), [0, 0, 0] as V3);
  const cands: Cand[] = [];
  const pts = (f: Features) => [
    ...f.corners.map((p) => ({ p, k: 'vertex' as const, w: 0.5 })),
    ...f.mids.map((p) => ({ p, k: 'mid' as const, w: 0.7 })),
    ...f.faces.map((x) => ({ p: x.c, k: 'centre' as const, w: 0.75 })),
  ];
  const mine = pts(mov).map((x) => ({ ...x, p: add(x.p, t) }));
  const pn = free.length === 2 ? unit(cross(free[0], free[1])) : null;
  for (const T of tgts) {
    for (const q of pts(T)) for (const m of mine) {
      const r = sub(q.p, m.p), rf = inFree(r);
      // only where the move can put it exactly
      if (len(sub(r, rf)) > REACH) continue;
      const dl = len(rf);
      if (dl < tol) cands.push({ d: rf, score: dl * Math.max(m.w, q.w) + 1e-6, marks: [{ kind: q.k === 'vertex' && m.k === 'vertex' ? 'vertex' : q.k, at: m.p, to: q.p }] });
    }
    for (const [a, b] of T.edges) for (const m of mine) {
      if (m.k !== 'vertex') continue;
      const c = meetEdge(m.p, free, pn, a, b);
      if (!c) continue;
      const rf = inFree(sub(c, m.p));
      const dl = len(rf);
      if (dl >= tol) continue;
      // along the edge the corner may still slide: what it holds is the free direction across the edge
      const ef = inFree(sub(b, a));
      const held = pn && len(ef) > 1e-6 ? unit(cross(pn, unit(ef))) : null;
      cands.push({ d: rf, score: dl * 0.9 + 2e-6, marks: [{ kind: 'edge', at: m.p, to: c }], held });
    }
  }
  // flush: a moving face's plane onto a parallel face's (or the floor's), when the move can reach it
  const targetsFaces = [...tgts.flatMap((T) => T.faces), ...(o.floor ? [FLOOR] : [])];
  for (const F of mov.faces) {
    const nf = inFree(F.n), k2 = dot(nf, nf);
    if (k2 < 0.09) continue;
    const Fc = add(F.c, t);
    for (const G of targetsFaces) {
      const c = dot(F.n, G.n);
      if (Math.abs(c) < 0.996) continue;
      const s = dot(F.n, sub(G.c, Fc));
      const d = mul(nf, s / k2);
      if (len(d) >= tol) continue;
      const Fm: SnapFace = { ...F, c: add(Fc, d) };
      if (!facesFace(Fm, G, tol)) continue;
      const kind: SnapKind = G === FLOOR ? 'floor' : 'flush';
      cands.push({ d, score: len(d) * (c < 0 ? 0.8 : 0.85) + 3e-6, marks: [{ kind, at: Fm.c, to: G === FLOOR ? [Fm.c[0], 0, Fm.c[2]] : G.c, face: G === FLOOR ? null : G }], held: unit(nf) });
    }
  }
  const align = (e: V3, base: V3, skip?: V3): { fix: number; mark: SnapMark } | null => {
    if (skip && Math.abs(dot(e, skip)) > 0.99) return null;
    let best: { fix: number; mark: SnapMark } | null = null, gap = tol * 0.7;
    for (const T of tgts) for (const q of pts(T)) for (const m of mine) {
      const p = add(m.p, base), fix = dot(sub(q.p, p), e);
      if (Math.abs(fix) < gap) (gap = Math.abs(fix)), (best = { fix, mark: { kind: 'align', at: add(p, mul(e, fix)), to: q.p } });
    }
    return best;
  };
  cands.sort((a, b) => a.score - b.score);
  const top = cands[0];
  if (top) {
    let d = top.d;
    const marks = [...top.marks];
    // a flush face or an edge holds one direction: the other free one may still line up
    if (top.held && pn) {
      const e = unit(cross(pn, top.held));
      const a = align(e, d, top.held);
      if (a) (d = add(d, mul(e, a.fix))), marks.push(a.mark);
    }
    return { t: add(t, d), marks };
  }
  // nothing near: each free direction lines up on its own
  let d: V3 = [0, 0, 0];
  const marks: SnapMark[] = [];
  for (const e of free) {
    const a = align(e, d);
    if (a) (d = add(d, mul(e, a.fix))), marks.push(a.mark);
  }
  return { t: add(t, d), marks };
}

/**
 * Snap a turn about `axis` (raw degrees from where it started): to the nearest angle within tolDeg that makes a moving
 * face parallel to another shape's face or to the floor (facing it or facing the same way).
 */
export function snapTurn(mov: Features, tgts: Features[], axis: V3, raw: number, tolDeg: number, o: { floor?: boolean } = {}): { deg: number; mark: SnapMark } | null {
  const a = unit(axis);
  const targets = [...tgts.flatMap((T) => T.faces), ...(o.floor ? [FLOOR] : [])];
  let best: { deg: number; mark: SnapMark } | null = null, gap = tolDeg;
  for (const F of mov.faces) {
    const na = dot(F.n, a), np = sub(F.n, mul(a, na));
    if (len(np) < 0.2) continue;
    for (const G of targets)
      for (const sgn of [1, -1]) {
        const m = mul(G.n, sgn), ma = dot(m, a);
        if (Math.abs(ma - na) > 0.02) continue;
        const mp = sub(m, mul(a, ma));
        const th = (Math.atan2(dot(a, cross(np, mp)), dot(np, mp)) * 180) / Math.PI;
        const diff = ((((th - raw) % 360) + 540) % 360) - 180;
        if (Math.abs(diff) < gap) {
          gap = Math.abs(diff);
          best = { deg: Math.round((raw + diff) * 100) / 100, mark: { kind: 'parallel', at: F.c, to: G === FLOOR ? [F.c[0], 0, F.c[2]] : G.c, face: G === FLOOR ? null : G } };
        }
      }
  }
  return best;
}

/**
 * Snap one coordinate of a size handle (frame coordinates, `inv` takes the world there): to the nearest coordinate
 * along `axis` of a target's corner, edge middle or face middle, within tol.
 */
export function snapAxis(tgts: Features[], inv: M4, axis: 0 | 1 | 2, x: number, tol: number, M: M4, at: V3): { x: number; mark: SnapMark } | null {
  let best: { x: number; mark: SnapMark } | null = null, gap = tol;
  for (const T of tgts)
    for (const p of [...T.corners, ...T.mids, ...T.faces.map((f) => f.c)]) {
      const q = m4Apply(inv, p);
      if (Math.abs(q[axis] - x) < gap) {
        gap = Math.abs(q[axis] - x);
        const a = [...at] as V3;
        a[axis] = q[axis];
        best = { x: q[axis], mark: { kind: 'align', at: m4Apply(M, a), to: p } };
      }
    }
  return best;
}

/**
 * Where a point on a face snaps to (a shape dragged over it): the face's middle, its edges' middles, its corners or a
 * point on its edges, within tol.
 */
export function snapOnFace(f: SnapFace, p: V3, tol: number): { p: V3; mark: SnapMark } | null {
  const cands: { q: V3; k: SnapKind; w: number }[] = [{ q: f.c, k: 'centre', w: 0.6 }, ...f.corners.map((q) => ({ q, k: 'vertex' as const, w: 0.5 }))];
  for (const [a, b] of f.segs) cands.push({ q: mul(add(a, b), 0.5), k: 'mid', w: 0.7 }, { q: closestOnSeg(p, a, b), k: 'edge', w: 1 });
  let best: { p: V3; mark: SnapMark } | null = null, gap = Infinity;
  for (const c of cands) {
    const dl = len(sub(c.q, p));
    if (dl < tol && dl * c.w < gap) (gap = dl * c.w), (best = { p: c.q, mark: { kind: c.k, at: c.q, to: c.q, face: f } });
  }
  return best;
}

/** The face of a shape's features a hit (point, normal) is on. */
export function faceAtHit(f: Features, p: V3, n: V3): SnapFace | null {
  let best: SnapFace | null = null, gap = Infinity;
  for (const x of f.faces) {
    if (dot(x.n, n) < 0.99) continue;
    const off = Math.abs(dot(x.n, sub(p, x.c)));
    if (off > 0.05) continue;
    const r = sub(p, x.c), u = dot(r, x.u), v = dot(r, x.v);
    const out = Math.max(x.lo[0] - u, u - x.hi[0], x.lo[1] - v, v - x.hi[1], 0);
    if (out < gap) (gap = out), (best = x);
  }
  return best;
}
