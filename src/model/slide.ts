// A board sliding on another (mech_and_optimise plan M3, *Two guides*, `sliderSlot`): two classroom split pins, fixed
// in the moving board a spacing S apart along the travel, run in one straight slot through the board it lies on. The
// slot's two ends are the physical stops; for a slot of overall length L and width W the pins travel L − W − S. Two
// pins S apart keep the board from turning (one pin in a slot would let it swing). The legs of each pin fold flat
// across the slot under the fixed board, which keeps the moving board on.
import type { Design, P2 } from './types';
import type { Bore, Slide } from './motionTypes';
import { addDetail, newId, solve } from './ops';
import { matOf, minWeb } from './materials';
import { boardCentre } from './featureRefs';
import { pivotFastener, type FastenerPlan } from './mechanismFit';
import { boreFits, flatPair, type NoPivot } from './motionOps';
import { boreDiameter, motionsFor, onHost, slotOf } from './motion';

export { onHost, slotOf };

export type SlideOffer = {
  ok: true;
  fixed: string;
  moving: string;
  /** Unit travel direction in the fixed board's coordinates. */
  dir: P2;
  /** The pins in the moving board's coordinates (rear, front along `dir`). */
  pins: P2[];
  /** Travel from rest each way (mm). */
  back: number;
  fwd: number;
  spacing: number;
  plan: FastenerPlan;
  /** The student's own slot the pins run in, used as it is. */
  slot?: string;
};
export type NoSlide = NoPivot | { ok: false; reason: 'noTravel' | 'noRoomPins'; other?: string };

/** Farthest a slot reaches from the moving board's rest pins (mm): the travel the offer searches up to. */
const MAX_REACH = 1000;
/** Step of the search along the slot (mm). */
const STEP = 0.5;

const rotP = (q: P2, deg: number): P2 => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: c * q.x - s * q.y, y: s * q.x + c * q.y };
};
const add = (a: P2, b: P2, k = 1): P2 => ({ x: a.x + k * b.x, y: a.y + k * b.y });
const dot = (a: P2, b: P2) => a.x * b.x + a.y * b.y;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** How far a slot `w` wide runs from `from` along `dir` on a board before it meets an edge or another cut (mm). */
function reach(d: Design, host: string, from: P2, dir: P2, w: number, ignore: string[]): number {
  let s = 0;
  while (s + STEP <= MAX_REACH && boreFits(d, host, add(from, dir, s + STEP), w, ignore) === null) s += STEP;
  return s;
}

/** Can a slot `w` wide run straight from `a` to `b` (every step on the material, clear of other cuts)? */
function clearRun(d: Design, host: string, a: P2, b: P2, w: number, ignore: string[]): boolean {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(L / STEP));
  for (let i = 0; i <= n; i++) if (boreFits(d, host, { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }, w, ignore) !== null) return false;
  return true;
}

/** A straight round-ended slot the student drew on the fixed board that the moving board's middle lies on, if any. */
function ownSlot(d: Design, host: string, centre: P2, pinD: number, slotW: number) {
  for (const dt of d.panels[host]?.details ?? []) {
    if (dt.shape !== 'roundrect' || dt.op !== 'cut' || dt.array || dt.w <= dt.h) continue;
    if (dt.h < pinD - 1e-6 || dt.h > slotW + 1 || (dt.r ?? 0) < dt.h / 2 - 0.05) continue;
    const dir = rotP({ x: 1, y: 0 }, dt.rot ?? 0);
    const rel = { x: centre.x - dt.cx, y: centre.y - dt.cy };
    const along = dot(rel, dir), off = Math.abs(rel.x * dir.y - rel.y * dir.x);
    if (off > 0.5 || Math.abs(along) > (dt.w - dt.h) / 2) continue;
    return { dt, dir, along, half: (dt.w - dt.h) / 2 };
  }
  return null;
}

/**
 * The slide *Make it move* would make for a board lying flat on another: along the fixed board's longer usable way
 * (or the other, `across`), the pins through the moving board's middle, the slot as long as the fixed board allows
 * from where the moving board lies. A slot the student drew under the board's middle is used instead, its own way.
 */
export function slideOffer(d: Design, panelId: string, opts: { across?: boolean; /** A way of its own (the fixed board's coordinates; a rack runs along its teeth). */ dir?: P2 } = {}): SlideOffer | NoSlide {
  const pair = flatPair(d, panelId);
  if (!pair.ok) return pair;
  const { p, fixed } = pair;
  if (motionsFor(d, p.id).length) return { ok: false, reason: 'hasMotion' };
  const plan = pivotFastener(matOf(d, fixed), matOf(d, p.id));
  if (plan.problem === 'tooShort') return { ok: false, reason: 'pinShort' };
  const pinW = boreDiameter(plan.fastener, false), slotW = boreDiameter(plan.fastener, true);
  const rot = p.place!.rot;
  const c = boardCentre(d, p.id);
  const cH = onHost(d, p.id, c)!;
  const own = opts.dir ? null : ownSlot(d, fixed, cH, plan.fastener.diameter, slotW);
  const tries: P2[] = opts.dir
    ? [opts.dir]
    : own
    ? [own.dir]
    : (() => {
        const ways = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
        const room = ways.map((w) => reach(d, fixed, cH, w, slotW, []) + reach(d, fixed, cH, { x: -w.x, y: -w.y }, slotW, []));
        const order = room[0] >= room[1] ? ways : [ways[1], ways[0]];
        return [opts.across ? order[1] : order[0]];
      })();
  const dir = tries[0];
  // the pins: as far apart as the moving board allows, up to six tenths of it, at least two pins' widths
  const dl = rotP(dir, -rot);
  const half = Math.min(reach(d, p.id, c, dl, pinW, []), reach(d, p.id, c, { x: -dl.x, y: -dl.y }, pinW, []));
  const most = 2 * half, least = 2 * slotW;
  if (most < least) return { ok: false, reason: 'noRoomPins', other: p.id };
  const span = most + pinW + 2 * minWeb(matOf(d, p.id));
  const S = Math.max(least, Math.min(most, Math.round(span * 0.6 * 2) / 2));
  let pins = [add(c, dl, -S / 2), add(c, dl, S / 2)];
  if (own) {
    // the pins on the drawn slot's centre line (the board's middle lies within half a millimetre of it)
    const base = { x: own.dt.cx, y: own.dt.cy };
    const hp = [add(base, dir, own.along - S / 2), add(base, dir, own.along + S / 2)];
    if (own.along - S / 2 < -own.half - 1e-6 || own.along + S / 2 > own.half + 1e-6) return { ok: false, reason: 'noTravel', other: fixed };
    const pl = p.place!;
    pins = hp.map((q) => rotP({ x: q.x - pl.x, y: q.y - pl.y }, -rot));
    const back = r3(own.along - S / 2 + own.half), fwd = r3(own.half - own.along - S / 2);
    if (back + fwd < 1) return { ok: false, reason: 'noTravel', other: fixed };
    return { ok: true, fixed, moving: p.id, dir: { x: r3(dir.x), y: r3(dir.y) }, pins: pins.map(rp), back, fwd, spacing: S, plan, slot: own.dt.id };
  }
  const [rear, front] = pins.map((q) => onHost(d, p.id, q)!);
  if (!clearRun(d, fixed, rear, front, slotW, [])) return { ok: false, reason: 'holeInWay', other: fixed };
  const back = reach(d, fixed, rear, { x: -dir.x, y: -dir.y }, slotW, []), fwd = reach(d, fixed, front, dir, slotW, []);
  if (back + fwd < 1) return { ok: false, reason: 'noTravel', other: fixed };
  return { ok: true, fixed, moving: p.id, dir, pins: pins.map(rp), back, fwd, spacing: S, plan };
}

const rp = (q: P2): P2 => ({ x: r3(q.x), y: r3(q.y) });

/** Make the slide an offer describes (one edit): the record, the pins' bores and the slot (or the student's own). */
export function addSlide(d: Design, o: SlideOffer): string {
  const id = newId('m');
  const bores: Bore[] = [];
  const pinW = boreDiameter(o.plan.fastener, false);
  for (const q of o.pins) bores.push({ panel: o.moving, detail: addDetail(d, o.moving, 'circle', 'cut', q.x, q.y, pinW, pinW, newId('x'))!, ownership: 'generated' });
  if (o.slot) bores.push({ panel: o.fixed, detail: o.slot, ownership: 'reused' });
  else {
    const s = slotOf(d, { moving: o.moving, axis: { dir: o.dir, pins: o.pins, back: o.back, fwd: o.fwd }, pin: o.plan.fastener });
    if (s) bores.push({ panel: o.fixed, detail: addDetail(d, o.fixed, 'roundrect', 'cut', s.cx, s.cy, s.w, s.h, newId('x'))!, ownership: 'generated' });
  }
  const m: Slide = { id, kind: 'slide', fixed: o.fixed, moving: o.moving, axis: { via: 'slot', dir: o.dir, pins: o.pins, back: o.back, fwd: o.fwd }, bores, pin: o.plan.fastener };
  (d.motions ??= {})[id] = m;
  solve(d);
  return id;
}
