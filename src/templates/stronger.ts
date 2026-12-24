// *Stronger* (OPTIMISE_PLAN.md §6): the glue flaps of an optimised dieline grown into board that would be thrown away.
// Two steps. Square ends are free: they stay inside the rectangle the piece takes already, so every optimised dieline
// has them. Longer flaps are asked for, and may take a little more board, but never a sheet, a flap or a part.
// A flap grows only where it lies clear once folded: off every hole, print, board and other flap (`crowding`), beside
// what the app checks itself.
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping';
import type { Connection, Design, Flap3d, P2, V3 } from '../model/types';
import { panelEdges } from '../model/edges';
import { matDir, toLocal, toWorld } from '../model/frame';
import { heldBy } from '../model/foldover';
import { flapWidth } from '../model/jointDefaults';
import { tOf } from '../model/materials';
import { pointInPolygon, segDistPoint } from '../geom/vec';
import { v3dot, v3sub } from '../geom/v3';
import { solve } from '../model/ops';
import { sheetUse } from '../easy/sheet';
import { measure, type Measure } from './dielines';

/** How long a flap is tried (mm), longest first: 40 is where the plan's tests stopped paying. */
const DEPTHS = [40, 30, 25, 20, 15];
/** How much more board *Stronger* may take than the same dieline without it (the owner, 24 December 2026). */
export const MORE_BOARD = 0.15;

const polyArea = (q: P2[]) => Math.abs(q.reduce((s, p, i) => s + p.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * p.y, 0) / 2);
const ring = (ps: P2[]): Polygon => [ps.map((q): Pair => [q.x, q.y])];

/** The folded glue flaps, each with the board it comes off. */
function flaps(d: Design): { c: Connection; f: Flap3d; owner: string }[] {
  return Object.values(d.connections).flatMap((c) =>
    c.kind === 'glue' && c.geom ? c.geom.flaps3d.filter((f) => d.panels[f.panelId] && f.poly.length > 2 && !f.frame && !f.planeOf && !f.endOf).map((f) => ({ c, f, owner: f.owner ?? (c.a.panelId === f.panelId ? c.b.panelId : c.a.panelId) })) : [],
  );
}

/** The glued area (mm²): what the flaps cover of the boards they are glued to. */
export const gluedArea = (d: Design): number => flaps(d).reduce((s, x) => s + polyArea(x.f.poly), 0);

/** Has every joint in `ids` a flap to hold it: half as wide as one of its kind, on average along its crease, and as long as half of it? */
export function wellGlued(d: Design, ids: Iterable<string>): boolean {
  for (const id of ids) {
    const c = d.connections[id];
    if (c?.kind !== 'glue' || c.broken) continue;
    const crease = (c.geom?.scores ?? []).reduce((s, x) => s + Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y), 0);
    const area = (c.geom?.flaps3d ?? []).reduce((s, f) => s + polyArea(f.poly), 0), w = flapWidth(d, c);
    // (its ends cut back at 45° leave less on a short edge: a third of it at each end at most)
    if (area < 0.5 * w * Math.max(crease - w, crease / 3)) return false;
  }
  return true;
}

/** Joints whose flap may grow: glued, and as wide as the material says, not as wide as the student said. */
export const growable = (d: Design): string[] =>
  Object.values(d.connections)
    .filter((c) => c.kind === 'glue' && !c.broken && c.flap == null && !c.seam && !c.flapOut && !heldBy(d, c) && !!c.geom?.flaps3d.length)
    .map((c) => c.id);

/** What lies in a flap's way once folded, by name: a print under it, another flap or a board where it is. */
function crowding(d: Design): Set<string> {
  const all = flaps(d), out = new Set<string>();
  const within = (f: Flap3d, w: V3): boolean => {
    const R = d.panels[f.panelId], z = v3dot(v3sub(w, R.frame.o), matDir(R.frame));
    const lo = Math.min(f.z0, f.z1), hi = Math.max(f.z0, f.z1), skin = 0.1 * (hi - lo);
    if (z <= lo + skin || z >= hi - skin) return false;
    const q = toLocal(R.frame, w);
    return pointInPolygon(q, f.poly) && f.poly.every((a, i) => segDistPoint(q, a, f.poly[(i + 1) % f.poly.length]) > 0.3);
  };
  // points along an outline, through its thickness
  const along = (poly: P2[], zs: number[], at: (q: P2, z: number) => V3): V3[] =>
    poly.flatMap((a, i) => {
      const b = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
      return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })).flatMap((q) => zs.map((z) => at(q, z)));
    });
  const mids = (a: number, b: number) => [0.2, 0.5, 0.8].map((k) => a + (b - a) * k);
  const boards = d.order.map((id) => {
    const p = d.panels[id];
    return { id, pts: along(panelEdges(p).map((e) => e.a), mids(0, tOf(d, id)), (q, z) => toWorld(p.frame, q.x, q.y, z)) };
  });
  const flapPts = all.map(({ f }) => along(f.poly, mids(f.z0, f.z1), (q, z) => toWorld(d.panels[f.panelId].frame, q.x, q.y, z)));
  all.forEach(({ c, f, owner }, i) => {
    for (const p of d.panels[f.panelId].prints ?? []) {
      const turn = ((p.rot ?? 0) * Math.PI) / 180, box = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: (a * p.w) / 2, y: (b * p.h) / 2 }));
      const at = box.map((q) => ({ x: p.cx + q.x * Math.cos(turn) - q.y * Math.sin(turn), y: p.cy + q.x * Math.sin(turn) + q.y * Math.cos(turn) }));
      if (polygonClipping.intersection(ring(f.poly), ring(at)).length) out.add(`${c.id}/print/${p.id}`);
    }
    for (const b of boards) if (b.id !== owner && b.id !== f.panelId && b.pts.some((w) => within(f, w))) out.add(`${c.id}/board/${b.id}`);
    all.forEach((o, j) => {
      if (j === i || o.c.id === c.id) return;
      const flat = o.f.panelId === f.panelId && j > i && polygonClipping.intersection(ring(f.poly), ring(o.f.poly)).some((r) => polyArea(r[0].map(([x, y]) => ({ x, y }))) > 1);
      if (flat || flapPts[j].some((w) => within(f, w))) out.add(`flap/${[c.id, o.c.id].sort().join('/')}`);
    });
  });
  // a divider that would now stand on a flap, or lose its own
  for (const c of Object.values(d.connections)) if (c.geom?.dividerNote) out.add(`${c.id}/note/${c.geom.dividerNote}`);
  return out;
}

/** The sheets a design takes: as many of it as are made. */
const sheets = (d: Design, m: Measure) => (Object.values(d.pieces).some((p) => p.quantity > 1) ? sheetUse(d).sheets : m.sheets);

/**
 * A dieline while its flaps grow: each change is made on a copy, and kept only where nothing is lost by it. `passes` is
 * the caller's own check (what the design has is still there, and nothing new is said about it).
 */
export function grower(x: Design, passes: (y: Design) => boolean) {
  let cur = x, m = measure(x), area = gluedArea(x), crowd = crowding(x);
  let n = sheets(x, m);
  /** 'board': only the limit stood in the way. */
  const step = (change: (y: Design) => void, most: number): 'ok' | 'board' | 'no' => {
    const y: Design = structuredClone(cur);
    change(y);
    solve(y);
    const my = measure(y);
    if (my.pieces > m.pieces || my.glue > m.glue || my.tabs > m.tabs) return 'no';
    if (my.board > most) return 'board';
    const cy = crowding(y);
    if ([...cy].some((k) => !crowd.has(k))) return 'no';
    const ny = sheets(y, my);
    if (ny > n || !passes(y)) return 'no';
    (cur = y), (m = my), (area = gluedArea(y)), (crowd = cy), (n = ny);
    return 'ok';
  };
  /** A change for as many of the joints as will take it: all, or each half on its own. */
  const forEach = (ids: string[], change: (y: Design, id: string) => void, most: number): string[] => {
    if (!ids.length) return [];
    const before = area, was = cur, wasM = m, wasCrowd = crowd, wasN = n;
    const r = step((y) => ids.forEach((id) => change(y, id)), most);
    if (r === 'ok' && area > before + 1) return ids;
    if (r === 'ok') (cur = was), (m = wasM), (area = before), (crowd = wasCrowd), (n = wasN);
    if (r !== 'no' || ids.length === 1) return [];
    const half = ids.length >> 1;
    return [...forEach(ids.slice(0, half), change, most), ...forEach(ids.slice(half), change, most)];
  };
  return {
    get design() {
      return cur;
    },
    get board() {
      return m.board;
    },
    get area() {
      return area;
    },
    step,
    square: () => forEach(growable(cur), (y, id) => void (y.connections[id].flapSquare = true), m.board * (1 + MORE_BOARD)),
    longer: (most: number) => {
      const done: string[] = [];
      for (const depth of DEPTHS) {
        const left = growable(cur).filter((id) => !done.includes(id) && flapWidth(cur, cur.connections[id]) < depth - 1);
        done.push(...forEach(left, (y, id) => void (y.connections[id].flap = depth), most));
      }
      return done;
    },
  };
}
