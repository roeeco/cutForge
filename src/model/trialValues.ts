import type { Design, MotionSpec } from './types';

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
  const couplings = Object.values(d.couplings ?? {}).sort((a, b) => a.id.localeCompare(b.id));
  if (couplings.length) {
    // Breadth-first propagation from driven inputs with visited set to avoid loops
    const queue = Object.keys(trial).sort().filter((id) => !!motions[id]);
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
  const slides = Object.values(motions).filter((m): m is Extract<MotionSpec, { kind: 'slide' }> => m.kind === 'slide').sort((a, b) => a.id.localeCompare(b.id));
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
