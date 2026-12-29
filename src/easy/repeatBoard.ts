/**
 * Smart duplicate for boards (the owner, 22 December 2026), as for shapes (sculpt/repeat.ts) and in the sketch
 * (sketch/repeat.ts): duplicate a board, move, turn or resize the copy while it stays selected, and duplicating again
 * repeats that step. The step is read from the two boards as they are now, so every way of changing the copy counts.
 *
 * - A copy starts beside its original, not on it: boards that touch are joined. So the first place is a step too, and
 *   duplicating again without moving the copy makes an even row.
 * - It is taken in the board's own frame, on the face it is on, and in millimetres: a copy 10 mm shorter is followed by
 *   one shorter by 10 mm more.
 * - What a board carries comes with it: its shapes, the boards grown on it and the boards placed on it, joined as they
 *   are. Its joints with the boards around it are found again where the copy stands, of the kind chosen for the original.
 * - A divider's first copy goes where it always went, to an equal compartment (easy/dividerTools.ts).
 */
import type { Closure, Connection, Design, DividerRec, Frame, P2, Panel, PanelPlace, Tray, V3 } from '../model/types';
import { addDividerRec, connectSeams, deletePanel, MIN_PANEL, newId, parentConnection, setConnection, setPanelSize, solve } from '../model/ops';
import { commonPlane, footprint, shift, surfaceFrame } from '../model/arrange';
import { hostedOn } from '../model/place';
import { isAutoName } from '../model/names';
import { isDivider } from '../model/dividers';
import { GROOVE } from '../model/foldChecks';
import { matDir } from '../model/frame';
import { tOf } from '../model/materials';
import { v3add, v3dot, v3mul, v3sub } from '../geom/v3';
import { TURN_MAX } from '../model/turn';
import { duplicateDivider } from './dividerTools';
import { boxOn } from './wholeBox';

const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Where a board was when it was copied. */
type Stand = { place?: PanelPlace; divider?: DividerRec; frame: Frame; w: number; h: number };
/** The last duplicate: the copies, each with the place of the board it was made from and its own when it was made. */
export type BoardStep = { to: string[]; from: Stand[]; made: Stand[]; again?: true };

/** Why a board has no copy: joined to the edge it grew from, a lid or fitting placed by its box, no room, several that share no surface. */
export type CopyWhy = 'grown' | 'fitted' | 'noRoom' | 'mixed';

const standOf = (p: Panel): Stand => plain({ ...(p.place ? { place: p.place } : {}), ...(p.divider ? { divider: p.divider } : {}), frame: p.frame, w: p.w, h: p.h });

/** Can this board be duplicated (null), or why not. */
export function copyBlocked(d: Design, ids: string[]): CopyWhy | null {
  for (const id of ids) {
    const p = d.panels[id];
    if (!p) return 'fitted';
    if (parentConnection(d, id)) return 'grown';
    // placed by its box on every solve: a second one would lie on the first
    if (p.lidOf || p.pinLid || p.topRing || p.knuckle || p.cleat || p.fitting || p.disc || p.mechHelper || Object.values(d.trays ?? {}).some((t) => t.lidOf && t.baseId === id)) return 'fitted';
  }
  if (ids.length > 1 && (ids.some((id) => isDivider(d.panels[id])) || !('surface' in commonPlane(d, ids)))) return 'mixed';
  return null;
}

/** A board and all it carries: the boards grown on it and placed on it, on and on. */
function carried(d: Design, id: string): string[] {
  const set = new Set([id]), queue = [id];
  while (queue.length) {
    const at = queue.pop()!;
    const next = [...Object.values(d.connections).flatMap((c) => (c.grown && c.a.panelId === at ? [c.b.panelId] : [])), ...hostedOn(d, at)];
    for (const x of next) if (d.panels[x] && !set.has(x)) set.add(x), queue.push(x);
  }
  return d.order.filter((x) => set.has(x));
}

/** The records of some boards with new ids throughout, wherever one is named. */
function renamed<T>(chunk: T, ids: string[]): T {
  const text = JSON.stringify(chunk);
  const map = new Map(ids.map((id) => [id, newId('p')]));
  // what a box makes for itself is found by the box's name in its own (a wall, a carton's flap: `<tray>/…`)
  for (const id of ids) {
    const of = ids.find((x) => id.startsWith(`${x}/`));
    if (of) map.set(id, map.get(of)! + id.slice(of.length));
  }
  // shapes, lines, pictures and folds have ids of their own; a groove's name says what it is and is kept
  for (const m of text.matchAll(/"id":"([^"\\]+)"/g)) if (!map.has(m[1]) && /[_:]/.test(m[1]) && !m[1].startsWith(GROOVE)) map.set(m[1], newId('x'));
  const long = [...map.keys()].filter((id) => /_[a-z0-9]{6,}$/.test(id));
  return JSON.parse(
    text.replace(/"((?:[^"\\]|\\.)*)"/g, (all, s: string) => {
      const to = map.get(s);
      if (to) return `"${to}"`;
      const inside = long.filter((id) => s.includes(id));
      return inside.length ? `"${inside.reduce((x, id) => x.split(id).join(map.get(id)!), s)}"` : all;
    }),
  ) as T;
}

/**
 * A second of a board and all it carries, exactly where the first is, not joined to anything else yet. A box's base
 * brings the whole box: its lid beside it and the loose boards built into it too.
 */
function cloneBoard(d: Design, id: string): { id: string; pairs: [string, string][]; loose: string[] } {
  const box = boxOn(d, id);
  const ids = box ? box.boards : carried(d, id), set = new Set(ids);
  // (how a lid closes is worked out from its closure on every solve, and is made again for the copy)
  const own = (c: Connection) => set.has(c.a.panelId) && set.has(c.b.panelId) && !(c.kind === 'closure' && c.auto);
  const trays = Object.values(d.trays ?? {}).filter((t) => set.has(t.baseId));
  const chunk = {
    panels: ids.map((x) => d.panels[x]),
    connections: Object.values(d.connections).filter(own),
    trays: trays as Tray[],
    closures: Object.entries(d.closures ?? {}).filter(([k]) => set.has(k)) as [string, Closure][],
    apart: (d.noAutoSeams ?? []).filter((k) => k.split('|').every((x) => set.has(x))).map((k) => k.split('|')),
  };
  const c = renamed(chunk, [...ids, ...chunk.connections.map((x) => x.id), ...trays.map((t) => t.id)]);
  c.panels.forEach((p, i) => {
    if (isAutoName(p.name)) p.name = `${d.order.length + 1}`;
    // made from a shape's face, or held to a board that is not copied: the copy is a board of its own
    delete p.src;
    if (p.mate && !c.panels.some((q) => JSON.stringify(p.mate).includes(q.id) && q.id !== p.id)) delete p.mate;
    d.panels[p.id] = p;
    d.order.push(p.id);
    d.pieces[p.id] = { ...(d.pieces[ids[i]] ?? {}), quantity: 1 };
  });
  for (const x of c.connections) d.connections[x.id] = x;
  if (c.trays.length) for (const t of c.trays) (d.trays ??= {})[t.id] = t;
  if (c.closures.length) for (const [k, v] of c.closures) (d.closures ??= {})[k] = v;
  if (c.apart.length) d.noAutoSeams = [...(d.noAutoSeams ?? []), ...c.apart.map((k) => [...k].sort().join('|'))];
  const copyOf = (x: string) => c.panels[ids.indexOf(x)].id;
  return { id: copyOf(id), pairs: ids.map((x) => [x, copyOf(x)]), loose: box ? box.roots.slice(1).map(copyOf) : [] };
}

/** Join a copy to the boards it meets, each joint as chosen for the original's with the same board. */
function joinAs(d: Design, pairs: [string, string][]) {
  const of = new Map(pairs);
  // boards the student keeps apart stay apart
  const apart = (d.noAutoSeams ?? []).flatMap((k) => {
    const [a, b] = k.split('|');
    return of.has(a) !== of.has(b) ? [[of.get(a) ?? a, of.get(b) ?? b].sort().join('|')] : [];
  });
  if (apart.length) d.noAutoSeams = [...new Set([...(d.noAutoSeams ?? []), ...apart])];
  solve(d);
  const keep = new Set(apart);
  for (const [, id] of pairs) connectSeams(d, id);
  for (const c of Object.values(d.connections)) if (!c.grown && keep.has([c.a.panelId, c.b.panelId].sort().join('|'))) delete d.connections[c.id];
  for (const c of Object.values(d.connections)) {
    if (c.grown || of.has(c.a.panelId) === of.has(c.b.panelId)) continue;
    const a = of.get(c.a.panelId) ?? c.a.panelId, b = of.get(c.b.panelId) ?? c.b.panelId;
    const n = Object.values(d.connections).find((x) => !x.grown && ((x.a.panelId === a && x.b.panelId === b && x.a.edge === c.a.edge) || (x.a.panelId === b && x.b.panelId === a && x.b.edge === c.a.edge)));
    if (!n) continue;
    if (c.auto === false && n.kind !== c.kind) setConnection(d, n.id, { kind: c.kind });
    setConnection(d, n.id, { fingers: c.fingers, tabs: c.tabs, tabWidth: c.tabWidth ?? null, flap: c.flap, ...(c.tabLen && c.tabLen !== n.tabLen ? { tabLen: c.tabLen } : {}) });
  }
  solve(d);
}

/** The loose boards of a copied box, carried to where its base went (they were made where the first ones are). */
function bring(d: Design, loose: string[], from: Frame, to: Frame) {
  if (!loose.length) return;
  const axes = (f: Frame): V3[] => [f.u, f.v, matDir(f)];
  const S = axes(from), C = axes(to);
  const clean = (x: V3) => x.map((k) => Math.round(k * 1e9) / 1e9) as V3;
  const move = (x: V3): V3 => S.reduce<V3>((a, e, i) => v3add(a, v3mul(C[i], v3dot(x, e))), [0, 0, 0]);
  const add0 = (t: Frame, s: Frame, o: V3) => v3add(t.o, move(v3sub(o, s.o)));
  for (const id of loose) {
    const f = d.panels[id].frame, pl = d.panels[id].place;
    // one put on the floor is where its place says
    if (pl) {
      const at = v3sub(add0(to, from, f.o), f.o);
      pl.x += at[0];
      pl.y -= at[2];
      continue;
    }
    d.panels[id].frame = { ...f, o: clean(v3add(to.o, move(v3sub(f.o, from.o)))), u: clean(move(f.u)), v: clean(move(f.v)) };
  }
}

const turn = (q: P2, deg: number): P2 => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: q.x * c - q.y * s, y: q.x * s + q.y * c };
};
/** On a face: what carried `s` onto `c`, done once more to `c`. */
function onward<T extends { x: number; y: number; rot: number }>(s: T, c: T): { x: number; y: number; rot: number } {
  const by = turn({ x: c.x - s.x, y: c.y - s.y }, c.rot - s.rot);
  return { x: r6(c.x + by.x), y: r6(c.y + by.y), rot: r6((((c.rot + c.rot - s.rot) % 360) + 360) % 360) };
}
/** The same for a board that stands in space by its frame. */
function onwardFrame(s: Frame, c: Frame): Frame {
  const axes = (f: Frame): V3[] => [f.u, f.v, matDir(f)];
  const S = axes(s), C = axes(c);
  const move = (x: V3): V3 => S.reduce<V3>((a, e, i) => v3add(a, v3mul(C[i], v3dot(x, e))), [0, 0, 0]);
  const clean = (x: V3) => x.map((k) => Math.round(k * 1e9) / 1e9) as V3;
  return { ...c, o: clean(v3add(c.o, move(v3sub(c.o, s.o)))), u: clean(move(c.u)), v: clean(move(c.v)) };
}

/** Is there still a step to repeat: the copies are there, on the face their originals were on? */
export function stepHeld(d: Design, step: BoardStep): boolean {
  return step.to.every((id, i) => {
    const p = d.panels[id], s = step.from[i];
    if (!p || parentConnection(d, id) || !!p.divider !== !!s.divider || !!p.place !== !!s.place) return false;
    if (!p.place) return p.frame.side === s.frame.side;
    const a = p.place, b = s.place!;
    return a.host === b.host && a.face === b.face && a.pose === b.pose && (a.side ?? 1) === (b.side ?? 1);
  });
}
/** Has a copy been changed since it was made? */
export const stepChanged = (d: Design, step: BoardStep): boolean =>
  step.to.some((id, i) => {
    const p = d.panels[id], m = step.made[i];
    if (!p) return false;
    // a divider's ends are found again as things change around it: where it was drawn is what is its own
    const own = (x: Stand | Panel) => JSON.stringify([x.divider ? [x.divider.at, x.divider.rot] : (x.place ?? x.frame), x.divider ? 0 : x.w, x.h]);
    return own(p) !== own(m);
  });

type Made = { to: string[]; step: BoardStep } | { why: CopyWhy };

/** Where the first copy goes: beside the boards on their surface, clear of what is there where there is room. */
function beside(d: Design, ids: string[]): P2 | null {
  const c = commonPlane(d, ids.length > 1 ? ids : [ids[0], ids[0]]);
  if (!('surface' in c)) return null;
  const F = surfaceFrame(d, c.surface);
  if (!F) return null;
  const box = (xs: string[]) => {
    const b = xs.map((id) => footprint(d, F, id));
    return { minX: Math.min(...b.map((q) => q.minX)), maxX: Math.max(...b.map((q) => q.maxX)), minY: Math.min(...b.map((q) => q.minY)), maxY: Math.max(...b.map((q) => q.maxY)) };
  };
  // a box takes the room of all its boards, its lid beside it too
  const all = ids.flatMap((id) => boxOn(d, id)?.boards ?? carried(d, id));
  const me = box(ids.some((id) => boxOn(d, id)) ? all : ids);
  const host = c.surface.kind === 'face' ? box([c.surface.host]) : null;
  const pl = d.panels[ids[0]].place;
  if (ids.length === 1 && pl?.pose === 'standing') {
    // across its line, toward the side with more room
    const n = turn({ x: 0, y: 1 }, pl.rot), t = tOf(d, ids[0]);
    const room = (k: 1 | -1) => (!host ? Infinity : Math.min(Math.abs(n.x) > 1e-6 ? (n.x * k > 0 ? host.maxX - me.maxX : me.minX - host.minX) / Math.abs(n.x) : Infinity, Math.abs(n.y) > 1e-6 ? (n.y * k > 0 ? host.maxY - me.maxY : me.minY - host.minY) / Math.abs(n.y) : Infinity));
    const k = room(1) >= room(-1) ? 1 : -1;
    const by = Math.min(20 + t, Math.max(room(k), t + 2));
    return { x: r6(n.x * k * by), y: r6(n.y * k * by) };
  }
  const W = me.maxX - me.minX + 10, H = me.maxY - me.minY + 10;
  const mine = new Set(all);
  const others = d.order.filter((id) => !mine.has(id) && (host ? d.panels[id].place?.host === pl!.host : !d.panels[id].place?.host && !parentConnection(d, id))).map((id) => footprint(d, F, id));
  const clear = (x: number, y: number) => !others.some((o) => o.minX < me.maxX + x - 0.01 && o.maxX > me.minX + x + 0.01 && o.minY < me.maxY + y - 0.01 && o.maxY > me.minY + y + 0.01);
  const within = (x: number, y: number) => !host || (me.minX + x >= host.minX - 0.01 && me.maxX + x <= host.maxX + 0.01 && me.minY + y >= host.minY - 0.01 && me.maxY + y <= host.maxY + 0.01);
  for (let i = 1; i <= 30; i++) for (const [x, y] of [[W * i, 0], [-W * i, 0], [0, -H * i], [0, H * i]]) if (within(x, y) && clear(x, y)) return { x: r6(x), y: r6(y) };
  return { x: 10, y: -10 };
}

/** Still on the face it stands on (its middle, against the face's box)? The floor has no end. */
function onHost(d: Design, id: string): boolean {
  const p = d.panels[id], host = p.place?.host;
  if (!host || !d.panels[host]) return true;
  const F = d.panels[host].frame, a = footprint(d, F, id), b = footprint(d, F, host);
  const x = (a.minX + a.maxX) / 2, y = (a.minY + a.maxY) / 2;
  return x > b.minX && x < b.maxX && y > b.minY && y < b.maxY;
}

const finish = (d: Design, from: Stand[], to: string[], again: boolean): Made => ({ to, step: { to, from, made: to.map((id) => standOf(d.panels[id])), ...(again ? { again: true as const } : {}) } });

/** A divider's copy with what is on the divider: its shapes, lines, pictures and board. */
function dress(d: Design, from: string, to: string) {
  const s = d.panels[from], c = d.panels[to];
  const { panels: [n] } = renamed({ panels: [s] }, [from]);
  c.details = [...n.details.filter((x) => !x.id.startsWith(GROOVE)), ...c.details];
  if (n.lines) c.lines = n.lines;
  if (n.prints) c.prints = n.prints;
  if (n.material) c.material = n.material;
  if (!isAutoName(s.name)) c.name = s.name;
  solve(d);
}

/** Duplicate boards: copies beside them, or, for the copies last made and still held, one more with the same step. */
export function duplicateBoards(d: Design, ids: string[], last?: BoardStep | null): Made {
  const held = !!last && last.to.length === ids.length && last.to.every((x) => ids.includes(x)) && stepHeld(d, last);
  const from = held ? last.to : ids;
  const why = copyBlocked(d, from);
  if (why) return { why };
  const stands = from.map((id) => standOf(d.panels[id]));

  if (isDivider(d.panels[from[0]])) {
    const id = from[0], p = d.panels[id];
    let made: string | null;
    const again = held && (!!last.again || stepChanged(d, last));
    if (again) {
      const s = last.from[0], a = s.divider!, b = p.divider!;
      const to = onward({ ...a.at, rot: a.rot }, { ...b.at, rot: b.rot });
      const h = r6(2 * p.h - s.h);
      made = h < MIN_PANEL ? null : addDividerRec(d, p.place!.host!, { ...plain(b), at: { x: to.x, y: to.y }, rot: to.rot }, h, p.place!.side ?? 1);
      if (made && !onHost(d, made)) deletePanel(d, made), (made = null);
    } else made = duplicateDivider(d, id);
    if (!made) return { why: 'noRoom' };
    dress(d, id, made);
    return finish(d, stands, [made], again);
  }

  if (!held) {
    const by = beside(d, from);
    const c = commonPlane(d, from.length > 1 ? from : [from[0], from[0]]);
    if (!by || !('surface' in c)) return { why: from.length > 1 ? 'mixed' : 'fitted' };
    const made = from.map((id) => cloneBoard(d, id));
    made.forEach((m, i) => {
      shift(d, c.surface, m.id, by.x, by.y);
      bring(d, m.loose, d.panels[from[i]].frame, d.panels[m.id].frame);
    });
    for (const m of made) joinAs(d, m.pairs);
    return finish(d, stands, made.map((m) => m.id), false);
  }

  const next = from.map((id, i) => {
    const p = d.panels[id], s = last.from[i], a = s.place, b = p.place;
    const cap = (x: number) => Math.max(-TURN_MAX, Math.min(TURN_MAX, x));
    const place = a && b ? { ...plain(b), ...onward(a, b), ...(a.roll || b.roll ? { roll: cap(2 * (b.roll ?? 0) - (a.roll ?? 0)) } : {}), ...(a.tilt || b.tilt ? { tilt: cap(2 * (b.tilt ?? 0) - (a.tilt ?? 0)) } : {}) } : undefined;
    return { place, frame: place ? undefined : onwardFrame(s.frame, p.frame), w: r6(2 * p.w - s.w), h: r6(2 * p.h - s.h) };
  });
  if (next.some((n) => n.w < MIN_PANEL || n.h < MIN_PANEL)) return { why: 'noRoom' };
  const on = from.every((id) => onHost(d, id));
  const made = from.map((id) => cloneBoard(d, id));
  made.forEach((m, i) => {
    const p = d.panels[m.id], n = next[i];
    if (n.place) p.place = n.place;
    else p.frame = n.frame!;
    if (Math.abs(n.w - p.w) > 1e-6 || Math.abs(n.h - p.h) > 1e-6) setPanelSize(d, m.id, Math.abs(n.w - p.w) > 1e-6 ? n.w : undefined, Math.abs(n.h - p.h) > 1e-6 ? n.h : undefined);
  });
  solve(d);
  made.forEach((m, i) => bring(d, m.loose, d.panels[from[i]].frame, d.panels[m.id].frame));
  if (on && !made.every((m) => onHost(d, m.id))) return { why: 'noRoom' };
  for (const m of made) joinAs(d, m.pairs);
  return finish(d, stands, made.map((m) => m.id), true);
}
