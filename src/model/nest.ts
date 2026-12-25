// Nesting by true shape (milestone 69, PACKAGING_PLAN.md §9.2; NESTING_PLAN.md N1).
//
// A sheet inside its margin is a grid of cells, counted from its top-left
// corner. Each piece becomes the cells its outline touches; a piece laid down
// takes those cells and every cell nearer to them than the part spacing. Pieces
// are tried at 0° and 180°, and at 90° and 270° when the material has no grain
// or the student allowed turning, in a few orders and by a few rules, and the
// best layout is kept. Then each piece slides up and left by its exact outline
// until the spacing is what was asked: the cells alone leave up to two more.
//
// Pieces are never mirrored to fit: scores and engraving belong to one face. A
// piece the file cuts mirrored (kiss scores, `PieceCopy.mirror`) is laid on two
// grids at once, as the plan draws it and as the file cuts it, and goes only
// where it is clear in both: neither has it on another piece.
//
// The layout is not saved: the cut plan and the files work it out (`layoutOf` in
// layout.ts). What is saved, a student's own moves and the pieces beside them,
// is laid around.
import type { Design, P2, SheetPlacement } from './types';
import type { Contour } from '../geom/types';
import { applyX, contourArea, flattenContour, segDistPoint } from '../geom/vec';
import { profileOf } from './materials';
import { largestFree, leftOn, sizeIn } from './leftovers';
import { leftoversFor, sheetAt } from './sheets';
import { nestHolds, pack, pieceCopies, placementXform, type PieceCopy } from './pack';

type Rot = 0 | 90 | 180 | 270;
/** Runs of cells: row, first column, last column (and the layer, where a sheet has two). */
type Runs = [number, number, number, number?][];
/** A piece at one turn: its outlines (x right, y down, its box's top-left at 0, 0) as drawn and, where a sheet has a piece cut mirrored, as cut; its size, its cells and the cells it keeps others off. */
type Shape = { key: string; ways: P2[][][]; w: number; h: number; runs: Runs; grown: Runs };
/** A piece laid down: its box's top-left corner inside the margin (mm from the left, from the top). */
type Put = { c: PieceCopy; rot: Rot; shape: Shape; sheet: number; u: number; v: number };
type How = 'high' | 'top' | 'narrow';

/** The cell size (mm) for a sheet: about 400 000 cells, never finer than 1 mm. */
export function cellSize(W: number, H: number): number {
  return Math.max(1, Math.ceil(Math.sqrt((W * H) / 400_000) * 2) / 2);
}

const EPS = 1e-7;

/** A piece's outlines turned to `rot`, y down from its box's top-left corner; both ways up for a piece cut mirrored. */
export const ringsOf = (c: PieceCopy, rot: Rot): P2[][] => (c.mirror ? waysOf(c, rot).flat() : waysOf(c, rot)[0]);

/** The same as the plan draws them, and as the file cuts them. */
function waysOf(c: PieceCopy, rot: Rot): [P2[][], P2[][]] {
  const xf = placementXform({ sheet: 0, x: 0, y: 0, rot, manual: false }, c.h, c.w);
  const h = rot === 90 || rot === 270 ? c.w : c.h;
  const outers = c.contours.filter((t) => t.role === 'outer').map((t) => flattenContour(t.contour as Contour, 0.1));
  const lay = (q: P2) => {
    const p = applyX(xf, q);
    return { x: p.x, y: h - p.y };
  };
  const drawn = outers.map((r) => r.map(lay));
  return [drawn, c.mirror ? outers.map((r) => r.map((q) => lay({ x: c.w - q.x, y: q.y }))) : drawn];
}

/** Is a piece cut another shape than it is drawn: mirrored, and not the same mirrored in its box? */
function cutOther(c: PieceCopy): boolean {
  if (!c.mirror) return false;
  const [drawn, cut] = waysOf(c, 0).map((rings) =>
    rings
      .flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]].map((q) => `${Math.round(q.x * 100)},${Math.round(q.y * 100)}`).sort().join(' ')))
      .sort()
      .join(';'));
  return drawn !== cut;
}

/** The cells outlines touch, however little (each ring filled by itself). */
export function cellsOf(rings: P2[][], s: number): Runs {
  const rows = new Map<number, [number, number][]>();
  const add = (j: number, a: number, b: number) => {
    if (b < a) return;
    const r = rows.get(j);
    if (r) r.push([a, b]);
    else rows.set(j, [[a, b]]);
  };
  for (const pts of rings) {
    const cross = new Map<number, number[]>();
    for (let n = 0; n < pts.length; n++) {
      const a = pts[n], b = pts[(n + 1) % pts.length];
      const [lo, hi] = a.y <= b.y ? [a, b] : [b, a];
      // (0 for a level edge too: it runs through one row, from end to end)
      const slope = hi.y - lo.y > 1e-9 ? (hi.x - lo.x) / (hi.y - lo.y) : 0;
      for (let j = Math.floor(lo.y / s + EPS); j <= Math.floor(hi.y / s - EPS); j++) {
        // the cells of this row the edge passes through
        const y0 = Math.max(lo.y, j * s), y1 = Math.min(hi.y, (j + 1) * s);
        const x0 = lo.x + (y0 - lo.y) * slope, x1 = slope || lo.x === hi.x ? lo.x + (y1 - lo.y) * slope : hi.x;
        add(j, Math.floor(Math.min(x0, x1) / s + EPS), Math.floor(Math.max(x0, x1) / s - EPS));
        const mid = (j + 0.5) * s;
        if (lo.y <= mid && hi.y > mid) {
          const x = lo.x + (mid - lo.y) * slope;
          const xs = cross.get(j);
          if (xs) xs.push(x);
          else cross.set(j, [x]);
        }
      }
    }
    // the cells whose centre is inside
    for (const [j, xs] of cross) {
      xs.sort((p, q) => p - q);
      for (let n = 0; n + 1 < xs.length; n += 2) add(j, Math.ceil(xs[n] / s - 0.5), Math.floor(xs[n + 1] / s - 0.5));
    }
  }
  return joined(rows);
}

/** Each row's runs in order, those that touch made one. */
function joined(rows: Map<number, [number, number][]>): Runs {
  const out: Runs = [];
  for (const [j, iv] of rows) {
    iv.sort((p, q) => p[0] - q[0]);
    let [a, b] = iv[0];
    for (const [x, y] of iv) {
      if (x > b + 1) {
        out.push([j, a, b]);
        [a, b] = [x, y];
      } else b = Math.max(b, y);
    }
    out.push([j, a, b]);
  }
  return out;
}

/** The cells any point of which may be nearer than `gap` to these cells, themselves among them. */
export function grow(runs: Runs, s: number, gap: number): Runs {
  // for each row away, how many columns away is still too near
  const reach: number[] = [];
  for (let dj = 0; dj === 0 || (dj - 1) * s < gap - EPS; dj++) {
    const dy = Math.max(0, dj - 1) * s;
    const dx = Math.sqrt(Math.max(0, gap * gap - dy * dy));
    reach.push(gap > EPS ? Math.ceil(dx / s - EPS) : 0);
  }
  const rows = new Map<number, [number, number][]>();
  for (const [j, a, b] of runs)
    for (let dj = 1 - reach.length; dj < reach.length; dj++) {
      const k = reach[Math.abs(dj)], r = rows.get(j + dj);
      if (r) r.push([a - k, b + k]);
      else rows.set(j + dj, [[a - k, b + k]]);
    }
  return joined(rows);
}

/** One sheet's cells: from each, how many free ones follow to the right, or (below 0) how many taken ones. */
class Grid {
  run: Int32Array;
  /** Each row's longest free stretch. */
  most: Int32Array;
  constructor(
    public nx: number,
    public ny: number,
    /** Two: as drawn and as cut, one below the other. */
    public layers = 1,
  ) {
    this.run = new Int32Array(nx * ny * layers);
    this.most = new Int32Array(ny * layers).fill(nx);
    for (let j = 0; j < ny * layers; j++) for (let i = 0; i < nx; i++) this.run[j * nx + i] = nx - i;
  }
  /** Is some row without a free stretch as long as the piece needs there, its box's top cell in row `oy`? */
  full(runs: Runs, oy: number): boolean {
    for (const [j, a, b, l = 0] of runs) {
      const y = oy + j;
      // one less than its length: its last cell may hang over the sheet's edge
      if (y < this.ny && this.most[l * this.ny + y] < b - a) return true;
    }
    return false;
  }
  /** 0 when the piece fits with its box's cell at (ox, oy); else the next column worth trying. */
  test(runs: Runs, ox: number, oy: number): number {
    for (const [j, a, b, l = 0] of runs) {
      const y = oy + j;
      if (y >= this.ny) continue;
      const from = ox + a, to = Math.min(this.nx - 1, ox + b);
      if (from > to) continue;
      const row = (l * this.ny + y) * this.nx, r = this.run[row + from];
      // past the taken cells in the way
      if (r < 0) return ox - r;
      if (r < to - from + 1) return ox + r - this.run[row + from + r];
    }
    return 0;
  }
  put(grown: Runs, ox: number, oy: number) {
    const rows = new Set<number>();
    for (const [j, a, b, l = 0] of grown) {
      const y = oy + j, k = l * this.ny + y, from = Math.max(0, ox + a), to = Math.min(this.nx - 1, ox + b);
      if (y < 0 || y >= this.ny || from > to) continue;
      this.run.fill(-1, k * this.nx + from, k * this.nx + to + 1);
      rows.add(k);
    }
    for (const y of rows) {
      const row = y * this.nx;
      let r = 0, most = 0;
      for (let i = this.nx - 1; i >= 0; i--) {
        r = this.run[row + i] < 0 ? Math.min(r, 0) - 1 : Math.max(r, 0) + 1;
        this.run[row + i] = r;
        if (r > most) most = r;
      }
      this.most[y] = most;
    }
  }
  /** Its cells as `largestFree` reads them: free where every layer is. */
  free(): Int32Array {
    if (this.layers === 1) return this.run;
    const n = this.nx * this.ny, out = new Int32Array(n);
    for (let j = 0; j < this.ny; j++)
      for (let i = this.nx - 1, r = 0; i >= 0; i--) {
        const k = j * this.nx + i;
        r = this.run[k] < 0 || this.run[n + k] < 0 ? Math.min(r, 0) - 1 : Math.max(r, 0) + 1;
        out[k] = r;
      }
    return out;
  }
}

/** How much less of the last sheet (mm of its height) a nested layout must take to be worth more than the boxes' tidy rows. */
const WORTH = 5;

/**
 * Lay every piece copy by its true shape. Placements that hold (`nestHolds`: a student's own moves, and the pieces kept
 * where they lay beside them) stay. Never takes more board than the bounding-box packer: where nesting saves no sheet and
 * leaves no more of the last one, the packer's layout is returned, whose rows are easier to read.
 */
export function nest(d: Design, copies = pieceCopies(d)): Record<string, SheetPlacement> {
  const boxes = pack(d, copies);
  const out: Record<string, SheetPlacement> = {};
  for (const id of new Set(copies.map((c) => c.mat))) {
    const mine = copies.filter((c) => c.mat === id);
    const matId = id === d.material.id ? undefined : id;
    const kept = (c: PieceCopy) => {
      const p = d.placements[c.key];
      return p?.manual && (p.mat ?? d.material.id) === c.mat && nestHolds(p, c) ? p : undefined;
    };
    const free = mine.filter((c) => !kept(c)).length;
    let best = boxes;
    // one piece alone lies as it is drawn
    if (free && mine.length > 1) {
      const nested = nestOne(d, mine, matId, kept);
      const a = extent(d, mine, nested, matId), b = extent(d, mine, boxes, matId);
      // as far down the last sheet, but with fewer pieces on it: more of it is left in one part
      const fuller = a.used < b.used + 1e-6 && a.last < 0.9 * b.last;
      // first the largest rectangle left to keep, then how far down it reaches
      const more = a.sheets === b.sheets ? a.left() - b.left() : 0, some = WORTH * profileOf(d, matId).sheetW;
      if (a.sheets < b.sheets || (a.sheets === b.sheets && (more > some || (more > -some && (a.used < b.used - WORTH || (a.sheets > 1 && fuller)))))) best = nested;
    }
    for (const c of mine) out[c.key] = best[c.key];
  }
  return out;
}

/** The copies on the same sheet nearer to copy `key` than the part spacing, or on it, by their outlines as drawn and as cut. */
export function tooNear(d: Design, copies: PieceCopy[], placements: Record<string, SheetPlacement>, key: string): string[] {
  const gap = d.sheetSpacing - 1e-3;
  const at = (c: PieceCopy) => {
    const p = placements[c.key], turned = p.rot === 90 || p.rot === 270, w = turned ? c.h : c.w, h = turned ? c.w : c.h;
    return { sheet: `${p.mat ?? ''}#${p.sheet}`, x0: p.x, y0: p.y, x1: p.x + w, y1: p.y + h, ways: () => waysOf(c, p.rot).map((rings) => rings.map((r) => r.map((q) => ({ x: p.x + q.x, y: p.y + h - q.y })))) };
  };
  const me = copies.find((c) => c.key === key);
  if (!me) return [];
  const a = at(me), mine = a.ways();
  return copies
    .filter((c) => {
      if (c.key === key || !placements[c.key]) return false;
      const b = at(c);
      if (b.sheet !== a.sheet || b.x0 > a.x1 + gap || a.x0 > b.x1 + gap || b.y0 > a.y1 + gap || a.y0 > b.y1 + gap) return false;
      const theirs = b.ways();
      const sides = (r: P2[]): [P2, P2][] => r.map((q, i) => [q, r[(i + 1) % r.length]]);
      return mine.some((way, w) => (w === 0 || me.mirror || c.mirror) && way.some((r) => theirs[w].some((o) => inRing(r[0], o) || inRing(o[0], r) || sides(r).some(([p, q]) => sides(o).some(([s, t]) => !apart(p, q, s, t, gap))))));
    })
    .map((c) => c.key);
}

/** Is a point inside a ring? */
function inRing(q: P2, r: P2[]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i].y > q.y !== r[j].y > q.y && q.x < ((r[j].x - r[i].x) * (q.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) c = !c;
  return c;
}

/** The area of a piece's outlines (mm²). */
export const areaOf = (c: PieceCopy) => c.contours.filter((t) => t.role === 'outer').reduce((a, t) => a + Math.abs(contourArea(t.contour as Contour)), 0);

/** What a layout takes: its sheets, how far down the last one it reaches (mm), the pieces' area on that one, and the largest rectangle left on it to keep (mm²). */
function extent(d: Design, copies: PieceCopy[], pl: Record<string, SheetPlacement>, matId: string | undefined): { sheets: number; used: number; last: number; left: () => number } {
  const n = Math.max(...copies.map((c) => pl[c.key].sheet));
  const on = copies.filter((c) => pl[c.key].sheet === n);
  const H = sheetAt(d, matId, n).h;
  return { sheets: n + 1, used: Math.max(...on.map((c) => H - pl[c.key].y)), last: on.reduce((a, c) => a + areaOf(c), 0), left: () => leftOn(d, copies, pl, matId, n, 1).reduce((a, r) => a + r.w * r.h, 0) };
}

function nestOne(d: Design, copies: PieceCopy[], matId: string | undefined, kept: (c: PieceCopy) => SheetPlacement | undefined): Record<string, SheetPlacement> {
  const mat = profileOf(d, matId);
  const m = d.sheetMargin, gap = d.sheetSpacing, s = cellSize(mat.sheetW, mat.sheetH);
  const W = mat.sheetW - 2 * m, H = mat.sheetH - 2 * m;
  // the leftovers chosen for the design are filled first, each its own size (NESTING_PLAN.md N6)
  const left = leftoversFor(d, matId).length;
  const size = (sheet: number) => (sheet < left ? sheetAt(d, matId, sheet) : { w: mat.sheetW, h: mat.sheetH });
  const rots: Rot[] = mat.grain === 'none' || d.allowRotate ? [0, 90, 180, 270] : [0, 180];
  const named = matId ? { mat: matId } : {};

  // equal pieces share their shapes, whoever's they are (copies, and in a class batch two students' equal pieces)
  const names = new Map<PieceCopy['contours'], string>();
  const nameOf = (c: PieceCopy) => {
    let k = names.get(c.contours);
    if (k === undefined) names.set(c.contours, (k = `${c.mirror ? 'm' : ''}${ringsOf(c, 0).map((r) => r.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(' ')).join('|')}`));
    return k;
  };
  const shapes = new Map<string, Shape>();
  // a sheet is filled as drawn, and where a piece is cut another shape than it is drawn, as cut too
  const layers = [...new Map(copies.filter((c) => c.mirror).map((c) => [c.contours, c])).values()].some(cutOther) ? 2 : 1;
  const shapeOf = (c: PieceCopy, rot: Rot): Shape => {
    const key = `${rot}@${nameOf(c)}`;
    let x = shapes.get(key);
    if (!x) {
      const ways = waysOf(c, rot).slice(0, layers), turned = rot === 90 || rot === 270;
      const runs = layered(ways, (rings) => cellsOf(rings, s)), grown = layered(ways, (rings) => grow(cellsOf(rings, s), s, gap));
      // the widest rows are checked first: they are the likeliest to collide
      runs.sort((p, q) => q[2] - q[1] - (p[2] - p[1]));
      shapes.set(key, (x = { key, ways, w: turned ? c.h : c.w, h: turned ? c.w : c.h, runs, grown }));
    }
    return x;
  };

  // (no looser than the search below, which would look for its place for ever)
  const fits = (c: PieceCopy) => rots.some((r) => shapeOf(c, r).w <= W + 1e-8 && shapeOf(c, r).h <= H + 1e-8);
  const fixed: Put[] = [], free: PieceCopy[] = [], tooBig: PieceCopy[] = [];
  const out: Record<string, SheetPlacement> = {};
  for (const c of copies) {
    const p = kept(c);
    if (p) {
      out[c.key] = p;
      const shape = shapeOf(c, p.rot);
      fixed.push({ c, rot: p.rot, shape, sheet: p.sheet, u: p.x - m, v: size(p.sheet).h - m - p.y - shape.h });
    } else (fits(c) ? free : tooBig).push(c);
  }

  // a few orders (largest area, longest side, widest), each by a few rules; the best layout kept: the fewest sheets, then
  // the largest rectangle left on the last one to keep, then the least of its height
  const area = new Map(copies.map((c) => [c.key, areaOf(c)]));
  const A = (c: PieceCopy) => area.get(c.key)!, long = (c: PieceCopy) => Math.max(c.w, c.h), short = (c: PieceCopy) => Math.min(c.w, c.h);
  const by = (f: (c: PieceCopy) => number, g: (c: PieceCopy) => number) => [...free].sort((a, b) => f(b) - f(a) || g(b) - g(a) || (a.key < b.key ? -1 : 1));
  let best: Run | null = null;
  const seen = new Set<string>();
  for (const order of [by(A, long), by(long, A), by(short, A)]) {
    const k = order.map(nameOf).join(';');
    if (seen.has(k)) continue;
    seen.add(k);
    // pieces cut mirrored fit into one another only head to tail (clear both ways): tried with the first one turned, too
    for (const flip of layers === 2 ? [false, true] : [false])
      for (const how of ['high', 'top', 'narrow'] as const) {
        const r = nestRun(order, fixed, shapeOf, { room: (n) => ({ W: size(n).w - 2 * m, H: size(n).h - 2 * m }), s, gap, m, rots: flip ? [...rots].reverse() : rots, how, layers, tie: flip ? 1.5e-4 * s : 1e-9 });
        if (!best || r.sheets < best.sheets || (r.sheets === best.sheets && betterEnd(r, best))) best = r;
      }
  }
  const puts = best?.puts ?? [];
  settle(puts, fixed, gap, s);
  for (const p of puts) out[p.c.key] = { sheet: p.sheet, x: m + p.u, y: size(p.sheet).h - m - p.v - p.shape.h, rot: p.rot, manual: false, ...named };
  // fits no sheet at any turn: on a sheet of its own at the margin (validation reports it)
  let next = Math.max(left - 1, ...Object.values(out).map((p) => p.sheet)) + 1;
  for (const c of tooBig) out[c.key] = { sheet: next++, x: m, y: m, rot: 0, manual: false, ...named };
  return out;
}

type RunOpts = { /** A sheet's room inside its margin. */ room: (sheet: number) => { W: number; H: number }; s: number; gap: number; m: number; rots: Rot[]; how: How; layers: number; /** How much better a later turn must be to be taken. */ tie: number };

/** Each way's cells, on its own layer. */
const layered = (ways: P2[][][], cells: (rings: P2[][]) => Runs): Runs => ways.flatMap((rings, l) => (l ? cells(rings).map(([j, a, b]): Runs[number] => [j, a, b, l]) : cells(rings)));

/** A nesting pass: where each piece goes, the sheets used, how far down the last one it reaches, and the largest rectangle left there to keep (mm²). */
type Run = { puts: Put[]; sheets: number; used: number; left: () => number };

/** On as many sheets, does `a` leave more of the last one? A rectangle a hundredth larger counts; else the lower edge. */
function betterEnd(a: Run, b: Run): boolean {
  const p = a.left(), q = b.left();
  return p > q * 1.01 + 1 || (p > q * 0.99 - 1 && a.used < b.used - 1e-6);
}

/** One nesting pass in a given order. */
function nestRun(order: PieceCopy[], fixed: Put[], shapeOf: (c: PieceCopy, rot: Rot) => Shape, { room, s, gap, m, rots, how, layers, tie }: RunOpts): Run {
  const grids: Grid[] = [];
  const grid = (n: number) => {
    while (grids.length <= n) {
      const { W, H } = room(grids.length);
      grids.push(new Grid(Math.max(1, Math.ceil(W / s - EPS)), Math.max(1, Math.ceil(H / s - EPS)), layers));
    }
    return grids[n];
  };
  // the student's own moves first, where they are (off the cells: worked out from their own corner)
  for (const p of fixed) {
    const i = Math.floor(p.u / s), j = Math.floor(p.v / s), du = p.u - i * s, dv = p.v - j * s;
    grid(p.sheet).put(layered(p.shape.ways, (rings) => grow(cellsOf(rings.map((r) => r.map((q) => ({ x: q.x + du, y: q.y + dv }))), s), s, gap)), i, j);
  }
  // a sheet only fills up: a shape that found no room above a row never will, so its next copy starts there
  const from = new Map<string, number>();
  const puts: Put[] = [];
  for (const c of order) {
    let best: { sheet: number; ox: number; oy: number; rot: Rot; shape: Shape; score: number } | null = null;
    for (let sheet = 0; !best; sheet++) {
      const g = grid(sheet), { W, H } = room(sheet);
      for (const rot of rots) {
        const shape = shapeOf(c, rot);
        const x1 = Math.floor((W - shape.w) / s + EPS), y1 = Math.floor((H - shape.h) / s + EPS);
        const k = `${sheet}@${shape.key}`;
        // from the top down: the first row it fits in is its highest place
        let oy = from.get(k) ?? 0, ox = 0;
        for (; oy <= y1; oy++) {
          if (g.full(shape.runs, oy)) continue;
          for (ox = 0; ox <= x1; ) {
            const n = g.test(shape.runs, ox, oy);
            if (!n) break;
            ox = n;
          }
          if (ox <= x1) break;
        }
        from.set(k, oy);
        if (oy > y1) continue;
        // the lower edge highest, the upper edge highest, or the least far right; then the other way
        const down = oy * s, right = ox * s;
        const score = how === 'narrow' ? right + shape.w + down * 1e-4 : (how === 'high' ? down + shape.h : down) + right * 1e-4;
        if (!best || score < best.score - tie) best = { sheet, ox, oy, rot, shape, score };
      }
    }
    grids[best.sheet].put(best.shape.grown, best.ox, best.oy);
    puts.push({ c, rot: best.rot, shape: best.shape, sheet: best.sheet, u: best.ox * s, v: best.oy * s });
  }
  const all = [...fixed, ...puts];
  const last = Math.max(0, ...all.map((p) => p.sheet));
  let kept: number | null = null;
  const left = () => {
    if (kept !== null) return kept;
    const g = grid(last), { W, H } = room(last), r = largestFree(g.free(), g.nx, g.ny, (c) => sizeIn(c, g.nx, g.ny, s, W + 2 * m, H + 2 * m, m));
    return (kept = r ? r.w * r.h : 0);
  };
  return { puts, sheets: last + 1, left, used: Math.max(0, ...all.filter((p) => p.sheet === last).map((p) => p.v + p.shape.h)) };
}

/** Slide each piece up, then left, by its exact outline, as far as the spacing lets it (what the cells left over). */
function settle(puts: Put[], fixed: Put[], gap: number, s: number) {
  // a step no longer than the spacing never jumps over anything; with next to none, the cells' own places stand
  if (gap < 0.2) return;
  const all = [...fixed, ...puts];
  const order = [...puts].sort((a, b) => a.v - b.v || a.u - b.u);
  const step = Math.min(gap, s);
  for (let round = 0; round < 2; round++)
    for (const p of order) {
      for (const dir of ['v', 'u'] as const) {
        let left = p[dir];
        // no more than the cells can have left between it and the edge
        for (let n = 0; left > 1e-6 && n < 200; n++) {
          const t = Math.min(step, left);
          const near = clearAfter(p, all, dir, t, gap);
          p[dir] -= near;
          left = p[dir];
          if (near < t - 1e-9) break;
        }
        if (p[dir] < 1e-6) p[dir] = 0;
      }
    }
}

/** How far (0 to `t`) a piece can move back along an axis and still keep the spacing from every other. */
function clearAfter(p: Put, all: Put[], dir: 'u' | 'v', t: number, gap: number): number {
  const box = { u0: p.u - gap - (dir === 'u' ? t : 0), v0: p.v - gap - (dir === 'v' ? t : 0), u1: p.u + p.shape.w + gap, v1: p.v + p.shape.h + gap };
  // the edges of the others near it, and its own edges near them, once for every step tried
  const theirs: Edge[] = [], area = { u0: Infinity, v0: Infinity, u1: -Infinity, v1: -Infinity };
  for (const q of all) {
    if (q === p || q.sheet !== p.sheet || q.u > box.u1 || q.v > box.v1 || q.u + q.shape.w < box.u0 || q.v + q.shape.h < box.v0) continue;
    for (const e of edges(q)) {
      const u0 = Math.min(e[0].x, e[1].x), u1 = Math.max(e[0].x, e[1].x), v0 = Math.min(e[0].y, e[1].y), v1 = Math.max(e[0].y, e[1].y);
      if (u0 > box.u1 || u1 < box.u0 || v0 > box.v1 || v1 < box.v0) continue;
      theirs.push(e);
      area.u0 = Math.min(area.u0, u0);
      area.v0 = Math.min(area.v0, v0);
      area.u1 = Math.max(area.u1, u1);
      area.v1 = Math.max(area.v1, v1);
    }
  }
  if (!theirs.length) return t;
  const r = gap + t;
  const mine = edges(p).filter(([a, b]) => Math.min(a.x, b.x) <= area.u1 + r && Math.max(a.x, b.x) >= area.u0 - r && Math.min(a.y, b.y) <= area.v1 + r && Math.max(a.y, b.y) >= area.v0 - r);
  const ok = (x: number) => {
    const du = dir === 'u' ? -x : 0, dv = dir === 'v' ? -x : 0;
    return mine.every(([a, b, l]) => {
      const a1 = { x: a.x + du, y: a.y + dv }, b1 = { x: b.x + du, y: b.y + dv };
      return theirs.every(([c, e, k]) => k !== l || apart(a1, b1, c, e, gap));
    });
  };
  if (ok(t)) return t;
  let lo = 0, hi = t;
  while (hi - lo > 0.005) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** An edge of a laid piece, and its layer. */
type Edge = [P2, P2, number];
/** A laid piece's edges, on the sheet. */
function edges(p: Put): Edge[] {
  return p.shape.ways.flatMap((rings, l) => rings.flatMap((r) => {
    const at = r.map((q) => ({ x: q.x + p.u, y: q.y + p.v }));
    return at.map((a, i): Edge => [a, at[(i + 1) % at.length], l]);
  }));
}

/** Are two edges at least `gap` apart? */
function apart(a: P2, b: P2, c: P2, e: P2, gap: number): boolean {
  if (Math.min(a.x, b.x) - Math.max(c.x, e.x) >= gap || Math.min(c.x, e.x) - Math.max(a.x, b.x) >= gap || Math.min(a.y, b.y) - Math.max(c.y, e.y) >= gap || Math.min(c.y, e.y) - Math.max(a.y, b.y) >= gap) return true;
  const side = (o: P2, p: P2, q: P2) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  if (side(a, b, c) * side(a, b, e) < 0 && side(c, e, a) * side(c, e, b) < 0) return false;
  return Math.min(segDistPoint(a, c, e), segDistPoint(b, c, e), segDistPoint(c, a, b), segDistPoint(e, a, b)) >= gap;
}
