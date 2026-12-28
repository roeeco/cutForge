// Pieces: one connected flat outline to cut. Panels joined by folds form one
// flat net (unfolded about their fold lines); everything else is separate.
import { netSlits, type NetHinge, type NetPart, type Slit } from './netSlits';
import { dashes, lineContours, lineDashes } from './lines';
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping';
import { safeDifference, safeIntersection, safeUnion } from '../geom/clip';
import type { Connection, Design, MaterialProfile, P2, Panel } from './types';
import type { EdgeArg } from './edges';
import type { TaggedContour, Xform2 } from '../geom/types';
import { applyX, composeX, flattenContour, IDENTITY, pointInPolygon, polygonArea, polygonContour, xformContour, L } from '../geom/vec';
import { holeCuts, ownOutline } from './outline';
import { throughRegions } from './through';
import { edgeInwardLocal, edgeLocal, matDir, toWorld } from './frame';
import { v3dot, v3sub } from '../geom/v3';
import { findEdge, segInward } from './edges';
import { foldLay } from './crease';
import { cornerDepths, cornerFit } from './seams';
import { seamFit, type SeamFit } from './seamFold';
import { SOFT_FOLD } from './foldRules';
import { cleanPolygon, detailContours, flatAdds, panelExtras, panelNotches, panelOutlines } from './geometry';
import { panelCellGrid } from './cellGrid';
import { matIdOf, matOf, tOf } from './materials';
import { constructionSet } from './place';
import { bandOf, type Band } from './bands';
import { flatSeam, wingLength, wingStrip } from './wings';
import { applyKeySplit, keyCutNear, planKeySplit, type KeyPlan } from './keySplit';
import { profileOf } from './materials';

export type NetPanel = { panelId: string; xf: Xform2 };
/**
 * One connected outline to cut. A panel (or folded net) that its cuts split
 * into several fragments gives one piece per fragment: the largest keeps the
 * net's key, the others are `<key>@2`, `<key>@3` …; `frag` numbers them.
 * `@` is never part of a panel id (wall-set members are `<wall>~n`, split
 * edges `<edge>#n`), so a fragment key never names another piece.
 */
export type Piece = { key: string; panels: NetPanel[]; contours: TaggedContour[]; frag?: { i: number; n: number } };

export { FRAG_SEP, pieceRoot, placementPiece } from './keys';
import { FRAG_SEP, pieceRoot } from './keys';

/** Rigid unfolding of a folded child into its parent's coordinates. */
export function foldXform(parent: Pick<Panel, 'w' | 'h' | 'sketch'>, edge: EdgeArg, allowance: number, s0 = 0): Xform2 {
  const [A0, B] = edgeLocal(parent, edge);
  const l = Math.hypot(B.x - A0.x, B.y - A0.y);
  const U = { x: (B.x - A0.x) / l, y: (B.y - A0.y) / l };
  // a child on part of the edge starts s0 along it
  const A = s0 ? { x: A0.x + U.x * s0, y: A0.y + U.y * s0 } : A0;
  const i = edgeInwardLocal(parent, edge);
  const O = { x: -i.x, y: -i.y };
  const det = U.x * O.y - U.y * O.x;
  const tx = A.x + O.x * allowance, ty = A.y + O.y * allowance;
  // child x runs along U and child y along O (outward); mirror when that is a reflection
  return det > 0 ? { tx, ty, rot: Math.atan2(U.y, U.x) } : { tx, ty, rot: Math.atan2(-U.y, -U.x), mirror: true };
}

/** A fold in a net: the panel that stays (`parent`) and the one folded off it (`child`). Grown folds, and tray corners made folds (milestone 35). */
export type NetFold = { id: string; parent: string; child: string; xf: (d: Design) => Xform2 | null };

/**
 * A fold connection that still folds: both panels exist, both edges exist and
 * the connection is not broken. A fold whose parent edge went (a cut across
 * it, a deleted point) does not fold: its child is cut as a net of its own
 * and shown as broken (BUGFIX_PLAN B1).
 */
export function foldHolds(d: Design, c: Connection): boolean {
  if (c.kind !== 'fold' || c.broken) return false;
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!A || !B) return false;
  return !!findEdge(A, c.a.edge) && !!findEdge(B, c.b.edge);
}

/** Where a grown fold lays its child in the parent's flat frame (also for a fold cut into two pieces, milestone 69). */
export function grownFoldXform(d: Design, c: Connection): Xform2 {
  // a fold with a radius (milestone 63): the band's developed width lies between the cut-back panels
  const b = bandOf(d, c);
  // a crease (the overhaul of 19 November): the child lies where its mid-plane unfolds about the crease
  const P = d.panels[c.a.panelId], C = d.panels[c.b.panelId];
  const al = b ? b.lb - b.trimP - b.trimC : C ? foldLay(d, P, c.a.edge, C, c.b.edge).a : matOf(d, c.a.panelId).foldAllowance;
  return foldXform(P, c.a.edge, al, c.span && !c.trayId ? Math.min(...c.span) : 0);
}

/** Every fold joining two panels into one net. */
export function netFolds(d: Design): NetFold[] {
  const out: NetFold[] = [];
  for (const c of Object.values(d.connections)) {
    if (!foldHolds(d, c)) continue;
    if (c.grown)
      out.push({
        id: c.id,
        parent: c.a.panelId,
        child: c.b.panelId,
        xf: (dd) => grownFoldXform(dd, c),
      });
    else if (c.wing) {
      // round a tray's rounded corner in one piece (milestone 64): the next wall continues past the band
      out.push({
        id: c.id,
        parent: c.a.panelId,
        child: c.b.panelId,
        xf: (dd) => {
          const L = wingLength(dd, c);
          const A = dd.panels[c.a.panelId], B = dd.panels[c.b.panelId];
          const eA = A && findEdge(A, 'e1'), eB = B && findEdge(B, 'e3');
          return L > 0 && eA && eB ? { tx: eA.a.x + L - eB.b.x, ty: 0, rot: 0 } : null;
        },
      });
    } else if (c.hingeOf) {
      const child = c.hingeOf, parent = child === c.a.panelId ? c.b.panelId : c.a.panelId;
      const pe = child === c.a.panelId ? c.b.edge : c.a.edge, ce = child === c.a.panelId ? c.a.edge : c.b.edge;
      out.push({ id: c.id, parent, child, xf: (dd) => cornerFoldXform(dd, parent, pe, child, ce, !!c.seam) });
    }
  }
  return out;
}

/**
 * Unfolding a wall hinged off its neighbour's side edge (a tray corner made a
 * fold): the child's edge lies along the parent's edge, the fold allowance out
 * from it, the child beyond it (its edge cut back by the corner, so its
 * material starts at the allowance).
 */
export function cornerFoldXform(d: Design, parentId: string, pe: string, childId: string, ce: string, seam = false): Xform2 | null {
  const P = d.panels[parentId], C = d.panels[childId];
  // a made model's seam fold (milestone 123): any dihedral, the same unfolding
  const fit = P && C ? (seam ? seamFit(P, pe, C, ce) : cornerFit(P, pe, C, ce, 1e-6)) : null;
  if (!P || !C || !fit) return null;
  const [aP, bP] = edgeLocal(P, pe), [aC, bC] = edgeLocal(C, ce);
  const lp = Math.hypot(bP.x - aP.x, bP.y - aP.y), lc = Math.hypot(bC.x - aC.x, bC.y - aC.y);
  const dP = { x: (bP.x - aP.x) / lp, y: (bP.y - aP.y) / lp }, dC = { x: (bC.x - aC.x) / lc, y: (bC.y - aC.y) / lc };
  const iP = edgeInwardLocal(P, pe), iC = edgeInwardLocal(C, ce);
  // s along P's edge meets s' = mapB(s) along C's: the slope is ±1
  const k = fit.mapB(fit.s0 + 1) - fit.mapB(fit.s0) >= 0 ? 1 : -1;
  const tgtD = { x: dP.x * k, y: dP.y * k }, tgtI = { x: -iP.x, y: -iP.y };
  const cross = (u: P2, v: P2) => u.x * v.y - u.y * v.x;
  const mirror = Math.sign(cross(dC, iC)) !== Math.sign(cross(tgtD, tgtI));
  const src = mirror ? { x: -dC.x, y: dC.y } : dC;
  const rot = Math.atan2(tgtD.y, tgtD.x) - Math.atan2(src.y, src.x);
  // the child's (uncut) edge where its mid-plane unfolds about the crease in the corner's middle
  const off = foldLay(d, P, pe, C, ce).a;
  const from = { x: aC.x + dC.x * fit.mapB(fit.s0), y: aC.y + dC.y * fit.mapB(fit.s0) };
  const to = { x: aP.x + dP.x * fit.s0 - iP.x * off, y: aP.y + dP.y * fit.s0 - iP.y * off };
  const r = applyX({ tx: 0, ty: 0, rot, mirror: mirror || undefined }, from);
  return { tx: to.x - r.x, ty: to.y - r.y, rot, mirror: mirror || undefined };
}

/** Panel groups joined by folds, each listed from its root (the earliest panel). */
export function netGroups(d: Design): NetPanel[][] {
  const folds = netFolds(d);
  const inNet = new Set<string>();
  const groups: NetPanel[][] = [];
  // construction guides are never cut (milestone 28)
  const guides = constructionSet(d);
  const grow = (id: string) => {
    const group: NetPanel[] = [{ panelId: id, xf: IDENTITY }];
    inNet.add(id);
    for (let i = 0; i < group.length; i++) {
      const { panelId, xf } = group[i];
      for (const f of folds) {
        if (f.parent !== panelId || inNet.has(f.child)) continue;
        const x = f.xf(d);
        if (!x) continue;
        group.push({ panelId: f.child, xf: composeX(xf, x) });
        inNet.add(f.child);
      }
    }
    groups.push(group);
  };
  // a fold child is reached from its parent
  for (const id of d.order) if (d.panels[id] && !inNet.has(id) && !guides.has(id) && !folds.some((f) => f.child === id)) grow(id);
  // a strip bent all round and keyed in the middle of a wall (4d(ii)): laid out from that wall, its closing band last
  for (const t of Object.values(d.trays ?? {})) {
    const id = flatSeam(d, t)?.wall;
    if (id && d.panels[id] && !inNet.has(id) && !guides.has(id)) grow(id);
  }
  // a fold child its parent could not unfold (or one in a fold cycle) is cut on its own, never lost
  for (const id of d.order) if (d.panels[id] && !inNet.has(id) && !guides.has(id)) grow(id);
  return groups;
}

const toRing = (pts: P2[]): [number, number][] => {
  const ccw = polygonArea(pts) >= 0 ? pts : [...pts].reverse();
  // snap to a 1e-7 mm grid so panels that touch exactly also touch after transforms
  const q = (x: number) => Math.round(x * 1e7) / 1e7;
  return ccw.map((p) => [q(p.x), q(p.y)]);
};

/**
 * Points closer than 1e-4 mm to the previous one are float noise (a fold strip's overlap on a sloped
 * edge leaves 1e-8 .. 1e-5 mm segments after the union): they are dropped (BUGFIX_PLAN B12).
 */
function dropMicro(pts: P2[]): P2[] {
  const out: P2[] = [];
  for (const q of pts) if (!out.length || Math.hypot(q.x - out[out.length - 1].x, q.y - out[out.length - 1].y) >= 1e-4) out.push(q);
  while (out.length > 3 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-4) out.pop();
  return out;
}

/**
 * Sculpture designs (milestone 120, ported from `claude/guided-mode`'s milestones 51 and 60):
 * an outcome whose parts are not the design's boards (the waffle's slices, when it joins)
 * registers its hooks here when its code loads, so box designs never load the shape kernel.
 * An outcome made into ordinary panels and connections (*Fold it*, *Build from boards*)
 * registers none: its pieces are the boards'. `partOf` names the part a piece key belongs to.
 */
export type OutcomeHooks = {
  thumb?: (d: Design) => string | null;
  checks?: (d: Design) => import('./validate').Issue[];
  pieces: (d: Design) => Piece[];
  partOf?: (d: Design, pieceKey: string) => { group: string; id: string; label: string } | null;
  /** The printed plan's lines (W5): each piece's place in the assembly, and one note for every page (the fit, the order). */
  spec?: (d: Design, t: (k: string, v?: Record<string, string | number>) => string) => { line: (pieceKey: string) => string | null; note: string | null } | null;
};
const outcomeHooksById = new Map<string, OutcomeHooks>();
export function registerOutcome(id: string, h: OutcomeHooks) {
  outcomeHooksById.set(id, h);
}
/** The hooks of a design's outcome, or null (no outcome yet, an outcome made of boards, or hooks not loaded). */
export const outcomeHooks = (d: Pick<Design, 'outcome'>): OutcomeHooks | null => (d.outcome ? outcomeHooksById.get(d.outcome) ?? null : null);

export function buildPieces(d: Design): Piece[] {
  // a sculpture with its own hooks cuts what they make; otherwise its boards (none before Make)
  const h = d.kind === 'waffle' ? outcomeHooks(d) : null;
  if (h) return h.pieces(d);
  return netGroups(d).flatMap((g) => groupPieces(d, g));
}

/** One panel on its own (solo view): its outline, joints and details, no fold partners. */
export function panelPiece(d: Design, panelId: string): Piece {
  const ps = groupPieces(d, [{ panelId, xf: IDENTITY }]);
  return ps.length === 1 ? ps[0] : { ...ps[0], contours: ps.flatMap((p) => p.contours), frag: undefined };
}

/**
 * The strip a fold adds between its two panels in the flat net, in the parent
 * panel's local coordinates: the fold allowance along the edge where they
 * meet, with its score line along the middle (PACKAGING_PLAN.md §4.3; one
 * function for grown folds and for tray corners made folds). Null when the
 * fold no longer has its edges.
 */
/** A bend pattern's cut path as a contour (milestone 66): a wave slit open, a diamond a closed hole. */
function pathContour(pts: P2[], closed: boolean, ref: { panelId: string; foldId?: string }): TaggedContour {
  const segs = pts.slice(0, closed ? pts.length : pts.length - 1).map((p, i) => L(p, pts[(i + 1) % pts.length]));
  return { op: 'cut', role: closed ? 'hole' : 'line', contour: { closed, segs }, ref: closed ? { ...ref, pattern: true } : ref };
}

export type FoldStrip = { parent: string; child: string; strip: P2[] | null; scores: { a: P2; b: P2 }[]; cuts?: { a: P2; b: P2 }[]; paths?: { pts: P2[]; closed: boolean }[]; /** Where the two join with no score: flat, or bending by itself. */ flat?: { a: P2; b: P2 } };

/** A band's strip in the net (milestone 63): its developed width beyond the parent's cut-back edge, with its pattern's scores and slits. */
function bandStrip(P: Panel, pe: string, A0: P2, B0: P2, b: Band): FoldStrip {
  const l = Math.hypot(B0.x - A0.x, B0.y - A0.y), ux = (B0.x - A0.x) / l, uy = (B0.y - A0.y) / l;
  const i = edgeInwardLocal(P, pe);
  // band coordinates (x across from the parent's cut-back edge, outward; y along the edge from the span's start) to the parent's
  const at = (x: number, y: number): P2 => {
    const s = b.span[0] + y, depth = b.trimP - x;
    return { x: A0.x + ux * s + i.x * depth, y: A0.y + uy * s + i.y * depth };
  };
  const L = b.span[1] - b.span[0], ov = 1e-5;
  const strip = [at(-ov, 0), at(-ov, L), at(b.lb + ov, L), at(b.lb + ov, 0)];
  const map = (q: { a: { x: number; y: number }; b: { x: number; y: number } }) => ({ a: at(q.a.x, q.a.y), b: at(q.b.x, q.b.y) });
  return { parent: P.id, child: b.child, strip, scores: b.pattern.lines.scores.map(map), cuts: b.pattern.lines.cuts.map(map), paths: b.pattern.lines.paths.map((q) => ({ pts: q.pts.map((p) => at(p.x, p.y)), closed: q.closed })) };
}

export function foldBand(d: Design, c: Connection): FoldStrip | null {
  let parentId: string, child: string, pe: string, A: P2, B: P2, ov: number;
  // a made seam folded within SOFT_FOLD of flat bends by itself: kept one piece, not scored
  let soft = false;
  if (c.wing) return wingStrip(d, c);
  if (!c.grown) {
    // a tray corner made a fold (milestone 35): the strip runs along the stay-put wall's side edge, where the two meet
    child = c.hingeOf!;
    parentId = child === c.a.panelId ? c.b.panelId : c.a.panelId;
    pe = child === c.a.panelId ? c.b.edge : c.a.edge;
    const ce = child === c.a.panelId ? c.a.edge : c.b.edge;
    const P = d.panels[parentId], C = child ? d.panels[child] : undefined;
    const fit = P && C ? (c.seam ? seamFit(P, pe, C, ce) : cornerFit(P, pe, C, ce, 1e-6)) : null;
    if (!P || !fit) return null;
    soft = !!c.seam && Math.abs((fit as SeamFit).dihedral - 180) < SOFT_FOLD;
    const [A0, B0] = edgeLocal(P, pe);
    const l = Math.hypot(B0.x - A0.x, B0.y - A0.y), ux = (B0.x - A0.x) / l, uy = (B0.y - A0.y) / l;
    A = { x: A0.x + ux * fit.s0, y: A0.y + uy * fit.s0 };
    B = { x: A0.x + ux * fit.s1, y: A0.y + uy * fit.s1 };
    ov = 1e-5;
  } else {
    parentId = c.a.panelId;
    child = c.b.panelId;
    pe = c.a.edge;
    const P = d.panels[parentId];
    if (!P) return null;
    [A, B] = edgeLocal(P, pe);
    const band = bandOf(d, c);
    if (band) return bandStrip(P, pe, A, B, band);
    if (c.span && !c.trayId) {
      // the fold strip runs along the part of the edge the child stands on
      const l = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / l, uy = (B.y - A.y) / l;
      const [s0, s1] = [Math.min(...c.span), Math.max(...c.span)];
      [A, B] = [{ x: A.x + ux * s0, y: A.y + uy * s0 }, { x: A.x + ux * s1, y: A.y + uy * s1 }];
    }
    // on a sloped edge the strip overlaps both panels a hair, so the union joins them despite float noise
    ov = Math.abs(B.x - A.x) > 1e-9 && Math.abs(B.y - A.y) > 1e-9 ? 1e-5 : 0;
  }
  const P = d.panels[parentId], C = d.panels[child];
  const i = edgeInwardLocal(P, pe);
  const off = (q: P2, k: number) => ({ x: q.x - i.x * k, y: q.y - i.y * k });
  // the score on the crease, the strip only where the child's material starts out from the edge (a fold allowance)
  const ce = c.grown ? c.b.edge : child === c.a.panelId ? c.a.edge : c.b.edge;
  const lay = C ? foldLay(d, P, pe, C, ce) : { a: 0, score: 0 };
  // a seam fold is never cut back: its crease takes up the thickness (milestone 123)
  const cut = c.seam ? 0 : !c.grown && C ? cornerDepths(tOf(d, parentId), cornerFit(P, pe, C, ce, 1e-6)!, tOf(d, child)).depth : 0;
  const start = lay.a + cut;
  // both run only along the stretch the child's material attaches (a wall cut back at a corner stops short of it)
  if (c.grown && C) [A, B] = childStretch(d, P, pe, C, ce, A, B);
  // no allowance on a sloped edge: still a hairline strip, so the union joins the two despite float noise
  const strip = start > 1e-9 || (ov > 0 && start > -1e-9) ? [off(A, -ov), off(B, -ov), off(B, Math.max(0, start) + ov), off(A, Math.max(0, start) + ov)] : null;
  return { parent: parentId, child, strip, scores: soft ? [] : [{ a: off(A, -lay.score), b: off(B, -lay.score) }], ...(soft ? { flat: { a: A, b: B } } : {}) };
}

/**
 * The part of the parent's edge segment A → B a grown child's material meets:
 * the child's notched outline along its own edge, carried onto the parent's
 * (a grown child's edge runs the same way from the span's start).
 */
function childStretch(d: Design, P: Panel, pe: string, C: Panel, ce: string, A: P2, B: P2): [P2, P2] {
  const e = findEdge(C, ce);
  if (!e) return [A, B];
  const L = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) || 1;
  const dir = { x: (e.b.x - e.a.x) / L, y: (e.b.y - e.a.y) / L }, inw = segInward(e);
  let lo = Infinity, hi = -Infinity;
  for (const ring of panelOutlines(C, panelNotches(d, C)))
    for (const q of ring) {
      const v = { x: q.x - e.a.x, y: q.y - e.a.y };
      if (Math.abs(v.x * inw.x + v.y * inw.y) > 1e-6) continue;
      const s = v.x * dir.x + v.y * dir.y;
      lo = Math.min(lo, s);
      hi = Math.max(hi, s);
    }
  const lp = Math.hypot(B.x - A.x, B.y - A.y);
  if (!(hi > lo) || lp < 1e-9) return [A, B];
  const s0 = Math.max(0, lo), s1 = Math.min(lp, hi);
  if (s1 - s0 < 1e-6) return [A, B];
  const at = (s: number): P2 => ({ x: A.x + ((B.x - A.x) / lp) * s, y: A.y + ((B.y - A.y) / lp) * s });
  return [at(s0), at(s1)];
}

/**
 * Which face of the sheet a board's material side is on in a piece: 1 when it
 * is the face the box's own folds turn towards (the scored face: a base's
 * walls fold up towards it), -1 the other. Pieces are cut in their boards'
 * own coordinates; a board whose frame is mirrored there (a lid, turned over
 * onto its box) has its material on the other face.
 */
export function faceOf(d: Design, panelId: string, xf: Xform2): 1 | -1 {
  const side = d.panels[panelId]?.frame.side ?? 1;
  return (xf.mirror ? -side : side) as 1 | -1;
}

/** Does a fold's child lie on its parent's material side (1) or the other (-1)? */
export function foldToward(d: Design, parentId: string, childId: string): 1 | -1 {
  const P = d.panels[parentId], C = d.panels[childId];
  if (!P || !C) return 1;
  const cc = toWorld(C.frame, C.w / 2, C.h / 2, tOf(d, childId) / 2);
  return v3dot(v3sub(cc, P.frame.o), matDir(P.frame)) >= tOf(d, parentId) / 2 ? 1 : -1;
}

/**
 * How folds that bend away from the scored face are cut, on every board that folds: creased like the rest, unless the
 * Cut plan's choice perforates them. (Greyboard and corrugated were perforated there by default until 22 December 2026:
 * the owner found perforated folds too fragile.)
 */
export const backFoldOf = (d: Pick<Design, 'backFold'>): 'score' | 'perf' => d.backFold ?? 'score';

/** A fold's parent and child boards (the parent's net carries the fold's strip). */
function foldEnds(c: Connection): { parent: string; child: string } {
  return { parent: c.grown ? c.a.panelId : c.hingeOf === c.a.panelId ? c.b.panelId : c.a.panelId, child: c.grown ? c.b.panelId : c.hingeOf! };
}

/** A fold left automatic that bends away from its parent's scored face, laid this way (whatever the board). */
function foldsBack(d: Design, c: Connection, parentXf: Xform2): boolean {
  if (c.kind !== 'fold' || c.crease || c.wing || bandOf(d, c)) return false;
  const { parent, child } = foldEnds(c);
  return foldToward(d, parent, child) * faceOf(d, parent, parentXf) < 0;
}

/** How a fold's crease is cut: the student's own choice for it, else a score (null), or a perforation where it folds away from the scored face and the Cut plan perforates those (`backFoldOf`). */
export function creaseOf(d: Design, c: Connection, parentXf: Xform2): 'perf' | 'cutcrease' | null {
  if (c.kind !== 'fold') return null;
  if (c.crease === 'score') return null;
  if (c.crease) return c.crease;
  return backFoldOf(d) === 'perf' && foldsBack(d, c, parentXf) ? 'perf' : null;
}

/**
 * How many crease lines bend away from their scored face (folds left automatic, and flaps such as a lid's rims): the
 * lines the Cut plan's *Score* or *Perforate* choice changes. Zero: the choice has nothing to change, and is not shown.
 */
export function backFoldCount(d: Design): number {
  if (d.kind === 'waffle' && outcomeHooks(d)) return 0;
  const folds = Object.values(d.connections).filter((c) => (c.grown || c.hingeOf || c.wing) && foldHolds(d, c));
  let n = 0;
  for (const group of netGroups(d)) {
    const ids = new Set(group.map((g) => g.panelId));
    for (const { panelId, xf } of group) for (const s of panelExtras(d, d.panels[panelId]).scores) if (s.toward && s.toward * faceOf(d, panelId, xf) < 0) n++;
    for (const c of folds) {
      if (!ids.has(c.a.panelId) || !ids.has(c.b.panelId)) continue;
      const band = foldBand(d, c);
      const gx = band && group.find((g) => g.panelId === band.parent);
      if (band && gx && foldsBack(d, c, gx.xf)) n += band.scores.length;
    }
  }
  return n;
}

/** A perforation from a to b (piece coordinates), as a material's dashes on the CUT layer. */
function perfContours(d: Design, panelId: string, a: P2, b: P2, ref: { panelId: string; foldId?: string }): TaggedContour[] {
  const [cut, tie] = lineDashes(matOf(d, panelId)).perf;
  return dashes([a, b], cut, tie, true).map((k) => ({ op: 'cut', role: 'line', contour: { closed: false, segs: [L(k[0], k[k.length - 1])] }, ref }));
}

/**
 * Deduplicate collinear overlapping continuous score segments on a single piece so each
 * foldable span has exactly one owner (zero duplicate score travel in preview, SVG, and DXF).
 * Leaves perforations, cut-creases, slits, and non-overlapping panel picking refs untouched.
 */
function dedupeCollinearScores(contours: TaggedContour[]): TaggedContour[] {
  type Interval = { s0: number; s1: number };
  type LineRec = { o: P2; d: P2; taken: Interval[] };
  const lines: LineRec[] = [];
  const out: TaggedContour[] = [];
  const EPS_ANG = 1e-5;
  const EPS_OFF = 1e-3;
  const EPS_LEN = 1e-4;

  const findLine = (a: P2, b: P2): { rec: LineRec; s0: number; s1: number; rev: boolean } | null => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < EPS_LEN) return null;
    const ux = dx / len, uy = dy / len;
    for (const rec of lines) {
      const cr = Math.abs(rec.d.x * uy - rec.d.y * ux);
      if (cr > EPS_ANG) continue;
      const off = Math.abs((a.x - rec.o.x) * -rec.d.y + (a.y - rec.o.y) * rec.d.x);
      if (off > EPS_OFF) continue;
      const sa = (a.x - rec.o.x) * rec.d.x + (a.y - rec.o.y) * rec.d.y;
      const sb = (b.x - rec.o.x) * rec.d.x + (b.y - rec.o.y) * rec.d.y;
      return sa <= sb ? { rec, s0: sa, s1: sb, rev: false } : { rec, s0: sb, s1: sa, rev: true };
    }
    const rec: LineRec = { o: a, d: { x: ux, y: uy }, taken: [] };
    lines.push(rec);
    return { rec, s0: 0, s1: len, rev: false };
  };

  for (const c of contours) {
    if (c.op !== 'score' || c.contour.closed || c.contour.segs.length !== 1 || c.contour.segs[0].k !== 'L') {
      out.push(c);
      continue;
    }
    const seg = c.contour.segs[0];
    const match = findLine(seg.a, seg.b);
    if (!match) continue;
    const { rec, s0, s1 } = match;
    // Subtract already-taken intervals from [s0, s1]
    let rem: Interval[] = [{ s0, s1 }];
    for (const t of rec.taken) {
      const next: Interval[] = [];
      for (const r of rem) {
        if (t.s1 <= r.s0 + EPS_LEN || t.s0 >= r.s1 - EPS_LEN) {
          next.push(r);
        } else {
          if (r.s0 < t.s0 - EPS_LEN) next.push({ s0: r.s0, s1: t.s0 });
          if (t.s1 < r.s1 - EPS_LEN) next.push({ s0: t.s1, s1: r.s1 });
        }
      }
      rem = next;
    }
    for (const r of rem) {
      if (r.s1 - r.s0 <= EPS_LEN) continue;
      rec.taken.push(r);
      const pa: P2 = { x: rec.o.x + rec.d.x * r.s0, y: rec.o.y + rec.d.y * r.s0 };
      const pb: P2 = { x: rec.o.x + rec.d.x * r.s1, y: rec.o.y + rec.d.y * r.s1 };
      out.push({ ...c, contour: { closed: false, segs: [L(pa, pb)] } });
    }
  }
  return out;
}

/**
 * A sliver of board across a sloped fold line (none for a square one, whose sides meet exactly). It reaches to within
 * `dropMicro`'s length of the fold's ends: stopping short, it left the outline a slit of no width there, which no kerf
 * compensation can follow.
 */
function foldTie(a: P2, b: P2): P2[][] {
  const l = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
  if (!(l > 1) || Math.abs(ux * uy) < 1e-9) return [];
  const w = 1e-5, e = 5e-5;
  const at = (s: number, k: number): P2 => ({ x: a.x + ux * s - uy * k, y: a.y + uy * s + ux * k });
  return [[at(e, -w), at(l - e, -w), at(l - e, w), at(e, w)]];
}

/**
 * That sliver along every sloped line where something added to a board (a flap) meets its outline, or another addition.
 * Not along the crease: a glue flap's lies in the board, half its thickness from where the two meet, so there it held
 * nothing, and stuck out past the ends of a flap folded round the outside. (The owner's box with a leaning wall,
 * 25 December 2026: the wall beside it has a sloped side, and the outline ran in along its glue flap's foot, or cut the
 * flap off.)
 */
function joinTies(outs: P2[][], adds: P2[][]): P2[][] {
  const ties: P2[][] = [], rings = [...outs, ...adds];
  adds.forEach((add, k) => {
    for (let i = 0; i < add.length; i++) {
      const a = add[i], b = add[(i + 1) % add.length], l = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(l > 1)) continue;
      const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
      if (Math.abs(ux * uy) < 1e-9) continue;
      const on = (p: P2) => ({ s: (p.x - a.x) * ux + (p.y - a.y) * uy, o: Math.abs((p.y - a.y) * ux - (p.x - a.x) * uy) });
      for (const ring of rings.slice(0, outs.length + k))
        for (let j = 0; j < ring.length; j++) {
          const c = on(ring[j]), e = on(ring[(j + 1) % ring.length]);
          if (c.o > 1e-5 || e.o > 1e-5) continue;
          const s0 = Math.max(0, Math.min(c.s, e.s)), s1 = Math.min(l, Math.max(c.s, e.s));
          if (s1 - s0 > 1) ties.push(...foldTie({ x: a.x + ux * s0, y: a.y + uy * s0 }, { x: a.x + ux * s1, y: a.y + uy * s1 }));
        }
    }
  });
  return ties;
}

/** The points of a net's narrow wedges of waste (under 60°), from its outline and holes. */
function wedgePoints(m: MultiPolygon): P2[] {
  const out: P2[] = [];
  for (const poly of m)
    poly.forEach((ring, ri) => {
      const r = dropMicro(ring.slice(0, -1).map(([x, y]) => ({ x, y }))), n = r.length;
      // the board is left of an outline running counter-clockwise, and right of a hole's
      const sg = (polygonArea(r) >= 0 ? 1 : -1) * (ri ? -1 : 1);
      r.forEach((p, i) => {
        const o = r[(i + n - 1) % n], q = r[(i + 1) % n];
        const u = { x: o.x - p.x, y: o.y - p.y }, v = { x: q.x - p.x, y: q.y - p.y };
        if (sg * (v.x * u.y - v.y * u.x) < 0 && u.x * v.x + u.y * v.y > 0.5 * Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) out.push(p);
      });
    });
  return out;
}

/** A net's cut with either end that stops in the board, a crease's offset (`near`) short of the outline, carried on to it. */
function outlineEnds(x: Slit, all: Slit[], hinges: NetHinge[], m: MultiPolygon, near: number): [P2, P2] {
  const l = Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y) || 1;
  const on = (p: P2, way: 1 | -1): P2 => {
    const ux = ((x.b.x - x.a.x) / l) * way, uy = ((x.b.y - x.a.y) / l) * way;
    /** How far on from p along the cut the segment a → b crosses it (Infinity: it does not). */
    const reach = (a: P2, b: P2): number => {
      const sa = (a.x - p.x) * uy - (a.y - p.y) * ux, sb = (b.x - p.x) * uy - (b.y - p.y) * ux;
      if (Math.abs(sa - sb) < 1e-6 || Math.min(sa, sb) > 0.01 || Math.max(sa, sb) < -0.01) return Infinity;
      const f = Math.max(0, Math.min(1, sa / (sa - sb)));
      return (a.x + (b.x - a.x) * f - p.x) * ux + (a.y + (b.y - a.y) * f - p.y) * uy;
    };
    const there = (d: number) => Math.abs(d) <= 0.02;
    if (hinges.some((h) => there(reach(h.p, h.q))) || all.some((o) => o !== x && there(reach(o.a, o.b)))) return p;
    let best = Infinity;
    // (or to a fold on the way there: never across one)
    for (const h of hinges) { const d = reach(h.p, h.q); if (d > 0.02 && d < best) best = d; }
    for (const poly of m)
      for (const ring of poly)
        for (let i = 0; i + 1 < ring.length; i++) {
          const d = reach({ x: ring[i][0], y: ring[i][1] }, { x: ring[i + 1][0], y: ring[i + 1][1] });
          if (d > -0.02 && d < best) best = d;
        }
    return best > 0.02 && best <= near ? { x: p.x + ux * best, y: p.y + uy * best } : p;
  };
  return [on(x.a, -1), on(x.b, 1)];
}

/** The parts of a line (0 to 1 along it) outside some polygons. */
function outsideOf(a: P2, b: P2, polys: P2[][]): [number, number][] {
  const at = (f: number): P2 => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  const side = (o: P2, p: P2, q: P2) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const stops = [0, 1];
  for (const poly of polys)
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], sp = side(a, b, p), sq = side(a, b, q);
      if (sp > 0 === sq > 0) return;
      const f = sp / (sp - sq), x = { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
      const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2, s = ((x.x - a.x) * (b.x - a.x) + (x.y - a.y) * (b.y - a.y)) / l2;
      if (s > 0 && s < 1) stops.push(s);
    });
  stops.sort((x, y) => x - y);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const [s, e] = [stops[i], stops[i + 1]];
    if (e - s < 1e-9 || polys.some((r) => pointInPolygon(at((s + e) / 2), r))) continue;
    if (out.length && out[out.length - 1][1] === s) out[out.length - 1][1] = e;
    else out.push([s, e]);
  }
  return out;
}

function groupPieces(d: Design, group: NetPanel[]): Piece[] {
  const folds = Object.values(d.connections).filter((c) => (c.grown || c.hingeOf || c.wing) && foldHolds(d, c));
  {
    const polys: Polygon[] = [];
    const contours: TaggedContour[] = [];
    const ids = new Set(group.map((g) => g.panelId));
    const laid: NetPart[] = [], hinges: NetHinge[] = [];
    /** Fold strips with the two boards they join. */
    const strips: { on: string[]; poly: Polygon }[] = [];
    for (const { panelId, xf } of group) {
      const p = d.panels[panelId];
      const tf = (q: P2) => applyX(xf, q);
      const own = ownOutline(p);
      const notches = panelNotches(d, p);
      const ex = panelExtras(d, p);
      const square = Math.abs(Math.sin(2 * xf.rot)) < 1e-12;
      const outs = own.rings.flatMap((ring) => panelOutlines(p, notches, ring));
      if (group.length > 1) {
        for (const o of outs) laid.push({ panel: panelId, ring: o.map(tf) });
        for (const a of ex.adds) laid.push({ panel: panelId, ring: a.map(tf), add: true });
        for (const s of ex.scores) hinges.push({ a: panelId, p: tf(s.a), q: tf(s.b) });
      }
      // a flap on a sloped edge: rounding leaves a gap of under a millionth of a millimetre at its fold, and the outline
      // then runs along the fold and cuts the flap off, so a hair of board is laid across where they meet
      const ties = joinTies(outs, ex.adds);
      if (square || !ex.adds.length) {
        for (const o of outs) polys.push([toRing(o.map(tf))]);
        for (const a of [...ex.adds, ...ties]) polys.push([toRing(a.map(tf))]);
      } else {
        // turned by an angle that is not square: join the panel and its own additions (flaps, fold-over rim and liner)
        // in its exact local coordinates first, so rounding after the turn cannot leave hairline gaps between them
        const local: Polygon[] = [...outs.map((o) => [toRing(o)] as Polygon), ...[...ex.adds, ...ties].map((a) => [toRing(a)] as Polygon)];
        for (const poly of safeUnion(local)) polys.push(poly.map((r) => toRing(r.slice(0, -1).map(([x, y]) => tf({ x, y })))) as Polygon);
      }
      for (const h of own.holes) contours.push({ op: 'cut', role: 'hole', contour: polygonContour(h.map(tf)), ref: { panelId } });
      for (const h of [...ex.holes, ...ex.linerHoles]) contours.push({ op: 'cut', role: 'hole', contour: polygonContour(h.map(tf)), ref: { panelId } });
      for (const s of ex.scores) {
        // a flap that folds away from the scored face (a lid's): perforated where the Cut plan's choice says so
        if (backFoldOf(d) === 'perf' && s.toward && s.toward * faceOf(d, panelId, xf) < 0) contours.push(...perfContours(d, panelId, tf(s.a), tf(s.b), { panelId }));
        else contours.push({ op: 'score', role: 'line', contour: { closed: false, segs: [L(tf(s.a), tf(s.b))] }, ref: { panelId } });
      }
      for (const s of ex.lines) contours.push({ op: 'cut', role: 'line', contour: { closed: false, segs: [L(tf(s.a), tf(s.b))] }, ref: { panelId } });
      for (const q of ex.paths) contours.push(pathContour(q.pts.map(tf), q.closed, { panelId }));
      // lines drawn on the board (milestone 83): clipped to it, dashed by their type
      contours.push(...lineContours(d, p, tf));
      const holes = new Map(holeCuts(p).map((h) => [h.dt.id, h.contours]));
      for (const dt of p.details) {
        // Adds and Cuts across the edge are part of the outline already
        if (dt.op === 'add') continue;
        for (const dc of dt.op === 'cut' ? (holes.get(dt.id) ?? []) : detailContours(dt)) {
          const contour = xformContour(xf, dc);
          const ref = { panelId, detailId: dt.id };
          if (dt.op === 'cut') contours.push({ op: 'cut', role: 'hole', contour, ref });
          else if (dt.op === 'engrave') contours.push({ op: 'engrave', role: 'fill', contour, ref });
          else contours.push({ op: 'score', role: 'line', contour, ref });
        }
      }
      if (p.cellGrid) {
        const cg = panelCellGrid(d, p);
        const ref = { panelId, detailId: `cellgrid:${panelId}` };
        const op = p.cellGrid.op;
        const role = op === 'cut' ? 'hole' : op === 'engrave' ? 'fill' : 'line';
        for (const c of cg.contours) contours.push({ op, role, contour: xformContour(xf, c), ref });
      }
    }
    // fold strips (fold allowance) and their score lines
    for (const c of folds) {
      if (!ids.has(c.a.panelId) || !ids.has(c.b.panelId)) continue;
      const band = foldBand(d, c);
      const gx = band && group.find((g) => g.panelId === band.parent);
      if (!band || !gx) continue;
      const tf = (q: P2) => applyX(gx.xf, q);
      // no crease where a through-cut took the board it is on: from the fold's base, and from the board folded there
      const gone = [band.parent, band.child].flatMap((id) => {
        const g = group.find((x) => x.panelId === id);
        return g ? throughRegions(d, id).map((r) => r.map((q) => applyX(g.xf, q))) : [];
      });
      if (gone.length)
        band.scores = band.scores.flatMap((ln) => {
          const at = (f: number): P2 => ({ x: ln.a.x + (ln.b.x - ln.a.x) * f, y: ln.a.y + (ln.b.y - ln.a.y) * f });
          return outsideOf(tf(ln.a), tf(ln.b), gone).map(([s, e]) => ({ a: at(s), b: at(e) }));
        });
      if (band.strip) {
        const poly: Polygon = [toRing(band.strip.map(tf))];
        polys.push(poly);
        strips.push({ on: [band.parent, band.child], poly });
      }
      for (const ln of band.scores) hinges.push({ a: band.parent, b: band.child, p: tf(ln.a), q: tf(ln.b) });
      if (band.flat) hinges.push({ a: band.parent, b: band.child, p: tf(band.flat.a), q: tf(band.flat.b), flat: true });
      // a crease cut as a perforation or a cut-crease (milestone 85): dashes on the CUT layer instead of a score;
      // left automatic, a fold that turns away from the scored face (a lid's rims) follows the Cut plan's choice
      const crease = creaseOf(d, c, gx.xf);
      const dash = crease ? lineDashes(matOf(d, band.child))[crease === 'perf' ? 'perf' : 'crease'] : null;
      for (const ln of band.scores)
        if (dash) for (const k of dashes([tf(ln.a), tf(ln.b)], dash[0], dash[1], crease === 'perf')) contours.push({ op: 'cut', role: 'line', contour: { closed: false, segs: [L(k[0], k[k.length - 1])] }, ref: { panelId: band.child, foldId: c.id } });
        else contours.push({ op: 'score', role: 'line', contour: { closed: false, segs: [L(tf(ln.a), tf(ln.b))] }, ref: { panelId: band.child, foldId: c.id } });
      for (const ln of band.cuts ?? []) contours.push({ op: 'cut', role: 'line', contour: { closed: false, segs: [L(tf(ln.a), tf(ln.b))] }, ref: { panelId: band.child, foldId: c.id } });
      for (const q of band.paths ?? []) contours.push(pathContour(q.pts.map(tf), q.closed, { panelId: band.child, foldId: c.id }));
    }
    // boards that lie edge to edge without folding there: the union below swallows that edge, so it is cut as a line
    const near = 2 * tOf(d, group[0].panelId) + 0.1;
    const slits = laid.length ? netSlits(laid, hinges, near, Math.max(2, 1.5 * tOf(d, group[0].panelId))) : [];
    let merged: MultiPolygon = safeUnion(polys);
    // material joints remove past a corner (layer 7)
    const cutPolys: Polygon[] = [];
    for (const { panelId, xf } of group) {
      for (const k of panelExtras(d, d.panels[panelId]).cuts) cutPolys.push([toRing(k.map((q) => applyX(xf, q)))]);
      // through-cuts from other panels (layer 5). In a net each cuts its own board only, and the fold strips beside it:
      // a cut seen edge-on is a strip without end, and ran on over every board laid out in line with it
      const regions = throughRegions(d, panelId).map((k): Polygon => [toRing(k.map((q) => applyX(xf, q)))]);
      if (!regions.length) continue;
      if (group.length === 1) {
        cutPolys.push(...regions);
        continue;
      }
      const p = d.panels[panelId], notches = panelNotches(d, p), flat = flatAdds(d, p);
      const own: Polygon[] = [...ownOutline(p).rings.flatMap((r) => panelOutlines(p, notches, r)), ...flat.joint, ...flat.stack].map((k): Polygon => [toRing(k.map((q) => applyX(xf, q)))]);
      const area = safeUnion([...own, ...strips.filter((x) => x.on.includes(panelId)).map((x) => x.poly)]);
      for (const k of regions) cutPolys.push(...safeIntersection([k], area));
    }
    if (cutPolys.length) merged = safeDifference(merged, cutPolys);
    // the pointed tip of a sloped side can come off where a joint is cut in beside it: waste, not a part
    if (merged.length > 1) {
      const crumb = Math.max(0.5, tOf(d, group[0].panelId) ** 2), parts = merged.filter((m) => multiArea([m]) >= crumb);
      if (parts.length) merged = parts;
    }
    if (slits.length) {
      // the point of a narrow wedge between two parts that lies at a corner where they touch on past it: cut on
      const points = slits.some((x) => x.corner) ? wedgePoints(merged) : [];
      const cut = slits.filter((x) => !x.corner || points.some((q) => [x.a, x.b].some((v) => Math.hypot(v.x - q.x, v.y - q.y) < 0.03)));
      const at = (x: Slit) => outlineEnds(x, cut, hinges.filter((h) => !h.flat), merged, near);
      for (const x of cut) contours.push({ op: 'cut', role: 'line', contour: { closed: false, segs: [L(...at(x))] }, ref: { panelId: x.panel } });
    }
    // 4d(ii): a strip bent all round, keyed in the middle of the wall it starts from: that wall's first half goes on
    // after the closing band, so the strip starts and ends in the middle of a straight wall
    {
      const moved = flatSeamMove(d, group, merged, contours);
      if (moved) merged = moved;
    }
    // milestone 184 (E9): a board the student asked to split with keys, cut across into pieces that fit its sheet
    if (group.length === 1 && d.panels[group[0].panelId]?.keyed) {
      const parts = keyedParts(d, group[0].panelId, merged, contours);
      if (parts) merged = parts.flat();
    }
    const ringContours = (poly: Polygon): TaggedContour[] => {
      const out: TaggedContour[] = [];
      poly.forEach((ring, ri) => {
        const pts = cleanPolygon(dropMicro(ring.slice(0, ring[ring.length - 1][0] === ring[0][0] && ring[ring.length - 1][1] === ring[0][1] ? -1 : undefined).map(([x, y]) => ({ x, y }))));
        // a ring of no area is clipping noise: it would cut as a slit (BUGFIX_PLAN B14)
        if (pts.length < 3 || Math.abs(polygonArea(pts)) < 1e-6) return;
        out.push({ op: 'cut', role: ri === 0 ? 'outer' : 'hole', contour: polygonContour(pts), ref: { panelId: group[0].panelId } });
      });
      return out;
    };
    const deduped = dedupeCollinearScores(contours);
    const key = group[0].panelId;
    if (!merged.length) return []; // removed by a cut: flagged, not cut
    if (merged.length < 2) {
      const outer = merged.flatMap(ringContours);
      // the largest outer ring first (packing and selection use contours[0])
      outer.sort((a, b) => (b.role === 'outer' ? 1 : 0) - (a.role === 'outer' ? 1 : 0));
      return [{ key, panels: group, contours: [...outer, ...deduped] }];
    }
    // the panel's cuts split it: one piece per fragment, largest first, each with the lines inside it
    const frags = merged
      .map((poly) => ({ poly, own: ringContours(poly), ring: poly[0].map(([x, y]) => ({ x, y })) }))
      .filter((f) => f.own.length)
      .sort((a, b) => Math.abs(polygonArea(b.ring)) - Math.abs(polygonArea(a.ring)));
    const parts: Piece[] = frags.map((f, i) => ({ key: i ? `${key}${FRAG_SEP}${i + 1}` : key, panels: group, contours: [...f.own], frag: { i: i + 1, n: frags.length } }));
    for (const c of deduped) {
      const pts = flattenContour(c.contour, 0.05);
      const q = c.contour.closed && pts.length > 2 ? { x: pts.reduce((s2, v) => s2 + v.x, 0) / pts.length, y: pts.reduce((s2, v) => s2 + v.y, 0) / pts.length } : pts[Math.floor(pts.length / 2)];
      let k = frags.findIndex((f) => pointInPolygon(q, f.ring));
      if (k < 0) k = frags.findIndex((f) => pts.some((v) => pointInPolygon(v, f.ring)));
      if (k >= 0) parts[k].contours.push(c);
    }
    return parts;
  }
}

/** The material id a piece is cut from (its root board's; a fold net is one material). */
export function pieceMat(d: Design, pieceKey: string): string {
  return matIdOf(d, pieceRoot(pieceKey));
}

/** The piece a panel is cut as part of (the root of its folded net). */
export function pieceKeyOf(d: Design, panelId: string): string {
  const folds = netFolds(d);
  let id = panelId;
  for (let i = 0; i < 1000; i++) {
    const f = folds.find((x) => x.child === id);
    if (!f) return id;
    id = f.parent;
  }
  return id;
}

/** How many pieces a design is cut as, copies counted, from its folds alone: no outlines are worked out (a cut that splits a piece is not seen). */
export function countPieces(d: Design): number {
  const folded = new Set(netFolds(d).map((f) => f.child));
  return d.order.reduce((n, id) => (folded.has(id) ? n : n + Math.max(1, d.pieces[id]?.quantity ?? 1)), 0);
}

/** Two panels of one fold net that overlap when the net lies flat (milestone 35). */
export type NetOverlap = { a: string; b: string; area: number; region: P2[][]; net: string };

/** A panel as it lies in its flat net: its outline (joints applied) and what it adds (flaps, fold-over rim and liner), in net coordinates. */
export function flatPanel(d: Design, panelId: string, xf: Xform2, noCornerFlaps = false): MultiPolygon {
  const p = d.panels[panelId];
  if (!p) return [];
  const notches = panelNotches(d, p);
  const polys: Polygon[] = ownOutline(p).rings.flatMap((ring) => panelOutlines(p, notches, ring).map((o) => [toRing(o)] as Polygon));
  // without corner glue flaps (which a trim can always clear): only what a wall itself covers
  const skip = noCornerFlaps ? new Set(Object.values(d.connections).filter((c) => !c.grown && c.kind === 'glue').flatMap((c) => (c.geom?.adds ?? []).map((x) => x.poly))) : null;
  for (const a of panelExtras(d, p).adds) if (!skip?.has(a)) polys.push([toRing(a)]);
  const local = safeUnion(polys);
  return local.map((poly) => poly.map((r) => r.map(([x, y]) => {
    const q = applyX(xf, { x, y });
    return [q.x, q.y] as [number, number];
  })));
}

const ringArea = (r: [number, number][]) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length];
    s += x0 * y1 - x1 * y0;
  }
  return Math.abs(s) / 2;
};
const multiArea = (m: MultiPolygon) => m.reduce((s, poly) => s + poly.reduce((t, r, i) => t + (i ? -1 : 1) * ringArea(r), 0), 0);
const mbox = (m: MultiPolygon) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of m) for (const [x, y] of poly[0] ?? []) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
  return { x0, y0, x1, y1 };
};

/** The area two boards joined by a seam fold share along it in the flat net (milestone 123), or 0. */
function seamStrip(d: Design, a: string, b: string): number {
  let s = 0;
  for (const c of Object.values(d.connections)) {
    if (!c.seam || c.kind !== 'fold' || !((c.a.panelId === a && c.b.panelId === b) || (c.a.panelId === b && c.b.panelId === a))) continue;
    const P = d.panels[c.a.panelId], C = d.panels[c.b.panelId];
    const f = seamFit(P, c.a.edge, C, c.b.edge);
    // along the crease, and past each end where neighbours meet at a corner
    const w = Math.abs(foldLay(d, P, c.a.edge, C, c.b.edge).a) + 0.01;
    if (f) s += (f.s1 - f.s0 + 4 * w) * w;
  }
  return s;
}

/**
 * Panels of a fold net that overlap when it lies flat (milestone 35): each
 * panel flattened with its additions, intersected pair by pair. Overlaps of
 * at least `min` mm² are returned with their area and region (net coordinates).
 */
export function netOverlaps(d: Design, min = 0.5, only?: (g: NetPanel[]) => boolean, noCornerFlaps = false): NetOverlap[] {
  const out: NetOverlap[] = [];
  for (const g of netGroups(d)) {
    if (g.length < 2 || (only && !only(g))) continue;
    const flats = g.map((n) => ({ id: n.panelId, m: flatPanel(d, n.panelId, n.xf, noCornerFlaps) })).filter((f) => f.m.length);
    const boxes = flats.map((f) => mbox(f.m));
    for (let i = 0; i < flats.length; i++)
      for (let j = i + 1; j < flats.length; j++) {
        const A = boxes[i], B = boxes[j];
        if (A.x0 > B.x1 || B.x0 > A.x1 || A.y0 > B.y1 || B.y0 > A.y1) continue;
        // (tried again a little rounded where it fails: a failure was once taken for no overlap, and a stacking tray lost its feet)
        const r = safeIntersection(flats[i].m, flats[j].m);
        let area = multiArea(r);
        // two boards of a seam fold share the crease's strip, as wide as the fold takes up: that is one board, not an overlap
        area -= seamStrip(d, flats[i].id, flats[j].id);
        // made boards meet at their corners where creases shift them by up to a thickness: a sliver under 4t² is that, not an overlap
        if (d.panels[flats[i].id]?.src && d.panels[flats[j].id]?.src) area -= 4 * Math.max(tOf(d, flats[i].id), tOf(d, flats[j].id)) ** 2;
        if (area >= min) out.push({ a: flats[i].id, b: flats[j].id, area, region: r.map((poly) => poly[0].slice(0, -1).map(([x, y]) => ({ x, y }))), net: g[0].panelId });
      }
  }
  return out;
}

/**
 * 4d(ii): a closed strip laid out from the wall it is keyed in: its outline cut across that wall's middle by a keyed
 * cut, the first half moved on past the closing band (and its holes and lines with it). Null when the group is no such
 * strip, or no clear place for the cut is found (the strip is then cut whole, as one piece bent all round).
 */
function flatSeamMove(d: Design, group: NetPanel[], merged: MultiPolygon, contours: TaggedContour[]): MultiPolygon | null {
  const root = group[0].panelId;
  const t = Object.values(d.trays ?? {}).find((x) => flatSeam(d, x)?.wall === root);
  const seam = t && flatSeam(d, t);
  const W = d.panels[root];
  if (!seam || !W) return null;
  const prev = group.find((g) => g.panelId === seam.close.a.panelId);
  const fold = netFolds(d).find((f) => f.id === seam.close.id);
  const x = prev && fold?.xf(d);
  if (!x) return null;
  const at = composeX(prev.xf, x);
  if (Math.abs(at.rot) > 1e-9) return null;
  const S = Math.round(at.tx * 1e7) / 1e7, ty = Math.round(at.ty * 1e7) / 1e7;
  const m = matOf(d, root);
  const plan = keyCutNear(merged, contours, m, W.w / 2, W.w * 0.25, W.w * 0.75);
  if (!plan) return null;
  const [first, ...rest] = applyKeySplit(merged, plan);
  if (!first || !rest.length) return null;
  const q = (v: number) => Math.round(v * 1e7) / 1e7;
  const shifted: MultiPolygon = first.map((poly) => poly.map((ring) => ring.map(([px, py]) => [q(px + S), q(py + ty)] as [number, number])));
  const s = plan.cuts[0].at;
  for (let i = 0; i < contours.length; i++) {
    const c = contours[i];
    if (c.ref?.panelId !== root) continue;
    const pts = flattenContour(c.contour, 1);
    if (pts.length && pts.every((p) => p.x < s)) contours[i] = { ...c, contour: xformContour({ tx: S, ty, rot: 0 }, c.contour) };
  }
  return safeUnion([...rest.flat(), ...shifted]);
}

/** Milestone 184: where a keyed board is cut (null when it fits its sheet, or no clear place is found). Any board since E5. */
export function keyPlanOf(d: Design, panelId: string, merged: MultiPolygon, contours: TaggedContour[]): KeyPlan | null {
  const m = matOf(d, panelId), prof = profileOf(d, matIdOf(d, panelId));
  const W = prof.sheetW - 2 * d.sheetMargin, H = prof.sheetH - 2 * d.sheetMargin;
  return planKeySplit(merged, contours, m, W, H, prof.grain === 'none' || !!d.allowRotate);
}

/** A keyed board's outline in its pieces, or null when it is not cut. */
function keyedParts(d: Design, panelId: string, merged: MultiPolygon, contours: TaggedContour[]): MultiPolygon[] | null {
  const plan = keyPlanOf(d, panelId, merged, contours);
  if (!plan) return null;
  const parts = applyKeySplit(merged, plan);
  return parts.length > 1 ? parts : null;
}
