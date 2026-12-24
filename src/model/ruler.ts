// Pure geometry, sharp-feature extraction, snapping, and measurement helpers
// for the 3D and 2D (Cut Plan) Snapping Ruler tool. No DOM, Three, or WASM imports.
import type { Design, P2, V3 } from './types';
import { toWorld } from './frame';
import { panelEdges } from './edges';
import { prepareExport } from '../export/prepare';
import { flattenContour } from '../geom/vec';
import type { Contour } from '../geom/types';

export type RulerSnapKind = 'vertex' | 'midpoint' | 'edge' | 'center' | 'free';

export type RulerPin3D = {
  id: string;
  a: V3;
  b: V3;
  dist: number;
  dx: number;
  dy: number;
  dz: number;
  kindA: RulerSnapKind;
  kindB: RulerSnapKind;
  edge?: boolean;
};

export type RulerPin2D = {
  id: string;
  a: P2;
  b: P2;
  dist: number;
  dx: number;
  dy: number;
  kindA: RulerSnapKind;
  kindB: RulerSnapKind;
  edge?: boolean;
};

export type SharpEdge3D = { a: V3; b: V3; mid: V3; len: number };
export type SharpFeatures3D = { vertices: V3[]; edges: SharpEdge3D[]; centers: V3[] };

export type Edge2D = { a: P2; b: P2; mid: P2; len: number };
export type Features2D = { vertices: P2[]; edges: Edge2D[]; centers: P2[] };

export type SnapResult3D = { point: V3; kind: RulerSnapKind; edge?: SharpEdge3D };
export type SnapResult2D = { point: P2; kind: RulerSnapKind; edge?: Edge2D };

export const EMPTY_FEATURES_3D: SharpFeatures3D = { vertices: [], edges: [], centers: [] };
export const EMPTY_FEATURES_2D: Features2D = { vertices: [], edges: [], centers: [] };

export function measure3D(a: V3, b: V3): { dist: number; dx: number; dy: number; dz: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  return { dist: Math.hypot(dx, dy, dz), dx, dy, dz };
}

export function measure2D(a: P2, b: P2): { dist: number; dx: number; dy: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return { dist: Math.hypot(dx, dy), dx, dy };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len3 = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a: V3): V3 => {
  const l = len3(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};
const mid3 = (a: V3, b: V3): V3 => [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];

const qKey3 = (p: V3, scale = 100): string =>
  `${Math.round(p[0] * scale)},${Math.round(p[1] * scale)},${Math.round(p[2] * scale)}`;
const qKey2 = (p: P2, scale = 100): string =>
  `${Math.round(p.x * scale)},${Math.round(p.y * scale)}`;

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Extract sharp vertices, merged full-length edges, and circular rim centers
 * from triangle meshes. Filters out smooth tessellation edges whose dihedral
 * angle is at or below `angleDeg`.
 */
export function extractSharpFeatures3D(
  meshes: { pos: Float32Array; idx: Uint32Array }[],
  angleDeg = 25,
): SharpFeatures3D {
  const cosThresh = Math.cos((angleDeg * Math.PI) / 180);
  const rawEdges = new Map<string, { ka: string; kb: string; a: V3; b: V3; normals: V3[] }>();
  const vertPos = new Map<string, V3>();

  for (const mesh of meshes) {
    const { pos, idx } = mesh;
    const triCount = Math.floor(idx.length / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = idx[t * 3] * 3;
      const i1 = idx[t * 3 + 1] * 3;
      const i2 = idx[t * 3 + 2] * 3;
      const p0: V3 = [pos[i0], pos[i0 + 1], pos[i0 + 2]];
      const p1: V3 = [pos[i1], pos[i1 + 1], pos[i1 + 2]];
      const p2: V3 = [pos[i2], pos[i2 + 1], pos[i2 + 2]];
      const nRaw = cross(sub(p1, p0), sub(p2, p0));
      const nl = len3(nRaw);
      if (nl < 1e-8) continue;
      const n: V3 = [nRaw[0] / nl, nRaw[1] / nl, nRaw[2] / nl];

      const k0 = qKey3(p0);
      const k1 = qKey3(p1);
      const k2 = qKey3(p2);
      if (!vertPos.has(k0)) vertPos.set(k0, p0);
      if (!vertPos.has(k1)) vertPos.set(k1, p1);
      if (!vertPos.has(k2)) vertPos.set(k2, p2);

      const pairs: [string, string][] = [
        [k0, k1],
        [k1, k2],
        [k2, k0],
      ];
      for (const [ka, kb] of pairs) {
        if (ka === kb) continue;
        const ek = edgeKey(ka, kb);
        let rec = rawEdges.get(ek);
        if (!rec) {
          const [ea, eb] = ka < kb ? [ka, kb] : [kb, ka];
          rec = { ka: ea, kb: eb, a: vertPos.get(ea)!, b: vertPos.get(eb)!, normals: [] };
          rawEdges.set(ek, rec);
        }
        rec.normals.push(n);
      }
    }
  }

  // Keep boundary edges (1 adjacent face) or crease edges (dihedral > angleDeg)
  const sharpList: { idx: number; ka: string; kb: string; a: V3; b: V3 }[] = [];
  const adj = new Map<string, number[]>();
  const pushAdj = (k: string, eIdx: number) => {
    let list = adj.get(k);
    if (!list) {
      list = [];
      adj.set(k, list);
    }
    list.push(eIdx);
  };

  for (const rec of rawEdges.values()) {
    let sharp = rec.normals.length === 1;
    if (!sharp && rec.normals.length >= 2) {
      const n0 = rec.normals[0];
      for (let i = 1; i < rec.normals.length; i++) {
        if (dot(n0, rec.normals[i]) < cosThresh) {
          sharp = true;
          break;
        }
      }
    }
    if (!sharp) continue;
    const eIdx = sharpList.length;
    sharpList.push({ idx: eIdx, ka: rec.ka, kb: rec.kb, a: rec.a, b: rec.b });
    pushAdj(rec.ka, eIdx);
    pushAdj(rec.kb, eIdx);
  }

  // Detect closed coplanar circular loops (e.g., cylinder/cone rims, holes)
  const centers: V3[] = [];
  const centerKeys = new Set<string>();
  const loopVisited = new Set<number>();
  for (const startEdge of sharpList) {
    if (loopVisited.has(startEdge.idx)) continue;
    const ring: string[] = [];
    const eIds: number[] = [];
    let curEdge = startEdge;
    let curVert = startEdge.ka;
    let closed = false;
    while (true) {
      loopVisited.add(curEdge.idx);
      eIds.push(curEdge.idx);
      ring.push(curVert);
      const nextVert = curEdge.ka === curVert ? curEdge.kb : curEdge.ka;
      if (nextVert === ring[0] && eIds.length >= 6) {
        closed = true;
        break;
      }
      const nextAdj = (adj.get(nextVert) ?? []).filter((id) => !loopVisited.has(id));
      if (nextAdj.length !== 1) break;
      const cand = sharpList[nextAdj[0]];
      // Stay on a smooth-ish rim loop (reject sharp 90° box corners)
      const d1 = norm3(sub(vertPos.get(nextVert)!, vertPos.get(curVert)!));
      const farVert = cand.ka === nextVert ? cand.kb : cand.ka;
      const d2 = norm3(sub(vertPos.get(farVert)!, vertPos.get(nextVert)!));
      if (dot(d1, d2) < 0.3) break;
      curVert = nextVert;
      curEdge = cand;
      if (eIds.length > 512) break;
    }
    if (!closed || ring.length < 6) continue;
    const pts = ring.map((k) => vertPos.get(k)!);
    const c: V3 = [0, 0, 0];
    for (const p of pts) {
      c[0] += p[0];
      c[1] += p[1];
      c[2] += p[2];
    }
    c[0] /= pts.length;
    c[1] /= pts.length;
    c[2] /= pts.length;
    const radii = pts.map((p) => len3(sub(p, c)));
    const avgR = radii.reduce((s, r) => s + r, 0) / radii.length;
    if (avgR < 0.5) continue;
    // Check coplanarity via cross product of first two non-degenerate spoke vectors
    const nAvg = norm3(cross(sub(pts[0], c), sub(pts[Math.floor(pts.length / 4)], c)));
    if (len3(nAvg) < 0.5) continue;
    let planar = true;
    let circular = true;
    for (let i = 0; i < pts.length; i++) {
      if (Math.abs(dot(sub(pts[i], c), nAvg)) > Math.max(0.2, avgR * 0.02)) {
        planar = false;
        break;
      }
      if (Math.abs(radii[i] - avgR) / avgR > 0.025) {
        circular = false;
        break;
      }
    }
    if (planar && circular) {
      const ck = qKey3(c, 10);
      if (!centerKeys.has(ck)) {
        centerKeys.add(ck);
        centers.push(c);
      }
    }
  }

  // Merge collinear degree-2 sharp edge chains into single logical edges
  const used = new Set<number>();
  const edges: SharpEdge3D[] = [];
  const vertexMap = new Map<string, V3>();

  const collinear = (kMid: string, e1Idx: number, e2Idx: number): boolean => {
    const e1 = sharpList[e1Idx];
    const e2 = sharpList[e2Idx];
    const k1 = e1.ka === kMid ? e1.kb : e1.ka;
    const k2 = e2.ka === kMid ? e2.kb : e2.ka;
    const vMid = vertPos.get(kMid)!;
    const d1 = norm3(sub(vMid, vertPos.get(k1)!));
    const d2 = norm3(sub(vertPos.get(k2)!, vMid));
    return dot(d1, d2) > 0.999;
  };

  for (const e of sharpList) {
    if (used.has(e.idx)) continue;
    used.add(e.idx);
    let ka = e.ka;
    let kb = e.kb;

    // Walk backward from ka
    let curV = ka;
    let curE = e.idx;
    while (true) {
      const inc = adj.get(curV) ?? [];
      if (inc.length !== 2) break;
      const other = inc[0] === curE ? inc[1] : inc[0];
      if (used.has(other) || !collinear(curV, curE, other)) break;
      used.add(other);
      const oe = sharpList[other];
      const nextV = oe.ka === curV ? oe.kb : oe.ka;
      if (nextV === kb) break;
      curV = nextV;
      curE = other;
      ka = nextV;
    }

    // Walk forward from kb
    curV = kb;
    curE = e.idx;
    while (true) {
      const inc = adj.get(curV) ?? [];
      if (inc.length !== 2) break;
      const other = inc[0] === curE ? inc[1] : inc[0];
      if (used.has(other) || !collinear(curV, curE, other)) break;
      used.add(other);
      const oe = sharpList[other];
      const nextV = oe.ka === curV ? oe.kb : oe.ka;
      if (nextV === ka) break;
      curV = nextV;
      curE = other;
      kb = nextV;
    }

    const a = vertPos.get(ka)!;
    const b = vertPos.get(kb)!;
    const len = len3(sub(b, a));
    if (len < 1e-4) continue;
    edges.push({ a, b, mid: mid3(a, b), len });
    if (!vertexMap.has(ka)) vertexMap.set(ka, a);
    if (!vertexMap.has(kb)) vertexMap.set(kb, b);
  }

  return {
    vertices: [...vertexMap.values()],
    edges,
    centers,
  };
}

/**
 * Extract exact sharp vertices, edges, and circular hole centers from a board-based
 * `Design` for the 3D Boards/Made view (`View3D`).
 */
export function extractBoardFeatures3D(d: Design): SharpFeatures3D {
  const vertexMap = new Map<string, V3>();
  const edgeMap = new Map<string, SharpEdge3D>();
  const centerMap = new Map<string, V3>();

  const addVert = (p: V3) => {
    const k = qKey3(p);
    if (!vertexMap.has(k)) vertexMap.set(k, p);
    return k;
  };
  const addEdge = (a: V3, b: V3) => {
    const ka = addVert(a);
    const kb = addVert(b);
    if (ka === kb) return;
    const ek = edgeKey(ka, kb);
    if (edgeMap.has(ek)) return;
    const len = len3(sub(b, a));
    if (len < 1e-4) return;
    edgeMap.set(ek, { a, b, mid: mid3(a, b), len });
  };
  const addCenter = (p: V3) => {
    const k = qKey3(p, 10);
    if (!centerMap.has(k)) centerMap.set(k, p);
  };

  const tOf = (id: string) => {
    const matId = d.panels[id]?.material;
    return (matId && d.materials?.[matId]?.thickness) || d.material.thickness;
  };

  for (const id of d.order) {
    const p = d.panels[id];
    if (!p?.frame) continue;
    const halfT = tOf(id) / 2;
    const ring = panelEdges(p);
    for (const seg of ring) {
      const f0 = toWorld(p.frame, seg.a.x, seg.a.y, halfT);
      const f1 = toWorld(p.frame, seg.b.x, seg.b.y, halfT);
      const b0 = toWorld(p.frame, seg.a.x, seg.a.y, -halfT);
      const b1 = toWorld(p.frame, seg.b.x, seg.b.y, -halfT);
      addEdge(f0, f1);
      addEdge(b0, b1);
      addEdge(f0, b0);
    }

    // Add hole / cut centers & edges on front/back faces
    for (const dt of p.details) {
      if (dt.shape === 'circle') {
        addCenter(toWorld(p.frame, dt.cx, dt.cy, halfT));
        addCenter(toWorld(p.frame, dt.cx, dt.cy, -halfT));
      } else if (dt.shape === 'rect' || dt.shape === 'roundrect') {
        addCenter(toWorld(p.frame, dt.cx, dt.cy, halfT));
      }
    }
  }

  return {
    vertices: [...vertexMap.values()],
    edges: [...edgeMap.values()],
    centers: [...centerMap.values()],
  };
}

function rayPointDist(origin: V3, dir: V3, p: V3): { dist: number; t: number } {
  const op = sub(p, origin);
  const t = dot(op, dir);
  if (t < 0) return { dist: Infinity, t };
  const proj: V3 = [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
  return { dist: len3(sub(p, proj)), t };
}

function raySegmentClosest(
  origin: V3,
  dir: V3,
  a: V3,
  b: V3,
): { dist: number; t: number; point: V3 } {
  const u = dir;
  const v = sub(b, a);
  const w = sub(origin, a);
  const uu = dot(u, u);
  const uv = dot(u, v);
  const vv = dot(v, v);
  const uw = dot(u, w);
  const vw = dot(v, w);
  const denom = uu * vv - uv * uv;
  let sc = 0;
  let tc = 0;
  if (denom < 1e-8) {
    tc = vv > 1e-8 ? Math.max(0, Math.min(1, vw / vv)) : 0;
    sc = (tc * uv - uw) / (uu || 1);
  } else {
    sc = (uv * vw - vv * uw) / denom;
    tc = (uu * vw - uv * uw) / denom;
    if (tc < 0) {
      tc = 0;
      sc = -uw / (uu || 1);
    } else if (tc > 1) {
      tc = 1;
      sc = (uv - uw) / (uu || 1);
    }
  }
  if (sc < 0) return { dist: Infinity, t: sc, point: a };
  const pRay: V3 = [origin[0] + u[0] * sc, origin[1] + u[1] * sc, origin[2] + u[2] * sc];
  const pSeg: V3 = [a[0] + v[0] * tc, a[1] + v[1] * tc, a[2] + v[2] * tc];
  return { dist: len3(sub(pRay, pSeg)), t: sc, point: pSeg };
}

/**
 * Snap a 3D pointer ray against sharp features using priority:
 * `vertex` -> `center` -> `midpoint` -> `edge` -> `free`.
 */
export function snap3DTarget(
  rayOrigin: V3,
  rayDir: V3,
  hitPoint: V3 | null,
  features: SharpFeatures3D,
  thresholdMm: number,
): SnapResult3D | null {
  const dir = norm3(rayDir);
  if (len3(dir) < 0.5) return hitPoint ? { point: hitPoint, kind: 'free' } : null;

  const pickBestPoint = (pts: V3[], kind: RulerSnapKind): SnapResult3D | null => {
    let best: V3 | null = null;
    let bestScore = Infinity;
    for (const p of pts) {
      const { dist, t } = rayPointDist(rayOrigin, dir, p);
      if (dist > thresholdMm) continue;
      // Mild front bias when overlapping front/back vertices share the ray
      const score = dist + t * 0.002;
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best ? { point: best, kind } : null;
  };

  const vHit = pickBestPoint(features.vertices, 'vertex');
  if (vHit) return vHit;

  const cHit = pickBestPoint(features.centers, 'center');
  if (cHit) return cHit;

  let bestMid: V3 | null = null;
  let bestMidScore = Infinity;
  for (const e of features.edges) {
    const { dist, t } = rayPointDist(rayOrigin, dir, e.mid);
    if (dist > thresholdMm) continue;
    const score = dist + t * 0.002;
    if (score < bestMidScore) {
      bestMidScore = score;
      bestMid = e.mid;
    }
  }
  if (bestMid) return { point: bestMid, kind: 'midpoint' };

  let bestEdge: { point: V3; edge: SharpEdge3D } | null = null;
  let bestEdgeScore = Infinity;
  for (const e of features.edges) {
    const r = raySegmentClosest(rayOrigin, dir, e.a, e.b);
    if (r.dist > thresholdMm) continue;
    const score = r.dist + r.t * 0.002;
    if (score < bestEdgeScore) {
      bestEdgeScore = score;
      bestEdge = { point: r.point, edge: e };
    }
  }
  if (bestEdge) return { point: bestEdge.point, kind: 'edge', edge: bestEdge.edge };

  return hitPoint ? { point: hitPoint, kind: 'free' } : null;
}

/** Extract deduplicated vertices, segments, and circle centers for 2D Cut Plan snapping. */
export function extractFeatures2D(
  segments: { a: P2; b: P2 }[],
  circles: P2[] = [],
): Features2D {
  const vertexMap = new Map<string, P2>();
  const edgeMap = new Map<string, Edge2D>();
  const centerMap = new Map<string, P2>();

  for (const s of segments) {
    const ka = qKey2(s.a);
    const kb = qKey2(s.b);
    if (ka === kb) continue;
    if (!vertexMap.has(ka)) vertexMap.set(ka, s.a);
    if (!vertexMap.has(kb)) vertexMap.set(kb, s.b);
    const ek = edgeKey(ka, kb);
    if (edgeMap.has(ek)) continue;
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    if (len < 1e-4) continue;
    edgeMap.set(ek, {
      a: s.a,
      b: s.b,
      mid: { x: (s.a.x + s.b.x) * 0.5, y: (s.a.y + s.b.y) * 0.5 },
      len,
    });
  }
  for (const c of circles) {
    const ck = qKey2(c, 10);
    if (!centerMap.has(ck)) centerMap.set(ck, c);
  }

  return {
    vertices: [...vertexMap.values()],
    edges: [...edgeMap.values()],
    centers: [...centerMap.values()],
  };
}

function pointSegClosest2D(p: P2, a: P2, b: P2): { dist: number; point: P2 } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const vv = vx * vx + vy * vy;
  const t = vv > 1e-10 ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / vv)) : 0;
  const point = { x: a.x + vx * t, y: a.y + vy * t };
  return { dist: Math.hypot(p.x - point.x, p.y - point.y), point };
}

/**
 * Snap a 2D Cut Plan pointer against vertices, centers, midpoints, and edges
 * with priority: `vertex` -> `center` -> `midpoint` -> `edge` -> `free`.
 */
export function snap2DTarget(
  pt: P2,
  features: Features2D,
  thresholdMm: number,
): SnapResult2D {
  const pickPoint = (pts: P2[], kind: RulerSnapKind): SnapResult2D | null => {
    let best: P2 | null = null;
    let bestD = thresholdMm;
    for (const p of pts) {
      const d = Math.hypot(pt.x - p.x, pt.y - p.y);
      if (d <= bestD) {
        bestD = d;
        best = p;
      }
    }
    return best ? { point: best, kind } : null;
  };

  const v = pickPoint(features.vertices, 'vertex');
  if (v) return v;

  const c = pickPoint(features.centers, 'center');
  if (c) return c;

  let bestMid: P2 | null = null;
  let bestMidD = thresholdMm;
  for (const e of features.edges) {
    const d = Math.hypot(pt.x - e.mid.x, pt.y - e.mid.y);
    if (d <= bestMidD) {
      bestMidD = d;
      bestMid = e.mid;
    }
  }
  if (bestMid) return { point: bestMid, kind: 'midpoint' };

  let bestEdge: { point: P2; edge: Edge2D } | null = null;
  let bestEdgeD = thresholdMm;
  for (const e of features.edges) {
    const r = pointSegClosest2D(pt, e.a, e.b);
    if (r.dist <= bestEdgeD) {
      bestEdgeD = r.dist;
      bestEdge = { point: r.point, edge: e };
    }
  }
  if (bestEdge) return { point: bestEdge.point, kind: 'edge', edge: bestEdge.edge };

  return { point: pt, kind: 'free' };
}

/** Longest straight line edge across all contours on a design's prepared Cut Plan (mm). */
function longestLineInContour(c: Contour): number {
  const lines: { a: P2; b: P2; len: number; dx: number; dy: number }[] = [];
  for (const s of c.segs) {
    if (s.k !== 'L') {
      lines.push({ a: s.a, b: s.b, len: -1, dx: 0, dy: 0 });
      continue;
    }
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    lines.push({ a: s.a, b: s.b, len, dx: dx / len, dy: dy / len });
  }
  if (!lines.length) return 0;

  let best = 0;
  let curLen = 0;
  let prev: { b: P2; dx: number; dy: number } | null = null;
  const runs: { len: number; firstDx: number; firstDy: number; firstA: P2 }[] = [];
  for (const l of lines) {
    if (l.len < 0) {
      if (curLen > best) best = curLen;
      curLen = 0;
      prev = null;
      continue;
    }
    const sameLine =
      prev &&
      Math.hypot(l.a.x - prev.b.x, l.a.y - prev.b.y) < 1e-2 &&
      l.dx * prev.dx + l.dy * prev.dy > 0.999;
    if (sameLine) {
      curLen += l.len;
      runs[runs.length - 1].len = curLen;
    } else {
      curLen = l.len;
      runs.push({ len: curLen, firstDx: l.dx, firstDy: l.dy, firstA: l.a });
    }
    prev = { b: l.b, dx: l.dx, dy: l.dy };
    if (curLen > best) best = curLen;
  }
  if (c.closed && runs.length > 1 && prev) {
    const first = runs[0];
    if (
      Math.hypot(first.firstA.x - prev.b.x, first.firstA.y - prev.b.y) < 1e-2 &&
      first.firstDx * prev.dx + first.firstDy * prev.dy > 0.999
    ) {
      const merged = first.len + runs[runs.length - 1].len;
      if (merged > best) best = merged;
    }
  }
  return best;
}

export function longestCutPlanEdgeMm(d: Design): number {
  if (!d.order.length) return 0;
  let best = 0;
  try {
    const prep = prepareExport(d, 'nominal', undefined, undefined, { boxes: true });
    for (const sh of prep.sheets) {
      for (const tc of sh.contours) {
        if (tc.op !== 'cut' && tc.op !== 'score') continue;
        const l = longestLineInContour(tc.contour);
        if (l > best) best = l;
        // Fallback for pure polyline contours
        if (l === 0 && tc.contour.segs.every((s) => s.k === 'L')) {
          const pts = flattenContour(tc.contour, 0.1);
          for (let i = 1; i < pts.length; i++) {
            const d2 = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            if (d2 > best) best = d2;
          }
        }
      }
    }
  } catch {
    return 0;
  }
  return best;
}
