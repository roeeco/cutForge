// *Fill the sheet* (NESTING_PLAN.md N4): the most copies of a design that lie on the sheets it takes now. A design of
// several pieces is filled by whole sets, a set being what makes one (a box and its lid; a table's top and four legs).
//
// The search only counts: it lays the pieces with the nester that lays them for the cut, so its answer is a layout that
// will be cut. It runs in a worker (`useFill`), on plain data.
import type { Design, P2 } from './types';
import { areaOf, nest, ringsOf } from './nest';
import { copiesOf as piecesOf, keepLayout, nestJob, type Placements } from './layout';
import { markCorners, marksFit } from './marks';
import { hasPrints } from './prints';
import { pieceRoot } from './pieces';
import { quantityOf, quantityRoot, type PieceCopy } from './pack';
import { leftoversFor, sheetAt } from './sheets';

/** The most copies of a piece (its card's own limit). */
export const MOST = 500;

/** What the search needs: the nester's own job, and the pieces of one set. */
export type FillJob = {
  d: Design;
  /** One copy of each piece, in the order they are cut, and how many of it a set has. */
  set: { c: PieceCopy; n: number }[];
  /** Sets now. */
  now: number;
  /** Leave the registration marks of a printed sheet their places. */
  marks: boolean;
};
export type FillPlan = { now: number; sets: number; /** Pieces in a set. */ pieces: number; marks: boolean; placements: Placements };

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** The pieces' own settings for so many copies, by the board that has the setting. */
const roots = (d: Design) => new Map(nestJob(d).copies.map((c) => [quantityRoot(d, pieceRoot(c.pieceKey)), quantityOf(d, pieceRoot(c.pieceKey))]));

export function fillJob(d: Design): FillJob | null {
  const { copies, d: job } = nestJob(d);
  if (!copies.length) return null;
  const now = [...roots(d).values()].reduce(gcd);
  const set = copies.filter((c) => c.copy === 0).map((c) => ({ c, n: quantityOf(d, pieceRoot(c.pieceKey)) / now }));
  return { d: job, set, now, marks: hasPrints(d) };
}

/** The copies of each piece in so many sets, by the board that has the setting. */
export function setsOf(d: Design, sets: number): Record<string, number> {
  const r = roots(d), now = [...r.values()].reduce(gcd);
  return Object.fromEntries([...r].map(([id, q]) => [id, (q / now) * sets]));
}

/** The design with so many sets, to look at or to have. */
export function filled(d: Design, sets: number): Design {
  // (frozen as a design in the store is, so its pieces are worked out once)
  return Object.freeze({ ...d, pieces: { ...d.pieces, ...Object.fromEntries(Object.entries(setsOf(d, sets)).map(([id, quantity]) => [id, { ...d.pieces[id], quantity }])) } });
}

/**
 * Where the pieces of a filled design are saved, if they must be: a printed sheet is laid round its registration marks,
 * which the nester knows nothing of. Any other design is laid by the nester alone, and nothing is saved.
 */
export function filledPlaces(d: Design, plan: FillPlan): Placements | null {
  if (!plan.marks || plan.sets === plan.now) return null;
  const x = filled(d, plan.sets);
  return keepLayout(x, { copies: piecesOf(x), placements: plan.placements });
}

/** Look for the most sets that take no sheet the design does not take already. */
export function planFill({ d, set, now, marks }: FillJob): FillPlan {
  const copiesOf = (sets: number) => set.flatMap(({ c, n }) => Array.from({ length: n * sets }, (_, i): PieceCopy => ({ ...c, key: `${c.pieceKey}#${i}`, copy: i })));
  const matOf = (id: string) => (id === d.material.id ? undefined : id);
  const mats = [...new Set(set.map((s) => s.c.mat))];
  const sheetsOf = (copies: PieceCopy[], pl: Placements, mat: string) => Math.max(0, ...copies.filter((c) => c.mat === mat).map((c) => pl[c.key].sheet + 1));

  const start = copiesOf(now), startPl = nest(d, start);
  // each material's sheets now, and every leftover chosen to cut from
  const room = new Map(mats.map((m) => [m, Math.max(sheetsOf(start, startPl, m), leftoversFor(d, matOf(m)).length)]));

  // no more than their area allows, each piece grown by half the spacing (a grown shape is at least as large as a grown
  // circle of its area)
  const gap = d.sheetSpacing;
  let top = Math.floor(MOST / Math.max(...set.map((s) => s.n)));
  for (const m of mats) {
    const need = set.filter((s) => s.c.mat === m).reduce((a, s) => a + s.n * (Math.sqrt(areaOf(s.c)) + (Math.sqrt(Math.PI) * gap) / 2) ** 2, 0);
    let have = 0;
    for (let i = 0; i < room.get(m)!; i++) {
      const z = sheetAt(d, matOf(m), i);
      have += Math.max(0, z.w - 2 * d.sheetMargin + gap) * Math.max(0, z.h - 2 * d.sheetMargin + gap);
    }
    top = Math.min(top, Math.floor(have / need + 1e-9));
  }

  // a printed sheet's marks: their corners are held as if pieces lay there
  const corners: PieceCopy[] = [], heldD = { ...d, placements: { ...d.placements } };
  if (marks)
    for (const m of mats)
      for (let i = 0; i < room.get(m)!; i++) {
        const z = sheetAt(d, matOf(m), i);
        markCorners(z.w, z.h, gap).forEach(({ x, y, side }, k) => {
          const key = `mark:${m}:${i}:${k}#0`, at = [{ x: 0, y: 0 }, { x: side, y: 0 }, { x: side, y: side }, { x: 0, y: side }];
          corners.push({ key, pieceKey: key, copy: 0, w: side, h: side, origin: { x: 0, y: 0 }, panels: [], mat: m, contours: [{ op: 'cut', role: 'outer', contour: { closed: true, segs: at.map((a, j) => ({ k: 'L', a, b: at[(j + 1) % 4] })) } }] });
          heldD.placements[key] = { sheet: i, x, y, rot: 0, manual: true, ...(matOf(m) ? { mat: m } : {}) };
        });
      }
  const layAll = (copies: PieceCopy[]): Placements => {
    const all = nest(heldD, [...corners, ...copies]);
    for (const c of corners) delete all[c.key];
    return all;
  };

  const tried = new Map<number, Placements | null>([[now, startPl]]);
  const clear = (copies: PieceCopy[], pl: Placements) =>
    mats.every((m) =>
      Array.from({ length: room.get(m)! }, (_, i) => i).every((i) => {
        const on = copies.filter((c) => c.mat === m && pl[c.key].sheet === i);
        if (!on.length) return true;
        const { w, h } = sheetAt(d, matOf(m), i);
        return marksFit(on.flatMap((c) => ringsOnSheet(c, pl)), w, h);
      }),
    );
  /** The layout of so many sets, if it takes no more sheets. */
  const lay = (sets: number): Placements | null => {
    if (sets > top) return null;
    let pl = tried.get(sets);
    if (pl === undefined) {
      const copies = copiesOf(sets), all = layAll(copies);
      pl = mats.every((m) => sheetsOf(copies, all, m) <= room.get(m)!) && (!marks || clear(copies, all)) ? all : null;
      tried.set(sets, pl);
    }
    return pl;
  };

  let lo = now, hi = Math.max(now, top) + 1;
  if (top > now) {
    // where a layout of as many as could ever fit goes on to another sheet is close to the answer
    const copies = copiesOf(top), pl = layAll(copies);
    const held = set.map(({ c, n }) => Math.floor(copies.filter((x) => x.pieceKey === c.pieceKey && pl[x.key].sheet < room.get(c.mat)!).length / n));
    const guess = Math.min(...held);
    if (guess > lo && guess < hi) {
      if (lay(guess)) lo = guess;
      else hi = guess;
    }
    // on from there in growing steps, then halving
    for (let step = 1; hi - lo > 1; ) {
      const at = step ? Math.min(lo + step, hi - 1) : (lo + hi) >> 1;
      if (lay(at)) (lo = at), (step *= 2);
      else (hi = at), (step = 0);
    }
    // a nester can do better with one more than with one less: two past the answer do not fit either
    while (lay(lo + 1) || lay(lo + 2)) lo += lay(lo + 2) ? 2 : 1;
  }
  return { now, sets: lo, pieces: set.reduce((a, s) => a + s.n, 0), marks, placements: tried.get(lo)! };
}

/** A copy's outlines where it lies, sheet mm, y up. */
function ringsOnSheet(c: PieceCopy, pl: Placements): P2[][] {
  const p = pl[c.key], h = p.rot === 90 || p.rot === 270 ? c.w : c.h;
  return ringsOf(c, p.rot).map((r) => r.map((q) => ({ x: p.x + q.x, y: p.y + h - q.y })));
}
