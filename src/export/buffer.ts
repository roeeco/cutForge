// Kerf compensation for the outline of a folded net whose parts touch at a point, or pass closer than the beam is wide
// (two flaps, a flap's point on the next face). `offsetContour` moves each edge and gives up when the moved outline
// meets itself; here the strip along each edge is joined to the board (or taken off the hole) as polygons, so the
// outline that comes out is the true one however it folds up. Where the waste between two parts is narrower than the
// kerf (down to the point of any wedge) there is no room for a line on either side of it, and the moved outline turns
// back or closes over it: one line is cut down its middle instead (`gapLines`), or the parts would stay joined there.
import type { Polygon } from 'polygon-clipping';
import { safeDifference, safeUnion } from '../geom/clip';
import { refitArcs } from '../geom/arcfit';
import type { Contour, Vec2 } from '../geom/types';
import { contourArea, flattenContour, pointInPolygon, polygonArea, polygonContour, reverseContour } from '../geom/vec';

export type Ring = { contour: Contour; hole: boolean };
type Edge = { a: Vec2; b: Vec2; l: number; u: Vec2; w: Vec2 };

const STEP = Math.PI / 12;
/** A ring smaller than this (mm²) is clipping noise, or a chip the beam takes whole. */
const MIN_AREA = 1e-3;

const off = (p: Vec2, w: Vec2, d: number): Vec2 => ({ x: p.x + w.x * d, y: p.y + w.y * d });

/** A closed contour's edges, counter-clockwise, each with the side its waste is on (`w`). */
function edgesOf(c: Contour, hole: boolean, tol = 0.005): Edge[] {
  const pts = flattenContour(contourArea(c) >= 0 ? c : reverseContour(c), tol);
  // points on top of the one before, or on the straight between their neighbours (rounding leaves some a ten-millionth
  // off it, and a hairline between their two strips), are no corners
  for (let i = 0; i < pts.length && pts.length > 3; ) {
    const o = pts[(i + pts.length - 1) % pts.length], p = pts[i], q = pts[(i + 1) % pts.length];
    const l = Math.hypot(q.x - o.x, q.y - o.y) || 1, h = Math.abs((p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x)) / l;
    const on = (p.x - o.x) * (q.x - p.x) + (p.y - o.y) * (q.y - p.y) > 0 && h < 1e-6;
    if (on || Math.hypot(p.x - o.x, p.y - o.y) < 1e-6) pts.splice(i, 1);
    else i++;
  }
  const n = pts.length;
  return pts.map((a, i) => {
    const b = pts[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y), u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    // towards the waste: right of a counter-clockwise outline, left (inside) of a hole
    return { a, b, l, u, w: hole ? { x: -u.y, y: u.x } : { x: u.y, y: -u.x } };
  });
}

/**
 * `c` moved by `k` (half the kerf) into the waste: outwards for an outline, inwards for a hole. An outline may come with
 * holes (waste two parts close off between them), a hole in several, or in none: the beam takes it whole.
 */
export function bufferContour(c: Contour, k: number, hole: boolean): Ring[] {
  const edges = edgesOf(c, hole), pts = edges.map((e) => e.a), n = pts.length;
  if (n < 3) return [];
  const g = (v: number) => Math.round(v * 1e7) / 1e7;
  const poly = (r: Vec2[]): Polygon => [(polygonArea(r) >= 0 ? r : r.slice().reverse()).map((p) => [g(p.x), g(p.y)] as [number, number])];
  const strips: Polygon[] = [];
  edges.forEach((e, i) => {
    strips.push(poly([e.a, e.b, off(e.b, e.w, k), off(e.a, e.w, k)]));
    // round the corners the board points into the waste
    const f = edges[(i + 1) % n], turn = e.u.x * f.u.y - e.u.y * f.u.x;
    let ang = Math.atan2(turn, e.u.x * f.u.x + e.u.y * f.u.y);
    // straight back on itself: a spur of no width, whichever way rounding turns it
    if (Math.abs(ang) > Math.PI - 1e-3) ang = hole ? -Math.PI : Math.PI;
    if ((hole ? -ang : ang) <= 1e-6) return;
    const m = Math.max(1, Math.ceil(Math.abs(ang) / STEP)), a0 = Math.atan2(e.w.y, e.w.x);
    strips.push(poly([e.b, ...Array.from({ length: m + 1 }, (_, j) => off(e.b, { x: Math.cos(a0 + (ang * j) / m), y: Math.sin(a0 + (ang * j) / m) }, k))]));
  });
  const cut = hole ? safeDifference(safeUnion([poly(pts)]), strips) : safeUnion([poly(pts), ...strips]);
  const rings: { pts: Vec2[]; hole: boolean }[] = [];
  for (const p of cut)
    p.forEach((r, ri) => {
      const q = r.slice(0, -1).map(([x, y]) => ({ x, y })).filter((v, i, a) => { const o = a[(i + a.length - 1) % a.length]; return Math.hypot(v.x - o.x, v.y - o.y) > 1e-5; });
      if (q.length >= 3 && Math.abs(polygonArea(q)) >= MIN_AREA) rings.push({ pts: q, hole: hole ? ri === 0 : ri > 0 });
    });
  rings.sort((a, b) => Number(a.hole) - Number(b.hole) || Math.abs(polygonArea(b.pts)) - Math.abs(polygonArea(a.pts)));
  return rings.map((r) => ({ contour: refitArcs(polygonContour(polygonArea(r.pts) >= 0 ? r.pts : r.pts.slice().reverse())), hole: r.hole }));
}

/** Lines down the waste beside `c` that is too narrow for the cuts `moved` (its outline moved by `k`) to reach into. */
export function gapLines(c: Contour, moved: Contour[], k: number, hole: boolean): [Vec2, Vec2][] {
  // (an arc's chords lie inside it: closer to it than the 2% below, or a narrow kerf's moved arc passes outside them, and
  // each rounded corner looks like a gap)
  const edges = edgesOf(c, hole, Math.min(0.005, 0.005 * k));
  const rings = moved.map((m) => ({ pts: flattenContour(m, 2e-4) }));
  // is a point of the waste side still board once cut?
  const board = (q: Vec2) => {
    const inside = rings.reduce((s, r) => s + (pointInPolygon(q, r.pts) ? 1 : 0), 0) % 2 === 1;
    return hole ? !inside : inside;
  };
  // stretches of an edge no cut passes beside
  const found: [Vec2, Vec2][] = [];
  const d = 1.02 * k;
  for (const e of edges) {
    const o = off(e.a, e.w, d), at = [0, e.l];
    for (const r of rings)
      r.pts.forEach((p, i) => {
        const q = r.pts[(i + 1) % r.pts.length];
        const sp = (p.x - o.x) * e.w.x + (p.y - o.y) * e.w.y, sq = (q.x - o.x) * e.w.x + (q.y - o.y) * e.w.y;
        if (sp > 0 === sq > 0) return;
        const f = sp / (sp - sq), s = (p.x + (q.x - p.x) * f - o.x) * e.u.x + (p.y + (q.y - p.y) * f - o.y) * e.u.y;
        if (s > 0 && s < e.l) at.push(s);
      });
    // where the far side of the gap turns, the middle line turns too
    for (const { a: p } of edges) {
      const s = (p.x - e.a.x) * e.u.x + (p.y - e.a.y) * e.u.y, h = (p.x - e.a.x) * e.w.x + (p.y - e.a.y) * e.w.y;
      if (s > 1e-6 && s < e.l - 1e-6 && h > -1e-6 && h < 2 * k) at.push(s);
    }
    at.sort((x, y) => x - y);
    const mid = (s: number, near: number): Vec2 => {
      // half way to the board across the gap, looked up just inside the stretch
      const p = off(e.a, e.u, s), v = off(e.a, e.u, s + (near - s) * 1e-3);
      let gap = 2 * k;
      for (const f of edges) {
        if (f === e) continue;
        const den = e.w.x * f.u.y - e.w.y * f.u.x;
        if (Math.abs(den) < 1e-9) continue;
        const h = ((f.a.x - v.x) * f.u.y - (f.a.y - v.y) * f.u.x) / den, t = ((f.a.x - v.x) * e.w.y - (f.a.y - v.y) * e.w.x) / den;
        if (h > -1e-7 && t >= -1e-6 && t <= f.l + 1e-6) gap = Math.min(gap, Math.max(0, h));
      }
      return off(p, e.w, gap / 2);
    };
    for (let i = 0; i + 1 < at.length; i++) {
      const s = (at[i] + at[i + 1]) / 2;
      if (at[i + 1] - at[i] > 1e-6 && board(off(o, e.u, s))) found.push([mid(at[i], s), mid(at[i + 1], s)]);
    }
  }
  // each gap once (it is found from both its sides), leaving out the ordinary corners, whose waste the outline takes
  const len = ([a, b]: [Vec2, Vec2]) => Math.hypot(b.x - a.x, b.y - a.y);
  const toSeg = (q: Vec2, [a, b]: [Vec2, Vec2]) => {
    const dx = b.x - a.x, dy = b.y - a.y, s = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(q.x - a.x - s * dx, q.y - a.y - s * dy);
  };
  const gaps: [Vec2, Vec2][] = [];
  for (const x of found.sort((p, q) => len(q) - len(p))) {
    const samples = Array.from({ length: 9 }, (_, i) => ({ x: x[0].x + ((x[1].x - x[0].x) * i) / 8, y: x[0].y + ((x[1].y - x[0].y) * i) / 8 }));
    if (samples.every((q) => gaps.some((y) => toSeg(q, y) <= k / 2))) continue;
    // (a hole the beam takes whole is cut down its longest side at the least)
    if (len(x) > 3 * k || (!moved.length && !gaps.length) || gaps.some((y) => x.some((q) => toSeg(q, y) < k / 2))) gaps.push(x);
  }
  return gaps;
}
