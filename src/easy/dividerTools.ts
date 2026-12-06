// The Divider tool beyond the Board tool (the owner, 5 December 2026: "the divider tool can be upgraded and
// differentiated from the board tool in more ways, such as automatic parallel line snapping to other dividers, easy
// copy and paste and so on … explore what else"). What a divider can do that a board cannot, all on dividers' own
// terms (a divider's place is its row: the compartments either side of it):
// - a click in a compartment splits it in two, across its longer side (`splitLine`);
// - Ctrl+D repeats a divider at the same spacing, Ctrl+C / Ctrl+V copy one, to its own box or another (`duplicateDivider`,
//   `pasteDivider`);
// - the arrow keys nudge a divider across its row (`nudgeDivider`);
// - a row made into N equal compartments at once (`setRowCompartments`);
// - a whole box divided into rows × columns at once (`divideGrid`), from the Divider tool's button on a box.
// Drawing a divider also snaps its direction parallel or square to any divider or straight wall of its box
// (src/model/dividers.ts, `snapDividerLine`).
import type { Design, DividerRec, P2 } from '../model/types';
import { dividerGrid, dividerRow, dividersOn, isDivider, MIN_COMPARTMENT, rowAt, setDividerPos, spacedOffsets } from '../model/dividers';
import { addDividerRec, deletePanel, MIN_PANEL, parentConnection, solve } from '../model/ops';
import { tOf } from '../model/materials';
import { settleUnderFlaps } from '../model/settleDivider';
import { panelEdges } from '../model/edges';
import { dividerLine, isBoxBase, planDividerLine } from './recipes';

const rad = (deg: number) => (deg * Math.PI) / 180;
const dirOf = (rot: number): P2 => ({ x: Math.cos(rad(rot)), y: Math.sin(rad(rot)) });
const dot = (a: P2, b: P2) => a.x * b.x + a.y * b.y;
const along = (p: P2, n: P2, k: number): P2 => ({ x: p.x + n.x * k, y: p.y + n.y * k });

type Row = { n: P2; lo: number; hi: number; others: number[]; otherIds: string[]; pos: number; t: number };

/** The compartment of a row a point along its normal (`c`) is in: from the board or divider before it to the one after. */
function compartment(row: Row, c: number): [number, number] {
  let below = row.lo, above = row.hi;
  for (const o of row.others) {
    if (o + row.t <= c + 1e-6) below = Math.max(below, o + row.t);
    if (o >= c - 1e-6) above = Math.min(above, o);
  }
  return [below, above];
}

/** The clear space either side of a divider in its row, unrounded: [where the one before ends, where the one after starts]. */
function bounds(row: Row): [number, number] {
  let below = row.lo, above = row.hi;
  for (const o of row.others) {
    if (o + row.t <= row.pos + 1e-6) below = Math.max(below, o + row.t);
    if (o >= row.pos + row.t - 1e-6) above = Math.min(above, o);
  }
  return [below, above];
}

/**
 * A click with the Divider tool: the line that splits the compartment under the point in two equal ones, across its
 * longer side (along or across the box's grid); null where the point is on no compartment that has room for two.
 */
export function splitLine(d: Design, baseId: string, at: P2): { a: P2; b: P2 } | null {
  if (!d.panels[baseId]) return null;
  const g = dividerGrid(d, baseId), t = tOf(d, baseId);
  let best: { rot: number; n: P2; mid: number; c: number; size: number } | null = null;
  for (const rot of [g.grid, g.grid + 90]) {
    const row = rowAt(d, baseId, at, rot, t);
    if (!row) continue;
    const c = dot(at, row.n);
    const [below, above] = compartment(row, c);
    const size = above - below;
    if (c < below - 1e-6 || c > above + 1e-6 || size < 2 * MIN_COMPARTMENT + t) continue;
    if (!best || size > best.size + 1e-6) best = { rot, n: row.n, mid: (below + above) / 2, c, size };
  }
  if (!best) return null;
  const m = along(at, best.n, best.mid - best.c);
  const u = dirOf(best.rot);
  const line = { a: along(m, u, -MIN_PANEL), b: along(m, u, MIN_PANEL) };
  return planDividerLine(d, baseId, line.a, line.b)?.kind === 'divider' ? line : null;
}

/** Make the divider that splits the compartment under the point (one edit); its id, or null. */
export function splitAt(d: Design, baseId: string, at: P2): string | null {
  const l = splitLine(d, baseId, at);
  return l ? (dividerLine(d, baseId, l.a, l.b)?.id ?? null) : null;
}

/** A copy of a divider moved across its row so its slab starts at `pos` (along the row's normal); its id, or null. */
function copyAt(d: Design, id: string, row: Row, pos: number): string | null {
  const p = d.panels[id];
  if (!isDivider(p) || !p.place.host) return null;
  const rec: DividerRec = { ...p.divider, at: along(p.divider.at, row.n, pos - row.pos) };
  return addDividerRec(d, p.place.host, rec, p.h, p.place.side ?? 1);
}

/**
 * Where a copy of a divider goes in its row: its compartment repeated on the side with room for it (the side ahead
 * first), else the middle of the larger compartment beside it; null when neither has room.
 */
function copyPos(row: Row): number | null {
  const [below, above] = bounds(row);
  const t = row.t, behind = row.pos - below, ahead = above - row.pos - t;
  if (behind >= MIN_COMPARTMENT && ahead >= behind + t + MIN_COMPARTMENT) return row.pos + t + behind;
  if (ahead >= MIN_COMPARTMENT && behind >= ahead + t + MIN_COMPARTMENT) return row.pos - ahead - t;
  if (Math.max(ahead, behind) < t + 2 * MIN_COMPARTMENT) return null;
  return ahead >= behind ? (row.pos + t + above - t) / 2 : (below + row.pos - t) / 2;
}

/** Ctrl+D on a divider: a copy at the same spacing (or splitting the larger compartment beside it); its id, or null. */
export function duplicateDivider(d: Design, id: string): string | null {
  const row = dividerRow(d, id);
  const pos = row && copyPos(row);
  return row && pos !== null ? copyAt(d, id, row, pos) : null;
}

/** The box base a board belongs to: itself (a base with boards standing on it), a divider's base, or a wall's or lid's base. */
export function boxBaseOf(d: Design, panelId: string): string | null {
  const p = d.panels[panelId];
  if (isDivider(p) && p.place.host) return p.place.host;
  for (let id: string | undefined = panelId, k = 0; id && k < 20; id = parentConnection(d, id)?.a.panelId, k++) if (isBoxBase(d, id)) return id;
  return null;
}

/** A divider on the clipboard: what it is, and the box it came from. */
export type DividerClip = { src: string; host: string; rec: DividerRec; h: number; side: 1 | -1 };

export function dividerClipOf(d: Design, id: string): DividerClip | null {
  const p = d.panels[id];
  if (!isDivider(p) || !p.place.host) return null;
  return { src: id, host: p.place.host, rec: JSON.parse(JSON.stringify(p.divider)), h: p.h, side: p.place.side ?? 1 };
}

/** The middle of a board's outline (base-local). */
function middleOf(d: Design, baseId: string): P2 {
  const es = panelEdges(d.panels[baseId]);
  const xs = es.flatMap((e) => [e.a.x, e.b.x]), ys = es.flatMap((e) => [e.a.y, e.b.y]);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/**
 * Ctrl+V: the divider on the clipboard, into `baseId` (the box it came from when null). Into its own box, beside the
 * divider it was copied from as Ctrl+D puts it (where that one is gone, where it stood); into another box, through
 * its middle, turned as it was. Its id, or null where it does not fit.
 */
export function pasteDivider(d: Design, clip: DividerClip, baseId: string | null): string | null {
  const id = pasteInto(d, clip, baseId);
  // under the flaps that come in as that box closes
  if (id) settleUnderFlaps(d, id);
  return id;
}

function pasteInto(d: Design, clip: DividerClip, baseId: string | null): string | null {
  const host = baseId ?? clip.host;
  if (!d.panels[host]) return null;
  if (host === clip.host) {
    const src = d.panels[clip.src];
    if (isDivider(src) && src.place.host === host) return duplicateDivider(d, clip.src);
    return addDividerRec(d, host, clip.rec, clip.h, clip.side);
  }
  const rec: DividerRec = { ...clip.rec, at: middleOf(d, host) };
  const id = addDividerRec(d, host, rec, clip.h, clip.side);
  if (!id) return null;
  // where the middle is taken by another divider: beside it
  const row = dividerRow(d, id);
  if (row && row.others.some((o) => Math.abs(o - row.pos) < row.t)) {
    deletePanel(d, id);
    solve(d);
    return null;
  }
  return id;
}

/**
 * The arrow keys on a divider: across its row by `step` mm, towards the arrow (base-local: → +x, ↑ +y), stopping
 * short of the boards either side. False when the arrow runs along it, or it cannot move.
 */
export function nudgeDivider(d: Design, id: string, dx: number, dy: number): boolean {
  const row = dividerRow(d, id);
  if (!row) return false;
  const k = dx * row.n.x + dy * row.n.y;
  const step = Math.hypot(dx, dy);
  if (step < 1e-9 || Math.abs(k) < 0.3 * step) return false;
  const [below, above] = bounds(row);
  const pos = Math.min(above - row.t - 0.5, Math.max(below + 0.5, row.pos + Math.sign(k) * step));
  if (Math.abs(pos - row.pos) < 1e-6) return false;
  setDividerPos(d, id, pos);
  solve(d);
  return true;
}

/** How many compartments a divider's row has (its parallel dividers between the boards either side, and one). */
export function rowCompartments(d: Design, id: string): number {
  const row = dividerRow(d, id);
  return row ? row.others.length + 2 : 0;
}

/** The most compartments a divider's row can have, each at least MIN_COMPARTMENT wide. */
export function rowMaxCompartments(d: Design, id: string): number {
  const row = dividerRow(d, id);
  if (!row) return 0;
  return Math.max(2, Math.floor((row.hi - row.lo + row.t) / (MIN_COMPARTMENT + row.t)));
}

/**
 * A divider's row made into `n` equal compartments (one edit): its parallel dividers kept and spaced evenly, copies
 * of this one added where more are needed, the farthest from it taken away where fewer are. False when they would
 * not fit.
 */
export function setRowCompartments(d: Design, id: string, n: number): boolean {
  const row = dividerRow(d, id);
  if (!row || n < 2) return false;
  const t = row.t, need = n - 1;
  if ((row.hi - row.lo - need * t) / n < MIN_COMPARTMENT) return false;
  const offs = spacedOffsets(row.lo, row.hi, need, t);
  // the dividers in the row by place along its normal
  const have = [{ id, pos: row.pos }, ...row.otherIds.map((x, k) => ({ id: x, pos: row.others[k] }))].sort((a, b) => a.pos - b.pos);
  // fewer: the farthest from this one go
  const keep = [...have].sort((a, b) => Math.abs(a.pos - row.pos) - Math.abs(b.pos - row.pos)).slice(0, need);
  for (const h of have) if (!keep.includes(h)) deletePanel(d, h.id);
  const kept = have.filter((h) => keep.includes(h));
  // each kept divider to its place, in order (a divider turned the other way measures from its own side)
  kept.forEach((h, k) => {
    const own = dividerRow(d, h.id);
    if (!own) return;
    const same = dot(own.n, row.n) > 0;
    setDividerPos(d, h.id, same ? offs[k] : -(offs[k] + t));
  });
  // more: copies of this one at the places left (measured from where this one is now)
  const mine = { ...row, pos: offs[kept.findIndex((h) => h.id === id)] };
  for (const pos of offs.slice(kept.length)) copyAt(d, id, mine, pos);
  solve(d);
  return true;
}

/**
 * Divide a box into `rows` × `cols` equal compartments at once (the Divider tool's button on a box): the lines, along
 * and across the box's own axis, each from wall to wall through the dividers across it. Cols − 1 dividers across the
 * box's axis, rows − 1 along it.
 */
export function divideGridLines(d: Design, baseId: string, rows: number, cols: number): { a: P2; b: P2 }[] | null {
  const B = d.panels[baseId];
  if (!B || rows < 1 || cols < 1 || rows * cols < 2) return null;
  const box = dividerGrid(d, baseId).box, t = tOf(d, baseId);
  const mid = middleOf(d, baseId);
  const out: { a: P2; b: P2 }[] = [];
  for (const [rot, n] of [
    [box + 90, cols],
    [box, rows],
  ] as const) {
    if (n < 2) continue;
    // the row across these lines, through the box's middle: from wall to wall (dividers already there do not bound it)
    const row = rowAt(d, baseId, mid, rot, t);
    const cross = rowAt(d, baseId, mid, rot + 90, t);
    if (!row || !cross) return null;
    if ((row.hi - row.lo - (n - 1) * t) / n < MIN_COMPARTMENT) return null;
    const c = dot(mid, row.n), cc = dot(mid, cross.n);
    const u = dirOf(rot);
    // from just inside one wall to just inside the other: the line reaches past every divider it crosses
    const s = dot(u, cross.n) > 0 ? 1 : -1;
    const lo = (cross.lo - cc + 1) * s, hi = (cross.hi - cc - 1) * s;
    for (const off of spacedOffsets(row.lo, row.hi, n - 1, t)) {
      const m = along(mid, row.n, off + t / 2 - c);
      out.push({ a: along(m, u, Math.min(lo, hi)), b: along(m, u, Math.max(lo, hi)) });
    }
  }
  return out;
}

/** Divide a box into rows × columns (one edit): the dividers it had go first. The number made, or null where they do not fit. */
export function divideGrid(d: Design, baseId: string, rows: number, cols: number): number | null {
  // planned first (walls bound it, not dividers), so a grid that does not fit leaves the box as it was
  const lines = divideGridLines(d, baseId, rows, cols);
  if (!lines) return null;
  const was = dividersOn(d, baseId);
  for (const id of was) deletePanel(d, id);
  if (was.length) solve(d);
  let made = 0;
  for (const l of lines) if (dividerLine(d, baseId, l.a, l.b)) made++;
  return made;
}
