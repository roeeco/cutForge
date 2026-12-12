// Moving boards (mech_and_optimise plan, M0/M1): the motion records' upkeep inside `solve` and when boards go. This
// module is a leaf (types and plain geometry only) so the solver and the board removal path can call it.
// The student's operations (make, move, remove a pivot) are in motionOps.ts; poses in motionPose.ts; the sweep and
// the issues in motionChecks.ts.
import type { Design, Detail, P2 } from './types';
import type { Fastener, Motion, Pivot, Slide } from './motionTypes';
import { featureLocal } from './featureRefs';

export const motionsOf = (d: Pick<Design, 'motions'>): Motion[] => Object.values(d.motions ?? {});
/** The motions a board takes part in (as the fixed board, the moving root, or the owner of one of its bores). */
export const motionsFor = (d: Pick<Design, 'motions'>, panelId: string): Motion[] =>
  motionsOf(d).filter((m) => m.fixed === panelId || m.moving === panelId || m.bores.some((b) => b.panel === panelId) || (m.kind === 'swing' && m.knuckles.some((k) => k.panel === panelId)));

// removing a whole board (src/model/place.ts sets it: that module needs this one)
let removeBoard: (d: Design, panelId: string) => void = (d, id) => {
  delete d.panels[id];
  d.order = d.order.filter((x) => x !== id);
};
export function setBoardRemover(f: typeof removeBoard) {
  removeBoard = f;
}

/** The bore diameter a fastener needs on the fixed board, or on the moving one (mm, diametral play included). */
export function boreDiameter(f: Fastener, moving: boolean): number {
  return Math.round((f.diameter + (moving ? f.movingPlay : f.fixedPlay)) * 100) / 100;
}

/** Is this detail a bore a motion made (so it is edited through the motion, not on its own)? */
export function ownedBore(d: Pick<Design, 'motions'>, detailId: string): Motion | undefined {
  return motionsOf(d).find((m) => m.bores.some((b) => b.detail === detailId && b.ownership === 'generated'));
}

/** The axis point of a pivot on one of its boards (its own coordinates), or null for a board it does not hold. */
export function pivotPointOn(m: Pivot, panelId: string): P2 | null {
  return panelId === m.fixed ? m.axis.fixedRef.at : panelId === m.moving ? m.axis.movingRef.at : null;
}

/**
 * Every motion's derived state, before placed boards find their frames (`solveOnce`): the fixed point is
 * authoritative, so a pivot's moving board lying flat on its fixed board is put where its own point sits on the
 * axis (a drag that moved it is undone: *Move pin* moves both); its generated bores are where the axis is, at the
 * fastener's sizes, made again if they were deleted. Idempotent: a second pass changes nothing.
 */
export function reconcileMotions(d: Design) {
  for (const m of motionsOf(d)) {
    if (m.kind === 'slide') {
      if (d.panels[m.fixed] && d.panels[m.moving]) reconcileSlide(d, m);
      continue;
    }
    if (m.kind !== 'pivot') continue;
    const mv = d.panels[m.moving];
    if (!d.panels[m.fixed] || !mv) continue;
    // a pin on a mated board (A1): its points are the mate's features, wherever they are now (a centre follows a resize)
    const mate = mv.mate;
    if (mate && mate.fixed.panel === m.fixed && mate.moving.panel === m.moving) {
      const fa = featureLocal(d, mate.fixed), mb = featureLocal(d, mate.moving);
      if (fa && (fa.x !== m.axis.fixedRef.at.x || fa.y !== m.axis.fixedRef.at.y)) m.axis.fixedRef.at = fa;
      if (mb && (mb.x !== m.axis.movingRef.at.x || mb.y !== m.axis.movingRef.at.y)) m.axis.movingRef.at = mb;
    }
    const a = m.axis.fixedRef.at, b = m.axis.movingRef.at;
    const pl = mv.place;
    if (pl && pl.host === m.fixed && pl.pose === 'flat' && !pl.roll && !pl.tilt) {
      const r = (pl.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
      const x = clean(a.x - (c * b.x - s * b.y)), y = clean(a.y - (s * b.x + c * b.y));
      if (pl.x !== x) pl.x = x;
      if (pl.y !== y) pl.y = y;
    }
    for (const bore of m.bores) {
      if (bore.ownership !== 'generated') continue;
      const p = d.panels[bore.panel];
      const at = pivotPointOn(m, bore.panel);
      if (!p || !at) continue;
      const dia = boreDiameter(m.pin, bore.panel === m.moving);
      const dt = p.details.find((x) => x.id === bore.detail);
      if (!dt) {
        p.details.push(boreDetail(bore.detail, at, dia));
        continue;
      }
      if (dt.shape !== 'circle') dt.shape = 'circle';
      if (dt.op !== 'cut') dt.op = 'cut';
      if (dt.cx !== at.x) dt.cx = at.x;
      if (dt.cy !== at.y) dt.cy = at.y;
      if (dt.w !== dia) dt.w = dia;
      if (dt.h !== dia) dt.h = dia;
      // a bore goes through its own board only, never every layer
      if (dt.through) delete dt.through;
      if (dt.array) delete dt.array;
      if (dt.rot) delete dt.rot;
    }
  }
}

/** A point of a moving board (its own coordinates) on the board it lies flat on, at rest (that board's coordinates). */
export function onHost(d: Pick<Design, 'panels'>, moving: string, q: P2): P2 | null {
  const pl = d.panels[moving]?.place;
  if (!pl) return null;
  const a = (pl.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: pl.x + c * q.x - s * q.y, y: pl.y + s * q.x + c * q.y };
}

/** The slot a slide's record asks for on the fixed board, the moving board at rest: its centre, size, ends' radius and turn. */
export function slotOf(d: Pick<Design, 'panels'>, m: Pick<Slide, 'moving' | 'pin'> & { axis: Pick<Slide['axis'], 'dir' | 'pins' | 'back' | 'fwd'> }) {
  const hp = m.axis.pins.map((q) => onHost(d, m.moving, q));
  if (hp.length !== 2 || !hp[0] || !hp[1]) return null;
  const { dir, back, fwd } = m.axis;
  const a = { x: hp[0].x - dir.x * back, y: hp[0].y - dir.y * back }, b = { x: hp[1].x + dir.x * fwd, y: hp[1].y + dir.y * fwd };
  const w = boreDiameter(m.pin, true);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { cx: clean3((a.x + b.x) / 2), cy: clean3((a.y + b.y) / 2), w: clean3(len + w), h: w, r: w / 2, rot: clean3((Math.atan2(dir.y, dir.x) * 180) / Math.PI) };
}
const clean3 = (v: number) => Math.round(v * 1000) / 1000;

/** A slide's derived state (`reconcileMotions`): its pins' bores where its record puts them, its own slot round them. */
function reconcileSlide(d: Design, m: Slide) {
  const s = slotOf(d, m);
  for (const bore of m.bores) {
    if (bore.ownership !== 'generated') continue;
    const p = d.panels[bore.panel];
    if (!p) continue;
    const i = bore.panel === m.moving ? m.bores.filter((b) => b.panel === m.moving).indexOf(bore) : -1;
    const want = i >= 0 ? (m.axis.pins[i] ? { cx: m.axis.pins[i].x, cy: m.axis.pins[i].y, w: boreDiameter(m.pin, false), h: boreDiameter(m.pin, false), shape: 'circle' as const, r: undefined, rot: undefined } : null) : s ? { ...s, shape: 'roundrect' as const } : null;
    if (!want) continue;
    let dt = p.details.find((x) => x.id === bore.detail);
    if (!dt) p.details.push((dt = { id: bore.detail, shape: want.shape, op: 'cut', cx: want.cx, cy: want.cy, w: want.w, h: want.h }));
    if (dt.shape !== want.shape) dt.shape = want.shape;
    if (dt.op !== 'cut') dt.op = 'cut';
    for (const k of ['cx', 'cy', 'w', 'h'] as const) if (dt[k] !== want[k]) dt[k] = want[k];
    if (want.r === undefined) delete dt.r;
    else if (dt.r !== want.r) dt.r = want.r;
    if (!want.rot) delete dt.rot;
    else if (dt.rot !== want.rot) dt.rot = want.rot;
    if (dt.through) delete dt.through;
    if (dt.array) delete dt.array;
  }
}

export const boreDetail = (id: string, at: P2, dia: number): Detail => ({ id, shape: 'circle', op: 'cut', cx: at.x, cy: at.y, w: dia, h: dia });

/**
 * A board is going: the motions it takes part in go with it, and with them the bores they made on the boards that
 * stay. The student's own holes a motion used stay as they are.
 */
export function dropMotionsFor(d: Design, panelId: string) {
  if (!d.motions) return;
  for (const m of motionsOf(d)) {
    // a knuckle going takes its hinge with it (a hinge short of a knuckle is no hinge)
    if (m.fixed !== panelId && m.moving !== panelId && !(m.kind === 'swing' && m.knuckles.some((k) => k.panel === panelId))) continue;
    dropMotionRecord(d, m.id);
  }
}

/** Remove a motion, the bores it made and the boards it owns (a hinge's knuckles); the student's own holes it used stay. */
export function dropMotionRecord(d: Design, id: string) {
  const m = d.motions?.[id];
  if (!m) return;
  for (const b of m.bores) {
    if (b.ownership !== 'generated') continue;
    // a slot another slide still runs in is handed to it (its record lays out the same slot)
    const heir = motionsOf(d).find((o) => o.id !== m.id && o.bores.some((x) => x.detail === b.detail));
    if (heir) {
      for (const x of heir.bores) if (x.detail === b.detail) x.ownership = 'generated';
      continue;
    }
    const p = d.panels[b.panel];
    if (p) p.details = p.details.filter((x) => x.id !== b.detail);
  }
  delete d.motions![id];
  if (!Object.keys(d.motions!).length) delete d.motions;
  // what turned with it no longer does
  for (const c of Object.values(d.couplings ?? {})) if (c.a === id || c.b === id) delete d.couplings![c.id];
  if (d.couplings && !Object.keys(d.couplings).length) delete d.couplings;
  // the record first: removing a knuckle drops the motions it belongs to
  if (m.kind === 'swing') for (const k of m.knuckles) if (d.panels[k.panel]) removeBoard(d, k.panel);
}

/**
 * The value every motion coupled to `motionId` (along any chain of couplings) takes when it is at `value`: degrees
 * for a turn, mm for a slide. Itself first.
 */
export function coupledValues(d: Pick<Design, 'couplings'>, motionId: string, value: number): Map<string, number> {
  const out = new Map([[motionId, value]]);
  const todo = [motionId];
  while (todo.length) {
    const x = todo.shift()!;
    for (const c of Object.values(d.couplings ?? {})) {
      if (c.a === x && !out.has(c.b)) out.set(c.b, out.get(x)! * c.ratio);
      else if (c.b === x && !out.has(c.a)) out.set(c.a, out.get(x)! / c.ratio);
      else continue;
      todo.push(c.a === x ? c.b : c.a);
    }
  }
  return out;
}

const clean = (v: number) => Math.round(v * 1e9) / 1e9;
