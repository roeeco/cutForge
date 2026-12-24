/**
 * Smart duplicate in the sketch view (the owner, 22 December 2026), as for shapes (sculpt/repeat.ts): duplicate, move,
 * turn or resize the copy while it stays selected, and duplicating again repeats the step from the first to the copy. A
 * sketch copy starts beside its original, not on it (outlines that touch are joined), so the step holds that too: what is
 * seen between the two is what is repeated.
 */
import type { P2 } from '../model/types';
import { bounds, chains, holdsCopy, type Sketch, type SkSel } from './model';
import { transform, type Affine } from './ops';
import { clipSketch, copySel, pasteClip, pasteOffset, reach, type Box2, type Clip } from './select';

/** The last duplicate: what was copied, the copy's points in the same order, where it was put, and every point there was. */
export type SkCopy = { from: Clip; pts: string[]; segs: string[]; at: P2; known: string[]; again?: true };

/** An outline's places to compare: its points, the tops of its arcs and its curves' handles. */
function marks(sk: Sketch, pts: string[], segs: string[]): (P2 | null)[] {
  const out: (P2 | null)[] = pts.map((id) => sk.pts[id] ?? null);
  for (const g of segs) {
    const s = sk.segs[g], a = s && sk.pts[s.a], b = s && sk.pts[s.b];
    if (!a || !b) out.push(null);
    else if (s.k === 'arc') out.push({ x: (a.x + b.x) / 2 - ((b.y - a.y) * s.bulge) / 2, y: (a.y + b.y) / 2 + ((b.x - a.x) * s.bulge) / 2 });
    else if (s.k === 'bez') out.push({ x: a.x + s.ha.x, y: a.y + s.ha.y }, { x: b.x + s.hb.x, y: b.y + s.hb.y });
  }
  return out;
}

/** The map that carries `a` onto `b`: a move, turn and even scale where that is enough, else a stretch; null when neither fits. */
function fit(a: P2[], b: P2[]): Affine | null {
  const n = a.length;
  const mean = (p: P2[]) => ({ x: p.reduce((s, q) => s + q.x, 0) / n, y: p.reduce((s, q) => s + q.y, 0) / n });
  const A = mean(a), B = mean(b);
  let xx = 0, xy = 0, yy = 0, ux = 0, uy = 0, vx = 0, vy = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i].x - A.x, y = a[i].y - A.y, u = b[i].x - B.x, v = b[i].y - B.y;
    (xx += x * x), (xy += x * y), (yy += y * y), (ux += u * x), (uy += u * y), (vx += v * x), (vy += v * y);
  }
  const map = (m: [number, number, number, number]): Affine => [...m, B.x - m[0] * A.x - m[2] * A.y, B.y - m[1] * A.x - m[3] * A.y];
  const fits = (M: Affine) => a.every((p, i) => Math.hypot(M[0] * p.x + M[2] * p.y + M[4] - b[i].x, M[1] * p.x + M[3] * p.y + M[5] - b[i].y) < 1e-4);
  const r2 = xx + yy;
  if (r2 < 1e-12) return map([1, 0, 0, 1]);
  const c = (ux + vy) / r2, s = (vx - uy) / r2;
  const even = map([c, s, -s, c]);
  if (fits(even)) return even;
  const det = xx * yy - xy * xy;
  if (det < 1e-9 * r2 * r2) return null;
  const any = map([(ux * yy - uy * xy) / det, (vx * yy - vy * xy) / det, (uy * xx - ux * xy) / det, (vy * xx - vx * xy) / det]);
  return fits(any) ? any : null;
}

/** The box an outline fills, its curves followed. */
function boxOf(sk: Sketch, pts: string[]): Box2 | null {
  const mine = new Set(pts), ps: P2[] = pts.flatMap((id) => (sk.pts[id] ? [sk.pts[id]] : []));
  for (const c of chains(sk, { cons: true })) if (c.pts.every((id) => mine.has(id))) ps.push(...reach(sk, c));
  if (!ps.length) return bounds(sk, pts);
  return { min: { x: Math.min(...ps.map((p) => p.x)), y: Math.min(...ps.map((p) => p.y)) }, max: { x: Math.max(...ps.map((p) => p.x)), y: Math.max(...ps.map((p) => p.y)) } };
}

/** The copy with every point it has now: stretching an arc makes curves with points the selection does not hold. */
function whole(sk: Sketch, c: SkCopy): SkSel {
  const known = new Set(c.known), pts = Object.keys(sk.pts).filter((id) => !known.has(id)), mine = new Set(pts);
  return { pts, segs: sk.order.filter((g) => mine.has(sk.segs[g].a) && mine.has(sk.segs[g].b)) };
}

/** What was done from the original to the copy as it is now. */
function stepOf(sk: Sketch, c: SkCopy): Affine {
  const src = clipSketch(c.from), ids = Object.keys(c.from.pts);
  const a = marks(src, ids, src.order), b = marks(sk, c.pts, c.segs);
  const same = a.length === b.length && c.from.segs.every((s, i) => sk.segs[c.segs[i]]?.k === s.k) && b.every((p) => p);
  const M = same ? fit(a as P2[], b as P2[]) : null;
  if (M) return M;
  // a round outline stretched has other curves now, and one with a point pulled fits no map: its box tells the rest
  const p = boxOf(src, ids), q = boxOf(sk, whole(sk, c).pts);
  if (!p || !q) return [1, 0, 0, 1, c.at.x, c.at.y];
  const k = (lo: 'x' | 'y') => (!same && p.max[lo] - p.min[lo] > 1e-6 ? (q.max[lo] - q.min[lo]) / (p.max[lo] - p.min[lo]) : 1);
  const kx = k('x'), ky = k('y');
  return [kx, 0, 0, ky, (q.min.x + q.max.x) / 2 - (kx * (p.min.x + p.max.x)) / 2, (q.min.y + q.max.y) / 2 - (ky * (p.min.y + p.max.y)) / 2];
}

/** Has the copy been moved, turned or resized since it was made (or was it itself made by repeating)? */
export function copyReady(sk: Sketch, c: SkCopy): boolean {
  if (c.again) return true;
  const M = stepOf(sk, c);
  return [1, 0, 0, 1, c.at.x, c.at.y].some((v, i) => Math.abs(M[i] - v) > 1e-5);
}

/** Duplicate the selection: a copy beside it, or, for a copy that was changed, one more with the same change. */
export function smartDuplicate(sk: Sketch, sel: SkSel, last: SkCopy | null | undefined): { sel: SkSel; copy: SkCopy } | null {
  const held = !!last && holdsCopy(sk, sel, last);
  const from = copySel(sk, held ? whole(sk, last!) : sel);
  if (!from) return null;
  const known = Object.keys(sk.pts);
  const again = held && copyReady(sk, last!);
  const M = again ? stepOf(sk, last!) : null;
  const at = M ? { x: 0, y: 0 } : pasteOffset(sk, from);
  const made = pasteClip(sk, from, at);
  if (M) transform(sk, made, M);
  // a stretch turns arcs into curves with points of their own
  const was = new Set(known), pts = Object.keys(sk.pts).filter((id) => !was.has(id)), mine = new Set(pts);
  const segs = M ? sk.order.filter((g) => mine.has(sk.segs[g].a) && mine.has(sk.segs[g].b)) : made.segs;
  // measured from the copy as it is to the new one, so the step stays the same however often it is repeated
  return { sel: { pts: [...made.pts, ...pts.filter((id) => !made.pts.includes(id))], segs }, copy: { from, pts: made.pts, segs: made.segs, at, known, ...(again ? { again: true as const } : {}) } };
}
