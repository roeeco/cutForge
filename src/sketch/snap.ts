// Snapping in the sketch (SKETCH_OVERHAUL.md §5.3, and the owner, 22 December 2026): the chain's first point, any
// point, middles, centres, crossings and corners, the sketch's own and those of what lies underneath; then lines: square
// to the line before, level, upright, parallel or square to a line of the design, on an edge, in line with a point, and
// where two of those meet; then the grid. Shift leaves only the grid, Alt nothing.
import type { P2 } from '../model/types';
import { snapBox, type SnapContext } from '../model/snap';
import { arcOf, cornerCut } from './flatten';
import { bounds, chains, segsAt, type Sketch } from './model';

export type Target = P2 & { id?: string };
export type Line = { a: P2; b: P2 };
type Box = SnapContext['boxes'][number];
/** What lies under the sketch, to snap to: its corners, middles and centres, its straight edges, and what lines up with it. */
export type Under = { points: P2[]; mids: P2[]; centres: P2[]; lines: Line[]; align: P2[]; boxes: Box[] };
/** A direction found in the design, and the longest line that runs that way. */
type Dir = { u: P2; ref: Line };
export type Targets = { ends: Target[]; mids: P2[]; centres: P2[]; crossings: P2[]; body: P2[]; lines: Line[]; dirs: Dir[]; align: P2[]; boxes: Box[] };
/** A line the point was put on: level, upright, at 45°, parallel or square to another line, on an edge, or in line with a point. */
export type LineKind = 'level' | 'upright' | 'diagonal' | 'parallel' | 'square' | 'edge' | 'align';
export type SnapKind = 'close' | 'end' | 'mid' | 'centre' | 'cross' | 'body' | 'grid' | 'free' | LineKind;
/** A line drawn to show a snap: the way the point lies, or the line of the design it was measured against. */
export type SnapGuide = Line & { ref?: boolean };
export type Snap = { p: P2; kind: SnapKind; ptId?: string; /** The second line, where two meet. */ also?: LineKind; guides?: SnapGuide[] };

/** Where two straight pieces cross (inside both). */
function lineCross(a: P2, b: P2, c: P2, d: P2): P2 | null {
  const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) return null;
  const q = { x: c.x - a.x, y: c.y - a.y };
  const t = (q.x * s.y - q.y * s.x) / den, u = (q.x * r.y - q.y * r.x) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: a.x + r.x * t, y: a.y + r.y * t };
}

/** Everything a point can snap to, leaving out `exclude` points (and their segments' middles). */
export function snapTargets(sk: Sketch, o: { exclude?: string[]; under?: Under | null } = {}): Targets {
  const ex = new Set(o.exclude ?? []);
  const t: Targets = { ends: [], mids: [], centres: [], crossings: [], body: [], lines: [], dirs: [], align: [], boxes: [] };
  for (const [id, p] of Object.entries(sk.pts)) if (!ex.has(id)) t.ends.push(p.axle ? { x: p.x, y: p.y } : { x: p.x, y: p.y, id });
  for (const g of sk.order) {
    const s = sk.segs[g];
    const a = sk.pts[s.a], b = sk.pts[s.b];
    if (!a || !b) continue;
    if (s.k === 'line' && !ex.has(s.a) && !ex.has(s.b)) {
      t.mids.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      t.lines.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } });
    }
    if (s.k === 'arc' && !ex.has(s.a) && !ex.has(s.b)) {
      const f = arcOf(a, b, s.bulge);
      if (Number.isFinite(f.r)) t.centres.push(f.c);
    }
  }
  for (const id of Object.keys(sk.pts)) {
    const c = cornerCut(sk, id);
    if (c?.c) t.centres.push(c.c);
  }
  // the middle of each closed outline
  for (const c of chains(sk)) {
    if (!c.closed || c.pts.some((id) => ex.has(id))) continue;
    const b = bounds(sk, c.pts)!;
    t.centres.push({ x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2 });
    t.boxes.push({ minX: b.min.x, maxX: b.max.x, minY: b.min.y, maxY: b.max.y });
  }
  // construction lines crossing anything straight
  const lines = sk.order.filter((g) => sk.segs[g].k === 'line');
  for (const g of lines) {
    if (!sk.segs[g].cons) continue;
    const s = sk.segs[g];
    for (const h of lines) {
      if (h === g) continue;
      const u = sk.segs[h];
      if (u.cons && h < g) continue;
      const x = lineCross(sk.pts[s.a], sk.pts[s.b], sk.pts[u.a], sk.pts[u.b]);
      if (x) t.crossings.push(x);
    }
  }
  t.align.push(...t.ends, ...t.mids, ...t.centres);
  const u = o.under;
  if (u) {
    t.body.push(...u.points);
    t.mids.push(...u.mids);
    t.centres.push(...u.centres);
    t.lines.push(...u.lines);
    t.align.push(...u.align);
    t.boxes.push(...u.boxes);
  }
  t.dirs = directions(t.lines);
  return t;
}

const len = (l: Line) => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
const unit = (l: Line): P2 => {
  const L = len(l);
  return { x: (l.b.x - l.a.x) / L, y: (l.b.y - l.a.y) / L };
};
const cross = (a: P2, b: P2) => a.x * b.y - a.y * b.x;
/** Directions closer than this (0.25°) count as one. */
const SAME_WAY = Math.sin((0.25 * Math.PI) / 180);

/** The ways the design's lines run, each once, shown by its longest line. */
function directions(lines: Line[]): Dir[] {
  const out: Dir[] = [];
  for (const ref of lines.filter((l) => len(l) >= 3).sort((p, q) => len(q) - len(p))) {
    const u = unit(ref);
    if (!out.some((d) => Math.abs(cross(d.u, u)) < SAME_WAY)) out.push({ u, ref });
  }
  return out;
}

/** A ring with its repeated points and the points along its straight sides left out. */
function corners(ring: P2[]): P2[] {
  let r = ring.filter((p, i) => Math.hypot(p.x - ring[(i + 1) % ring.length].x, p.y - ring[(i + 1) % ring.length].y) > 1e-4);
  r = r.filter((p, i) => {
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length];
    const u = { x: p.x - a.x, y: p.y - a.y }, v = { x: b.x - p.x, y: b.y - p.y };
    return Math.abs(cross(u, v)) > 1e-4 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || u.x * v.x + u.y * v.y < 0;
  });
  return r;
}

/**
 * Snap targets of closed rings (the shapes under a shape's sketch): corners, and the straight edges with their middles.
 * A curve comes as a run of short lines turning a little each: neither its joints nor its pieces are targets.
 */
export function ringsUnder(rings: P2[][]): Under {
  const u: Under = { points: [], mids: [], centres: [], lines: [], align: [], boxes: [] };
  for (const ring of rings) {
    const r = corners(ring);
    const n = r.length;
    if (n < 3) continue;
    const e = r.map((a, i) => ({ a, b: r[(i + 1) % n] }));
    /** How far the outline turns at a corner (radians). */
    const turn = (i: number) => {
      const p = e[(i + n - 1) % n], q = e[i % n];
      return Math.abs(Math.atan2(cross(unit(p), unit(q)), unit(p).x * unit(q).x + unit(p).y * unit(q).y));
    };
    const soft = r.map((_, i) => turn(i) > 1e-3 && turn(i) < Math.PI / 9);
    const straight = e.map((l, i) => len(l) > 0.5 && !(len(l) < 15 && (soft[i] || soft[(i + 1) % n])));
    for (let i = 0; i < n; i++) {
      const real = straight[i] || straight[(i + n - 1) % n] || !soft[i];
      if (real) (u.points.push(r[i]), u.align.push(r[i]));
      if (!straight[i]) continue;
      u.lines.push(e[i]);
      u.mids.push({ x: (e[i].a.x + e[i].b.x) / 2, y: (e[i].a.y + e[i].b.y) / 2 });
    }
    const xs = r.map((p) => p.x), ys = r.map((p) => p.y);
    const b = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    u.centres.push(c);
    u.align.push(c);
    u.boxes.push(b);
  }
  return u;
}

/** Where a line being drawn (or dragged by one end) comes from: its other end, and the ways the lines there run. */
export type From = { p: P2; prev: Line[] };

/** The lines at a sketch point, as a new line from there sees them (leaving out those to `skip`). */
export function linesAt(sk: Sketch, id: string, skip?: string): Line[] {
  return segsAt(sk, id).flatMap((g) => {
    const s = sk.segs[g];
    if (s.k !== 'line' || s.a === skip || s.b === skip) return [];
    const l = { a: { x: sk.pts[s.a].x, y: sk.pts[s.a].y }, b: { x: sk.pts[s.b].x, y: sk.pts[s.b].y } };
    return len(l) > 1e-6 ? [l] : [];
  });
}

export type SnapCtx = {
  /** mm per screen pixel. */
  mmPerPx: number;
  targets: Targets;
  /** The chain being drawn: its first point (to close on). */
  first?: { id: string; p: P2 } | null;
  /** The chain's first point may be closed on (it has two segments or more). */
  canClose?: boolean;
  /** Snap to lines too: from these ends (square, level, parallel…), onto edges and in line with points. */
  from?: From[];
  /** Where a dragged point started: it stays in line with it. */
  start?: P2 | null;
  /** Shift or Alt, or smart snapping off: only the grid. */
  noSmart?: boolean;
  /** Round to the grid (the settings' step; under Alt to 0.01 mm). */
  grid: (x: number) => number;
  /** Alt is held: the grid is not used either. */
  free?: boolean;
};

const near = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y);

/** How near (screen pixels) the pointer must come: to a line's way, to an edge, and into line with a point. */
const WAY_PX = 9, EDGE_PX = 7, ALIGN_PX = 5;
/** And how near in angle to a line's way (5°). */
const WAY_ANGLE = Math.sin((5 * Math.PI) / 180);
/** Staying in line with where a drag started waits until it has gone this far the other way (pixels). */
const START_PX = 14;

/** A line the point could lie on. `o` with `u` place it; an edge ends at `L`; `ref` is the design's line behind it. */
type Way = { o: P2; u: P2; kind: LineKind; L?: number; ref?: Line; to?: P2 };

const X: P2 = { x: 1, y: 0 }, Y: P2 = { x: 0, y: 1 };
const D = Math.SQRT1_2;

/** Every way out of an end, the more telling first; ways that run together count once. */
function waysFrom(f: From, dirs: Dir[]): Way[] {
  const out: Way[] = [];
  const add = (u: P2, kind: LineKind, ref?: Line) => {
    if (!out.some((w) => Math.abs(cross(w.u, u)) < SAME_WAY)) out.push({ o: f.p, u, kind, ...(ref ? { ref } : {}) });
  };
  const square = (u: P2): P2 => ({ x: -u.y, y: u.x });
  for (const l of f.prev) add(square(unit(l)), 'square', l);
  add(X, 'level');
  add(Y, 'upright');
  for (const l of f.prev) add(unit(l), 'parallel', l);
  for (const d of dirs) add(d.u, 'parallel', d.ref);
  for (const d of dirs) add(square(d.u), 'square', d.ref);
  add({ x: D, y: D }, 'diagonal');
  add({ x: D, y: -D }, 'diagonal');
  return out;
}

const RANK: Record<LineKind, number> = { square: 0, level: 0, upright: 0, parallel: 0, diagonal: 0, edge: 1, align: 2 };

/** The point put on the nearest line, or where two of them meet; null when none is near. */
function onLines(raw: P2, c: SnapCtx): Snap | null {
  const k = c.mmPerPx;
  const along = (w: Way, p: P2) => (p.x - w.o.x) * w.u.x + (p.y - w.o.y) * w.u.y;
  const off = (w: Way, p: P2) => Math.abs(cross(w.u, { x: p.x - w.o.x, y: p.y - w.o.y }));
  const near2: { w: Way; d: number }[] = [];
  for (const f of c.from ?? []) {
    const r = near(raw, f.p);
    if (r < 1e-9) continue;
    for (const w of waysFrom(f, c.targets.dirs)) {
      const d = off(w, raw);
      if (d <= WAY_PX * k && d <= r * WAY_ANGLE) near2.push({ w, d });
    }
  }
  for (const ref of c.targets.lines) {
    const L = len(ref);
    if (L < 1e-6) continue;
    const w: Way = { o: ref.a, u: unit(ref), kind: 'edge', L, ref };
    const d = off(w, raw), s = along(w, raw);
    if (d <= EDGE_PX * k && s >= -1e-6 && s <= L + 1e-6) near2.push({ w, d });
  }
  const line = (to: P2, u: P2, tol = ALIGN_PX * k) => {
    const w: Way = { o: to, u, kind: 'align', to };
    const d = off(w, raw);
    if (d <= tol) near2.push({ w, d });
  };
  for (const q of c.targets.align) (line(q, X), line(q, Y));
  if (c.start) {
    if (Math.abs(raw.x - c.start.x) > START_PX * k) line(c.start, X, WAY_PX * k);
    if (Math.abs(raw.y - c.start.y) > START_PX * k) line(c.start, Y, WAY_PX * k);
  }
  if (!near2.length) return null;
  // the first of equals: a way out of the line before an edge, an edge before a mere line-up
  const one = near2.reduce((b, x) => (RANK[x.w.kind] < RANK[b.w.kind] || (RANK[x.w.kind] === RANK[b.w.kind] && x.d < b.d - 1e-9) ? x : b)).w;
  let two: { w: Way; p: P2; d: number } | null = null;
  for (const { w } of near2) {
    const den = cross(one.u, w.u);
    if (Math.abs(den) < 0.17) continue;
    const s = cross({ x: w.o.x - one.o.x, y: w.o.y - one.o.y }, w.u) / den;
    const p = { x: one.o.x + one.u.x * s, y: one.o.y + one.u.y * s };
    if ([one, w].some((v) => v.L !== undefined && (along(v, p) < -1e-6 || along(v, p) > v.L + 1e-6))) continue;
    // not back onto the end it is drawn from
    if (c.from?.some((f) => near(f.p, p) < 1e-6)) continue;
    const d = near(p, raw);
    if (d <= 12 * k && (!two || d < two.d - 1e-9)) two = { w, p, d };
  }
  let p: P2;
  if (two) p = two.p;
  else if (one.kind === 'align') p = one.u === Y ? { x: one.o.x, y: c.grid(raw.y) } : { x: c.grid(raw.x), y: one.o.y };
  else {
    // a whole length along the line, from where it starts
    let s = c.grid(along(one, raw));
    if (one.L !== undefined) s = Math.max(0, Math.min(one.L, s));
    p = { x: one.o.x + one.u.x * s, y: one.o.y + one.u.y * s };
  }
  const guides: SnapGuide[] = [];
  for (const w of two ? [one, two.w] : [one]) {
    if (w.ref) guides.push({ ...w.ref, ref: true });
    if (w.kind !== 'edge') guides.push({ a: w.o, b: p });
  }
  return { p, kind: one.kind, guides, ...(two && two.w.kind !== one.kind ? { also: two.w.kind } : {}) };
}

/** The point (an end, a middle, a centre, a crossing, a corner underneath) the pointer is on, or null. */
function onPoint(raw: P2, c: SnapCtx): Snap | null {
  if (c.first && c.canClose && near(raw, c.first.p) <= 12 * c.mmPerPx) return { p: { ...c.first.p }, kind: 'close', ptId: c.first.id };
  let best: Target | null = null, bd = 10 * c.mmPerPx;
  for (const e of c.targets.ends) {
    const d = near(raw, e);
    if (d <= bd) (best = e), (bd = d);
  }
  if (best) return { p: { x: best.x, y: best.y }, kind: 'end', ptId: best.id };
  const lists: [P2[], SnapKind][] = [
    [c.targets.mids, 'mid'],
    [c.targets.centres, 'centre'],
    [c.targets.crossings, 'cross'],
    [c.targets.body, 'body'],
  ];
  let hit: Snap | null = null, hd = 8 * c.mmPerPx;
  for (const [list, kind] of lists)
    for (const p of list) {
      const d = near(raw, p);
      if (d < hd) (hit = { p: { x: p.x, y: p.y }, kind }), (hd = d);
    }
  return hit;
}

export function snapPoint(raw: P2, c: SnapCtx): Snap {
  const hit = c.noSmart ? null : (onPoint(raw, c) ?? (c.from ? onLines(raw, c) : null));
  return hit ?? { p: { x: c.grid(raw.x), y: c.grid(raw.y) }, kind: c.free ? 'free' : 'grid' };
}

/**
 * Snap a selection being moved by (dx, dy): its middle onto a point; otherwise its sides and middle into line with
 * points, evenly spaced between outlines, or straight along from where it started; otherwise by whole grid steps.
 */
export function snapMove(box: Box, dx: number, dy: number, c: SnapCtx): { dx: number; dy: number; snap: Snap } {
  const mid = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  const at = (x: number, y: number): P2 => ({ x: mid.x + x, y: mid.y + y });
  if (!c.noSmart) {
    const pt = onPoint(at(dx, dy), c);
    if (pt) return { dx: pt.p.x - mid.x, dy: pt.p.y - mid.y, snap: pt };
    const k = c.mmPerPx;
    const ctx: SnapContext = { points: c.targets.align, boxes: c.targets.boxes, panel: box };
    const r = snapBox(ctx, { minX: box.minX + dx, maxX: box.maxX + dx, minY: box.minY + dy, maxY: box.maxY + dy }, ALIGN_PX * k);
    const has = (axis: 'x' | 'y') => r.guides.some((g) => (g.kind === 'align') === (axis === 'x' ? g.a.x === g.b.x : g.a.y === g.b.y) && (g.a.x === g.b.x || g.a.y === g.b.y));
    const keepX = !has('x') && Math.abs(dx) <= WAY_PX * k && Math.abs(dy) > START_PX * k;
    const keepY = !has('y') && Math.abs(dy) <= WAY_PX * k && Math.abs(dx) > START_PX * k;
    if (has('x') || has('y') || keepX || keepY) {
      const nx = has('x') ? dx + r.dx : keepX ? 0 : c.grid(dx), ny = has('y') ? dy + r.dy : keepY ? 0 : c.grid(dy);
      const guides: SnapGuide[] = r.guides.map((g) => ({ a: g.a, b: g.b }));
      if (keepX || keepY) guides.push({ a: mid, b: at(nx, ny) });
      return { dx: nx, dy: ny, snap: { p: at(nx, ny), kind: 'align', guides } };
    }
  }
  const nx = c.grid(dx), ny = c.grid(dy);
  return { dx: nx, dy: ny, snap: { p: at(nx, ny), kind: c.free ? 'free' : 'grid' } };
}
