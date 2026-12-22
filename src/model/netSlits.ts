/**
 * Cuts inside a flat net. A net's outline is the union of its boards, so where two of them lie edge to edge without
 * being folded together (a notch's face unfolded into the empty corner of the L-shaped face beside it) the union
 * swallows the edge they share: with no line there the two stay one piece of card and the net cannot be folded.
 * This finds those stretches, each once, to be cut as a line.
 */
import type { P2 } from './types';
import { pointInPolygon } from '../geom/vec';

export type NetPart = { panel: string; ring: P2[]; /** a flap (or rim) of the panel, not the panel itself */ add?: boolean };
/** A line the net folds on: between two boards, or (with no `b`) between a board and its own flap. */
export type NetHinge = { a: string; b?: string; p: P2; q: P2 };
export type Slit = { a: P2; b: P2; panel: string };

const EPS = 0.01;
const box = (r: P2[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of r) (x0 = Math.min(x0, p.x)), (y0 = Math.min(y0, p.y)), (x1 = Math.max(x1, p.x)), (y1 = Math.max(y1, p.y));
  return { x0, y0, x1, y1 };
};

/** `near`: how far a crease may shift two boards (about its strip's width); a shared stretch shorter than `min` is a corner, not an edge. */
export function netSlits(parts: NetPart[], hinges: NetHinge[], near: number, min: number): Slit[] {
  const boxes = parts.map((p) => box(p.ring));
  const out: (Slit & { ux: number; uy: number })[] = [];
  const short: typeof out = [];
  /** The part of a line (o, u) that a parallel segment within `near` of it covers, or null. */
  const along = (o: P2, ux: number, uy: number, p: P2, q: P2): [number, number] | null => {
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    if (Math.abs(((q.x - p.x) * uy - (q.y - p.y) * ux) / l) > 1e-3) return null;
    if (Math.abs((p.x - o.x) * uy - (p.y - o.y) * ux) > near) return null;
    const s = (p.x - o.x) * ux + (p.y - o.y) * uy, t = (q.x - o.x) * ux + (q.y - o.y) * uy;
    return [Math.min(s, t), Math.max(s, t)];
  };
  for (let i = 0; i < parts.length; i++) {
    const A = parts[i];
    // the parts whose boxes meet this one's
    const by = parts.flatMap((B, j) => {
      const p = boxes[i], q = boxes[j];
      // a panel's own flaps are laid together on purpose (a rim and its liner)
      if (B.panel === A.panel || p.x0 > q.x1 + EPS || p.x1 < q.x0 - EPS || p.y0 > q.y1 + EPS || p.y1 < q.y0 - EPS) return [];
      // one line for each pair, on the edge of the board that stays whole: a face before a flap, else the first
      return (!!A.add !== !!B.add ? A.add : j < i) ? [] : [j];
    });
    if (!by.length) continue;
    let turn = 0;
    A.ring.forEach((p, k) => (turn += p.x * A.ring[(k + 1) % A.ring.length].y - A.ring[(k + 1) % A.ring.length].x * p.y));
    const sg = turn >= 0 ? 1 : -1;
    for (let k = 0; k < A.ring.length; k++) {
      const a = A.ring[k], b = A.ring[(k + 1) % A.ring.length];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < min) continue;
      const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
      // outward: to the right of a counter-clockwise edge
      const o = { x: a.x + sg * uy * EPS, y: a.y - sg * ux * EPS };
      let runs: [number, number][] = [];
      for (const j of by) {
        const B = parts[j], bb = boxes[j];
        if (Math.min(a.x, b.x) > bb.x1 + EPS || Math.max(a.x, b.x) < bb.x0 - EPS || Math.min(a.y, b.y) > bb.y1 + EPS || Math.max(a.y, b.y) < bb.y0 - EPS) continue;
        const cuts = [0, L];
        for (let m = 0; m < B.ring.length; m++) {
          const c = B.ring[m], e = B.ring[(m + 1) % B.ring.length];
          const sc = (c.x - o.x) * uy - (c.y - o.y) * ux, se = (e.x - o.x) * uy - (e.y - o.y) * ux;
          if (sc > 0 === se > 0) continue;
          const f = sc / (sc - se);
          cuts.push(Math.max(0, Math.min(L, (c.x + (e.x - c.x) * f - o.x) * ux + (c.y + (e.y - c.y) * f - o.y) * uy)));
        }
        cuts.sort((x, y) => x - y);
        for (let m = 0; m + 1 < cuts.length; m++) {
          const s = (cuts[m] + cuts[m + 1]) / 2;
          if (cuts[m + 1] - cuts[m] > 1e-6 && pointInPolygon({ x: o.x + ux * s, y: o.y + uy * s }, B.ring)) runs.push([cuts[m], cuts[m + 1]]);
        }
      }
      if (!runs.length) continue;
      runs.sort((x, y) => x[0] - y[0]);
      runs = runs.reduce<[number, number][]>((r, x) => {
        const l = r[r.length - 1];
        if (l && x[0] <= l[1] + 2 * EPS) l[1] = Math.max(l[1], x[1]);
        else r.push([x[0], x[1]]);
        return r;
      }, []);
      const drop = (r: [number, number]) => (runs = runs.flatMap(([s, t]) => (r[1] <= s || r[0] >= t ? [[s, t]] : [[s, r[0]], [r[1], t]].filter(([x, y]) => y - x > 0)) as [number, number][]));
      // where this board folds there, and where the other board's edge is cut already
      for (const h of hinges) if (h.a === A.panel || h.b === A.panel) { const r = along(a, ux, uy, h.p, h.q); if (r) drop([r[0] - near, r[1] + near]); }
      for (const s of out) { const r = along(a, ux, uy, s.a, s.b); if (r) drop(r); }
      // a fold's crease lies up to `near` past the end of the edge beside it: the cut runs on to it, or the bit of board
      // between the two would hold the fold there (the owner, 22 December 2026)
      const beyond = (s: number, way: 1 | -1): number => {
        let best = Infinity;
        for (const h of hinges) {
          const sp = (h.p.x - a.x) * uy - (h.p.y - a.y) * ux, sq = (h.q.x - a.x) * uy - (h.q.y - a.y) * ux;
          // it must cross the cut's line, end on it, or end a crease's offset from it (where two folds meet at a corner)
          if (Math.abs(sp - sq) < 1e-6 || Math.min(sp, sq) > near / 4 || Math.max(sp, sq) < -near / 4) continue;
          const f = sp / (sp - sq);
          const d = way * ((h.p.x + (h.q.x - h.p.x) * f - a.x) * ux + (h.p.y + (h.q.y - h.p.y) * f - a.y) * uy - s);
          if (d > -1e-6 && d < best) best = Math.max(0, d);
        }
        return best <= near ? s + way * best : s;
      };
      const at = (s: number): P2 => ({ x: a.x + ux * s, y: a.y + uy * s });
      for (const [s0, t0] of runs) {
        if (t0 - s0 < min) {
          if (t0 - s0 > 5 * EPS) short.push({ a: at(s0), b: at(t0), panel: A.panel, ux, uy });
          continue;
        }
        const s = beyond(s0, -1), t = beyond(t0, 1);
        out.push({ a: at(s), b: at(t), panel: A.panel, ux, uy });
      }
    }
  }
  // a corner's short stretch that carries on from the end of a cut is cut with it: left, it would hold the two together there
  const meet = (p: P2, q: P2) => Math.hypot(p.x - q.x, p.y - q.y) <= 3 * EPS;
  for (const s of short) if (out.some((c) => [c.a, c.b].some((q) => meet(q, s.a) || meet(q, s.b)))) out.push(s);
  return out.map(({ a, b, panel }) => ({ a, b, panel }));
}
