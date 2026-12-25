// Motion validation checks (M1+):
// 1. Web & edge clearance around pivot/slot cuts (`val.motionWeb`).
// 2. Travel-adaptive 3D swept slab/polygon collision (`val.motionClash`) — never delegates to
//    `panelContacts` raw, since `contact.ts` skips flat host-child pairs and endpoints alone miss mid-turn crashes.
import polygonClipping from 'polygon-clipping';
import type { Design, P2, Panel, V3 } from './types';
import type { Issue } from './validate';
import { matOf, minWeb, tOf } from './materials';
import { matDir, toWorld } from './frame';
import { constructionSet } from './place';
import { borePlay, SPLIT_PIN_SHAFT_D } from './motion';
import { splitPinBores } from '../kinematics/fastener';
import { v3dot, v3len, v3norm, v3sub } from '../geom/v3';
import { ancestorMotions, motionDelta, motionGraph, motionTransforms } from './motionGraph';
import { resolveTrialValues } from './trialValues';
import { point, poseFrame } from '../kinematics/pose';
import { boundsOf, sweptOverlap, sweepInputs, type Bounds } from '../kinematics/sweep';
import { hull } from './seams';

function cutHalfSpan(d: Design, m: NonNullable<Design['motions']>[string], isAnchor: boolean): number {
  const mA = matOf(d, m.anchorId);
  if (m.kind === 'spin') {
    if (m.fastener === 'self') {
      const t = Math.max(tOf(d, m.anchorId), tOf(d, m.moverId));
      return isAnchor ? t / 2 : (m.sharedShaft ? t : t * Math.SQRT2 + borePlay(mA)) / 2;
    }
    const shaft = m.shaftD ?? SPLIT_PIN_SHAFT_D;
    const bores = splitPinBores(shaft, mA.runningClearance);
    return (isAnchor ? bores.host : bores.rotor) / 2;
  }
  return Math.max(tOf(d, isAnchor ? m.anchorId : m.moverId), 2) / 2;
}

export function panelPoly2D(p: Panel): P2[] {
  if (p.sketch.kind === 'poly' && p.sketch.pts.length >= 3) return p.sketch.pts;
  return [
    { x: 0, y: 0 },
    { x: p.w, y: 0 },
    { x: p.w, y: p.h },
    { x: 0, y: p.h },
  ];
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

    if (m.kind === 'slide' || m.kind === 'pinSlot') {
      const track = matOf(d, A.id), carriage = matOf(d, B.id);
      const shop = d.material;
      const helperStockDiffers = !!m.helperIds?.length && (shop.kind !== track.kind || Math.abs(shop.thickness - track.thickness) > 1e-6);
      if (track.kind !== carriage.kind || Math.abs(track.thickness - carriage.thickness) > 1e-6 || helperStockDiffers) {
        out.push({ key: 'val.motionStock', vars: { a: A.name, b: B.name }, target: { kind: 'panel', id: A.id }, pair: [A.id, B.id] });
      }
    }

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
      const mA = matOf(d, A.id);
      const boreD = m.fastener === 'self' ? t * Math.SQRT2 + borePlay(mA) : splitPinBores(SPLIT_PIN_SHAFT_D, mA.runningClearance).rotor;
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
  }

  const graph = motionGraph(d);
  if (!graph.ordered.length && !graph.issues.length) return out;
  const panels = d.order.map((id) => d.panels[id]).filter((p) => p && (!p.mechHelper || p.mechHelper.customized) && !guides.has(p.id));
  const vertices = new Map(panels.map((p) => [p.id, panelWorldVertices3D(d, p)]));
  const shapes = new Map(panels.map((p) => [p.id, panelPoly2D(p)]));
  const restBounds = boundsOf([...vertices.values()].flat());
  const radiusBound = v3len(v3sub(restBounds.max, restBounds.min)) + graph.ordered.reduce((n, { motion }) =>
    n + ('travel' in motion ? Math.max(...motion.travel.map(Math.abs)) : 0), 0);
  const groups = new Map(panels.map((p) => [p.id, graph.ordered.filter(({ riders }) => riders.includes(p.id)).map(({ motion }) => motion)]));
  const joints = new Set(Object.values(d.motions ?? {}).flatMap((m) => [m.anchorId + ':' + m.moverId, m.moverId + ':' + m.anchorId]));
  const hit = new Set<string>();
  const uncertain = new Map<string, Issue>();
  for (const { motion: driver } of graph.ordered) {
    const turning = driver.kind === 'spin' || driver.kind === 'swing';
    const [lo, hi] = turning ? driver.limits ?? (driver.kind === 'spin' ? [0, 360] : [-105, 105]) : driver.travel;
    const hostPresets: Record<string, number>[] = [{}];
    const seenPresets = new Set<string>(['{}']);
    for (const anc of ancestorMotions(d, driver.id)) {
      const ancTurning = anc.kind === 'spin' || anc.kind === 'swing';
      const [alo, ahi] = ancTurning ? anc.limits ?? (anc.kind === 'spin' ? [0, 360] : [-105, 105]) : anc.travel;
      const clampVal = (v: number) => Math.max(alo, Math.min(ahi, v));
      const cands = anc.kind === 'spin'
        ? [clampVal(90), clampVal(180)].filter((v) => Math.abs(v) > 1e-6)
        : [alo, ahi].filter((v) => Math.abs(v) > 1e-6);
      for (const v of cands.slice(0, 2)) {
        const preset = { [anc.id]: v };
        const key = JSON.stringify(preset);
        if (!seenPresets.has(key)) {
          seenPresets.add(key);
          hostPresets.push(preset);
        }
      }
    }
    const samples = sweepInputs(lo, hi, turning ? 8 : 4);
    for (const preset of hostPresets) {
      const states = new Map<number, ReturnType<typeof evaluate>>();
      function evaluate(q: number) {
        const values = resolveTrialValues(d, { ...preset, [driver.id]: q });
        const transforms = motionTransforms(d, values);
        const posed = new Map(panels.map((p) => {
          const transform = transforms.get(p.id);
          const points = transform ? vertices.get(p.id)!.map((v) => point(transform, v)) : vertices.get(p.id)!;
          const panel = transform ? { ...p, frame: poseFrame(p.frame, transform) } : p;
          return [p.id, { points, panel, bounds: boundsOf(points) }];
        }));
        return { values, posed };
      }
      function at(q: number) {
        let state = states.get(q);
        if (!state) { state = evaluate(q); states.set(q, state); }
        return state;
      }
      for (let i = 0; i < samples.length - 1; i++) {
        const start = samples[i], end = samples[i + 1];
        const s0 = at(start), s1 = at(end);
        const moving = new Set(graph.ordered.filter(({ motion }) => motion.id === driver.id || Math.abs(s0.values[motion.id] ?? 0) > 1e-6 || Math.abs(s1.values[motion.id] ?? 0) > 1e-6).map(({ motion }) => motion));
        for (const [aIndex, a] of panels.entries()) for (const b of panels.slice(aIndex + 1)) {
          const pair = [a.id, b.id].sort().join(':');
          if (hit.has(pair) || joints.has(a.id + ':' + b.id) || graph.parents.get(a.id) === b.id || graph.parents.get(b.id) === a.id) continue;
          const aMotions = groups.get(a.id)!, bMotions = groups.get(b.id)!;
          const participating = [...new Set([...aMotions, ...bMotions])].filter((m) => moving.has(m));
          if (participating.every((m) => aMotions.includes(m) && bMotions.includes(m))) continue;
          const bounds = (q: number, p: Panel) => at(q).posed.get(p.id)!.bounds;
          const pad = (a: number, b: number): Bounds['min'] => {
            const start = at(a), end = at(b);
            const axes: Bounds['min'] = [0, 0, 0];
            for (const m of participating) {
              const change = Math.abs(end.values[m.id] - start.values[m.id]);
              // If the piece also rotates, enclose the translation in every axis.
              if ('travel' in m && participating.every((m) => 'travel' in m)) {
                const dv = motionDelta(d, m, change).o;
                for (let i = 0; i < 3; i++) axes[i] += Math.abs(dv[i]);
              } else {
                const movement = 'travel' in m ? change : radiusBound * change * Math.PI / 180;
                for (let i = 0; i < 3; i++) axes[i] += movement;
              }
            }
            return axes;
          };
          const search = (from: number, to: number, depth: number): number | undefined => {
            if (!sweptOverlap(bounds(from, a), bounds(to, a), bounds(from, b), bounds(to, b), pad(from, to))) return undefined;
            const mid = (from + to) / 2;
            for (const q of [from, mid, to]) {
              const posed = at(q).posed;
              if (slabsOverlap(posed.get(a.id)!.points, posed.get(b.id)!.panel, shapes.get(b.id)!, tOf(d, b.id))) return q;
            }
            if (depth) return search(from, mid, depth - 1) ?? search(mid, to, depth - 1);
            uncertain.set(pair, { key: 'val.motionClearance', vars: { a: a.name, b: b.name }, target: { kind: 'panel', id: a.id }, pair: [a.id, b.id] });
            return undefined;
          };
          const q = search(start, end, 2);
          if (q === undefined) continue;
          hit.add(pair);
          uncertain.delete(pair);
          out.push({ key: 'val.motionClash', vars: { a: a.name, b: b.name, at: `${Math.round(q * 10) / 10}${turning ? '°' : ' mm'}` },
            target: { kind: 'panel', id: a.id }, pair: [a.id, b.id] });
        }
      }
    }
  }
  out.push(...uncertain.values());
  if (graph.issues.length || Object.values(d.couplings ?? {}).some((a, _, all) =>
    all.some((b) => b.id !== a.id && b.followerMotionId === a.followerMotionId))) {
    out.push({ key: 'val.motionGraph', vars: {}, target: { kind: 'none', id: '' } });
  }
  return out;
}
