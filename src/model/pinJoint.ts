// A pin hinge as a joint between two plywood boards (the owner, 25 December 2026: "we can also define a hinge as a
// joint in plywood"). The hinged board turns on pins of its own: a tab at each side of its foot, in one piece with it,
// in a round hole in the wall beside it ("pins from the hinged part prolong into holes made in the walls to its side -
// with added material if choosing exposed mechanism and sinking the hinged board inside for integrated mechanism").
// Nothing else is needed: no dowel, no knuckles.
//
// The hinged board is a lid: its other edges are joined to nothing, and it shuts onto the boards round it ("defining one
// joint as a pin hinge will automatically define other edges of the selected wall to integrated lid instead of regular
// finger joints"). It opens outwards, from shut, square on its parent (90°), to flat beyond it (180°). The joint is one
// thing whatever angle it is shown at: the boards are cut for it shut, and the connection's angle is how far it has swung.
//
// Seen along the hinge line, x runs into the parent from its edge and y up off the face the board stands on. The pins
// are in the middle of the board's thickness, `at` from there; round each hole a web of wood is left.
// - `in`, integrated: the board lies between its side walls, sunk under their edges as far as the web needs. The boards
//   across its far edge end at its inside face, so it rests on them.
// - `out`, exposed: the board is at the edge and covers all the walls round it, which end at its inside face; the side
//   walls have a round ear each, standing up beside the board's foot, which is narrower there.
//
// As it opens, what is behind the pins dips towards the parent ("we just need to make sure that when the lid opens it
// doesnt collide with the hinge's supporting wall - so maybe [...] a small gap"). So the board's foot ends short of the
// parent by the least that lets its corner pass: about half a millimetre on 3 mm board. Opened past flat it leans on the
// parent's edge.
//
// Starting values for the owner's test cut.
import type { Connection, Design, Frame, P2, Panel, V3 } from './types';
import { pointInPolygon } from '../geom/vec';
import { findEdge, segLength } from './edges';
import { edgeInwardLocal, edgeWorld, growFrame, matDir } from './frame';
import { tOf } from './materials';
import { panelRings } from './outline';
import { rotAbout, turnedFrame } from './pinHinge';
import { v3add, v3cross, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';

/** The play between a hinged board and what it slides past: the walls beside it, an ear (mm). */
export const HINGED_PLAY = 0.2;
/** How much larger than the pin, corner to corner, its hole is (mm, across): it turns, and does not wobble. */
export const PIN_HOLE_PLAY = 0.2;
/** How near the hinged board's foot comes to its parent as it opens (mm). */
export const PASS = 0.3;
/** The least a pin measures up the board (mm); thicker board's pins are square. */
const PIN = 4;

/** Sunk between its side walls (as it comes), or on them, its pins in ears. */
export const pinSide = (c: Connection): 'in' | 'out' => c.pinSide ?? 'in';

/** A hinge's sizes for a board `tc` thick on boards up to `T` thick. */
export function pinJointSizes(tc: number, T: number, side: 'in' | 'out') {
  const pin = Math.max(PIN, tc);
  const r = (Math.hypot(tc, pin) + PIN_HOLE_PLAY) / 2;
  const web = Math.max(3, T);
  const at = { x: side === 'in' ? web + r : tc / 2, y: web + r };
  // the foot's corners run round the pin's middle: they come PASS from the parent
  const foot = at.y - Math.sqrt((at.y - PASS) ** 2 - (tc / 2) ** 2);
  const ear = r + web;
  return { pin, r, web, at, foot, ear, sunk: at.x - tc / 2, narrow: at.y + ear + HINGED_PLAY };
}

const sizesOf = (d: Design, c: Connection) => pinJointSizes(tOf(d, c.b.panelId), Math.max(tOf(d, c.a.panelId), tOf(d, c.b.panelId)), pinSide(c));

/** Into the parent from its edge, up off the face the board stands on, and the line where those meet, from where the board starts. */
function corner(d: Design, c: Connection) {
  const P = d.panels[c.a.panelId], t = tOf(d, P.id);
  const [A, B] = edgeWorld(P, c.a.edge);
  const U = v3norm(v3sub(B, A)), inL = edgeInwardLocal(P, c.a.edge);
  const X = v3norm(v3add(v3mul(P.frame.u, inL.x), v3mul(P.frame.v, inL.y)));
  const m = matDir(P.frame), Y = c.dir === 'up' ? m : v3mul(m, -1);
  const O = v3add(v3add(c.dir === 'up' ? v3add(A, v3mul(m, t)) : A, v3mul(X, c.offset)), v3mul(U, c.span ? Math.min(...c.span) : 0));
  return { O, U, X, Y };
}

/** The line the hinge turns about: a point on it, and its direction, the way that a rising angle turns right-handed. */
export function pinAxis(d: Design, c: Connection): { o: V3; dir: V3 } | null {
  const P = d.panels[c.a.panelId];
  if (!P || !d.panels[c.b.panelId] || !findEdge(P, c.a.edge)) return null;
  const g = corner(d, c), { at } = sizesOf(d, c);
  return { o: v3add(g.O, v3add(v3mul(g.X, at.x), v3mul(g.Y, at.y))), dir: v3cross(g.X, g.Y) };
}

/** A hinged board's place, `angle` from its parent (90: shut). */
export function hingedFrame(d: Design, c: Connection, angle = c.angle): Frame | null {
  const P = d.panels[c.a.panelId], axis = pinAxis(d, c);
  if (!axis) return null;
  // (its height is counted from the parent's far face, as a finger joint's is: the box keeps its size)
  const f = growFrame(P, c.a.edge, 90, c.dir, tOf(d, P.id), 'overlap', c.offset, tOf(d, c.b.panelId));
  const g = corner(d, c), s = c.span ? Math.min(...c.span) : 0;
  const shut = { ...f, o: v3add(f.o, v3add(v3mul(f.u, s), v3mul(g.X, sizesOf(d, c).sunk))) };
  return Math.abs(angle - 90) < 1e-6 ? shut : turnedFrame(shut, (p) => rotAbout(axis, p, ((angle - 90) * Math.PI) / 180));
}

export const pinJoints = (d: Design): Connection[] => Object.values(d.connections).filter((c) => c.grown && c.kind === 'pins' && !!d.panels[c.a.panelId] && !!d.panels[c.b.panelId]);

/** The boards that swing with a hinged one: it, and everything grown off it or placed on it. */
export function hingedBoards(d: Design, c: Connection): Set<string> {
  const out = new Set([c.b.panelId]);
  for (let n = 0; n !== out.size; ) {
    n = out.size;
    for (const x of Object.values(d.connections)) if (x.grown && out.has(x.a.panelId)) out.add(x.b.panelId);
    for (const id of d.order) if (d.panels[id]?.place?.host && out.has(d.panels[id].place!.host!)) out.add(id);
  }
  return out;
}

/** The pairs a hinge joint keeps free: every board that swings, with every board that does not. */
export function pinJointCovers(d: Design): [string, string][] {
  const out: [string, string][] = [];
  for (const c of pinJoints(d)) {
    const mine = hingedBoards(d, c);
    for (const a of mine) for (const b of d.order) if (d.panels[b] && !mine.has(b)) out.push([a, b]);
  }
  return out;
}

/** The boards round a hinged one, as they stand while it is shut: where a point of each is along the hinge line, into the parent and up off it, the least and the most through its thickness. */
function around(d: Design, c: Connection) {
  const g = corner(d, c), mine = hingedBoards(d, c);
  const shut = new Map(pinJoints(d).map((x) => [x.b.panelId, x] as const));
  return d.order.flatMap((id) => {
    const p = d.panels[id];
    if (!p || mine.has(id) || id === c.a.panelId) return [];
    const hinged = shut.get(id), f = (hinged && hingedFrame(d, hinged, 90)) || p.frame, t = tOf(d, id), N = matDir(f);
    const along = (D: V3) => {
      const o = v3dot(v3sub(f.o, g.O), D), a = v3dot(f.u, D), b = v3dot(f.v, D), n = v3dot(N, D) * t;
      return { lo: (q: P2) => o + a * q.x + b * q.y + Math.min(0, n), hi: (q: P2) => o + a * q.x + b * q.y + Math.max(0, n) };
    };
    const rel = v3sub(g.O, f.o);
    return [
      {
        id,
        p,
        hinged: !!hinged,
        // square to the hinge line: a pin can turn in it
        square: Math.abs(v3dot(N, g.U)) > 0.9999,
        s: along(g.U),
        x: along(g.X),
        y: along(g.Y),
        /** The board's own coordinates of a place seen along the hinge line. */
        local: (x: number, y: number): P2 => {
          const q = v3add(rel, v3add(v3mul(g.X, x), v3mul(g.Y, y)));
          return { x: v3dot(q, f.u), y: v3dot(q, f.v) };
        },
      },
    ];
  });
}
type Beside = ReturnType<typeof around>[number];

const circle = (r: number, n = 48): P2[] => Array.from({ length: n }, (_, i) => ({ x: r * Math.cos((2 * Math.PI * (i + 0.5)) / n), y: r * Math.sin((2 * Math.PI * (i + 0.5)) / n) }));

/**
 * The walls a hinged board's pins turn in, at its start and at its end: square to the hinge line, at the end of the
 * board, and with wood round the hole. Null: there is no such wall at one of them, and the board has nothing to turn in.
 */
export function pinHosts(d: Design, c: Connection, all = around(d, c)): [Beside, Beside] | null {
  const B = d.panels[c.b.panelId], z = sizesOf(d, c), tc = tOf(d, B.id), o = { x: 0, y: 0 };
  const W = widthOf(d, c);
  if (!W || B.h - tOf(d, c.a.panelId) < z.narrow + 4) return null;
  const holds = (b: Beside) => {
    if (!b.square || b.hinged) return false;
    // (measured on the board before this hinge cut it)
    const ring = panelRings({ ...b.p, hinge: undefined } as Panel)[0]?.map((e) => e.a) ?? [];
    // the wood round the hole; an ear stands on what is left of the wall under the board
    const need = pinSide(c) === 'in' ? circle(z.r + z.web * 0.9, 12).map((q) => ({ x: z.at.x + q.x, y: z.at.y + q.y })) : [-1, 0, 1].map((k) => ({ x: tc + 1, y: z.at.y + k * (z.ear - 0.5) }));
    return need.every((q) => pointInPolygon(b.local(q.x, q.y), ring));
  };
  const ok = all.filter(holds);
  const reach = 2 * tc + 1;
  const start = ok.filter((b) => b.s.hi(o) > -1 && b.s.lo(o) < reach).sort((a, b) => a.s.lo(o) - b.s.lo(o))[0];
  const end = ok.filter((b) => b.s.lo(o) < W + 1 && b.s.hi(o) > W - reach && b !== start).sort((a, b) => b.s.hi(o) - a.s.hi(o))[0];
  return start && end && end.s.lo(o) - start.s.hi(o) > 10 ? [start, end] : null;
}

function widthOf(d: Design, c: Connection): number {
  const e = findEdge(d.panels[c.a.panelId], c.a.edge);
  return c.span ? Math.abs(c.span[1] - c.span[0]) : e ? segLength(e) : 0;
}

/** The part of a polygon where f ≥ 0 (f straight). */
function clip(pts: P2[], f: (q: P2) => number): P2[] {
  const out: P2[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) out.push({ x: a.x + ((b.x - a.x) * fa) / (fa - fb), y: a.y + ((b.y - a.y) * fa) / (fa - fb) });
  });
  return out;
}
const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

/**
 * Cut every hinged board, its pins and the boards round it (`Panel.hinge`), worked out afresh on each `solve` once the
 * boards stand. Of two hinged boards side by side the first covers the second.
 */
export function cutPinJoints(d: Design) {
  const first = new Set<string>();
  const of = (id: string) => (d.panels[id].hinge ??= { cuts: [], adds: [], holes: [] });
  for (const c of pinJoints(d)) {
    const all = around(d, c), hosts = pinHosts(d, c, all), B = d.panels[c.b.panelId], tc = tOf(d, B.id), z = sizesOf(d, c), out = pinSide(c) === 'out';
    if (!hosts) continue;
    const o = { x: 0, y: 0 }, W = B.w, t = tOf(d, c.a.panelId), reach = B.h - t, inside = z.sunk + tc;
    const s0 = hosts[0].s.hi(o) + HINGED_PLAY, s1 = hosts[1].s.lo(o) - HINGED_PLAY;
    // as far as the boards it shuts on are cut: from wall to wall, and on its whole width if it covers them
    const w0 = Math.min(hosts[0].s.lo(o), out ? 0 : W) - 0.01, w1 = Math.max(hosts[1].s.hi(o), out ? W : 0) + 0.01;
    // the board: narrow between its side walls (as far as their ears, or all the way), a pin at each side
    B.mitre = { s: [0, 0], e: [0, 0], foot: t + z.foot };
    const top = out ? t + z.narrow : B.h + 1, own = of(B.id);
    own.cuts.push(rect(Math.min(-1, s0 - 1), -1, s0, top), rect(s1, -1, Math.max(W, s1) + 1, top));
    const [p0, p1] = [t + z.at.y - z.pin / 2, t + z.at.y + z.pin / 2];
    own.adds.push(rect(hosts[0].s.lo(o), p0, s0 + 1, p1), rect(s1 - 1, p0, hosts[1].s.hi(o), p1));
    for (const b of all) {
      const outer = panelRings(b.p).flat().map((e) => e.a);
      if (!outer.length) continue;
      const xs = outer.map((q) => q.x), ys = outer.map((q) => q.y);
      const box = rect(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1);
      const host = hosts.includes(b);
      // what of it is above the hinged board's inside face, off the parent and within its reach
      const by = [(q: P2) => b.s.hi(q) - w0, (q: P2) => w1 - b.s.lo(q), (q: P2) => reach + HINGED_PLAY - b.y.lo(q), (q: P2) => b.y.hi(q)];
      const near = by.reduce((r, h) => clip(r, h), outer);
      const cut = (pts: P2[]) => {
        if (pts.length > 2) of(b.id).cuts.push(pts);
      };
      // (a board standing past the edge is not one it shuts on: left as it is, and reported)
      if (near.length > 2 && !first.has(b.id) && (out || !host)) {
        const over = Math.min(...near.map(b.x.lo));
        if (over < inside - 1e-6 && over > -0.05) cut([...by, (q: P2) => inside - b.x.lo(q)].reduce((r, h) => clip(r, h), box));
      }
      const round = (r: number, n?: number) => circle(r, n).map((q) => b.local(z.at.x + q.x, z.at.y + q.y));
      if (host) {
        of(b.id).holes.push(round(z.r));
        // the ear: round over the pin, straight down into the wall; on the parent's side it starts at the corner of the
        // boards' edges and just touches the round, so no crevice is left between them
        if (out) {
          const arc = Array.from({ length: 25 }, (_, i) => (Math.PI * i) / 24).map((k) => ({ x: z.at.x - z.ear * Math.sin(k), y: z.at.y - z.ear * Math.cos(k) }));
          const steep = arc.map((q) => (q.x < 0 ? -q.x / Math.max(q.y, 1e-6) : -1));
          const ear = [{ x: inside + 1, y: 0 }, { x: 0, y: 0 }, ...arc.slice(steep.indexOf(Math.max(...steep))), { x: inside + 1, y: z.at.y + z.ear }];
          of(b.id).adds.push(ear.map((q) => b.local(q.x, q.y)));
        }
      } else if (b.square && b.s.hi(o) > s0 && b.s.lo(o) < s1) cut([(q: P2) => b.y.hi(q)].reduce((r, h) => clip(r, h), round(z.at.y)));
    }
    first.add(B.id);
  }
}
