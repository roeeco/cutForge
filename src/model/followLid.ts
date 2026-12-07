// A lid that follows the walls (the owner, 5 December 2026): grown from a box wall's top edge, it runs over the box
// along the tops of the walls beside it, whatever their outline: sloped, a gable, stepped or curved. It is a chain of
// boards folded one off the next (one piece: scored folds on card, living hinges on plywood), one board for each
// straight run of the side walls' tops, each laid on them; a curve is followed in short runs. At the far wall it locks:
// on card a lip folded down inside the far wall with a tab through a slot in it (*Tab and slot*), a plain lip
// (*Tuck flap*), or nothing (*Rests on the walls*); on plywood it rests, or a lip board finger-jointed under its far
// edge stops inside the far wall (*Lip inside the front*).
//
// The boards are made with the ordinary grow (`growPanel`), so the cut plan, the nets, the bends and the export treat
// them as any grown board. Each board is aimed and sized from where the one before it actually ends once the design is
// solved, so the chain keeps to the outline whatever the material's fold or living hinge does at each bend.
import type { Design, FollowLock, MaterialKind, Panel, V3, WallInsert } from './types';
import { deletePanel, growPanel, MIN_PANEL, newId, parentConnection, setConnection, setWallCorner, solve } from './ops';
import { trayRing } from './cartons';
import { findEdge, panelEdges, segDir, segLength } from './edges';
import { toLocal, toWorld } from './frame';
import { fromHinge, hingeOf } from './hinge';
import { matOf, tOf } from './materials';

export type { FollowLock };
/** The ways a material's following lid can lock, the default first. */
export const followLocks = (kind: MaterialKind): FollowLock[] => (kind === 'plywood' ? ['rest', 'lip'] : ['tab', 'tuck', 'rest']);

/** A point seen from the side of the box: `s` across the box from the hinge wall's outer face, `y` up. */
type SV = { s: number; y: number };

type Setup = { tray: string; hinge: string; sides: string[]; front: string; fwd: V3; o: V3; t: number; hingeY: number };

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const normal = (p: Panel): V3 => {
  const { u, v } = p.frame;
  const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};
const deg = (r: number) => (r * 180) / Math.PI;
const rad = (g: number) => (g * Math.PI) / 180;

/**
 * The box a wall's top edge would hinge a following lid on: the walls beside it (standing across the hinge, whose
 * tops it rests on), the far wall facing it, and the direction across the box. Null when the edge is not a box wall's
 * level top edge, or the box has no walls beside it or no far wall.
 */
function setup(d: Design, wallId: string, edge: string): Setup | null {
  const W = d.panels[wallId];
  const c = parentConnection(d, wallId);
  const tr = c?.trayId ? d.trays?.[c.trayId] : undefined;
  if (!W || !tr || tr.lidOf || W.sketch.kind !== 'wall' || (findEdge(W, edge)?.key ?? edge) !== 'e2') return null;
  const e = findEdge(W, 'e2');
  if (!e) return null;
  // its top edge must be level: the lid turns about it
  const a = toWorld(W.frame, e.a.x, e.a.y), b = toWorld(W.frame, e.b.x, e.b.y);
  if (Math.abs(a[1] - b[1]) > 0.5) return null;
  // across the box: the hinge wall's normal, turned to point into the box (towards the base's middle)
  const B = d.panels[tr.baseId];
  let fwd = normal(W);
  fwd = [fwd[0], 0, fwd[2]];
  const fl = Math.hypot(fwd[0], fwd[2]) || 1;
  fwd = [fwd[0] / fl, 0, fwd[2] / fl];
  const mid = toWorld(B.frame, B.w / 2, B.h / 2);
  if (dot(sub(mid, W.frame.o), fwd) < 0) fwd = [-fwd[0], 0, -fwd[2]];
  const t = tOf(d, wallId);
  // s = 0 on the hinge wall's outer face
  const faces = [0, t].map((z) => dot(toWorld(W.frame, 0, 0, z), fwd));
  const o: V3 = [fwd[0] * Math.min(...faces), 0, fwd[2] * Math.min(...faces)];
  const sides: string[] = [];
  let front: string | null = null, far = -Infinity;
  for (const r of trayRing(d, tr)) {
    if (r.wall === wallId) continue;
    const X = d.panels[r.wall];
    if (!X || X.sketch.kind !== 'wall') continue;
    const k = Math.abs(dot(normal(X), fwd));
    if (k < 0.02) sides.push(r.wall);
    else if (k > 0.98) {
      const s = dot(sub(X.frame.o, o), fwd);
      if (s > far) (far = s), (front = r.wall);
    }
  }
  if (!sides.length || !front) return null;
  return { tray: tr.id, hinge: wallId, sides, front, fwd, o, t, hingeY: Math.max(a[1], b[1]) };
}

const sv = (S: Setup, p: V3): SV => ({ s: dot(sub(p, S.o), S.fwd), y: p[1] });

/**
 * A wall's top outline seen from the side, from the hinge wall towards the far wall: the highest point of its outline
 * at each place across the box (its top edge, a gable's points, a curve's facets, a rounded corner).
 */
function wallTop(d: Design, S: Setup, id: string): SV[] {
  const X = d.panels[id];
  const z = tOf(d, id) / 2;
  const segs = panelEdges(X).map((e) => [e.a, e.b].map((q) => sv(S, toWorld(X.frame, q.x, q.y, z))) as [SV, SV]);
  const ss = [...new Set(segs.flatMap(([a, b]) => [a.s, b.s]).map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  const out: SV[] = [];
  for (const s of ss) {
    let y = -Infinity;
    for (const [a, b] of segs) {
      const lo = Math.min(a.s, b.s), hi = Math.max(a.s, b.s);
      if (s < lo - 1e-3 || s > hi + 1e-3) continue;
      y = Math.max(y, hi - lo < 1e-6 ? Math.max(a.y, b.y) : a.y + ((b.y - a.y) * (s - a.s)) / (b.s - a.s));
    }
    if (y > -Infinity) out.push({ s, y });
  }
  return out;
}

/** Height of an outline (sorted by s) at s, held level past its ends. */
function at(line: SV[], s: number): number {
  if (!line.length) return 0;
  if (s <= line[0].s) return line[0].y;
  for (let i = 1; i < line.length; i++)
    if (s <= line[i].s) {
      const a = line[i - 1], b = line[i];
      const k = b.s - a.s < 1e-9 ? 1 : (s - a.s) / (b.s - a.s);
      return a.y + (b.y - a.y) * k;
    }
  return line[line.length - 1].y;
}

/**
 * The runs a lid's boards make along an outline: from each point, on to the farthest one the outline stays within
 * `tol` of the straight line to; then a run shorter than a board can be is merged with its neighbour (the point
 * between them that matters least goes).
 */
function runs(p: SV[], tol: number, short: number): SV[] {
  const off = (a: SV, b: SV, q: SV) => Math.abs((b.s - a.s) * (a.y - q.y) - (a.s - q.s) * (b.y - a.y)) / (Math.hypot(b.s - a.s, b.y - a.y) || 1);
  const dev = (i: number, j: number) => {
    let w = 0;
    for (let k = i + 1; k < j; k++) w = Math.max(w, off(p[i], p[j], p[k]));
    return w;
  };
  const keep = [0];
  for (let i = 0; i < p.length - 1; ) {
    let j = i + 1;
    while (j + 1 < p.length && dev(i, j + 1) <= tol) j++;
    keep.push(j);
    i = j;
  }
  const pts = keep.map((k) => p[k]);
  const len = (a: SV, b: SV) => Math.hypot(b.s - a.s, b.y - a.y);
  for (let guard = 0; guard < 200 && pts.length > 2; guard++) {
    const k = pts.findIndex((q, i) => i > 0 && len(pts[i - 1], q) < short);
    if (k < 0) break;
    const cand = [k - 1, k].filter((x) => x > 0 && x < pts.length - 1);
    if (!cand.length) break;
    const cost = (x: number) => off(pts[x - 1], pts[x + 1], pts[x]);
    pts.splice(cand.reduce((m, c) => (cost(c) < cost(m) ? c : m)), 1);
  }
  return pts;
}

/** Where a following lid would run: the tops it lies on, its outline over the box, and the far wall's faces. */
export type FollowPlan = { setup: Setup; top: SV[]; path: SV[]; frontIn: number; frontOut: number; frontTop: number; floor: number; level: boolean };

/** A lid that ends inside the far wall (a lip goes down inside it), or on it. */
const endsInside = (lock: FollowLock) => lock === 'tuck' || lock === 'lip';

/**
 * Plan a following lid off this wall's top edge: the side walls' tops (the higher where two differ, and the far wall's
 * where the lid lies on it), simplified to the runs the lid's boards make, from the hinge wall's inner face to the far
 * wall's outer face (or inside it, for a lip that goes down inside). `level`: the tops are flat at the hinge's height,
 * where an ordinary lid closes the box as well.
 */
export function followPlan(d: Design, wallId: string, edge: string, lock: FollowLock = 'rest'): FollowPlan | null {
  const S = setup(d, wallId, edge);
  if (!S) return null;
  const F = d.panels[S.front];
  const tF = tOf(d, S.front);
  const fs = [0, tF].map((z) => dot(sub(toWorld(F.frame, 0, 0, z), S.o), S.fwd));
  const frontIn = Math.min(...fs), frontOut = Math.max(...fs);
  const frontTop = Math.max(...panelEdges(F).map((e) => toWorld(F.frame, e.a.x, e.a.y)[1]));
  const B = d.panels[d.trays[S.tray].baseId];
  const floor = Math.max(...[0, tOf(d, B.id)].map((z) => toWorld(B.frame, 0, 0, z)[1]));
  const lines = S.sides.map((id) => wallTop(d, S, id)).filter((l) => l.length > 1);
  if (!lines.length) return null;
  const s0 = S.t, s1 = endsInside(lock) ? frontIn - S.t - matOf(d, wallId).clearance : frontOut;
  if (s1 - s0 < 2 * MIN_PANEL) return null;
  // every point of either outline in the span, and its ends; the higher outline where they differ; the far wall's top
  // where the lid lies on it
  const ss = [...new Set([s0, s1, ...lines.flatMap((l) => l.map((p) => p.s)).filter((s) => s > s0 && s < s1), ...(s1 > frontIn ? [frontIn] : [])])].sort((a, b) => a - b);
  const top = ss.map((s) => ({ s, y: Math.max(...lines.map((l) => at(l, s)), s >= frontIn - 1e-6 ? frontTop : -Infinity) }));
  const level = top.every((p) => Math.abs(p.y - S.hingeY) < 0.5);
  // the runs of the lid's boards: within the material's tolerance of the tops, none shorter than a board can be
  const kind = matOf(d, wallId).kind;
  const path = runs(top, kind === 'plywood' ? Math.max(0.8, S.t / 3) : 0.4, Math.max(MIN_PANEL, 2 * S.t));
  return { setup: S, top, path, frontIn, frontOut, frontTop, floor, level };
}

/** Can a following lid be grown from this edge (a box wall's level top edge, with walls beside it and one across)? */
export const canFollow = (d: Design, wallId: string, edge: string): boolean => !!followPlan(d, wallId, edge);

/** Is any wall beside the hinge not level with it (a slope, a gable, a curve): then the lid that follows is the one that closes the box. */
export function followNeeded(d: Design, wallId: string, edge: string): boolean {
  const p = followPlan(d, wallId, edge);
  return !!p && !p.level;
}

/** A board's underside seen from the side, along its middle: the face nearer the box's floor, from its start to its far end. */
function underside(d: Design, S: Setup, id: string): { a: SV; b: SV } {
  const P = d.panels[id];
  const t = tOf(d, id);
  const face = (z: number) => ({ a: sv(S, toWorld(P.frame, P.w / 2, 0, z)), b: sv(S, toWorld(P.frame, P.w / 2, P.h, z)) });
  const f0 = face(0), f1 = face(t);
  return f0.a.y + f0.b.y < f1.a.y + f1.b.y ? f0 : f1;
}

/** A board's corners seen from the side (both faces, both ends, along its middle). */
function corners(d: Design, S: Setup, id: string): SV[] {
  const P = d.panels[id];
  return [0, tOf(d, id)].flatMap((z) => [0, P.h].map((y) => sv(S, toWorld(P.frame, P.w / 2, y, z))));
}

export type FollowLid = { lid: string; boards: string[]; lip: string | null };

/** The tongue of *Tab and slot*: how far it reaches past the lip, and the room it needs inside the far wall. */
const TONGUE = 8;

/**
 * Grow a following lid off this wall's top edge, locked as asked (one edit; the caller's `apply` makes it one undo
 * step). The hinge wall is raised where the lid would otherwise sink into the side walls (by up to twice its
 * thickness, so the lid lies on them). Returns its boards, the first being the lid (it carries `followLid`), or null when it cannot
 * be made.
 */
export function addFollowLid(d: Design, wallId: string, edge: string, lock: FollowLock): FollowLid | null {
  const plan = followPlan(d, wallId, edge, lock);
  if (!plan) return null;
  const { setup: S, path, top } = plan;
  const m = matOf(d, wallId);
  if (!followLocks(m.kind).includes(lock)) return null;
  const W = d.panels[wallId];
  const boards: { id: string; cid: string; want: SV }[] = [];
  let raised = 0;
  // a board aimed from where it really starts (where the fold puts it, its thickness) at where its underside should end
  const aim = (k: number) => {
    const b = boards[k];
    for (let i = 0; i < 6; i++) {
      const u = underside(d, S, b.id);
      const now = deg(Math.atan2(u.b.y - u.a.y, u.b.s - u.a.s));
      const to = deg(Math.atan2(b.want.y - u.a.y, b.want.s - u.a.s));
      const len = Math.hypot(b.want.y - u.a.y, b.want.s - u.a.s);
      if (Math.abs(to - now) < 0.02 && Math.abs(len - d.panels[b.id].h) < 0.02) return;
      // a larger hinge angle turns the board up, off the wall and off the board before alike
      const c = d.connections[b.cid];
      setConnection(d, b.cid, fromHinge(hingeOf(c.angle, c.dir) + to - now));
      d.panels[b.id].h = Math.max(MIN_PANEL, len);
      solve(d);
    }
  };
  // how far a board's underside dips below the tops it spans, past its far end's run (a fold starts the board after it
  // a thickness down, and over a ridge a little back from it); the outline's own points in its span are checked too
  const sinks = (k: number) => {
    const u = underside(d, S, boards[k].id);
    const lo = Math.min(u.a.s, u.b.s), hi = Math.max(u.a.s, u.b.s);
    const y = (x: number) => u.a.y + ((u.b.y - u.a.y) * (x - u.a.s)) / (u.b.s - u.a.s || 1);
    const xs = [lo, ...top.filter((p) => p.s > lo && p.s < hi).map((p) => p.s)];
    return Math.max(...xs.map((x) => at(top, x) - y(x)));
  };
  for (let k = 1; k < path.length; k++) {
    const from = path[k - 1], want = { ...path[k] };
    const theta = deg(Math.atan2(want.y - from.y, want.s - from.s));
    const before = boards.length ? deg(Math.atan2(from.y - path[k - 2].y, from.s - path[k - 2].s)) : 0;
    const h0 = fromHinge(boards.length ? 180 + theta - before : 90 + theta);
    const parent = boards.length ? boards[boards.length - 1].id : wallId;
    const g = growPanel(d, parent, 'e2', { height: Math.max(MIN_PANEL, Math.hypot(want.y - from.y, want.s - from.s)), angle: h0.angle, dir: h0.dir, kind: 'fold' });
    if (!g) return undo(d, boards.map((b) => b.id), wallId, raised);
    boards.push({ id: g.panelId, cid: g.connectionId, want });
    // marked at once: no closure or arched lid is made of it while it is built
    if (boards.length === 1) d.panels[g.panelId].followLid = { tray: S.tray, lock };
    solve(d);
    const i = boards.length - 1;
    aim(i);
    // the lid lies on the walls, never in them: where a board starts below their tops, what it starts from goes up
    // (the hinge wall for the first board, by up to twice its thickness; the board before for the others)
    for (let n = 0; n < 4; n++) {
      const lift = sinks(i);
      if (lift <= 0.05) break;
      if (i === 0) {
        if (W.sketch.kind !== 'wall' || raised + lift > 2 * S.t + 1) break;
        raised += lift;
        for (const c of ['tl', 'tr'] as const) {
          const o = W.sketch.corners?.[c];
          setWallCorner(d, wallId, c, { dx: o?.dx ?? 0, dy: (o?.dy ?? 0) + lift });
        }
        solve(d);
      } else {
        boards[i - 1].want = { s: boards[i - 1].want.s, y: boards[i - 1].want.y + lift };
        aim(i - 1);
      }
      aim(i);
    }
  }
  if (!boards.length) return null;
  const ids = boards.map((b) => b.id);
  let lip: string | null = null;
  let slot: string | null = null;
  if (lock !== 'rest') {
    const u = underside(d, S, ids[ids.length - 1]);
    lip = addLip(d, plan, ids[ids.length - 1], deg(Math.atan2(u.b.y - u.a.y, u.b.s - u.a.s)), lock);
    if (!lip) return undo(d, ids, wallId, raised);
    if (lock === 'tab') slot = tabAndSlot(d, lip, S.front);
  }
  d.panels[ids[0]].followLid = { tray: S.tray, lock, ...(lip ? { lip } : {}), ...(raised > 0 ? { raised: Math.round(raised * 100) / 100 } : {}), ...(slot ? { slot: { wall: S.front, detail: slot } } : {}) };
  solve(d);
  return { lid: ids[0], boards: ids, lip };
}

/**
 * The lip at the far wall: on card folded straight down off the lid's last board, inside the far wall (*Tuck flap*)
 * or outside it with a tongue through a slot in it (*Tab and slot*); on plywood a board finger-jointed square under
 * the lid's far edge, just inside the far wall (*Lip inside the front*). The last board is lengthened or shortened to
 * put it there. Null when the far wall is too low for it.
 */
function addLip(d: Design, plan: FollowPlan, last: string, prev: number, lock: FollowLock): string | null {
  const S = plan.setup;
  const m = matOf(d, last);
  const end = underside(d, S, last).b.y;
  // how long: above the floor, and for a tongue, the slot below the far wall's top and room for it inside
  const room = end - plan.floor - 2;
  const most = lock === 'lip' ? 12 : 18;
  const len = lock === 'tab' ? Math.min(most, room - TONGUE - 1) : Math.min(most, room);
  if (len < MIN_PANEL || (lock === 'tab' && end - len > plan.frontTop - 3)) return null;
  const h = lock === 'lip' ? fromHinge(90) : fromHinge(180 + (-90 - prev));
  // a plywood lip stands inside the box: between the side walls, a fit's clearance off each (a lid lying on them is as
  // wide as the box, and a lip as wide would run through them)
  const span = lock === 'lip' ? betweenSides(d, S, last, m.clearance) : null;
  const g = growPanel(d, last, 'e2', { height: len, angle: h.angle, dir: h.dir, kind: lock === 'lip' ? 'finger' : 'fold', ...(span ? { span } : {}) });
  if (!g) return null;
  solve(d);
  // its face against the far wall: inside it (tuck, lip) or outside it (tab), the fit clearance off
  for (let i = 0; i < 3; i++) {
    const cs = corners(d, S, g.panelId).map((p) => p.s);
    const gap = lock === 'tab' ? plan.frontOut + m.clearance - Math.min(...cs) : plan.frontIn - m.clearance - Math.max(...cs);
    if (Math.abs(gap) < 0.05) break;
    d.panels[last].h = Math.max(MIN_PANEL, d.panels[last].h + gap / (Math.cos(rad(prev)) || 1));
    solve(d);
  }
  return g.panelId;
}

/**
 * The part of a board's far edge (`e2`) between the side walls' inner faces, `gap` off each, as a span along the edge;
 * null when no side wall stands under it (the edge is inside them already).
 */
function betweenSides(d: Design, S: Setup, id: string, gap: number): [number, number] | null {
  const B = d.panels[id];
  const e = findEdge(B, 'e2');
  if (!e) return null;
  const L = segLength(e), u = segDir(e);
  const along = (p: V3) => {
    const q = toLocal(B.frame, p);
    return (q.x - e.a.x) * u.x + (q.y - e.a.y) * u.y;
  };
  let lo = 0, hi = L;
  for (const w of S.sides) {
    const X = d.panels[w];
    if (!X) continue;
    for (const z of [0, tOf(d, w)]) {
      const s = along(toWorld(X.frame, 0, 0, z));
      if (s > 0 && s < L / 2) lo = Math.max(lo, s + gap);
      else if (s < L && s >= L / 2) hi = Math.min(hi, s - gap);
    }
  }
  return (lo > 1e-3 || hi < L - 1e-3) && hi - lo >= MIN_PANEL ? [lo, hi] : null;
}

/** Take back what was made: the boards, and the hinge wall lowered as much as it was raised. */
function undo(d: Design, boards: string[], wallId?: string, raised = 0): null {
  for (const id of [...boards].reverse()) if (d.panels[id]) deletePanel(d, id);
  if (wallId && raised > 0) lowerHinge(d, wallId, raised);
  return null;
}

/** The hinge wall's top lowered by `by` mm (a following lid taken off gives back what it raised). */
export function lowerHinge(d: Design, wallId: string, by: number) {
  const W = d.panels[wallId];
  if (W?.sketch.kind !== 'wall') return;
  for (const c of ['tl', 'tr'] as const) {
    const o = W.sketch.corners?.[c];
    setWallCorner(d, wallId, c, { dx: o?.dx ?? 0, dy: (o?.dy ?? 0) - by });
  }
  solve(d);
}

/** *Tab and slot*: a tongue on the lip's free edge, and a slot in the far wall where the tongue's root meets it. */
function tabAndSlot(d: Design, lip: string, front: string): string | null {
  const L = d.panels[lip], F = d.panels[front];
  if (L.sketch.kind !== 'wall') return null;
  const w = Math.min(30, Math.max(10, L.w * 0.3));
  const a = 0.5 - w / 2 / L.w, b = 0.5 + w / 2 / L.w;
  // e2 runs from the top right corner to the top left: the tongue in its middle, pushed out TONGUE mm, its corners eased
  const ins: WallInsert[] = [
    { id: newId('i'), edge: 'e2', t: a, off: 0 },
    { id: newId('i'), edge: 'e2', t: a + 1 / L.w, off: TONGUE },
    { id: newId('i'), edge: 'e2', t: b - 1 / L.w, off: TONGUE },
    { id: newId('i'), edge: 'e2', t: b, off: 0 },
  ];
  L.sketch = { ...L.sketch, inserts: [...(L.sketch.inserts ?? []), ...ins] };
  solve(d);
  // the slot: a slit across the far wall where the tongue's root is, as wide as the tongue and the fit clearance
  const m = matOf(d, front);
  const q = toLocal(F.frame, toWorld(L.frame, L.w / 2, L.h, tOf(d, lip) / 2));
  const id = newId('d');
  F.details.push({ id, shape: 'rect', op: 'cut', cx: q.x, cy: q.y, w: w + 2 * Math.max(0.5, m.clearance), h: Math.max(1.5, 3 * tOf(d, front)) });
  return id;
}

/** A following lid taken off: its hinge wall lowered as much as it raised it, the slot its tab went into closed. */
export function followLidGone(d: Design, rec: NonNullable<Panel['followLid']>, hinge: string | undefined) {
  if (rec.slot) {
    const F = d.panels[rec.slot.wall];
    if (F) F.details = F.details.filter((x) => x.id !== rec.slot!.detail);
  }
  if (hinge && rec.raised) lowerHinge(d, hinge, rec.raised);
}
