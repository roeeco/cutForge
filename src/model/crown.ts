// M6 (mech_and_optimise plan), experimental: a right-angle drive cut from sheet. A flat crown wheel (an annulus of
// radial tooth spaces cut through the board) turns on its pin; a pinion standing square to it, its axis along the
// wheel's radius, dips its teeth into the spaces. Engagement is not taken from the ratio: the actual material is
// sampled through a mesh cycle in sections across the pinion's thickness (`crownMesh`). Kept out of student choices
// until a pair is cut and turned by hand on the intended stock.
import type { P2 } from './types';
import { gearOutline } from './parts';

const TAU = Math.PI * 2;

export type PinionProfile = 'involute' | 'straight';

/** A crown wheel: `teeth` radial spaces of half-angle `half` (radians) from `rIn` to `rOut` on a disc `rDisc` across. */
export type CrownWheel = { module: number; teeth: number; half: number; rIn: number; rOut: number; rDisc: number; thick: number };
/** The perpendicular pinion: profile, module and teeth; `thick` its stock; for 'straight', `tooth` its teeth's width. */
export type CrownPinion = { profile: PinionProfile; module: number; teeth: number; thick: number; tooth?: number; backlash?: number; angle?: number };
/**
 * Where the pinion stands, in the wheel's frame: its mid-plane `reach` from the wheel's axis, its axis `height` above
 * the wheel's top face, `side` its offset off the radius (0 when its axis meets the wheel's), `phase` the pinion's turn
 * (degrees) off a tooth pointing straight down into a space under it.
 */
export type CrownPlace = { reach: number; height: number; side?: number; phase?: number };

export type CrownFailure =
  | { kind: 'blocked'; at: number; section: number }
  | { kind: 'loose'; at: number; play: number }
  | { kind: 'skip'; at: number }
  | { kind: 'tight'; at: number; play: number }
  | { kind: 'web'; mm: number }
  | { kind: 'rim'; mm: number }
  | { kind: 'band'; mm: number }
  | { kind: 'support'; mm: number }
  | { kind: 'shallow'; mm: number }
  | { kind: 'axes'; mm: number };

export type CrownReport = {
  ok: boolean;
  failures: CrownFailure[];
  /** Wheel degrees per pinion degree, in the local convention (pinion CCW seen from outside, wheel CCW from above). */
  ratio: number;
  /** The largest free play of the wheel at its pitch radius through the cycle (mm), and how deep the tips go. */
  play: number;
  /** The least backlash (both ways together, mm at the pitch radius) through the cycle: below `CROWN_PLAY` it binds. */
  least: number;
  depth: number;
};

/** The wheel's pitch radius: one space per pinion tooth at the pinion's circular pitch. */
export const crownPitchRadius = (w: Pick<CrownWheel, 'module' | 'teeth'>) => (w.module * w.teeth) / 2;

/** The pinion's outline, CCW about its centre, a tooth on +x. */
export function pinionOutline(p: CrownPinion): P2[] {
  if (p.profile === 'involute') return gearOutline(p.module, p.teeth, p.angle ?? 20, p.backlash ?? 0.2);
  // straight-sided teeth: parallel flanks `tooth` wide from the root circle to the tip circle (square ends)
  const m = p.module, r = (m * p.teeth) / 2, ra = r + m, rf = r - 1.25 * m;
  const w = p.tooth ?? (Math.PI * m) / 2 - 0.6;
  const pts: P2[] = [];
  for (let k = 0; k < p.teeth; k++) {
    const c = (k * TAU) / p.teeth, e = c + TAU / p.teeth;
    const hw = w / 2;
    const a0 = Math.asin(Math.min(1, hw / rf));
    // root arc to this tooth's flank
    const local: P2[] = [
      { x: Math.sqrt(rf * rf - hw * hw), y: -hw },
      { x: Math.sqrt(ra * ra - hw * hw), y: -hw },
      { x: Math.sqrt(ra * ra - hw * hw), y: hw },
      { x: Math.sqrt(rf * rf - hw * hw), y: hw },
    ];
    const cs = Math.cos(c), sn = Math.sin(c);
    for (const q of local) pts.push({ x: cs * q.x - sn * q.y, y: sn * q.x + cs * q.y });
    const steps = 4;
    for (let i = 1; i < steps; i++) {
      const a = c + a0 + ((e - a0 - (c + a0)) * i) / steps;
      pts.push({ x: rf * Math.cos(a), y: rf * Math.sin(a) });
    }
  }
  return pts;
}

/** The wheel's outline: the disc, and its spaces (holes) as polygons, CCW, a space centred on +x. */
export function crownOutline(w: CrownWheel, bore = 0): { outer: P2[]; holes: P2[][] } {
  const n = Math.max(48, w.teeth * 4);
  const outer = Array.from({ length: n }, (_, i) => ({ x: w.rDisc * Math.cos((i * TAU) / n), y: w.rDisc * Math.sin((i * TAU) / n) }));
  const holes: P2[][] = [];
  for (let k = 0; k < w.teeth; k++) {
    const c = (k * TAU) / w.teeth;
    const arc = (r: number, a: number, b: number, s: number) => Array.from({ length: s + 1 }, (_, i) => ({ x: r * Math.cos(a + ((b - a) * i) / s), y: r * Math.sin(a + ((b - a) * i) / s) }));
    holes.push([...arc(w.rIn, c - w.half, c + w.half, 2), ...arc(w.rOut, c + w.half, c - w.half, 3)]);
  }
  if (bore > 0) holes.push(Array.from({ length: 24 }, (_, i) => ({ x: (bore / 2) * Math.cos((-i * TAU) / 24), y: (bore / 2) * Math.sin((-i * TAU) / 24) })));
  return { outer, holes };
}

type Ring = [number, number][];
const ring = (pts: P2[]): Ring => [...pts.map((q) => [q.x, q.y] as [number, number]), [pts[0].x, pts[0].y]];
/**
 * The wheel's material in the plane `x = c` (the pinion's plane, across the radius `c` from the wheel's axis), turned by
 * `th` radians: rectangles in (y, z), z = 0 the wheel's top face, within |y| ≤ `span`.
 */
function wheelSection(w: CrownWheel, c: number, th: number, span: number): Ring[] {
  const holes: [number, number][] = [];
  const Y = c < w.rOut ? Math.sqrt(w.rOut * w.rOut - c * c) : 0;
  if (c >= w.rIn && Y > 0) {
    const pitch = TAU / w.teeth;
    const k0 = Math.floor((-Math.atan2(span, c) - th - w.half) / pitch) - 1, k1 = Math.ceil((Math.atan2(span, c) - th + w.half) / pitch) + 1;
    for (let k = k0; k <= k1; k++) {
      const phi = th + k * pitch;
      const a = c * Math.tan(phi - w.half), b = c * Math.tan(phi + w.half);
      const lo = Math.max(a, -Y), hi = Math.min(b, Y);
      if (hi > lo) holes.push([lo, hi]);
    }
  }
  holes.sort((p, q) => p[0] - q[0]);
  const out: Ring[] = [];
  let y = -span;
  for (const [lo, hi] of holes) {
    if (lo > y) out.push(rect(y, Math.min(lo, span)));
    y = Math.max(y, hi);
    if (y >= span) break;
  }
  if (y < span) out.push(rect(y, span));
  return out.filter((r) => r[1][0] > r[0][0] + 1e-9);
  function rect(a: number, b: number): Ring {
    return [[a, -w.thick], [b, -w.thick], [b, 0], [a, 0], [a, -w.thick]];
  }
}

/** The pinion's section (its outline in its own plane) at turn `al` radians, its centre `h` above the wheel's top face. */
function pinionSection(base: P2[], h: number, al: number, dy = 0): Ring {
  // its own +x (a tooth) points down at al = 0; positive al turns it CCW in (y, z)
  const a = al - Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a);
  return ring(base.map((q) => ({ x: dy + cs * q.x - sn * q.y, y: h + sn * q.x + cs * q.y })));
}

/**
 * The area of a (possibly concave) polygon inside an axis-aligned rectangle: Sutherland–Hodgman against the four sides
 * (any bridges it leaves along a side have no area), then the shoelace.
 */
function areaInRect(poly: Ring, x0: number, x1: number, y0: number, y1: number): number {
  let pts = poly.slice(0, -1);
  const sides: [(q: [number, number]) => number][] = [[(q) => q[0] - x0], [(q) => x1 - q[0]], [(q) => q[1] - y0], [(q) => y1 - q[1]]];
  for (const [f] of sides) {
    if (!pts.length) return 0;
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) {
        const k = fa / (fa - fb);
        out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
      }
    }
    pts = out;
  }
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s / 2);
}

function overlapAt(w: CrownWheel, pin: Ring, cs: number[], th: number, span: number): { area: number; section: number } {
  let worst = { area: 0, section: cs[0] };
  // only the part of the pinion down in the wheel's thickness can meet it
  const low = pin.filter((q) => q[1] < 0.5);
  if (!low.length) return worst;
  const lx = Math.min(...low.map((q) => q[0])) - 3, hx = Math.max(...low.map((q) => q[0])) + 3;
  for (const c of cs) {
    let a = 0;
    for (const r of wheelSection(w, c, th, span)) {
      const x0 = r[0][0], x1 = r[1][0];
      if (x1 <= lx || x0 >= hx) continue;
      a += areaInRect(pin, x0, x1, -w.thick, 0);
    }
    if (a > worst.area) worst = { area: a, section: c };
  }
  return worst;
}

/** The smallest web the wheel keeps: between two spaces at their inner end, and the rim outside them. */
export function crownWebs(w: CrownWheel): { web: number; rim: number } {
  return { web: w.rIn * (TAU / w.teeth - 2 * w.half), rim: w.rDisc - w.rOut };
}

const CLASH = 0.02;
/** The least backlash a sheet-cut pair runs with (mm at the pitch radius), as `MESH_PLAY` for spur gears. */
export const CROWN_PLAY = 0.3;

/**
 * Whether the pair engages, sampled on the actual material: wheel sections across the pinion's thickness (both faces
 * and its middle) against the pinion's outline, over `cycles` tooth pitches of the pinion in steps of `step` degrees.
 * At each step the wheel's free play both ways (at its pitch radius) shows loss of drive or skipping; the webs, the
 * radial band of the spaces, the tips' depth against the wheel's thickness (the support beneath) are checked too.
 */
export function crownMesh(w: CrownWheel, p: CrownPinion, pl: CrownPlace, o: { minWeb?: number; cycles?: number; step?: number; maxPlay?: number; minPlay?: number; first?: boolean; clashOnly?: boolean } = {}): CrownReport {
  const failures: CrownFailure[] = [];
  const R = crownPitchRadius(w), r = (p.module * p.teeth) / 2;
  const ratio = r / R; // wheel radians per pinion radian, in the section's convention
  const minWeb = o.minWeb ?? Math.max(1.5, 0.8 * w.thick);
  const webs = crownWebs(w);
  if (webs.web < minWeb) failures.push({ kind: 'web', mm: webs.web });
  if (webs.rim < minWeb) failures.push({ kind: 'rim', mm: webs.rim });
  if (Math.abs(pl.side ?? 0) > 1e-6) failures.push({ kind: 'axes', mm: Math.abs(pl.side!) });
  const base = pinionOutline(p);
  const tip = Math.max(...base.map((q) => Math.hypot(q.x, q.y)));
  const depth = tip - pl.height;
  if (depth > w.thick - 0.3) failures.push({ kind: 'support', mm: depth - w.thick });
  if (depth < p.module * 0.5) failures.push({ kind: 'shallow', mm: depth });
  const done = () => ({ ok: false, failures, ratio, play: 0, least: 0, depth });
  if (o.first && failures.length) return done();
  const lo = pl.reach - p.thick / 2, hi = pl.reach + p.thick / 2;
  if (lo < w.rIn + 0.5 || hi > w.rOut - 0.5) failures.push({ kind: 'band', mm: Math.min(lo - w.rIn, w.rOut - hi) });
  const cs = [lo, pl.reach, hi];
  const span = tip + 2;
  const pitchW = TAU / w.teeth;
  const step = ((o.step ?? 1) * Math.PI) / 180;
  const total = (o.cycles ?? 2) * (TAU / p.teeth);
  const ph = ((pl.phase ?? 0) * Math.PI) / 180;
  const maxPlay = o.maxPlay ?? 0.3 * Math.PI * w.module;
  const minPlay = o.minPlay ?? CROWN_PLAY;
  let play = 0, least = Infinity;
  let blocked = false;
  // both ways from rest: a reversal meets the other flanks
  for (let al = -total; al <= total + 1e-9; al += step) {
    const pin = pinionSection(base, pl.height, al + ph, pl.side ?? 0);
    const th = al * ratio;
    const hit = overlapAt(w, pin, cs, th, span);
    if (hit.area > CLASH) {
      if (!blocked) failures.push({ kind: 'blocked', at: (al * 180) / Math.PI, section: hit.section });
      blocked = true;
      if (o.first) return done();
      continue;
    }
    if (o.clashOnly) continue;
    // free play: how far the wheel turns either way before it meets the pinion (at most a pitch), found by a scan then
    // halving
    const free = (sgn: number) => {
      const n = 24, d = pitchW / n;
      let k = 1;
      while (k <= n && overlapAt(w, pin, cs, th + sgn * k * d, span).area <= CLASH) k++;
      if (k > n) return pitchW;
      let a = (k - 1) * d, b = k * d;
      for (let i = 0; i < 8; i++) {
        const mid = (a + b) / 2;
        if (overlapAt(w, pin, cs, th + sgn * mid, span).area <= CLASH) a = mid;
        else b = mid;
      }
      return a;
    };
    const f = free(1), b = free(-1);
    if (f >= pitchW - 1e-9 || b >= pitchW - 1e-9) {
      failures.push({ kind: 'skip', at: (al * 180) / Math.PI });
      break;
    }
    const pm = Math.max(f, b) * R, tot = (f + b) * R;
    if (pm > play) play = pm;
    if (tot < least) least = tot;
    if (o.first && failures.length) return done();
    if (pm > maxPlay && !failures.some((x) => x.kind === 'loose')) failures.push({ kind: 'loose', at: (al * 180) / Math.PI, play: pm });
    if (tot < minPlay && !failures.some((x) => x.kind === 'tight')) failures.push({ kind: 'tight', at: (al * 180) / Math.PI, play: tot });
  }
  return { ok: failures.length === 0, failures, ratio, play, least: Number.isFinite(least) ? least : 0, depth };
}

/**
 * A wheel and a placement for a pinion that pass `crownMesh` (remembered: the search samples many), searched from the narrowest spaces and the deepest
 * engagement outwards; null when none passes (the failures of the closest are then the caller's to report).
 */
const pairs = new Map<string, { wheel: CrownWheel; place: CrownPlace; report: CrownReport } | null>();
export function crownPair(p: CrownPinion, wheelTeeth: number, wheelThick: number, o: { minWeb?: number } = {}): { wheel: CrownWheel; place: CrownPlace; report: CrownReport } | null {
  const key = JSON.stringify([p, wheelTeeth, wheelThick, o]);
  if (!pairs.has(key)) pairs.set(key, findPair(p, wheelTeeth, wheelThick, o));
  const hit = pairs.get(key)!;
  return hit && structuredClone(hit);
}

function findPair(p: CrownPinion, wheelTeeth: number, wheelThick: number, o: { minWeb?: number }): { wheel: CrownWheel; place: CrownPlace; report: CrownReport } | null {
  const R = crownPitchRadius({ module: p.module, teeth: wheelTeeth });
  const minWeb = o.minWeb ?? Math.max(1.5, 0.8 * wheelThick);
  const rIn = R - p.thick / 2 - 1.5, rOut = R + p.thick / 2 + 1.5;
  const tip = Math.max(...pinionOutline(p).map((q) => Math.hypot(q.x, q.y)));
  const pitch = TAU / wheelTeeth;
  for (let frac = 0.5; frac <= 0.8 + 1e-9; frac += 0.025) {
    const half = (frac * pitch) / 2;
    const wheel: CrownWheel = { module: p.module, teeth: wheelTeeth, half, rIn, rOut, rDisc: rOut + minWeb + 0.5, thick: wheelThick };
    if (crownWebs(wheel).web < minWeb) break;
    for (let dep = Math.min(wheelThick - 0.4, p.module * 1.6); dep >= p.module * 0.5; dep -= 0.1) {
      const place: CrownPlace = { reach: R, height: tip - dep };
      if (!crownMesh(wheel, p, place, { minWeb, step: 3, first: true }).ok) continue;
      const report = crownMesh(wheel, p, place, { minWeb });
      if (report.ok) return { wheel, place, report };
    }
  }
  return null;
}
