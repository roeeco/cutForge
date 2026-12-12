// A board swinging on an edge (mech_and_optimise plan M2, *Third*: a straight-edge construction, not a box's lid).
// Two boards mated edge to edge (A1) get one or two hinges along their shared line. The hinge line A runs parallel to
// the mated edges, h = R + a swing's clearance off both picked faces (R: a knuckle's radius round its pin hole), so
// a board turning about A never enters the circle of radius h round it, and every knuckle part beyond its own board
// stays inside that circle: from the rest pose the moving board opens towards the picked faces until it lies on the
// fixed board, 2h above it, clear of every knuckle. A laser cuts holes square to the board, so the pin can only pass
// through boards standing square to the line: the knuckles are boards of their own (as the pin-hinged lid's,
// src/model/pinHinge.ts), three to a hinge (the fixed board's at both ends, the moving board's between, a play
// apart), on one classroom split pin (the only bought part a new mechanism may use: src/model/mechanismFit.ts).
// Each knuckle stands on its board's picked face, a leaf along it, and is joined to it by the joint the seam finder
// offers there. Every number is a starting value for a test cut.
import type { Design, Frame, P2, V3 } from './types';
import type { Fastener, Knuckle, MateSpec, Motion, Swing } from './motionTypes';
import { resolveFeature, type ResolvedFeature } from './featureRefs';
import { movingRefOf } from './mateFrame';
import { matOf, minWeb, tOf } from './materials';
import { reachFrom } from './edges';
import { SPLIT_PIN, SPLIT_PIN_LEGS, splitPin, type FastenerPlan } from './mechanismFit';
import { boreDiameter } from './motion';
import { v3add, v3cross, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';

/** Knuckles to a hinge: the fixed board's at both ends, the moving board's between. */
export const HINGE_KNUCKLES = 3;
/** The play between neighbouring knuckles along the pin (mm). */
export const HINGE_PLAY = 0.5;
/** How far a moving part stays from a fixed one as the board swings (mm). */
export const HINGE_SWING = 0.5;
/** Split pin lengths a classroom supply has (mm): the shortest that passes the stack and folds its legs is used. */
export const SPLIT_PIN_LENGTHS = [12, 16, 20, 25, 32] as const;

export type HingeRefusal = 'notEdges' | 'gap' | 'angle' | 'room' | 'leaf' | 'pinShort' | 'unresolved';

/** The split pin a hinge takes: through two fixed knuckles, one moving one and the plays between them. */
export function hingeFastener(tFixed: number, tMoving: number, diameter: number = SPLIT_PIN.diameter): FastenerPlan {
  const stack = 2 * tFixed + tMoving + (HINGE_KNUCKLES - 1) * HINGE_PLAY;
  const d = Math.max(SPLIT_PIN.min, Math.min(SPLIT_PIN.max, diameter));
  const length = SPLIT_PIN_LENGTHS.find((l) => l >= stack + SPLIT_PIN_LEGS - 1e-9);
  return { fastener: splitPin(d, length ?? SPLIT_PIN_LENGTHS[SPLIT_PIN_LENGTHS.length - 1]), stack, why: 'thin', problem: length ? null : 'tooShort' };
}

/** A knuckle's sizes: its radius round the pin hole, the hinge line's height off the faces, its leaf along the face. */
export function knuckleSizes(f: Fastener, t: number) {
  const R = boreDiameter(f, true) / 2 + Math.max(2.5, 0.8 * t);
  return { R, h: R + HINGE_SWING, leaf: Math.max(8, 3 * t) };
}

export type KnucklePlan = { on: 'fixed' | 'moving'; group: number; k: number; board: string; frame: Frame; pts: P2[]; hole: P2; dia: number };
export type HingePlan = { axis: { p: V3; dir: V3 }; knuckles: KnucklePlan[]; groups: number };

/** An arc's points about (cx, cy), radius r, from angle a0 to a1 (degrees, counter-clockwise), ends included. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): P2[] {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 10));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
}

/**
 * A knuckle's outline in its plane: x out across its board's edge (0 on the edge), y up off the picked face (0 on
 * it). The pin is at (ax, ay). Its foot runs along the face from a leaf behind the pin to a swing's clearance short of
 * the edge (or to under the pin's round, when the pin lies over the board); past that only the round under the pin,
 * which stays within the hinge's clear circle. Null when the pin lies too far past the edge for a knuckle to reach it.
 */
function knuckleOutline(ax: number, ay: number, R: number, leaf: number): P2[] | null {
  const back = { x: ax - R - leaf, y: 0 };
  if (ax + R <= -HINGE_SWING + 1e-9) return [back, { x: ax + R, y: 0 }, ...arc(ax, ay, R, 0, 180)];
  // the foot stops a swing's clearance short of the edge, so it never touches the other board's edge
  const e = -HINGE_SWING;
  if (Math.abs(ax - e) >= R) return null;
  const yb = ay - Math.sqrt(R * R - (ax - e) * (ax - e));
  if (yb < -1e-9) return null;
  const a0 = (Math.atan2(yb - ay, e - ax) * 180) / Math.PI;
  const out = [back, { x: e, y: 0 }];
  if (yb > 1e-9) out.push({ x: e, y: yb });
  // the arc starts where the edge line meets the round (already in the list)
  out.push(...arc(ax, ay, R, a0, 180).slice(1));
  return out;
}

/** The two edges' world range along the hinge line (from the fixed feature's point), where both boards are. */
function sharedSpan(d: Design, fixed: Extract<MateSpec['fixed'], { kind: 'edge' }>, moving: Extract<MateSpec['moving'], { kind: 'edge' }>, f: ResolvedFeature): [number, number] | null {
  const ends = (r: typeof fixed) => [0, 1].map((fr) => resolveFeature(d, { ...r, fraction: fr })).map((q) => (q ? v3dot(v3sub(q.origin, f.origin), f.x) : NaN));
  const a = ends(fixed), b = ends(moving);
  if (![...a, ...b].every(Number.isFinite)) return null;
  const lo = Math.max(Math.min(...a), Math.min(...b)), hi = Math.min(Math.max(...a), Math.max(...b));
  return hi > lo ? [lo, hi] : null;
}

/**
 * Where an edge hinge's line and knuckles are for a mate as the boards now lie (the moving board at its mated pose),
 * or why there is none.
 */
export function hingePlan(d: Design, spec: Pick<MateSpec, 'fixed' | 'moving' | 'flip' | 'gapMm'>, pin: Fastener): HingePlan | HingeRefusal {
  const fx = spec.fixed, mvRef = movingRefOf(spec as MateSpec);
  if (fx.kind !== 'edge' || mvRef.kind !== 'edge') return 'notEdges';
  if (spec.gapMm > 1e-9) return 'gap';
  const f = resolveFeature(d, fx), m = resolveFeature(d, mvRef);
  if (!f || !m) return 'unresolved';
  const c = v3dot(f.y, m.y);
  // folded far back on itself, the two faces leave no room for a knuckle between them
  if (1 + c < 0.3) return 'angle';
  const tf = tOf(d, fx.panel), tm = tOf(d, mvRef.panel);
  const { R, h, leaf } = knuckleSizes(pin, Math.max(tf, tm));
  const A = v3add(f.origin, v3mul(v3add(f.y, m.y), h / (1 + c)));
  const dir = v3norm(f.x);
  const span = sharedSpan(d, fx, mvRef, f);
  if (!span) return 'unresolved';
  const [lo, hi] = span, L = hi - lo;
  const gw = 2 * tf + tm + (HINGE_KNUCKLES - 1) * HINGE_PLAY;
  const margin = Math.max(tf, tm) + 4;
  // two hinges a fifth in from each end; a short edge takes one in its middle
  const centres = L >= 4 * gw + 2 * margin ? [lo + 0.2 * L, hi - 0.2 * L].map((x) => Math.min(Math.max(x, lo + margin + gw / 2), hi - margin - gw / 2)) : L >= gw + 2 * margin ? [(lo + hi) / 2] : null;
  if (!centres) return 'room';
  const sides = {
    fixed: { ref: f, board: fx.panel, t: tf, dia: boreDiameter(pin, false), key: fx.edge },
    moving: { ref: m, board: mvRef.panel, t: tm, dia: boreDiameter(pin, true), key: mvRef.edge },
  };
  const outlines = {} as Record<'fixed' | 'moving', { pts: P2[]; ax: number; ay: number }>;
  for (const on of ['fixed', 'moving'] as const) {
    const s = sides[on], q = v3sub(A, s.ref.origin);
    const ax = v3dot(q, s.ref.n), ay = v3dot(q, s.ref.y);
    const pts = knuckleOutline(ax, ay, R, leaf);
    if (!pts) return 'room';
    // the leaf lies on the board: it reaches back from the edge no further than the board does
    const P = d.panels[s.board];
    if (-Math.min(...pts.map((p) => p.x)) > reachFrom(P, s.key) - minWeb(matOf(d, s.board)) + 1e-9) return 'leaf';
    outlines[on] = { pts, ax, ay };
  }
  const knuckles: KnucklePlan[] = [];
  centres.forEach((cx, group) => {
    let at = cx - gw / 2;
    for (let k = 0; k < HINGE_KNUCKLES; k++) {
      const on = k % 2 ? 'moving' : 'fixed';
      const s = sides[on], o = outlines[on];
      // its plane square to the line at `at`, its material towards +dir; x out across the board's edge, y up
      const base = v3add(s.ref.origin, v3mul(dir, at - v3dot(v3sub(s.ref.origin, f.origin), dir)));
      const u = s.ref.n, v = s.ref.y;
      const side = (v3dot(v3cross(u, v), dir) >= 0 ? 1 : -1) as 1 | -1;
      knuckles.push({ on, group, k, board: s.board, frame: { o: base, u: [...u] as V3, v: [...v] as V3, side }, pts: o.pts, hole: { x: o.ax, y: o.ay }, dia: s.dia });
      at += s.t + HINGE_PLAY;
    }
  });
  return { axis: { p: A, dir }, knuckles, groups: centres.length };
}

/** A swing's hinge line in the world (a point on it and its direction), or null when it does not resolve. */
export function swingAxis(d: Design, m: Swing): { p: V3; n: V3 } | null {
  const spec = d.panels[m.moving]?.mate;
  if (!spec || spec.fixed.panel !== m.fixed) return null;
  const plan = hingePlan(d, spec, m.pin);
  return typeof plan === 'object' ? { p: plan.axis.p, n: plan.axis.dir } : null;
}

/** The knuckle board a swing owns for a planned knuckle. */
export const knuckleFor = (m: Swing, k: Pick<Knuckle, 'group' | 'k'>) => m.knuckles.find((x) => x.group === k.group && x.k === k.k);

/** The id of a knuckle's pin hole (after its board's id). */
export const hingeHoleId = (panelId: string) => `${panelId}:pin`;

/**
 * Keep every swing's knuckles on its hinge line (`solve`, once the boards stand): outline, frame and pin hole. A
 * swing whose hinge no longer fits keeps its knuckles where they were (an issue says so).
 */
export function reconcileSwings(d: Design, setBoard: (id: string, frame: Frame, pts: P2[]) => P2) {
  for (const m of Object.values(d.motions ?? {}) as Motion[]) {
    if (m.kind !== 'swing') continue;
    const spec = d.panels[m.moving]?.mate;
    if (!spec || !d.panels[m.fixed]) continue;
    const plan = hingePlan(d, spec, m.pin);
    if (typeof plan !== 'object') continue;
    for (const kp of plan.knuckles) {
      const own = knuckleFor(m, kp);
      const K = own && d.panels[own.panel];
      if (!K) continue;
      const sh = setBoard(K.id, kp.frame, kp.pts);
      const hole = K.details.find((x) => x.id === hingeHoleId(K.id));
      const want = { cx: round(kp.hole.x - sh.x), cy: round(kp.hole.y - sh.y), w: kp.dia, h: kp.dia };
      if (!hole) K.details.push({ id: hingeHoleId(K.id), shape: 'circle', op: 'cut', ...want });
      else {
        for (const [key, v] of Object.entries(want) as [keyof typeof want, number][]) if (hole[key] !== v) hole[key] = v;
        if (hole.shape !== 'circle') hole.shape = 'circle';
        if (hole.op !== 'cut') hole.op = 'cut';
      }
    }
  }
}

const round = (v: number) => Math.round(v * 1e6) / 1e6;
