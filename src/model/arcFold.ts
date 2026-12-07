// A crease along an arc (STANDARD_LIBRARY_PLAN.md L12), for the pillow pack (L13). Pure, no three.js.
//
// The model: a board that bends without stretching is a cylinder, straight rulings across it all parallel (here along
// the board's length, y) and any curve as its cross-section. A curved crease on it lies in one flat plane cutting the
// cylinder at a slant, and the flap beyond the crease is the mirror image, in that plane, of the board carried straight
// on: a mirror keeps every length, so the flat pattern is unchanged by folding. One number drives the fold, the plane's
// slope `a` against the board's thickness direction: the plane is y ± a·z = the end's line, so at each point across
// the board its bulge is the crease's depth there divided by `a`. Flat is `a` very large; closed is `a = 1`, the flap
// square to the pack's length, each flap reaching exactly to the other board's crease.
//
// The cross-section exists only while the crease's steepest slope against the board's side is no more than `a`: to
// close, a circular arc may be no deeper than (√2 − 1)/2 ≈ 0.207 of the board's width (`sagLimit`).
//
// Coordinates: the flat board's u runs across it from −width/2 to width/2 (its middle at 0), y along it; the bowed
// board's X across, Y along (Y = y: rulings are straight), Z its bulge. The board is the mid-surface; its thickness is
// drawn on it, not solved.

export type P2 = { x: number; y: number };
export type P3 = { x: number; y: number; z: number };

/** The deepest circular arc across a board `width` wide that still closes (`a = 1`): (√2 − 1)/2 of the width. */
export const sagLimit = (width: number) => ((Math.SQRT2 - 1) / 2) * width;

/** A circular arc's depth into the board at `u` across (0 at the board's sides, `sag` at its middle). */
export function arcDepth(width: number, sag: number, u: number): number {
  if (sag <= 0) return 0;
  const h = width / 2;
  const R = (h * h + sag * sag) / (2 * sag);
  const v = Math.min(Math.abs(u), h);
  return Math.sqrt(R * R - v * v) - (R - sag);
}

/** Its slope: d(depth)/du. */
function arcSlope(width: number, sag: number, u: number): number {
  if (sag <= 0) return 0;
  const h = width / 2;
  const R = (h * h + sag * sag) / (2 * sag);
  const v = Math.max(-h, Math.min(h, u));
  return -v / Math.sqrt(R * R - v * v);
}

/** Can a board `width` wide with an arc `sag` deep take the slope `a` (the crease never steeper than `a`)? */
export function fits(width: number, sag: number, a: number): boolean {
  return Math.abs(arcSlope(width, sag, width / 2)) <= a + 1e-9;
}

const STEPS = 2000;

/** X across of the point `u` across the flat board, its middle at 0: ∫ √(1 − (depth′/a)²). */
function across(width: number, sag: number, a: number, u: number): number {
  const n = Math.max(8, Math.ceil((STEPS * Math.abs(u)) / Math.max(width, 1e-9)) * 2);
  const f = (v: number) => {
    const s = arcSlope(width, sag, v) / a;
    return Math.sqrt(Math.max(0, 1 - s * s));
  };
  // Simpson's rule from 0 to u
  const hh = u / n;
  let sum = f(0) + f(u);
  for (let i = 1; i < n; i++) sum += (i % 2 ? 4 : 2) * f(i * hh);
  return (sum * hh) / 3;
}

/**
 * The bowed cross-section of a board `width` wide with an arc crease `sag` deep at slope `a`: `n + 1` points from one
 * side to the other (X across, Z bulge), and its width across. Throws when the crease is too steep for `a`.
 */
export function crossSection(width: number, sag: number, a: number, n = 32): { pts: { x: number; z: number }[]; across: number } {
  if (!fits(width, sag, a)) throw new Error(`an arc ${sag} deep across ${width} is too steep for a = ${a}`);
  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = -width / 2 + (width * i) / n;
    pts.push({ x: across(width, sag, a, u), z: arcDepth(width, sag, u) / a });
  }
  return { pts, across: pts[n].x - pts[0].x };
}

/**
 * A board with an arc crease at each end, mirror images of each other at the two ends of the same rulings: `width`
 * across, the creases' ends at y = `y0` and y = `y1` (y0 < y1), each `sag` deep into the board. Its flaps are the lens
 * shapes beyond the creases: out to y0 − depth and y1 + depth.
 */
export type ArcBoard = { width: number; sag: number; y0: number; y1: number };

/** The crease's line at the board's `y0` end (towards y1 by its depth) and at its `y1` end. */
export const creaseAt = (b: ArcBoard, u: number, end: 0 | 1) => (end === 0 ? b.y0 + arcDepth(b.width, b.sag, u) : b.y1 - arcDepth(b.width, b.sag, u));

/**
 * A point of the flat board (its middle across at u = 0), or of a flap beyond one of its creases, in the bowed pose at
 * slope `a`: on the cylinder between the creases, mirrored in the crease's plane beyond one. The board bulges towards
 * +Z; a pack's other board is this one turned over (Z negated).
 */
export function bowPoint(b: ArcBoard, p: P2, a: number): P3 {
  const u = Math.max(-b.width / 2, Math.min(b.width / 2, p.x));
  const X = across(b.width, b.sag, a, u);
  const Z = arcDepth(b.width, b.sag, u) / a;
  const q: P3 = { x: X, y: p.y, z: Z };
  // the plane through the crease at each end: y − a·z = y0 (end 0), y + a·z = y1 (end 1); beyond it, the mirror image
  const mirror = (ny: number, c: number): P3 => {
    const k = Math.hypot(1, a);
    const n = { y: ny / k, z: a / k };
    const dist = q.y * n.y + q.z * n.z - c / k;
    return { x: q.x, y: q.y - 2 * dist * n.y, z: q.z - 2 * dist * n.z };
  };
  if (p.y < creaseAt(b, u, 0)) return mirror(-1, -b.y0); // −y + a·z = −y0
  if (p.y > creaseAt(b, u, 1)) return mirror(1, b.y1); // y + a·z = y1
  return q;
}

/** The closed pack (`a = 1`) a blank `width` wide with arcs `sag` deep makes: its width across and its thickness (twice the depth). */
export function closedSize(width: number, sag: number): { across: number; thick: number } {
  return { across: crossSection(width, sag, 1, 2).across, thick: 2 * sag };
}

/** The blank for a closed pack `across` wide and `thick` thick: the blank's width and the crease's depth; null past the limit. */
export function blankFor(across: number, thick: number): { width: number; sag: number } | null {
  const sag = thick / 2;
  // the narrowest blank that takes this depth closed is sag / 0.207…; across grows with the width
  let lo = sag / ((Math.SQRT2 - 1) / 2), hi = across + 4 * thick + 10;
  if (closedSize(lo, sag).across > across + 1e-9) return null;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (closedSize(mid, sag).across < across) lo = mid;
    else hi = mid;
  }
  return { width: (lo + hi) / 2, sag };
}
