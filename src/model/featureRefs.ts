// Feature references (mech_and_optimise plan, A0 item 1): a picked feature of a board, resolved on demand to a world
// origin, right-handed axes, the outward normal and its sizes. One resolver for every route; a reference that no
// longer resolves invalidates what uses it, and is never replaced by the nearest thing.
import type { Design, P2, V3 } from './types';
import type { FeatureRef } from './motionTypes';
import { matDir, toWorld } from './frame';
import { tOf } from './materials';
import { detailInstances } from './geometry';
import { isCurveKey, segLength, sketchRing, type EdgeSeg } from './edges';
import { pointInPolygon } from '../geom/vec';
import { v3add, v3cross, v3mul } from '../geom/v3';

export type ResolvedFeature = {
  kind: FeatureRef['kind'];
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
  /** An edge's length (mm). */
  length?: number;
};

/**
 * A straight sketch edge by key, or undefined when it is gone or curved (a curve has no single line). Edges are read
 * from the sketch (the board's own outline before shapes), so a hole cut near an edge does not rename it.
 */
export function edgeOf(d: Design, panelId: string, key: string): EdgeSeg | undefined {
  const p = d.panels[panelId];
  if (!p || isCurveKey(key)) return undefined;
  const e = sketchRing(p).find((x) => x.key === key);
  return e && segLength(e) > 1e-6 ? e : undefined;
}

/** The straight edges a board offers as features (its sketch's, curves left out). */
export function straightEdges(d: Design, panelId: string): EdgeSeg[] {
  const p = d.panels[panelId];
  if (!p) return [];
  const seen = new Set<string>();
  return sketchRing(p).filter((e) => !isCurveKey(e.key) && segLength(e) > 1e-6 && !seen.has(e.key) && (seen.add(e.key), true));
}

const edgeLocal = (e: EdgeSeg, f: number): P2 => ({ x: e.a.x + (e.b.x - e.a.x) * f, y: e.a.y + (e.b.y - e.a.y) * f });

/**
 * An edge feature's axes as coefficients of the board's (u, v, W) (W its material direction), worked out from the
 * outline alone: n out of the board across the edge, y out of the picked face, x = y × n (right-handed). These do not
 * depend on where the board is, so a frame solved from them is the same on every solve.
 */
export function edgeAxes(e: EdgeSeg, face: 1 | -1, side: 1 | -1): { x: V3; y: V3; n: V3 } {
  const L = segLength(e), dx = (e.b.x - e.a.x) / L, dy = (e.b.y - e.a.y) / L;
  // the material is on the left of a CCW edge: out is to the right
  const ox = dy, oy = -dx;
  // with W = side · (u × v): W × u = side · v and W × v = −side · u, so x = face · side · (−oy u + ox v)
  const fs = face * side;
  return { n: [ox, oy, 0], y: [0, 0, face], x: [-fs * oy, fs * ox, 0] };
}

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
  if (ref.kind === 'edge') {
    const e = edgeOf(d, ref.panel, ref.edge);
    if (!e || !Number.isFinite(ref.fraction) || ref.fraction < 0 || ref.fraction > 1) return null;
    const a = edgeAxes(e, ref.face, p.frame.side as 1 | -1);
    local = edgeLocal(e, ref.fraction);
    const W = matDir(p.frame);
    const w = (c: V3): V3 => v3add(v3add(v3mul(p.frame.u, c[0]), v3mul(p.frame.v, c[1])), v3mul(W, c[2]));
    return { kind: 'edge', origin: toWorld(p.frame, local.x, local.y, depth), x: w(a.x), y: w(a.y), n: w(a.n), local, depth, length: segLength(e) };
  }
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
  return { kind: ref.kind, origin: toWorld(p.frame, local.x, local.y, depth), x, y, n, local, depth, ...(diameter !== undefined ? { diameter } : {}) };
}

/** A feature's point in its board's own coordinates (no frame needed), or null when it does not resolve. */
export function featureLocal(d: Design, ref: FeatureRef): P2 | null {
  const p = d.panels[ref.panel];
  if (!p) return null;
  if (ref.kind === 'point') return { ...ref.at };
  if (ref.kind === 'face') return boardCentre(d, ref.panel);
  if (ref.kind === 'edge') {
    const e = edgeOf(d, ref.panel, ref.edge);
    return e ? edgeLocal(e, ref.fraction) : null;
  }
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
  // a gear's centre is its pitch centre (an odd count of teeth leaves its box off it)
  if (p.gear) return { ...p.gear.at };
  if (p.crown) return { ...p.crown.at };
  // a rack's middle is its body's (under the teeth), where pins can go
  if (p.rack) return { x: p.rack.at.x + (p.rack.teeth * Math.PI * p.rack.module) / 2, y: p.rack.at.y - 1.25 * p.rack.module - p.rack.body / 2 };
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
