// Printed pictures on a dieline folded another way (*Optimise*). A picture is laid on the design's own nets, where one
// may run over several boards; folded another way those boards lie elsewhere, and a picture laid there by its own board
// alone would run over others. So each board takes with it what is printed on it, and the box looks the same however it
// is cut: that part of the picture, a little past the folds round it, and for a bottom made of flaps what the bottom
// shows, on every one of them. The copies stand for the design's own picture (`Print.of`) and are never saved.
import polygonClipping, { type MultiPolygon, type Ring } from 'polygon-clipping';
import type { Design, P2, Print, V3 } from './types';
import type { Xform2 } from '../geom/types';
import { applyX, invertPoint } from '../geom/vec';
import { v3cross, v3dot, v3mul, v3sub } from '../geom/v3';
import { frameNormal, toLocal, toWorld } from './frame';
import { tOf } from './materials';
import { boardRings, hasPrints, netPlaces, piecePrints, printAt, printFlip } from './prints';

const ring = (r: P2[]): Ring => r.map((q) => [q.x, q.y]);
const rings = (m: MultiPolygon): P2[][] => m.flatMap((p) => p.map((r) => r.slice(0, -1).map(([x, y]) => ({ x, y }))));

/** Does a picture with these corners lie on a board with this outline at all? */
function reaches(corners: P2[], board: P2[][]): boolean {
  try {
    return board.some((r) => polygonClipping.intersection([ring(corners)], [ring(r)]).length > 0);
  } catch {
    return true;
  }
}

/** What a board of the design shows: each picture that reaches it, by a map from the picture to the board's own coordinates. */
type Shown = { print: Print; at: (u: number, v: number) => P2 };

function shownOn(d: Design, id: string): Shown[] {
  const seen = new Set<string>(), out: Shown[] = [];
  for (const { copy, xf } of netPlaces(d, id))
    for (const it of piecePrints(d, copy)) {
      if (seen.has(it.print.id) || (it.print.only && it.panelId !== id)) continue;
      seen.add(it.print.id);
      const flip = printFlip(it.print, !!it.xf.mirror);
      const at = (u: number, v: number) => invertPoint(xf, applyX(it.xf, printAt(it.print, flip, u, v)));
      if (reaches([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], boardRings(d, id))) out.push({ print: it.print, at });
    }
  return out;
}

/** The same picture laid where `at` says on a board that lies `mirror`ed or not in its net. */
function laid(s: Shown, id: string, at: (u: number, v: number) => P2, mirror: boolean, within?: P2[][]): Print {
  const c = at(0.5, 0.5), r = at(1, 0.5), t = at(0.5, 1);
  const u = { x: r.x - c.x, y: r.y - c.y }, v = { x: t.x - c.x, y: t.y - c.y };
  const flip = u.x * v.y - u.y * v.x < 0;
  const rot = (Math.atan2(-v.x, v.y) * 180) / Math.PI;
  const { id: of, face: _f, rot: _r, only: _o, ...rest } = s.print;
  return { ...rest, id: `${of}@${id}`, of, cx: c.x, cy: c.y, ...(Math.abs(rot) > 1e-7 ? { rot } : {}), ...(flip !== mirror ? { face: 'back' as const } : {}), only: true, ...(within ? { within } : {}) };
}

/** A board's outline and `by` mm more all round, but never over another board of its net, nor over `not`. */
function withBleed(x: Design, id: string, by: number, not: P2[][]): P2[][] {
  const own = boardRings(x, id);
  try {
    const grown = own.flatMap((r) =>
      r.map((a, i): [Ring] => {
        const b = r[(i + 1) % r.length], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const e = { x: ((b.x - a.x) / l) * by, y: ((b.y - a.y) / l) * by };
        // the edge as a band `by` wide each side of it, and past its ends
        return [ring([{ x: a.x - e.x + e.y, y: a.y - e.y - e.x }, { x: b.x + e.x + e.y, y: b.y + e.y - e.x }, { x: b.x + e.x - e.y, y: b.y + e.y + e.x }, { x: a.x - e.x - e.y, y: a.y - e.y + e.x }])];
      }),
    );
    const others = netPlaces(x, id).flatMap(({ copy, xf }) => copy.panels.filter((n) => n.panelId !== id).flatMap((n) => boardRings(x, n.panelId).map((r): [Ring] => [ring(r.map((q) => invertPoint(xf, applyX(n.xf, q))))])));
    const all = polygonClipping.union(own.map((r): [Ring] => [ring(r)]) as MultiPolygon, ...grown);
    const away = [...others, ...not.map((r): [Ring] => [ring(r)])];
    return rings(away.length ? polygonClipping.difference(all, ...away) : all);
  } catch {
    return own;
  }
}

/** The design's bottom board as it lies flat under one of the walls that stand on it: a point of the bottom in the wall's coordinates. */
function underWall(d: Design, x: Design, base: string, wall: string): (q: P2) => P2 {
  const B = d.panels[base], W = x.panels[wall].frame;
  const n = frameNormal(B.frame);
  let inward = v3cross(n, W.u);
  const middle = toWorld(B.frame, B.w / 2, B.h / 2);
  if (v3dot(v3sub(middle, W.o), inward) < 0) inward = v3mul(inward, -1);
  return (q) => {
    const at: V3 = v3sub(toWorld(B.frame, q.x, q.y), W.o);
    return { x: v3dot(at, W.u), y: -v3dot(at, inward) };
  };
}

/**
 * `x`, the design `d` folded another way, with the design's pictures on its boards. `bottoms`: the walls whose own flaps
 * make a bottom, and the board of the design each one's bottom is.
 */
export function withPrints(d: Design, x: Design, bottoms: ReadonlyMap<string, string>): Design {
  if (!hasPrints(d) && !hasPrints(x)) return x;
  const panels = { ...x.panels };
  for (const id of x.order) {
    const P = d.panels[id], Q = x.panels[id];
    if (!P || !Q) continue;
    const prints: Print[] = [];
    const place: Xform2 | undefined = netPlaces(x, id)[0]?.xf;
    if (place) {
      const base = bottoms.get(id), far = 4 * (Q.w + Q.h) + 1000;
      const below = base ? [[{ x: -far, y: -far }, { x: far, y: -far }, { x: far, y: 0 }, { x: -far, y: 0 }]] : [];
      const shown = shownOn(d, id);
      let room: P2[][] | null = null;
      // (a wall can be a board's thickness longer or shorter here: a picture stays where it was in the box)
      const here = (q: P2) => {
        const w = toLocal(Q.frame, toWorld(P.frame, q.x, q.y));
        return { x: w.x, y: w.y };
      };
      for (const s of shown) prints.push(laid(s, id, (u, v) => here(s.at(u, v)), !!place.mirror, s.print.only ? undefined : (room ??= withBleed(x, id, 2 + tOf(x, id), below))));
      if (base && d.panels[base]) {
        const to = underWall(d, x, base, id);
        for (const s of shownOn(d, base)) prints.push({ ...laid(s, `${id}/${base}`, (u, v) => to(s.at(u, v)), !!place.mirror, below) });
      }
    }
    const { prints: _was, ...bare } = Q;
    panels[id] = prints.length ? { ...bare, prints } : bare;
  }
  return { ...x, panels };
}
