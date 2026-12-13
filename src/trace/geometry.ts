import { polygonArea } from '../geom/vec';
import { isSimplePolygon } from '../model/ops';
import type { P2 } from '../model/types';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const INF = 1e12;

function dt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
}

/** Exact O(W*H) 2D squared Euclidean distance transform to the nearest 1 pixel. */
export function edt2d(mask: Uint8Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = mask[i] ? 0 : INF;

  const maxSide = Math.max(w, h);
  const f = new Float32Array(maxSide);
  const d = new Float32Array(maxSide);
  const v = new Int32Array(maxSide);
  const z = new Float32Array(maxSide + 1);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) f[x] = out[row + x];
    dt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[row + x] = d[x];
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = out[y * w + x];
    dt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) out[y * w + x] = d[y];
  }
  return out;
}

function largestComponent(mask: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h;
  const label = new Int32Array(n);
  const queue = new Int32Array(n);
  let bestLabel = 0, bestCount = 0, nextLabel = 0;
  for (let i = 0; i < n; i++) {
    if (!mask[i] || label[i]) continue;
    nextLabel++;
    let head = 0, tail = 0;
    label[i] = nextLabel;
    queue[tail++] = i;
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % w, cy = (cur - cx) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= w) continue;
          const nb = ny * w + nx;
          if (mask[nb] && !label[nb]) {
            label[nb] = nextLabel;
            queue[tail++] = nb;
          }
        }
      }
    }
    if (tail > bestCount) {
      bestCount = tail;
      bestLabel = nextLabel;
    }
  }
  const out = new Uint8Array(n);
  if (bestLabel) {
    for (let i = 0; i < n; i++) if (label[i] === bestLabel) out[i] = 1;
  }
  return out;
}

export function blurField(mask: Uint8Array, w: number, h: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const l = x > 0 ? mask[row + x - 1] : 0;
      const c = mask[row + x];
      const r = x + 1 < w ? mask[row + x + 1] : 0;
      tmp[row + x] = (l + 2 * c + r) * 0.25;
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const u = y > 0 ? tmp[(y - 1) * w + x] : 0;
      const c = tmp[row + x];
      const d = y + 1 < h ? tmp[(y + 1) * w + x] : 0;
      out[row + x] = (u + 2 * c + d) * 0.25;
    }
  }
  return out;
}

export function offsetAndCloseMask(mask: Uint8Array, w: number, h: number, offsetPx: number) {
  const pad = Math.max(4, Math.ceil(Math.max(0, offsetPx)) + 4);
  const pw = w + 2 * pad;
  const ph = h + 2 * pad;
  const padded = new Uint8Array(pw * ph);
  for (let y = 0; y < h; y++) {
    const srcRow = y * w;
    const dstRow = (y + pad) * pw + pad;
    for (let x = 0; x < w; x++) padded[dstRow + x] = mask[srcRow + x];
  }

  let cur = padded;
  if (offsetPx > 0.25) {
    const d2 = edt2d(cur, pw, ph);
    const r2 = offsetPx * offsetPx;
    const dilated = new Uint8Array(pw * ph);
    for (let i = 0; i < dilated.length; i++) dilated[i] = d2[i] <= r2 ? 1 : 0;
    cur = dilated;
  }

  // Morphological closing smooths jagged micro-notches for cleaner laser paths.
  const closeR = clamp(Math.max(1.2, offsetPx * 0.4), 1.2, 4);
  const closeR2 = closeR * closeR;
  const dDil = edt2d(cur, pw, ph);
  const temp = new Uint8Array(pw * ph);
  for (let i = 0; i < temp.length; i++) temp[i] = dDil[i] <= closeR2 ? 1 : 0;

  const inv = new Uint8Array(pw * ph);
  for (let i = 0; i < inv.length; i++) inv[i] = temp[i] ? 0 : 1;
  const dErode = edt2d(inv, pw, ph);
  const closed = new Uint8Array(pw * ph);
  for (let i = 0; i < closed.length; i++) closed[i] = dErode[i] >= closeR2 ? 1 : 0;

  const main = largestComponent(closed, pw, ph);
  const field = blurField(main, pw, ph);
  return { field, mask: main, width: pw, height: ph, pad };
}

/** Sub-pixel Marching Squares loop extractor. Outer loops have negative area in image coords (Y down). */
export function extractLoops(field: Float32Array, w: number, h: number, iso = 0.5) {
  const segs: { k1: number; k2: number; p1: P2; p2: P2 }[] = [];
  const stride = 2 * w + 1;
  const edgeKey = (gx: number, gy: number) => gy * stride + gx;
  const interp = (x1: number, y1: number, v1: number, x2: number, y2: number, v2: number): P2 => {
    const denom = v2 - v1;
    const t = Math.abs(denom) < 1e-6 ? 0.5 : clamp((iso - v1) / denom, 0, 1);
    return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
  };

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = field[y * w + x];
      const tr = field[y * w + x + 1];
      const br = field[(y + 1) * w + x + 1];
      const bl = field[(y + 1) * w + x];
      const code = (tl >= iso ? 8 : 0) | (tr >= iso ? 4 : 0) | (br >= iso ? 2 : 0) | (bl >= iso ? 1 : 0);
      if (code === 0 || code === 15) continue;

      const pt = (edge: number): { k: number; p: P2 } => {
        if (edge === 0) return { k: edgeKey(2 * x + 1, 2 * y), p: interp(x, y, tl, x + 1, y, tr) };
        if (edge === 1) return { k: edgeKey(2 * x + 2, 2 * y + 1), p: interp(x + 1, y, tr, x + 1, y + 1, br) };
        if (edge === 2) return { k: edgeKey(2 * x + 1, 2 * y + 2), p: interp(x + 1, y + 1, br, x, y + 1, bl) };
        return { k: edgeKey(2 * x, 2 * y + 1), p: interp(x, y + 1, bl, x, y, tl) };
      };
      const add = (e1: number, e2: number) => {
        const a = pt(e1), b = pt(e2);
        segs.push({ k1: a.k, k2: b.k, p1: a.p, p2: b.p });
      };

      const avg = (tl + tr + br + bl) * 0.25;
      switch (code) {
        case 1: add(3, 2); break;
        case 2: add(2, 1); break;
        case 3: add(3, 1); break;
        case 4: add(1, 0); break;
        case 5:
          if (avg >= iso) { add(3, 0); add(1, 2); }
          else { add(1, 0); add(3, 2); }
          break;
        case 6: add(2, 0); break;
        case 7: add(3, 0); break;
        case 8: add(0, 3); break;
        case 9: add(0, 2); break;
        case 10:
          if (avg >= iso) { add(0, 1); add(2, 3); }
          else { add(0, 3); add(2, 1); }
          break;
        case 11: add(0, 1); break;
        case 12: add(1, 3); break;
        case 13: add(1, 2); break;
        case 14: add(2, 3); break;
      }
    }
  }

  const byStart = new Map<number, number[]>();
  for (let i = 0; i < segs.length; i++) {
    const list = byStart.get(segs[i].k1);
    if (list) list.push(i);
    else byStart.set(segs[i].k1, [i]);
  }

  const used = new Uint8Array(segs.length);
  const outer: P2[][] = [];
  const holes: P2[][] = [];

  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts: P2[] = [segs[i].p1, segs[i].p2];
    const startKey = segs[i].k1;
    let curKey = segs[i].k2;
    let guard = segs.length + 2;
    while (curKey !== startKey && guard-- > 0) {
      const nextList = byStart.get(curKey);
      const nextIdx = nextList?.find((idx) => !used[idx]);
      if (nextIdx === undefined) break;
      used[nextIdx] = 1;
      curKey = segs[nextIdx].k2;
      if (curKey !== startKey) pts.push(segs[nextIdx].p2);
    }
    if (curKey !== startKey || pts.length < 3) continue;
    const area = polygonArea(pts);
    if (Math.abs(area) < 1) continue;
    if (area > 0) outer.push(pts);
    else holes.push(pts);
  }

  outer.sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)));
  holes.sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)));
  return { outer, holes };
}

function perpDist(p: P2, a: P2, b: P2): number {
  const vx = b.x - a.x, vy = b.y - a.y;
  const len = Math.hypot(vx, vy);
  if (len < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(vx * (a.y - p.y) - (a.x - p.x) * vy) / len;
}

export function douglasPeuckerOpen(pts: P2[], tol: number): P2[] {
  if (pts.length <= 2) return pts;
  let maxD = 0, idx = 0;
  const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDist(pts[i], a, b);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD <= tol) return [a, b];
  const left = douglasPeuckerOpen(pts.slice(0, idx + 1), tol);
  const right = douglasPeuckerOpen(pts.slice(idx), tol);
  return [...left.slice(0, -1), ...right];
}

function douglasPeuckerClosed(pts: P2[], tol: number): P2[] {
  if (pts.length <= 4) return pts;
  let bestI = 0, bestJ = Math.floor(pts.length / 2), bestD2 = 0;
  const step = Math.max(1, Math.floor(pts.length / 64));
  for (let i = 0; i < pts.length; i += step) {
    for (let j = i + 1; j < pts.length; j += step) {
      const d2 = (pts[i].x - pts[j].x) ** 2 + (pts[i].y - pts[j].y) ** 2;
      if (d2 > bestD2) { bestD2 = d2; bestI = i; bestJ = j; }
    }
  }
  const rotated = [...pts.slice(bestI), ...pts.slice(0, bestI)];
  const split = (bestJ - bestI + pts.length) % pts.length;
  const a = douglasPeuckerOpen(rotated.slice(0, split + 1), tol);
  const b = douglasPeuckerOpen([...rotated.slice(split), rotated[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

function chaikinSmoothCorners(pts: P2[], cornerCos = Math.cos(Math.PI / 3)): P2[] {
  const n = pts.length;
  if (n < 4) return pts;
  const out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const ux = prev.x - curr.x, uy = prev.y - curr.y;
    const vx = next.x - curr.x, vy = next.y - curr.y;
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    const cos = lu > 1e-6 && lv > 1e-6 ? -(ux * vx + uy * vy) / (lu * lv) : -1;
    if (cos < cornerCos) {
      out.push(curr);
    } else {
      out.push({ x: 0.75 * curr.x + 0.25 * prev.x, y: 0.75 * curr.y + 0.25 * prev.y });
      out.push({ x: 0.75 * curr.x + 0.25 * next.x, y: 0.75 * curr.y + 0.25 * next.y });
    }
  }
  return out;
}

function decimateVW(pts: P2[], maxPoints: number): P2[] {
  const work = [...pts];
  while (work.length > maxPoints && work.length > 3) {
    let minArea = Infinity, minIdx = 0;
    const n = work.length;
    for (let i = 0; i < n; i++) {
      const a = work[(i - 1 + n) % n], b = work[i], c = work[(i + 1) % n];
      const area = Math.abs((a.x - c.x) * (b.y - a.y) - (a.x - b.x) * (c.y - a.y)) * 0.5;
      if (area < minArea) { minArea = area; minIdx = i; }
    }
    work.splice(minIdx, 1);
  }
  return work;
}

function cleanNormalized(pts: P2[]): P2[] {
  const dedup: P2[] = [];
  for (const p of pts) {
    const q = { x: clamp(Math.round(p.x * 10000) / 10000, 0, 1), y: clamp(Math.round(p.y * 10000) / 10000, 0, 1) };
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(q.x - prev.x, q.y - prev.y) > 0.001) dedup.push(q);
  }
  if (dedup.length >= 2 && Math.hypot(dedup[0].x - dedup[dedup.length - 1].x, dedup[0].y - dedup[dedup.length - 1].y) <= 0.001) {
    dedup.pop();
  }
  if (dedup.length < 3) return [];
  const out: P2[] = [];
  for (let i = 0; i < dedup.length; i++) {
    const a = dedup[(i - 1 + dedup.length) % dedup.length];
    const b = dedup[i];
    const c = dedup[(i + 1) % dedup.length];
    const ux = b.x - a.x, uy = b.y - a.y;
    const vx = c.x - b.x, vy = c.y - b.y;
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu < 1e-6 || lv < 1e-6) continue;
    const cross = Math.abs(ux * vy - uy * vx) / (lu * lv);
    if (cross < 1e-4 && ux * vx + uy * vy > 0) continue;
    out.push(b);
  }
  return out;
}

function convexHull(pts: P2[]): P2[] {
  const s = [...pts].sort((a, b) => a.x === b.x ? a.y - b.y : a.x - b.x);
  if (s.length <= 3) return s;
  const cross = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: P2[] = [];
  for (const p of s) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P2[] = [];
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function isSimpleNorm(poly: P2[]): boolean {
  return poly.length >= 3 && Math.abs(polygonArea(poly)) > 0.002 && isSimplePolygon(poly.map((p) => ({ x: p.x * 100, y: p.y * 100 })));
}

export function simplifyContour(pts: P2[], w: number, h: number, pad: number, tolPx: number, smoothness: number, maxPoints: number): P2[] {
  const toNorm = (arr: P2[]) => cleanNormalized(arr.map((p) => ({ x: (p.x - pad) / w, y: 1 - (p.y - pad) / h })));

  for (const mult of [1, 2, 4, 8]) {
    let sim = douglasPeuckerClosed(pts, Math.max(0.25, tolPx * mult));
    if (smoothness > 0.2 && mult === 1 && sim.length * 1.8 <= maxPoints) {
      sim = chaikinSmoothCorners(sim);
    }
    if (sim.length > maxPoints) sim = decimateVW(sim, maxPoints);
    const norm = toNorm(sim);
    if (isSimpleNorm(norm)) return norm;
  }

  const hull = cleanNormalized(convexHull(pts.map((p) => ({ x: (p.x - pad) / w, y: 1 - (p.y - pad) / h }))));
  return isSimpleNorm(hull) ? hull : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
}

export function seatBottomEdge(poly: P2[]): P2[] {
  if (poly.length < 3) return poly;
  const minY = Math.min(...poly.map((p) => p.y));
  const targetY = minY <= 0.08 ? 0 : minY;
  const snapped = cleanNormalized(poly.map((p) => (p.y <= minY + 0.04 ? { x: p.x, y: targetY } : p)));
  return isSimpleNorm(snapped) ? snapped : poly;
}

const NEIGHBORS: [number, number][] = [
  [0, -1], [1, -1], [1, 0], [1, 1],
  [0, 1], [-1, 1], [-1, 0], [-1, -1],
];

/** Zhang-Suen morphological skeletonization + centerline polyline extraction. */
export function traceCenterline(mask: Uint8Array, w: number, h: number, minLenPx: number, tolPx: number): P2[][] {
  const img = new Uint8Array(mask);
  const toRemove: number[] = [];

  for (let iter = 0; iter < 64; iter++) {
    let changed = false;
    for (const step of [0, 1] as const) {
      toRemove.length = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          if (!img[idx]) continue;
          const p2 = img[(y - 1) * w + x];
          const p3 = img[(y - 1) * w + x + 1];
          const p4 = img[y * w + x + 1];
          const p5 = img[(y + 1) * w + x + 1];
          const p6 = img[(y + 1) * w + x];
          const p7 = img[(y + 1) * w + x - 1];
          const p8 = img[y * w + x - 1];
          const p9 = img[(y - 1) * w + x - 1];
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const ring = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let a = 0;
          for (let k = 0; k < 8; k++) if (ring[k] === 0 && ring[k + 1] === 1) a++;
          if (a !== 1) continue;
          const cond = step === 0
            ? (p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0)
            : (p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0);
          if (cond) toRemove.push(idx);
        }
      }
      if (toRemove.length) {
        changed = true;
        for (const idx of toRemove) img[idx] = 0;
      }
    }
    if (!changed) break;
  }

  // Extract 8-connected pixel chains
  const deg = (x: number, y: number) => {
    let d = 0;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h && img[ny * w + nx]) d++;
    }
    return d;
  };

  const edgeKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const visitedEdge = new Set<string>();
  const chains: { pts: P2[]; closed: boolean; endpoints: number }[] = [];

  const walkChain = (startIdx: number, nextIdx: number) => {
    visitedEdge.add(edgeKey(startIdx, nextIdx));
    const pts: P2[] = [{ x: startIdx % w, y: Math.floor(startIdx / w) }];
    let prev = startIdx, cur = nextIdx;
    while (true) {
      const cx = cur % w, cy = Math.floor(cur / w);
      pts.push({ x: cx, y: cy });
      if (cur === startIdx) return { pts, closed: true, endpoints: 0 };
      const d = deg(cx, cy);
      if (d !== 2) {
        const startDeg = deg(startIdx % w, Math.floor(startIdx / w));
        const endpoints = (startDeg === 1 ? 1 : 0) + (d === 1 ? 1 : 0);
        return { pts, closed: false, endpoints };
      }
      let next = -1;
      for (const [dx, dy] of NEIGHBORS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const nb = ny * w + nx;
        if (img[nb] && nb !== prev && !visitedEdge.has(edgeKey(cur, nb))) {
          next = nb;
          break;
        }
      }
      if (next < 0) return { pts, closed: false, endpoints: 1 };
      visitedEdge.add(edgeKey(cur, next));
      prev = cur;
      cur = next;
    }
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (!img[idx] || deg(x, y) === 2) continue;
      for (const [dx, dy] of NEIGHBORS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const nb = ny * w + nx;
        if (img[nb] && !visitedEdge.has(edgeKey(idx, nb))) chains.push(walkChain(idx, nb));
      }
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (!img[idx]) continue;
      for (const [dx, dy] of NEIGHBORS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const nb = ny * w + nx;
        if (img[nb] && !visitedEdge.has(edgeKey(idx, nb))) chains.push(walkChain(idx, nb));
      }
    }
  }

  const lengthOf = (pts: P2[]) => {
    let s = 0;
    for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return s;
  };

  const kept = chains
    .filter((c) => lengthOf(c.pts) >= (c.endpoints > 0 ? minLenPx : minLenPx * 0.75))
    .sort((a, b) => lengthOf(b.pts) - lengthOf(a.pts))
    .slice(0, 120);

  return kept.map((c) => {
    let simp = douglasPeuckerOpen(c.pts, Math.max(0.5, tolPx));
    if (simp.length > 160) simp = decimateVW(simp, 160);
    return simp.map((p) => ({
      x: clamp(Math.round((p.x + 0.5) / w * 10000) / 10000, 0, 1),
      y: clamp(Math.round((1 - (p.y + 0.5) / h) * 10000) / 10000, 0, 1),
    }));
  }).filter((s) => s.length >= 2);
}

export function traceOutlineEngraves(mask: Uint8Array, w: number, h: number, minAreaPx: number, tolPx: number): P2[][] {
  const field = blurField(mask, w, h);
  const { outer, holes } = extractLoops(field, w, h, 0.5);
  const loops = [...outer, ...holes]
    .filter((pts) => Math.abs(polygonArea(pts)) >= minAreaPx)
    .sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)))
    .slice(0, 120);
  return loops.map((pts) => {
    const sim = simplifyContour(pts, w, h, 0, tolPx, 0.25, 150);
    return [...sim, sim[0]];
  }).filter((s) => s.length >= 4);
}
