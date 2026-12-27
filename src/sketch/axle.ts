// A sketch of a part that turns (the automata mode): one of its points is the hole for its axle. It is an ordinary
// point with no lines, so it is dragged, snapped, typed and undone like the others; it is always there, and only once.
import type { P2, SketchGraph } from '../model/types';
import { sketchRegion, sketchState } from './regions';

export const AXLE = 'axle';
/** What must be left between the axle's hole and the part's edge (mm). */
const WALL = 2;

/** An empty sketch with its axle hole in the middle; `r`: the hole's radius (mm). */
export const axleSketch = (r: number): SketchGraph => ({ pts: { [AXLE]: { x: 0, y: 0, axle: r } }, segs: {}, order: [] });
export const axleOf = (sk: SketchGraph): P2 => sk.pts[AXLE] ?? { x: 0, y: 0 };

/** After an edit: the axle hole erased comes back where it was, and a copy of it is an ordinary point, or goes when nothing is on it. */
export function keepAxle(sk: SketchGraph, was: SketchGraph) {
  if (!sk.pts[AXLE] && was.pts[AXLE]) sk.pts[AXLE] = { ...was.pts[AXLE] };
  for (const [id, p] of Object.entries(sk.pts)) {
    if (id === AXLE || !p.axle) continue;
    if (sk.order.some((g) => sk.segs[g].a === id || sk.segs[g].b === id)) delete p.axle;
    else delete sk.pts[id];
  }
}

const inside = (p: P2, ring: P2[]) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};
const toRing = (p: P2, ring: P2[]) => {
  let m = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], dx = ring[i].x - a.x, dy = ring[i].y - a.y, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    m = Math.min(m, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
  }
  return m;
};

/** Why this sketch is not a part yet, or null: nothing closed, more than one piece, or no material all round the axle's hole. */
export function axleBlock(sk: SketchGraph): 'empty' | 'onePiece' | 'axleOut' | null {
  if (sketchState(sk).empty) return 'empty';
  const region = sketchRegion(sk);
  if (region.length !== 1) return 'onePiece';
  const p = axleOf(sk), [outer, ...holes] = region[0], need = (sk.pts[AXLE]?.axle ?? 0) + WALL;
  return inside(p, outer) && !holes.some((h) => inside(p, h)) && region[0].every((r) => toRing(p, r) >= need) ? null : 'axleOut';
}

/** Put the axle's hole where the shape balances (its centre of area). */
export function centreAxle(sk: SketchGraph): boolean {
  let a = 0, x = 0, y = 0;
  for (const poly of sketchRegion(sk))
    for (const r of poly)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const c = r[j].x * r[i].y - r[i].x * r[j].y;
        a += c;
        x += (r[j].x + r[i].x) * c;
        y += (r[j].y + r[i].y) * c;
      }
  if (Math.abs(a) < 1e-6 || !sk.pts[AXLE]) return false;
  const r1 = (v: number) => Math.round(v * 100) / 100;
  sk.pts[AXLE].x = r1(x / (3 * a));
  sk.pts[AXLE].y = r1(y / (3 * a));
  return true;
}
