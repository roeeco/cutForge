// The onion skin of a board's face view (the owner, 11 December 2026): where the other boards meet this one, so a
// hole that cannot go somewhere shows why (a divider stands there, a wall's end, the base). Each other board's slab
// is cut by this board's slab (its thickness, a little more each side), and the cut is drawn on the face as the
// outline around it. Pure: the face view (Plan2D) draws it.
import type { Design, V3 } from './types';
import type { Vec2 } from '../geom/types';
import { matDir, toLocal, toWorld } from './frame';
import { panelOutline } from './geometry';
import { tOf } from './materials';
import { v3dot, v3sub } from '../geom/v3';

export type Onion = { id: string; pts: Vec2[] };

/** How far either side of the board's slab another board still counts as meeting it (mm). */
const TOL = 0.6;

/** Keep the part of a polygon where `f` ≥ 0 (one Sutherland–Hodgman pass). */
function clip(poly: V3[], f: (p: V3) => number): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) {
      const k = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
    }
  }
  return out;
}

/** The convex hull of points (monotone chain), counter-clockwise. */
function hull(pts: Vec2[]): Vec2[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: Vec2[] = [], hi: Vec2[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop();
    lo.push(q);
  }
  for (const q of [...p].reverse()) {
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 1e-9) hi.pop();
    hi.push(q);
  }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

const area = (pts: Vec2[]) => Math.abs(pts.reduce((s, a, i) => s + a.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * a.y, 0)) / 2;

/** Where each other board meets this one, on this board's face (its local 2D), as an outline each. */
export function onionSkin(d: Design, panelId: string): Onion[] {
  const p = d.panels[panelId];
  if (!p) return [];
  const n = matDir(p.frame);
  const tp = tOf(d, panelId);
  const depth = (x: V3) => v3dot(v3sub(x, p.frame.o), n);
  const out: Onion[] = [];
  for (const id of d.order) {
    if (id === panelId) continue;
    const q = d.panels[id];
    if (!q) continue;
    // a board lying flat against this one (the same plane, or stacked) is not a wall across it
    if (Math.abs(v3dot(matDir(q.frame), n)) > 0.98) continue;
    const tq = tOf(d, id);
    const ring = panelOutline(q, {});
    if (ring.length < 3) continue;
    const at = (z: number) => ring.map((r) => toWorld(q.frame, r.x, r.y, z));
    const top = at(0), bottom = at(tq);
    // the slab's faces: its two sides, and a band along each edge of its outline
    const faces: V3[][] = [top, bottom, ...ring.map((_, i) => [top[i], top[(i + 1) % ring.length], bottom[(i + 1) % ring.length], bottom[i]])];
    const pts: Vec2[] = [];
    for (const f of faces) {
      const c = clip(clip(f, (x) => depth(x) + TOL), (x) => tp + TOL - depth(x));
      for (const x of c) pts.push(toLocal(p.frame, x));
    }
    if (pts.length < 3) continue;
    // on the board only (an edge that meets it from outside its outline is the board's own edge)
    const h = hull(pts).map((v) => ({ x: Math.min(p.w, Math.max(0, v.x)), y: Math.min(p.h, Math.max(0, v.y)) }));
    if (h.length >= 3 && area(h) > 0.5) out.push({ id, pts: h });
  }
  return out;
}
