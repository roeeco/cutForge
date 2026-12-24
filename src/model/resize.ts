// Resizing a board from any of its sides (the owner, 5 December 2026: "i should also have the possibility to change its
// size from all edges (can be overridden with shift)"): a board added on another board, or lying on the floor, is
// pulled out or pushed in from its left, right, front or back side (a standing one from its ends and top), the side
// across from it staying where it is; the side being pulled snaps to the edges and boards around it, Shift: no snap.
import type { Design, P2, Panel, V3 } from './types';
import { v3add, v3dot, v3mul, v3sub } from '../geom/v3';
import { isCurveKey, panelEdges } from './edges';
import { tOf } from './materials';
import { FLOOR_FRAME, hostedOn } from './place';
import { matDir, toLocal, toWorld } from './frame';
import { MIN_PANEL, parentConnection, setPanelSize, solve } from './ops';
import { faceTargets } from './snap';

export type ResizeSide = 'left' | 'right' | 'bottom' | 'top';

/** Can this board be resized from any side: a board placed on another or on the floor, or one drawn on the floor (not grown, not a divider). */
export function resizableFromAnySide(d: Design, id: string): boolean {
  const p = d.panels[id];
  if (!p || p.divider || parentConnection(d, id)) return false;
  if (p.sketch.kind === 'poly' && p.sketch.round) return false;
  return true;
}

/** The sides a board can be pulled from: a standing board's ends and top (its bottom stands on its host), a flat one's four. */
export function resizeSides(p: Panel): ResizeSide[] {
  return p.place?.pose === 'standing' ? ['left', 'right', 'top'] : ['left', 'right', 'bottom', 'top'];
}

/** The plane a board lies or stands on: its host's (or the floor's) frame and face. */
function hostOf(d: Design, p: Panel) {
  const host = p.place ? p.place.host : null;
  const H = host === null ? FLOOR_FRAME : d.panels[host]?.frame;
  return H ? { host, H, face: (p.place?.face ?? 1) as 1 | -1 } : null;
}

/** Board-local: the direction a side is pulled out. */
const sideAxis = (_p: Panel, side: ResizeSide): { out: P2 } => ({ out: side === 'right' ? { x: 1, y: 0 } : side === 'left' ? { x: -1, y: 0 } : side === 'top' ? { x: 0, y: 1 } : { x: 0, y: -1 } });

/**
 * Pull a board's side so the board is `size` across from the side opposite (which stays where it is). The size is
 * snapped (within `tol` mm, 0: not at all) to where the side would meet an edge of its host or a board on it. Returns
 * the size made.
 */
export function resizeFrom(d: Design, id: string, side: ResizeSide, size: number, tol = 0): number {
  const p = d.panels[id];
  if (!p || !resizableFromAnySide(d, id)) return 0;
  const across = side === 'left' || side === 'right';
  const old = across ? p.w : p.h;
  let v = Math.max(MIN_PANEL, size);
  if (tol > 0) v = snapSize(d, p, side, v, tol) ?? v;
  setPanelSize(d, id, across ? v : undefined, across ? undefined : v);
  const P = d.panels[id];
  const k = old - (across ? P.w : P.h);
  // pulled from the left or the front: the board's origin moves with that side, so the other side stays
  if ((side === 'left' || side === 'bottom') && Math.abs(k) > 1e-9) {
    const dir = side === 'left' ? P.frame.u : P.frame.v;
    if (P.place) {
      const h = hostOf(d, P);
      if (h) {
        const o = toLocal(h.H, P.frame.o), o2 = toLocal(h.H, [P.frame.o[0] + dir[0] * k, P.frame.o[1] + dir[1] * k, P.frame.o[2] + dir[2] * k]);
        P.place = { ...P.place, x: P.place.x + (o2.x - o.x), y: P.place.y + (o2.y - o.y) };
      }
    } else P.frame = { ...P.frame, o: [P.frame.o[0] + dir[0] * k, P.frame.o[1] + dir[1] * k, P.frame.o[2] + dir[2] * k] };
    // what is cut into it, and what lies or stands on it, stays where it is (its own coordinates start at the side pulled)
    const dx = side === 'left' ? -k : 0, dy = side === 'bottom' ? -k : 0;
    for (const dt of P.details) {
      dt.cx += dx;
      dt.cy += dy;
    }
    for (const c of hostedOn(d, id)) {
      const q = d.panels[c];
      if (q.divider) q.divider = { ...q.divider, at: { x: q.divider.at.x + dx, y: q.divider.at.y + dy } };
      else if (q.place) q.place = { ...q.place, x: q.place.x + dx, y: q.place.y + dy };
    }
    solve(d);
  }
  return across ? P.w : P.h;
}

/**
 * The sizes at which the side being pulled comes level with an edge or a face of a board this one touches or crosses:
 * the top of a wall it runs through or stands against, a wall's two faces, the end of a board beside it. Read in space,
 * so a standing board's top has them too.
 */
export const touchingSizes = (d: Design, p: Panel, side: ResizeSide): number[] => touching(d, p, side).map((t) => t.size);

/** A size the side being pulled snaps to, and the line it lands on there (in space). */
type SizeTarget = { size: number; seg: [V3, V3] };

function touching(d: Design, p: Panel, side: ResizeSide, slack = 1): SizeTarget[] {
  const across = side === 'left' || side === 'right';
  const { out } = sideAxis(p, side);
  // the way the side is pulled, the side's own run, and through the board; measured from the side that stays
  const A: V3 = v3mul(across ? p.frame.u : p.frame.v, across ? out.x : out.y), B: V3 = across ? p.frame.v : p.frame.u, N = matDir(p.frame);
  const O = side === 'left' ? toWorld(p.frame, p.w, 0) : side === 'bottom' ? toWorld(p.frame, 0, p.h) : p.frame.o;
  const run = across ? p.h : p.w, tp = tOf(d, p.id);
  /** Do these points span the board's own room, along the side and through its thickness? */
  const beside = (pts: V3[]) =>
    ([[B, run], [N, tp]] as [V3, number][]).every(([k, size]) => {
      const s = pts.map((w) => v3dot(v3sub(w, O), k));
      return Math.max(...s) >= -slack && Math.min(...s) <= size + slack;
    });
  const sizes: SizeTarget[] = [];
  /** The pulled side itself, brought to this size. */
  const sideAt = (s: number): [V3, V3] => {
    const o = v3add(v3add(O, v3mul(A, s)), v3mul(N, tp / 2));
    return [o, v3add(o, v3mul(B, run))];
  };
  for (const id of d.order) {
    const q = d.panels[id];
    if (!q || id === p.id) continue;
    const ring = panelEdges(q), tq = tOf(d, id);
    const k = Math.abs(v3dot(matDir(q.frame), A));
    if (k > 0.999) {
      // its faces lie across the pull
      for (const z of [0, tq]) {
        const pts = ring.map((e) => toWorld(q.frame, e.a.x, e.a.y, z));
        if (!pts.length || !beside(pts)) continue;
        const s = v3dot(v3sub(pts[0], O), A);
        sizes.push({ size: s, seg: sideAt(s) });
      }
    } else if (k < 0.02) {
      // its edges that lie across the pull
      for (const e of ring) {
        if (isCurveKey(e.key)) continue;
        const ends = [0, tq].map((z): [V3, V3] => [toWorld(q.frame, e.a.x, e.a.y, z), toWorld(q.frame, e.b.x, e.b.y, z)]);
        const pts = ends.flat();
        const a = v3dot(v3sub(pts[0], O), A), b = v3dot(v3sub(pts[1], O), A);
        if (Math.abs(a - b) < 0.05 && beside(pts)) sizes.push(...ends.map((seg) => ({ size: a, seg })));
      }
    }
  }
  return sizes.filter((s) => s.size >= MIN_PANEL).map((s) => ({ ...s, size: Math.round(s.size * 1e6) / 1e6 }));
}

/** The one of `sizes` nearest `v`, within `tol`. */
const nearest = (sizes: number[], v: number, tol: number): number | null => sizes.reduce<number | null>((b, s) => (Math.abs(s - v) <= tol && (b === null || Math.abs(s - v) < Math.abs(b - v)) ? s : b), null);

/**
 * Set the height of a board that is not resized from every side (a wall grown on another, a divider), snapped within
 * `tol` mm to the boards it touches. The height it has is no target: the walls of its own box are that high.
 */
export function pullHeight(d: Design, id: string, h: number, tol = 0): number {
  const p = d.panels[id];
  if (!p) return 0;
  const v = (tol > 0 ? nearest(touchingSizes(d, p, 'top').filter((s) => Math.abs(s - p.h) > 0.05), h, tol) : null) ?? h;
  setPanelSize(d, id, undefined, v);
  return d.panels[id].h;
}

/**
 * The size at which the side being pulled meets an edge of the host, a board standing on it, or (on the floor) a
 * board lying there, or comes level with a board it touches or crosses (`touchingSizes`), within `tol` mm of `v`: null
 * when none is that close.
 */
export const snapSize = (d: Design, p: Panel, side: ResizeSide, v: number, tol: number): number | null => nearest(sizeTargets(d, p, side, tol).map((t) => t.size), v, tol);

/**
 * The lines the side being pulled lies on at the size it now has (`p` at the drag's start, `tol` as it was snapped with),
 * to show what it landed on; none where it is only at a size typed or stepped to.
 */
export function sizeLanding(d: Design, id: string, side: ResizeSide, size: number, tol: number): [V3, V3][] {
  const p = d.panels[id];
  if (!p || tol <= 0) return [];
  // as `pullHeight`: the height it has is no target
  const list = resizableFromAnySide(d, id) ? sizeTargets(d, p, side, tol) : touching(d, p, side).filter((t) => Math.abs(t.size - p.h) > 0.05);
  return list.filter((t) => Math.abs(t.size - size) < 0.005).map((t) => t.seg);
}

function sizeTargets(d: Design, p: Panel, side: ResizeSide, tol: number): SizeTarget[] {
  const found = touching(d, p, side);
  const h = hostOf(d, p);
  if (!h) return found;
  // the targets around it, not its own edges
  const others: Design = { ...d, order: d.order.filter((x) => x !== p.id) };
  const tg = faceTargets(others, h.host, h.face);
  // a standing board's top rises off its host: nothing more on the host's face to meet
  if (p.place?.pose === 'standing' && (side === 'top' || side === 'bottom')) return found;
  const { out } = sideAxis(p, side);
  // the face it lies on, in the host's depth
  const lift = h.host !== null && h.face === 1 ? tOf(d, h.host) : 0;
  // host-local: the direction the side is pulled out, the side's own run, and the side across from it (which stays)
  const W = (x: number, y: number) => toLocal(h.H, toWorld(p.frame, x, y, 0));
  const o0 = W(0, 0);
  const A = W(out.x, out.y);
  const ax = { x: A.x - o0.x, y: A.y - o0.y };
  const along = side === 'left' || side === 'right' ? W(0, 1) : W(1, 0);
  const ad = { x: along.x - o0.x, y: along.y - o0.y };
  // the fixed side: across the board from the one pulled
  const fixed = side === 'right' ? W(0, 0) : side === 'left' ? W(p.w, 0) : side === 'top' ? W(0, 0) : W(0, p.h);
  const F = fixed.x * ax.x + fixed.y * ax.y;
  const run = side === 'left' || side === 'right' ? p.h : p.w;
  const s0 = fixed.x * ad.x + fixed.y * ad.y;
  for (const [a, b] of [...tg.lines, ...tg.edges]) {
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    if (L < 1e-6) continue;
    // parallel to the side (within about a degree)
    if (Math.abs((dx * ax.x + dy * ax.y) / L) > 0.02) continue;
    // beside it: their runs overlap
    const r0 = a.x * ad.x + a.y * ad.y - s0, r1 = b.x * ad.x + b.y * ad.y - s0;
    if (Math.max(r0, r1) < -tol || Math.min(r0, r1) > run + tol) continue;
    const c = a.x * ax.x + a.y * ax.y - F;
    if (c >= MIN_PANEL) found.push({ size: c, seg: [toWorld(h.H, a.x, a.y, lift), toWorld(h.H, b.x, b.y, lift)] });
  }
  return found;
}
