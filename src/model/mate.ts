// Persistent alignment (mech_and_optimise plan A1): pick a feature on two boards, see the fit, then *Align only*,
// *Fixed joint* or *Moving part*. One owner for each rest pose: the moving root's `Panel.mate`. This module holds the
// student's operations; the pose itself is in mateFrame.ts (called by solve).
import type { Design, P2 } from './types';
import type { FeatureRef, MateSpec } from './motionTypes';
import { current, isDraft } from 'immer';
import { laminateBoards, parentConnection, solve } from './ops';
import { laminateFit } from './laminate';
import { netRoot } from './place';
import { moverSet } from './planeSnap';
import { boardCentre, resolveFeature } from './featureRefs';
import { detailInstances } from './geometry';
import { mateDelta, measuredLay, movingRefOf } from './mateFrame';
import { motionsFor, boreDiameter } from './motion';
import { addPivot, boreFits, coincidentHole, type PivotCandidate } from './motionOps';
import { pivotFastener } from './mechanismFit';
import { matOf } from './materials';

export type MateOptions = Pick<MateSpec, 'flip' | 'turnDeg' | 'gapMm'>;
export const MATE_DEFAULTS: MateOptions = { flip: false, turnDeg: 0, gapMm: 0 };

export type MateRefusal =
  | 'sameBoard'
  | 'descendant'
  | 'loop'
  | 'joined'
  | 'unresolved'
  | 'hasMotion'
  | 'divider'
  | 'linked';

/** A board's features a mate can use, in a stable order: its face's centre, then each circular hole (each copy of an array). */
export function boardFeatures(d: Design, panelId: string, face: 1 | -1): FeatureRef[] {
  const p = d.panels[panelId];
  if (!p) return [];
  const out: FeatureRef[] = [{ panel: panelId, face, kind: 'face', anchor: 'centre' }];
  for (const dt of p.details) {
    if (dt.shape !== 'circle' || dt.op !== 'cut') continue;
    detailInstances(dt).forEach((_, i) => out.push({ panel: panelId, face, kind: 'hole', detail: dt.id, instance: i }));
  }
  return out;
}

/**
 * The feature a click picks on a board (its own coordinates): a hole when the click is on it or within 3 mm of its
 * rim, else the board's centre within 4 mm, else the point clicked.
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
export const mateSpec = (fixed: FeatureRef, moving: FeatureRef, o: MateOptions = MATE_DEFAULTS, mode: MateSpec['mode'] = 'align'): MateSpec => ({ fixed, moving, flip: o.flip, turnDeg: o.turnDeg, gapMm: o.gapMm, mode });

/** The rigid move a pick would make (for the preview), or null. Never changes the design. */
export function previewMove(d: Design, spec: MateSpec) {
  const root = d.panels[spec.moving.panel];
  return root ? mateDelta(d, root, spec) : null;
}

/** What each outcome would do with this pick, or why it cannot. */
export function mateOutcomes(d: Design, spec: MateSpec): { align: true; fixed: true | 'noContact' | 'gap'; moving: PivotCandidate | string } {
  const trial = copyOf(d);
  placeMate(trial, { ...spec, mode: 'align' });
  const A = trial.panels[spec.moving.panel], B = trial.panels[spec.fixed.panel];
  const fixed = spec.gapMm > 1e-9 ? 'gap' : laminateFit(trial, A, B) ? true : 'noContact';
  const moving = spec.gapMm > 1e-9 ? 'gap' : pivotFor(trial, spec);
  return { align: true, fixed: fixed as true | 'noContact' | 'gap', moving };
}

/** The pivot a mate's two features make (both must be a point, a centre or a hole): the bores to make or reuse. */
function pivotFor(d: Design, spec: MateSpec): PivotCandidate | string {
  const f = resolveFeature(d, spec.fixed), m = resolveFeature(d, movingRefOf(spec));
  if (!f || !m) return 'unresolved';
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
  placeMate(d, spec);
  if (spec.mode === 'fixed') laminateBoards(d, spec.moving.panel, spec.fixed.panel), solve(d);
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
  for (const m of motionsFor(d, rootId)) if (m.moving === rootId && d.motions) {
    for (const b of m.bores) if (b.ownership === 'generated') {
      const q = d.panels[b.panel];
      if (q) q.details = q.details.filter((x) => x.id !== b.detail);
    }
    delete d.motions[m.id];
  }
  if (d.motions && !Object.keys(d.motions).length) delete d.motions;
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
  d.panels[moving.panel].mate = { fixed, moving, flip: false, turnDeg: lay.turnDeg, gapMm: Math.max(0, lay.gapMm), mode: m.mode };
  solve(d);
  return true;
}

/** A feature's name for lists: the board's centre, or a hole by its size. */
export function featureKey(r: FeatureRef): string {
  return r.kind === 'hole' ? `${r.panel}:h:${r.detail}:${r.instance}` : r.kind === 'point' ? `${r.panel}:p:${r.at.x},${r.at.y}` : `${r.panel}:c`;
}

/** A plain deep copy of a design (an edit's draft included), for trying a change. */
const copyOf = (d: Design): Design => structuredClone(isDraft(d) ? current(d) : d) as Design;
const round = (v: number) => Math.round(v * 100) / 100;
