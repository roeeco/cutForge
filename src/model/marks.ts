// Where a printed sheet's registration marks stand (cut and print): shared by the files (src/export/prints.ts) and
// *Fill the sheet*, which leaves them their places (NESTING_PLAN.md N4).
import type { P2 } from './types';
import { pointInPolygon } from '../geom/vec';

/** A mark's ring radius and arm length from its centre (mm). */
export const MARK_R = 4, MARK_ARM = 7;
/** How clear of every piece a mark stands, and how far in from the sheet's edge its centre is at least (mm). */
const MARK_CLEAR = MARK_ARM + 3, STEP = 2;
export const MARK_INSET = MARK_ARM + 1;

/**
 * The places of a sheet's three marks, sheet mm, y up, clear of the outlines `polys`: the free ones nearest the sheet's
 * top-left, top-right and bottom-left corners, and `null` for one the sheet has no free place for.
 */
export function markPlaces(polys: P2[][], w: number, h: number, inset = MARK_INSET): (P2 | null)[] {
  const boxes = polys.map((q) => ({ x0: Math.min(...q.map((p) => p.x)) - MARK_CLEAR, y0: Math.min(...q.map((p) => p.y)) - MARK_CLEAR, x1: Math.max(...q.map((p) => p.x)) + MARK_CLEAR, y1: Math.max(...q.map((p) => p.y)) + MARK_CLEAR }));
  const free = (m: P2) =>
    polys.every((q, i) => {
      const b = boxes[i];
      if (m.x < b.x0 || m.x > b.x1 || m.y < b.y0 || m.y > b.y1) return true;
      if (pointInPolygon(m, q)) return false;
      return q.every((a, k) => distToSeg(m, a, q[(k + 1) % q.length]) >= MARK_CLEAR);
    });
  const cands: P2[] = [];
  for (let x = inset; x <= w - inset + 1e-9; x += STEP) for (let y = inset; y <= h - inset + 1e-9; y += STEP) cands.push({ x, y });
  // the places in order of their distance from the corner, nearest first
  const near = (corner: P2) => [...cands].sort((a, b) => Math.hypot(a.x - corner.x, a.y - corner.y) - Math.hypot(b.x - corner.x, b.y - corner.y)).find(free) ?? null;
  return [near({ x: 0, y: h }), near({ x: w, y: h }), near({ x: 0, y: 0 })];
}

/** Room held for the marks in a sheet's corners: a square round each one's centre, that far from it and as much clear again. */
export function markCorners(w: number, h: number, gap: number): { x: number; y: number; side: number }[] {
  // (the places are looked for in steps, so a mark can stand up to one from its corner)
  const half = Math.max(1, MARK_CLEAR + STEP * Math.SQRT2 - gap);
  return [{ x: MARK_INSET, y: h - MARK_INSET }, { x: w - MARK_INSET, y: h - MARK_INSET }, { x: MARK_INSET, y: MARK_INSET }].map((c) => ({ x: c.x - half, y: c.y - half, side: 2 * half }));
}

/** Do the marks have free places, far enough apart to line a cutter up by (half the sheet each way)? */
export function marksFit(polys: P2[][], w: number, h: number): boolean {
  const [a, b, c] = markPlaces(polys, w, h);
  return !!a && !!b && !!c && b.x - a.x >= w / 2 && a.y - c.y >= h / 2;
}

function distToSeg(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
