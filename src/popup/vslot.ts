import { safeUnion } from '../geom/clip';
import { polygonArea } from '../geom/vec';
import { isSimplePolygon } from '../model/ops';
import type { P2 } from '../model/types';
import type { Point3 } from './mechanisms';
import { CLEARANCE, RECT, STEP_EDGE, clamp, round, type Book, type Layer } from './model';
import { DEFAULT_SPREAD, type SpreadSize } from './sizes';

export const VSLOT_ALPHA_MIN = 20;
export const VSLOT_ALPHA_MAX = 70;
export const VSLOT_ALPHA_DEFAULT = 45;
export const VSLOT_BETA_MIN = 55;
export const VSLOT_BETA_MAX = 125;
export const VSLOT_BETA_DEFAULT = 90;
export const VSLOT_FOLD_MIN = 0.15;
export const VSLOT_FOLD_MAX = 0.85;
export const VSLOT_FOLD_DEFAULT = 0.5;
export const VSLOT_GAP = 4;
export const VSLOT_TAB = 6;
export const VSLOT_TAB_BEVEL = 1.5;
export const VSLOT_MIN_HINGE = 6;
export const VSLOT_WEB = 4;

export type VMount = 'slot' | 'tab';

export const vslotAlpha = (l: Layer) => clamp(l.alpha ?? VSLOT_ALPHA_DEFAULT, VSLOT_ALPHA_MIN, VSLOT_ALPHA_MAX);

export function vslotBetaLimits(alpha: number) {
  const a = clamp(alpha, VSLOT_ALPHA_MIN, VSLOT_ALPHA_MAX);
  return {
    min: Math.max(VSLOT_BETA_MIN, Math.round(a + 10)),
    max: Math.min(VSLOT_BETA_MAX, Math.round(170 - a)),
  };
}

export function vslotBeta(l: Layer) {
  const { min, max } = vslotBetaLimits(vslotAlpha(l));
  return clamp(l.beta ?? VSLOT_BETA_DEFAULT, min, max);
}

export const vslotDir = (l: Layer): 1 | -1 => l.dir === -1 ? -1 : 1;
export const vslotMount = (l: Layer): VMount => l.mount === 'tab' ? 'tab' : 'slot';
export const vslotFold = (l: Layer) => clamp(l.fold ?? VSLOT_FOLD_DEFAULT, VSLOT_FOLD_MIN, VSLOT_FOLD_MAX);

export type VSlotFrame = {
  origin: Point3;
  ridge: Point3;
  uF: Point3;
  uB: Point3;
  wF: Point3;
  wB: Point3;
  mapFloor: (u: number, v: number) => Point3;
  mapBack: (u: number, v: number) => Point3;
};

/** Exact rigid-sheet 180° V-fold kinematics for symmetric base angle alpha and lean beta. */
export function vslotFrame(layer: Layer, angle: number): VSlotFrame {
  const x0 = layer.x;
  const alpha = vslotAlpha(layer) * Math.PI / 180;
  const beta = vslotBeta(layer) * Math.PI / 180;
  const d = vslotDir(layer);
  const theta = angle * Math.PI / 180;

  const cosA = Math.cos(alpha), sinA = Math.sin(alpha);
  const cosT = Math.cos(theta), sinT = Math.sin(theta);
  const cosH = Math.cos(theta / 2), sinH = Math.sin(theta / 2);

  const uF: Point3 = { x: d * cosA, y: sinA, z: 0 };
  const uB: Point3 = { x: d * cosA, y: sinA * cosT, z: sinA * sinT };

  const A = cosA;
  const B = sinA * cosH;
  const R = Math.hypot(A, B);
  const cosArg = R > 1e-9 ? clamp(Math.cos(beta) / R, -1, 1) : 0;
  const phi = Math.atan2(B, A) + Math.acos(cosArg);

  const cosP = Math.cos(phi), sinP = Math.sin(phi);
  const ridge: Point3 = { x: d * cosP, y: sinP * cosH, z: sinP * sinH };

  const sinB = Math.sin(beta), cosB = Math.cos(beta);
  const wF: Point3 = {
    x: (uF.x - cosB * ridge.x) / sinB,
    y: (uF.y - cosB * ridge.y) / sinB,
    z: (uF.z - cosB * ridge.z) / sinB,
  };
  const wB: Point3 = {
    x: (uB.x - cosB * ridge.x) / sinB,
    y: (uB.y - cosB * ridge.y) / sinB,
    z: (uB.z - cosB * ridge.z) / sinB,
  };

  const origin: Point3 = { x: x0, y: 0, z: 0 };
  const mapFloor = (u: number, v: number): Point3 => ({
    x: origin.x + u * wF.x + v * ridge.x,
    y: origin.y + u * wF.y + v * ridge.y,
    z: origin.z + u * wF.z + v * ridge.z,
  });
  const mapBack = (u: number, v: number): Point3 => ({
    x: origin.x - u * wB.x + v * ridge.x,
    y: origin.y - u * wB.y + v * ridge.y,
    z: origin.z - u * wB.z + v * ridge.z,
  });

  return { origin, ridge, uF, uB, wF, wB, mapFloor, mapBack };
}

function clipHalfPlane(poly: P2[], evalFn: (p: P2) => number): P2[] {
  if (poly.length < 3) return [];
  const out: P2[] = [];
  const eps = 1e-7;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = evalFn(a);
    const db = evalFn(b);
    const inA = da >= -eps;
    const inB = db >= -eps;
    if (inA && inB) {
      out.push(b);
    } else if (inA && !inB) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    } else if (!inA && inB) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      out.push(b);
    }
  }
  return cleanPoly(out);
}

function cleanPoly(pts: P2[]): P2[] {
  if (pts.length < 3) return [];
  const dedup: P2[] = [];
  for (const p of pts) {
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-4) dedup.push(p);
  }
  if (dedup.length >= 2 && Math.hypot(dedup[0].x - dedup[dedup.length - 1].x, dedup[0].y - dedup[dedup.length - 1].y) <= 1e-4) {
    dedup.pop();
  }
  if (dedup.length < 3) return [];
  const simple: P2[] = [];
  for (let i = 0; i < dedup.length; i++) {
    const prev = dedup[(i - 1 + dedup.length) % dedup.length];
    const curr = dedup[i];
    const next = dedup[(i + 1) % dedup.length];
    const vx1 = curr.x - prev.x, vy1 = curr.y - prev.y;
    const vx2 = next.x - curr.x, vy2 = next.y - curr.y;
    const cross = Math.abs(vx1 * vy2 - vy1 * vx2);
    const dot = vx1 * vx2 + vy1 * vy2;
    if (cross < 1e-5 * Math.hypot(vx1, vy1) * Math.hypot(vx2, vy2) && dot > 0) continue;
    simple.push(curr);
  }
  return simple.length >= 3 ? simple : [];
}

function horizontalSpanAtY(poly: P2[], y: number): [number, number][] {
  const crossings: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((a.y > y) !== (b.y > y)) {
      crossings.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
    }
  }
  crossings.sort((a, b) => a - b);
  const spans: [number, number][] = [];
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    if (crossings[i + 1] - crossings[i] > 1e-3) spans.push([crossings[i], crossings[i + 1]]);
  }
  return spans;
}

function widenSpan(spans: [number, number][], minSpan: number): [number, number] | undefined {
  let best: [number, number] | undefined;
  for (const span of spans) {
    if (span[1] - span[0] >= minSpan && (!best || span[1] - span[0] > best[1] - best[0])) best = span;
  }
  return best;
}

export type VSlotGeometry = {
  rightWing: P2[];
  leftWing: P2[];
  rightSkirt: P2[] | null;
  leftSkirt: P2[] | null;
  rightTab: P2[] | null;
  leftTab: P2[] | null;
  cutOutline: P2[];
  ridgeCrease: [P2, P2];
  rightTabCrease: [P2, P2] | null;
  leftTabCrease: [P2, P2] | null;
  floorSlot: [P2, P2] | null;
  backSlot: [P2, P2] | null;
  floorTabPoly: P2[] | null;
  backTabPoly: P2[] | null;
  validContact: boolean;
};

export function vslotGeometry(layer: Layer): VSlotGeometry {
  const alpha = vslotAlpha(layer) * Math.PI / 180;
  const beta = vslotBeta(layer) * Math.PI / 180;
  const d = vslotDir(layer);
  const cosA = Math.cos(alpha), sinA = Math.sin(alpha);
  const sinB = Math.sin(beta), cosB = Math.cos(beta);
  const cotB = cosB / sinB;

  const fold = vslotFold(layer);
  const local: P2[] = (layer.outline ?? RECT).map((p) => ({
    x: (p.x - fold) * layer.w,
    y: p.y * layer.h,
  }));

  const rightRaw = clipHalfPlane(local, (p) => p.x);
  const leftRaw = clipHalfPlane(local, (p) => -p.x);

  const rightWing = clipHalfPlane(rightRaw, (p) => p.y * sinB - p.x * cosB);
  const leftWing = clipHalfPlane(leftRaw, (p) => p.y * sinB + p.x * cosB);

  // Determine vertical ridge extent along u = 0
  const ridgeSpans = horizontalSpanAtY(
    local.map((p) => ({ x: p.y, y: p.x })), // swap x,y to slice at u = 0
    0,
  );
  // Also fallback via clipping small band around u = 0
  let ridgeBottom = 0;
  let ridgeTop = layer.h;
  if (ridgeSpans.length) {
    ridgeBottom = Math.min(...ridgeSpans.map(([a]) => a));
    ridgeTop = Math.max(...ridgeSpans.map(([, b]) => b));
  } else {
    const centerBand = clipHalfPlane(clipHalfPlane(local, (p) => p.x + 0.05), (p) => 0.05 - p.x);
    if (centerBand.length) {
      ridgeBottom = Math.min(...centerBand.map((p) => p.y));
      ridgeTop = Math.max(...centerBand.map((p) => p.y));
    }
  }
  const ridgeCrease: [P2, P2] = [{ x: 0, y: ridgeBottom }, { x: 0, y: ridgeTop }];

  // Find hinge contact spans [sMin, sMax] along eR = (sinB, cosB) and eL = (-sinB, cosB)
  let rightS: [number, number] | undefined;
  let leftS: [number, number] | undefined;
  let rightSkirt: P2[] | null = null;
  let leftSkirt: P2[] | null = null;

  if (beta <= Math.PI / 2 + 1e-6) {
    const toHingeCoords = (wing: P2[], sign: 1 | -1) => wing.map((p) => ({
      x: sign * p.x * sinB + p.y * cosB, // s along hinge
      y: p.y * sinB - sign * p.x * cosB, // d_perp into wing
    }));
    const rSpans = horizontalSpanAtY(toHingeCoords(rightWing, 1), 0.35);
    const lSpans = horizontalSpanAtY(toHingeCoords(leftWing, -1), 0.35);
    rightS = widenSpan(rSpans, VSLOT_MIN_HINGE + 2);
    leftS = widenSpan(lSpans, VSLOT_MIN_HINGE + 2);
  } else {
    // Backward lean (beta > 90°): extend a base skirt from v = 0 down to v = |u| * cot(beta)
    const rSpans = horizontalSpanAtY(rightRaw, 0.35);
    const lSpans = horizontalSpanAtY(leftRaw, 0.35);
    const rU = widenSpan(rSpans, (VSLOT_MIN_HINGE + 2) * sinB);
    const lU = widenSpan(lSpans, (VSLOT_MIN_HINGE + 2) * sinB);
    if (rU) {
      const [u0, u1] = rU;
      rightS = [u0 / sinB, u1 / sinB];
      rightSkirt = cleanPoly([
        { x: u0, y: u0 * cotB },
        { x: u1, y: u1 * cotB },
        { x: u1, y: 0.35 },
        { x: u0, y: 0.35 },
      ]);
    }
    if (lU) {
      const [u0, u1] = lU; // u0 < u1 <= 0
      leftS = [-u1 / sinB, -u0 / sinB];
      leftSkirt = cleanPoly([
        { x: u0, y: -u0 * cotB },
        { x: u1, y: -u1 * cotB },
        { x: u1, y: 0.35 },
        { x: u0, y: 0.35 },
      ]);
    }
  }

  const clampSlotSpan = (span: [number, number] | undefined): [number, number] | undefined => {
    if (!span) return undefined;
    const spineClear = sinA > 1e-4 ? 2 / sinA : VSLOT_GAP;
    const s0 = Math.max(VSLOT_GAP, spineClear, span[0] + 1);
    const s1 = span[1] - 1;
    return s1 - s0 >= VSLOT_MIN_HINGE ? [s0, s1] : undefined;
  };

  const rSlot = clampSlotSpan(rightS);
  const lSlot = clampSlotSpan(leftS);

  const buildTab = (span: [number, number], sign: 1 | -1) => {
    const [s0, s1] = span;
    const pt = (s: number, t: number): P2 => ({
      x: sign * (s * sinB + t * cosB),
      y: s * cosB - t * sinB,
    });
    const bevel = Math.min(VSLOT_TAB_BEVEL, (s1 - s0) * 0.25);
    const poly = cleanPoly([
      pt(s0, -0.3),
      pt(s0, 0),
      pt(s0 + bevel, VSLOT_TAB),
      pt(s1 - bevel, VSLOT_TAB),
      pt(s1, 0),
      pt(s1, -0.3),
    ]);
    const crease: [P2, P2] = [pt(s0, 0), pt(s1, 0)];
    return { poly, crease };
  };

  const rTab = rSlot ? buildTab(rSlot, 1) : null;
  const lTab = lSlot ? buildTab(lSlot, -1) : null;

  const pagePt = (s: number, t = 0): P2 => ({
    x: layer.x + d * (s * cosA - t * sinA),
    y: s * sinA + t * cosA,
  });

  const makeSlotLine = (span: [number, number]): [P2, P2] => [pagePt(span[0], 0), pagePt(span[1], 0)];
  const makeTabPoly = (span: [number, number]): P2[] => {
    const [s0, s1] = span;
    const bevel = Math.min(VSLOT_TAB_BEVEL, (s1 - s0) * 0.25);
    return [pagePt(s0, 0), pagePt(s0 + bevel, VSLOT_TAB), pagePt(s1 - bevel, VSLOT_TAB), pagePt(s1, 0), pagePt(s0, 0)];
  };

  const pieces = [rightWing, leftWing, rightSkirt, leftSkirt, rTab?.poly, lTab?.poly]
    .filter((p): p is P2[] => !!p && p.length >= 3 && Math.abs(polygonArea(p)) > 0.1);

  let cutOutline: P2[] = [];
  let unifiedSingle = false;
  if (pieces.length && rightWing.length >= 3 && leftWing.length >= 3) {
    const ringOf = (p: P2[]) => [p.map(({ x, y }): [number, number] => [x, y])];
    const unioned = safeUnion(pieces.map(ringOf));
    if (unioned.length === 1 && unioned[0].length >= 1) {
      const outer = cleanPoly(unioned[0][0].map(([x, y]) => ({ x, y })));
      if (outer.length >= 3 && isSimplePolygon(outer)) {
        cutOutline = outer;
        unifiedSingle = unioned[0].length === 1;
      }
    }
  }

  const validContact = !!(rSlot && lSlot && ridgeSpans.length > 0 && unifiedSingle && cutOutline.length >= 3);

  return {
    rightWing,
    leftWing,
    rightSkirt,
    leftSkirt,
    rightTab: rTab?.poly ?? null,
    leftTab: lTab?.poly ?? null,
    cutOutline,
    ridgeCrease,
    rightTabCrease: rTab?.crease ?? null,
    leftTabCrease: lTab?.crease ?? null,
    floorSlot: rSlot ? makeSlotLine(rSlot) : null,
    backSlot: lSlot ? makeSlotLine(lSlot) : null,
    floorTabPoly: rSlot ? makeTabPoly(rSlot) : null,
    backTabPoly: lSlot ? makeTabPoly(lSlot) : null,
    validContact,
  };
}

export function vslotClosedFootprint(layer: Layer) {
  const frame = vslotFrame(layer, 0);
  const geom = vslotGeometry(layer);
  const mapRight = (p: P2) => frame.mapFloor(p.x, p.y);
  const mapLeft = (p: P2) => frame.mapBack(p.x, p.y);

  const rightPts = [...geom.rightWing, ...(geom.rightSkirt ?? [])].map(mapRight);
  const leftPts = [...geom.leftWing, ...(geom.leftSkirt ?? [])].map(mapLeft);
  const polygons: P2[][] = [];
  if (geom.rightWing.length >= 3) polygons.push(geom.rightWing.map(mapRight).map(({ x, y }) => ({ x, y })));
  if (geom.leftWing.length >= 3) polygons.push(geom.leftWing.map(mapLeft).map(({ x, y }) => ({ x, y })));
  if (geom.rightSkirt && geom.rightSkirt.length >= 3) polygons.push(geom.rightSkirt.map(mapRight).map(({ x, y }) => ({ x, y })));
  if (geom.leftSkirt && geom.leftSkirt.length >= 3) polygons.push(geom.leftSkirt.map(mapLeft).map(({ x, y }) => ({ x, y })));

  const all = [...rightPts, ...leftPts];
  if (!all.length) {
    return {
      polygons,
      all,
      minX: layer.x,
      maxX: layer.x,
      minY: 0,
      maxY: 0,
    };
  }
  return {
    polygons,
    all,
    minX: Math.min(...all.map((p) => p.x)),
    maxX: Math.max(...all.map((p) => p.x)),
    minY: Math.min(...all.map((p) => p.y)),
    maxY: Math.max(...all.map((p) => p.y)),
  };
}

export function vslotRemaining(layer: Layer, size = DEFAULT_SPREAD) {
  const fp = vslotClosedFootprint(layer);
  let minMargin = Infinity;
  let worstPoint: Point3 = { x: layer.x, y: 0, z: 0 };
  for (const p of fp.all) {
    const spineMargin = p.y < -0.05 ? p.y : Infinity;
    const margin = Math.min(p.x, size.width - p.x, spineMargin, size.depth - p.y);
    if (margin < minMargin) {
      minMargin = margin;
      worstPoint = p;
    }
  }
  if (!Number.isFinite(minMargin)) minMargin = 0;
  return { ...fp, remaining: round(minMargin), worstPoint };
}

export function vslotFitX(layer: Layer, size = DEFAULT_SPREAD): number | undefined {
  const fp = vslotClosedFootprint(layer);
  if (fp.minY < -0.05 || fp.maxY > size.depth - CLEARANCE) return undefined;
  const span = fp.maxX - fp.minX;
  if (span > size.width - 2 * CLEARANCE) return undefined;
  const dxMin = CLEARANCE - fp.minX;
  const dxMax = (size.width - CLEARANCE) - fp.maxX;
  const dx = dxMin > 0 ? dxMin : dxMax < 0 ? dxMax : 0;
  const target = round(clamp(layer.x + dx, STEP_EDGE, size.width - STEP_EDGE));
  const check = vslotRemaining({ ...layer, x: target }, size);
  return check.remaining >= CLEARANCE ? target : undefined;
}

function pointSegDist(p: P2, a: P2, b: P2): number {
  const vx = b.x - a.x, vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / len2, 0, 1);
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

function segSegDist(a1: P2, a2: P2, b1: P2, b2: P2): number {
  const cross = (o: P2, p: P2, q: P2) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(b1, b2, a1), d2 = cross(b1, b2, a2), d3 = cross(a1, a2, b1), d4 = cross(a1, a2, b2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(
    pointSegDist(a1, b1, b2),
    pointSegDist(a2, b1, b2),
    pointSegDist(b1, a1, a2),
    pointSegDist(b2, a1, a2),
  );
}

function polyEdges(poly: P2[]): [P2, P2][] {
  const edges: [P2, P2][] = [];
  for (let i = 0; i < poly.length - 1; i++) edges.push([poly[i], poly[i + 1]]);
  return edges;
}

function polyPolyMinDist(a: P2[], b: P2[]): number {
  let best = Infinity;
  for (const [a1, a2] of polyEdges(a)) {
    for (const [b1, b2] of polyEdges(b)) {
      best = Math.min(best, segSegDist(a1, a2, b1, b2));
      if (best === 0) return 0;
    }
  }
  return best;
}

export function vslotLayout(book: Book) {
  const layers = book.layers.filter((l) => l.surface === 'vslot');
  const geoms = new Map<string, VSlotGeometry>();
  const contactConflicts = new Set<string>();
  const slotConflicts = new Set<string>();

  for (const l of layers) {
    const geom = vslotGeometry(l);
    geoms.set(l.id, geom);
    if (!geom.validContact) contactConflicts.add(l.id);

    const mount = vslotMount(l);
    const pts: P2[] = mount === 'slot'
      ? [...(geom.floorSlot ?? []), ...(geom.backSlot ?? [])]
      : [...(geom.floorTabPoly ?? []), ...(geom.backTabPoly ?? [])];
    if (pts.some((p) => p.x < CLEARANCE || p.x > book.size.width - CLEARANCE || p.y < 1.5 || p.y > book.size.depth - CLEARANCE)) {
      slotConflicts.add(l.id);
    }
  }

  for (let i = 0; i < layers.length; i++) {
    const a = layers[i], ga = geoms.get(a.id)!;
    for (let j = i + 1; j < layers.length; j++) {
      const b = layers[j], gb = geoms.get(b.id)!;
      if (Math.abs(a.x - b.x) < VSLOT_WEB) {
        slotConflicts.add(a.id);
        slotConflicts.add(b.id);
        continue;
      }
      const floorA = vslotMount(a) === 'slot' ? ga.floorSlot : ga.floorTabPoly;
      const floorB = vslotMount(b) === 'slot' ? gb.floorSlot : gb.floorTabPoly;
      const backA = vslotMount(a) === 'slot' ? ga.backSlot : ga.backTabPoly;
      const backB = vslotMount(b) === 'slot' ? gb.backSlot : gb.backTabPoly;
      const dFloor = floorA && floorB ? (floorA.length === 2 && floorB.length === 2 ? segSegDist(floorA[0], floorA[1], floorB[0], floorB[1]) : polyPolyMinDist(floorA.length === 2 ? [floorA[0], floorA[1], floorA[0]] : floorA, floorB.length === 2 ? [floorB[0], floorB[1], floorB[0]] : floorB)) : Infinity;
      const dBack = backA && backB ? (backA.length === 2 && backB.length === 2 ? segSegDist(backA[0], backA[1], backB[0], backB[1]) : polyPolyMinDist(backA.length === 2 ? [backA[0], backA[1], backA[0]] : backA, backB.length === 2 ? [backB[0], backB[1], backB[0]] : backB)) : Infinity;
      if (Math.min(dFloor, dBack) < VSLOT_WEB) {
        slotConflicts.add(a.id);
        slotConflicts.add(b.id);
      }
    }
  }

  const conflicts = new Set([...contactConflicts, ...slotConflicts]);
  return { geoms, contactConflicts, slotConflicts, conflicts };
}
