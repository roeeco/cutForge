// A pinion driving a rack (mech_and_optimise plan M5): a gear turning on its pin (M1, M4) and a rack lying beside it on
// the same support, sliding on two split pins in a slot (M3), its pitch line tangent to the pinion's pitch circle (plus
// the mesh play) and a tooth of one facing a gap of the other. A `rack` coupling moves the rack `sign × (m z / 2) × Δθ`
// mm (Δθ in radians) for each turn of the pinion; the rack's travel is its slot's, cut short before its last teeth.
import { current, isDraft } from 'immer';
import type { Design, P2 } from './types';
import type { Coupling, RackSpec, Slide } from './motionTypes';
import { addPlacedOutline, newId, solve } from './ops';
import { rackOutline } from './parts';
import { boreDiameter, onHost } from './motion';
import { boreFits } from './motionOps';
import { gearOnSupport, MESH_PLAY, pivotOf } from './gears';
import { addSlide, slideOffer } from './slide';
import { pivotAxis } from './motionPose';
import { sketchRing } from './edges';
import { pointInPolygon } from '../geom/vec';
import { hostedOn, removePanelRecord } from './place';
import { frameNormal } from './frame';

const frac = (v: number) => v - Math.floor(v);
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
const DEFAULT_TEETH = 16;

/** A rack board on its support: the left end of its pitch line there, its way along the teeth, its sizes. */
export function rackOnSupport(d: Design, panelId: string): { at: P2; dir: P2; r: RackSpec } | null {
  const p = d.panels[panelId], r = p?.rack;
  const at = r && onHost(d, panelId, r.at);
  if (!r || !at || !p.place) return null;
  const a = (p.place.rot * Math.PI) / 180;
  return { at, dir: { x: Math.cos(a), y: Math.sin(a) }, r };
}

/**
 * A rack lying flat on a support: the left end of its pitch line at `at` (the support's coordinates), its teeth along
 * `rot` degrees. Its sizes are kept on it. Returns its id.
 */
export function addRackOn(d: Design, host: string, face: 1 | -1, at: P2, rot: number, r: Omit<RackSpec, 'at'>): string | null {
  const pts = rackOutline(r.module, r.teeth, r.angle, r.backlash, r.body).map((q) => ({ x: q.x + at.x, y: q.y + at.y }));
  const id = addPlacedOutline(d, host, face, { kind: 'poly', pts });
  if (!id) return null;
  const B = d.panels[id];
  const local = { x: r6(at.x - B.place!.x), y: r6(at.y - B.place!.y) };
  B.rack = { ...r, at: local };
  const a = (rot * Math.PI) / 180;
  B.place!.rot = rot;
  B.place!.x = r6(at.x - (Math.cos(a) * local.x - Math.sin(a) * local.y));
  B.place!.y = r6(at.y - (Math.sin(a) * local.x + Math.cos(a) * local.y));
  solve(d);
  return id;
}

/** The signed mm a rack moves (along its teeth) for each degree its pinion's pin turns. */
function rackRatio(d: Design, pinion: string, rack: string): number | null {
  const pv = pivotOf(d, pinion), G = gearOnSupport(d, pinion);
  const ax = pv && pivotAxis(d, pv);
  const S = pv && d.panels[pv.fixed]?.frame;
  if (!G || !ax || !S || !rackOnSupport(d, rack)) return null;
  // a positive turn of the pin, seen in the support's own axes: anticlockwise when the pin's axis is the support's normal;
  // the contact (on the pitch circle towards the rack, the rack's teeth facing back) then moves along the rack's +x
  const n = frameNormal(S), s = ax.n[0] * n[0] + ax.n[1] * n[1] + ax.n[2] * n[2] >= 0 ? 1 : -1;
  return (s * ((G.g.module * G.g.teeth) / 2) * Math.PI) / 180;
}

/**
 * How a pinion and a rack stand, on their support: the rack's pitch line's distance from the pinion's centre (on its
 * teeth's side) against the one they need (the pitch radius plus the mesh play), their phase off tooth-to-gap
 * (pitches), and where along the rack the contact is (mm from the left end of its pitch line).
 */
export function rackGeometry(d: Design, pinion: string, rack: string): { distance: number; spacing: number; phaseOff: number; contact: number } | null {
  const G = gearOnSupport(d, pinion), R = rackOnSupport(d, rack);
  if (!G || !R || Math.abs(G.g.module - R.r.module) > 1e-9) return null;
  const rel = { x: G.c.x - R.at.x, y: G.c.y - R.at.y };
  const contact = rel.x * R.dir.x + rel.y * R.dir.y;
  const distance = rel.x * -R.dir.y + rel.y * R.dir.x;
  // from the pinion towards the rack: −perp(dir); the pinion's teeth there (f) against the rack's at the contact (g):
  // turning together, both fall by the same pitches, so tooth-to-gap holds when f − g = ½
  const phi = (Math.atan2(-R.dir.x, R.dir.y) * 180) / Math.PI;
  const f = frac((phi - G.rot) / (360 / G.g.teeth));
  const g = frac(contact / (Math.PI * R.r.module) - 0.5);
  const off = Math.abs(frac(f - g) - 0.5);
  return { distance, spacing: (G.g.module * G.g.teeth) / 2 + MESH_PLAY, phaseOff: off, contact };
}

export type RackOffer = { ok: true; at: P2; rot: number; teeth: number; travel: number } | { ok: false; reason: 'notGear' | 'noPivot' | 'noRoom' };

/**
 * Where *Drive a rack* would put a rack for a pinion: `teeth` long (16 by default), its pitch line tangent to the
 * pinion's pitch circle plus the mesh play on the first of eight sides where it lies on the support clear of the other
 * boards there and a slot along it has travel; a tooth facing the pinion's gap.
 */
export function rackOffer(d: Design, pinion: string, teeth = DEFAULT_TEETH): RackOffer {
  const G = gearOnSupport(d, pinion), pv = pivotOf(d, pinion);
  if (!G) return { ok: false, reason: 'notGear' };
  if (!pv) return { ok: false, reason: 'noPivot' };
  const S = pv.fixed, ring = sketchRing(d.panels[S]).map((e) => e.a);
  const m = G.g.module, p = Math.PI * m, body = Math.max(12, 3 * boreDiameter(pv.pin, true));
  const others = hostedOn(d, S)
    .filter((id) => id !== pinion && d.panels[id]?.place?.pose === 'flat')
    .map((id) => sketchRing(d.panels[id]).map((e) => onHost(d, id, e.a)!))
    .map((pts) => [Math.min(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.y))]);
  for (const deg of [270, 90, 0, 180, 315, 225, 45, 135]) {
    // n̂: from the pinion to the rack; the rack runs along perp(n̂) with its teeth back towards the pinion
    const nh = { x: Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180) };
    const dir = { x: -nh.y, y: nh.x };
    const rot = r6((((Math.atan2(dir.y, dir.x) * 180) / Math.PI) % 360 + 360) % 360);
    const P = { x: G.c.x + nh.x * ((m * G.g.teeth) / 2 + MESH_PLAY), y: G.c.y + nh.y * ((m * G.g.teeth) / 2 + MESH_PLAY) };
    // the pinion's tooth or gap towards the rack; the rack's tooth at the contact so that tooth meets gap
    const f = frac((deg - G.rot) / (360 / G.g.teeth));
    const g0 = frac(f - 0.5);
    const j = Math.floor(teeth / 2);
    // contact at (g0 + j + ½) pitches from the left end
    const along = (g0 + j + 0.5) * p;
    const at = { x: r6(P.x - dir.x * along), y: r6(P.y - dir.y * along) };
    const pts = rackOutline(m, teeth, G.g.angle, G.g.backlash, body).map((q) => {
      const a = (rot * Math.PI) / 180;
      return { x: at.x + Math.cos(a) * q.x - Math.sin(a) * q.y, y: at.y + Math.sin(a) * q.x + Math.cos(a) * q.y };
    });
    if (!pts.every((q) => pointInPolygon(q, ring))) continue;
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (others.some((b) => box[2] > b[0] && box[0] < b[2] && box[3] > b[1] && box[1] < b[3])) continue;
    // a slot along it must have travel: tried on a copy of the design
    const trial = structuredClone(isDraft(d) ? current(d) : d);
    const id = addRackOn(trial, S, d.panels[pinion].place!.face, at, rot, { module: m, teeth, angle: G.g.angle, backlash: G.g.backlash, body });
    const so = id ? slideOffer(trial, id, { dir }) : null;
    if (!so || !so.ok || so.back + so.fwd < p) continue;
    if (boreFits(d, S, so.pins.map((q) => onHost(trial, id!, q)!)[0], boreDiameter(pv.pin, true)) === 'off') continue;
    return { ok: true, at, rot, teeth, travel: Math.min(so.back + so.fwd, (teeth - 2) * p) };
  }
  return { ok: false, reason: 'noRoom' };
}

/**
 * *Drive a rack* (one edit): the rack on the support beside the pinion, sliding on two pins in a slot along it, and the
 * coupling. Returns the rack's id, or null.
 */
export function addRackFor(d: Design, pinion: string, teeth = DEFAULT_TEETH): string | null {
  const o = rackOffer(d, pinion, teeth);
  const G = gearOnSupport(d, pinion), pv = pivotOf(d, pinion);
  if (!o.ok || !G || !pv) return null;
  const body = Math.max(12, 3 * boreDiameter(pv.pin, true));
  const id = addRackOn(d, pv.fixed, d.panels[pinion].place!.face, o.at, o.rot, { module: G.g.module, teeth: o.teeth, angle: G.g.angle, backlash: G.g.backlash, body });
  if (!id) return null;
  const a = (o.rot * Math.PI) / 180;
  const so = slideOffer(d, id, { dir: { x: r6(Math.cos(a)), y: r6(Math.sin(a)) } });
  if (!so.ok) {
    removePanelRecord(d, id);
    solve(d);
    return null;
  }
  const sid = addSlide(d, so);
  const ratio = rackRatio(d, pinion, id);
  if (ratio === null) return id;
  const k = newId('k');
  (d.couplings ??= {})[k] = { id: k, kind: 'rack', a: pv.id, b: sid, ratio: r6(ratio) };
  solve(d);
  return id;
}

/**
 * The part of a rack's slide that keeps its teeth engaged (mm from rest): the contact stays a tooth in from either end
 * of the rack. Null when the pair does not resolve.
 */
export function rackEngaged(d: Design, c: Coupling): { lo: number; hi: number } | null {
  const pv = d.motions?.[c.a], sl = d.motions?.[c.b];
  if (!pv || !sl || sl.kind !== 'slide') return null;
  const g = rackGeometry(d, pv.moving, sl.moving);
  const R = rackOnSupport(d, sl.moving);
  if (!g || !R) return null;
  const p = Math.PI * R.r.module, L = R.r.teeth * p;
  // the rack moves +x (along its teeth) by `travel · dir·slideDir`: the contact moves the other way along it
  const k = sl.axis.dir.x * R.dir.x + sl.axis.dir.y * R.dir.y >= 0 ? 1 : -1;
  const a = g.contact - (L - p), b = g.contact - p;
  return k > 0 ? { lo: a, hi: b } : { lo: -b, hi: -a };
}

/** A rack coupling's slide, when `slide` is the driven half of one (its engaged travel limits it). */
export const rackCouplingOf = (d: Design, slide: Slide) => Object.values(d.couplings ?? {}).find((c) => c.kind === 'rack' && c.b === slide.id);

