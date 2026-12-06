// Fold checks (PACXIO_PORT_PLAN.md §3 step 4): what the box shows once folded that its flat net does not. A glue flap,
// folded onto the board it is glued to, covers part of a hole cut there (a window half shut); reaches past that board
// (out of the box, where it shows); or lies where another glue flap lies on the same board (one runs into the other).
import polygonClipping from 'polygon-clipping';
import type { Design, P2 } from './types';
import { sketchRing } from './edges';
import { isOutlineShape } from './outline';
import { detailInstances, shapeContours } from './geometry';
import { flattenContour } from '../geom/vec';
import { constructionSet } from './place';
import { tOf } from './materials';

/** Less than this (mm²) is a touch, not an overlap: flaps meet their boards' edges and each other edge to edge. */
const AREA = 1;
/**
 * How far a flap may reach past its board unnamed (mm): 1 mm, or the board's thickness (its edge hides as much).
 */
const slack = (t: number) => Math.max(1, t);
/**
 * Two flaps on each other are named when they share a fifth of the smaller one, more than 2 mm (and two boards'
 * thickness) wide: flaps that meet at a corner overlap there (a mailer's, a folded shape's, a few tenths to two
 * millimetres, a twentieth to a sixth of a flap) and stack, thin; supports glued side by side lay a third of their
 * flaps on each other, 3.5 mm wide.
 */
const STACK = { share: 0.2, wide: (t: number) => Math.max(2, 2 * t) };
const polyArea = (q: P2[]) => Math.abs(q.reduce((s, p, i) => s + p.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * p.y, 0) / 2);

/** A glue flap folded onto its board: its joint, the board it comes off, the board it lies on, its outline there and its slab. */
export type GluedFlap = { conn: string; owner: string; panel: string; poly: P2[]; z0: number; z1: number };

/** The glue flaps folded flat onto boards (not those folded into another board's plane, as a dust flap under a lid). */
export function gluedFlaps(d: Design): GluedFlap[] {
  const guides = constructionSet(d);
  const out: GluedFlap[] = [];
  for (const c of Object.values(d.connections)) {
    if (c.kind !== 'glue' || !c.geom) continue;
    for (const f of c.geom.flaps3d) {
      if (f.frame || f.planeOf || f.endOf || !d.panels[f.panelId] || guides.has(f.panelId) || f.poly.length < 3) continue;
      const owner = f.owner ?? (c.a.panelId === f.panelId ? c.b.panelId : c.a.panelId);
      out.push({ conn: c.id, owner, panel: f.panelId, poly: f.poly, z0: Math.min(f.z0, f.z1), z1: Math.max(f.z0, f.z1) });
    }
  }
  return out;
}

type Poly = [number, number][];
const ring = (pts: P2[]): Poly => pts.map((p) => [Math.round(p.x * 1e6) / 1e6, Math.round(p.y * 1e6) / 1e6]);
function area(mp: ReturnType<typeof polygonClipping.intersection>): number {
  let a = 0;
  for (const poly of mp)
    poly.forEach((rg, i) => {
      let s = 0;
      for (let k = 0; k < rg.length - 1; k++) s += rg[k][0] * rg[k + 1][1] - rg[k + 1][0] * rg[k][1];
      a += (i === 0 ? 1 : -1) * Math.abs(s / 2);
    });
  return a;
}
/** The widest of the pieces an overlap is made of, as twice its area over its perimeter (a strip w wide: about w). */
function width(mp: ReturnType<typeof polygonClipping.intersection>): number {
  let w = 0;
  for (const poly of mp) {
    const a = area([poly]);
    const rg = poly[0];
    let per = 0;
    for (let k = 0; k < rg.length - 1; k++) per += Math.hypot(rg[k + 1][0] - rg[k][0], rg[k + 1][1] - rg[k][1]);
    if (per > 0) w = Math.max(w, (2 * a) / per);
  }
  return w;
}
const safe = (f: () => number) => {
  try {
    return f();
  } catch {
    return 0;
  }
};
/** How much of `a` lies on `b` (mm²). */
export const overlap = (a: P2[], b: P2[]) => safe(() => area(polygonClipping.intersection([ring(a)], [ring(b)])));
/** How wide the overlap of `a` and `b` is (mm). */
export const overlapWidth = (a: P2[], b: P2[]) => safe(() => width(polygonClipping.intersection([ring(a)], [ring(b)])));
/** How much of `a` lies off `b` (mm²). */
export const outside = (a: P2[], b: P2[]) => safe(() => area(polygonClipping.difference([ring(a)], [ring(b)])));

export type FoldIssue =
  | { key: 'val.flapCovers'; flap: GluedFlap; detail: string }
  | { key: 'val.flapPast'; flap: GluedFlap; by: number }
  | { key: 'val.flapsCollide'; flap: GluedFlap; other: GluedFlap };

/** How far a flap reaches past its board's outline, at most (mm), across the outline's nearest edge. */
function reachPast(f: GluedFlap, board: P2[]): number {
  let worst = 0;
  for (const q of f.poly) {
    if (inside(q, board)) continue;
    let near = Infinity;
    for (let i = 0; i < board.length; i++) near = Math.min(near, segDist(q, board[i], board[(i + 1) % board.length]));
    worst = Math.max(worst, near);
  }
  return worst;
}
function inside(q: P2, poly: P2[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
function segDist(q: P2, a: P2, b: P2): number {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  const t = L > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L)) : 0;
  return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
}

/** The fold checks of a design: each flap against the holes of its board, its board's outline and the flaps beside it. */
export function foldIssues(d: Design): FoldIssue[] {
  const out: FoldIssue[] = [];
  const flaps = gluedFlaps(d);
  for (const f of flaps) {
    const P = d.panels[f.panel];
    const board = sketchRing(P).map((e) => e.a);
    const t = tOf(d, f.panel);
    if (outside(f.poly, board) > AREA) {
      const by = reachPast(f, board);
      if (by > slack(t) + 1e-6) out.push({ key: 'val.flapPast', flap: f, by: Math.round(by * 10) / 10 });
    }
    for (const dt of P.details) {
      if (dt.op !== 'cut' || isOutlineShape(P, dt.id)) continue;
      const covers = detailInstances(dt).some((inst) => shapeContours(inst).some((c) => overlap(f.poly, flattenContour(c, 0.1)) > AREA));
      if (covers) out.push({ key: 'val.flapCovers', flap: f, detail: dt.id });
    }
  }
  for (let i = 0; i < flaps.length; i++)
    for (let j = i + 1; j < flaps.length; j++) {
      const a = flaps[i], b = flaps[j];
      if (a.panel !== b.panel || a.conn === b.conn) continue;
      if (Math.min(a.z1, b.z1) <= Math.max(a.z0, b.z0) + 1e-6) continue;
      const o = overlap(a.poly, b.poly);
      if (o > AREA && o >= STACK.share * Math.min(polyArea(a.poly), polyArea(b.poly)) && overlapWidth(a.poly, b.poly) > STACK.wide(tOf(d, a.panel)) + 1e-6) out.push({ key: 'val.flapsCollide', flap: a, other: b });
    }
  return out;
}
