// View-only fold pullback & curved fillet geometry engine (pure, Node-safe).
// Computes view-only pullback notches for flat panels and builds smooth curved
// fillet strips bridging posed panels, hinged flaps, and fold-over rims.
// Never mutates the authoritative Design model.
import * as THREE from 'three';
import type { Connection, Design, Flap3d, Frame, Notch, P2, Panel, V3 } from '../model/types';
import type { Vec2 } from '../geom/types';
import { findEdge, panelEdges, segDir, segInward, segLength, segPoint, type EdgeSeg } from '../model/edges';
import { matDir, toLocal, toWorld } from '../model/frame';
import { tOf } from '../model/materials';
import { bandOf } from '../model/bands';
import { cornerFit, inwardWorld, normalizeNotches } from '../model/seams';
import { seamFit } from '../model/seamFold';
import { allFoldOvers, type FoldOverGeom } from '../model/foldover';
import { edgeFeatures } from '../model/edgeFeatures';
import { panelNotches } from '../model/geometry';
import { partRoles } from '../model/names';
import { STACK_CLEAR, stackTabSpan } from '../model/stackTab';
import { openBases } from '../model/place';
import { flapMatrix, flapSeat, type FlapSeat } from './foldView';
import { stageColors, type StageRole } from './palette';

/** Inner bend radius as a fraction of material thickness (r = 0.35t, Ro = 1.35t). */
export const FILLET_R_FACTOR = 0.35;
/** Smooth arc subdivisions across a fold bend. */
export const FILLET_SEGMENTS = 7;
/** Skip nearly flat folds (|180 - dihedral| <= 3°). */
export const SOFT_FOLD_DEG = 3;

export type FoldJoinKind = 'grown' | 'hinge' | 'seam' | 'flap' | 'foldover';

export type FoldJoinSpec = {
  id: string;
  kind: FoldJoinKind;
  panelA: string;
  panelB: string;
  t: number;
  rIn: number;
  edgeA: string;
  edgeB?: string;
  spanA: [number, number];
  spanB?: [number, number];
  pullA: number;
  pullB: number;
  dihedral: number;
  reflex: boolean;
  mountain: boolean;
  roleA?: StageRole;
  roleB?: StageRole;
};

export type PanelFoldData = {
  extraNotches: Map<string, Record<string, Notch[]>>;
  skipSegments: Map<string, { a: Vec2; b: Vec2 }[]>;
};

export type FilletMeshParams = {
  A0_out: THREE.Vector3;
  A1_out: THREE.Vector3;
  A0_in: THREE.Vector3;
  A1_in: THREE.Vector3;
  TA: THREE.Vector3;
  B0_out: THREE.Vector3;
  B1_out: THREE.Vector3;
  B0_in: THREE.Vector3;
  B1_in: THREE.Vector3;
  TB: THREE.Vector3;
  steps?: number;
  concavity?: number;
  colorA?: THREE.Color;
  colorB?: THREE.Color;
};

export type FilletMeshResult = {
  geom: THREE.BufferGeometry;
  apexLine: [THREE.Vector3, THREE.Vector3];
};

export type FoldFilletItem = {
  key: string;
  geom: THREE.BufferGeometry;
  apexLine: [THREE.Vector3, THREE.Vector3];
  panelA: string;
  panelB: string;
  roleA: StageRole;
  roleB: StageRole;
  indexA: number;
  indexB: number;
  mountain: boolean;
  creaseOnly?: boolean;
};

const MIN_SEG = 1e-4;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Furthest inward distance of a panel from an edge (mm). */
function depthFrom(p: Panel, edgeKey: string): number {
  const e = findEdge(p, edgeKey);
  if (!e) return 0;
  const inw = segInward(e);
  let far = 0;
  for (const q of panelEdges(p)) {
    far = Math.max(far, (q.a.x - e.a.x) * inw.x + (q.a.y - e.a.y) * inw.y);
  }
  return far;
}

/**
 * Minimum interior corner angle (radians) at the two ends of `edgeKey` on `p`,
 * used to prevent miter vertices from blowing up at acute (< 45°) panel corners.
 */
function minCornerAngleRad(p: Panel, edgeKey: string): number {
  const ring = panelEdges(p);
  const idx = ring.findIndex((x) => x.key === edgeKey);
  if (idx < 0 || ring.length < 3) return Math.PI / 2;
  const n = ring.length;
  const e = ring[idx];
  const prev = ring[(idx + n - 1) % n];
  const next = ring[(idx + 1) % n];
  const cornerAt = (a: EdgeSeg, b: EdgeSeg): number => {
    const da = segDir(a), db = segDir(b);
    // interior angle between (-da) and (+db)
    const c = clamp(-(da.x * db.x + da.y * db.y), -1, 1);
    return Math.acos(c);
  };
  return Math.min(cornerAt(prev, e), cornerAt(e, next));
}

/** Scale pullback safely when an edge has acute corners (< 45°) so miters never blow up. */
function acuteCornerScale(p: Panel, edgeKey: string): number {
  const ang = minCornerAngleRad(p, edgeKey);
  const rad45 = Math.PI / 4;
  if (ang >= rad45) return 1;
  return Math.max(0.15, Math.sin(ang) / Math.sin(rad45));
}

/** Split a span [s0, s1] along `edgeKey` around a stacking tab (with STACK_CLEAR margin) if one stands on this edge. */
function splitAroundStackTab(p: Panel, edgeKey: string, s0: number, s1: number): [number, number][] {
  if (s1 - s0 <= MIN_SEG) return [];
  const tab = stackTabSpan(p, edgeKey);
  if (!tab) return [[s0, s1]];
  const g0 = tab[0] - STACK_CLEAR;
  const g1 = tab[1] + STACK_CLEAR;
  const out: [number, number][] = [];
  if (g0 > s0 + MIN_SEG) out.push([s0, Math.min(s1, g0)]);
  if (g1 < s1 - MIN_SEG) out.push([Math.max(s0, g1), s1]);
  return out.filter(([a, b]) => b - a > MIN_SEG);
}

/** Exact mitered corner intersection matching `notchedOutline` in `src/model/geometry.ts`. */
function miteredCorner(prev: EdgeSeg, e: EdgeSeg, de: number, ds: number): Vec2 {
  const ip = segInward(prev), ie = segInward(e), dp = segDir(prev), dir = segDir(e);
  const c = e.a;
  const along = dp.x * dir.x + dp.y * dir.y;
  if ((de === 0 && ds === 0) || Math.abs(along) < 1e-9) {
    return { x: c.x + ip.x * de + ie.x * ds, y: c.y + ip.y * de + ie.y * ds };
  }
  const k = dp.x * ie.x + dp.y * ie.y;
  if (Math.abs(k) < 1e-9) return { x: c.x + ie.x * ds, y: c.y + ie.y * ds };
  const tt = (ds - de * (ip.x * ie.x + ip.y * ie.y)) / k;
  return { x: c.x + ip.x * de + dp.x * tt, y: c.y + ip.y * de + dp.y * tt };
}

/** Merged normalised notches on every edge of `p` (model joints + view-only pullbacks). */
function mergedPanelNotches(d: Design, p: Panel, extraMap: Map<string, Record<string, Notch[]>>): Record<string, Notch[]> {
  const base = panelNotches(d, p);
  const extra = extraMap.get(p.id);
  if (!extra) return base;
  for (const e of panelEdges(p)) {
    const ex = extra[e.key];
    if (ex?.length) base[e.key] = normalizeNotches([...(base[e.key] ?? []), ...ex], segLength(e));
  }
  return base;
}

/** Resolve the exact 2D endpoints along an edge `e` for a pullback sub-span `[s0, s1]` at `depth`, including corner miters. */
function pulledEndpoints(p: Panel, e: EdgeSeg, s0: number, s1: number, depth: number, notches: Record<string, Notch[]>): [Vec2, Vec2] {
  const L = segLength(e);
  const ring = panelEdges(p);
  const idx = ring.findIndex((x) => x.key === e.key);
  const n = ring.length;
  const startDepth = (seg: EdgeSeg) => (notches[seg.key] ?? []).find((x) => x.s0 <= 1e-5)?.depth ?? 0;
  const endDepth = (seg: EdgeSeg) => (notches[seg.key] ?? []).find((x) => x.s1 >= segLength(seg) - 1e-5)?.depth ?? 0;
  let a = segPoint(e, s0, depth);
  let b = segPoint(e, s1, depth);
  if (idx >= 0 && n >= 3) {
    if (s0 <= 1e-5) {
      const prev = ring[(idx + n - 1) % n];
      a = miteredCorner(prev, e, endDepth(prev), depth);
    }
    if (s1 >= L - 1e-5) {
      const next = ring[(idx + 1) % n];
      b = miteredCorner(e, next, depth, startDepth(next));
    }
  }
  return [a, b];
}

function addNotch(map: Map<string, Record<string, Notch[]>>, panelId: string, edgeKey: string, n: Notch) {
  if (n.s1 - n.s0 <= MIN_SEG || n.depth <= 1e-6) return;
  let rec = map.get(panelId);
  if (!rec) map.set(panelId, (rec = {}));
  (rec[edgeKey] ??= []).push(n);
}

function addSkip(map: Map<string, { a: Vec2; b: Vec2 }[]>, panelId: string, a: Vec2, b: Vec2) {
  if (Math.hypot(b.x - a.x, b.y - a.y) <= MIN_SEG) return;
  let list = map.get(panelId);
  if (!list) map.set(panelId, (list = []));
  list.push({ a, b });
}

type GrownFoldCalc = {
  P: Panel;
  C: Panel;
  eP: EdgeSeg;
  eC: EdgeSeg;
  tP: number;
  tC: number;
  t: number;
  trimP: number;
  trimC: number;
  trimPVirtual: number;
  s0P: number;
  s1P: number;
  s0C: number;
  s1C: number;
  sameDir: boolean;
};

/** A carton's or sleeve's open bases (guides, not boards: nothing is drawn, so nothing is pulled back or bridged). */
const guideCache = new WeakMap<Design, Set<string>>();
function guidesOf(d: Design): Set<string> {
  let g = guideCache.get(d);
  if (!g) guideCache.set(d, (g = openBases(d)));
  return g;
}

/** Compute grown-fold pullback geometry matching `growFrame` seating `'onTop'`. */
function calcGrownFold(d: Design, c: Connection): GrownFoldCalc | null {
  if (!c.grown || c.kind !== 'fold' || c.broken || c.wing) return null;
  if (guidesOf(d).has(c.a.panelId) || guidesOf(d).has(c.b.panelId)) return null;
  if (bandOf(d, c) !== null) return null;
  if (c.angle >= 180 - SOFT_FOLD_DEG || c.angle <= 5) return null;
  const P = d.panels[c.a.panelId], C = d.panels[c.b.panelId];
  if (!P || !C) return null;
  const eP = findEdge(P, c.a.edge), eC = findEdge(C, c.b.edge);
  if (!eP || !eC) return null;
  const Lp = segLength(eP), Lc = segLength(eC);
  if (Lp <= MIN_SEG || Lc <= MIN_SEG) return null;

  const tP = tOf(d, P.id), tC = tOf(d, C.id);
  const t = Math.max(tP, tC);
  const r = FILLET_R_FACTOR * t;
  const Ro = r + t;
  const th = (c.angle * Math.PI) / 180;
  const sinTh = Math.sin(th), cosTh = Math.cos(th);
  if (sinTh < 1e-6) return null;

  const oCy = tP + Math.max(0, tC * cosTh);
  const lam = -oCy / sinTh;
  const oSharpX = lam * cosTh;
  const Lt = Ro / Math.tan(th / 2);

  const rawTrimP = Math.max(0, oSharpX + Lt);
  const rawTrimC = Math.max(0, lam + Lt);

  const depthP = depthFrom(P, eP.key);
  const depthC = Math.min(C.h, depthFrom(C, eC.key));
  const maxP = Math.min(2.2 * t, 0.3 * depthP) * acuteCornerScale(P, eP.key);
  const maxC = Math.min(2.2 * t, 0.3 * depthC) * acuteCornerScale(C, eC.key);

  const trimPVirtual = Math.min(rawTrimP, maxP);
  const trimP = c.offset > 0.05 ? 0 : trimPVirtual;
  const trimC = Math.min(rawTrimC, maxC);

  // Child e0 endpoints projected onto parent's c.a.edge, clamped to [0, Lp]
  const dirP = segDir(eP);
  const projP = (q: P2) => {
    const loc = toLocal(P.frame, toWorld(C.frame, q.x, q.y, 0));
    return (loc.x - eP.a.x) * dirP.x + (loc.y - eP.a.y) * dirP.y;
  };
  const pa = projP(eC.a), pb = projP(eC.b);
  const sameDir = pb >= pa;
  const s0P = clamp(Math.min(pa, pb), 0, Lp);
  const s1P = clamp(Math.max(pa, pb), 0, Lp);
  if (s1P - s0P <= MIN_SEG) return null;

  // Map clamped [s0P, s1P] onto child's e0
  const dirC = segDir(eC);
  const projC = (sP: number) => {
    const pLoc = segPoint(eP, sP, c.offset);
    const cLoc = toLocal(C.frame, toWorld(P.frame, pLoc.x, pLoc.y, 0));
    return (cLoc.x - eC.a.x) * dirC.x + (cLoc.y - eC.a.y) * dirC.y;
  };
  const ca = projC(s0P), cb = projC(s1P);
  const s0C = clamp(Math.min(ca, cb), 0, Lc);
  const s1C = clamp(Math.max(ca, cb), 0, Lc);
  if (s1C - s0C <= MIN_SEG) return null;

  return { P, C, eP, eC, tP, tC, t, trimP, trimC, trimPVirtual, s0P, s1P, s0C, s1C, sameDir };
}

type HingeFoldCalc = {
  S: Panel;
  C: Panel;
  eS: EdgeSeg;
  eC: EdgeSeg;
  tS: number;
  tC: number;
  t: number;
  Lt: number;
  dihedral: number;
  reflex: boolean;
  s0S: number;
  s1S: number;
  s0C: number;
  s1C: number;
  sameDir: boolean;
};

/** Compute non-grown hinged fold (tray corner or made-model seam) pullback geometry. */
function calcHingeFold(d: Design, c: Connection): HingeFoldCalc | null {
  if (c.grown || c.kind !== 'fold' || !c.hingeOf || c.broken || c.wing) return null;
  if (guidesOf(d).has(c.a.panelId) || guidesOf(d).has(c.b.panelId)) return null;
  const childA = c.a.panelId === c.hingeOf;
  const stay = childA ? c.b : c.a;
  const me = childA ? c.a : c.b;
  const S = d.panels[stay.panelId], C = d.panels[me.panelId];
  if (!S || !C) return null;
  const eS = findEdge(S, stay.edge), eC = findEdge(C, me.edge);
  if (!eS || !eC) return null;
  const Ls = segLength(eS), Lc = segLength(eC);
  if (Ls <= MIN_SEG || Lc <= MIN_SEG) return null;

  const sf = c.seam ? seamFit(S, stay.edge, C, me.edge) : null;
  const fit = c.seam ? sf : cornerFit(S, stay.edge, C, me.edge, 1e-6);
  if (!fit) return null;
  const dihedral = sf ? sf.dihedral : (Math.atan2(fit.sin, fit.cos) * 180) / Math.PI;
  if (Math.abs(180 - dihedral) <= SOFT_FOLD_DEG || dihedral <= 5 || dihedral >= 355) return null;

  const tS = tOf(d, S.id), tC = tOf(d, C.id);
  const t = Math.max(tS, tC);
  const r = FILLET_R_FACTOR * t;
  const alpha = (dihedral * Math.PI) / 180;
  const reflex = dihedral > 180 + SOFT_FOLD_DEG;
  const rawLt = reflex ? r / Math.tan((2 * Math.PI - alpha) / 2) : (r + t) / Math.tan(alpha / 2);

  const minDepth = Math.min(depthFrom(S, eS.key), depthFrom(C, eC.key));
  const cornerScale = Math.min(acuteCornerScale(S, eS.key), acuteCornerScale(C, eC.key));
  const Lt = Math.min(rawLt, Math.min(2.2 * t, 0.28 * minDepth) * cornerScale);
  if (Lt <= 1e-6) return null;

  const s0S = clamp(fit.s0, 0, Ls);
  const s1S = clamp(fit.s1, 0, Ls);
  if (s1S - s0S <= MIN_SEG) return null;
  const m0 = fit.mapB(s0S), m1 = fit.mapB(s1S);
  const sameDir = m1 >= m0;
  const s0C = clamp(Math.min(m0, m1), 0, Lc);
  const s1C = clamp(Math.max(m0, m1), 0, Lc);
  if (s1C - s0C <= MIN_SEG) return null;

  return { S, C, eS, eC, tS, tC, t, Lt, dihedral, reflex, s0S, s1S, s0C, s1C, sameDir };
}

/**
 * Compute view-only pullback notches and outline-skip segments for every folded edge
 * in `d` (grown folds, tray/seam hinged folds, and fold-over rims). Never mutates `d`.
 */
export function computeFoldPullbacks(d: Design): PanelFoldData {
  const extraNotches = new Map<string, Record<string, Notch[]>>();
  const skipSegments = new Map<string, { a: Vec2; b: Vec2 }[]>();

  // Collect planned skip records so we can expand them with exact mitered corners once all notches are known.
  const pendingSkips: { p: Panel; e: EdgeSeg; s0: number; s1: number; depth: number }[] = [];

  for (const c of Object.values(d.connections)) {
    if (c.grown && c.kind === 'fold') {
      const g = calcGrownFold(d, c);
      if (!g) continue;
      if (g.trimP > 1e-6) {
        for (const [sa, sb] of splitAroundStackTab(g.P, g.eP.key, g.s0P, g.s1P)) {
          addNotch(extraNotches, g.P.id, g.eP.key, { s0: sa, s1: sb, depth: g.trimP });
          pendingSkips.push({ p: g.P, e: g.eP, s0: sa, s1: sb, depth: g.trimP });
        }
      }
      if (g.trimC > 1e-6) {
        for (const [sa, sb] of splitAroundStackTab(g.C, g.eC.key, 0, segLength(g.eC))) {
          addNotch(extraNotches, g.C.id, g.eC.key, { s0: sa, s1: sb, depth: g.trimC });
          pendingSkips.push({ p: g.C, e: g.eC, s0: sa, s1: sb, depth: g.trimC });
        }
      }
    } else if (!c.grown && c.kind === 'fold' && c.hingeOf) {
      const h = calcHingeFold(d, c);
      if (!h) continue;
      for (const [sa, sb] of splitAroundStackTab(h.S, h.eS.key, h.s0S, h.s1S)) {
        addNotch(extraNotches, h.S.id, h.eS.key, { s0: sa, s1: sb, depth: h.Lt });
        pendingSkips.push({ p: h.S, e: h.eS, s0: sa, s1: sb, depth: h.Lt });
      }
      for (const [sa, sb] of splitAroundStackTab(h.C, h.eC.key, h.s0C, h.s1C)) {
        addNotch(extraNotches, h.C.id, h.eC.key, { s0: sa, s1: sb, depth: h.Lt });
        pendingSkips.push({ p: h.C, e: h.eC, s0: sa, s1: sb, depth: h.Lt });
      }
    }
  }

  for (const { panelId, g } of allFoldOvers(d)) {
    const p = d.panels[panelId];
    if (!p) continue;
    const t = tOf(d, panelId);
    const { e, r0, r1 } = g.liner;
    const depth = Math.min(t, 0.3 * depthFrom(p, e.key));
    if (depth <= 1e-6) continue;
    for (const [sa, sb] of splitAroundStackTab(p, e.key, r0, r1)) {
      addNotch(extraNotches, p.id, e.key, { s0: sa, s1: sb, depth });
      pendingSkips.push({ p, e, s0: sa, s1: sb, depth });
    }
  }

  // Finalise skip segments covering both the nominal span and any mitered corner shift
  const mergedCache = new Map<string, Record<string, Notch[]>>();
  for (const rec of pendingSkips) {
    let notches = mergedCache.get(rec.p.id);
    if (!notches) {
      notches = mergedPanelNotches(d, rec.p, extraNotches);
      mergedCache.set(rec.p.id, notches);
    }
    const [ma, mb] = pulledEndpoints(rec.p, rec.e, rec.s0, rec.s1, rec.depth, notches);
    const dir = segDir(rec.e);
    const pa = segPoint(rec.e, rec.s0, rec.depth);
    const pb = segPoint(rec.e, rec.s1, rec.depth);
    const sAt = (q: Vec2) => (q.x - rec.e.a.x) * dir.x + (q.y - rec.e.a.y) * dir.y;
    const lo = Math.min(sAt(pa), sAt(pb), sAt(ma), sAt(mb));
    const hi = Math.max(sAt(pa), sAt(pb), sAt(ma), sAt(mb));
    addSkip(skipSegments, rec.p.id, segPoint(rec.e, lo, rec.depth), segPoint(rec.e, hi, rec.depth));
  }

  return { extraNotches, skipSegments };
}

function emptyFilletGeom(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  g.setAttribute('aCreaseAO', new THREE.Float32BufferAttribute([], 1));
  return g;
}

/**
 * Helper builder that guarantees FrontSide triangle winding for every emitted
 * triangle, writes analytical normals + `aCreaseAO` + optional vertex colors,
 * and partitions geometry into Group 0 (curved faces) and Group 1 (end caps).
 */
class FilletBuilder {
  pos: number[] = [];
  norm: number[] = [];
  ao: number[] = [];
  col: number[] | null;
  private e1 = new THREE.Vector3();
  private e2 = new THREE.Vector3();
  private gn = new THREE.Vector3();
  private en = new THREE.Vector3();

  constructor(withColors: boolean) {
    this.col = withColors ? [] : null;
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  private emitVert(p: THREE.Vector3, n: THREE.Vector3, aoVal: number, c?: THREE.Color) {
    this.pos.push(p.x, p.y, p.z);
    this.norm.push(n.x, n.y, n.z);
    this.ao.push(aoVal);
    if (this.col) {
      if (c) this.col.push(c.r, c.g, c.b);
      else this.col.push(1, 1, 1);
    }
  }

  pushTri(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    na: THREE.Vector3,
    nb: THREE.Vector3,
    nc: THREE.Vector3,
    aoa: number,
    aob: number,
    aoc: number,
    ca?: THREE.Color,
    cb?: THREE.Color,
    cc?: THREE.Color,
  ) {
    this.e1.subVectors(b, a);
    this.e2.subVectors(c, a);
    this.gn.crossVectors(this.e1, this.e2);
    if (this.gn.lengthSq() < 1e-12) return;
    this.en.copy(na).add(nb).add(nc);
    if (this.gn.dot(this.en) >= 0) {
      this.emitVert(a, na, aoa, ca);
      this.emitVert(b, nb, aob, cb);
      this.emitVert(c, nc, aoc, cc);
    } else {
      this.emitVert(a, na, aoa, ca);
      this.emitVert(c, nc, aoc, cc);
      this.emitVert(b, nb, aob, cb);
    }
  }

  pushQuad(
    p00: THREE.Vector3,
    p10: THREE.Vector3,
    p11: THREE.Vector3,
    p01: THREE.Vector3,
    n00: THREE.Vector3,
    n10: THREE.Vector3,
    n11: THREE.Vector3,
    n01: THREE.Vector3,
    ao00: number,
    ao10: number,
    ao11: number,
    ao01: number,
    c00?: THREE.Color,
    c10?: THREE.Color,
    c11?: THREE.Color,
    c01?: THREE.Color,
  ) {
    this.pushTri(p00, p10, p11, n00, n10, n11, ao00, ao10, ao11, c00, c10, c11);
    this.pushTri(p00, p11, p01, n00, n11, n01, ao00, ao11, ao01, c00, c11, c01);
  }

  build(faceVertCount: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    g.setAttribute('aCreaseAO', new THREE.Float32BufferAttribute(this.ao, 1));
    if (this.col) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const total = this.vertexCount;
    const capCount = total - faceVertCount;
    if (faceVertCount > 0) g.addGroup(0, faceVertCount, 0);
    if (capCount > 0) g.addGroup(faceVertCount, capCount, 1);
    return g;
  }
}

/** Evaluate a cubic Bézier curve and its first derivative at parameter `u ∈ [0, 1]`. */
function evalCubic(q0: THREE.Vector3, q1: THREE.Vector3, q2: THREE.Vector3, q3: THREE.Vector3, u: number) {
  const om = 1 - u;
  const om2 = om * om, u2 = u * u;
  const pos = new THREE.Vector3()
    .addScaledVector(q0, om2 * om)
    .addScaledVector(q1, 3 * om2 * u)
    .addScaledVector(q2, 3 * om * u2)
    .addScaledVector(q3, u2 * u);
  const d1 = q1.clone().sub(q0);
  const d2 = q2.clone().sub(q1);
  const d3 = q3.clone().sub(q2);
  const tan = new THREE.Vector3()
    .addScaledVector(d1, 3 * om2)
    .addScaledVector(d2, 6 * om * u)
    .addScaledVector(d3, 3 * u2);
  return { pos, tan };
}

/**
 * Build a G1-smooth curved fillet strip bridging two posed panel edge cross-sections.
 * Uses exact circular-arc Hermite/Bézier mid-surface interpolation, analytical smooth
 * face normals, guaranteed `FrontSide` triangle winding, `aCreaseAO`, optional vertex
 * colors, and `[faceMat, edgeMat]` material groups.
 */
export function buildFilletMeshGeometry(params: FilletMeshParams): FilletMeshResult {
  const { A0_out, A1_out, A0_in, A1_in, TA, TB } = params;
  let { B0_out, B1_out, B0_in, B1_in } = params;
  const steps = Math.max(2, Math.round(params.steps ?? FILLET_SEGMENTS));
  const concavity = clamp(params.concavity ?? 0, 0, 1);
  const emptyApex: [THREE.Vector3, THREE.Vector3] = [A0_out.clone(), A1_out.clone()];

  const tA0 = A0_in.distanceTo(A0_out);
  const tA1 = A1_in.distanceTo(A1_out);
  const tB0 = B0_in.distanceTo(B0_out);
  const tB1 = B1_in.distanceTo(B1_out);
  const tA = 0.5 * (tA0 + tA1);
  const tB = 0.5 * (tB0 + tB1);
  if (tA < 1e-6 || tB < 1e-6) return { geom: emptyFilletGeom(), apexLine: emptyApex };

  const MA0 = A0_out.clone().add(A0_in).multiplyScalar(0.5);
  const MA1 = A1_out.clone().add(A1_in).multiplyScalar(0.5);
  const MB0 = B0_out.clone().add(B0_in).multiplyScalar(0.5);
  const MB1 = B1_out.clone().add(B1_in).multiplyScalar(0.5);

  const spanA = MA1.clone().sub(MA0);
  const spanB = MB1.clone().sub(MB0);
  const axisVec = spanA.clone().add(spanB);
  if (axisVec.lengthSq() < 1e-10) {
    if (spanA.lengthSq() >= spanB.lengthSq()) axisVec.copy(spanA);
    else axisVec.copy(spanB);
  }
  if (axisVec.lengthSq() < 1e-10) return { geom: emptyFilletGeom(), apexLine: emptyApex };
  const axis = axisVec.normalize();

  const TA_p = TA.clone().addScaledVector(axis, -TA.dot(axis));
  const TB_p = TB.clone().addScaledVector(axis, -TB.dot(axis));
  if (TA_p.lengthSq() < 1e-10 || TB_p.lengthSq() < 1e-10) return { geom: emptyFilletGeom(), apexLine: emptyApex };
  TA_p.normalize();
  TB_p.normalize();

  // Exact orthonormal inward normal at A
  const nInA = A0_in.clone().sub(A0_out);
  nInA.addScaledVector(axis, -nInA.dot(axis));
  nInA.addScaledVector(TA_p, -nInA.dot(TA_p));
  if (nInA.lengthSq() < 1e-10) return { geom: emptyFilletGeom(), apexLine: emptyApex };
  nInA.normalize();

  // Cross-section 90°-rotation sign: rotSign * (axis × TA_p) === nInA
  const crossA = new THREE.Vector3().crossVectors(axis, TA_p);
  const rotSign = crossA.dot(nInA) >= 0 ? 1 : -1;

  // Ensure B's outer/inner faces stay continuous with A (never Möbius-twisted)
  const expectedNInB = new THREE.Vector3().crossVectors(axis, TB_p).multiplyScalar(rotSign).normalize();
  const nInBRaw = B0_in.clone().sub(B0_out);
  if (nInBRaw.dot(expectedNInB) < 0) {
    [B0_out, B0_in] = [B0_in, B0_out];
    [B1_out, B1_in] = [B1_in, B1_out];
  }

  const cosPhi = clamp(TA_p.dot(TB_p), -1, 1);
  const phi = Math.acos(cosPhi);
  const bendsTowardIn = TB_p.clone().sub(TA_p).dot(nInA) >= 0;

  // Sample cross-section arc for one end (k = 0 or k = 1)
  const sampleEnd = (MA: THREE.Vector3, MB: THREE.Vector3, tAEnd: number, tBEnd: number) => {
    const D = MB.clone().sub(MA);
    const dAxis = D.dot(axis);
    const D_perp = D.clone().addScaledVector(axis, -dAxis);
    const c = D_perp.length();
    if (c < 1e-5) return null;

    let hA: number, hB: number;
    if (phi < 1e-4) {
      hA = hB = c / 3;
    } else {
      const sinPhi = Math.sin(phi);
      const det = sinPhi * sinPhi;
      const dA = D_perp.dot(TA_p);
      const dB = D_perp.dot(TB_p);
      const alpha = det > 0.02 ? (dA - cosPhi * dB) / det : -1;
      const beta = det > 0.02 ? (dB - cosPhi * dA) / det : -1;
      if (alpha > 1e-5 && beta > 1e-5 && phi < Math.PI - 0.15) {
        // Exact circular-arc handle ratio f(phi) = (4/3) * tan(phi/4) / tan(phi/2);
        // reduces to (4/3)*tan(phi/4)*R_mid when symmetric, and prevents overshoot when asymmetric.
        const ratio = ((4 / 3) * Math.tan(phi / 4)) / Math.tan(phi / 2);
        hA = ratio * alpha;
        hB = ratio * beta;
      } else {
        const rMid = c / (2 * Math.sin(phi / 2));
        const cap = dA < 0 || dB < 0 ? 0.45 : 0.67;
        hA = hB = Math.min(c * cap, (4 / 3) * Math.tan(phi / 4) * rMid);
      }
    }

    const Q0 = MA.clone();
    const Q3 = MA.clone().add(D_perp);
    const Q1 = Q0.clone().addScaledVector(TA_p, hA);
    const Q2 = Q3.clone().addScaledVector(TB_p, -hB);

    const outer: THREE.Vector3[] = [];
    const inner: THREE.Vector3[] = [];
    const nIn: THREE.Vector3[] = [];

    const evalAt = (u: number, forceEnd?: 0 | 1) => {
      const { pos, tan } = evalCubic(Q0, Q1, Q2, Q3, u);
      pos.addScaledVector(axis, u * dAxis);
      let T: THREE.Vector3;
      if (forceEnd === 0) T = TA_p.clone();
      else if (forceEnd === 1) T = TB_p.clone();
      else {
        tan.addScaledVector(axis, -tan.dot(axis));
        if (tan.lengthSq() > 1e-10) T = tan.normalize();
        else {
          const blend = TA_p.clone().lerp(TB_p, u);
          T = blend.lengthSq() > 1e-10 ? blend.normalize() : TA_p.clone();
        }
      }
      const ni = new THREE.Vector3().crossVectors(axis, T).multiplyScalar(rotSign).normalize();
      const tu = (1 - u) * tAEnd + u * tBEnd;
      return {
        out: pos.clone().addScaledVector(ni, -0.5 * tu),
        inn: pos.clone().addScaledVector(ni, 0.5 * tu),
        ni,
      };
    };

    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const pt = evalAt(u, i === 0 ? 0 : i === steps ? 1 : undefined);
      outer.push(pt.out);
      inner.push(pt.inn);
      nIn.push(pt.ni);
    }

    const mid = evalAt(0.5);
    const apex = mid.out.clone().addScaledVector(mid.ni, -0.06);
    return { outer, inner, nIn, apex };
  };

  const end0 = sampleEnd(MA0, MB0, tA0, tB0);
  const end1 = sampleEnd(MA1, MB1, tA1, tB1);
  if (!end0 || !end1) return { geom: emptyFilletGeom(), apexLine: emptyApex };

  const hasColor = !!(params.colorA || params.colorB);
  const colA = params.colorA ?? params.colorB;
  const colB = params.colorB ?? params.colorA;
  const colors: THREE.Color[] | undefined = hasColor && colA && colB
    ? Array.from({ length: steps + 1 }, (_, i) => colA.clone().lerp(colB, i / steps))
    : undefined;

  const aoOut = Array.from({ length: steps + 1 }, (_, i) => {
    const dip = 0.22 * concavity * Math.sin((Math.PI * i) / steps);
    return bendsTowardIn ? 1.0 : 1.0 - dip;
  });
  const aoIn = Array.from({ length: steps + 1 }, (_, i) => {
    const dip = 0.22 * concavity * Math.sin((Math.PI * i) / steps);
    return bendsTowardIn ? 1.0 - dip : 1.0;
  });

  const builder = new FilletBuilder(hasColor);

  // Group 0: outer and inner smooth curved faces
  for (let i = 0; i < steps; i++) {
    const nOut0 = end0.nIn[i].clone().negate();
    const nOut1 = end0.nIn[i + 1].clone().negate();
    const nOut1_0 = end1.nIn[i].clone().negate();
    const nOut1_1 = end1.nIn[i + 1].clone().negate();
    const c0 = colors?.[i], c1 = colors?.[i + 1];

    builder.pushQuad(
      end0.outer[i], end0.outer[i + 1], end1.outer[i + 1], end1.outer[i],
      nOut0, nOut1, nOut1_1, nOut1_0,
      aoOut[i], aoOut[i + 1], aoOut[i + 1], aoOut[i],
      c0, c1, c1, c0,
    );
    builder.pushQuad(
      end0.inner[i], end1.inner[i], end1.inner[i + 1], end0.inner[i + 1],
      end0.nIn[i], end1.nIn[i], end1.nIn[i + 1], end0.nIn[i + 1],
      aoIn[i], aoIn[i], aoIn[i + 1], aoIn[i + 1],
      c0, c0, c1, c1,
    );
  }
  const faceVertCount = builder.vertexCount;

  // Group 1: left (k = 0) and right (k = 1) end caps (exact flat normal per triangle, handles mitered ends cleanly)
  const leftDir = axis.clone().negate();
  const rightDir = axis.clone();
  const pushCapTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, outDir: THREE.Vector3, ca?: THREE.Color, cb?: THREE.Color, cc?: THREE.Color) => {
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    if (n.lengthSq() < 1e-12) return;
    n.normalize();
    if (n.dot(outDir) < 0) n.negate();
    builder.pushTri(a, b, c, n, n, n, 1.0, 1.0, 1.0, ca, cb, cc);
  };
  for (let i = 0; i < steps; i++) {
    const c0 = colors?.[i], c1 = colors?.[i + 1];
    // Left cap
    pushCapTri(end0.outer[i], end0.outer[i + 1], end0.inner[i + 1], leftDir, c0, c1, c1);
    pushCapTri(end0.outer[i], end0.inner[i + 1], end0.inner[i], leftDir, c0, c1, c0);
    // Right cap
    pushCapTri(end1.outer[i], end1.inner[i], end1.inner[i + 1], rightDir, c0, c0, c1);
    pushCapTri(end1.outer[i], end1.inner[i + 1], end1.outer[i + 1], rightDir, c0, c1, c1);
  }

  return { geom: builder.build(faceVertCount), apexLine: [end0.apex, end1.apex] };
}

/** A strip folded over itself: a triangle whose own normal turns from its vertices' by more than about 25°. */
function twisted(g: THREE.BufferGeometry): boolean {
  const pos = g.getAttribute('position') as THREE.BufferAttribute, nor = g.getAttribute('normal') as THREE.BufferAttribute;
  if (!pos || !nor) return false;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1).sub(a);
    c.fromBufferAttribute(pos, i + 2).sub(a);
    const gn = b.cross(c);
    if (gn.lengthSq() < 1e-12) continue;
    gn.normalize();
    for (let k = 0; k < 3; k++) if (gn.dot(n.fromBufferAttribute(nor, i + k)) < 0.9) return true;
  }
  return false;
}

/**
 * The bend of a flap that turns about its seat (`flapSeat`): its root swept back about the seat to where the net has
 * it, on its owner's edge. The root's chord is turned through `turn` radians in `steps`; the outside is traced by the
 * chord's point farthest from the seat's axis and the inside by its nearest, the sides by the chord itself. Built in
 * the owner's unposed space and carried by `mO`. Its two ends lie on the flap's root and the owner's edge, so it has
 * none of its own there. None at all where every point of it lies `hidden` (in the owner's board or the flap's).
 */
function sweptBend(
  seat: FlapSeat,
  ends: [THREE.Vector3, THREE.Vector3][],
  turn: number,
  mO: THREE.Matrix4 | undefined,
  colorFlap: THREE.Color,
  colorOwner: THREE.Color,
  hidden: (p: THREE.Vector3) => boolean,
): FilletMeshResult | null {
  const { pivot, axis } = seat;
  const steps = Math.max(2, Math.ceil((FILLET_SEGMENTS * Math.abs(turn)) / (Math.PI / 2)));
  const radial = (p: THREE.Vector3) => {
    const v = p.clone().sub(pivot);
    return v.addScaledVector(axis, -v.dot(axis));
  };
  const nAx = mO ? new THREE.Matrix3().getNormalMatrix(mO) : null;
  const dirOut = (v: THREE.Vector3) => (nAx ? v.clone().applyMatrix3(nAx) : v.clone()).normalize();
  const put = (p: THREE.Vector3) => (mO ? p.clone().applyMatrix4(mO) : p.clone());
  const rots = Array.from({ length: steps + 1 }, (_, k) => {
    const r = new THREE.Matrix4().makeRotationAxis(axis, (turn * k) / steps);
    return new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(r).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  });
  type Trace = { far: THREE.Vector3[]; near: THREE.Vector3[]; other: THREE.Vector3[] | null; nFar: THREE.Vector3[]; nNear: THREE.Vector3[] };
  const traces: Trace[] = [];
  let shown = false;
  for (const [a, b] of ends) {
    const ra = radial(a).length(), rb = radial(b).length();
    const far = ra >= rb ? a : b, end = ra >= rb ? b : a;
    // the chord's point nearest the axis: its foot where that falls inside it, else its nearer end
    const v = radial(end).sub(radial(far));
    const u = v.lengthSq() > 1e-12 ? clamp(-radial(far).dot(v) / v.lengthSq(), 0, 1) : 1;
    const near = far.clone().lerp(end, u);
    const other = u < 0.999 ? end : null;
    const tr: Trace = { far: [], near: [], other: other ? [] : null, nFar: [], nNear: [] };
    for (const R of rots) {
      const f = far.clone().applyMatrix4(R), n = near.clone().applyMatrix4(R);
      if (!shown && (!hidden(f) || !hidden(n) || !hidden(f.clone().add(n).multiplyScalar(0.5)))) shown = true;
      tr.far.push(put(f));
      tr.near.push(put(n));
      tr.other?.push(put(other!.clone().applyMatrix4(R)));
      const rf = radial(f), rn = radial(n);
      tr.nFar.push(dirOut(rf.lengthSq() > 1e-12 ? rf : rn.clone().negate()));
      tr.nNear.push(dirOut(rn.lengthSq() > 1e-12 ? rn.negate() : rf.clone().negate()));
    }
    traces.push(tr);
  }
  if (!shown) return null;
  const [e0, e1] = traces;
  const colors = Array.from({ length: steps + 1 }, (_, k) => colorFlap.clone().lerp(colorOwner, k / steps));
  const ao = Array.from({ length: steps + 1 }, (_, k) => 1 - 0.22 * Math.sin((Math.PI * k) / steps));
  const builder = new FilletBuilder(true);
  for (let k = 0; k < steps; k++) {
    const c0 = colors[k], c1 = colors[k + 1];
    builder.pushQuad(e0.far[k], e0.far[k + 1], e1.far[k + 1], e1.far[k], e0.nFar[k], e0.nFar[k + 1], e1.nFar[k + 1], e1.nFar[k], 1, 1, 1, 1, c0, c1, c1, c0);
    builder.pushQuad(e0.near[k], e0.near[k + 1], e1.near[k + 1], e1.near[k], e0.nNear[k], e0.nNear[k + 1], e1.nNear[k + 1], e1.nNear[k], ao[k], ao[k + 1], ao[k + 1], ao[k], c0, c1, c1, c0);
  }
  const faces = builder.vertexCount;
  const side = dirOut(axis.clone());
  for (const [tr, sgn] of [[e0, e0.far[0].clone().sub(e1.far[0]).dot(side) >= 0 ? 1 : -1], [e1, e1.far[0].clone().sub(e0.far[0]).dot(side) >= 0 ? 1 : -1]] as const) {
    const n = side.clone().multiplyScalar(sgn);
    for (let k = 0; k < steps; k++) {
      const c0 = colors[k], c1 = colors[k + 1];
      builder.pushQuad(tr.far[k], tr.far[k + 1], tr.near[k + 1], tr.near[k], n, n, n, n, 1, 1, 1, 1, c0, c1, c1, c0);
      if (tr.other) builder.pushQuad(tr.near[k], tr.near[k + 1], tr.other[k + 1], tr.other[k], n, n, n, n, 1, 1, 1, 1, c0, c1, c1, c0);
    }
  }
  if (builder.vertexCount === 0) return null;
  const mid = steps >> 1;
  const apex = (tr: Trace) => tr.far[mid].clone().addScaledVector(tr.nFar[mid], 0.06);
  return { geom: builder.build(faces), apexLine: [apex(e0), apex(e1)] };
}

function posedPt(p: Panel, m: THREE.Matrix4 | undefined, x: number, y: number, zMat: number): THREE.Vector3 {
  const w = toWorld(p.frame, x, y, zMat);
  const v = new THREE.Vector3(w[0], w[1], w[2]);
  return m ? v.applyMatrix4(m) : v;
}

function posedDir(m: THREE.Matrix4 | undefined, v: V3): THREE.Vector3 {
  const out = new THREE.Vector3(v[0], v[1], v[2]);
  return (m ? out.transformDirection(m) : out).normalize();
}

/** Find a Flap3d's base edge parallel & adjacent to its hinge line; returns null for secondary tongues/ears. */
function findFlapBaseEdge(
  d: Design,
  f: Flap3d,
): { b0: P2; b1: P2; flapInLoc: P2; frame: Frame; O: Panel; R: Panel; h0: THREE.Vector3; hAxis: THREE.Vector3 } | null {
  if (!f.owner || !f.hinge || !f.angle || Math.abs(f.angle) <= SOFT_FOLD_DEG) return null;
  const O = d.panels[f.owner], R = d.panels[f.panelId];
  if (!O || !R || f.poly.length < 3) return null;
  const tO = tOf(d, O.id);
  const tF = Math.abs(f.z1 - f.z0);
  if (tF < 1e-4) return null;

  const frame = f.frame ?? R.frame;
  const h0 = new THREE.Vector3(...toWorld(O.frame, ...f.hinge[0]));
  const h1 = new THREE.Vector3(...toWorld(O.frame, ...f.hinge[1]));
  const hVec = h1.clone().sub(h0);
  if (hVec.length() < 1e-5) return null;
  const hAxis = hVec.normalize();

  const zc = 0.5 * (f.z0 + f.z1);
  const worldPts = f.poly.map((q) => new THREE.Vector3(...toWorld(frame, q.x, q.y, zc)));
  const projOf = (w: THREE.Vector3) => {
    const r = w.clone().sub(h0);
    const s = r.dot(hAxis);
    const dist = r.addScaledVector(hAxis, -s).length();
    return { s, dist };
  };
  const projs = worldPts.map(projOf);
  const maxDist = Math.max(2.2 * tO, 4.5);

  let best: { i: number; j: number; avgDist: number; len: number } | null = null;
  const n = f.poly.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ev = worldPts[j].clone().sub(worldPts[i]);
    const eLen = ev.length();
    if (eLen < 2.0) continue;
    const par = Math.abs(ev.dot(hAxis)) / eLen;
    if (par < 0.995) continue;
    if (projs[i].dist > maxDist || projs[j].dist > maxDist) continue;
    const avgDist = 0.5 * (projs[i].dist + projs[j].dist);
    if (!best || avgDist < best.avgDist - 1e-4 || (Math.abs(avgDist - best.avgDist) <= 1e-4 && eLen > best.len)) {
      best = { i, j, avgDist, len: eLen };
    }
  }
  if (!best) return null;

  // Orient b0 -> b1 along +hAxis
  const i0 = projs[best.i].s <= projs[best.j].s ? best.i : best.j;
  const i1 = i0 === best.i ? best.j : best.i;
  const b0 = f.poly[i0], b1 = f.poly[i1];

  // Flap inward direction in `frame` local 2D coords (from base edge toward flap interior)
  const cx = f.poly.reduce((acc, q) => acc + q.x, 0) / n;
  const cy = f.poly.reduce((acc, q) => acc + q.y, 0) / n;
  const bx = b1.x - b0.x, by = b1.y - b0.y;
  const bl = Math.hypot(bx, by);
  if (bl < 1e-6) return null;
  const ux = bx / bl, uy = by / bl;
  const rx = cx - 0.5 * (b0.x + b1.x), ry = cy - 0.5 * (b0.y + b1.y);
  const proj = rx * ux + ry * uy;
  const ix = rx - proj * ux, iy = ry - proj * uy;
  const il = Math.hypot(ix, iy);
  if (il < 1e-6) return null;

  return { b0, b1, flapInLoc: { x: ix / il, y: iy / il }, frame, O, R, h0, hAxis };
}

/** Return a flap's hinged base edge `[b0, b1]` in its local polygon coordinates, or `null` if none. */
export function flapBaseEdge(d: Design, f: Flap3d): [P2, P2] | null {
  const info = findFlapBaseEdge(d, f);
  return info ? [info.b0, info.b1] : null;
}

/**
 * Build ready-to-render curved fillets for all folded joints (grown folds, tray/seam
 * hinged folds, and direct hinged flaps) using the live posed transforms `xf`.
 */
export function buildFoldFillets(
  d: Design,
  xf: Map<string, THREE.Matrix4>,
  foldT: number,
  flapTByKey?: Map<string, number>,
  pullbacks?: PanelFoldData,
): FoldFilletItem[] {
  const pb = pullbacks ?? computeFoldPullbacks(d);
  const roles = partRoles(d);
  const indexOf = new Map(d.order.map((id, i) => [id, i]));
  const mergedCache = new Map<string, Record<string, Notch[]>>();
  const getNotches = (p: Panel) => {
    let n = mergedCache.get(p.id);
    if (!n) {
      n = mergedPanelNotches(d, p, pb.extraNotches);
      mergedCache.set(p.id, n);
    }
    return n;
  };
  const out: FoldFilletItem[] = [];

  // 1 & 2. Grown folds and non-grown hinged folds (tray corners + made-model seams)
  for (const c of Object.values(d.connections)) {
    if (c.grown && c.kind === 'fold') {
      const g = calcGrownFold(d, c);
      if (!g) continue;
      const mP = xf.get(g.P.id), mC = xf.get(g.C.id);
      const nP = getNotches(g.P), nC = getNotches(g.C);
      const zP_out = c.dir === 'up' ? 0 : g.tP;
      const zP_in = c.dir === 'up' ? g.tP : 0;
      const zC_out = 0;
      const zC_in = g.tC;

      const inP = inwardWorld(g.P, g.eP.key);
      const TA = posedDir(mP, [-inP[0], -inP[1], -inP[2]]);
      const TB = posedDir(mC, inwardWorld(g.C, g.eC.key));
      const phi = Math.acos(clamp(TA.dot(TB), -1, 1));
      const concavity = clamp(phi / (Math.PI / 2), 0, 1);

      const idxA = indexOf.get(g.P.id) ?? 0;
      const idxB = indexOf.get(g.C.id) ?? 0;
      const roleA: StageRole = roles.get(g.P.id) ?? 'body';
      const roleB: StageRole = roles.get(g.C.id) ?? 'body';
      const colorA = stageColors(d, g.P.id, idxA, roleA).face;
      const colorB = stageColors(d, g.C.id, idxB, roleB).face;

      // Split spans around any stackTab on parent edge
      const spansP = splitAroundStackTab(g.P, g.eP.key, g.s0P, g.s1P);
      const dirC = segDir(g.eC);
      const Lc = segLength(g.eC);
      const mapToC = (sP: number) => {
        const pLoc = segPoint(g.eP, sP, c.offset);
        const cLoc = toLocal(g.C.frame, toWorld(g.P.frame, pLoc.x, pLoc.y, 0));
        return clamp((cLoc.x - g.eC.a.x) * dirC.x + (cLoc.y - g.eC.a.y) * dirC.y, 0, Lc);
      };

      spansP.forEach(([sa, sb], subIdx) => {
        const depthA = c.offset > 0.05 ? c.offset + g.trimPVirtual : g.trimP;
        const [pA0, pA1] = c.offset > 0.05
          ? [segPoint(g.eP, sa, depthA), segPoint(g.eP, sb, depthA)]
          : pulledEndpoints(g.P, g.eP, sa, sb, g.trimP, nP);

        const ca = mapToC(sa), cb = mapToC(sb);
        const [pB0Raw, pB1Raw] = pulledEndpoints(g.C, g.eC, Math.min(ca, cb), Math.max(ca, cb), g.trimC, nC);
        const [pB0, pB1] = ca <= cb ? [pB0Raw, pB1Raw] : [pB1Raw, pB0Raw];

        const res = buildFilletMeshGeometry({
          A0_out: posedPt(g.P, mP, pA0.x, pA0.y, zP_out),
          A1_out: posedPt(g.P, mP, pA1.x, pA1.y, zP_out),
          A0_in: posedPt(g.P, mP, pA0.x, pA0.y, zP_in),
          A1_in: posedPt(g.P, mP, pA1.x, pA1.y, zP_in),
          TA,
          B0_out: posedPt(g.C, mC, pB0.x, pB0.y, zC_out),
          B1_out: posedPt(g.C, mC, pB1.x, pB1.y, zC_out),
          B0_in: posedPt(g.C, mC, pB0.x, pB0.y, zC_in),
          B1_in: posedPt(g.C, mC, pB1.x, pB1.y, zC_in),
          TB,
          steps: FILLET_SEGMENTS,
          concavity,
          colorA,
          colorB,
        });
        if (res.geom.getAttribute('position').count === 0) {
          res.geom.dispose();
          return;
        }
        out.push({
          key: spansP.length > 1 ? `grown:${c.id}:${subIdx}` : `grown:${c.id}`,
          geom: res.geom,
          apexLine: res.apexLine,
          panelA: g.P.id,
          panelB: g.C.id,
          roleA,
          roleB,
          indexA: idxA,
          indexB: idxB,
          mountain: c.foldDir === 'mountain',
        });
      });
    } else if (!c.grown && c.kind === 'fold' && c.hingeOf) {
      const h = calcHingeFold(d, c);
      if (!h) continue;
      const mS = xf.get(h.S.id), mC = xf.get(h.C.id);
      const nS = getNotches(h.S), nC = getNotches(h.C);

      const inS = inwardWorld(h.S, h.eS.key);
      const TA = posedDir(mS, [-inS[0], -inS[1], -inS[2]]);
      const TB = posedDir(mC, inwardWorld(h.C, h.eC.key));
      const phi = Math.acos(clamp(TA.dot(TB), -1, 1));
      const concavity = clamp(phi / (Math.PI / 2), 0, 1);

      const idxA = indexOf.get(h.S.id) ?? 0;
      const idxB = indexOf.get(h.C.id) ?? 0;
      const roleA: StageRole = roles.get(h.S.id) ?? 'body';
      const roleB: StageRole = roles.get(h.C.id) ?? 'body';
      const colorA = stageColors(d, h.S.id, idxA, roleA).face;
      const colorB = stageColors(d, h.C.id, idxB, roleB).face;

      const spansS = splitAroundStackTab(h.S, h.eS.key, h.s0S, h.s1S);
      const sf = c.seam ? seamFit(h.S, h.eS.key, h.C, h.eC.key) : null;
      const fit = c.seam ? sf : cornerFit(h.S, h.eS.key, h.C, h.eC.key, 1e-6);
      if (!fit) continue;
      const Lc = segLength(h.eC);

      spansS.forEach(([sa, sb], subIdx) => {
        const [pA0, pA1] = pulledEndpoints(h.S, h.eS, sa, sb, h.Lt, nS);
        const ca = clamp(fit.mapB(sa), 0, Lc), cb = clamp(fit.mapB(sb), 0, Lc);
        const [pB0Raw, pB1Raw] = pulledEndpoints(h.C, h.eC, Math.min(ca, cb), Math.max(ca, cb), h.Lt, nC);
        const [pB0, pB1] = ca <= cb ? [pB0Raw, pB1Raw] : [pB1Raw, pB0Raw];

        const res = buildFilletMeshGeometry({
          A0_out: posedPt(h.S, mS, pA0.x, pA0.y, 0),
          A1_out: posedPt(h.S, mS, pA1.x, pA1.y, 0),
          A0_in: posedPt(h.S, mS, pA0.x, pA0.y, h.tS),
          A1_in: posedPt(h.S, mS, pA1.x, pA1.y, h.tS),
          TA,
          B0_out: posedPt(h.C, mC, pB0.x, pB0.y, 0),
          B1_out: posedPt(h.C, mC, pB1.x, pB1.y, 0),
          B0_in: posedPt(h.C, mC, pB0.x, pB0.y, h.tC),
          B1_in: posedPt(h.C, mC, pB1.x, pB1.y, h.tC),
          TB,
          steps: FILLET_SEGMENTS,
          concavity,
          colorA,
          colorB,
        });
        if (res.geom.getAttribute('position').count === 0) {
          res.geom.dispose();
          return;
        }
        out.push({
          key: spansS.length > 1 ? `hinge:${c.id}:${subIdx}` : `hinge:${c.id}`,
          geom: res.geom,
          apexLine: res.apexLine,
          panelA: h.S.id,
          panelB: h.C.id,
          roleA,
          roleB,
          indexA: idxA,
          indexB: idxB,
          mountain: c.foldDir === 'mountain' || h.reflex,
        });
      });
    }
  }

  // 3. Direct hinged Flap3ds (connection flaps + shaped edge flaps)
  const idMap = new Map<string, THREE.Matrix4>();
  const addFlapFillet = (flapKey: string, f: Flap3d, flapRole: StageRole) => {
    const info = findFlapBaseEdge(d, f);
    if (!info) return;
    const { b0, b1, flapInLoc, frame, O } = info;
    const tO = tOf(d, O.id);
    const fT = flapTByKey?.get(flapKey) ?? foldT;

    // Evaluate flap at flat (foldT = 0, owner identity) to recover exact owner edge & face pairing
    const mFlat = flapMatrix(d, f, idMap, 0);
    const zSign = frame.side === 1 ? 1 : -1;
    const flapPt = (m: THREE.Matrix4, q: P2, z: number) => new THREE.Vector3(q.x, q.y, zSign * z).applyMatrix4(m);

    const f0_z0_flat = flapPt(mFlat, b0, f.z0);
    const f0_z1_flat = flapPt(mFlat, b0, f.z1);
    const f1_z0_flat = flapPt(mFlat, b1, f.z0);
    const f1_z1_flat = flapPt(mFlat, b1, f.z1);

    const zMid0_flat = f0_z0_flat.clone().add(f0_z1_flat).multiplyScalar(0.5);
    const zMid1_flat = f1_z0_flat.clone().add(f1_z1_flat).multiplyScalar(0.5);
    const o0Loc = toLocal(O.frame, [zMid0_flat.x, zMid0_flat.y, zMid0_flat.z]);
    const o1Loc = toLocal(O.frame, [zMid1_flat.x, zMid1_flat.y, zMid1_flat.z]);

    // Continuous face pairing: does f.z0 -> f.z1 align with matDir(O.frame) when flat?
    const matO = new THREE.Vector3(...matDir(O.frame));
    const aligned = f0_z1_flat.clone().sub(f0_z0_flat).dot(matO) >= 0;
    const zB_out = aligned ? f.z0 : f.z1;
    const zB_in = aligned ? f.z1 : f.z0;

    // TA in owner-design space = flap inward direction when lying flat beside owner
    const flatInDir = new THREE.Vector3(flapInLoc.x, flapInLoc.y, 0).transformDirection(mFlat).normalize();
    const mO = xf.get(O.id);
    const TA = posedDir(mO, [flatInDir.x, flatInDir.y, flatInDir.z]);

    // Live posed flap endpoints and tangent
    const mFlap = flapMatrix(d, f, xf, fT);
    const TB = new THREE.Vector3(flapInLoc.x, flapInLoc.y, 0).transformDirection(mFlap).normalize();
    const phi = Math.acos(clamp(TA.dot(TB), -1, 1));
    if (phi <= (SOFT_FOLD_DEG * Math.PI) / 180) return;

    const idxA = indexOf.get(O.id) ?? 0;
    const roleA: StageRole = roles.get(O.id) ?? 'body';
    const colorA = stageColors(d, O.id, idxA, roleA).face;
    const colorB = stageColors(d, O.id, idxA, flapRole, -0.04).face;
    const matLive = posedDir(mO, matDir(O.frame));
    const mountain = TB.dot(matLive) < 0;

    // a flap that turns about its seat: its bend is its root swept back to its owner's edge, where any of that sweep
    // shows outside the two boards (a closed carton's flaps lie tight in their walls' tops: none there)
    const seat = flapSeat(d, f);
    if (seat) {
      const mU = flapMatrix(d, f, idMap, fT);
      const r0 = [flapPt(mU, b0, f.z0), flapPt(mU, b0, f.z1)] as [THREE.Vector3, THREE.Vector3];
      const r1 = [flapPt(mU, b1, f.z0), flapPt(mU, b1, f.z1)] as [THREE.Vector3, THREE.Vector3];
      const n = new THREE.Vector3(...matDir(O.frame));
      const oW = new THREE.Vector3(...O.frame.o);
      const away = flatInDir.clone();
      const edge = f0_z0_flat.clone().add(f0_z1_flat).multiplyScalar(0.5);
      const mUi = mU.clone().invert();
      const fzLo = Math.min(zSign * f.z0, zSign * f.z1), fzHi = Math.max(zSign * f.z0, zSign * f.z1);
      const eps = 0.08 * tO;
      const hidden = (p: THREE.Vector3) => {
        const z = p.clone().sub(oW).dot(n);
        if (z > -eps && z < tO + eps && p.clone().sub(edge).dot(away) < eps) return true;
        const l = p.clone().applyMatrix4(mUi);
        return l.z > fzLo - eps && l.z < fzHi + eps && (l.x - b0.x) * flapInLoc.x + (l.y - b0.y) * flapInLoc.y > -eps;
      };
      const turn = (-(f.angle! * fT) * Math.PI) / 180;
      const res = sweptBend(seat, [r0, r1], turn, mO, colorB, colorA, hidden);
      if (!res) return;
      out.push({ key: `flap:${flapKey}`, geom: res.geom, apexLine: res.apexLine, panelA: O.id, panelB: f.panelId, roleA, roleB: flapRole, indexA: idxA, indexB: idxA, mountain });
      return;
    }

    const A0_out = posedPt(O, mO, o0Loc.x, o0Loc.y, 0);
    const A1_out = posedPt(O, mO, o1Loc.x, o1Loc.y, 0);
    const A0_in = posedPt(O, mO, o0Loc.x, o0Loc.y, tO);
    const A1_in = posedPt(O, mO, o1Loc.x, o1Loc.y, tO);

    const B0_out = flapPt(mFlap, b0, zB_out);
    const B1_out = flapPt(mFlap, b1, zB_out);
    const B0_in = flapPt(mFlap, b0, zB_in);
    const B1_in = flapPt(mFlap, b1, zB_in);

    // Owner panels and flap slabs are NOT pulled back, so never shift A backward into O
    // or B forward into f (that would place fillet triangles coplanarly inside O/f and
    // cause Z-fighting). Only emit a fillet when an actual non-penetrating corner/gap
    // exists between O's edge and f's base edge.
    const MA0 = A0_out.clone().add(A0_in).multiplyScalar(0.5);
    const MA1 = A1_out.clone().add(A1_in).multiplyScalar(0.5);
    const MB0 = B0_out.clone().add(B0_in).multiplyScalar(0.5);
    const axVec = MA1.clone().sub(MA0);
    if (axVec.lengthSq() <= 1e-10) return;
    const ax = axVec.normalize();
    const taP = TA.clone().addScaledVector(ax, -TA.dot(ax)).normalize();
    const tbP = TB.clone().addScaledVector(ax, -TB.dot(ax)).normalize();
    const dVec = MB0.clone().sub(MA0);
    const dPerp = dVec.addScaledVector(ax, -dVec.dot(ax));
    const cosP = clamp(taP.dot(tbP), -1, 1);
    const sinP = Math.sqrt(Math.max(0, 1 - cosP * cosP));
    // a flap whose root already meets its owner's edge needs no bridge; one that stands off it (a carton's closing
    // flap lies a board or two inside its wall's top, and swings open about the wall's mid-thickness) is joined to
    // the edge by its bend, rolled over the edge where the root lies back from it
    const gapOf = (B: THREE.Vector3[], A: THREE.Vector3[]) => Math.min(...B.flatMap((b) => A.map((a) => b.distanceTo(a))));
    const gap = Math.max(gapOf([B0_out, B0_in], [A0_out, A0_in]), gapOf([B1_out, B1_in], [A1_out, A1_in]));
    let corner = false;
    if (sinP > 0.15) {
      const det = sinP * sinP;
      const dA = dPerp.dot(taP);
      const dB = dPerp.dot(tbP);
      const alpha = (dA - cosP * dB) / det;
      const beta = (dB - cosP * dA) / det;
      corner = alpha > 0.12 * tO && beta > 0.12 * tO;
    } else corner = dPerp.dot(taP) > 0.12 * tO;
    if (!corner) {
      if (gap <= 0.6 * tO) return;
      // a root that overlaps its owner at the crease (a lock's flap, a glue flap pressed on, a tuck lip) is joined
      // already: a bridge would only run through the board
      const inSlab = (pt: THREE.Vector3, m: THREE.Matrix4 | undefined, fr: Frame, t: number, slack: number) => {
        const l = m ? pt.clone().applyMatrix4(m.clone().invert()) : pt;
        const md = matDir(fr);
        const z = (l.x - fr.o[0]) * md[0] + (l.y - fr.o[1]) * md[1] + (l.z - fr.o[2]) * md[2];
        return z > -slack && z < t + slack;
      };
      const MB1 = B1_out.clone().add(B1_in).multiplyScalar(0.5);
      const ownerHolds = inSlab(MB0, mO, O.frame, tO, 0.25 * tO) && inSlab(MB1, mO, O.frame, tO, 0.25 * tO);
      const behind = dPerp.dot(taP) < -0.12 * tO;
      if (ownerHolds && behind) return;
    }
    // standing off: a straight web from the edge to the root (a bend's tangents would loop back through the boards)
    const web = !corner ? MB0.clone().sub(MA0).addScaledVector(ax, -MB0.clone().sub(MA0).dot(ax)).normalize() : null;

    const concavity = clamp(phi / (Math.PI / 2), 0, 1);

    const build = (dir: THREE.Vector3 | null) => buildFilletMeshGeometry({
      A0_out,
      A1_out,
      A0_in,
      A1_in,
      TA: dir ?? TA,
      B0_out,
      B1_out,
      B0_in,
      B1_in,
      TB: dir ?? TB,
      steps: FILLET_SEGMENTS,
      concavity: dir ? 0 : concavity,
      colorA,
      colorB,
    });
    let res = build(web);
    // a bend that came out folded over itself (a half-open flap whose root sits off its owner's corner): the straight
    // web instead, else none
    if (twisted(res.geom)) {
      res.geom.dispose();
      if (web) return;
      const straight = MB0.clone().sub(MA0).addScaledVector(ax, -MB0.clone().sub(MA0).dot(ax));
      if (straight.lengthSq() < 1e-10) return;
      res = build(straight.normalize());
      if (twisted(res.geom)) {
        res.geom.dispose();
        return;
      }
    }
    if (res.geom.getAttribute('position').count === 0) {
      res.geom.dispose();
      return;
    }

    out.push({
      key: `flap:${flapKey}`,
      geom: res.geom,
      apexLine: res.apexLine,
      panelA: O.id,
      panelB: f.panelId,
      roleA,
      roleB: flapRole,
      indexA: idxA,
      indexB: idxA,
      mountain,
    });
  };

  for (const c of Object.values(d.connections)) {
    c.geom?.flaps3d.forEach((f, i) => {
      const owner = f.owner && d.panels[f.owner] ? f.owner : f.panelId;
      const role: StageRole =
        c.kind === 'glue' || c.kind === 'lock' || c.kind === 'gusset'
          ? 'glue'
          : f.endOf || f.planeOf
            ? 'dust'
            : c.kind === 'closure'
              ? 'tuck'
              : roles.get(owner) ?? 'body';
      addFlapFillet(`${c.id}:${i}`, f, role);
    });
  }
  for (const h of edgeFeatures(d)) {
    h.out.hinged.forEach((f, i) => {
      const role: StageRole = roles.get(h.panelId) ?? 'body';
      addFlapFillet(`${h.panelId}:${h.key}:${i}`, f, role);
    });
  }

  return out;
}

/**
 * Continuous smooth curved rim geometry in `p.frame` local coordinates for a fold-over
 * at ANY `foldT ∈ [0, 1]`, matching `foldOver3d.tsx`'s `swing` matrix exactly.
 *
 * When `pocket === 0`, traces a smooth arc of outer radius `t` around `(q = t, z_mat = t)`.
 * When `pocket > 0`, traces Arc 1 (0..psi/2, radius `t`), a tangent flat pocket bridge of
 * exact length `pocket * sin(psi/2)` (flush at `q = 0` when `foldT = 1`), and Arc 2
 * (psi/2..psi, radius `t`), seamlessly bridging the pulled-back wall (`q = t`) to the
 * swung liner at every `foldT`. Splits cleanly around `p.stackTab` if present.
 */
export function buildFoldOverRimGeometry(p: Panel, g: FoldOverGeom, t: number, foldT: number): THREE.BufferGeometry {
  const k = clamp(foldT, 0, 1);
  const psi = k * Math.PI;
  if (psi <= 1e-4 || t <= 1e-6) return emptyFilletGeom();

  const { e, r0, r1, z0 } = g.liner;
  const spans = splitAroundStackTab(p, e.key, r0, r1);
  if (!spans.length) return emptyFilletGeom();

  const dir = segDir(e), inw = segInward(e);
  const side = p.frame.side;
  const pocket = Math.max(0, z0 - t);

  // Local frame basis in p.frame coords: U along edge, I inward, M into material
  const U = new THREE.Vector3(dir.x, dir.y, 0);
  const I = new THREE.Vector3(inw.x, inw.y, 0);
  const M = new THREE.Vector3(0, 0, side);

  const halfSteps = Math.max(3, Math.ceil((FILLET_SEGMENTS * k) / 2));
  const fullSteps = Math.max(4, Math.ceil(FILLET_SEGMENTS * 1.6 * k));
  const concavity = clamp(psi / (Math.PI / 2), 0, 1);

  type Slice = { out: THREE.Vector3; inn: THREE.Vector3; nOut: THREE.Vector3; aoIn: number };

  const buildProfile = (s: number): Slice[] => {
    const base = new THREE.Vector3(e.a.x + dir.x * s, e.a.y + dir.y * s, 0);
    const c1 = base.clone().addScaledVector(I, t).addScaledVector(M, t);
    const outNormal = (alpha: number) =>
      new THREE.Vector3().addScaledVector(I, -Math.sin(alpha)).addScaledVector(M, -Math.cos(alpha)).normalize();

    if (pocket <= 1e-5) {
      const slices: Slice[] = [];
      for (let i = 0; i <= fullSteps; i++) {
        const a = (psi * i) / fullSteps;
        const nOut = outNormal(a);
        slices.push({
          out: c1.clone().addScaledVector(nOut, t),
          inn: c1.clone(),
          nOut,
          aoIn: 1.0,
        });
      }
      return slices;
    }

    // Pivot of swing is at (q = t, z_mat = t + pocket / 2); exact swung inner pivot of liner is C2:
    const halfPsi = psi / 2;
    const bridgeLen = pocket * Math.sin(halfPsi);
    const bridgeDir = new THREE.Vector3().addScaledVector(I, -Math.cos(halfPsi)).addScaledVector(M, Math.sin(halfPsi));
    const c2 = c1.clone().addScaledVector(bridgeDir, bridgeLen);

    const slices: Slice[] = [];
    // Arc 1: alpha ∈ [0, halfPsi] centered at C1
    for (let i = 0; i <= halfSteps; i++) {
      const a = (halfPsi * i) / halfSteps;
      const nOut = outNormal(a);
      slices.push({
        out: c1.clone().addScaledVector(nOut, t),
        inn: c1.clone(),
        nOut,
        aoIn: 1.0,
      });
    }
    // Bridge midpoint (for smooth pocket inner AO dip) and end at C2
    const nBridge = outNormal(halfPsi);
    if (bridgeLen > 1e-5) {
      const cMid = c1.clone().lerp(c2, 0.5);
      slices.push({
        out: cMid.clone().addScaledVector(nBridge, t),
        inn: cMid,
        nOut: nBridge.clone(),
        aoIn: 1.0 - 0.22 * concavity,
      });
      slices.push({
        out: c2.clone().addScaledVector(nBridge, t),
        inn: c2.clone(),
        nOut: nBridge.clone(),
        aoIn: 1.0,
      });
    }
    // Arc 2: alpha ∈ (halfPsi, psi] centered at C2
    for (let i = 1; i <= halfSteps; i++) {
      const a = halfPsi + (halfPsi * i) / halfSteps;
      const nOut = outNormal(a);
      slices.push({
        out: c2.clone().addScaledVector(nOut, t),
        inn: c2.clone(),
        nOut,
        aoIn: 1.0,
      });
    }
    return slices;
  };

  // Two-pass emission so Group 0 holds all curved faces across all spans and Group 1 holds all end caps
  const spanData = spans.map(([sa, sb]) => ({ p0: buildProfile(sa), p1: buildProfile(sb) }));
  const builder = new FilletBuilder(false);

  // Group 0: outer curved face + inner bridge face (where inner points differ)
  for (const { p0, p1 } of spanData) {
    for (let i = 0; i < p0.length - 1; i++) {
      const a0 = p0[i], a1 = p0[i + 1];
      const b0 = p1[i], b1 = p1[i + 1];
      builder.pushQuad(
        a0.out, a1.out, b1.out, b0.out,
        a0.nOut, a1.nOut, b1.nOut, b0.nOut,
        1.0, 1.0, 1.0, 1.0,
      );
      if (a0.inn.distanceToSquared(a1.inn) > 1e-10) {
        const nIn0 = a0.nOut.clone().negate();
        const nIn1 = a1.nOut.clone().negate();
        builder.pushQuad(
          a0.inn, b0.inn, b1.inn, a1.inn,
          nIn0, nIn0, nIn1, nIn1,
          a0.aoIn, a0.aoIn, a1.aoIn, a1.aoIn,
        );
      }
    }
  }
  const faceVertCount = builder.vertexCount;

  // Group 1: left (-U) and right (+U) end caps
  const leftN = U.clone().negate();
  const rightN = U.clone();
  for (const { p0, p1 } of spanData) {
    for (let i = 0; i < p0.length - 1; i++) {
      // Left cap
      const a0 = p0[i], a1 = p0[i + 1];
      if (a0.inn.distanceToSquared(a1.inn) <= 1e-10) {
        builder.pushTri(a0.inn, a0.out, a1.out, leftN, leftN, leftN, 1.0, 1.0, 1.0);
      } else {
        builder.pushQuad(a0.out, a1.out, a1.inn, a0.inn, leftN, leftN, leftN, leftN, 1.0, 1.0, 1.0, 1.0);
      }
      // Right cap
      const b0 = p1[i], b1 = p1[i + 1];
      if (b0.inn.distanceToSquared(b1.inn) <= 1e-10) {
        builder.pushTri(b0.inn, b1.out, b0.out, rightN, rightN, rightN, 1.0, 1.0, 1.0);
      } else {
        builder.pushQuad(b0.out, b0.inn, b1.inn, b1.out, rightN, rightN, rightN, rightN, 1.0, 1.0, 1.0, 1.0);
      }
    }
  }

  return builder.build(faceVertCount);
}
