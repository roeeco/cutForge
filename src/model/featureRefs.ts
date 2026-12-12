// Feature references (mech_and_optimise plan, A0 item 1): a picked feature of a board, resolved on demand to a world
// origin, right-handed axes, the outward normal and its sizes. One resolver for every route; a reference that no
// longer resolves invalidates what uses it, and is never replaced by the nearest thing.
import type { Design, P2, V3 } from './types';
import type { FeatureRef } from './motionTypes';
import { matDir, toWorld } from './frame';
import { tOf } from './materials';
import { detailInstances } from './geometry';
import { sketchRing } from './edges';
import { pointInPolygon } from '../geom/vec';
import { v3cross, v3mul } from '../geom/v3';

export type ResolvedFeature = {
  /** World point on the board's face. */
  origin: V3;
  /** In-plane unit axes and the outward normal (out of the picked face), right-handed: x × y = n. */
  x: V3;
  y: V3;
  n: V3;
  /** The point in the board's own coordinates. */
  local: P2;
  /** A hole's diameter (mm); absent for points and faces. */
  diameter?: number;
  /** Depth of the face (0: the board's plane, t: its material side). */
  depth: number;
};

/** The board's face at depth 0 (its plane, −1) or t (its material side, 1), and the direction out of it. */
function faceOf(d: Design, panelId: string, face: 1 | -1) {
  const p = d.panels[panelId];
  const out = v3mul(matDir(p.frame), face);
  return { depth: face === 1 ? tOf(d, panelId) : 0, out };
}

/**
 * The world placement of a feature, or null when it does not resolve (the board or the hole is gone, the hole is not
 * a circular cut, the point is off the board).
 */
export function resolveFeature(d: Design, ref: FeatureRef): ResolvedFeature | null {
  const p = d.panels[ref.panel];
  if (!p) return null;
  const { depth, out } = faceOf(d, ref.panel, ref.face);
  let local: P2, diameter: number | undefined;
  if (ref.kind === 'hole') {
    const dt = p.details.find((x) => x.id === ref.detail);
    // an engraved circle and a square hole are different features: only a circular cut is a hole
    if (!dt || dt.shape !== 'circle' || dt.op !== 'cut') return null;
    const inst = detailInstances(dt)[ref.instance];
    if (!inst) return null;
    local = { x: inst.cx, y: inst.cy };
    diameter = inst.w;
  } else if (ref.kind === 'point') {
    local = { x: ref.at.x, y: ref.at.y };
    // a point is a virtual target: whether a hole fits there is the bore's check, not the reference's
    if (![local.x, local.y].every(Number.isFinite)) return null;
  } else {
    local = boardCentre(d, ref.panel);
  }
  // right-handed about the outward normal: x along the board's u, y = n × x
  const n = out;
  const x = p.frame.u;
  const y = v3cross(n, x);
  return { origin: toWorld(p.frame, local.x, local.y, depth), x, y, n, local, depth, ...(diameter !== undefined ? { diameter } : {}) };
}

/** A feature's point in its board's own coordinates (no frame needed), or null when it does not resolve. */
export function featureLocal(d: Design, ref: FeatureRef): P2 | null {
  const p = d.panels[ref.panel];
  if (!p) return null;
  if (ref.kind === 'point') return { ...ref.at };
  if (ref.kind === 'face') return boardCentre(d, ref.panel);
  const dt = p.details.find((x) => x.id === ref.detail);
  if (!dt || dt.shape !== 'circle' || dt.op !== 'cut') return null;
  const inst = detailInstances(dt)[ref.instance];
  return inst ? { x: inst.cx, y: inst.cy } : null;
}

/**
 * A board's centre for a pin: a round board's own centre (circle, oval, stadium), else the middle of its outline's
 * box when that lies on the board, else the centroid of its outline.
 */
export function boardCentre(d: Design, panelId: string): P2 {
  const p = d.panels[panelId];
  const mid = { x: p.w / 2, y: p.h / 2 };
  if (p.sketch.kind === 'poly' && p.sketch.round) return mid;
  const ring = sketchRing(p).map((e) => e.a);
  if (pointInPolygon(mid, ring)) return mid;
  return areaCentroid(d, panelId);
}

/** The centroid of a board's outline (its sketch), or the middle of its box when it has no area. */
export function areaCentroid(d: Design, panelId: string): P2 {
  const p = d.panels[panelId];
  const mid = { x: p.w / 2, y: p.h / 2 };
  const ring = sketchRing(p).map((e) => e.a);
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const p0 = ring[i], p1 = ring[(i + 1) % ring.length], c = p0.x * p1.y - p1.x * p0.y;
    a += c;
    cx += (p0.x + p1.x) * c;
    cy += (p0.y + p1.y) * c;
  }
  return Math.abs(a) > 1e-9 ? { x: cx / (3 * a), y: cy / (3 * a) } : mid;
}

/** Are two resolved features coaxial: the same line through both points along their normals (within `tol` mm)? */
export function coaxial(a: ResolvedFeature, b: ResolvedFeature, tol = 0.01): boolean {
  const c = v3cross(a.n, b.n);
  if (Math.hypot(...c) > 1e-4) return false;
  const dx: V3 = [b.origin[0] - a.origin[0], b.origin[1] - a.origin[1], b.origin[2] - a.origin[2]];
  return Math.hypot(...v3cross(dx, a.n)) <= tol;
}
