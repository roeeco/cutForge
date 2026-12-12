// A hinge the design already has, as a moving part (mech_and_optimise plan M2, *First* and *Second*): a grown card flap
// turning on its own crease, or a pin-hinged lid on its own pin. Nothing is made: the record (`Hinge`) names the crease
// or the lid, its line and its moving group are read from the design every time. The assembled pose is 0; the trial's
// angle is relative to it (positive opens), and `Connection.angle` is never written by a trial.
import type { Design, V3 } from './types';
import type { Hinge } from './motionTypes';
import { newId, parentConnection, solve } from './ops';
import { matDir, toWorld } from './frame';
import { tOf } from './materials';
import { bandOf } from './bands';
import { moverSet } from './planeSnap';
import { isConstruction } from './place';
import { lidFront, openTurn, pinAxis, pinLidBoards } from './pinHinge';
import { v3cross, v3norm } from '../geom/v3';
import { motionsFor } from './motion';

export type HingeOffer = { ok: true; via: 'crease' | 'pinLid'; fixed: string; moving: string; connection?: string };
export type NoHinge = { ok: false; reason: 'joined' | 'band' | 'hasMotion' | 'linked' | 'guide'; other?: string };

/** Degrees short of lying flat on its own board that a crease's range stops (the card's thickness in the fold). */
const CREASE_SHORT = 2;

/** The board a pin-hinged lid's box holds its pin on: the board a wall knuckle is joined to. */
function pinWall(d: Design, lidId: string): string | null {
  for (const c of Object.values(d.connections))
    for (const [k, o] of [[c.a.panelId, c.b.panelId], [c.b.panelId, c.a.panelId]]) {
      const K = d.panels[k];
      if (K?.knuckle?.lid === lidId && K.knuckle.on === 'wall' && d.panels[o] && !d.panels[o].knuckle) return o;
    }
  return null;
}

/** A board's grown children, and theirs (the part of its net that turns with it on its own crease). */
function grownBelow(d: Design, id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const c of Object.values(d.connections))
      if (c.grown && out.has(c.a.panelId) && !out.has(c.b.panelId) && d.panels[c.b.panelId]) {
        out.add(c.b.panelId);
        grew = true;
      }
  }
  return out;
}

/** And everything placed on them (with its own net), as `moverSet` carries riders. */
function withRiders(d: Design, ids: Set<string>): Set<string> {
  const out = new Set(ids);
  for (let grew = true; grew; ) {
    grew = false;
    for (const id of d.order) {
      const h = d.panels[id]?.place?.host;
      if (h && out.has(h) && !out.has(id)) {
        for (const x of moverSet(d, [id])) out.add(x);
        grew = true;
      }
    }
  }
  return out;
}

/**
 * The hinge *Make it move* would use for a board, when it has one: a pin-hinged lid (or one of its knuckles) on its
 * pin; a grown flap on its own crease when nothing else holds it (a glued corner, a joint to a board outside the flap's
 * part of the net). Null: the board has neither.
 */
export function hingeOffer(d: Design, panelId: string): HingeOffer | NoHinge | null {
  let p = d.panels[panelId];
  if (!p) return null;
  if (p.knuckle?.on === 'lid' && d.panels[p.knuckle.lid]?.pinLid) p = d.panels[p.knuckle.lid];
  if (p.pinLid) {
    const wall = pinWall(d, p.id);
    if (!wall) return null;
    if (motionsFor(d, p.id).length) return { ok: false, reason: 'hasMotion' };
    return { ok: true, via: 'pinLid', fixed: wall, moving: p.id };
  }
  const c = parentConnection(d, p.id);
  if (!c || c.kind !== 'fold' || !d.panels[c.a.panelId]) return null;
  if (d.sculpt || d.make) return { ok: false, reason: 'linked' };
  if (bandOf(d, c)) return { ok: false, reason: 'band' };
  if (isConstruction(d, p.id)) return { ok: false, reason: 'guide' };
  if (motionsFor(d, p.id).length) return { ok: false, reason: 'hasMotion' };
  const group = withRiders(d, grownBelow(d, p.id));
  // a rigid path back to the rest of the net holds the flap still: a seam or glue to a board that does not turn with it
  for (const k of Object.values(d.connections)) {
    if (k.id === c.id) continue;
    const ia = group.has(k.a.panelId), ib = group.has(k.b.panelId);
    if (ia !== ib) return { ok: false, reason: 'joined', other: ia ? k.b.panelId : k.a.panelId };
  }
  return { ok: true, via: 'crease', fixed: c.a.panelId, moving: p.id, connection: c.id };
}

/** Make the hinge an offer describes (one edit: the record only). Returns its id. */
export function addHinge(d: Design, o: HingeOffer): string {
  const id = newId('m');
  const m: Hinge = { id, kind: 'hinge', fixed: o.fixed, moving: o.moving, axis: o.via === 'crease' ? { via: 'crease', connection: o.connection! } : { via: 'pinLid' }, bores: [] };
  (d.motions ??= {})[id] = m;
  solve(d);
  return id;
}

/** The crease a hinge turns on, when it still is the moving board's own grown fold off the fixed board. */
function creaseOf(d: Design, m: Hinge) {
  if (m.axis.via !== 'crease') return null;
  const c = d.connections[m.axis.connection];
  return c && c.grown && c.kind === 'fold' && c.b.panelId === m.moving && c.a.panelId === m.fixed && !bandOf(d, c) ? c : null;
}

/**
 * The hinge's line in the world (a point on it, its unit direction), turned so a positive turn opens: a crease unfolds
 * (towards lying in line with its board, as the fold view unfolds it), a lid lifts its front. Null when the crease or
 * the lid's pin is gone.
 */
export function hingeAxis(d: Design, m: Hinge): { p: V3; n: V3 } | null {
  const L = d.panels[m.moving];
  if (!L || !d.panels[m.fixed]) return null;
  if (m.axis.via === 'pinLid') {
    const ax = L.pinLid ? pinAxis(d, m.moving) : null;
    if (!ax) return null;
    const s = openTurn(ax, lidFront(L), 1) >= 0 ? 1 : -1;
    return { p: ax.o, n: v3norm(ax.dir.map((x) => s * x) as V3) };
  }
  if (!creaseOf(d, m)) return null;
  // the fold view's hinge (src/views/foldView.ts): along the flap's bottom edge, half its thickness below and into it
  const f = L.frame, t = tOf(d, L.id), md = matDir(f);
  return { p: toWorld(f, 0, -t / 2, t / 2), n: v3norm(v3cross(f.v, md.map((x) => -x) as V3)) };
}

/** The boards that turn on the hinge: the flap's part of the net (a lid with its own knuckles) and what rides on it. */
export function hingeGroup(d: Design, m: Hinge): Set<string> {
  if (m.axis.via === 'pinLid') return withRiders(d, new Set(pinLidBoards(d, m.moving)));
  return withRiders(d, grownBelow(d, m.moving));
}

/**
 * How far the hinge itself lets the board turn each way from its assembled pose (degrees), before anything else is in
 * the way: a crease till the flap lies on its own board, either face (a little short: the card's thickness); a lid from
 * shut on its walls to the stop its knuckles rest on.
 */
export function hingeLimits(d: Design, m: Hinge): { fwd: number; back: number } {
  if (m.axis.via === 'pinLid') return { fwd: d.panels[m.moving]?.pinLid?.open ?? 0, back: 0 };
  const c = creaseOf(d, m);
  if (!c) return { fwd: 0, back: 0 };
  return { fwd: Math.max(0, 360 - c.angle - CREASE_SHORT), back: Math.max(0, c.angle - CREASE_SHORT) };
}
