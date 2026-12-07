// The flaps that come in as a box closes (PACXIO_PORT_PLAN.md §3 step 4): where those flaps
// lie (dust flaps under a lid, a tuck inside the front wall, a carton's end flaps). A divider in their way gets a groove
// for them (`flapGrooves` in foldChecks.ts; until 6 December 2026 it was made lower). Kept apart from the fold checks.
import type { Design, Frame, P2 } from './types';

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
