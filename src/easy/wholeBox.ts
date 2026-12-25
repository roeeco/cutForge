// A box as one thing (CASCADING_WORKSHOP_PLAN.md §4, the owner, 25 December 2026): which boards belong to it, for the
// first click that selects it, the boards that light up with it, the parts list's groups, and deleting it whole.
//
// A board belongs to a box when it is its base, its lid (made any way), or carried by one of those: grown on it, or
// placed on its face, on and on. So does a loose board built into it: joined to two or more of its boards (a scoop's
// ramp, a partition) or lying inside it. A board that is the base of another box is that box's own, and one that only
// touches a box from outside is a board by itself.
import type { Design, V3 } from '../model/types';
import { boxLid, lidParts } from './lid';
import { removePanelRecord } from '../model/place';
import { movePanel, panelYaw, parentConnection, rotatePanel, solve } from '../model/ops';
import { panelEdges } from '../model/edges';
import { tOf } from '../model/materials';
import { matDir, toLocal, toWorld } from '../model/frame';
import { v3dot, v3sub } from '../geom/v3';

/** The base boards of the design's boxes (a lid made as a box of its own is not one). */
const basesOf = (d: Design): string[] => Object.values(d.trays ?? {}).filter((t) => !t.lidOf && d.panels[t.baseId]).map((t) => t.baseId);

function work(d: Design): Map<string, string> {
  const home = new Map<string, string>();
  const bases = basesOf(d);
  if (!bases.length) return home;
  const own = new Set(bases);
  const on = new Map<string, string[]>();
  const carry = (a: string | null | undefined, b: string) => void (a && on.set(a, [...(on.get(a) ?? []), b]));
  for (const c of Object.values(d.connections)) if (c.grown) carry(c.a.panelId, c.b.panelId);
  for (const id of d.order) carry(d.panels[id]?.place?.host, id);
  for (const t of Object.values(d.trays)) {
    if (t.lidOf || !d.panels[t.baseId]) continue;
    const queue = [t.baseId, ...lidParts(d, boxLid(d, t.id)), ...Object.values(d.trays).filter((x) => x.lidOf === t.id).map((x) => x.baseId)];
    for (const id of d.order) {
      const p = d.panels[id];
      // what a box makes for itself: a loose lid, its rim, a lid on pins, a hinge's knuckles
      if (p && [p.lidOf, p.pinLid, p.followLid].some((r) => r?.tray === t.id)) queue.push(id);
      else if (id.startsWith(`${t.id}/`)) queue.push(id);
    }
    while (queue.length) {
      const id = queue.pop()!;
      if (home.has(id) || !d.panels[id] || (own.has(id) && id !== t.baseId)) continue;
      home.set(id, t.baseId);
      queue.push(...(on.get(id) ?? []));
    }
  }
  // the loose boards built into a box, one that holds on to another of them too (a gear on its pinion's shaft)
  const loose = d.order.filter((id) => !home.has(id) && !!d.panels[id]);
  for (let again = loose.length > 0; again; ) {
    again = false;
    for (const id of loose) {
      if (home.has(id)) continue;
      const base = builtInto(d, home, id) ?? bases.find((b) => inside(d, b, id));
      if (!base) continue;
      again = true;
      const queue = [id];
      while (queue.length) {
        const at = queue.pop()!;
        if (home.has(at) || !d.panels[at] || own.has(at)) continue;
        home.set(at, base);
        queue.push(...(on.get(at) ?? []));
      }
    }
  }
  return home;
}

/** The one box this board is joined to two or more boards of. */
function builtInto(d: Design, home: Map<string, string>, id: string): string | null {
  const met = new Map<string, Set<string>>();
  for (const c of Object.values(d.connections)) {
    const other = c.a.panelId === id ? c.b.panelId : c.b.panelId === id ? c.a.panelId : null;
    const base = other && home.get(other);
    if (base) met.set(base, (met.get(base) ?? new Set()).add(other));
  }
  return met.size === 1 && [...met.values()][0].size > 1 ? [...met.keys()][0] : null;
}

/** Does this board lie within the box? */
function inside(d: Design, baseId: string, id: string): boolean {
  const B = d.panels[baseId], p = d.panels[id], t = Object.values(d.trays).find((x) => x.baseId === baseId);
  if (!B || !t) return false;
  const within = (w: V3, tol: number) => {
    const q = toLocal(B.frame, w), up = v3dot(v3sub(w, B.frame.o), matDir(B.frame));
    return q.x >= -tol && q.y >= -tol && q.x <= B.w + tol && q.y <= B.h + tol && Math.abs(up) <= t.height + tol;
  };
  // its middle within the walls, and no corner far out of them (a sliding lid stands part open)
  const reach = Math.max(20, 0.4 * Math.min(B.w, B.h));
  return within(toWorld(p.frame, p.w / 2, p.h / 2), tOf(d, baseId)) && panelEdges(p).every((e) => within(toWorld(p.frame, e.a.x, e.a.y), reach));
}

/**
 * The boards that carry a box: its base, and the loose boards built into it, which nothing else moves (a lid of its own
 * keeps its place beside its box by itself).
 */
export const boxRoots = (d: Design, baseId: string): string[] => rootsOf(d, homes(d), baseId);
function rootsOf(d: Design, m: Map<string, string>, baseId: string): string[] {
  const lids = new Set(Object.values(d.trays).filter((t) => t.lidOf).map((t) => t.baseId));
  return [baseId, ...d.order.filter((id) => {
    const p = d.panels[id];
    if (id === baseId || m.get(id) !== baseId || parentConnection(d, id)) return false;
    return !p.place?.host && !p.lidOf && !p.pinLid && !p.topRing && !p.knuckle && !p.cleat && !p.fitting && !p.disc && !p.mechHelper && !lids.has(id);
  })];
}

/** Move a box on the floor, with the loose boards built into it (`roots` from the design before the drag). */
export function moveBox(d: Design, roots: string[], dx: number, dz: number) {
  // the loose ones first, unsolved, and the base last: solved in between, joints that hold them would come apart
  const [base, ...loose] = roots;
  for (const id of loose) {
    const p = d.panels[id];
    if (!p) continue;
    if (p.place) (p.place.x += dx), (p.place.y -= dz);
    else p.frame = { ...p.frame, o: [p.frame.o[0] + dx, p.frame.o[1], p.frame.o[2] + dz] };
  }
  movePanel(d, base, dx, dz);
}

const r12 = (x: number) => (Math.abs(x) < 1e-12 ? 0 : Math.round(x * 1e12) / 1e12);
/** Turn a box about its base's middle. */
export function turnBox(d: Design, roots: string[], deg: number) {
  const b = d.panels[roots[0]];
  if (!b) return;
  const c = toWorld(b.frame, b.w / 2, b.h / 2), a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  // counter-clockwise from above, as rotatePanel does
  const turn = (v: V3): V3 => [r12(v[0] * cos + v[2] * sin), v[1], r12(-v[0] * sin + v[2] * cos)];
  for (const id of roots.slice(1)) {
    const p = d.panels[id];
    if (!p) continue;
    const f = p.frame, o = turn([f.o[0] - c[0], f.o[1], f.o[2] - c[2]]);
    if (p.place) rotatePanel(d, id, deg, [c[0], c[2]]);
    else p.frame = { ...f, o: [r12(c[0] + o[0]), f.o[1], r12(c[2] + o[2])], u: turn(f.u), v: turn(f.v) };
  }
  rotatePanel(d, roots[0], deg, [c[0], c[2]]);
}

/** Set which way a box faces. */
export const setBoxYaw = (d: Design, roots: string[], deg: number) => {
  const b = d.panels[roots[0]];
  if (b) turnBox(d, roots, deg - panelYaw(b));
};

/** The box on this base as it is now (a design being changed): its boards and what carries it; null for another board. */
export function boxOn(d: Design, baseId: string): { boards: string[]; roots: string[] } | null {
  const m = work(d);
  if (m.get(baseId) !== baseId) return null;
  return { boards: d.order.filter((id) => m.get(id) === baseId), roots: rootsOf(d, m, baseId) };
}

const kept = new WeakMap<Design, Map<string, string>>();
/** Every board of a box, by its box's base. For the design in the store (it never changes in place). */
function homes(d: Design): Map<string, string> {
  let m = kept.get(d);
  if (!m) kept.set(d, (m = work(d)));
  return m;
}

/** The base of the box a board belongs to (the base's own id for the base itself), or null for a board of no box. */
export const boxHome = (d: Design, id: string): string | null => homes(d).get(id) ?? null;

/** Every board of the box on this base, in the design's order. */
export function boxBoards(d: Design, baseId: string): string[] {
  const m = homes(d);
  return d.order.filter((id) => m.get(id) === baseId);
}

/** The bases of the design's boxes, in the design's order. */
export const boxesIn = (d: Design): string[] => d.order.filter((id) => homes(d).get(id) === id);

/** Take a box away with everything that belongs to it. Another box or board standing on it drops to the floor. */
export function deleteBox(d: Design, baseId: string): void {
  const m = work(d);
  const ids = d.order.filter((id) => m.get(id) === baseId);
  if (!ids.length) return;
  const set = new Set(ids);
  // the trays first, so that nothing is made again for a board on its way out
  for (const t of Object.values(d.trays)) if (set.has(t.baseId)) delete d.trays[t.id];
  for (const id of ids) removePanelRecord(d, id);
  for (const id of ids) if (d.closures?.[id]) delete d.closures[id];
  if (d.contents) d.contents = d.contents.filter((c) => !set.has(c.baseId));
  solve(d);
}
