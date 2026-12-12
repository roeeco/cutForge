// M6 (mech_and_optimise plan), experimental: a crown wheel and its perpendicular pinion in a design. The pair is found
// and verified on the actual material by `crownPair` / `crownMesh` (src/model/crown.ts); here they are put on boards
// (the wheel pinned flat on a base, the pinion pinned on an upright grown from the base), coupled, and checked in
// place: the pinion's axis along the wheel's radius and square to it, its mid-plane and height where they were
// verified, a tooth into a space. Offered only as a test fixture to cut and turn by hand.
import type { Design, P2, V3 } from './types';
import type { Coupling, CrownSpec } from './motionTypes';
import { addPlacedOutline, addRootPanel, growPanel, newId, solve } from './ops';
import { addPivot, pivotCandidate } from './motionOps';
import { addGearOn } from './gears';
import { pivotAxis } from './motionPose';
import { matOf } from './materials';
import { frameNormal, matDir, toLocal, toWorld } from './frame';
import { placeFrame } from './place';
import { crownOutline, crownPair, crownPitchRadius, type CrownPinion } from './crown';
import { v3cross, v3dot, v3norm, v3sub } from '../geom/v3';

const TAU = Math.PI * 2;
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
const wrap = (a: number, p: number) => a - p * Math.round(a / p);
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const thick = (d: Design, id: string) => matOf(d, id).thickness;

/** The pinion and the wheel of a crown coupling. */
export function crownPairOf(d: Design, c: Coupling): { pinion: string; wheel: string } | null {
  const a = d.motions?.[c.a], b = d.motions?.[c.b];
  if (c.kind !== 'crown' || !a || !b) return null;
  if (d.panels[b.moving]?.crown && d.panels[a.moving]?.gear) return { pinion: a.moving, wheel: b.moving };
  return null;
}

/**
 * Where a pinion stands against a crown wheel, in the wheel's frame: its mid-plane's `reach` from the wheel's axis, its
 * axis's `height` above the wheel's top face, how far its axis is off the wheel's radius (degrees), the phase of the
 * wheel's nearest space and of the pinion's nearest tooth (radians off the line under the pinion), and the signs that
 * turn the section's convention into each pin's.
 */
export function crownGeometry(d: Design, wheel: string, pinion: string) {
  const W = d.panels[wheel], P = d.panels[pinion];
  const cw = W?.crown, g = P?.gear;
  if (!W || !P || !cw || !g) return null;
  const tw = thick(d, wheel), tp = thick(d, pinion);
  const C0 = toWorld(W.frame, cw.at.x, cw.at.y, 0);
  const Cp = toWorld(P.frame, g.at.x, g.at.y, tp / 2);
  const nW = v3norm(frameNormal(W.frame));
  const rel = v3sub(Cp, C0);
  const s = v3dot(rel, nW) >= 0 ? 1 : -1;
  const z: V3 = [nW[0] * s, nW[1] * s, nW[2] * s];
  const md = matDir(W.frame);
  const top = Math.max(0, tw * v3dot(md, z));
  const up = v3dot(rel, z);
  const radial = add(rel, z, -up);
  const reach = Math.hypot(...radial);
  if (reach < 1e-6) return null;
  const u: V3 = [radial[0] / reach, radial[1] / reach, radial[2] / reach];
  const t = v3cross(z, u);
  const nP = v3norm(frameNormal(P.frame));
  const axisOff = (Math.acos(Math.min(1, Math.abs(v3dot(nP, u)))) * 180) / Math.PI;
  const Fu = v3norm(W.frame.u), Pu = v3norm(P.frame.u);
  const wheelPhase = wrap(Math.atan2(v3dot(Fu, t), v3dot(Fu, u)), TAU / cw.teeth);
  const pinionPhase = wrap(Math.atan2(v3dot(Pu, z), v3dot(Pu, t)) + Math.PI / 2, TAU / g.teeth);
  return { reach, height: up - top, axisOff, wheelPhase, pinionPhase, u, z, R: crownPitchRadius(cw), cw, g };
}

/** Wheel degrees per pinion degree, each about its own pin's axis: `±z / N`. */
export function crownRatio(d: Design, wheel: string, pinion: string): number | null {
  const G = crownGeometry(d, wheel, pinion);
  const pw = Object.values(d.motions ?? {}).find((m) => m.kind === 'pivot' && m.moving === wheel);
  const pp = Object.values(d.motions ?? {}).find((m) => m.kind === 'pivot' && m.moving === pinion);
  const aw = pw && pivotAxis(d, pw), ap = pp && pivotAxis(d, pp);
  if (!G || !aw || !ap) return null;
  const sP = v3dot(ap.n, G.u) >= 0 ? 1 : -1, sW = v3dot(aw.n, G.z) >= 0 ? 1 : -1;
  return sP * sW * (G.g.teeth / G.cw.teeth);
}

export type CrownState = { ok: true } | { ok: false; reason: 'missing' | 'axes' | 'reach' | 'height' | 'phase' };

/** Whether a crown pair still stands as it was verified: the live check (the sampled one is `crownMesh`). */
export function crownState(d: Design, c: Coupling): CrownState {
  const pr = crownPairOf(d, c);
  const G = pr && crownGeometry(d, pr.wheel, pr.pinion);
  if (!pr || !G) return { ok: false, reason: 'missing' };
  if (G.axisOff > 0.5 || Math.abs(v3dot(v3norm(frameNormal(d.panels[pr.pinion].frame)), G.z)) > 0.01) return { ok: false, reason: 'axes' };
  if (Math.abs(G.reach - G.cw.pinion.reach) > 0.2) return { ok: false, reason: 'reach' };
  if (Math.abs(G.height - G.cw.pinion.height) > 0.15) return { ok: false, reason: 'height' };
  // turning together keeps (wheel phase − pinion phase · z/N); it was 0 when verified
  const pitch = TAU / G.cw.teeth;
  if (Math.abs(wrap(G.wheelPhase - (G.pinionPhase * G.g.teeth) / G.cw.teeth, pitch)) > 0.03 * pitch) return { ok: false, reason: 'phase' };
  return { ok: true };
}

/** Turn a placed board about a point of its own (its board coordinates) to `rot` degrees on its host. */
function turnAbout(d: Design, id: string, at: P2, rot: number) {
  const pl = d.panels[id].place!;
  const r0 = (pl.rot * Math.PI) / 180;
  const c = { x: pl.x + Math.cos(r0) * at.x - Math.sin(r0) * at.y, y: pl.y + Math.sin(r0) * at.x + Math.cos(r0) * at.y };
  const r = (rot * Math.PI) / 180;
  pl.rot = r6(((rot % 360) + 360) % 360);
  pl.x = r6(c.x - (Math.cos(r) * at.x - Math.sin(r) * at.y));
  pl.y = r6(c.y - (Math.sin(r) * at.x + Math.cos(r) * at.y));
  solve(d);
}

/** Put a crown wheel flat on a host, centred at `centre` (host coordinates); its spaces are one cut. */
export function addCrownOn(d: Design, host: string, face: 1 | -1, centre: P2, spec: Omit<CrownSpec, 'at'>): string | null {
  const o = crownOutline({ ...spec, thick: 0 });
  const id = addPlacedOutline(d, host, face, { kind: 'poly', pts: o.outer.map((q) => ({ x: q.x + centre.x, y: q.y + centre.y })) });
  if (!id) return null;
  const B = d.panels[id];
  const at = { x: r6(centre.x - B.place!.x), y: r6(centre.y - B.place!.y) };
  B.crown = { ...spec, at };
  const w = 2 * spec.rOut + 2;
  B.details.push({ id: newId('d'), shape: 'polygon', op: 'cut', cx: at.x, cy: at.y, w, h: w, path: { polys: o.holes.map((h) => h.map((q) => ({ x: q.x / w, y: q.y / w }))) } });
  solve(d);
  return id;
}

export type CrownFixture =
  | { ok: true; base: string; upright: string; wheel: string; pinion: string; coupling: string }
  | { ok: false; reason: 'noPair' | 'noRoom' | 'noPin' };

/**
 * The plan's test fixture (one edit): a base; a crown wheel of `wheelTeeth` pinned flat on it; an upright grown from
 * its back edge, notched where the wheel's rim passes under it; an involute pinion of `pinionTeeth` pinned on the
 * upright's inner face, its axis along the wheel's radius, where `crownPair` found the pair to mesh on this stock; the
 * two coupled. Straight-sided teeth are not offered (see the M6 notes).
 */
export function crownFixture(d: Design, o: { module?: number; pinionTeeth?: number; wheelTeeth?: number } = {}): CrownFixture {
  const m = o.module ?? 2, zp = o.pinionTeeth ?? 10, N = o.wheelTeeth ?? 30;
  const t = d.material.thickness;
  const pin: CrownPinion = { profile: 'involute', module: m, teeth: zp, thick: t, backlash: 0.2, angle: 20 };
  const pair = crownPair(pin, N, t);
  if (!pair) return { ok: false, reason: 'noPair' };
  const { wheel: w, place } = pair;
  const R = crownPitchRadius(w), rp = (m * zp) / 2;
  const span = 2 * w.rDisc + 40, depth = 2 * w.rDisc + 40;
  const base = addRootPanel(d, -span / 2, -depth / 2, span, depth);
  // the upright: on the edge whose outward side is the base's local +y (its back); its height clears the pinion
  const tall = t + place.height + rp + m + 12;
  const grown = growPanel(d, base, 'e2', { height: tall, angle: 90, dir: 'up', kind: 'finger' });
  if (!grown) return { ok: false, reason: 'noRoom' };
  const up = grown.panelId;
  const B = d.panels[base], U = d.panels[up];
  const baseTop = Math.max(toWorld(B.frame, 0, 0, 0)[1], toWorld(B.frame, 0, 0, t)[1]);
  const mid = toWorld(B.frame, span / 2, depth / 2, 0);
  // the upright's face towards the base's middle, and the pinion's side of it
  const faces = ([1, -1] as const).map((face) => {
    const f = placeFrame(d, { host: up, face, x: 0, y: 0, rot: 0, pose: 'flat' });
    if (!f) return null;
    const c = toWorld(f, 0, 0, t / 2);
    return { face, f, dist: Math.hypot(c[0] - mid[0], c[2] - mid[2]) };
  });
  const inner = faces.filter((x) => !!x).sort((a, b) => a!.dist - b!.dist)[0];
  if (!inner) return { ok: false, reason: 'noRoom' };
  const nIn = v3norm(matDir(inner.f)); // from the upright into the pinion: towards the wheel
  const onFace = toWorld(inner.f, 0, 0, t / 2);
  // the pinion's mid-plane through `onFace` (normal nIn); the wheel's axis R further in, under the upright's middle
  const uMid = toWorld(U.frame, U.w / 2, 0, 0);
  const along = v3dot(v3sub(uMid, onFace), nIn);
  const footMid = add(uMid, nIn, -along); // on the pinion's mid-plane
  const axis = add(footMid, nIn, R);
  const wheelC: V3 = [axis[0], baseTop, axis[2]];
  // the wheel on the base's top face
  const wFace = ([1, -1] as const).find((face) => {
    const f = placeFrame(d, { host: base, face, x: 0, y: 0, rot: 0, pose: 'flat' });
    return f && Math.min(toWorld(f, 0, 0, 0)[1], toWorld(f, 0, 0, t)[1]) >= baseTop - 1e-6;
  });
  if (!wFace) return { ok: false, reason: 'noRoom' };
  const wl = toLocal(B.frame, wheelC);
  const spec: Omit<CrownSpec, 'at'> = { module: m, teeth: N, half: w.half, rIn: w.rIn, rOut: w.rOut, rDisc: w.rDisc, pinion: { teeth: zp, thick: t, reach: place.reach, height: place.height } };
  const wheel = addCrownOn(d, base, wFace, { x: r6(wl.x), y: r6(wl.y) }, spec);
  if (!wheel) return { ok: false, reason: 'noRoom' };
  // the pinion: its centre `height` above the wheel's top face, over the pitch circle
  const pc: V3 = [footMid[0], baseTop + t + place.height, footMid[2]];
  const pl = toLocal(U.frame, pc);
  const pinion = addGearOn(d, up, inner.face, { x: r6(pl.x), y: r6(pl.y) }, { module: m, teeth: zp, angle: 20, backlash: 0.2 }, 0);
  if (!pinion) return { ok: false, reason: 'noRoom' };
  // the notch the wheel's rim passes through, at the foot of the upright
  const faceIn = R + t / 2;
  const chord = 2 * Math.sqrt(Math.max(0, w.rDisc * w.rDisc - faceIn * faceIn)) + 4;
  const notchTop = toLocal(U.frame, [footMid[0], baseTop + t + 1.2, footMid[2]]);
  const foot = toLocal(U.frame, [footMid[0], baseTop - 20, footMid[2]]);
  const yLo = Math.min(notchTop.y, foot.y), yHi = Math.max(notchTop.y, foot.y);
  U.details.push({ id: newId('d'), shape: 'rect', op: 'cut', cx: r6(notchTop.x), cy: r6((yLo + yHi) / 2), w: r6(chord), h: r6(yHi - yLo) });
  solve(d);
  // phases: a pinion tooth straight down into a space centred under it
  for (const [id, at] of [[pinion, d.panels[pinion].gear!.at], [wheel, d.panels[wheel].crown!.at]] as const) {
    const off = (k: 'p' | 'w') => {
      const G = crownGeometry(d, wheel, pinion)!;
      return k === 'p' ? G.pinionPhase : G.wheelPhase;
    };
    const k = id === pinion ? 'p' : 'w';
    const e = off(k);
    if (Math.abs(e) < 1e-9) continue;
    const r0 = d.panels[id].place!.rot;
    turnAbout(d, id, at, r0 - (e * 180) / Math.PI);
    if (Math.abs(off(k)) > 1e-6) turnAbout(d, id, at, r0 + (e * 180) / Math.PI);
  }
  const pp = pivotCandidate(d, pinion, d.panels[pinion].gear!.at);
  const pw = pivotCandidate(d, wheel, d.panels[wheel].crown!.at);
  if (!('fixed' in pp) || !('fixed' in pw)) return { ok: false, reason: 'noPin' };
  const a = addPivot(d, pp);
  const b = addPivot(d, pw);
  const ratio = crownRatio(d, wheel, pinion);
  if (ratio === null) return { ok: false, reason: 'noPin' };
  const k = newId('k');
  (d.couplings ??= {})[k] = { id: k, kind: 'crown', a, b, ratio: r6(ratio) };
  solve(d);
  return { ok: true, base, upright: up, wheel, pinion, coupling: k };
}

