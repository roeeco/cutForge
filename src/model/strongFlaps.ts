// Strong glue flaps (the owner, 25 December 2026; STRONG_FLAPS.md): *Stronger*'s square ends, in the design itself. A glue
// flap's ends are nearly square (5°) instead of cut back at 45°, so it holds along its whole edge and takes no more of
// the sheet. An end whose corner would meet another flap, a board or a fold, a hole or a print stays cut back: only that
// end, and of two flaps that meet the one whose own corner is in the way (both, when both are). Every flap's free
// corners are rounded a little.
import type { Polygon } from 'polygon-clipping';
import type { ConnGeom, Connection, Design, Flap3d, Frame, P2, V3 } from './types';
import { constructionSet } from './place';
import { connectionGeom, hull, tubeSeam } from './seams';
import { flatPanel, netGroups } from './pieces';

import { panelEdges, sketchRing } from './edges';
import { detailInstances, shapeContours } from './geometry';
import { isOutlineShape } from './outline';
import { applyX, flattenContour, pointInPolygon, polygonArea, segDistPoint } from '../geom/vec';
import type { Xform2 } from '../geom/types';
import { roundAt } from '../geom/fillet';
import { toLocal, toWorld, matDir } from './frame';
import { v3dot, v3sub } from '../geom/v3';
import { tOf } from './materials';
import { outside, overlap } from './foldChecks';

/** Less than this shared (mm²) is a touch. */
const TOUCH = 1;
/** The same on the sheet, where a sliver shared is already named (`val.netOverlap`). */
const LAID = 0.2;
/** How near another part a square corner may be cut on the sheet (mm). */
const NEAR = 0.4;

type Box = { lo: V3; hi: V3 };
/** A flat thing where it is once folded: its outline in a plane, how thick it is there, and its corners a tenth of its thickness in (two flaps on one face are at the same height, and what only touches does not meet). */
type Slab = { frame: Frame; poly: P2[]; z0: number; z1: number; pts: V3[]; box: Box };

function slab(frame: Frame, poly: P2[], a: number, b: number): Slab {
  const z0 = Math.min(a, b), z1 = Math.max(a, b), skin = 0.1 * (z1 - z0);
  const pts = [z0 + skin, z1 - skin].flatMap((z) => poly.map((q) => toWorld(frame, q.x, q.y, z)));
  const ax = [0, 1, 2].map((k) => pts.map((p) => p[k]));
  return { frame, poly, z0, z1, pts, box: { lo: ax.map((v) => Math.min(...v)) as V3, hi: ax.map((v) => Math.max(...v)) as V3 } };
}
const apart = (a: Box, b: Box) => [0, 1, 2].some((k) => a.lo[k] >= b.hi[k] || b.lo[k] >= a.hi[k]);

/** Does a flap (a convex slab) run into another slab: the part of it inside the other's thickness, on the other's outline? */
function meets(f: Slab, o: Slab): boolean {
  if (apart(f.box, o.box)) return false;
  // (a twentieth of the other's thickness is a touch too: a stand's flaps end just where the next support stands)
  const n = matDir(o.frame), m = f.poly.length, skin = 0.05 * (o.z1 - o.z0), lo = o.z0 + skin, hi = o.z1 - skin;
  const at = f.pts.map((w) => ({ ...toLocal(o.frame, w), z: v3dot(v3sub(w, o.frame.o), n) }));
  const inside = at.filter((q) => q.z > lo && q.z < hi).map(({ x, y }) => ({ x, y }));
  const cross = (i: number, j: number) => {
    const a = at[i], b = at[j];
    for (const z of [lo, hi]) if ((a.z - z) * (b.z - z) < 0) inside.push({ x: a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z), y: a.y + ((b.y - a.y) * (z - a.z)) / (b.z - a.z) });
  };
  for (let i = 0; i < m; i++) cross(i, (i + 1) % m), cross(m + i, m + ((i + 1) % m)), cross(i, m + i);
  if (inside.length < 3) return false;
  const h = hull(inside);
  return h.length > 2 && overlap(h, o.poly) > TOUCH;
}

/** Can a joint's flap have square ends: glued, not a made model's seam, nor round the outside, nor a tube's side seam (it has ends of its own)? */
export const canSquare = (d: Design, c: Connection): boolean => c.kind === 'glue' && !c.broken && !c.seam && !c.flapOut && !c.wing && !c.bandEnd && !!c.geom?.flaps3d.length && !tubeSeam(d, c);

/** Joints whose flap's ends are left to the app, but for one a tray's flat net trims. */
function automatic(d: Design): Connection[] {
  const trimmed = new Set(Object.values(d.trays ?? {}).flatMap((t) => t.fixPlan?.trim ?? []));
  return Object.values(d.connections).filter((c) => canSquare(d, c) && c.flapSquare === undefined && !trimmed.has(c.id));
}

const same = (a: ConnGeom, b: ConnGeom) => JSON.stringify([a.adds, a.flaps3d, a.scores, a.edges, a.holes]) === JSON.stringify([b.adds, b.flaps3d, b.scores, b.edges, b.holes]);

const glued = (g: ConnGeom) => g.flaps3d.reduce((s, f) => s + Math.abs(polygonArea(f.poly)), 0);

/** One end of a joint's flaps: its half of the flap, regular and square (so what the other end meets is not held against it). */
type Try = { c: Connection; k: number; plain: ConnGeom; square: ConnGeom; flat: { plain: Slab[]; square: Slab[] } };
const half = (g: ConnGeom, k: number): ConnGeom => {
  const mid = (a: P2, b: P2): P2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const cut = ([a, b, c, e]: P2[]): P2[] => (k % 2 ? [mid(a, e), mid(b, c), c, e] : [a, b, mid(b, c), mid(a, e)]);
  const a = g.adds[k >> 1], f = g.flaps3d[k >> 1];
  return { ...g, adds: [{ ...a, poly: cut(a.poly) }], flaps3d: [{ ...f, poly: cut(f.poly) }] };
};

/** Makes the glue flaps strong where there is room, and rounds their corners (the last step of `solve`, on the joints as they were just worked out). */
export function strongFlaps(d: Design): void {
  if (d.strongFlaps) squareEnds(d);
  // (a tube's side seam, a made model's seam and the like keep the shape their own rules give them)
  for (const c of Object.values(d.connections)) if ((d.strongFlaps || c.flapSquare) && c.kind === 'glue' && !c.seam && !c.wing && !c.bandEnd && !tubeSeam(d, c)) roundCorners(c);
}

/** How round a flap's free corners are (mm): a fifth of its depth, 3 at most. */
export const flapRadius = (depth: number): number => Math.min(3, 0.2 * depth);
function roundCorners(c: Connection): void {
  const g = c.geom;
  if (!g || c.broken) return; // (a joint that no longer meets keeps the geometry it had, round already)
  const soft = (q: P2[]): P2[] => {
    if (q.length !== 4) return q;
    const L = Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y) || 1;
    const depth = Math.abs((q[1].x - q[0].x) * (q[3].y - q[0].y) - (q[1].y - q[0].y) * (q[3].x - q[0].x)) / L;
    return roundAt(q, [1, 2], flapRadius(depth));
  };
  c.geom = { ...g, adds: g.adds.map((a) => (a.flat || a.band ? a : { ...a, poly: soft(a.poly) })), flaps3d: g.flaps3d.map((f) => ({ ...f, poly: soft(f.poly) })) };
}

function squareEnds(d: Design): void {
  const guides = constructionSet(d);
  const slabs = (g: ConnGeom) => g.flaps3d.filter((f) => f.poly.length > 2).flatMap((f) => flapSlab(d, f));
  const tries: Try[] = [], others: Slab[] = [], joints = new Map<Connection, { plain: ConnGeom; square: ConnGeom }>();
  const made = (c: Connection, flapEnds?: boolean[]) => connectionGeom(d, { ...c, flapSquare: true, flapEnds });
  const four = (g: ConnGeom) => g.adds.length === g.flaps3d.length && [...g.adds, ...g.flaps3d].every((x) => x.poly.length === 4);
  for (const c of automatic(d)) {
    const plain = connectionGeom(d, c), square = made(c);
    // (one changed since it was worked out, by a tray's net or a hinge, stays as it is)
    if (!plain || !square || !same(plain, c.geom!) || !four(plain) || !four(square) || square.adds.length !== plain.adds.length) continue;
    joints.set(c, { plain, square });
    for (let k = 0; k < 2 * plain.adds.length; k++) {
      const p = half(plain, k), q = half(square, k);
      // (nor an end that would make it smaller: on thick board it is set in further than a short flap is cut back)
      if (glued(q) > glued(p) + TOUCH / 2) tries.push({ c, k, plain: p, square: q, flat: { plain: slabs(p), square: slabs(q) } });
      else others.push(...slabs(p));
    }
  }
  if (!tries.length) return;
  const back = new Set<Try>();

  // folded: the boards, the flaps that stay as they are, and what the flap lies on
  const boards = d.order.filter((id) => d.panels[id] && !guides.has(id)).map((id) => ({ id, s: slab(d.panels[id].frame, panelEdges(d.panels[id]).map((e) => e.a), 0, tOf(d, id)) }));
  for (const c of Object.values(d.connections)) if (c.geom && !joints.has(c)) others.push(...slabs(c.geom));
  for (const x of tries) {
    const own = new Set(x.square.flaps3d.map((f) => f.panelId).concat(x.square.adds.map((a) => a.panelId)));
    const hit = x.flat.square.some((s) => boards.some((b) => !own.has(b.id) && meets(s, b.s)) || others.some((o) => meets(s, o))) || x.square.flaps3d.some((f, i) => covers(d, f, x.plain.flaps3d[i]));
    if (hit) back.add(x);
  }
  const clash = (a: Slab[], b: Slab[]) => a.some((p) => b.some((q) => meets(p, q)));
  const settle = (a: Try, b: Try, hit: (p: 'plain' | 'square', q: 'plain' | 'square') => boolean) => {
    if (!hit('square', 'square')) return;
    const mine = !hit('plain', 'square'), its = !hit('square', 'plain');
    if (mine || !its) back.add(a);
    if (its || !mine) back.add(b);
  };
  const pairs = (hit: (a: Try, b: Try) => (p: 'plain' | 'square', q: 'plain' | 'square') => boolean) => tries.forEach((a, i) => tries.slice(i + 1).forEach((b) => a.c !== b.c && !(back.has(a) && back.has(b)) && settle(a, b, hit(a, b))));
  pairs((a, b) => (p, q) => clash(back.has(a) ? a.flat.plain : a.flat[p], back.has(b) ? b.flat.plain : b.flat[q]));

  // on the sheet: beside the other parts of its net, and the flaps beside it on its own board
  const place = new Map<string, { net: number; xf: Xform2 }>();
  const nets = netGroups(d);
  nets.forEach((g, net) => g.forEach((n) => place.set(n.panelId, { net, xf: n.xf })));
  const laid = (g: ConnGeom) => g.adds.filter((a) => a.poly.length > 2 && place.has(a.panelId)).map((a) => ({ net: place.get(a.panelId)!.net, on: a.panelId, poly: a.poly.map((q) => applyX(place.get(a.panelId)!.xf, q)) }));
  type Laid = ReturnType<typeof laid>;
  const touch = (a: Laid, b: Laid) => a.some((p) => b.some((q) => p.net === q.net && near(p.poly, q.poly)));
  const flats = new Map(tries.map((x) => [x, { plain: laid(x.plain), square: laid(x.square) }]));
  // (the boards with the regular flaps on them: a square one is held against the others above)
  const parts = new Map<string, P2[][]>();
  // (a ring may come closed or not; its last corner again does no harm)
  const part = (id: string) => parts.get(id) ?? parts.set(id, flatPanel(d, id, place.get(id)!.xf).map((poly) => (poly as Polygon)[0].map(([x, y]) => ({ x, y })))).get(id)!;
  const rough = new Map([...place].map(([id, { xf }]) => [id, bounds(sketchRing(d.panels[id]).map((e) => applyX(xf, e.a)), 60)]));
  for (const x of tries) {
    if (back.has(x)) continue;
    const { square, plain } = flats.get(x)!;
    if (square.some((s, i) => nets[s.net].some((n) => n.panelId !== s.on && boxesMeet(bounds(s.poly, NEAR), rough.get(n.panelId)!) && part(n.panelId).some((q) => near(s.poly, q) && !(plain[i] && overlap(plain[i].poly, q) > LAID))))) back.add(x);
  }
  pairs((a, b) => (p, q) => touch(back.has(a) ? flats.get(a)!.plain : flats.get(a)![p], back.has(b) ? flats.get(b)!.plain : flats.get(b)![q]));

  for (const [c, { plain, square }] of joints) {
    const ends = Array.from({ length: 2 * plain.adds.length }, (_, k) => tries.some((x) => x.c === c && x.k === k && !back.has(x)));
    const g = !ends.includes(true) ? null : ends.includes(false) ? made(c, ends) : square;
    if (g && g.flaps3d.length === plain.flaps3d.length) c.geom = { ...g, square: ends.includes(false) ? 'some' : 'all' };
  }
}

const bounds = (q: P2[], by: number) => ({ x0: Math.min(...q.map((p) => p.x)) - by, y0: Math.min(...q.map((p) => p.y)) - by, x1: Math.max(...q.map((p) => p.x)) + by, y1: Math.max(...q.map((p) => p.y)) + by });
const boxesMeet = (a: ReturnType<typeof bounds>, b: ReturnType<typeof bounds>) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** On the sheet, does a flap lie on a part, or its far corners too near it? */
function near(flap: P2[], part: P2[]): boolean {
  if (!boxesMeet(bounds(flap, NEAR), bounds(part, 0))) return false;
  const close = (q: P2, ring: P2[]) => pointInPolygon(q, ring) || ring.some((a, i) => segDistPoint(q, a, ring[(i + 1) % ring.length]) < NEAR);
  return flap.slice(1, -1).some((q) => close(q, part)) || overlap(flap, part) > LAID;
}

/** A folded flap's slab: on its board, or in the plane it comes to. */
function flapSlab(d: Design, f: Flap3d): Slab[] {
  const frame = f.frame ?? d.panels[f.planeOf ?? f.panelId]?.frame;
  return frame ? [slab(frame, f.poly, f.z0, f.z1)] : [];
}

/** Does a square flap lie past its board, on a hole or on a print there, where the regular one does not? */
function covers(d: Design, f: Flap3d, was: Flap3d | undefined): boolean {
  const R = d.panels[f.panelId];
  if (!R || f.frame || f.planeOf || f.endOf) return false;
  const more = (area: (q: P2[]) => number) => area(f.poly) > (was ? area(was.poly) : 0) + TOUCH;
  const board = sketchRing(R).map((e) => e.a);
  // (inside a rectangle, as most boards are, there is nothing to work out)
  const b = bounds(board, 1e-6), q = bounds(f.poly, 0), plainBoard = Math.abs(Math.abs(polygonArea(board)) - (b.x1 - b.x0) * (b.y1 - b.y0)) < 0.01;
  if (!(plainBoard && q.x0 >= b.x0 && q.y0 >= b.y0 && q.x1 <= b.x1 && q.y1 <= b.y1) && more((q) => outside(q, board))) return true;
  for (const dt of R.details) {
    if (dt.op !== 'cut' || isOutlineShape(R, dt.id)) continue;
    if (detailInstances(dt).some((inst) => shapeContours(inst).some((c) => more((q) => overlap(q, flattenContour(c, 0.1)))))) return true;
  }
  return (R.prints ?? []).some((p) => {
    const a = ((p.rot ?? 0) * Math.PI) / 180;
    const box = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: (i * p.w) / 2, y: (j * p.h) / 2 })).map((q) => ({ x: p.cx + q.x * Math.cos(a) - q.y * Math.sin(a), y: p.cy + q.x * Math.sin(a) + q.y * Math.cos(a) }));
    return more((q) => overlap(q, box));
  });
}
