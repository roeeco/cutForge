// The room the flaps that come in as a box closes leave inside it (PACXIO_PORT_PLAN.md §3 step 4): where those flaps
// lie (dust flaps under a lid, a tuck inside the front wall, a carton's end flaps), and how tall a divider standing on a
// base may be under them. Kept apart from the fold checks so that the Divider tool (ops.ts) can ask it.
import type { Design, Frame, P2 } from './types';
import { matDir, toWorld } from './frame';
import { v3dot, v3sub } from '../geom/v3';
import { tOf } from './materials';

/** A flap that comes in as the box closes, in the frame it lies in: `poly` in that frame's (u, v), `z0`..`z1` deep along its normal. */
export type ClosingFlap = { conn: string; owner: string; panel: string; poly: P2[]; z0: number; z1: number; kind: 'dust' | 'end'; i: number; frame: Frame };

/** How far a divider stays under a flap that comes in as the box closes (mm). */
export const DIVIDER_CLEAR = 0.5;

/** A point and a flap touching by less than this (mm) are apart. */
export const TOUCH = 0.05;

/** Every flap of a closure joint, and every end flap of a carton: what a divider must stay clear of. */
export function closingFlapFrames(d: Design): ClosingFlap[] {
  const out: ClosingFlap[] = [];
  for (const c of Object.values(d.connections)) {
    const g = c.geom;
    if (!g) continue;
    g.flaps3d.forEach((f, i) => {
      if (f.poly.length < 3 || (c.kind !== 'closure' && !f.endOf)) return;
      const frame = f.frame ?? d.panels[f.panelId]?.frame;
      if (!frame) return;
      const owner = f.owner ?? (f.endOf && g.adds.length === g.flaps3d.length ? g.adds[i].panelId : f.panelId);
      out.push({
        conn: c.id,
        owner,
        panel: f.planeOf ?? f.panelId,
        poly: f.poly,
        z0: Math.min(f.z0, f.z1),
        z1: Math.max(f.z0, f.z1),
        kind: f.endOf ? 'end' : 'dust',
        i,
        frame,
      });
    });
  }
  return out;
}

export function insidePoly(q: P2, poly: P2[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** A divider's line on its base (base-local): from `o` along `dir`, `t0`..`t1`. */
export type DividerLine = { o: P2; dir: P2; t0: number; t1: number };

/**
 * How high above its base's top face a divider standing along this line (`t` thick, centred on it) may reach before
 * a flap that comes in as the box closes is in its way: Infinity where none is. The flaps closing the base itself lie
 * under it, as it is meant to stand on them. A flap across its way up begins where the divider would meet it; one
 * along it (a tuck inside the wall it ends at), where the flap's lower edge is.
 */
export function flapCeiling(d: Design, baseId: string, line: DividerLine, t: number, side: 1 | -1 = 1, reach = 1000): number {
  const base = d.panels[baseId];
  if (!base) return Infinity;
  const flaps = closingFlapFrames(d).filter((f) => f.panel !== baseId);
  if (!flaps.length) return Infinity;
  const tb = tOf(d, baseId);
  const m0 = matDir(base.frame);
  const up: [number, number, number] = [m0[0] * side, m0[1] * side, m0[2] * side];
  const L = line.t1 - line.t0,
    n = Math.max(1, Math.ceil(L / 0.5));
  const across = { x: -line.dir.y, y: line.dir.x };
  const at = (s: number, k: number) =>
    toWorld(base.frame, line.o.x + line.dir.x * s + across.x * k, line.o.y + line.dir.y * s + across.y * k, side === 1 ? tb : 0);
  let ceil = Infinity;
  for (const f of flaps) {
    const nn = matDir(f.frame);
    const a = v3dot(up, nn);
    const du = { x: v3dot(up, f.frame.u), y: v3dot(up, f.frame.v) };
    const pts: [number, number, number][] = [];
    for (const k of [-t / 2, 0, t / 2]) {
      if (Math.abs(a) < 0.2) {
        // a flap along its way up: where the line crosses the middle of its slab (it may be thinner than the sampling)
        const A = v3dot(v3sub(at(0, k), f.frame.o), nn),
          B = v3dot(v3sub(at(1, k), f.frame.o), nn) - A;
        if (Math.abs(B) > 1e-6) {
          const s = ((f.z0 + f.z1) / 2 - A) / B;
          if (s >= line.t0 - 1e-6 && s <= line.t1 + 1e-6) pts.push(at(s, k));
          continue;
        }
      }
      for (let i = 0; i <= n; i++) pts.push(at(line.t0 + (L * i) / n, k));
    }
    for (const p of pts) {
      const w = v3sub(p, f.frame.o);
      const fz = v3dot(w, nn);
      const uv = { x: v3dot(w, f.frame.u), y: v3dot(w, f.frame.v) };
      if (Math.abs(a) >= 0.2) {
        // where its way up crosses the flap
        const ya = (f.z0 + TOUCH - fz) / a,
          yb = (f.z1 - TOUCH - fz) / a;
        const lo = Math.max(0, Math.min(ya, yb)),
          hi = Math.max(ya, yb);
        if (hi <= 0 || lo >= ceil) continue;
        const mid = (lo + hi) / 2;
        if (insidePoly({ x: uv.x + du.x * mid, y: uv.y + du.y * mid }, f.poly)) ceil = Math.min(ceil, lo);
      } else {
        if (fz < f.z0 - TOUCH || fz > f.z1 - TOUCH) continue;
        // in the flap's slab: the height its edge comes down to
        for (let y = 0; y < Math.min(reach, ceil); y += 0.5)
          if (insidePoly({ x: uv.x + du.x * y, y: uv.y + du.y * y }, f.poly)) {
            ceil = Math.min(ceil, y);
            break;
          }
      }
    }
  }
  return ceil;
}

/**
 * The height a divider along this line starts at: `h` (what the walls allow), or less, to stand under the flaps that
 * come in as the box closes (`flapCeiling`), unless that would leave less than `least`.
 */
export function underFlaps(d: Design, baseId: string, line: DividerLine, t: number, h: number, least: number): number {
  const room = flapCeiling(d, baseId, line, t, 1, h + 1);
  const fits = Math.floor(room - DIVIDER_CLEAR);
  return Number.isFinite(room) && fits < h && fits >= least ? fits : h;
}
