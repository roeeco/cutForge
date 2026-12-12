// Motion validation checks (M1+):
// 1. Web & edge clearance around pivot/slot cuts (`val.motionWeb`).
// 2. Travel-adaptive 3D swept slab/polygon collision (`val.motionClash`) — never delegates to
//    `panelContacts` raw, since `contact.ts` skips flat host-child pairs and endpoints alone miss mid-turn crashes.
import polygonClipping from 'polygon-clipping';
import type { Design, P2, Panel, V3 } from './types';
import type { Issue } from './validate';
import { findEdge } from './edges';
import { matOf, minWeb, tOf } from './materials';
import { matDir, toWorld } from './frame';
import { constructionSet, netRoot } from './place';
import { SELF_BORE_PLAY, SPLIT_PIN_HOST_PLAY, SPLIT_PIN_ROTOR_PLAY, SPLIT_PIN_SHAFT_D } from './motion';
import { v3add, v3cross, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';
import { hull } from './seams';

function cutHalfSpan(d: Design, m: NonNullable<Design['motions']>[string], isAnchor: boolean): number {
  if (m.kind === 'spin') {
    if (m.fastener === 'self') {
      const t = Math.max(tOf(d, m.anchorId), tOf(d, m.moverId));
      return isAnchor ? t / 2 : (m.sharedShaft ? t : t * Math.SQRT2 + SELF_BORE_PLAY) / 2;
    }
    const shaft = m.shaftD ?? SPLIT_PIN_SHAFT_D;
    return (shaft + (isAnchor ? SPLIT_PIN_HOST_PLAY : SPLIT_PIN_ROTOR_PLAY)) / 2;
  }
  return Math.max(tOf(d, isAnchor ? m.anchorId : m.moverId), 2) / 2;
}

function panelPoly2D(p: Panel): P2[] {
  if (p.sketch.kind === 'poly' && p.sketch.pts.length >= 3) return p.sketch.pts;
  return [
    { x: 0, y: 0 },
    { x: p.w, y: 0 },
    { x: p.w, y: p.h },
    { x: 0, y: p.h },
  ];
}

function rotatePointAroundAxis(pt: V3, pivot: V3, axis: V3, rad: number): V3 {
  const v = v3sub(pt, pivot);
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const cross = v3cross(axis, v);
  const dot = v3dot(axis, v);
  return v3add(pivot, v3add(v3add(v3mul(v, c), v3mul(cross, s)), v3mul(axis, dot * (1 - c))));
}

function panelWorldVertices3D(d: Design, p: Panel): V3[] {
  const t = tOf(d, p.id);
  const pts2 = panelPoly2D(p);
  const out: V3[] = [];
  for (const q of pts2) {
    out.push(toWorld(p.frame, q.x, q.y, 0));
    out.push(toWorld(p.frame, q.x, q.y, t));
  }
  return out;
}

function riderSet(d: Design, anchorId: string, moverId: string): Set<string> {
  const start = netRoot(d, anchorId) === netRoot(d, moverId) ? moverId : netRoot(d, moverId);
  const set = new Set<string>([start]);
  const grown = Object.values(d.connections).filter((c) => c.grown);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of grown) {
      if (set.has(c.a.panelId) && !set.has(c.b.panelId)) {
        set.add(c.b.panelId);
        grew = true;
      }
    }
    for (const id of d.order) {
      const h = d.panels[id]?.place?.host;
      if (h && set.has(h) && !set.has(id)) {
        set.add(id);
        grew = true;
      }
    }
  }
  return set;
}

function polyArea(ring: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

function slabsOverlap(vertsA: V3[], other: Panel, otherPoly2: P2[], tOther: number): boolean {
  const ou = v3norm(other.frame.u);
  const ov = v3norm(other.frame.v);
  const on = v3norm(matDir(other.frame));

  let z0 = Infinity, z1 = -Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const proj2: P2[] = [];
  for (const w of vertsA) {
    const rel = v3sub(w, other.frame.o);
    const x = v3dot(rel, ou);
    const y = v3dot(rel, ov);
    const z = v3dot(rel, on);
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    proj2.push({ x, y });
  }

  // Must penetrate thickness slab beyond small flush tolerance
  if (Math.min(z1, tOther) - Math.max(z0, 0) <= 0.15) return false;
  if (Math.min(x1, other.w) - Math.max(x0, 0) <= 0.15) return false;
  if (Math.min(y1, other.h) - Math.max(y0, 0) <= 0.15) return false;

  const hullA = hull(proj2);
  if (hullA.length < 3) return false;
  const ringA: [number, number][] = hullA.map((q) => [q.x, q.y]);
  const ringB: [number, number][] = otherPoly2.map((q) => [q.x, q.y]);
  ringA.push(ringA[0]);
  ringB.push(ringB[0]);

  const inter = polygonClipping.intersection([ringA], [ringB]);
  let area = 0;
  for (const poly of inter) {
    if (poly[0]) area += polyArea(poly[0] as [number, number][]);
  }
  return area > 0.25;
}

/** Check edge webs and travel-adaptive swept collisions for all mechanical joints in `d`. */
export function motionIssues(d: Design): Issue[] {
  const out: Issue[] = [];
  const guides = constructionSet(d);

  for (const m of Object.values(d.motions ?? {})) {
    const A = d.panels[m.anchorId];
    const B = d.panels[m.moverId];
    if (!A || !B || guides.has(A.id) || guides.has(B.id)) continue;

    // 1. Web / margin check for pivot/slot cuts on anchor & mover
    if (m.kind === 'spin') {
      const checks: [Panel, P2, number][] = [
        [A, m.at, cutHalfSpan(d, m, true)],
        [B, m.moverAt ?? { x: B.w / 2, y: B.h / 2 }, cutHalfSpan(d, m, false)],
      ];
      for (const [p, pt, halfR] of checks) {
        const reqWeb = minWeb(matOf(d, p.id));
        const margin = halfR + reqWeb;
        if (pt.x < margin - 1e-4 || pt.y < margin - 1e-4 || pt.x > p.w - margin + 1e-4 || pt.y > p.h - margin + 1e-4) {
          out.push({ key: 'val.motionWeb', vars: { panel: p.name }, target: { kind: 'panel', id: p.id } });
        }
      }
    } else if (m.kind === 'swing' && m.style === 'knuckle') {
      const t = Math.max(tOf(d, A.id), tOf(d, B.id));
      const boreD = m.fastener === 'self' ? t * Math.SQRT2 + SELF_BORE_PLAY : (SPLIT_PIN_SHAFT_D + SPLIT_PIN_ROTOR_PLAY);
      const minBoardSpan = boreD + 2 * minWeb(matOf(d, B.id)) + 1;
      if (B.w < minBoardSpan - 1e-4 || B.h < minBoardSpan - 1e-4) {
        out.push({ key: 'val.motionWeb', vars: { panel: B.name }, target: { kind: 'panel', id: B.id } });
      }
    } else if (m.kind === 'pinSlot' || (m.kind === 'slide' && (m.style === 'slot' || m.style === 'tFoot'))) {
      const aNorm = Math.hypot(m.axis.x, m.axis.y) || 1;
      const ux = m.axis.x / aNorm;
      const uy = m.axis.y / aNorm;
      const halfSlotW = cutHalfSpan(d, m, true);
      const reqWeb = minWeb(matOf(d, A.id));
      const margin = halfSlotW + reqWeb;
      for (const endDist of m.travel) {
        const ex = m.origin.x + ux * endDist;
        const ey = m.origin.y + uy * endDist;
        if (ex < margin - 1e-4 || ey < margin - 1e-4 || ex > A.w - margin + 1e-4 || ey > A.h - margin + 1e-4) {
          out.push({ key: 'val.motionWeb', vars: { panel: A.name }, target: { kind: 'panel', id: A.id } });
          break;
        }
      }
    }

    // 2. Travel-adaptive swept obstacle check
    const riders = riderSet(d, A.id, B.id);
    let pivot: V3 = [0, 0, 0];
    let axis: V3 = v3norm(matDir(A.frame));
    if (m.kind === 'spin') {
      pivot = toWorld(A.frame, m.at.x, m.at.y, tOf(d, A.id));
    } else if (m.kind === 'swing') {
      const seg = m.edgeA ? findEdge(A, m.edgeA) : null;
      const segB = !seg && m.edgeB ? findEdge(B, m.edgeB) : null;
      const host = seg ? A : B;
      const useSeg = seg ?? segB;
      const z = seg ? tOf(d, A.id) : 0;
      pivot = useSeg ? toWorld(host.frame, useSeg.a.x, useSeg.a.y, z) : toWorld(B.frame, 0, 0, 0);
      const axisEnd = useSeg ? toWorld(host.frame, useSeg.b.x, useSeg.b.y, z) : pivot;
      axis = useSeg ? v3norm(seg ? v3sub(pivot, axisEnd) : v3sub(axisEnd, pivot)) : v3norm(B.frame.u);
    }
    const bVerts = panelWorldVertices3D(d, B);

    // Outer radius around pivot for travel-adaptive step resolution
    let outerR = 10;
    for (const v of bVerts) {
      const r = Math.hypot(v[0] - pivot[0], v[1] - pivot[1], v[2] - pivot[2]);
      if (r > outerR) outerR = r;
    }

    const others = d.order
      .map((id) => d.panels[id])
      .filter((p): p is Panel => !!p && !guides.has(p.id) && !riders.has(p.id) && p.id !== A.id && !p.mechHelper);

    if (m.kind === 'spin' || m.kind === 'swing') {
      const [lo, hi] = m.limits ?? (m.kind === 'spin' ? [0, 360] : [-105, 105]);
      const span = Math.abs(hi - lo);
      const stepDeg = Math.max(span / 72, Math.min(15, (5 / Math.max(10, outerR)) * (180 / Math.PI)));
      const nSteps = Math.max(4, Math.ceil(span / Math.max(1, stepDeg)));
      const hitPairs = new Set<string>();

      for (let i = 0; i <= nSteps; i++) {
        const deg = lo + ((hi - lo) * i) / nSteps;
        const rad = (deg * Math.PI) / 180;
        const posedVerts = bVerts.map((v) => rotatePointAroundAxis(v, pivot, axis, rad));
        for (const O of others) {
          if (hitPairs.has(O.id)) continue;
          if (slabsOverlap(posedVerts, O, panelPoly2D(O), tOf(d, O.id))) {
            hitPairs.add(O.id);
            out.push({
              key: 'val.motionClash',
              vars: { a: B.name, b: O.name, at: Math.round(deg) },
              target: { kind: 'panel', id: B.id },
              pair: [B.id, O.id],
            });
          }
        }
      }
    } else if (m.kind === 'slide' || m.kind === 'pinSlot') {
      const [lo, hi] = m.travel;
      const aNorm = Math.hypot(m.axis.x, m.axis.y) || 1;
      const ux = m.axis.x / aNorm;
      const uy = m.axis.y / aNorm;
      const span = Math.abs(hi - lo);
      const nSteps = Math.max(4, Math.min(40, Math.ceil(span / 5)));
      const hitPairs = new Set<string>();
      for (let i = 0; i <= nSteps; i++) {
        const dist = lo + ((hi - lo) * i) / nSteps;
        const dv: V3 = v3add(v3mul(A.frame.u, ux * dist), v3mul(A.frame.v, uy * dist));
        const posedVerts = bVerts.map((v) => v3add(v, dv));
        for (const O of others) {
          if (hitPairs.has(O.id)) continue;
          if (slabsOverlap(posedVerts, O, panelPoly2D(O), tOf(d, O.id))) {
            hitPairs.add(O.id);
            out.push({
              key: 'val.motionClash',
              vars: { a: B.name, b: O.name, at: Math.round(dist) },
              target: { kind: 'panel', id: B.id },
              pair: [B.id, O.id],
            });
          }
        }
      }
    }
  }
  return out;
}
