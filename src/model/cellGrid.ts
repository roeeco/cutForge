// Parametric cellular grids on panels (SolidCraft-inspired `cell_grid`):
// fills the interior of a panel with cut-through holes, filled engravings, or
// score outlines while keeping a solid perimeter border and joint/hole keep-outs intact.
import type { MultiPolygon, Polygon, Ring } from 'polygon-clipping';
import type { Contour } from '../geom/types';
import { safeDifference, safeIntersection, safeUnion } from '../geom/clip';
import { circleContour, flattenContour, pointInPolygon, polygonArea, polygonContour } from '../geom/vec';
import { segDir, segInward } from './edges';
import { memo } from './derived';
import { cleanPolygon, panelExtras, panelNotches } from './geometry';
import { matOf, minWeb as materialMinWeb } from './materials';
import { holeCuts, ownOutline } from './outline';
import { throughRegions } from './through';
import type { CellGridClip, CellGridOp, CellGridShape, Design, P2, Panel, PanelCellGrid } from './types';

export const CELL_SHAPES: readonly CellGridShape[] = ['hexagon', 'square', 'triangle', 'circle', 'polygon', 'voronoi'];
export const CELL_CLIPS: readonly CellGridClip[] = ['free', 'whole', 'snap'];
export const CELL_OPS: readonly CellGridOp[] = ['cut', 'engrave', 'score'];
export const MAX_CELLS = 1500;

export type CellGridResult = {
  contours: Contour[];
  polys: P2[][];
  emptyFrame: boolean;
  tooDense: boolean;
  count: number;
};

const EMPTY_RESULT = (emptyFrame: boolean, tooDense: boolean): CellGridResult => ({
  contours: [],
  polys: [],
  emptyFrame,
  tooDense,
  count: 0,
});

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Material- and panel-size-aware starting settings for a cellular grid. */
export function defaultCellGrid(d: Design, panelId: string): PanelCellGrid {
  const p = d.panels[panelId];
  const m = matOf(d, panelId);
  const minDim = p ? Math.min(p.w, p.h) : 80;
  const web = Math.max(2.5, Math.round(materialMinWeb(m) * 10) / 10);
  const border = Math.max(4, Math.min(Math.max(8, Math.round(m.thickness * 2.5)), Math.floor(minDim / 4)));
  const size = Math.max(4, Math.min(14, Math.round(minDim / 6)));
  return {
    op: 'cut',
    shape: 'hexagon',
    size,
    web,
    border,
    angle: 0,
    clip: 'free',
  };
}

/** Clamp and normalize cellular grid parameters to safe numeric ranges. */
export function clampCellGrid(g: PanelCellGrid): PanelCellGrid {
  const op: CellGridOp = CELL_OPS.includes(g.op) ? g.op : 'cut';
  const shape: CellGridShape = CELL_SHAPES.includes(g.shape) ? g.shape : 'hexagon';
  const clip: CellGridClip = CELL_CLIPS.includes(g.clip) ? g.clip : 'free';
  const size = clamp(Number.isFinite(g.size) ? g.size : 10, 1.5, 200);
  const web = clamp(Number.isFinite(g.web) ? g.web : 2.5, 0.3, 100);
  const border = clamp(Number.isFinite(g.border) ? g.border : 8, 0, 200);
  const rawAng = Number.isFinite(g.angle) ? g.angle : 0;
  const angle = Math.abs(rawAng) > 360 ? ((rawAng % 360) + 360) % 360 : rawAng;
  const out: PanelCellGrid = { op, shape, size, web, border, angle, clip };
  if (shape === 'polygon') {
    out.sides = Math.round(clamp(Number.isFinite(g.sides) ? g.sides! : 8, 3, 12));
  }
  if (shape === 'voronoi') {
    out.irregularity = clamp(Number.isFinite(g.irregularity) ? g.irregularity! : 0.5, 0, 1);
    out.seed = Math.round(clamp(Number.isFinite(g.seed) ? g.seed! : 1, 1, 999999));
  }
  if (g.anchor && Number.isFinite(g.anchor.x) && Number.isFinite(g.anchor.y)) {
    const ax = clamp(g.anchor.x, -5000, 5000);
    const ay = clamp(g.anchor.y, -5000, 5000);
    if (Math.abs(ax) > 1e-6 || Math.abs(ay) > 1e-6) out.anchor = { x: ax, y: ay };
  }
  return out;
}

const toRing = (pts: P2[]): Ring => {
  const ccw = polygonArea(pts) >= 0 ? pts : [...pts].reverse();
  const q = (x: number) => Math.round(x * 1e6) / 1e6;
  return ccw.map((p) => [q(p.x), q(p.y)] as [number, number]);
};

const fromRing = (r: Ring): P2[] => {
  const last = r.length > 1 && Math.abs(r[0][0] - r[r.length - 1][0]) < 1e-9 && Math.abs(r[0][1] - r[r.length - 1][1]) < 1e-9 ? r.length - 1 : r.length;
  return r.slice(0, last).map(([x, y]) => ({ x, y }));
};

function capsulePoly(a: P2, b: P2, r: number, arcSegs = 10): Polygon {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy);
  if (L < 1e-9) {
    const pts: P2[] = [];
    const n = arcSegs * 2;
    for (let i = 0; i < n; i++) {
      const ang = (2 * Math.PI * i) / n;
      pts.push({ x: a.x + r * Math.cos(ang), y: a.y + r * Math.sin(ang) });
    }
    return [toRing(pts)];
  }
  const ux = dx / L;
  const uy = dy / L;
  const baseAng = Math.atan2(uy, ux);
  const pts: P2[] = [];
  // semicircle around b from -90 deg to +90 deg relative to u
  for (let i = 0; i <= arcSegs; i++) {
    const ang = baseAng - Math.PI / 2 + (Math.PI * i) / arcSegs;
    pts.push({ x: b.x + r * Math.cos(ang), y: b.y + r * Math.sin(ang) });
  }
  // semicircle around a from +90 deg to +270 deg relative to u
  for (let i = 0; i <= arcSegs; i++) {
    const ang = baseAng + Math.PI / 2 + (Math.PI * i) / arcSegs;
    pts.push({ x: a.x + r * Math.cos(ang), y: a.y + r * Math.sin(ang) });
  }
  return [toRing(pts)];
}

function isAxisRect(ring: P2[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (ring.length !== 4) return null;
  for (let i = 0; i < 4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % 4];
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    if (dx > 1e-6 && dy > 1e-6) return null;
  }
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/** Exact Minkowski erosion of a simple polygon by `d` mm. */
export function insetPolygon(ring: P2[], d: number): MultiPolygon {
  const clean = cleanPolygon(ring);
  if (clean.length < 3) return [];
  if (d <= 1e-6) return [[toRing(clean)]];
  const rect = isAxisRect(clean);
  if (rect) {
    if (rect.maxX - rect.minX <= 2 * d + 1e-4 || rect.maxY - rect.minY <= 2 * d + 1e-4) return [];
    const r = [
      { x: rect.minX + d, y: rect.minY + d },
      { x: rect.maxX - d, y: rect.minY + d },
      { x: rect.maxX - d, y: rect.maxY - d },
      { x: rect.minX + d, y: rect.maxY - d },
    ];
    return [[toRing(r)]];
  }
  const capsules: Polygon[] = [];
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-7) capsules.push(capsulePoly(a, b, d, 10));
  }
  if (!capsules.length) return [];
  const res = safeDifference([[toRing(clean)]], capsules);
  return res.filter((poly) => poly.length && poly[0].length >= 4 && Math.abs(polygonArea(fromRing(poly[0]))) > 1e-4);
}

/** Exact Minkowski dilation of a simple polygon by `d` mm. */
export function expandPolygon(ring: P2[], d: number): MultiPolygon {
  const clean = cleanPolygon(ring);
  if (clean.length < 3) return [];
  if (d <= 1e-6) return [[toRing(clean)]];
  const rect = isAxisRect(clean);
  if (rect) {
    const r = [
      { x: rect.minX - d, y: rect.minY - d },
      { x: rect.maxX + d, y: rect.minY - d },
      { x: rect.maxX + d, y: rect.maxY + d },
      { x: rect.minX - d, y: rect.maxY + d },
    ];
    return [[toRing(r)]];
  }
  const polys: Polygon[] = [[toRing(clean)]];
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-7) polys.push(capsulePoly(a, b, d, 8));
  }
  return safeUnion(polys);
}

type BBox = { minX: number; minY: number; maxX: number; maxY: number };

function bboxOfRing(pts: P2[]): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function multiArea(mp: MultiPolygon): number {
  let total = 0;
  for (const poly of mp) {
    for (let i = 0; i < poly.length; i++) {
      const a = Math.abs(polygonArea(fromRing(poly[i])));
      total += i === 0 ? a : -a;
    }
  }
  return total;
}

/** Compute the safe fillable interior region (border + keep-out holes & joints subtracted). */
function safeRegion(d: Design, p: Panel, g: PanelCellGrid): MultiPolygon {
  const m = matOf(d, p.id);
  const own = ownOutline(p);
  const insetPolys: Polygon[] = [];
  for (const ring of own.rings) {
    const pts = ring.map((e) => e.a);
    for (const poly of insetPolygon(pts, g.border)) insetPolys.push(poly);
  }
  if (!insetPolys.length) return [];
  let safe = safeUnion(insetPolys);
  if (!safe.length) return [];

  const keepOuts: Polygon[] = [];
  const holeMargin = g.op === 'cut' ? Math.max(g.web, materialMinWeb(m)) : 0.3;
  const rawHoles: P2[][] = [
    ...own.holes,
    ...holeCuts(p).flatMap((h) => h.contours.filter((c) => c.closed).map((c) => flattenContour(c, 0.1))),
    ...panelExtras(d, p).holes,
    ...throughRegions(d, p.id),
  ];
  for (const h of rawHoles) {
    if (h.length < 3) continue;
    for (const poly of expandPolygon(h, holeMargin)) keepOuts.push(poly);
  }

  if (g.op === 'cut') {
    const notches = panelNotches(d, p);
    const notchMargin = Math.max(g.web, materialMinWeb(m));
    for (const ring of own.rings) {
      for (const e of ring) {
        const dir = segDir(e);
        const ie = segInward(e);
        for (const n of notches[e.key] ?? []) {
          if (n.depth <= 1e-6) continue;
          const at = (s: number, dep: number): P2 => ({ x: e.a.x + dir.x * s + ie.x * dep, y: e.a.y + dir.y * s + ie.y * dep });
          const box = [
            at(n.s0 - notchMargin, -1),
            at(n.s1 + notchMargin, -1),
            at(n.s1 + notchMargin, n.depth + notchMargin),
            at(n.s0 - notchMargin, n.depth + notchMargin),
          ];
          keepOuts.push([toRing(box)]);
        }
      }
    }
  }

  if (keepOuts.length) safe = safeDifference(safe, keepOuts);
  return safe.filter((poly) => poly.length && poly[0].length >= 4 && Math.abs(polygonArea(fromRing(poly[0]))) > 0.1);
}

function hash2(seed: number, c: number, r: number): number {
  let h = (Math.imul(seed | 0, 374761393) + Math.imul(c | 0, 668265263) + Math.imul(r | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return h ^ (h >>> 16);
}

function rngAt(seed: number, c: number, r: number): () => number {
  let a = hash2(seed, c, r) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clip polygon `poly` to half-plane `(q - pt) · n <= 0`. */
function clipHalfPlane(poly: P2[], pt: P2, n: P2): P2[] {
  if (!poly.length) return [];
  const out: P2[] = [];
  const val = (q: P2) => (q.x - pt.x) * n.x + (q.y - pt.y) * n.y;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = val(a);
    const db = val(b);
    const inA = da <= 1e-9;
    const inB = db <= 1e-9;
    if (inA) out.push(a);
    if (inA !== inB) {
      const denom = da - db;
      const t = Math.abs(denom) < 1e-12 ? 0 : da / denom;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

type RawCell =
  | { kind: 'circle'; cx: number; cy: number; r: number; pts: P2[]; fullArea: number }
  | { kind: 'poly'; pts: P2[]; fullArea: number };

function regPolyPts(cx: number, cy: number, R: number, n: number, rot0: number): P2[] {
  const pts: P2[] = [];
  for (let i = 0; i < n; i++) {
    const ang = rot0 + (2 * Math.PI * i) / n;
    pts.push({ x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) });
  }
  return pts;
}

function circlePts(cx: number, cy: number, r: number, segs = 28): P2[] {
  const pts: P2[] = [];
  for (let i = 0; i < segs; i++) {
    const ang = (2 * Math.PI * i) / segs;
    pts.push({ x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) });
  }
  return pts;
}

function generatePatternCells(
  g: PanelCellGrid,
  uvBox: BBox,
  toPanel: (u: number, v: number) => P2,
): { cells: RawCell[]; tooDense: boolean } {
  const { shape, size, web } = g;
  const P = size + web;
  const pad = shape === 'voronoi' ? 2 * P : P;
  const u0 = uvBox.minX - pad;
  const u1 = uvBox.maxX + pad;
  const v0 = uvBox.minY - pad;
  const v1 = uvBox.maxY + pad;
  const spanU = u1 - u0;
  const spanV = v1 - v0;
  const cells: RawCell[] = [];

  const mapPts = (pts: P2[]) => pts.map((q) => toPanel(q.x, q.y));

  if (shape === 'square') {
    const dx = P, dy = P;
    const est = (spanU / dx + 1) * (spanV / dy + 1);
    if (est > MAX_CELLS * 2.5) return { cells: [], tooDense: true };
    const c0 = Math.floor(u0 / dx), c1 = Math.ceil(u1 / dx);
    const r0 = Math.floor(v0 / dy), r1 = Math.ceil(v1 / dy);
    const hs = size / 2;
    const fullArea = size * size;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cx = c * dx, cy = r * dy;
        cells.push({
          kind: 'poly',
          pts: mapPts([
            { x: cx - hs, y: cy - hs },
            { x: cx + hs, y: cy - hs },
            { x: cx + hs, y: cy + hs },
            { x: cx - hs, y: cy + hs },
          ]),
          fullArea,
        });
      }
    }
    return { cells, tooDense: false };
  }

  if (shape === 'hexagon' || shape === 'circle') {
    const dx = P;
    const dy = (P * Math.sqrt(3)) / 2;
    const est = (spanU / dx + 1) * (spanV / dy + 1);
    if (est > MAX_CELLS * 2.5) return { cells: [], tooDense: true };
    const c0 = Math.floor(u0 / dx) - 1, c1 = Math.ceil(u1 / dx) + 1;
    const r0 = Math.floor(v0 / dy) - 1, r1 = Math.ceil(v1 / dy) + 1;
    const rIn = size / 2;
    if (shape === 'hexagon') {
      const R = size / Math.sqrt(3);
      const fullArea = (Math.sqrt(3) / 2) * size * size;
      for (let r = r0; r <= r1; r++) {
        const shift = ((r % 2) + 2) % 2 === 1 ? dx / 2 : 0;
        for (let c = c0; c <= c1; c++) {
          const cx = c * dx + shift, cy = r * dy;
          cells.push({ kind: 'poly', pts: mapPts(regPolyPts(cx, cy, R, 6, Math.PI / 6)), fullArea });
        }
      }
    } else {
      const fullArea = Math.PI * rIn * rIn;
      for (let r = r0; r <= r1; r++) {
        const shift = ((r % 2) + 2) % 2 === 1 ? dx / 2 : 0;
        for (let c = c0; c <= c1; c++) {
          const cx = c * dx + shift, cy = r * dy;
          const pCenter = toPanel(cx, cy);
          cells.push({
            kind: 'circle',
            cx: pCenter.x,
            cy: pCenter.y,
            r: rIn,
            pts: mapPts(circlePts(cx, cy, rIn, 28)),
            fullArea,
          });
        }
      }
    }
    return { cells, tooDense: false };
  }

  if (shape === 'triangle') {
    const S = Math.sqrt(3) * P;
    const H = 1.5 * P;
    const est = 2 * (spanU / S + 1) * (spanV / H + 1);
    if (est > MAX_CELLS * 2.5) return { cells: [], tooDense: true };
    const c0 = Math.floor(u0 / S) - 1, c1 = Math.ceil(u1 / S) + 1;
    const r0 = Math.floor(v0 / H) - 1, r1 = Math.ceil(v1 / H) + 1;
    const R = size;
    const fullArea = ((3 * Math.sqrt(3)) / 4) * size * size;
    for (let r = r0; r <= r1; r++) {
      const xShift = ((r % 2) + 2) % 2 === 1 ? S / 2 : 0;
      const yBase = r * H;
      for (let c = c0; c <= c1; c++) {
        const x0 = c * S + xShift;
        // Upward triangle centered at (x0 + S/2, yBase + H/3)
        cells.push({ kind: 'poly', pts: mapPts(regPolyPts(x0 + S / 2, yBase + H / 3, R, 3, Math.PI / 2)), fullArea });
        // Downward triangle centered at (x0 + S, yBase + 2*H/3)
        cells.push({ kind: 'poly', pts: mapPts(regPolyPts(x0 + S, yBase + (2 * H) / 3, R, 3, -Math.PI / 2)), fullArea });
      }
    }
    return { cells, tooDense: false };
  }

  if (shape === 'polygon') {
    const n = g.sides ?? 8;
    const rIn = size / 2;
    const R = rIn / Math.cos(Math.PI / n);
    const rot0 = n % 2 === 0 ? Math.PI / n : Math.PI / 2;
    const fullArea = n * rIn * rIn * Math.tan(Math.PI / n);
    const useSquare = n % 4 === 0;
    const useHexTight = !useSquare && n % 6 === 0;
    const pitch = useSquare || useHexTight ? P : 2 * R + web;
    const dx = pitch;
    const dy = useSquare ? pitch : (pitch * Math.sqrt(3)) / 2;
    const est = (spanU / dx + 1) * (spanV / dy + 1);
    if (est > MAX_CELLS * 2.5) return { cells: [], tooDense: true };
    const c0 = Math.floor(u0 / dx) - 1, c1 = Math.ceil(u1 / dx) + 1;
    const r0 = Math.floor(v0 / dy) - 1, r1 = Math.ceil(v1 / dy) + 1;
    for (let r = r0; r <= r1; r++) {
      const shift = !useSquare && ((r % 2) + 2) % 2 === 1 ? dx / 2 : 0;
      for (let c = c0; c <= c1; c++) {
        const cx = c * dx + shift, cy = r * dy;
        cells.push({ kind: 'poly', pts: mapPts(regPolyPts(cx, cy, R, n, rot0)), fullArea });
      }
    }
    return { cells, tooDense: false };
  }

  // shape === 'voronoi'
  const dx = P;
  const dy = (P * Math.sqrt(3)) / 2;
  const est = (spanU / dx + 1) * (spanV / dy + 1);
  if (est > MAX_CELLS * 2.5) return { cells: [], tooDense: true };
  const c0 = Math.floor(u0 / dx) - 1, c1 = Math.ceil(u1 / dx) + 1;
  const r0 = Math.floor(v0 / dy) - 1, r1 = Math.ceil(v1 / dy) + 1;
  const seed = g.seed ?? 1;
  const maxJit = (g.irregularity ?? 0.5) * 0.42 * P;
  const siteCache = new Map<string, P2>();
  const siteAt = (c: number, r: number): P2 => {
    const k = `${c},${r}`;
    let pt = siteCache.get(k);
    if (!pt) {
      const shift = ((r % 2) + 2) % 2 === 1 ? dx / 2 : 0;
      const rnd = rngAt(seed, c, r);
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd()) * maxJit;
      pt = { x: c * dx + shift + rad * Math.cos(ang), y: r * dy + rad * Math.sin(ang) };
      siteCache.set(k, pt);
    }
    return pt;
  };
  const approxArea = (Math.sqrt(3) / 2) * size * size;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const s = siteAt(c, r);
      const box = 2 * P;
      let poly: P2[] = [
        { x: s.x - box, y: s.y - box },
        { x: s.x + box, y: s.y - box },
        { x: s.x + box, y: s.y + box },
        { x: s.x - box, y: s.y + box },
      ];
      for (let dr = -2; dr <= 2 && poly.length >= 3; dr++) {
        for (let dc = -2; dc <= 2 && poly.length >= 3; dc++) {
          if (dc === 0 && dr === 0) continue;
          const nb = siteAt(c + dc, r + dr);
          const ddx = nb.x - s.x;
          const ddy = nb.y - s.y;
          const L = Math.hypot(ddx, ddy);
          if (L < 1e-9) continue;
          const nx = ddx / L;
          const ny = ddy / L;
          const mx = (s.x + nb.x) / 2 - nx * (web / 2);
          const my = (s.y + nb.y) / 2 - ny * (web / 2);
          poly = clipHalfPlane(poly, { x: mx, y: my }, { x: nx, y: ny });
        }
      }
      if (poly.length < 3) continue;
      const cleaned = cleanPolygon(poly);
      if (cleaned.length < 3 || Math.abs(polygonArea(cleaned)) < 0.25) continue;
      cells.push({ kind: 'poly', pts: mapPts(cleaned), fullArea: approxArea });
    }
  }
  return { cells, tooDense: false };
}

function distToRing(q: P2, ring: P2[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 < 1e-18 ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    best = Math.min(best, Math.hypot(q.x - a.x - dx * t, q.y - a.y - dy * t));
  }
  return best;
}

function segsCross(p1: P2, p2: P2, q1: P2, q2: P2): boolean {
  const cr = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d1 = cr(q1, q2, p1), d2 = cr(q1, q2, p2), d3 = cr(p1, p2, q1), d4 = cr(p1, p2, q2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function ringsCross(a: P2[], b: P2[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const p1 = a[i], p2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segsCross(p1, p2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return false;
}

function polyPerimeter(pts: P2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return s;
}

function dropMicroEdges(pts: P2[], minLen = 0.12): P2[] {
  let out = pts.slice();
  for (let pass = 0; pass < 4 && out.length > 3; pass++) {
    let changed = false;
    for (let i = 0; i < out.length && out.length > 3; i++) {
      const a = out[i], b = out[(i + 1) % out.length];
      if (Math.hypot(b.x - a.x, b.y - a.y) < minLen) {
        out.splice((i + 1) % out.length, 1);
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  return cleanPolygon(out);
}

function computeCellGrid(d: Design, p: Panel): CellGridResult {
  if (!p.cellGrid) return EMPTY_RESULT(false, false);
  const g = clampCellGrid(p.cellGrid);
  const safe = safeRegion(d, p, g);
  if (!safe.length || multiArea(safe) < 0.5) return EMPTY_RESULT(true, false);

  const safeOuters = safe.map((poly) => ({
    outer: fromRing(poly[0]),
    holes: poly.slice(1).map(fromRing),
    box: bboxOfRing(fromRing(poly[0])),
  }));
  const allOuterPts = safeOuters.flatMap((s) => s.outer);
  const safeBox = bboxOfRing(allOuterPts);
  const cx = (safeBox.minX + safeBox.maxX) / 2 + (g.anchor?.x ?? 0);
  const cy = (safeBox.minY + safeBox.maxY) / 2 + (g.anchor?.y ?? 0);
  const rad = (g.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const toUV = (pt: P2): P2 => {
    const dx = pt.x - cx, dy = pt.y - cy;
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  };
  const toPanel = (u: number, v: number): P2 => ({
    x: cx + u * cos - v * sin,
    y: cy + u * sin + v * cos,
  });
  const uvBox = bboxOfRing(allOuterPts.map(toUV));

  const gen = generatePatternCells(g, uvBox, toPanel);
  if (gen.tooDense) return EMPTY_RESULT(false, true);

  const contours: Contour[] = [];
  const polys: P2[][] = [];
  const minArea = g.clip === 'snap' ? 0 : 0.25;
  const minThick = g.clip === 'snap' ? Math.min(g.size * 0.2, 1.2) : 0.35;

  const strictlyInsideSafe = (cell: RawCell): boolean => {
    const box = bboxOfRing(cell.pts);
    for (const s of safeOuters) {
      if (box.minX < s.box.minX || box.maxX > s.box.maxX || box.minY < s.box.minY || box.maxY > s.box.maxY) continue;
      if (cell.kind === 'circle') {
        const c = { x: cell.cx, y: cell.cy };
        if (!pointInPolygon(c, s.outer) || distToRing(c, s.outer) < cell.r + 1e-4) continue;
        if (s.holes.some((h) => pointInPolygon(c, h) || distToRing(c, h) < cell.r + 1e-4)) continue;
        return true;
      }
      if (!cell.pts.every((q) => pointInPolygon(q, s.outer) && distToRing(q, s.outer) > 1e-4)) continue;
      if (ringsCross(cell.pts, s.outer)) continue;
      const hitsHole = s.holes.some((h) =>
        cell.pts.some((q) => pointInPolygon(q, h) || distToRing(q, h) <= 1e-4) ||
        h.some((q) => pointInPolygon(q, cell.pts)) ||
        ringsCross(cell.pts, h),
      );
      if (!hitsHole) return true;
    }
    return false;
  };

  for (const cell of gen.cells) {
    const cb = bboxOfRing(cell.pts);
    if (cb.maxX < safeBox.minX || cb.minX > safeBox.maxX || cb.maxY < safeBox.minY || cb.minY > safeBox.maxY) continue;

    if (strictlyInsideSafe(cell)) {
      if (cell.kind === 'circle') {
        contours.push(circleContour(cell.cx, cell.cy, cell.r));
        const ccw = polygonArea(cell.pts) >= 0 ? cell.pts : [...cell.pts].reverse();
        polys.push(ccw);
      } else {
        const ccw = polygonArea(cell.pts) >= 0 ? cell.pts : [...cell.pts].reverse();
        contours.push(polygonContour(ccw));
        polys.push(ccw);
      }
      if (contours.length > MAX_CELLS) return EMPTY_RESULT(false, true);
      continue;
    }

    if (g.clip === 'whole') continue;

    const clipped = safeIntersection([[toRing(cell.pts)]], safe);
    for (const poly of clipped) {
      if (!poly.length) continue;
      let pts = dropMicroEdges(fromRing(poly[0]), 0.12);
      if (pts.length < 3) continue;
      let area = polygonArea(pts);
      if (area < 0) {
        pts = pts.reverse();
        area = -area;
      }
      const perim = polyPerimeter(pts);
      if (perim <= 1e-9) continue;
      const areaThresh = g.clip === 'snap' ? Math.max(0.25, 0.35 * cell.fullArea) : minArea;
      if (area < areaThresh || (2 * area) / perim < minThick) continue;
      contours.push(polygonContour(pts));
      polys.push(pts);
      if (contours.length > MAX_CELLS) return EMPTY_RESULT(false, true);
    }
  }

  return {
    contours,
    polys,
    emptyFrame: false,
    tooDense: false,
    count: contours.length,
  };
}

/** Derived cellular grid contours and polygons for a panel (cached per frozen design). */
export function panelCellGrid(d: Design, p: Panel): CellGridResult {
  if (!p.cellGrid) return EMPTY_RESULT(false, false);
  if (Object.isFrozen(d) && d.panels[p.id] === p) {
    const map = memo(d, 'cellGrids', () => new Map<string, CellGridResult>());
    let hit = map.get(p.id);
    if (!hit) {
      hit = computeCellGrid(d, p);
      map.set(p.id, hit);
    }
    return hit;
  }
  return computeCellGrid(d, p);
}
