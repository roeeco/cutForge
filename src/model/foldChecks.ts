// Fold checks (PACXIO_PORT_PLAN.md §3 step 4): what the box shows once folded that its flat net does not. A glue flap,
// folded onto the board it is glued to, covers part of a hole cut there (a window half shut); reaches past that board
// (out of the box, where it shows); or lies where another glue flap lies on the same board (one runs into the other).
// The flaps that come in as the box closes are checked the same way in the plane they come to (a dust flap under its
// lid, a tuck's ear in its side wall's pocket, a carton's end flaps across its end), and against the dividers: a
// divider standing where one of them comes stops the box closing.
import polygonClipping from 'polygon-clipping';
import type { Design, Frame, P2 } from './types';
import { sketchRing } from './edges';
import { isOutlineShape, ownOutline } from './outline';
import { detailInstances, panelNotches, panelOutlines, shapeContours } from './geometry';
import { flattenContour } from '../geom/vec';
import { constructionSet } from './place';
import { matOf, minWeb, tOf } from './materials';
import { matDir, toLocal, toWorld } from './frame';
import { v3dot, v3sub } from '../geom/v3';
import { partRoles } from './names';
import { closingFlapFrames, DIVIDER_CLEAR, insidePoly, TOUCH } from './flapRoom';
export { DIVIDER_CLEAR };
/** How far apart a divider's outline is sampled for the flaps in its way (mm). */
const STEP = 0.5;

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

/**
 * A flap folded onto a board: its joint, the board it comes off, the board it lies on, its outline there and its slab.
 * `kind`: none for a glue flap; `dust` for one that comes in as the box closes, in another board's plane (a dust flap
 * or a lid's tab under the lid, a tuck's ear in its side wall's pocket); `tuck` for a lid's tuck inside its front wall;
 * `end` for a carton's end flap across its end, in its base's coordinates. `i`: its place among its joint's flaps.
 */
export type GluedFlap = { conn: string; owner: string; panel: string; poly: P2[]; z0: number; z1: number; kind?: 'dust' | 'tuck' | 'end'; i?: number };

/**
 * Where glue flaps lie on a board, in its own coordinates: a hole cut there would be covered (`val.flapCovers`). The
 * shape guard keeps cut shapes off them, as it keeps them off slots (6 December 2026: a window put in the middle of a
 * wall landed under a divider's glue flap).
 */
export function flapsOn(d: Design, panelId: string): P2[][] {
  return gluedFlaps(d)
    .filter((f) => f.panel === panelId && f.kind !== 'end')
    .map((f) => f.poly);
}
/** How much a cut shape may share with a glue flap on its board unnamed (mm²). */
export const COVERS_AREA = AREA;

/** The glue flaps folded flat onto boards (a lock's too: a glue flap whose tongues go through slits), not those folded into another board's plane. */
export function gluedFlaps(d: Design): GluedFlap[] {
  const guides = constructionSet(d);
  const out: GluedFlap[] = [];
  for (const c of Object.values(d.connections)) {
    if ((c.kind !== 'glue' && c.kind !== 'lock') || !c.geom) continue;
    for (const f of c.geom.flaps3d) {
      if (f.frame || f.planeOf || f.endOf || !d.panels[f.panelId] || guides.has(f.panelId) || f.poly.length < 3) continue;
      const owner = f.owner ?? (c.a.panelId === f.panelId ? c.b.panelId : c.a.panelId);
      out.push({ conn: c.id, owner, panel: f.panelId, poly: f.poly, z0: Math.min(f.z0, f.z1), z1: Math.max(f.z0, f.z1) });
    }
  }
  return out;
}

/**
 * The flaps that come in as the box closes, in the plane of a board (`planeOf`: a dust flap under its lid, a tuck's
 * ear in its side wall; or a tuck inside the front wall, in that wall's frame) or across a carton's end (`endOf`, in
 * its base's coordinates; the base may be only the box's footprint). An end flap names the wall it comes off: its
 * joint lists its flaps in the order of their outlines.
 */
export function closingFlaps(d: Design): GluedFlap[] {
  const out: GluedFlap[] = [];
  for (const c of Object.values(d.connections)) {
    const g = c.geom;
    if (!g) continue;
    g.flaps3d.forEach((f, i) => {
      // a closure's flap lying on a board it does not come off, in that board's plane: a tuck inside its front wall
      const tuck = c.kind === 'closure' && !!f.owner && f.owner !== f.panelId && !!d.panels[f.panelId] && (!f.frame || samePlane(f.frame, d.panels[f.panelId].frame));
      const panel = f.planeOf ?? (f.endOf || tuck ? f.panelId : null);
      if (!panel || !d.panels[panel] || f.poly.length < 3) return;
      const owner = f.owner ?? (f.endOf && g.adds.length === g.flaps3d.length ? g.adds[i].panelId : f.panelId);
      out.push({ conn: c.id, owner, panel, poly: f.poly, z0: Math.min(f.z0, f.z1), z1: Math.max(f.z0, f.z1), kind: f.endOf ? 'end' : f.planeOf ? 'dust' : 'tuck', i });
    });
  }
  return out;
}

const samePlane = (a: Frame, b: Frame) => [a.o, a.u, a.v].every((x, k) => x.every((q, j) => Math.abs(q - [b.o, b.u, b.v][k][j]) < 1e-6));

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
/** How far the overlap of `a` and `b` reaches, its longest side's span (mm). */
const overlapExtent = (a: P2[], b: P2[]) =>
  safe(() => {
    const pts = polygonClipping.intersection([ring(a)], [ring(b)]).flatMap((poly) => poly[0]);
    if (!pts.length) return 0;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  });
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
  // one member a key, so that a test of the key tells them apart
  | { key: 'val.flapCovers'; flap: GluedFlap; detail: string }
  | { key: 'val.dustCovers'; flap: GluedFlap; detail: string }
  | { key: 'val.flapPast'; flap: GluedFlap; by: number }
  | { key: 'val.dustPast'; flap: GluedFlap; by: number }
  | { key: 'val.flapsCollide'; flap: GluedFlap; other: GluedFlap }
  | { key: 'val.dustCollide'; flap: GluedFlap; other: GluedFlap }
  | { key: 'val.flapHitsDivider'; flap: GluedFlap; divider: string; by: number }
  | { key: 'val.flapHitsDividerEnd'; flap: GluedFlap; divider: string }
  | { key: 'val.flapThroughBoard'; flap: GluedFlap; board: string };

/** How far a flap reaches past its board's outline, at most (mm), across the outline's nearest edge. */
function reachPast(f: GluedFlap, board: P2[]): number {
  let worst = 0;
  for (const q of f.poly) {
    if (insidePoly(q, board)) continue;
    let near = Infinity;
    for (let i = 0; i < board.length; i++) near = Math.min(near, segDist(q, board[i], board[(i + 1) % board.length]));
    worst = Math.max(worst, near);
  }
  return worst;
}
function segDist(q: P2, a: P2, b: P2): number {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  const t = L > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L)) : 0;
  return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
}

/** The fold checks of a design: each flap against the holes of its board, its board's outline and the flaps beside it; the flaps that come in as the box closes against its dividers. */
export function foldIssues(d: Design): FoldIssue[] {
  const out: FoldIssue[] = [];
  const flaps = gluedFlaps(d);
  const closing = closingFlaps(d);
  for (const f of [...flaps, ...closing]) {
    const P = d.panels[f.panel];
    const board = sketchRing(P).map((e) => e.a);
    const t = tOf(d, f.panel);
    // (a tuck may reach past its wall on purpose: a tear strip's pull tab beside it)
    if (f.kind !== 'tuck' && outside(f.poly, board) > AREA) {
      const by = reachPast(f, board);
      if (by > slack(t) + 1e-6) out.push({ key: f.kind ? 'val.dustPast' : 'val.flapPast', flap: f, by: Math.round(by * 10) / 10 });
    }
    // an end flap is in its base's coordinates, not on it: the base's holes are at the other end, or none
    if (f.kind === 'end') continue;
    for (const dt of P.details) {
      if (dt.op !== 'cut' || isOutlineShape(P, dt.id)) continue;
      const covers = detailInstances(dt).some((inst) => shapeContours(inst).some((c) => overlap(f.poly, flattenContour(c, 0.1)) > AREA));
      if (covers) out.push({ key: f.kind ? 'val.dustCovers' : 'val.flapCovers', flap: f, detail: dt.id });
    }
  }
  // closing flaps in one plane run into each other (two dust flaps under a lid, two end flaps in one layer), whichever joint they are from
  for (let i = 0; i < closing.length; i++)
    for (let j = i + 1; j < closing.length; j++) {
      const a = closing[i], b = closing[j];
      if (a.panel !== b.panel || Math.min(a.z1, b.z1) <= Math.max(a.z0, b.z0) + 1e-6) continue;
      // a carton's top end and its bottom end are both in its base's coordinates, each flap a layer of its own: the
      // two stacks meet only on paper (a 20 mm carton on 4 mm board), never in the box
      if (a.kind === 'end' && b.kind === 'end' && a.conn !== b.conn) continue;
      const o = overlap(a.poly, b.poly);
      if (o > AREA && o >= STACK.share * Math.min(polyArea(a.poly), polyArea(b.poly)) && overlapWidth(a.poly, b.poly) > STACK.wide(tOf(d, a.panel)) + 1e-6) out.push({ key: 'val.dustCollide', flap: a, other: b });
    }
  out.push(...dividerHits(d));
  out.push(...flapsThroughBoards(d, flaps));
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

/**
 * Does a joint's glue flap clash where it is folded: reach out past the board it lies on, cover a hole cut there, or lie
 * on another glue flap there (`foldIssues`' `val.flapPast`, `val.flapCovers` and `val.flapsCollide`, for this joint
 * alone)? A joint whose glue flap was
 * the default, not the student's pick, then takes the next kind (`fallBack`, 6 December 2026: with glue flaps the
 * default on card and corrugated, a dice tower's baffles and a pencil box's dividers laid their flaps on each other).
 */
export function flapClashes(d: Design, cid: string): boolean {
  const flaps = gluedFlaps(d);
  const mine = flaps.filter((f) => f.conn === cid);
  for (const f of mine) {
    const P = d.panels[f.panel];
    // out past the board it lies on (`val.flapPast`)
    const board = sketchRing(P).map((e) => e.a);
    if (outside(f.poly, board) > AREA && reachPast(f, board) > slack(tOf(d, f.panel)) + 1e-6) return true;
    for (const dt of P.details) {
      if (dt.op !== 'cut' || isOutlineShape(P, dt.id)) continue;
      if (detailInstances(dt).some((inst) => shapeContours(inst).some((c) => overlap(f.poly, flattenContour(c, 0.1)) > AREA))) return true;
    }
    for (const b of flaps) {
      if (b.conn === cid || b.panel !== f.panel || Math.min(f.z1, b.z1) <= Math.max(f.z0, b.z0) + 1e-6) continue;
      const o = overlap(f.poly, b.poly);
      if (o > AREA && o >= STACK.share * Math.min(polyArea(f.poly), polyArea(b.poly)) && overlapWidth(f.poly, b.poly) > STACK.wide(tOf(d, f.panel)) + 1e-6) return true;
    }
  }
  return false;
}

/**
 * Dividers in the way of the flaps that come in as the box closes (a dust flap or a lid's tab under the lid, a tuck
 * going down inside the front wall, a carton's end flaps; not those closing the floor it stands on): a divider's
 * outline, sampled every half millimetre on its two faces and its middle, in a flap's slab where the flap's outline is,
 * or through it. `by`: how much lower the divider must be to clear it (and DIVIDER_CLEAR more). Where that would leave
 * it under 5 mm tall (a tuck coming up from the floor at its end), `val.flapHitsDividerEnd`: it must move, or end short.
 * `only`: that divider alone.
 */
export function dividerHits(d: Design, only?: string): FoldIssue[] {
  const roles = partRoles(d);
  const dividers = d.order.filter((id) => d.panels[id] && roles.get(id) === 'divider' && (!only || id === only));
  if (!dividers.length) return [];
  const flaps = closingFlapFrames(d);
  if (!flaps.length) return [];
  const out: FoldIssue[] = [];
  for (const id of dividers) {
    const D = d.panels[id];
    const t = tOf(d, id);
    // the outline as it is cut: a groove cut for a flap is out of its way (6 December 2026)
    const ring = ownOutline(D).rings[0].map((e) => e.a);
    const pts: P2[] = [];
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / STEP));
      for (let s = 0; s < n; s++) pts.push({ x: a.x + ((b.x - a.x) * s) / n, y: a.y + ((b.y - a.y) * s) / n });
    });
    const yLo = Math.min(...ring.map((q) => q.y)), yHi = Math.max(...ring.map((q) => q.y));
    // the divider's down, in the world: lowering it moves its outline this way
    const o = toWorld(D.frame, 0, 0, 0), up = v3sub(toWorld(D.frame, 0, 1, 0), o);
    const host = D.place?.host;
    for (const fl of flaps) {
      const { frame, ...f } = fl;
      // the flaps closing the floor it stands on lie under it, as it is meant to
      if (f.owner === id || f.panel === id || (host && f.panel === host)) continue;
      const n = matDir(frame);
      // how a flap's depth (z) changes as the divider goes down 1 mm
      const dz = -v3dot(up, n);
      const across = Math.abs(dz) >= 0.2;
      let worst = -Infinity;
      // a flap along its way down (a tuck inside the wall it ends at): a lower divider keeps its foot where it is, so
      // it must end under the lowest of its points in the flap
      let low = Infinity;
      for (const q of pts)
        for (const z of [0, t / 2, t]) {
          const w = v3sub(toWorld(D.frame, q.x, q.y, z), frame.o);
          const fz = v3dot(w, n);
          if (across) {
            // a flap across its way down: in the box it is clear past the flap's inner face; a divider in the flap, or
            // through it and out of the box (taller than the box), hits it
            const past = dz > 0 ? f.z1 - fz : fz - f.z0;
            if (past <= TOUCH || past > D.h + f.z1 - f.z0) continue;
          } else if (fz < f.z0 - TOUCH || fz > f.z1 - TOUCH) continue;
          if (!insidePoly({ x: v3dot(w, frame.u), y: v3dot(w, frame.v) }, f.poly)) continue;
          // how far down it must go to be clear of the flap on the inside of the box
          if (across) worst = Math.max(worst, (dz > 0 ? f.z1 - fz : fz - f.z0) / Math.abs(dz));
          else low = Math.min(low, q.y);
        }
      if (!across) {
        // where its face crosses the middle of the flap's slab (a slab thinner than the sampling falls between the
        // outline's points): up its height
        const zm = (f.z0 + f.z1) / 2;
        const fzAt = (x: number, y: number, z: number) => v3dot(v3sub(toWorld(D.frame, x, y, z), frame.o), n);
        for (const z of [0, t / 2, t]) {
          const c0 = fzAt(0, 0, z), ax = fzAt(1, 0, z) - c0, ay = fzAt(0, 1, z) - c0;
          if (Math.abs(ax) < 1e-6) continue;
          for (let y = yLo; y <= yHi; y += STEP) {
            const x = (zm - c0 - ay * y) / ax;
            if (y >= low || !insidePoly({ x, y }, ring)) continue;
            const w = v3sub(toWorld(D.frame, x, y, z), frame.o);
            if (insidePoly({ x: v3dot(w, frame.u), y: v3dot(w, frame.v) }, f.poly)) low = y;
          }
        }
      }
      // (sampled every half millimetre: the flap may begin that much lower)
      if (!across && low < Infinity) worst = low - STEP <= 0 ? Infinity : D.h - low + STEP;
      if (worst === -Infinity) continue;
      if (worst === Infinity || worst + DIVIDER_CLEAR >= D.h - 5) out.push({ key: 'val.flapHitsDividerEnd', flap: f, divider: id });
      else out.push({ key: 'val.flapHitsDivider', flap: f, divider: id, by: Math.ceil((worst + DIVIDER_CLEAR) * 10) / 10 });
    }
  }
  return out;
}

/** The id a groove cut in a divider for a flap starts with (`grooveUnderFlaps` makes and remakes them). */
export const GROOVE = 'groove:';

/**
 * Where the flaps that come in as the box closes would be in a divider's way, as grooves down from its top edge, in the
 * divider's own coordinates: `x0`..`x1` along it and down to `y` (DIVIDER_CLEAR off the flap all round). The owner,
 * 6 December 2026: a flap in the divider's way lowered the whole divider; a groove for the flap keeps it as tall as the
 * walls let it be. A flap that comes up from the floor (a groove would leave under 5 mm) is left for the check to name.
 * Its board's face is sampled every half millimetre, on its two faces and its middle, without its grooves.
 */
export function flapGrooves(d: Design, id: string): { x0: number; x1: number; y: number }[] {
  const D = d.panels[id];
  if (!D) return [];
  const flaps = closingFlapFrames(d);
  if (!flaps.length) return [];
  const t = tOf(d, id);
  const ring = sketchRing(D).map((e) => e.a);
  const xs = ring.map((q) => q.x), ys = ring.map((q) => q.y);
  const xLo = Math.min(...xs), xHi = Math.max(...xs), yLo = Math.min(...ys), yHi = Math.max(...ys);
  const host = D.place?.host;
  const cols = Math.max(1, Math.round((xHi - xLo) / STEP));
  // the lowest point of each column in some flap
  const low: number[] = new Array(cols + 1).fill(Infinity);
  for (const fl of flaps) {
    const { frame, ...f } = fl;
    if (f.owner === id || f.panel === id || (host && f.panel === host)) continue;
    const n = matDir(frame);
    const col = (x: number) => Math.max(0, Math.min(cols, Math.round(((x - xLo) / (xHi - xLo || 1)) * cols)));
    // where its face crosses the middle of the flap's slab (a slab thinner than the sampling falls between the columns,
    // as `dividerHits` finds it): up its height
    const zm = (f.z0 + f.z1) / 2;
    const fzAt = (x: number, y: number, z: number) => v3dot(v3sub(toWorld(D.frame, x, y, z), frame.o), n);
    for (const z of [0, t / 2, t]) {
      const c0 = fzAt(0, 0, z), ax = fzAt(1, 0, z) - c0, ay = fzAt(0, 1, z) - c0;
      if (Math.abs(ax) < 1e-6) continue;
      for (let y = yLo; y <= yHi + 1e-9; y += STEP) {
        const x = (zm - c0 - ay * y) / ax;
        if (x < xLo - 1e-6 || x > xHi + 1e-6 || !insidePoly({ x: Math.min(xHi - 1e-6, Math.max(xLo + 1e-6, x)), y }, ring)) continue;
        const w = v3sub(toWorld(D.frame, x, y, z), frame.o);
        if (!insidePoly({ x: v3dot(w, frame.u), y: v3dot(w, frame.v) }, f.poly)) continue;
        const i = col(x);
        low[i] = Math.min(low[i], y);
      }
    }
    for (let i = 0; i <= cols; i++) {
      const x = xLo + ((xHi - xLo) * i) / cols;
      for (let y = yLo; y <= yHi + 1e-9 && y < low[i]; y += STEP) {
        if (!insidePoly({ x, y }, ring)) continue;
        for (const z of [0, t / 2, t]) {
          const w = v3sub(toWorld(D.frame, x, y, z), frame.o);
          const fz = v3dot(w, n);
          if (fz < f.z0 + TOUCH || fz > f.z1 - TOUCH) continue;
          if (!insidePoly({ x: v3dot(w, frame.u), y: v3dot(w, frame.v) }, f.poly)) continue;
          low[i] = Math.min(low[i], y);
          break;
        }
      }
    }
  }
  const out: { x0: number; x1: number; y: number }[] = [];
  for (let i = 0; i <= cols; i++) {
    if (low[i] === Infinity) continue;
    let j = i, y = low[i];
    while (j + 1 <= cols && low[j + 1] < Infinity) y = Math.min(y, low[++j]);
    const x0 = xLo + ((xHi - xLo) * i) / cols, x1 = xLo + ((xHi - xLo) * j) / cols;
    // a sampled column may miss the flap by a step either side, and its bottom by one
    const g = { x0: Math.max(xLo, x0 - STEP - DIVIDER_CLEAR), x1: Math.min(xHi, x1 + STEP + DIVIDER_CLEAR), y: Math.floor((y - STEP - DIVIDER_CLEAR) * 10) / 10 };
    if (g.y - yLo >= 5) out.push(g);
    i = j;
  }
  // no sliver of board thinner than a web: a groove that nearly reaches an end runs off it, two nearly meeting are one
  const web = minWeb(matOf(d, id));
  const merged: typeof out = [];
  for (const g of out) {
    const last = merged[merged.length - 1];
    if (last && g.x0 - last.x1 < web) Object.assign(last, { x1: g.x1, y: Math.min(last.y, g.y) });
    else merged.push({ ...g });
  }
  for (const g of merged) {
    if (g.x0 - xLo < web) g.x0 = xLo - 1;
    if (xHi - g.x1 < web) g.x1 = xHi + 1;
  }
  return merged;
}

/**
 * Glue flaps folded into a board standing on the board they lie on (DIVIDER_JOINTS_PLAN.md step 6): a divider's foot
 * flap under another divider or a wall, an end flap into a neighbour 7 mm away, a tray's corner flap through a divider
 * standing along it. Each board standing square on the flap's board is cut through the middle of the flap's slab (its
 * outline as cut, joints and all: a divider stood on a corner flap is cut back clear of it) and the flap is checked
 * against that section.
 */
export function flapsThroughBoards(d: Design, flaps: GluedFlap[] = gluedFlaps(d)): FoldIssue[] {
  const out: FoldIssue[] = [];
  const guides = constructionSet(d);
  const sections = new Map<string, P2[][]>();
  for (const f of flaps) {
    const P = d.panels[f.panel];
    if (!P || f.kind) continue;
    const mP = matDir(P.frame);
    const zm = (f.z0 + f.z1) / 2;
    for (const q of d.order) {
      const Q = d.panels[q];
      if (!Q || q === f.owner || q === f.panel || guides.has(q)) continue;
      // dividers' joints only (DIVIDER_JOINTS_PLAN.md): a divider's flap, or a flap a divider stands in. Other
      // constructions lay their own flaps where they belong (a lid's lip, a tower's baffles) and are checked by theirs
      if (!d.panels[f.owner]?.divider && !Q.divider) continue;
      const cos = v3dot(matDir(Q.frame), mP);
      const key = `${f.panel}|${q}|${zm.toFixed(3)}`;
      let sec = sections.get(key);
      if (!sec) {
        // square to the flap's board: cut through the flap's slab; lying flat beside it (a divider along a wall, in
        // the wall's corner flap): its outline, where its slab and the flap's share a depth
        sec = Math.abs(cos) < 0.05 ? section(d, P.frame, Q.id, zm) : Math.abs(cos) > 0.999 ? flatOn(d, P.frame, Q.id, f.z0, f.z1) : [];
        sections.set(key, sec);
      }
      // more than a flap's tip in a corner (a slat's flap ends tapered where a wall's edge sits on the base: a
      // millimetre or two of it, as long ago): the overlap reaches further along than a few thicknesses
      const reach = Math.max(3, 2 * (f.z1 - f.z0));
      const hit = sec.some((quad) => overlap(f.poly, quad) > AREA && overlapExtent(f.poly, quad) > reach);
      if (hit) out.push({ key: 'val.flapThroughBoard', flap: f, board: q });
    }
  }
  return out;
}

/** Where board `id` (its outline as cut) crosses the plane `z` deep into the frame's board: quads in that board's coordinates. */
function section(d: Design, F: Frame, id: string, z: number): P2[][] {
  const Q = d.panels[id];
  const tQ = tOf(d, id);
  const m = matDir(F);
  const h = (x: number, y: number) => v3dot(v3sub(toWorld(Q.frame, x, y, tQ / 2), F.o), m) - z;
  const rings = panelOutlines(Q, panelNotches(d, Q));
  const out: P2[][] = [];
  // the ring's crossings of the plane, paired along the line h = 0 (the line's direction in Q's plane)
  const hx = h(1, 0) - h(0, 0), hy = h(0, 1) - h(0, 0);
  if (Math.hypot(hx, hy) < 1e-9) return out;
  const dir = { x: -hy, y: hx };
  const cuts: P2[] = [];
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      const ha = h(a.x, a.y), hb = h(b.x, b.y);
      if ((ha < 0) === (hb < 0)) continue;
      const k = ha / (ha - hb);
      cuts.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    }
  cuts.sort((p, q) => p.x * dir.x + p.y * dir.y - (q.x * dir.x + q.y * dir.y));
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const a = cuts[i], b = cuts[i + 1];
    const pts = [a, b].flatMap((p) => [0, tQ].map((zz) => toLocal(F, toWorld(Q.frame, p.x, p.y, zz))));
    // a convex quad: a0 a1 b1 b0
    out.push([pts[0], pts[1], pts[3], pts[2]]);
  }
  return out;
}

/** A board lying flat on frame `F`'s plane (parallel), its outline as cut there, when its slab shares depths z0..z1 with it. */
function flatOn(d: Design, F: Frame, id: string, z0: number, z1: number): P2[][] {
  const Q = d.panels[id];
  const m = matDir(F);
  const zs = [0, tOf(d, id)].map((z) => v3dot(v3sub(toWorld(Q.frame, 0, 0, z), F.o), m));
  if (Math.min(z1, Math.max(...zs)) - Math.max(z0, Math.min(...zs)) <= TOUCH) return [];
  return panelOutlines(Q, panelNotches(d, Q)).map((r) => r.map((p) => toLocal(F, toWorld(Q.frame, p.x, p.y, 0))));
}
