// Freehand box recognition (L3): recognises orthogonal rectangular boxes built from freehand boards
// (!d.sculpt && !d.make) in any 3D orientation — grown walls (with no Tray or after *Keep as boards*),
// Panel.place standing walls, 6-board closed boxes, 2-shell cap+base boxes (custom capRimMm), and
// open-front / sloped-front display boxes (custom frontRatio) — without fabricating a dummy Tray on source.
import type { Design, Panel, V3 } from './types';
import type { DividerCarry, Opening } from '../templates/dielines';
import { tOf } from './materials';
import { dividersOn } from './dividers';
import { matDir, toWorld } from './frame';
import { constructionSet } from './place';
import { mainTray } from '../templates/structures/box';
import { trayRing } from './cartons';
import { v3dot, v3norm, v3sub } from '../geom/v3';

export type FreehandBox = {
  baseId: string;
  panelIds: string[];
  wallIds: Partial<Record<'e0' | 'e1' | 'e2' | 'e3', string>>;
  lidId?: string;
  capPanelIds: string[];
  /** Clear inside dimensions (mm). */
  w: number;
  d: number;
  h: number;
  opening: Opening;
  removableLid: boolean;
  openFront: boolean;
  frontRatio?: number;
  capRimMm?: number;
  dividers: DividerCarry[];
};

type Box3 = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
type Basis = { o: V3; u: V3; v: V3; n: V3 };

const MIN_BOX_DIM = 8;
const PARALLEL_TOL = 0.96;
const ORTHO_TOL = 0.08;

function panelSlabInBasis(d: Design, p: Panel, b: Basis): Box3 {
  const t = tOf(d, p.id);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const lx of [0, p.w]) {
    for (const ly of [0, p.h]) {
      for (const lz of [0, t]) {
        const w = toWorld(p.frame, lx, ly, lz);
        const rel = v3sub(w, b.o);
        const x = v3dot(rel, b.u);
        const y = v3dot(rel, b.v);
        const z = v3dot(rel, b.n);
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    }
  }
  return { x0, x1, y0, y1, z0, z1 };
}

function isRectLike(p: Panel): boolean {
  if (p.sketch.kind === 'poly') {
    if (p.sketch.round || p.sketch.pts.length !== 4 || p.sketch.pts.some((q) => q.curve)) return false;
  }
  return p.w >= MIN_BOX_DIM && p.h >= MIN_BOX_DIM;
}

const overlap1d = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** True if panel `p`'s height slopes along its top or its grown wall corners lower `e0`. */
function effectiveWallHeight(p: Panel, box: Box3, zBaseTop: number): { topZ: number; bottomZ: number } {
  return { topZ: box.z1, bottomZ: Math.max(box.z0, zBaseTop) };
}

function tryBaseCandidate(d: Design, base: Panel, panels: Panel[]): FreehandBox | null {
  const tB = tOf(d, base.id);
  const u = v3norm(base.frame.u);
  const v = v3norm(base.frame.v);
  const n = v3norm(matDir(base.frame));
  const basis: Basis = { o: base.frame.o, u, v, n };
  const bBox = panelSlabInBasis(d, base, basis);
  const tol = Math.max(4, tB * 1.5);

  type Cand = { p: Panel; box: Box3; t: number; edge: 'e0' | 'e1' | 'e2' | 'e3' };
  const byEdge: Record<'e0' | 'e1' | 'e2' | 'e3', Cand[]> = { e0: [], e1: [], e2: [], e3: [] };
  const flatTops: { p: Panel; box: Box3; t: number }[] = [];

  for (const p of panels) {
    if (p.id === base.id || p.divider) continue;
    const tP = tOf(d, p.id);
    const pn = v3norm(matDir(p.frame));
    const dotN = Math.abs(v3dot(pn, n));
    const box = panelSlabInBasis(d, p, basis);

    // Parallel panel: potential lid (above base) or reject if underneath inside base footprint
    if (dotN > PARALLEL_TOL) {
      const covX = overlap1d(box.x0, box.x1, bBox.x0, bBox.x1);
      const covY = overlap1d(box.y0, box.y1, bBox.y0, bBox.y1);
      if (covX >= base.w * 0.7 && covY >= base.h * 0.7 && box.z0 >= bBox.z1 + MIN_BOX_DIM * 0.4) {
        flatTops.push({ p, box, t: tP });
      }
      continue;
    }

    // Perpendicular panel: candidate wall standing on base (not hanging far above as a cap wall)
    if (dotN > ORTHO_TOL) continue;
    if (box.z0 > bBox.z1 + Math.max(1.5, tB) || box.z1 < bBox.z1 + MIN_BOX_DIM) continue;

    const pTol = Math.max(tol, tP * 2 + 1.5);
    const du = Math.abs(v3dot(pn, u));
    const dv = Math.abs(v3dot(pn, v));

    if (dv > PARALLEL_TOL) {
      // Wall normal parallel to v -> runs along x (e0 near y=0, e2 near y=B.h)
      const covX = overlap1d(box.x0, box.x1, bBox.x0 - tP, bBox.x1 + tP);
      if (covX < base.w * 0.75) continue;
      if (Math.abs(box.y0 - bBox.y0) <= pTol || Math.abs(box.y1 - bBox.y0) <= pTol) {
        byEdge.e0.push({ p, box, t: tP, edge: 'e0' });
      } else if (Math.abs(box.y1 - bBox.y1) <= pTol || Math.abs(box.y0 - bBox.y1) <= pTol) {
        byEdge.e2.push({ p, box, t: tP, edge: 'e2' });
      }
    } else if (du > PARALLEL_TOL) {
      // Wall normal parallel to u -> runs along y (e1 near x=0, e3 near x=B.w)
      const covY = overlap1d(box.y0, box.y1, bBox.y0 - tP, bBox.y1 + tP);
      if (covY < base.h * 0.75) continue;
      if (Math.abs(box.x0 - bBox.x0) <= pTol || Math.abs(box.x1 - bBox.x0) <= pTol) {
        byEdge.e1.push({ p, box, t: tP, edge: 'e1' });
      } else if (Math.abs(box.x1 - bBox.x1) <= pTol || Math.abs(box.x0 - bBox.x1) <= pTol) {
        byEdge.e3.push({ p, box, t: tP, edge: 'e3' });
      }
    }
  }

  // Prefer the inner box wall seated on the base (closest to base center) over outer cap walls
  const midX = (bBox.x0 + bBox.x1) / 2;
  const midY = (bBox.y0 + bBox.y1) / 2;
  const distFromCenter = (c: Cand) =>
    c.edge === 'e0' || c.edge === 'e2' ? Math.abs((c.box.y0 + c.box.y1) / 2 - midY) : Math.abs((c.box.x0 + c.box.x1) / 2 - midX);
  const pick = (edge: 'e0' | 'e1' | 'e2' | 'e3'): Cand | undefined => {
    const xs = byEdge[edge];
    if (!xs.length) return undefined;
    xs.sort((a, b) => (a.box.z0 <= bBox.z1 + 0.5 ? 0 : 1) - (b.box.z0 <= bBox.z1 + 0.5 ? 0 : 1) || distFromCenter(a) - distFromCenter(b));
    return xs[0];
  };

  const w1 = pick('e1');
  const w3 = pick('e3');
  const w2 = pick('e2');
  const w0 = pick('e0');

  // Must have left, right, and back walls; front wall may be open (`!w0`) if display/open-front
  if (!w1 || !w3 || !w2) return null;
  if (w1.p.id === w3.p.id || w2.p.id === w0?.p.id) return null;

  const h1 = effectiveWallHeight(w1.p, w1.box, bBox.z1).topZ - bBox.z1;
  const h3 = effectiveWallHeight(w3.p, w3.box, bBox.z1).topZ - bBox.z1;
  const h2 = effectiveWallHeight(w2.p, w2.box, bBox.z1).topZ - bBox.z1;
  const wallH = Math.max(h1, h3, h2);
  if (Math.max(h1, h3, h2) - Math.min(h1, h3, h2) > Math.max(1.5, tB)) return null;
  if (wallH < MIN_BOX_DIM) return null;

  const insideW = w3.box.x0 - w1.box.x1;
  const frontInnerY = w0 ? w0.box.y1 : Math.min(bBox.y0, w1.box.y0, w3.box.y0);
  const insideD = w2.box.y0 - frontInnerY;
  if (insideW < MIN_BOX_DIM || insideD < MIN_BOX_DIM) return null;

  // Detect open front or sloped low front
  let openFront = !w0;
  let frontRatio: number | undefined;
  if (w0) {
    const h0 = w0.box.z1 - bBox.z1;
    if (h0 < wallH * 0.85 - 1) {
      openFront = true;
      frontRatio = Math.max(0.15, Math.min(0.85, Math.round((h0 / wallH) * 1000) / 1000));
    }
  } else {
    // Wait: allow 3-wall open-front when no lid sits on top
    if (flatTops.length > 0) return null;
  }

  // Detect lid top and optional 2-shell cap walls hanging from the lid
  flatTops.sort((a, b) => a.box.z0 - b.box.z0);
  const lidTop = flatTops.find((lt) => Math.abs(lt.box.z0 - (bBox.z1 + wallH)) <= Math.max(4, tB * 1.5 + lt.t) || (lt.box.z1 <= bBox.z1 + wallH + 0.5 && lt.box.z1 >= bBox.z1 + wallH - lt.t - 1.5));

  let insideH = wallH;
  const capPanelIds: string[] = [];
  let capRimMm: number | undefined;
  let opening: Opening = 'open';
  let removableLid = false;

  if (lidTop) {
    opening = 'closed';
    const topOverWalls = lidTop.box.z0 >= bBox.z1 + wallH - Math.max(1.5, lidTop.t * 0.6);
    insideH = topOverWalls ? wallH : Math.max(MIN_BOX_DIM, lidTop.box.z0 - bBox.z1);

    // Check whether this lid is attached via hinge/fold or fixed vs removable/cap
    const grownLidConn = Object.values(d.connections).find((c) => c.grown && c.b.panelId === lidTop.p.id);
    const hasCapWalls: Panel[] = [];
    for (const p of panels) {
      if (p.id === base.id || p.id === lidTop.p.id || p.id === w0?.p.id || p.id === w1.p.id || p.id === w2.p.id || p.id === w3.p.id || p.divider) continue;
      const pn = v3norm(matDir(p.frame));
      if (Math.abs(v3dot(pn, n)) > ORTHO_TOL) continue;
      const box = panelSlabInBasis(d, p, basis);
      // Cap wall drops down from the lid top past the box walls
      const touchesLid = box.z1 >= lidTop.box.z0 - 0.5 && box.z1 <= lidTop.box.z1 + 0.5 && box.z0 < lidTop.box.z0 - 4 && box.z0 > bBox.z0 - 1;
      if (!touchesLid) continue;
      const surroundsX = Math.abs(v3dot(pn, u)) > PARALLEL_TOL && overlap1d(box.y0, box.y1, lidTop.box.y0 - 2, lidTop.box.y1 + 2) >= lidTop.p.h * 0.7;
      const surroundsY = Math.abs(v3dot(pn, v)) > PARALLEL_TOL && overlap1d(box.x0, box.x1, lidTop.box.x0 - 2, lidTop.box.x1 + 2) >= lidTop.p.w * 0.7;
      if (surroundsX || surroundsY) hasCapWalls.push(p);
    }
    if (hasCapWalls.length >= 4) {
      capPanelIds.push(lidTop.p.id, ...hasCapWalls.map((p) => p.id));
      const rims = hasCapWalls.map((p) => lidTop.box.z0 - panelSlabInBasis(d, p, basis).z0);
      capRimMm = Math.round((rims.reduce((s, r) => s + r, 0) / rims.length) * 100) / 100;
      removableLid = true;
    } else if (!grownLidConn) {
      removableLid = true;
    } else if (grownLidConn.kind === 'fold') {
      // Folded hinged lid is NOT removable lift-off
      removableLid = false;
    }
  }

  // the base's edges are named as every board's are (e1 its right side, e3 its left): `w1` is the wall found at x = 0.
  // Named the other way round until 24 December 2026, a shape on a side wall went to the opposite one in a swap
  const wallIds: FreehandBox['wallIds'] = { e1: w3.p.id, e2: w2.p.id, e3: w1.p.id, ...(w0 ? { e0: w0.p.id } : {}) };
  const panelSet = new Set<string>([base.id, w1.p.id, w2.p.id, w3.p.id, ...(w0 ? [w0.p.id] : []), ...(lidTop ? [lidTop.p.id] : []), ...capPanelIds]);

  // Dividers: native `p.divider` panels hosted on base
  const dividers: DividerCarry[] = [];
  for (const divId of dividersOn(d, base.id)) {
    const dp = d.panels[divId];
    if (!dp?.divider) continue;
    panelSet.add(divId);
    dividers.push({
      id: divId,
      name: dp.name,
      rec: { at: { x: dp.divider.at.x - base.w / 2, y: dp.divider.at.y - base.h / 2 }, rot: dp.divider.rot, reach: [dp.divider.reach[0], dp.divider.reach[1]] },
      h: Math.min(dp.h, insideH),
      side: dp.place?.side ?? 1,
      ...(dp.material ? { material: dp.material } : {}),
      w: dp.w,
      shapes: dp.details.map((x) => JSON.parse(JSON.stringify(x))),
    });
  }

  return {
    baseId: base.id,
    panelIds: d.order.filter((id) => panelSet.has(id)),
    wallIds,
    ...(lidTop ? { lidId: lidTop.p.id } : {}),
    capPanelIds,
    w: Math.round(insideW * 100) / 100,
    d: Math.round(insideD * 100) / 100,
    h: Math.round(insideH * 100) / 100,
    opening,
    removableLid,
    openFront,
    ...(frontRatio !== undefined ? { frontRatio } : {}),
    ...(capRimMm !== undefined ? { capRimMm } : {}),
    dividers,
  };
}

/**
 * Recognise a freehand box built from individual boards (`!d.sculpt && !d.make`, no complete Tray box).
 * Returns `null` for sculpt/make designs, existing complete tray boxes, construction boards, or non-box layouts.
 */
export function recogniseFreehandBox(d: Design): FreehandBox | null {
  if (d.sculpt || d.make) return null;
  const tr = mainTray(d);
  if (tr && d.trays[tr] && trayRing(d, d.trays[tr]).length === 4) return null;

  const cons = constructionSet(d);
  const candidates = d.order
    .map((id) => d.panels[id])
    .filter((p): p is Panel => !!p && !cons.has(p.id) && !p.construction && isRectLike(p));

  if (candidates.length < 4) return null;

  let best: FreehandBox | null = null;
  for (const base of candidates) {
    if (base.divider) continue;
    const hit = tryBaseCandidate(d, base, candidates);
    if (!hit) continue;
    if (!best || hit.panelIds.length > best.panelIds.length) best = hit;
  }
  return best;
}
