// Persistent alignment (mech_and_optimise plan A1): pick a feature on two boards, see the fit, then *Align only*,
// *Fixed joint* or *Moving part*. One owner for each rest pose: the moving root's `Panel.mate`. This module holds the
// student's operations; the pose itself is in mateFrame.ts (called by solve).
import type { Design, P2 } from './types';
import type { FeatureRef, Knuckle, MateSpec, Swing } from './motionTypes';
import { current, isDraft } from 'immer';
import { addFreePanel, connectSeam, laminateBoards, newId, parentConnection, solve } from './ops';
import { hingeFastener, hingePlan, type HingePlan } from './edgeHinge';
import { matOf, tOf } from './materials';
import type { FastenerPlan } from './mechanismFit';
import { laminateFit } from './laminate';
import { netRoot } from './place';
import { moverSet } from './planeSnap';
import { boardCentre, edgeOf, resolveFeature, straightEdges } from './featureRefs';
import { segLength } from './edges';
import { seamsBetween, type OpenSeam } from './seams';
import { detailInstances } from './geometry';
import { mateDelta, measuredLay, movingRefOf } from './mateFrame';
import { motionsFor, boreDiameter, dropMotionRecord } from './motion';
import { addPivot, boreFits, coincidentHole, type PivotCandidate } from './motionOps';
import { pivotFastener } from './mechanismFit';

export type MateOptions = Pick<MateSpec, 'flip' | 'turnDeg' | 'gapMm'> & { alongMm?: number };
export const MATE_DEFAULTS: MateOptions = { flip: false, turnDeg: 0, gapMm: 0, alongMm: 0 };

export type MateRefusal =
  | 'sameBoard'
  | 'descendant'
  | 'loop'
  | 'joined'
  | 'unresolved'
  | 'hasMotion'
  | 'divider'
  | 'linked';

/**
 * A board's features a mate can use, in a stable order: its face's centre, each circular hole (each copy of an array),
 * then the middle of each straight edge of its outline.
 */
export function boardFeatures(d: Design, panelId: string, face: 1 | -1): FeatureRef[] {
  const p = d.panels[panelId];
  if (!p) return [];
  const out: FeatureRef[] = [{ panel: panelId, face, kind: 'face', anchor: 'centre' }];
  for (const dt of p.details) {
    if (dt.shape !== 'circle' || dt.op !== 'cut') continue;
    detailInstances(dt).forEach((_, i) => out.push({ panel: panelId, face, kind: 'hole', detail: dt.id, instance: i }));
  }
  for (const e of straightEdges(d, panelId)) out.push({ panel: panelId, face, kind: 'edge', edge: e.key, fraction: 0.5 });
  return out;
}

/** How near (mm) a click must be to a straight edge to pick it. */
const EDGE_REACH = 3;

/**
 * The feature a click picks on a board (its own coordinates): a hole when the click is on it or within 3 mm of its
 * rim, else the board's centre within 4 mm, else a straight edge within 3 mm (its middle: Along slides it), else the
 * point clicked.
 */
export function featureAt(d: Design, panelId: string, face: 1 | -1, at: P2): FeatureRef {
  const p = d.panels[panelId];
  for (const dt of p?.details ?? []) {
    if (dt.shape !== 'circle' || dt.op !== 'cut') continue;
    const i = detailInstances(dt).findIndex((q) => Math.hypot(q.cx - at.x, q.cy - at.y) <= q.w / 2 + 3);
    if (i >= 0) return { panel: panelId, face, kind: 'hole', detail: dt.id, instance: i };
  }
  const c = boardCentre(d, panelId);
  if (Math.hypot(c.x - at.x, c.y - at.y) <= 4) return { panel: panelId, face, kind: 'face', anchor: 'centre' };
  let best: { key: string; dist: number } | null = null;
  for (const e of straightEdges(d, panelId)) {
    const L = segLength(e), dx = (e.b.x - e.a.x) / L, dy = (e.b.y - e.a.y) / L;
    const s = (at.x - e.a.x) * dx + (at.y - e.a.y) * dy;
    if (s < -EDGE_REACH || s > L + EDGE_REACH) continue;
    const dist = Math.abs((at.x - e.a.x) * dy - (at.y - e.a.y) * dx);
    if (dist <= EDGE_REACH && (!best || dist < best.dist)) best = { key: e.key, dist };
  }
  if (best) return { panel: panelId, face, kind: 'edge', edge: best.key, fraction: 0.5 };
  return { panel: panelId, face, kind: 'point', at: { x: round(at.x), y: round(at.y) } };
}

/** The panels a board's position depends on (its net's root, then what that root is placed or mated on, up the chain). */
function dependsOn(d: Design, panelId: string, target: string): boolean {
  let cur: string | null = panelId;
  for (let i = 0; cur && i < 200; i++) {
    const root = netRoot(d, cur);
    if (root === target) return true;
    const r = d.panels[root];
    cur = r?.mate?.fixed.panel ?? r?.place?.host ?? null;
  }
  return false;
}

/**
 * Why a mate cannot be made (null: it can). The moving feature must be on the root of its net (V1: a feature on a
 * grown board would move its parent behind the student's back); the fixed board must not ride on the moving group;
 * no joint may tie the moving group to a board outside it.
 */
export function validateMate(d: Design, fixed: FeatureRef, moving: FeatureRef): MateRefusal | null {
  if (d.sculpt || d.make) return 'linked';
  const root = d.panels[moving.panel];
  if (!root || !d.panels[fixed.panel]) return 'unresolved';
  if (fixed.panel === moving.panel) return 'sameBoard';
  if (netRoot(d, moving.panel) !== moving.panel || parentConnection(d, moving.panel)) return 'descendant';
  if (root.divider) return 'divider';
  if (!resolveFeature(d, fixed) || !resolveFeature(d, moving)) return 'unresolved';
  const group = moverSet(d, [moving.panel]);
  if (group.has(fixed.panel) || dependsOn(d, fixed.panel, moving.panel)) return 'loop';
  // a motion already rides on this board's placement (a pin through its host): remove it first
  if (motionsFor(d, moving.panel).some((m) => m.moving === moving.panel)) return 'hasMotion';
  for (const c of Object.values(d.connections)) {
    if (c.grown) continue;
    if (group.has(c.a.panelId) !== group.has(c.b.panelId)) return 'joined';
  }
  return null;
}

/** The mate's spec from a pick: the first feature stays (fixed), the second's root moves. */
export const mateSpec = (fixed: FeatureRef, moving: FeatureRef, o: MateOptions = MATE_DEFAULTS, mode: MateSpec['mode'] = 'align'): MateSpec => ({
  fixed,
  moving,
  flip: o.flip,
  turnDeg: o.turnDeg,
  gapMm: o.gapMm,
  // a slide along means something only on a fixed edge
  ...(fixed.kind === 'edge' && o.alongMm ? { alongMm: o.alongMm } : {}),
  mode,
});

/**
 * The face a second pick is read on: two edges meet side by side with their picked faces flush (the same face);
 * anything else lies face to face (the other's back, −1).
 */
export const secondFace = (first: FeatureRef, second: FeatureRef): 1 | -1 => (first.kind === 'edge' && second.kind === 'edge' ? first.face : -1);

/** The pick's two features meet edge to something (a seam, not a face glued or a pin). */
export const edgePair = (s: Pick<MateSpec, 'fixed' | 'moving'>) => s.fixed.kind === 'edge' || s.moving.kind === 'edge';

/** The rigid move a pick would make (for the preview), or null. Never changes the design. */
export function previewMove(d: Design, spec: MateSpec) {
  const root = d.panels[spec.moving.panel];
  return root ? mateDelta(d, root, spec) : null;
}

/** What each outcome would do with this pick, or why it cannot. */
export function mateOutcomes(d: Design, spec: MateSpec): { align: true; fixed: true | 'noContact' | 'gap' | 'noSeam'; moving: PivotCandidate | HingeCandidate | string } {
  const trial = copyOf(d);
  placeMate(trial, { ...spec, mode: 'align' });
  const A = trial.panels[spec.moving.panel], B = trial.panels[spec.fixed.panel];
  if (edgePair(spec)) {
    // an edge meets a board as a seam (a corner, a wall on a face); two edges swing on a hinge along their line (M2)
    const fixed = spec.gapMm > 1e-9 ? 'gap' : seamFor(trial, spec) ? true : 'noSeam';
    return { align: true, fixed, moving: spec.gapMm > 1e-9 ? 'gap' : hingeFor(trial, spec) };
  }
  const fixed = spec.gapMm > 1e-9 ? 'gap' : laminateFit(trial, A, B) ? true : 'noContact';
  const moving = spec.gapMm > 1e-9 ? 'gap' : pivotFor(trial, spec);
  return { align: true, fixed: fixed as true | 'noContact' | 'gap', moving };
}

/** An edge hinge a mate's two edges make: its split pin and where its knuckles go. */
export type HingeCandidate = { ok: true; kind: 'hinge'; plan: FastenerPlan; hinge: HingePlan };

/** The hinge two mated edges would swing on (the mate already placed), or why not. */
function hingeFor(d: Design, spec: MateSpec): HingeCandidate | string {
  if (spec.fixed.kind !== 'edge' || spec.moving.kind !== 'edge') return 'edgeHinge';
  const plan = hingeFastener(tOf(d, spec.fixed.panel), tOf(d, spec.moving.panel));
  if (plan.problem) return 'pinShort';
  const hinge = hingePlan(d, spec, plan.fastener);
  if (typeof hinge !== 'object') return `hinge.${hinge}`;
  return { ok: true, kind: 'hinge', plan, hinge };
}

/**
 * Make an edge hinge (one edit, the mate already placed): its knuckles as boards of their own on each board's picked
 * face, each joined to its board where the seam finder offers a joint there, a pin hole in each, and the swing record
 * owning them. The knuckles are laid out again on every solve.
 */
function addSwing(d: Design, spec: MateSpec, c: HingeCandidate): string {
  const id = newId('m');
  const knuckles: Knuckle[] = [];
  for (const kp of c.hinge.knuckles) {
    const kid = addFreePanel(d, { frame: { o: kp.frame.o, u: kp.frame.u, v: kp.frame.v }, side: 1, outer: kp.pts });
    if (!kid) continue;
    const K = d.panels[kid], B = d.panels[kp.board];
    if (B.material) K.material = B.material;
    K.details = [];
    knuckles.push({ panel: kid, on: kp.on, group: kp.group, k: kp.k });
  }
  const swing: Swing = { id, kind: 'swing', fixed: spec.fixed.panel, moving: spec.moving.panel, axis: { via: 'mate' }, knuckles, bores: [], pin: c.plan.fastener };
  (d.motions ??= {})[id] = swing;
  solve(d);
  // each knuckle held on its own board by the joint that seam takes (never to the other board: they stand clear)
  for (const k of knuckles) {
    const K = d.panels[k.panel], B = d.panels[k.on === 'fixed' ? swing.fixed : swing.moving];
    const s = K && B && seamsBetween(d, K, B).find((x) => x.type !== 'laminate' && x.type !== 'cross');
    if (s) connectSeam(d, s, undefined, false);
  }
  solve(d);
  return id;
}

/**
 * The seam where a mated edge meets its fixed board (after the mate is placed), or null: one the joint finder sees
 * between the two boards, on a picked edge.
 */
function seamFor(d: Design, spec: MateSpec): OpenSeam | null {
  const A = d.panels[spec.moving.panel], B = d.panels[spec.fixed.panel];
  if (!A || !B) return null;
  const on = (side: { panelId: string; edge: string }, ref: FeatureRef) =>
    ref.kind === 'edge' && side.panelId === ref.panel && (side.edge === ref.edge || side.edge.startsWith(ref.edge + '#'));
  const picked = (s: OpenSeam) => on(s.a, spec.moving) || on(s.b, spec.moving) || on(s.a, spec.fixed) || on(s.b, spec.fixed);
  return seamsBetween(d, A, B).find((s) => s.type !== 'laminate' && picked(s)) ?? null;
}

/** The pivot a mate's two features make (both must be a point, a centre or a hole): the bores to make or reuse. */
function pivotFor(d: Design, spec: MateSpec): PivotCandidate | string {
  const f = resolveFeature(d, spec.fixed), m = resolveFeature(d, movingRefOf(spec));
  if (!f || !m) return 'unresolved';
  if (edgePair(spec)) return 'notPin';
  const plan = pivotFastener(matOf(d, spec.fixed.panel), matOf(d, spec.moving.panel));
  if (plan.problem) return 'pinShort';
  const reuse: PivotCandidate['reuse'] = {};
  for (const [ref, loc, moving] of [[spec.fixed, f.local, false], [spec.moving, m.local, true]] as const) {
    const dia = boreDiameter(plan.fastener, moving);
    const own = coincidentHole(d, ref.panel, loc);
    if (own) {
      if (own.w < plan.fastener.diameter - 1e-6 || own.w > dia + 1) return 'holeInWay';
      reuse[moving ? 'moving' : 'fixed'] = own.id;
    } else if (boreFits(d, ref.panel, loc, dia) !== null) return moving ? 'noRoomMoving' : 'noRoomFixed';
  }
  return { ok: true, fixed: spec.fixed.panel, moving: spec.moving.panel, fixedAt: f.local, movingAt: m.local, plan, reuse, faces: { fixed: spec.fixed.face, moving: movingRefOf(spec).face } };
}

/** Put the mate on its root (dropping any placement: one owner for the rest pose) and solve. */
function placeMate(d: Design, spec: MateSpec) {
  const root = d.panels[spec.moving.panel];
  delete root.place;
  root.mate = structuredClone(spec);
  solve(d);
}

/**
 * Apply a pick in one edit: *Align only* (no cut, no joint), *Fixed joint* (the faces glued) or *Moving part* (a pin
 * through both, its rest pose this mate). Returns false (and changes nothing the caller keeps) when refused.
 */
export function applyMate(d: Design, spec: MateSpec): boolean {
  if (validateMate(d, spec.fixed, spec.moving)) return false;
  const out = mateOutcomes(d, spec);
  if (spec.mode === 'fixed' && out.fixed !== true) return false;
  if (spec.mode === 'moving' && typeof out.moving !== 'object') return false;
  if (spec.mode === 'moving' && edgePair(spec)) {
    placeMate(d, spec);
    const c = hingeFor(d, spec);
    if (typeof c !== 'object') return false;
    addSwing(d, spec, c);
    return true;
  }
  placeMate(d, spec);
  if (spec.mode === 'fixed' && edgePair(spec)) {
    const s = seamFor(d, spec);
    if (!s || !connectSeam(d, s, undefined, false)) return false;
    solve(d);
  } else if (spec.mode === 'fixed') laminateBoards(d, spec.moving.panel, spec.fixed.panel), solve(d);
  if (spec.mode === 'moving') {
    const c = pivotFor(d, spec);
    if (typeof c !== 'object') return false;
    addPivot(d, c);
  }
  return true;
}

/** Turn, gap or flip a mate in place (its pin, if any, stays on the axis: both lie on the same features). */
export function setMateOptions(d: Design, rootId: string, o: Partial<MateOptions>) {
  const m = d.panels[rootId]?.mate;
  if (!m) return;
  if (o.turnDeg !== undefined && Number.isFinite(o.turnDeg)) m.turnDeg = ((((o.turnDeg + 180) % 360) + 360) % 360) - 180;
  if (o.gapMm !== undefined && Number.isFinite(o.gapMm)) m.gapMm = Math.max(0, Math.min(1000, o.gapMm));
  if (o.flip !== undefined) m.flip = o.flip;
  if (o.alongMm !== undefined && Number.isFinite(o.alongMm) && m.fixed.kind === 'edge') {
    const e = edgeOf(d, m.fixed.panel, m.fixed.edge), L = e ? segLength(e) : 0;
    const a = Math.max(-L, Math.min(L, o.alongMm));
    if (Math.abs(a) > 1e-9) m.alongMm = a;
    else delete m.alongMm;
  }
  // a glued pair needs its faces together; a pin needs them together too
  if (m.gapMm > 0 && m.mode !== 'align') m.gapMm = 0;
  solve(d);
}

/**
 * *Unlink*: the root keeps the pose its mate gave it, as a free board (zero jump). A movement riding on this mate is
 * removed in the same edit (its bores with it); a glued joint stays (it is a joint of its own).
 */
export function unlinkMate(d: Design, rootId: string) {
  const p = d.panels[rootId];
  if (!p?.mate) return;
  for (const m of motionsFor(d, rootId)) if (m.moving === rootId) dropMotionRecord(d, m.id);
  delete p.mate;
  solve(d);
}

/**
 * *Swap fixed part*: the other board moves instead, mated to this one where it is now (no jump). Only when that board
 * is a free root (no placement, mate, grown parent or movement of its own) and this one carries no movement.
 */
export function canSwapMate(d: Design, rootId: string): boolean {
  const m = d.panels[rootId]?.mate;
  if (!m || m.mode === 'moving') return false;
  const other = d.panels[m.fixed.panel];
  if (!other || other.place || other.mate || parentConnection(d, other.id)) return false;
  const back = { ...m.moving, face: movingRefOf(m).face };
  const without = copyOf(d);
  delete without.panels[rootId].mate;
  return validateMate(without, back, m.fixed) === null;
}

export function swapMate(d: Design, rootId: string): boolean {
  if (!canSwapMate(d, rootId)) return false;
  const m = d.panels[rootId].mate!;
  const fixed: FeatureRef = { ...m.moving, face: movingRefOf(m).face };
  const moving: FeatureRef = m.fixed;
  delete d.panels[rootId].mate;
  const f = resolveFeature(d, fixed), mv = resolveFeature(d, moving);
  const lay = f && mv && measuredLay(f, mv);
  if (!lay) return false;
  d.panels[moving.panel].mate = { fixed, moving, flip: false, turnDeg: lay.turnDeg, gapMm: Math.max(0, lay.gapMm), ...(lay.alongMm ? { alongMm: lay.alongMm } : {}), mode: m.mode };
  solve(d);
  return true;
}

/** A feature's name for lists: the board's centre, or a hole by its size. */
export function featureKey(r: FeatureRef): string {
  if (r.kind === 'edge') return `${r.panel}:e:${r.edge}:${r.fraction}`;
  return r.kind === 'hole' ? `${r.panel}:h:${r.detail}:${r.instance}` : r.kind === 'point' ? `${r.panel}:p:${r.at.x},${r.at.y}` : `${r.panel}:c`;
}

/** A plain deep copy of a design (an edit's draft included), for trying a change. */
const copyOf = (d: Design): Design => structuredClone(isDraft(d) ? current(d) : d) as Design;
const round = (v: number) => Math.round(v * 100) / 100;
