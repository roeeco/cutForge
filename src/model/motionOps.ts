// The student's operations on moving boards (mech_and_optimise plan M1, *Make it move*): find the pair, make the
// pivot with its aligned bores, move its pin, change the pin, remove it or keep its holes as ordinary cuts.
import type { Design, P2, Panel } from './types';
import type { Bore, Motion, Pivot } from './motionTypes';
import { addDetail, newId, parentConnection, solve } from './ops';
import { hostedOn, isConstruction } from './place';
import { moverSet } from './planeSnap';
import { matOf, minWeb } from './materials';
import { ownOutline, instancePolys } from './outline';
import { sketchRing } from './edges';
import { pointInPolygon } from '../geom/vec';
import { pivotFastener, SPLIT_PIN, type FastenerPlan } from './mechanismFit';
import { areaCentroid, boardCentre } from './featureRefs';
import { boreDiameter, dropMotionRecord, motionsFor } from './motion';
import { hingeGroup } from './existingHinge';

export type PivotCandidate = {
  ok: true;
  fixed: string;
  moving: string;
  /** The axis on each board, in its own coordinates. */
  fixedAt: P2;
  movingAt: P2;
  plan: FastenerPlan;
  /** The student's own coincident holes that already fit the pin, used as they are. */
  reuse: { fixed?: string; moving?: string };
  /** The faces the two boards meet on (absent: a board lying on its host's face, on its own plane). */
  faces?: { fixed: 1 | -1; moving: 1 | -1 };
};
export type NoPivot = {
  ok: false;
  reason: 'notPlaced' | 'notFlat' | 'turned' | 'guide' | 'hasMotion' | 'joined' | 'linked' | 'noRoomFixed' | 'noRoomMoving' | 'pinShort' | 'holeInWay' | 'loop';
  /** The other board, where the reason names one. */
  other?: string;
};

/**
 * The pivot *Make it move* would make for a board: the board itself when it lies flat on another, or the one board
 * lying flat on it. The pin goes through the moving board's centre (a round board's own centre) unless `at` (the
 * moving board's coordinates) says where.
 */
export function pivotCandidate(d: Design, panelId: string, at?: P2): PivotCandidate | NoPivot {
  const pair = flatPair(d, panelId);
  if (!pair.ok) return pair;
  const { p, fixed } = pair;
  const plan = pivotFastener(matOf(d, fixed), matOf(d, p.id));
  if (plan.problem === 'tooShort') return { ok: false, reason: 'pinShort' };
  // the pin's place: where asked; else the board's centre, or its outline's centroid when the centre has no room
  const tries = at ? [at] : [boardCentre(d, p.id), areaCentroid(d, p.id)];
  let res: PivotCandidate | NoPivot = { ok: false, reason: 'noRoomMoving', other: p.id };
  for (const movingAt of tries) {
    res = pivotAt(d, p.id, fixed, movingAt, plan);
    if (res.ok) return res;
  }
  return res;
}

/**
 * The pair every flat mechanism starts from (a pivot, a slide): the board itself when it lies flat on another, or the
 * one board lying flat on it; free of anything that would hold it still.
 */
export function flatPair(d: Design, panelId: string): { ok: true; p: Panel; fixed: string } | NoPivot {
  // Shapes and Make results are left out of new authoring in V1
  if (d.sculpt || d.make) return { ok: false, reason: 'linked' };
  let p = d.panels[panelId];
  if (!p) return { ok: false, reason: 'notPlaced' };
  if (!p.place?.host) {
    // a host with exactly one board lying flat on it: that one moves
    const flat = hostedOn(d, panelId).filter((id) => d.panels[id]?.place?.pose === 'flat' && !d.panels[id]?.divider);
    if (flat.length !== 1) return { ok: false, reason: 'notPlaced' };
    p = d.panels[flat[0]];
  }
  const pl = p.place!;
  const fixed = pl.host!;
  if (!d.panels[fixed] || parentConnection(d, p.id)) return { ok: false, reason: 'notPlaced' };
  if (pl.pose !== 'flat' || p.divider) return { ok: false, reason: 'notFlat' };
  if (pl.roll || pl.tilt) return { ok: false, reason: 'turned' };
  if (isConstruction(d, p.id) || isConstruction(d, fixed)) return { ok: false, reason: 'guide' };
  if (motionsFor(d, p.id).length) return { ok: false, reason: 'hasMotion' };
  const group = moverSet(d, [p.id]);
  if (group.has(fixed)) return { ok: false, reason: 'loop' };
  // a rigid path back to the support (a glued face, a joint to a board outside the moving group) holds it still
  for (const c of Object.values(d.connections)) {
    if (c.grown) continue;
    const ia = group.has(c.a.panelId), ib = group.has(c.b.panelId);
    if (ia !== ib) return { ok: false, reason: 'joined', other: ia ? c.b.panelId : c.a.panelId };
  }
  return { ok: true, p, fixed };
}

function pivotAt(d: Design, moving: string, fixed: string, movingAt: P2, plan: FastenerPlan): PivotCandidate | NoPivot {
  const p = d.panels[moving], pl = p.place!;
  const r = (pl.rot * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
  const fixedAt = { x: round(pl.x + cs * movingAt.x - sn * movingAt.y), y: round(pl.y + sn * movingAt.x + cs * movingAt.y) };
  const reuse: PivotCandidate['reuse'] = {};
  for (const [board, c, moving] of [[fixed, fixedAt, false], [p.id, movingAt, true]] as const) {
    const dia = boreDiameter(plan.fastener, moving);
    const own = coincidentHole(d, board, c);
    if (own) {
      // the student's hole on the axis: used when it takes the pin with no more than a millimetre's play
      if (own.w < plan.fastener.diameter - 1e-6 || own.w > dia + 1) return { ok: false, reason: 'holeInWay', other: board };
      reuse[moving ? 'moving' : 'fixed'] = own.id;
      continue;
    }
    if (boreFits(d, board, c, dia) !== null) return { ok: false, reason: moving ? 'noRoomMoving' : 'noRoomFixed', other: board };
  }
  return { ok: true, fixed, moving: p.id, fixedAt, movingAt, plan, reuse };
}

/** A circular cut of the board centred on this point (within 0.05 mm), not an array. */
export function coincidentHole(d: Design, panelId: string, c: P2) {
  return d.panels[panelId]?.details.find((x) => x.shape === 'circle' && x.op === 'cut' && !x.array && Math.hypot(x.cx - c.x, x.cy - c.y) < 0.05);
}

/**
 * Does a bore of this diameter fit the board here: on the material, a web from its outline and from its other cuts?
 * Null when it fits; otherwise what is in the way.
 */
export function boreFits(d: Design, panelId: string, c: P2, dia: number, ignore: string[] = []): null | 'off' | 'edge' | 'cut' {
  const p = d.panels[panelId];
  if (!p) return 'off';
  const need = dia / 2 + minWeb(matOf(d, panelId));
  const rings = ownOutline(p).rings.map((r) => r.map((e) => e.a));
  const ring = rings.find((r) => pointInPolygon(c, r));
  if (!ring) return 'off';
  if (distToRing(c, ring) < need - 1e-9) return 'edge';
  for (const dt of p.details) {
    if (dt.op !== 'cut' || ignore.includes(dt.id)) continue;
    for (const ip of instancePolys(dt))
      for (const poly of ip.polys) if (pointInPolygon(c, poly) || distToRing(c, poly) < need - 1e-9) return 'cut';
  }
  return null;
}

/** Make the pivot a candidate describes (one edit): the record, and the bores it makes or uses. Returns its id. */
export function addPivot(d: Design, cand: PivotCandidate): string {
  const id = newId('m');
  const bores: Bore[] = [];
  for (const [board, at, moving] of [[cand.fixed, cand.fixedAt, false], [cand.moving, cand.movingAt, true]] as const) {
    const own = cand.reuse[moving ? 'moving' : 'fixed'];
    if (own) bores.push({ panel: board, detail: own, ownership: 'reused' });
    else {
      const dia = boreDiameter(cand.plan.fastener, moving);
      bores.push({ panel: board, detail: addDetail(d, board, 'circle', 'cut', at.x, at.y, dia, dia, newId('x'))!, ownership: 'generated' });
    }
  }
  const pivot: Pivot = {
    id,
    kind: 'pivot',
    fixed: cand.fixed,
    moving: cand.moving,
    axis: {
      via: 'features',
      fixedRef: { panel: cand.fixed, face: cand.faces?.fixed ?? d.panels[cand.moving].place?.face ?? 1, kind: 'point', at: { ...cand.fixedAt } },
      movingRef: { panel: cand.moving, face: cand.faces?.moving ?? -1, kind: 'point', at: { ...cand.movingAt } },
    },
    bores,
    pin: cand.plan.fastener,
  };
  (d.motions ??= {})[id] = pivot;
  solve(d);
  return id;
}

/** Remove a motion: its own bores go, the student's holes it used stay. */
export function removeMotion(d: Design, id: string) {
  const m = d.motions?.[id];
  // a moving part made by a mate stays lined up (Align only): its rest pose is the mate's
  const mate = m && d.panels[m.moving]?.mate;
  if (mate && mate.fixed.panel === m.fixed && mate.mode === 'moving') mate.mode = 'align';
  dropMotionRecord(d, id);
  solve(d);
}

/** Keep a motion's holes as ordinary cuts and forget the motion (the student wants the holes, not the mechanism). */
export function detachMotion(d: Design, id: string) {
  if (!d.motions?.[id]) return;
  delete d.motions[id];
  if (!Object.keys(d.motions).length) delete d.motions;
  solve(d);
}

/**
 * *Move pin*: the axis to a new point on the fixed board (its own coordinates); the moving board keeps its own point
 * on the axis, so it moves with the pin, and both bores move once. Refused off the fixed board, and where a reused
 * hole would have to move (detach it first).
 */
export function movePivot(d: Design, id: string, at: P2): boolean {
  const m = d.motions?.[id];
  if (!m || m.kind !== 'pivot' || !d.panels[m.fixed] || !pointInPolygon(at, sketchRing(d.panels[m.fixed]).map((e) => e.a))) return false;
  if (m.bores.some((b) => b.panel === m.fixed && b.ownership === 'reused')) return false;
  m.axis.fixedRef.at = { x: round(at.x), y: round(at.y) };
  // a pin on a mated board: the mate's fixed feature moves with it (one owner for the rest pose)
  const mate = d.panels[m.moving]?.mate;
  if (mate && mate.fixed.panel === m.fixed) mate.fixed = { panel: m.fixed, face: mate.fixed.face, kind: 'point', at: { ...m.axis.fixedRef.at } };
  solve(d);
  return true;
}

/** The pin's diameter (3–5 mm, the classroom split pin's range); both bores follow. */
export function setPinDiameter(d: Design, id: string, dia: number) {
  const m = d.motions?.[id];
  if (!m || m.kind === 'hinge' || !Number.isFinite(dia)) return;
  m.pin.diameter = Math.max(SPLIT_PIN.min, Math.min(SPLIT_PIN.max, Math.round(dia * 100) / 100));
  solve(d);
}

/** The boards that turn with a motion: its moving root's net and everything placed on them (a swing's moving knuckles too). */
export function motionGroup(d: Design, m: Motion): Set<string> {
  if (m.kind === 'hinge') return hingeGroup(d, m);
  const out = moverSet(d, [m.moving]);
  if (m.kind === 'swing') for (const k of m.knuckles) if (k.on === 'moving' && d.panels[k.panel]) out.add(k.panel);
  return out;
}

/** Purchased hardware a design needs, per kind and size, counted over the copies cut (the moving board's quantity). */
export function hardwareList(d: Design): { kind: 'splitPin'; diameter: number; length: number; count: number }[] {
  const out = new Map<string, { kind: 'splitPin'; diameter: number; length: number; count: number }>();
  for (const m of Object.values(d.motions ?? {})) {
    // a hinge the design already has buys nothing new (a crease; a lid's pin is the box's own)
    if (m.kind === 'hinge' || !d.panels[m.fixed] || !d.panels[m.moving]) continue;
    // one pin to a hinge
    const q = Math.max(1, d.pieces[m.moving]?.quantity ?? 1) * (m.kind === 'swing' ? new Set(m.knuckles.map((k) => k.group)).size : m.kind === 'slide' ? m.axis.pins.length : 1);
    const k = `${m.pin.kind}:${m.pin.diameter}:${m.pin.length}`;
    const row = out.get(k) ?? { kind: m.pin.kind, diameter: m.pin.diameter, length: m.pin.length, count: 0 };
    row.count += q;
    out.set(k, row);
  }
  return [...out.values()];
}

function distToRing(c: P2, ring: P2[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / L2)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y));
  }
  return best;
}

const round = (v: number) => Math.round(v * 1e6) / 1e6;
