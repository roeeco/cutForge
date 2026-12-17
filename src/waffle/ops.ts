// Waffle settings edits (WAFFLE_MODE.md §6.1): pure functions on a design,
// given the derived model of the design they edit (for defaults and positions).
import type { Design, WaffleFamily, WaffleSlice, WaffleSpec, WaffleWindows } from '../model/types';
import { newId } from '../model/ops';
import type { Fam, WaffleModel } from './derive';

/** The design's settings, made from the defaults in force the first time they change. */
export function ensureSpec(d: Design, m: WaffleModel): WaffleSpec {
  d.waffle ??= JSON.parse(JSON.stringify(m.spec)) as WaffleSpec;
  return d.waffle;
}
/** A family's slices as stored positions (from here on the student places them). */
function materialize(d: Design, m: WaffleModel, fam: Fam): WaffleSlice[] {
  const f = ensureSpec(d, m)[fam];
  f.slices ??= m.slices.filter((s) => s.fam === fam).map((s) => ({ id: s.id, at: s.at, ...(s.tilt ? { tilt: s.tilt } : {}), ...(s.roll ? { roll: s.roll } : {}) }));
  return f.slices;
}

export function setSpacing(d: Design, m: WaffleModel, fam: Fam, spacing: WaffleFamily['spacing']) {
  ensureSpec(d, m)[fam] = { spacing };
}
export function setTurn(d: Design, m: WaffleModel, turn: number) {
  ensureSpec(d, m).turn = Math.max(0, Math.min(90, Math.round(turn * 10) / 10));
}
/** The angle between the families in top view (W2): 60° to 90°. */
export function setAngle(d: Design, m: WaffleModel, angle: number) {
  const s = ensureSpec(d, m);
  const a = Math.max(60, Math.min(90, Math.round(angle * 10) / 10));
  if (a === 90) delete s.angle;
  else s.angle = a;
}
/** How far a slice may lean (tilt, about its own horizontal) and turn (roll, about the vertical), in degrees. */
export const TILT_MAX = 60, ROLL_MAX = 45;
/** Turn one slice about its middle (W2); 0 and 0 stand it straight again. */
export function setSliceAngles(d: Design, m: WaffleModel, fam: Fam, id: string, a: { tilt?: number; roll?: number }) {
  const me = materialize(d, m, fam).find((s) => s.id === id);
  if (!me) return;
  const r = (v: number, k: number) => Math.max(-k, Math.min(k, Math.round(v * 10) / 10));
  if (a.tilt !== undefined) {
    const v = r(a.tilt, TILT_MAX);
    if (v) me.tilt = v;
    else delete me.tilt;
  }
  if (a.roll !== undefined) {
    const v = r(a.roll, ROLL_MAX);
    if (v) me.roll = v;
    else delete me.roll;
  }
}
export function setClearance(d: Design, m: WaffleModel, c: number | undefined) {
  const s = ensureSpec(d, m);
  if (c === undefined) delete s.clearance;
  else s.clearance = Math.max(-1, Math.min(2, c));
}
/** Slices of one family stay at least t + 2 mm apart. */
export const minGap = (m: WaffleModel) => m.t + 2;

/** Move a slice along its family's normal; it stops t + 2 mm from its neighbours. */
export function moveSlice(d: Design, m: WaffleModel, fam: Fam, id: string, at: number) {
  const list = materialize(d, m, fam);
  const me = list.find((s) => s.id === id);
  if (!me) return;
  const others = list.filter((s) => s.id !== id).map((s) => s.at).sort((a, b) => a - b);
  const below = others.filter((x) => x <= me.at).pop(), above = others.find((x) => x > me.at);
  let v = at;
  if (below !== undefined) v = Math.max(v, below + minGap(m));
  if (above !== undefined) v = Math.min(v, above - minGap(m));
  me.at = Math.round(v * 1000) / 1000;
}
/** + Slice: one more, halfway into its family's widest gap (the ends of the solid count). Returns its id. */
export function addSlice(d: Design, m: WaffleModel, fam: Fam): string | null {
  const list = materialize(d, m, fam);
  const [lo, hi] = m.ext[fam];
  const xs = [lo, ...list.map((s) => s.at).sort((a, b) => a - b), hi];
  let best = -1, at = (lo + hi) / 2;
  for (let i = 0; i + 1 < xs.length; i++)
    if (xs[i + 1] - xs[i] > best) {
      best = xs[i + 1] - xs[i];
      at = (xs[i] + xs[i + 1]) / 2;
    }
  if (best < 2 * minGap(m)) return null;
  const id = newId('sl');
  list.push({ id, at: Math.round(at * 1000) / 1000 });
  return id;
}
export function deleteSlice(d: Design, m: WaffleModel, fam: Fam, id: string) {
  const list = materialize(d, m, fam);
  const i = list.findIndex((s) => s.id === id);
  if (i >= 0) list.splice(i, 1);
}
/** Equal spacing: hand-placed positions are dropped (both families). */
export function equalSpacing(d: Design, m: WaffleModel) {
  const s = ensureSpec(d, m);
  delete s.a.slices;
  delete s.b.slices;
}

/** The base plate: on (with its defaults), changed, or off. */
export function setBase(d: Design, m: WaffleModel, base: Partial<NonNullable<WaffleSpec['base']>> | null) {
  const s = ensureSpec(d, m);
  if (base === null) delete s.base;
  else s.base = { shape: 'rect', margin: 10, flat: 0, ...s.base, ...base };
}

/** Windows in every slice (W2): a style with its wall and cell size, changed, or off (null). */
export function setWindows(d: Design, m: WaffleModel, w: Partial<WaffleWindows> | null) {
  const s = ensureSpec(d, m);
  if (w === null) {
    delete s.windows;
    return;
  }
  const next: WaffleWindows = { style: 'ring', wall: Math.max(8, 3 * m.t), ...s.windows, ...w };
  next.wall = Math.max(m.t * 2, Math.min(100, next.wall));
  if (next.style === 'ring') delete next.size;
  else next.size = Math.max(4, Math.min(80, next.size ?? 12));
  s.windows = next;
}
/** A crossing's split height by hand (W2), as a share of its tallest shared stretch; null: chosen again automatically. */
export function setRatio(d: Design, m: WaffleModel, a: string, b: string, r: number | null) {
  const s = ensureSpec(d, m);
  const key = `${a}|${b}`;
  if (r === null) {
    if (s.ratios) delete s.ratios[key];
    if (s.ratios && !Object.keys(s.ratios).length) delete s.ratios;
    return;
  }
  (s.ratios ??= {})[key] = Math.max(0.35, Math.min(0.65, Math.round(r * 100) / 100));
}
export function setPartnerLines(d: Design, m: WaffleModel, on: boolean) {
  const s = ensureSpec(d, m);
  if (on) s.partnerLines = true;
  else delete s.partnerLines;
}
