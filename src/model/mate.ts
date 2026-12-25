// Feature-to-feature cross-board mating & persistent rigid alignment (M0):
// Computes feature frames (`hole`, `slot`, `edge`, `face`, `gear`), guards against same-net / cyclic mates,
// rigidly transforms the mover's entire folded net into alignment, and reconciles inside `solveOnce` + `autoConnect`.
import type { Design, Frame, MateMode, MateSpec, P2, Panel, V3 } from './types';
import type { FeatureRef } from './motionTypes';
import { findEdge, isCurveKey, panelEdges, segInward, segLength } from './edges';
import { matDir, toWorld } from './frame';
import { tOf } from './materials';
import { netRoot, placeFrame } from './place';
import { newId, solve } from './ops';
const pairKey = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);
import { v3add, v3clean, v3cross, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';

export type FeatureBasis = {
  panel: Panel;
  rootId: string;
  /** Center on material face (+matDir, z = t). */
  oTop: V3;
  /** Center on origin face (z = 0). */
  oBottom: V3;
  /** Unit primary tangent / edge direction in world space. */
  u: V3;
  /** Unit secondary / inward direction in world space (orthogonal to u and n). */
  v: V3;
  /** Unit surface / material normal in world space (`u × v === n`). */
  n: V3;
  localCenter: P2;
  /** For `edge` features: unit inward direction in panel plane. */
  inward?: V3;
};

function rotateInPlane(u: V3, v: V3, deg: number): V3 {
  if (Math.abs(deg) < 1e-9) return v3norm(u);
  const rad = (deg * Math.PI) / 180;
  return v3norm(v3add(v3mul(u, Math.cos(rad)), v3mul(v, Math.sin(rad))));
}

/** World orthonormal right-handed feature frame `(u, v, n)` and anchor/mover points for a feature reference. */
export function featureFrame(d: Design, ref: FeatureRef): FeatureBasis | null {
  const panel = d.panels[ref.panelId];
  if (!panel) return null;
  const rootId = netRoot(d, panel.id);
  const t = tOf(d, panel.id);
  const matN = v3norm(matDir(panel.frame));
  const pu = v3norm(panel.frame.u);
  const pv = v3norm(panel.frame.v);

  if (ref.kind === 'face') {
    const lx = ref.at?.x ?? panel.w / 2;
    const ly = ref.at?.y ?? panel.h / 2;
    const n = v3norm(v3mul(matN, ref.side));
    const u = pu;
    const v = v3norm(v3cross(n, u));
    const oTop = toWorld(panel.frame, lx, ly, ref.side === 1 ? t : 0);
    const oBottom = toWorld(panel.frame, lx, ly, ref.side === 1 ? 0 : t);
    return { panel, rootId, oTop, oBottom, u, v, n, localCenter: { x: lx, y: ly } };
  }

  if (ref.kind === 'hole' || ref.kind === 'slot') {
    const dt = panel.details.find((x) => x.id === ref.detailId);
    if (!dt) return null;
    const u = rotateInPlane(pu, pv, dt.rot ?? 0);
    const n = matN;
    const v = v3norm(v3cross(n, u));
    return {
      panel,
      rootId,
      oTop: toWorld(panel.frame, dt.cx, dt.cy, t),
      oBottom: toWorld(panel.frame, dt.cx, dt.cy, 0),
      u,
      v,
      n,
      localCenter: { x: dt.cx, y: dt.cy },
    };
  }

  if (ref.kind === 'gear') {
    const c = panel.part?.center ?? { x: panel.w / 2, y: panel.h / 2 };
    const u = pu;
    const n = matN;
    const v = v3norm(v3cross(n, u));
    return {
      panel,
      rootId,
      oTop: toWorld(panel.frame, c.x, c.y, t),
      oBottom: toWorld(panel.frame, c.x, c.y, 0),
      u,
      v,
      n,
      localCenter: c,
    };
  }

  // ref.kind === 'edge'
  const seg = findEdge(panel, ref.edge);
  if (!seg) return null;
  const mx = (seg.a.x + seg.b.x) / 2;
  const my = (seg.a.y + seg.b.y) / 2;
  const wa0 = toWorld(panel.frame, seg.a.x, seg.a.y, 0);
  const wb0 = toWorld(panel.frame, seg.b.x, seg.b.y, 0);
  const u = v3norm(v3sub(wb0, wa0));
  const inL = segInward(seg);
  const inward = v3norm(v3add(v3mul(pu, inL.x), v3mul(pv, inL.y)));
  const n = v3norm(v3cross(u, inward));
  return {
    panel,
    rootId,
    oTop: toWorld(panel.frame, mx, my, t),
    oBottom: toWorld(panel.frame, mx, my, 0),
    u,
    v: inward,
    n,
    localCenter: { x: mx, y: my },
    inward,
  };
}

/** Check whether two features can be mated (must exist, be in distinct folded nets, and form no dependency cycle). */
export function canMate(
  d: Design,
  anchor: FeatureRef,
  mover: FeatureRef,
): { ok: true } | { ok: false; reason: 'sameBoard' | 'sameNet' | 'missing' | 'cycle' } {
  const af = featureFrame(d, anchor);
  const mf = featureFrame(d, mover);
  if (!af || !mf) return { ok: false, reason: 'missing' };
  if (af.panel.id === mf.panel.id) return { ok: false, reason: 'sameBoard' };
  if (af.rootId === mf.rootId) return { ok: false, reason: 'sameNet' };

  // Walk anchor's dependencies (`mate` or `place.host`) via net roots to catch cycles
  const seen = new Set<string>([mf.rootId]);
  let curRoot: string | null = af.rootId;
  for (let i = 0; i < 200 && curRoot; i++) {
    if (seen.has(curRoot)) return { ok: false, reason: 'cycle' };
    seen.add(curRoot);
    const rp = d.panels[curRoot];
    if (!rp) break;
    if (rp.mate && d.panels[rp.mate.anchor.panelId]) {
      curRoot = netRoot(d, rp.mate.anchor.panelId);
    } else if (rp.place?.host && d.panels[rp.place.host]) {
      curRoot = netRoot(d, rp.place.host);
    } else {
      curRoot = null;
    }
  }
  return { ok: true };
}

/** A board and everything grown on it, on and on. */
export function subtreePanels(d: Design, rootId: string): string[] {
  const out = [rootId];
  const seen = new Set(out);
  const conns = Object.values(d.connections).filter((c) => c.grown);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of conns) {
      if (seen.has(c.a.panelId) && !seen.has(c.b.panelId) && d.panels[c.b.panelId]) {
        seen.add(c.b.panelId);
        out.push(c.b.panelId);
        grew = true;
      }
    }
  }
  return out;
}

function transformNet(d: Design, rootId: string, pMover: V3, mU: V3, mV: V3, mN: V3, pTarget: V3, tU: V3, tV: V3, tN: V3) {
  const rot = (x: V3): V3 =>
    v3clean(v3add(v3add(v3mul(tU, v3dot(x, mU)), v3mul(tV, v3dot(x, mV))), v3mul(tN, v3dot(x, mN))));
  const ids = subtreePanels(d, rootId);
  const netSet = new Set(ids);
  for (const id of ids) {
    const p = d.panels[id];
    if (!p) continue;
    const f: Frame = p.frame;
    p.frame = {
      o: v3clean(v3add(pTarget, rot(v3sub(f.o, pMover)))),
      u: v3norm(rot(f.u)),
      v: v3norm(rot(f.v)),
      side: f.side,
    };
  }
  // Keep panels placed on any board inside this net synced
  const placedOnNet = d.order.filter((id) => d.panels[id]?.place?.host && netSet.has(d.panels[id].place!.host!));
  for (const pid of placedOnNet) {
    const p = d.panels[pid];
    const pf = p?.place && placeFrame(d, p.place, p);
    if (pf) p.frame = pf;
  }
}

/** Rigidly align `mover`'s entire folded net to `mate.anchor` in world space. */
export function applyMatePose(d: Design, mate: MateSpec): boolean {
  const af = featureFrame(d, mate.anchor);
  const mf = featureFrame(d, mate.mover);
  if (!af || !mf || af.rootId === mf.rootId) return false;

  const root = d.panels[mf.rootId];
  if (!root) return false;
  if (root.place) delete root.place;

  const flip = !!mate.flip;
  const gap = mate.gapMm ?? 0;

  if (mate.mover.kind === 'edge' && mate.anchor.kind === 'edge') {
    const ang = ((mate.angleDeg ?? 90) * Math.PI) / 180;
    const matNA = v3norm(matDir(af.panel.frame));
    const nSide = flip ? v3mul(matNA, -1) : matNA;
    // Meeting edges of two CCW boards run in opposite directions along the shared seam,
    // so uT = -af.u puts both boards right-side-up (nT === +matNA) when coplanar at 0 deg.
    const uT = v3mul(af.u, -1);
    const inA = af.inward!;
    const vT = v3norm(v3add(v3mul(inA, -Math.cos(ang)), v3mul(nSide, Math.sin(ang))));
    const nT = v3norm(v3cross(uT, vT));
    const flatCoplanar = Math.abs(ang) < 1e-4;
    const seamOrigin = flatCoplanar ? (flip ? af.oTop : af.oBottom) : (flip ? af.oBottom : af.oTop);
    const pTarget = v3add(seamOrigin, v3mul(vT, gap));
    transformNet(d, mf.rootId, mf.oBottom, mf.u, mf.v, mf.n, pTarget, uT, vT, nT);
    return true;
  }

  if (mate.mover.kind === 'edge' && mate.anchor.kind === 'face') {
    const ang = ((mate.angleDeg ?? 90) * Math.PI) / 180;
    const matNA = v3norm(matDir(af.panel.frame));
    const nFace = v3norm(v3mul(matNA, (mate.anchor.side * (flip ? -1 : 1)) as 1 | -1));
    const uT = af.u;
    const vInPlane = v3norm(v3cross(nFace, uT));
    const vT = v3norm(v3add(v3mul(vInPlane, Math.cos(ang)), v3mul(nFace, Math.sin(ang))));
    const nT = v3norm(v3cross(uT, vT));
    const pTarget = v3add(af.oTop, v3mul(nFace, gap));
    transformNet(d, mf.rootId, mf.oBottom, mf.u, mf.v, mf.n, pTarget, uT, vT, nT);
    return true;
  }

  // Planar / coaxial alignment (`hole`, `slot`, `face`, `gear`)
  const nSign = flip ? -1 : 1;
  const matNA = v3norm(matDir(af.panel.frame));
  const nT = mate.anchor.kind === 'face' ? v3norm(v3mul(af.n, nSign)) : v3norm(v3mul(matNA, nSign));
  const anchorPlaneV = v3norm(v3cross(nT, af.u));
  const uT = rotateInPlane(af.u, anchorPlaneV, mate.angleDeg ?? 0);
  const vT = v3norm(v3cross(nT, uT));

  const pBase =
    mate.anchor.kind === 'face'
      ? af.oTop
      : flip
        ? af.oBottom
        : af.oTop;
  const pTarget = v3add(pBase, v3mul(nT, gap));
  const pMover = mf.oBottom;
  transformNet(d, mf.rootId, pMover, mf.u, mf.v, mf.n, pTarget, uT, vT, nT);
  return true;
}

/** Reconcile all persistent `Panel.mate` constraints inside `solveOnce` without invoking recursive `solve`. */
export function reconcileMates(d: Design): void {
  const matedRoots = d.order.filter((id) => !!d.panels[id]?.mate);
  if (!matedRoots.length) return;
  const remaining = new Set(matedRoots);
  const done = new Set<string>(d.order.filter((id) => !remaining.has(id)));
  let progress = true;
  while (remaining.size > 0 && progress) {
    progress = false;
    for (const id of [...remaining]) {
      const p = d.panels[id];
      const mate = p?.mate;
      if (!mate) {
        remaining.delete(id);
        continue;
      }
      const anchorRoot = d.panels[mate.anchor.panelId] ? netRoot(d, mate.anchor.panelId) : null;
      if (anchorRoot && remaining.has(anchorRoot)) continue;
      applyMatePose(d, mate);
      remaining.delete(id);
      done.add(id);
      progress = true;
    }
  }
}

/** Attach or update a persistent mate aligning `mover` to `anchor`, solving immediately. */
export function matePanels(
  d: Design,
  anchor: FeatureRef,
  mover: FeatureRef,
  opts?: Partial<Pick<MateSpec, 'mode' | 'flip' | 'angleDeg' | 'gapMm' | 'motionId'>>,
): MateSpec | null {
  const check = canMate(d, anchor, mover);
  if (!check.ok) return null;
  const moverRoot = netRoot(d, mover.panelId);
  const rootPanel = d.panels[moverRoot];
  if (!rootPanel) return null;
  const mode: MateMode = opts?.mode ?? 'fixed';
  const mate: MateSpec = {
    id: rootPanel.mate?.id ?? newId('mt'),
    anchor,
    mover,
    mode,
    ...(opts?.flip !== undefined ? { flip: opts.flip } : {}),
    ...(opts?.angleDeg !== undefined ? { angleDeg: opts.angleDeg } : {}),
    ...(opts?.gapMm !== undefined ? { gapMm: opts.gapMm } : {}),
    ...(opts?.motionId !== undefined ? { motionId: opts.motionId } : {}),
  };
  rootPanel.mate = mate;
  solve(d);
  return mate;
}

/** Remove the persistent mate from `panelId`'s net root, preserving its current 3D pose. */
export function unmatePanel(d: Design, panelId: string): void {
  const rootId = netRoot(d, panelId);
  const p = d.panels[rootId];
  if (!p?.mate) return;
  delete p.mate;
  solve(d);
}

/** Panel pairs (`pairKey(a, b)`) separated by an active motion or motion-mode mate so `autoConnect` never glues them shut. */
export function motionBoundaryPairs(d: Design): Set<string> {
  const pairs = new Set<string>();
  for (const m of Object.values(d.motions ?? {})) {
    pairs.add(pairKey(m.anchorId, m.moverId));
    for (const hid of m.helperIds ?? []) pairs.add(pairKey(m.moverId, hid));
  }
  for (const id of d.order) {
    const mt = d.panels[id]?.mate;
    if (mt && mt.mode === 'motion') pairs.add(pairKey(mt.anchor.panelId, mt.mover.panelId));
  }
  return pairs;
}

/** Stable identifier string for a feature reference in 3D pickers. */
export function featureKey(ref: FeatureRef): string {
  if (ref.kind === 'edge') return `${ref.panelId}:edge:${ref.edge}`;
  if (ref.kind === 'hole' || ref.kind === 'slot') return `${ref.panelId}:${ref.kind}:${ref.detailId}`;
  if (ref.kind === 'gear') return `${ref.panelId}:gear`;
  return `${ref.panelId}:face:${ref.side}`;
}

/** Enumerate all clickable structural features (center, cut holes/slots, straight edges) on `panelId`. */
export function boardFeatures(d: Design, panelId: string, side: 1 | -1 = 1): FeatureRef[] {
  const p = d.panels[panelId];
  if (!p) return [];
  const out: FeatureRef[] = [{ kind: 'face', panelId, side, at: { x: Math.round((p.w / 2) * 100) / 100, y: Math.round((p.h / 2) * 100) / 100 } }];
  for (const dt of p.details) {
    if (dt.op !== 'cut' || dt.id.startsWith('mot:')) continue;
    if (dt.shape === 'circle' || dt.shape === 'rect') out.push({ kind: 'hole', panelId, detailId: dt.id });
    else if (dt.shape === 'roundrect') out.push({ kind: 'slot', panelId, detailId: dt.id });
  }
  for (const seg of panelEdges(p)) {
    if (!isCurveKey(seg.key) && segLength(seg) >= 4) {
      out.push({ kind: 'edge', panelId, edge: seg.key });
    }
  }
  return out;
}

/**
 * Resolve the closest feature under local coordinates `at` with smart snapping:
 * cut hole/slot -> board center -> straight edge -> vertical/horizontal centerlines -> exact surface point.
 */
export function featureAt(
  d: Design,
  panelId: string,
  side: 1 | -1,
  at: P2,
): { ref: FeatureRef; snap: 'hole' | 'center' | 'centerX' | 'centerY' | 'edge' | 'point' } {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const p = d.panels[panelId];
  if (!p) return { ref: { kind: 'face', panelId, side, at }, snap: 'point' };

  for (const dt of p.details) {
    if (dt.op !== 'cut' || dt.id.startsWith('mot:')) continue;
    const hitR = Math.max(dt.w, dt.h) / 2 + 3;
    if (Math.hypot(dt.cx - at.x, dt.cy - at.y) <= hitR) {
      return {
        ref: { kind: dt.shape === 'roundrect' ? 'slot' : 'hole', panelId, detailId: dt.id },
        snap: 'hole',
      };
    }
  }

  const cx = p.w / 2;
  const cy = p.h / 2;
  if (Math.hypot(cx - at.x, cy - at.y) <= 4.5) {
    return { ref: { kind: 'face', panelId, side, at: { x: round2(cx), y: round2(cy) } }, snap: 'center' };
  }

  let bestEdge: { key: string; dist: number } | null = null;
  for (const seg of panelEdges(p)) {
    if (isCurveKey(seg.key)) continue;
    const L = segLength(seg);
    if (L < 4) continue;
    const dx = (seg.b.x - seg.a.x) / L;
    const dy = (seg.b.y - seg.a.y) / L;
    const along = (at.x - seg.a.x) * dx + (at.y - seg.a.y) * dy;
    if (along < -4 || along > L + 4) continue;
    const dist = Math.abs((at.x - seg.a.x) * dy - (at.y - seg.a.y) * dx);
    if (dist <= 5 && (!bestEdge || dist < bestEdge.dist)) {
      bestEdge = { key: seg.key, dist };
    }
  }
  if (bestEdge) {
    return { ref: { kind: 'edge', panelId, edge: bestEdge.key }, snap: 'edge' };
  }

  const xClamped = Math.max(0, Math.min(p.w, at.x));
  const yClamped = Math.max(0, Math.min(p.h, at.y));
  const nearX = Math.abs(xClamped - cx) <= 4.5;
  const nearY = Math.abs(yClamped - cy) <= 4.5;
  const sx = round2(nearX ? cx : xClamped);
  const sy = round2(nearY ? cy : yClamped);
  const snap = nearX && nearY ? 'center' : nearX ? 'centerX' : nearY ? 'centerY' : 'point';
  return { ref: { kind: 'face', panelId, side, at: { x: sx, y: sy } }, snap };
}

/**
 * Compute target pose frames for previewing a mate on the 3D stage without mutating `d`.
 * Returns the map of moved panel IDs to their preview `Frame`s, or `null` if invalid.
 */
export function previewMateFrames(d: Design, mate: MateSpec): Map<string, Frame> | null {
  const af = featureFrame(d, mate.anchor);
  const mf = featureFrame(d, mate.mover);
  if (!af || !mf || af.rootId === mf.rootId) return null;

  const flip = !!mate.flip;
  const gap = mate.gapMm ?? 0;

  let pMover = mf.oBottom;
  let pTarget: V3;
  let uT: V3;
  let vT: V3;
  let nT: V3;

  if (mate.mover.kind === 'edge' && mate.anchor.kind === 'edge') {
    const ang = ((mate.angleDeg ?? 90) * Math.PI) / 180;
    const matNA = v3norm(matDir(af.panel.frame));
    const nSide = flip ? v3mul(matNA, -1) : matNA;
    uT = v3mul(af.u, -1);
    const inA = af.inward!;
    vT = v3norm(v3add(v3mul(inA, -Math.cos(ang)), v3mul(nSide, Math.sin(ang))));
    nT = v3norm(v3cross(uT, vT));
    const flatCoplanar = Math.abs(ang) < 1e-4;
    const seamOrigin = flatCoplanar ? (flip ? af.oTop : af.oBottom) : (flip ? af.oBottom : af.oTop);
    pTarget = v3add(seamOrigin, v3mul(vT, gap));
  } else if (mate.mover.kind === 'edge' && mate.anchor.kind === 'face') {
    const ang = ((mate.angleDeg ?? 90) * Math.PI) / 180;
    const matNA = v3norm(matDir(af.panel.frame));
    const nFace = v3norm(v3mul(matNA, (mate.anchor.side * (flip ? -1 : 1)) as 1 | -1));
    uT = af.u;
    const vInPlane = v3norm(v3cross(nFace, uT));
    vT = v3norm(v3add(v3mul(vInPlane, Math.cos(ang)), v3mul(nFace, Math.sin(ang))));
    nT = v3norm(v3cross(uT, vT));
    pTarget = v3add(af.oTop, v3mul(nFace, gap));
  } else {
    const nSign = flip ? -1 : 1;
    const matNA = v3norm(matDir(af.panel.frame));
    nT = mate.anchor.kind === 'face' ? v3norm(v3mul(af.n, nSign)) : v3norm(v3mul(matNA, nSign));
    const anchorPlaneV = v3norm(v3cross(nT, af.u));
    uT = rotateInPlane(af.u, anchorPlaneV, mate.angleDeg ?? 0);
    vT = v3norm(v3cross(nT, uT));
    const pBase = mate.anchor.kind === 'face' ? af.oTop : flip ? af.oBottom : af.oTop;
    pTarget = v3add(pBase, v3mul(nT, gap));
    pMover = mf.oBottom;
  }

  const rot = (x: V3): V3 =>
    v3clean(v3add(v3add(v3mul(uT, v3dot(x, mf.u)), v3mul(vT, v3dot(x, mf.v))), v3mul(nT, v3dot(x, mf.n))));
  const out = new Map<string, Frame>();
  const ids = subtreePanels(d, mf.rootId);
  const netSet = new Set(ids);
  for (const id of ids) {
    const p = d.panels[id];
    if (!p) continue;
    const f = p.frame;
    out.set(id, {
      o: v3clean(v3add(pTarget, rot(v3sub(f.o, pMover)))),
      u: v3norm(rot(f.u)),
      v: v3norm(rot(f.v)),
      side: f.side,
    });
  }
  // Include boards placed on the moving net by transforming their existing frames linearly
  for (const pid of d.order) {
    const p = d.panels[pid];
    if (!p?.place?.host || !netSet.has(p.place.host) || out.has(pid)) continue;
    const f = p.frame;
    out.set(pid, {
      o: v3clean(v3add(pTarget, rot(v3sub(f.o, pMover)))),
      u: v3norm(rot(f.u)),
      v: v3norm(rot(f.v)),
      side: f.side,
    });
  }
  return out;
}
