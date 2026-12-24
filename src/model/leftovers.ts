// The rectangles left on a cut sheet (NESTING_PLAN.md N6): the largest one clear of every piece, then the next, while
// they are big enough to keep. They reach the sheet's own edges, so only the other sides need a cut.
import type { Design, SheetPlacement } from './types';
import type { PieceCopy } from './pack';
import { profileOf } from './materials';
import { cellSize, cellsOf, grow, ringsOf } from './nest';
import { sheetAt, worthKeeping } from './sheets';

/** A rectangle on a sheet (sheet millimetres, y up, from its bottom-left corner). */
export type FreeRect = { x: number; y: number; w: number; h: number };
type Cells = { i0: number; i1: number; j0: number; j1: number };

/** The size (mm) of a rectangle of cells `s` wide, on a sheet of W × H whose margin `m` lies outside the cells. */
export const sizeIn = (c: Cells, nx: number, ny: number, s: number, W: number, H: number, m = 0) => ({
  w: (c.i1 === nx ? W : m + c.i1 * s) - (c.i0 ? m + c.i0 * s : 0),
  h: (c.j1 === ny ? H : m + c.j1 * s) - (c.j0 ? m + c.j0 * s : 0),
});

/** The largest rectangle of free cells (above 0) worth keeping, and its size; the cells' ends not included. */
export function largestFree(free: ArrayLike<number>, nx: number, ny: number, size: (c: Cells) => { w: number; h: number }): (Cells & { w: number; h: number }) | null {
  const up = new Int32Array(nx + 1), stack = new Int32Array(nx + 2);
  let best: (Cells & { w: number; h: number }) | null = null, area = 0;
  for (let j = 0; j < ny; j++) {
    // a rectangle that cannot grow down ends where the next row takes one of its cells
    const row = j * nx, next = row + nx;
    let ends = j === ny - 1;
    for (let i = 0; i < nx; i++) {
      if (free[row + i] > 0) {
        up[i]++;
        if (!ends && free[next + i] <= 0) ends = true;
      } else up[i] = 0;
    }
    if (!ends) continue;
    // (the column past the last is always 0, and closes every rectangle)
    let n = 0;
    for (let i = 0; i <= nx; i++) {
      while (n && up[stack[n - 1]] >= up[i]) {
        const h = up[stack[--n]], i0 = n ? stack[n - 1] + 1 : 0;
        if (!h) continue;
        const c = { i0, i1: i, j0: j + 1 - h, j1: j + 1 }, z = size(c);
        if (z.w * z.h > area && worthKeeping(z.w, z.h)) {
          area = z.w * z.h;
          best = { ...c, ...z };
        }
      }
      stack[n++] = i;
    }
  }
  return best;
}

/** The rectangles worth keeping on one sheet of a material, largest first; none on a sheet with no piece. */
export function leftOn(d: Design, copies: PieceCopy[], placements: Record<string, SheetPlacement>, matId: string | undefined, sheet: number, most = 6): FreeRect[] {
  const working = d.material.id, mat = matId ?? working;
  const on = copies.filter((c) => placements[c.key]?.sheet === sheet && (placements[c.key].mat ?? working) === mat);
  if (!on.length) return [];
  const { w: W, h: H } = sheetAt(d, mat, sheet);
  const s = cellSize(W, H), nx = Math.ceil(W / s - 1e-7), ny = Math.ceil(H / s - 1e-7);
  const free = new Uint8Array(nx * ny).fill(1);
  // a line on a piece's own cut would free it early: never nearer than a millimetre and the kerf
  const gap = Math.max(d.sheetSpacing, 1 + profileOf(d, mat).kerf);
  for (const c of on) {
    const p = placements[c.key], h = p.rot === 90 || p.rot === 270 ? c.w : c.h;
    const u = p.x, v = H - p.y - h;
    for (const [j, a, b] of grow(cellsOf(ringsOf(c, p.rot).map((r) => r.map((q) => ({ x: q.x + u, y: q.y + v }))), s), s, gap))
      if (j >= 0 && j < ny && b >= 0 && a < nx) free.fill(0, j * nx + Math.max(0, a), j * nx + Math.min(nx - 1, b) + 1);
  }
  const out: FreeRect[] = [];
  while (out.length < most) {
    const r = largestFree(free, nx, ny, (c) => sizeIn(c, nx, ny, s, W, H));
    if (!r) break;
    for (let j = r.j0; j < r.j1; j++) free.fill(0, j * nx + r.i0, j * nx + r.i1);
    out.push({ x: r.i0 * s, y: H - r.j0 * s - r.h, w: r.w, h: r.h });
  }
  return out;
}

/** The lines that cut rectangles out of a sheet: their sides, but for the sheet's own edges; a side two share is cut once. */
export function leftoverLines(rects: FreeRect[], W: number, H: number): [{ x: number; y: number }, { x: number; y: number }][] {
  const E = 1e-6;
  const out: ReturnType<typeof leftoverLines> = [];
  for (const dir of ['x', 'y'] as const) {
    const at = new Map<number, [number, number][]>();
    for (const r of rects) {
      const [a, len, from, to, end] = dir === 'x' ? [r.x, r.w, r.y, r.y + r.h, W] : [r.y, r.h, r.x, r.x + r.w, H];
      for (const v of [a, a + len]) {
        if (v < E || v > end - E) continue;
        const k = Math.round(v * 1e4) / 1e4;
        at.set(k, [...(at.get(k) ?? []), [from, to]]);
      }
    }
    for (const [k, iv] of [...at].sort((p, q) => p[0] - q[0])) {
      iv.sort((p, q) => p[0] - q[0]);
      const runs: [number, number][] = [];
      for (const [a, b] of iv) {
        const l = runs[runs.length - 1];
        if (l && a <= l[1] + E) l[1] = Math.max(l[1], b);
        else runs.push([a, b]);
      }
      for (const [a, b] of runs) out.push(dir === 'x' ? [{ x: k, y: a }, { x: k, y: b }] : [{ x: a, y: k }, { x: b, y: k }]);
    }
  }
  return out;
}
