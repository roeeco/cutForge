// Transient 3D trial posing (`Try it` motion scrubber, M1):
// Resolves motion limits and gear/rack/crown couplings, then composes rigid transforms `T(p) * R(axis, θ) * T(-p)`
// directly into `foldDisplay`'s transform map without mutating `Design`.
import * as THREE from 'three';
import type { Design, MotionSpec, V3 } from '../model/types';
import { findEdge } from '../model/edges';
import { matDir, toWorld } from '../model/frame';
import { tOf } from '../model/materials';
import { netRoot } from '../model/place';
import { v3norm, v3sub } from '../geom/v3';

export function clampMotionValue(m: MotionSpec, val: number): number {
  if (!Number.isFinite(val)) return 0;
  if (m.kind === 'spin') {
    if (m.limits) return Math.max(m.limits[0], Math.min(m.limits[1], val));
    return val;
  }
  if (m.kind === 'swing') {
    const [lo, hi] = m.limits ?? [-105, 105];
    return Math.max(lo, Math.min(hi, val));
  }
  const [lo, hi] = m.travel;
  return Math.max(lo, Math.min(hi, val));
}

/** Propagate user trial slider values across coupled motions (`follower = driver * ratio`). */
export function resolveTrialValues(d: Design, trial: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  const motions = d.motions ?? {};
  for (const [id, m] of Object.entries(motions)) {
    out[id] = id in trial ? clampMotionValue(m, trial[id]) : 0;
  }
  const couplings = Object.values(d.couplings ?? {});
  if (couplings.length) {
    // Breadth-first propagation from driven inputs with visited set to avoid loops
    const queue = Object.keys(trial).filter((id) => !!motions[id]);
    const visited = new Set<string>(queue);
    while (queue.length) {
      const driverId = queue.shift()!;
      for (const cp of couplings) {
        if (cp.driverMotionId !== driverId) continue;
        const follower = motions[cp.followerMotionId];
        if (!follower || visited.has(follower.id)) continue;
        const vDriver = out[driverId] ?? 0;
        const raw = vDriver * cp.ratio;
        const clamped = clampMotionValue(follower, raw);
        out[follower.id] = clamped;
        if (cp.kind === 'rackPinion' && Math.abs(clamped - raw) > 1e-6 && Math.abs(cp.ratio) > 1e-9) {
          out[driverId] = clampMotionValue(motions[driverId], clamped / cp.ratio);
        }
        visited.add(follower.id);
        queue.push(follower.id);
      }
    }
  }

  // Multi-marker non-crossing clamping along collinear rail tracks (M3)
  const slides = Object.values(motions).filter((m): m is Extract<MotionSpec, { kind: 'slide' }> => m.kind === 'slide');
  if (slides.length >= 2) {
    for (let i = 0; i < slides.length; i++) {
      const a = slides[i];
      const pa = d.panels[a.moverId];
      if (!pa) continue;
      const na = Math.hypot(a.axis.x, a.axis.y) || 1;
      const u = { x: a.axis.x / na, y: a.axis.y / na };
      const canonSign = u.x > 1e-6 || (Math.abs(u.x) <= 1e-6 && u.y >= 0) ? 1 : -1;
      const cu = { x: u.x * canonSign, y: u.y * canonSign };
      const perp = { x: -cu.y, y: cu.x };

      // Collect collinear markers on the same anchor & track strip
      const track: { m: Extract<MotionSpec, { kind: 'slide' }>; sign: number; s0: number; halfL: number }[] = [];
      for (const b of slides) {
        if (b.anchorId !== a.anchorId) continue;
        const pb = d.panels[b.moverId];
        if (!pb) continue;
        const nb = Math.hypot(b.axis.x, b.axis.y) || 1;
        const bu = { x: b.axis.x / nb, y: b.axis.y / nb };
        const dot = bu.x * cu.x + bu.y * cu.y;
        if (Math.abs(dot) < 0.99) continue;
        const latDiff = Math.abs((b.origin.x - a.origin.x) * perp.x + (b.origin.y - a.origin.y) * perp.y);
        const halfWa = (Math.abs(perp.x) * pa.w + Math.abs(perp.y) * pa.h) / 2;
        const halfWb = (Math.abs(perp.x) * pb.w + Math.abs(perp.y) * pb.h) / 2;
        if (latDiff >= halfWa + halfWb + 1) continue;
        track.push({
          m: b,
          sign: dot >= 0 ? 1 : -1,
          s0: b.origin.x * cu.x + b.origin.y * cu.y,
          halfL: (Math.abs(cu.x) * pb.w + Math.abs(cu.y) * pb.h) / 2,
        });
      }
      if (track.length < 2) continue;
      track.sort((x, y) => x.s0 - y.s0);

      for (let pass = 0; pass < track.length; pass++) {
        for (let k = 0; k < track.length - 1; k++) {
          const left = track[k];
          const right = track[k + 1];
          const minGap = left.halfL + right.halfL + 0.5;
          const posL = left.s0 + left.sign * out[left.m.id];
          const posR = right.s0 + right.sign * out[right.m.id];
          if (posL + minGap > posR + 1e-6) {
            const leftMoved = left.m.id in trial;
            const rightMoved = right.m.id in trial;
            if (leftMoved && !rightMoved) {
              const target = posR - minGap;
              out[left.m.id] = clampMotionValue(left.m, left.sign * (target - left.s0));
            } else if (rightMoved && !leftMoved) {
              const target = posL + minGap;
              out[right.m.id] = clampMotionValue(right.m, right.sign * (target - right.s0));
            } else {
              const target = posR - minGap;
              out[left.m.id] = clampMotionValue(left.m, left.sign * (target - left.s0));
            }
          }
        }
      }
    }
  }
  return out;
}

/** Collect every panel belonging to `moverId`'s rigid moving subtree + panels hosted on it. */
function riderGroup(d: Design, anchorId: string, moverId: string): string[] {
  const start = netRoot(d, anchorId) === netRoot(d, moverId) ? moverId : netRoot(d, moverId);
  const set = new Set<string>([start]);
  const grown = Object.values(d.connections).filter((c) => c.grown);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of grown) {
      if (set.has(c.a.panelId) && !set.has(c.b.panelId) && d.panels[c.b.panelId]) {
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
  return [...set];
}

function rotationAround(pivot: V3, axis: V3, rad: number): THREE.Matrix4 {
  const p = new THREE.Vector3(pivot[0], pivot[1], pivot[2]);
  const ax = new THREE.Vector3(axis[0], axis[1], axis[2]).normalize();
  const tPos = new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
  const rot = new THREE.Matrix4().makeRotationAxis(ax, rad);
  const tNeg = new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z);
  return tPos.multiply(rot).multiply(tNeg);
}

/** Boards currently engaged by an active non-zero motion trial (prevents box lids auto-opening over tests). */
export function trialBoards(d: Design, trial: Record<string, number>): string[] {
  const out = new Set<string>();
  for (const [id, m] of Object.entries(d.motions ?? {})) {
    if (Math.abs(trial[id] ?? 0) > 1e-6) {
      out.add(m.moverId);
      out.add(m.anchorId);
    }
  }
  return [...out];
}

/**
 * Apply transient mechanism poses directly onto `xf` matrices (non-destructive, zero `Design` mutation).
 */
export function applyMotionPose(d: Design, xf: Map<string, THREE.Matrix4>, trial: Record<string, number>): void {
  const values = resolveTrialValues(d, trial);
  for (const m of Object.values(d.motions ?? {})) {
    const val = values[m.id] ?? 0;
    if (Math.abs(val) < 1e-6) continue;
    const A = d.panels[m.anchorId];
    const B = d.panels[m.moverId];
    if (!A || !B) continue;

    let delta: THREE.Matrix4 | null = null;
    if (m.kind === 'spin') {
      const pivot = toWorld(A.frame, m.at.x, m.at.y, tOf(d, A.id));
      const axis = v3norm(matDir(A.frame));
      delta = rotationAround(pivot, axis, (val * Math.PI) / 180);
    } else if (m.kind === 'slide' || m.kind === 'pinSlot') {
      const aNorm = Math.hypot(m.axis.x, m.axis.y) || 1;
      const ux = (m.axis.x / aNorm) * val;
      const uy = (m.axis.y / aNorm) * val;
      const dx = A.frame.u[0] * ux + A.frame.v[0] * uy;
      const dy = A.frame.u[1] * ux + A.frame.v[1] * uy;
      const dz = A.frame.u[2] * ux + A.frame.v[2] * uy;
      delta = new THREE.Matrix4().makeTranslation(dx, dy, dz);
    } else if (m.kind === 'swing') {
      // Rest = 0 deg displacement; hinge axis along edgeA on anchor (at top z = t) or edgeB on mover (at contact z = 0)
      const seg = m.edgeA ? findEdge(A, m.edgeA) : null;
      const segB = !seg && m.edgeB ? findEdge(B, m.edgeB) : null;
      const host = seg ? A : B;
      const useSeg = seg ?? segB;
      const z = seg ? tOf(d, A.id) : 0;
      const pivot = useSeg
        ? toWorld(host.frame, useSeg.a.x, useSeg.a.y, z)
        : toWorld(B.frame, 0, 0, 0);
      const axisEnd = useSeg ? toWorld(host.frame, useSeg.b.x, useSeg.b.y, z) : pivot;
      const axis = useSeg
        ? v3norm(seg ? v3sub(pivot, axisEnd) : v3sub(axisEnd, pivot))
        : v3norm(B.frame.u);
      delta = rotationAround(pivot, axis, (val * Math.PI) / 180);
    }

    if (!delta) continue;
    const anchorXf = xf.get(A.id);
    const worldDelta = anchorXf ? anchorXf.clone().multiply(delta).multiply(anchorXf.clone().invert()) : delta;
    for (const rid of riderGroup(d, m.anchorId, m.moverId)) {
      const cur = xf.get(rid) ?? new THREE.Matrix4();
      xf.set(rid, worldDelta.clone().multiply(cur));
    }
  }
}
