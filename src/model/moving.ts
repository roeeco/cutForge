// The two ways a board can be made to move (the owner, 25 December 2026: "only two actual working mechanisms, slot based
// slider and rotational axis; discard the others or replan them"): it turns on a pin, or it slides on two pins in a slot.
// Here is what the card and the stage's handles do with them: which boards it can move on, starting it where the board
// lies, and moving the pin, the board or an end of the slot, always kept where the cuts hold. The older kinds (rails, a
// standing foot, a one-pin slot, hinges as motions, gears) are not offered any more; a saved design that has one opens
// and is cut as before (`motion.ts` still makes them).
import type { Design, MotionSpec, P2, Panel, SlideMotion, SpinMotion, V3 } from './types';
import { insidePoly } from './flapRoom';
import { segDistPoint } from '../geom/vec';
import { v3cross, v3dot, v3norm } from '../geom/v3';
import { matDir, toLocal, toWorld } from './frame';
import { matOf, minWeb } from './materials';
import { panelPoly2D } from './motionChecks';
import { addSlideMotion, addSpinMotion, canMountMotion, removeMotion, slotFit, updateMotionPlacement } from './motion';
import { constructionSet, netRoot } from './place';

export type MoveKind = 'spin' | 'slide';
export const MOVE_KINDS: readonly MoveKind[] = ['spin', 'slide'];

const r2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

/** Which of the two a motion is; null for the older kinds. */
export function moveKindOf(m: MotionSpec): MoveKind | null {
  return m.kind === 'spin' ? 'spin' : m.kind === 'slide' && m.style === 'slot' ? 'slide' : null;
}

/** The motion that moves this board, itself or with the boards it is folded or joined up with. */
export function motionOf(d: Design, panelId: string): MotionSpec | undefined {
  const all = Object.values(d.motions ?? {});
  const own = all.find((m) => m.moverId === panelId);
  if (own || !all.length || !d.panels[panelId]) return own;
  const root = netRoot(d, panelId);
  return all.find((m) => netRoot(d, m.moverId) === root && netRoot(d, m.anchorId) !== root);
}

/** Motions of other boards on this one. */
export function motionsOn(d: Design, panelId: string): MotionSpec[] {
  return Object.values(d.motions ?? {}).filter((m) => m.anchorId === panelId);
}

const otherBoards = (d: Design, panelId: string): string[] => {
  const guides = constructionSet(d), root = netRoot(d, panelId);
  return d.order.filter((id) => d.panels[id] && !d.panels[id].mechHelper && !guides.has(id) && netRoot(d, id) !== root);
};

/** The boards this one can be made to move on, those it lies over first. */
export function movableOn(d: Design, panelId: string): string[] {
  const p = d.panels[panelId];
  if (!p || p.mechHelper) return [];
  const can = otherBoards(d, panelId).filter((id) => canMountMotion(d, id, panelId));
  const over = can.filter((id) => liesOn(d, id, panelId));
  return [...over, ...can.filter((id) => !over.includes(id))];
}

/** Why a board cannot be made to move: there is no other board, or the others stand on this one. */
export function whyNotMovable(d: Design, panelId: string): 'noBoard' | 'carries' | null {
  if (movableOn(d, panelId).length) return null;
  return otherBoards(d, panelId).length ? 'carries' : 'noBoard';
}

/** Where a board lies flat over another: its middle on that one, and how it is turned on it. Null when it is beside it, or tilted. */
export function liesOn(d: Design, anchorId: string, moverId: string): { at: P2; angleDeg: number } | null {
  const A = d.panels[anchorId], B = d.panels[moverId];
  if (!A || !B) return null;
  const n = v3norm(matDir(A.frame));
  if (v3dot(n, v3norm(matDir(B.frame))) < 0.999) return null;
  const c = moverMiddle(d, moverId);
  const at = toLocal(A.frame, toWorld(B.frame, c.x, c.y));
  if (!insidePoly(at, panelPoly2D(A))) return null;
  const u = v3norm(A.frame.u), v = v3norm(v3cross(n, u)), bu = v3norm(B.frame.u);
  return { at: { x: r2(at.x), y: r2(at.y) }, angleDeg: Math.round((Math.atan2(v3dot(bu, v), v3dot(bu, u)) * 180) / Math.PI * 10) / 10 };
}

/** How far a point is inside a board, clear of its edges and of what is cut in it (negative: outside). A motion's own cuts are left out. */
function clearAt(p: Panel, poly: P2[], q: P2): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) best = Math.min(best, segDistPoint(q, poly[i], poly[(i + 1) % poly.length]));
  if (!insidePoly(q, poly)) return -best;
  for (const dt of p.details) if (dt.op === 'cut' && !dt.id.startsWith('mot:')) best = Math.min(best, Math.hypot(dt.cx - q.x, dt.cy - q.y) - Math.hypot(dt.w, dt.h) / 2);
  return best;
}

/** The place nearest to `near` with room for a pin around it; `near` itself where there is, or where no place has any. */
function pinSpot(p: Panel, near: P2, room: number): P2 {
  const poly = panelPoly2D(p);
  // (a hole of a pin's size already there, a student's own axle, is used as it is; a larger one would not hold it)
  if (clearAt(p, poly, near) >= room || p.details.some((dt) => dt.op === 'cut' && !dt.id.startsWith('mot:') && Math.max(dt.w, dt.h) <= Math.max(4.5, 2 * room) && Math.hypot(dt.cx - near.x, dt.cy - near.y) < 0.5)) return near;
  let at = near, best = Infinity;
  const N = 24;
  for (let i = 1; i < N; i++)
    for (let j = 1; j < N; j++) {
      const q = { x: (p.w * i) / N, y: (p.h * j) / N };
      const far = Math.hypot(q.x - near.x, q.y - near.y);
      if (far < best && clearAt(p, poly, q) >= room) [at, best] = [q, far];
    }
  return { x: r2(at.x), y: r2(at.y) };
}

/** How far a pin's middle keeps from a board's edges. */
const pinRoom = (d: Design, boardId: string) => minWeb(matOf(d, boardId)) + Math.max(2, matOf(d, boardId).thickness * 0.8);

/** Where a board's own middle is: a gear's or a part's shaft, else the middle of its size, moved where a hole or a notch takes that away. */
function moverMiddle(d: Design, id: string): P2 {
  const p = d.panels[id];
  return p.part?.center ?? pinSpot(p, { x: p.w / 2, y: p.h / 2 }, pinRoom(d, id));
}

/** How far in from the other board's edges the end of a slot keeps (its middle line's end). */
const slotEdge = (d: Design, m: SlideMotion) => slotFit(d, m).pinD / 2 + minWeb(matOf(d, m.anchorId)) + 0.5;

/** How far a slot slider can go each way from where it rests: `most` as far as the slot can be cut, `tidy` with the board staying on the other one. */
export function slideRoom(d: Design, m: SlideMotion): { most: [number, number]; tidy: [number, number] } {
  const A = d.panels[m.anchorId], B = d.panels[m.moverId];
  const { along, spacing } = slotFit(d, m);
  const edge = slotEdge(d, m);
  const own = (Math.abs(along.x) * B.w + Math.abs(along.y) * B.h) / 2 + 4;
  /** From where it rests to a line `inset` in from the board's edges, going `s` along the slot. */
  const reach = (s: 1 | -1, inset: number) => {
    let far = Infinity;
    for (const [o, u, size] of [[m.origin.x, m.axis.x * s, A.w], [m.origin.y, m.axis.y * s, A.h]] as const)
      if (Math.abs(u) > 1e-6) far = Math.min(far, ((u > 0 ? size - o : o) - inset) / Math.abs(u));
    return far;
  };
  const way = (s: 1 | -1) => {
    const most = Math.max(0, Math.floor(reach(s, edge) - spacing / 2));
    return { most, tidy: Math.min(most, Math.max(15, Math.floor(reach(s, 0) - own))) };
  };
  const lo = way(-1), hi = way(1);
  return { most: [lo.most ? -lo.most : 0, hi.most], tidy: [lo.tidy ? -lo.tidy : 0, hi.tidy] };
}

const slotOf = (d: Design, id: string): SlideMotion | null => {
  const m = d.motions?.[id];
  return m && m.kind === 'slide' && m.style === 'slot' ? m : null;
};

/** Make a board move on another, from where it lies on it (from the other's middle where it is not on it). */
export function startMove(d: Design, anchorId: string, moverId: string, kind: MoveKind): MotionSpec | null {
  const A = d.panels[anchorId], B = d.panels[moverId];
  if (!A || !B) return null;
  const rest = liesOn(d, anchorId, moverId);
  const at = pinSpot(A, rest?.at ?? { x: A.w / 2, y: A.h / 2 }, pinRoom(d, anchorId));
  const angleDeg = rest?.angleDeg ?? 0;
  if (kind === 'spin') return addSpinMotion(d, anchorId, moverId, { at, moverAt: moverMiddle(d, moverId), angleDeg });
  const m = addSlideMotion(d, anchorId, moverId, { style: 'slot', origin: at, angleDeg });
  if (!m) return null;
  // the way it has more room
  const len = (axis: P2) => {
    const [lo, hi] = slideRoom(d, { ...m, axis }).tidy;
    return hi - lo;
  };
  setSlideAxis(d, m.id, len({ x: 0, y: 1 }) > len({ x: 1, y: 0 }) ? { x: 0, y: 1 } : { x: 1, y: 0 });
  return d.motions![m.id];
}

/** The other way of moving, on the same board and in the same place. */
export function changeMove(d: Design, id: string, kind: MoveKind): MotionSpec | null {
  const m = d.motions?.[id];
  if (!m || moveKindOf(m) === kind) return m ?? null;
  const { anchorId, moverId, fastener } = m;
  removeMotion(d, id);
  const next = startMove(d, anchorId, moverId, kind);
  // a fastener the student chose stays
  if (next && next.fastener !== fastener) {
    d.motions![next.id].fastener = fastener;
    updateMotionPlacement(d, next.id, {});
  }
  return next;
}

export function setSlideAxis(d: Design, id: string, axis: P2): void {
  const m = slotOf(d, id);
  if (m) updateMotionPlacement(d, id, { axis, travel: slideRoom(d, { ...m, axis }).tidy });
}

/** How far a slider goes in all: shared between its two ways as it was, the rest of it the other way where one has no room. */
export function setSlideLength(d: Design, id: string, length: number): void {
  const m = d.motions?.[id];
  if (m?.kind !== 'slide' || !Number.isFinite(length)) return;
  const room = slideRoom(d, m).most, was = m.travel[1] - m.travel[0];
  const all = clamp(length, Math.min(2, room[1] - room[0]), room[1] - room[0]);
  const hi = clamp(was > 0 ? (all * m.travel[1]) / was : all / 2, Math.max(0, all + room[0]), Math.min(all, room[1]));
  const r = (v: number) => Math.round(v * 10) / 10 + 0;
  updateMotionPlacement(d, id, { travel: [r(r(hi) - all), r(hi)] });
}

/** An end of the slot, by how far the board goes to it from where it rests (`end` 0: the way back, 1: the way on). */
export function setSlotEnd(d: Design, id: string, end: 0 | 1, to: number): void {
  const m = slotOf(d, id);
  if (!m) return;
  const { most } = slideRoom(d, m);
  const v = end ? clamp(to, m.travel[0] < 0 ? 0 : 2, most[1]) : clamp(to, most[0], m.travel[1] > 0 ? 0 : -2);
  updateMotionPlacement(d, id, { travel: end ? [m.travel[0], r2(v)] : [r2(v), m.travel[1]] });
}

/** The moving board, with its pin or its slot, to another place on the board it moves on. */
export function moveMount(d: Design, id: string, to: P2): void {
  const m = d.motions?.[id];
  const A = m && d.panels[m.anchorId];
  if (!m || !A || !moveKindOf(m)) return;
  const e = pinRoom(d, A.id);
  const q = { x: clamp(to.x, e, A.w - e), y: clamp(to.y, e, A.h - e) };
  if (m.kind === 'spin') return void updateMotionPlacement(d, id, { at: q });
  const s = m as SlideMotion;
  const half = slotFit(d, s).spacing / 2, edge = slotEdge(d, s);
  const kx = Math.max(e, edge + half * Math.abs(s.axis.x)), ky = Math.max(e, edge + half * Math.abs(s.axis.y));
  const o = { x: clamp(to.x, kx, A.w - kx), y: clamp(to.y, ky, A.h - ky) };
  const { most } = slideRoom(d, { ...s, origin: o });
  updateMotionPlacement(d, id, { origin: o, travel: [Math.max(s.travel[0], most[0]), Math.min(s.travel[1], most[1])] });
}

/** The pin through another place of both boards, which stay where they are. */
export function movePin(d: Design, id: string, to: P2): void {
  const m = d.motions?.[id];
  const A = m && d.panels[m.anchorId], B = m && d.panels[m.moverId];
  if (!m || m.kind !== 'spin' || !A || !B) return;
  const ea = pinRoom(d, A.id), eb = pinRoom(d, B.id);
  const onB = (q: P2) => toLocal(B.frame, toWorld(A.frame, q.x, q.y));
  const onA = (q: P2) => toLocal(A.frame, toWorld(B.frame, q.x, q.y));
  const b = onB({ x: clamp(to.x, ea, A.w - ea), y: clamp(to.y, ea, A.h - ea) });
  const moverAt = { x: clamp(b.x, eb, B.w - eb), y: clamp(b.y, eb, B.h - eb) };
  const at = onA(moverAt);
  // the boards do not both reach there
  if (at.x < ea - 0.01 || at.y < ea - 0.01 || at.x > A.w - ea + 0.01 || at.y > A.h - ea + 0.01) return;
  updateMotionPlacement(d, id, { at, moverAt });
}

/** A movement turned where it rests by `deg`: a board on its pin, a slider with its slot. `d` has it as it was. */
export function turnMount(d: Design, id: string, deg: number): void {
  const m = d.motions?.[id];
  const mate = m && d.panels[netRoot(d, m.moverId)]?.mate;
  if (!m || !mate || !moveKindOf(m)) return;
  const angleDeg = Math.round((((((mate.angleDeg ?? 0) + deg) % 360) + 540) % 360 - 180) * 10) / 10;
  if (m.kind === 'spin') return void updateMotionPlacement(d, id, { angleDeg });
  const s = m as SlideMotion;
  // the same turn, as the other board's own axes see it
  const a = (deg * Math.PI) / 180 * d.panels[m.anchorId].frame.side * (mate.flip ? -1 : 1);
  const axis = { x: s.axis.x * Math.cos(a) - s.axis.y * Math.sin(a), y: s.axis.x * Math.sin(a) + s.axis.y * Math.cos(a) };
  if (Math.abs(axis.x) < 1e-6) axis.x = 0;
  if (Math.abs(axis.y) < 1e-6) axis.y = 0;
  updateMotionPlacement(d, id, { angleDeg, axis });
  // near an edge a turned slot may have less room there
  moveMount(d, id, s.origin);
}

/** The places a dragged pin or board is drawn to on the board under it: its middle, its middle lines, and its holes. */
export function snapMount(p: Panel, q: P2, tol: number): P2 {
  for (const dt of p.details) if (dt.op === 'cut' && !dt.id.startsWith('mot:') && Math.hypot(dt.cx - q.x, dt.cy - q.y) <= tol) return { x: dt.cx, y: dt.cy };
  return { x: Math.abs(q.x - p.w / 2) <= tol ? p.w / 2 : Math.round(q.x), y: Math.abs(q.y - p.h / 2) <= tol ? p.h / 2 : Math.round(q.y) };
}

/** A motion's middle on the board it is on, in the world: a pin's, or where a slider rests. */
export function mountPoint(d: Design, m: MotionSpec, z = 0): V3 | null {
  const A = d.panels[m.anchorId];
  if (!A || m.kind === 'swing') return null;
  const q = m.kind === 'spin' ? (m as SpinMotion).at : m.origin;
  return toWorld(A.frame, q.x, q.y, z);
}
