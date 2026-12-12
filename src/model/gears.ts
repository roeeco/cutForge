// Two gears turning together (mech_and_optimise plan M4): each a board cut as a spur gear (`Panel.gear`) turning on its
// own M1 pin through one support; a `mesh` coupling turns the second −z₁/z₂ degrees for each of the first's. The pins
// stand `m(z₁ + z₂)/2 + MESH_PLAY` apart and the teeth are phased so a tooth of one faces a gap of the other on the
// line of centres. Nothing here moves the driving gear's pin: a snap moves the driven gear only, and only when asked.
import type { Design, P2 } from './types';
import type { Coupling, GearSpec, Pivot } from './motionTypes';
import { addPlacedOutline, newId, solve } from './ops';
import { gearCentres, gearCircles, gearOutline } from './parts';
import { addPivot, boreFits, movePivot, pivotCandidate } from './motionOps';
import { boreDiameter, motionsOf, onHost } from './motion';
import { sketchRing } from './edges';
import { pointInPolygon } from '../geom/vec';
import { hostedOn } from './place';

/** Play added to the standard centre distance (mm): the board gearbox preset's, a starting value until cut on the stock. */
export const MESH_PLAY = 0.3;
/** How far a pair's centre distance may be from the one it needs (mm), and its phase from tooth-to-gap (pitches). */
const SPACING_TOL = 0.05;
const PHASE_TOL = 0.02;

export const gearOf = (d: Design, panelId: string): GearSpec | undefined => d.panels[panelId]?.gear;

/** The pivot a board turns on (it is the moving board), if any. */
export const pivotOf = (d: Design, panelId: string): Pivot | undefined => motionsOf(d).find((m): m is Pivot => m.kind === 'pivot' && m.moving === panelId);

/** The centre distance two gears need. */
export const meshSpacing = (a: GearSpec, b: GearSpec) => gearCentres(a.module, a.teeth, b.teeth) + MESH_PLAY;

/** A gear on its support: its pitch centre and turn there (the support's coordinates, degrees). */
export function gearOnSupport(d: Design, panelId: string): { c: P2; rot: number; g: GearSpec } | null {
  const p = d.panels[panelId], g = p?.gear;
  const c = g && onHost(d, panelId, g.at);
  return g && c && p.place ? { c, rot: p.place.rot, g } : null;
}

const frac = (v: number) => v - Math.floor(v);
/** Where a gear's teeth stand on the line towards angle φ (degrees): 0 a tooth on it, 0.5 a gap; in pitches. */
const phaseOn = (rot: number, z: number, phi: number) => frac((phi - rot) / (360 / z));

/** Every coupling a motion takes part in. */
export const couplingsOf = (d: Design, motionId: string): Coupling[] => Object.values(d.couplings ?? {}).filter((c) => c.a === motionId || c.b === motionId);

/** Are two motions already joined through couplings (directly or along a chain)? */
function connected(d: Design, a: string, b: string): boolean {
  const seen = new Set([a]);
  const todo = [a];
  while (todo.length) {
    const x = todo.pop()!;
    for (const c of couplingsOf(d, x)) {
      const y = c.a === x ? c.b : c.a;
      if (y === b) return true;
      if (!seen.has(y)) {
        seen.add(y);
        todo.push(y);
      }
    }
  }
  return false;
}

export type MeshState =
  | { ok: true; ratio: number; spacing: number }
  | { ok: false; reason: 'same' | 'notGear' | 'noPivot' | 'support' | 'face' | 'module' | 'angle' | 'linked' | 'cycle'; other?: string }
  | { ok: false; reason: 'spacing' | 'phase'; spacing: number; distance: number; fixable: true };

/**
 * Can two gears mesh as they are: both gears turning on pins through one support, on its one face, one module and
 * pressure angle, not already coupled, their pins the spacing apart (`spacing`, a snap away) and a tooth facing a gap
 * (`phase`, a snap away)?
 */
export function meshState(d: Design, a: string, b: string): MeshState {
  if (a === b) return { ok: false, reason: 'same' };
  const ga = gearOf(d, a), gb = gearOf(d, b);
  if (!ga || !gb) return { ok: false, reason: 'notGear', other: !ga ? a : b };
  const pa = pivotOf(d, a), pb = pivotOf(d, b);
  if (!pa || !pb) return { ok: false, reason: 'noPivot', other: !pa ? a : b };
  if (pa.fixed !== pb.fixed) return { ok: false, reason: 'support' };
  if (d.panels[a].place?.face !== d.panels[b].place?.face) return { ok: false, reason: 'face' };
  if (Math.abs(ga.module - gb.module) > 1e-9) return { ok: false, reason: 'module' };
  if (Math.abs(ga.angle - gb.angle) > 1e-9) return { ok: false, reason: 'angle' };
  if (couplingsOf(d, pa.id).some((c) => c.a === pb.id || c.b === pb.id)) return { ok: false, reason: 'linked' };
  if (connected(d, pa.id, pb.id)) return { ok: false, reason: 'cycle' };
  const geo = meshGeometry(d, a, b)!;
  if (Math.abs(geo.distance - geo.spacing) > SPACING_TOL) return { ok: false, reason: 'spacing', spacing: geo.spacing, distance: geo.distance, fixable: true };
  if (geo.phaseOff > PHASE_TOL) return { ok: false, reason: 'phase', spacing: geo.spacing, distance: geo.distance, fixable: true };
  return { ok: true, ratio: -ga.teeth / gb.teeth, spacing: geo.spacing };
}

/** Two gears' centre distance against the one they need, and how far their teeth are from tooth-to-gap (pitches). */
export function meshGeometry(d: Design, a: string, b: string): { distance: number; spacing: number; phaseOff: number; phi: number } | null {
  const A = gearOnSupport(d, a), B = gearOnSupport(d, b);
  if (!A || !B) return null;
  const phi = (Math.atan2(B.c.y - A.c.y, B.c.x - A.c.x) * 180) / Math.PI;
  const s = phaseOn(A.rot, A.g.teeth, phi) + phaseOn(B.rot, B.g.teeth, phi + 180);
  const off = Math.abs(frac(s - 0.5 + 0.5) - 0.5);
  return { distance: Math.hypot(B.c.x - A.c.x, B.c.y - A.c.y), spacing: meshSpacing(A.g, B.g), phaseOff: off, phi };
}

/** The turn (degrees) that puts gear `b`'s gap on the line from `a` where `a` has its tooth (and so on round). */
function phasedRot(A: { rot: number; g: GearSpec }, zb: number, phi: number): number {
  const p2 = 360 / zb;
  const f2 = frac(0.5 - phaseOn(A.rot, A.g.teeth, phi));
  return Math.round((((phi + 180 - f2 * p2) % 360) + 360) % 360 * 1e6) / 1e6;
}

/**
 * *Snap to mesh*: the driven gear `b` (never `a`) moved along the line of centres to the spacing the pair needs, its pin
 * with it, and turned so a tooth faces a gap. Refused where its pin cannot move (a reused hole) or has no room there.
 */
export function snapMesh(d: Design, a: string, b: string): boolean {
  const A = gearOnSupport(d, a), B = gearOnSupport(d, b), pb = pivotOf(d, b);
  if (!A || !B || !pb) return false;
  const dx = B.c.x - A.c.x, dy = B.c.y - A.c.y, L = Math.hypot(dx, dy);
  const u = L > 1e-6 ? { x: dx / L, y: dy / L } : { x: 1, y: 0 };
  const s = meshSpacing(A.g, B.g);
  const at = { x: A.c.x + u.x * s, y: A.c.y + u.y * s };
  if (boreFits(d, pb.fixed, at, boreDiameter(pb.pin, false), pb.bores.map((x) => x.detail)) !== null) return false;
  const pl = d.panels[b].place!;
  pl.rot = phasedRot(A, B.g.teeth, (Math.atan2(u.y, u.x) * 180) / Math.PI);
  return movePivot(d, pb.id, at);
}

/** Couple two meshing gears (one edit): the first drives, the second turns −z₁/z₂ as much. Returns its id, or null. */
export function linkGears(d: Design, a: string, b: string): string | null {
  const st = meshState(d, a, b);
  if (!st.ok) return null;
  const id = newId('k');
  (d.couplings ??= {})[id] = { id, kind: 'mesh', a: pivotOf(d, a)!.id, b: pivotOf(d, b)!.id, ratio: st.ratio };
  solve(d);
  return id;
}

/** Unlink two coupled motions: both keep turning, each on its own. */
export function unlinkCoupling(d: Design, id: string) {
  if (!d.couplings?.[id]) return;
  delete d.couplings[id];
  if (!Object.keys(d.couplings).length) delete d.couplings;
  solve(d);
}

export type MatchOffer = { ok: true; teeth: number; centre: P2; rot: number; spacing: number } | { ok: false; reason: 'notGear' | 'noPivot' | 'teeth' | 'noRoom' };

/**
 * Where *Add matching gear* would put the new gear: `speed` 1 (as many teeth) or 0.5 (twice as many: half as fast), on
 * the driving gear's support at the spacing the pair needs, in the first of eight directions where its pin has room,
 * its tips stay on the support and it lies clear of the other boards there; turned to mesh.
 */
export function matchOffer(d: Design, a: string, speed: 1 | 0.5): MatchOffer {
  const A = gearOnSupport(d, a), pa = pivotOf(d, a);
  if (!A) return { ok: false, reason: 'notGear' };
  if (!pa) return { ok: false, reason: 'noPivot' };
  const teeth = Math.round(A.g.teeth / speed);
  if (teeth > 120) return { ok: false, reason: 'teeth' };
  const g2: GearSpec = { ...A.g, teeth, at: { x: 0, y: 0 } };
  const s = meshSpacing(A.g, g2), ra = gearCircles(g2.module, teeth, g2.angle).ra;
  const S = pa.fixed, ring = sketchRing(d.panels[S]).map((e) => e.a);
  // the other boards on the support (their boxes there), the driving gear left out (the pair meshes)
  const others = hostedOn(d, S)
    .filter((id) => id !== a && d.panels[id]?.place?.pose === 'flat')
    .map((id) => sketchRing(d.panels[id]).map((e) => onHost(d, id, e.a)!))
    .map((pts) => [Math.min(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.y))]);
  for (const deg of [0, 90, 180, 270, 45, 135, 225, 315]) {
    const u = { x: Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180) };
    const c = { x: r6(A.c.x + u.x * s), y: r6(A.c.y + u.y * s) };
    if (boreFits(d, S, c, boreDiameter(pa.pin, false)) !== null) continue;
    const rim = Array.from({ length: 32 }, (_, i) => ({ x: c.x + ra * Math.cos((i * Math.PI) / 16), y: c.y + ra * Math.sin((i * Math.PI) / 16) }));
    if (!rim.every((q) => pointInPolygon(q, ring))) continue;
    if (others.some((b) => c.x + ra > b[0] && c.x - ra < b[2] && c.y + ra > b[1] && c.y - ra < b[3])) continue;
    return { ok: true, teeth, centre: c, rot: phasedRot(A, teeth, deg), spacing: s };
  }
  return { ok: false, reason: 'noRoom' };
}

/**
 * *Add matching gear* (one edit): the new gear board on the support, its pin through its centre (M1), and the mesh.
 * Returns the new gear's id, or null when the offer is refused.
 */
export function addMatchingGear(d: Design, a: string, speed: 1 | 0.5): string | null {
  const o = matchOffer(d, a, speed);
  const A = gearOnSupport(d, a), pa = pivotOf(d, a);
  if (!o.ok || !A || !pa) return null;
  const id = addGearOn(d, pa.fixed, d.panels[a].place!.face, o.centre, { ...A.g, teeth: o.teeth }, o.rot);
  if (!id) return null;
  const cand = pivotCandidate(d, id, d.panels[id].gear!.at);
  if (!cand.ok) return null;
  addPivot(d, cand);
  if (!linkGears(d, a, id)) return null;
  return id;
}

/**
 * A gear board lying flat on a support (its pitch centre at `centre`, the support's coordinates, turned `rot` degrees
 * about it), its sizes kept on it. No hole: its pin makes its own. Returns its id.
 */
export function addGearOn(d: Design, host: string, face: 1 | -1, centre: P2, g: Omit<GearSpec, 'at'>, rot = 0): string | null {
  const pts = gearOutline(g.module, g.teeth, g.angle, g.backlash).map((q) => ({ x: q.x + centre.x, y: q.y + centre.y }));
  const id = addPlacedOutline(d, host, face, { kind: 'poly', pts });
  if (!id) return null;
  const B = d.panels[id];
  const at = { x: r6(centre.x - B.place!.x), y: r6(centre.y - B.place!.y) };
  B.gear = { module: g.module, teeth: g.teeth, angle: g.angle, backlash: g.backlash, at };
  // turned about its centre: the board's corner moves so the centre stays
  const r = (rot * Math.PI) / 180;
  B.place!.rot = rot;
  B.place!.x = r6(centre.x - (Math.cos(r) * at.x - Math.sin(r) * at.y));
  B.place!.y = r6(centre.y - (Math.sin(r) * at.x + Math.cos(r) * at.y));
  solve(d);
  return id;
}

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
