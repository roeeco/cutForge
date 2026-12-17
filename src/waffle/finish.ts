// Slots that slide together (WAFFLE_MODE.md §6.3) and the problems found on the
// way (§6.4); milestone 53 adds the base plate and labels here. Since W1 (SHAPES_STUDIO_PLAN.md) the shared material is
// measured across each sheet's width, so two sheets that overlap where their middles miss still get their slots.
//
// An A slice and a B slice meet along a vertical line L. J = the material both
// keep on L, as height intervals. One split height m per crossing: A's slot
// runs from m up through A's top, B's from m down through B's bottom, so along
// L everything A keeps is below m and everything B keeps is above it, and each
// B slice dropped straight down meets no A material. Slot directions never
// alternate.
import type { Design } from '../model/types';
import type { TaggedContour } from '../geom/types';
import { scope, type CrossSection, type Kernel } from '../sculpt/kernel';
import { orderRings, upright, type Fam, type Part, type Poly, type SliceFrame, type WaffleModel } from './derive';
import type { V3, WaffleWindows } from '../model/types';
import { partLabel, partnerLabel } from './labels';
import type { MultiPolygon } from 'polygon-clipping';
import { safeUnion } from '../geom/clip';
import { applyKeySplit, planKeySplit } from '../model/keySplit';

/** A part ready to cut: its rings (slotted) and what is engraved on it. */
export type CutPart = Part & {
  engrave: TaggedContour[];
  held: boolean;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  /** W4: the part this piece was cut from when it was too big for the sheet (its key). */
  of?: string;
};
/** Where an A slice and a B slice cross: the line's place in each plane, the shared material, the split height. */
export type Crossing = {
  a: string;
  b: string;
  /** Where the line is in each plane (its point at height 0 along it; for upright square slices, its x). */
  xa: number;
  xb: number;
  /** The line in each plane's frame (W2), and the slot's width across it. */
  la: LineFrame;
  lb: LineFrame;
  ws: number;
  /** The sine of the angle between the two sheets. */
  sin: number;
  /** The split point as a share of the tallest shared stretch, and whether the student chose it. */
  ratio: number;
  forced: boolean;
  /** The shared material along the line (mm along it), and the split point. */
  J: [number, number][];
  m: number;
  splits: boolean;
  thin: boolean;
  aParts: string[];
  bParts: string[];
};
/** A line in a plane's 2D frame: a point on it and its unit direction (pointing up the world where it can). */
export type LineFrame = { p0: [number, number]; dir: [number, number] };
export type Problem =
  | { kind: 'unheld'; part: string; fam: Fam; sliceId: string; at: number }
  | { kind: 'split'; part: string; fam: Fam; sliceId: string }
  | { kind: 'thin'; part: string; fam: Fam; sliceId: string }
  | { kind: 'close'; fam: Fam; a: string; b: string; ids: [string, string] }
  | { kind: 'big'; part: string; fam: Fam; sliceId: string }
  /** W2: an A and a B slice crossing at under 60° (`deg`). */
  | { kind: 'flat'; a: string; b: string; deg: number; fam: Fam; sliceId: string }
  /** W2: two slices of one family that cut through each other. */
  | { kind: 'clash'; a: string; b: string; fam: Fam; sliceId: string }
  /** W3: parts that hold each other but nothing holds them to the rest (`parts` their labels). */
  | { kind: 'adrift'; parts: string; part: string; fam: Fam; sliceId: string; at: number }
  /** W3: a B part whose slots run different ways, so it cannot slide on (`a`, `b`: the A slices). */
  | { kind: 'jam'; part: string; a: string; b: string; fam: Fam; sliceId: string }
  /** W3: a B part that cannot slide down: `other`'s material is in its way. */
  | { kind: 'blocked'; part: string; other: string; fam: Fam; sliceId: string }
  /** W3: a spot narrower than the minimum ligament (`mm`), outlined in `spots` (the part's own coordinates). */
  | { kind: 'narrow'; part: string; mm: number; fam: Fam; sliceId: string; spots: Poly[] }
  /** W3: a shape no slice crosses where a part was kept: it is not in the waffle. */
  | { kind: 'missed'; shape: string; at: number };
/** A tab down through the base plate: the part it is on, where along its slice, how wide. */
export type Tab = { part: string; fam: Fam; at: number; x: number; w: number; frame: SliceFrame };
/** The base plate as a part: its outline (floor coordinates x, −z) with a slot for every tab, and its label. */
export type PlatePart = {
  key: 'w:base';
  label: string;
  polys: Poly[];
  engrave: TaggedContour[];
  bbox: { x0: number; y0: number; x1: number; y1: number };
  tabs: Tab[];
  /** A rim glued on its edge (W2), in the same floor coordinates. */
  rim?: { key: 'w:rim'; label: string; polys: Poly[]; engrave: TaggedContour[]; bbox: { x0: number; y0: number; x1: number; y1: number } };
};
export type Finished = {
  parts: CutPart[];
  crossings: Crossing[];
  problems: Problem[];
  plate: PlatePart | null;
  /** W5: how it goes together: B slides down onto A (the usual), or A goes up into B from below (turned A slices). */
  order?: 'bDown' | 'aUp';
};

/** The base plate's engraved label (the same in both languages, like A and B). */
export const BASE_LABEL = 'Base';
export const RIM_LABEL = 'Rim';

/** Ratios of an interval tried for the split height, best first. */
export const RATIOS = [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65];

/** The least material beside or beyond a slot (mm): plywood max(2t, 3), card and corrugated 3t. */
export function minLigament(d: Design): number {
  const t = d.material.thickness;
  return d.material.kind === 'plywood' ? Math.max(2 * t, 3) : 3 * t;
}

/** Heights where a vertical line x = X is inside the rings (even-odd), as intervals. */
export function lineIntervals(polys: Poly[], X: number): [number, number][] {
  const ys: number[] = [];
  for (const r of polys)
    for (let i = 0; i < r.length; i++) {
      const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length];
      if (x0 > X !== x1 > X) ys.push(y0 + ((X - x0) * (y1 - y0)) / (x1 - x0));
    }
  ys.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < ys.length; i += 2) if (ys[i + 1] - ys[i] > 1e-6) out.push([ys[i], ys[i + 1]]);
  return out;
}
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/**
 * Where two slice planes meet (W2), in each one's 2D frame, with the sine and |cosine| of the angle between them; null
 * when they are parallel. The line points up the world (or, level, along the first plane's +x), so A's slot opens
 * upwards along it and B slides down it.
 */
export function crossLine(FA: SliceFrame, FB: SliceFrame): { a: LineFrame; b: LineFrame; sin: number; cos: number } | null {
  const a = dot3(FA.s, FB.n), b = dot3(FA.u, FB.n), c0 = dot3([FA.o[0] - FB.o[0], FA.o[1] - FB.o[1], FA.o[2] - FB.o[2]], FB.n);
  const sin = Math.hypot(a, b);
  if (sin < 1e-6) return null;
  let dA: [number, number] = [-b / sin, a / sin];
  let d3: V3 = [FA.s[0] * dA[0] + FA.u[0] * dA[1], FA.s[1] * dA[0] + FA.u[1] * dA[1], FA.s[2] * dA[0] + FA.u[2] * dA[1]];
  if (d3[1] < -1e-9 || (Math.abs(d3[1]) <= 1e-9 && dA[0] < 0)) {
    dA = [-dA[0], -dA[1]];
    d3 = [-d3[0], -d3[1], -d3[2]];
  }
  const pA: [number, number] = [(-c0 * a) / (sin * sin), (-c0 * b) / (sin * sin)];
  const P: V3 = [FA.o[0] + FA.s[0] * pA[0] + FA.u[0] * pA[1], FA.o[1] + FA.s[1] * pA[0] + FA.u[1] * pA[1], FA.o[2] + FA.s[2] * pA[0] + FA.u[2] * pA[1]];
  const rel: V3 = [P[0] - FB.o[0], P[1] - FB.o[1], P[2] - FB.o[2]];
  const pB: [number, number] = [dot3(FB.s, rel), dot3(FB.u, rel)];
  const dB: [number, number] = [dot3(FB.s, d3), dot3(FB.u, d3)];
  // both lines start at one world point, where the line is at height 0 (so heights along it agree between the two
  // planes, and an upright plane's `p0[0]` is the familiar x of a vertical line)
  const k = Math.abs(d3[1]) > 1e-9 ? -P[1] / d3[1] : 0;
  const a0: [number, number] = [pA[0] + dA[0] * k, pA[1] + dA[1] * k], b0: [number, number] = [pB[0] + dB[0] * k, pB[1] + dB[1] * k];
  return { a: { p0: a0, dir: dA }, b: { p0: b0, dir: dB }, sin, cos: Math.abs(dot3(FA.n, FB.n)) };
}
/** Rings in a line's frame: x across the line (to its right), y along it. */
export function toLine(polys: Poly[], L: LineFrame): Poly[] {
  const [dx, dy] = L.dir;
  return polys.map((r) => r.map(([x, y]) => {
    const qx = x - L.p0[0], qy = y - L.p0[1];
    return [qx * dy - qy * dx, qx * dx + qy * dy] as [number, number];
  }));
}
/** A ring in a line's frame back in the plane's own. */
export function fromLine(r: Poly, L: LineFrame): Poly {
  const [dx, dy] = L.dir;
  return r.map(([a, b]) => [L.p0[0] + a * dy + b * dx, L.p0[1] - a * dx + b * dy] as [number, number]);
}

/**
 * The windows cut out of one part (W2): its outline shrunk by `wall`, less every slot grown by `wall` (a slot keeps
 * material on both sides); a ring takes that whole, a pattern only the cells that fit in it whole. Null: nothing.
 */
export function windowsIn(k: Kernel, part: CrossSection, slots: Poly[], win: WaffleWindows, minWall: number): CrossSection | null {
  const wall = Math.max(win.wall, minWall);
  let room = part.offset(-wall, 'Round');
  if (room.isEmpty()) return null;
  if (slots.length) room = room.subtract(k.CrossSection.ofPolygons(slots, 'NonZero').offset(wall, 'Square'));
  if (room.isEmpty() || room.area() < wall * wall) return null;
  if (win.style === 'ring') return room;
  const size = Math.max(4, win.size ?? 12);
  const P = size + wall;
  // each cell's points about its centre, and the radius that holds it
  const n = win.style === 'square' ? 4 : win.style === 'hexagon' ? 6 : 24;
  const R = win.style === 'square' ? size / Math.SQRT2 : win.style === 'hexagon' ? size / Math.sqrt(3) : size / 2;
  const a0 = win.style === 'square' ? Math.PI / 4 : Math.PI / 6;
  const shape = Array.from({ length: n }, (_, i) => [R * Math.cos(a0 + (2 * Math.PI * i) / n), R * Math.sin(a0 + (2 * Math.PI * i) / n)] as [number, number]);
  // centres where a whole cell fits: inside the room shrunk by the cell's radius
  const core = room.offset(-R, 'Round');
  if (core.isEmpty()) return null;
  const rings = polysOfCs(core);
  const inside = (x: number, y: number) => {
    let c = false;
    for (const r of rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i], [xj, yj] = r[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
      }
    return c;
  };
  const b = core.bounds();
  // squares on a square grid; hexagons and circles packed (rows P·√3/2 apart, every other one half a step over)
  const dy = win.style === 'square' ? P : (P * Math.sqrt(3)) / 2;
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  const cells: Poly[] = [];
  for (let j = Math.floor((b.min[1] - cy) / dy) - 1; j * dy + cy <= b.max[1] + dy; j++) {
    const off = win.style === 'square' || j % 2 === 0 ? 0 : P / 2;
    for (let i = Math.floor((b.min[0] - cx) / P) - 1; i * P + cx <= b.max[0] + P; i++) {
      const x = cx + i * P + off, y = cy + j * dy;
      if (inside(x, y)) cells.push(shape.map(([u, v]) => [x + u, y + v]));
      if (cells.length > 2000) return null;
    }
  }
  return cells.length ? k.CrossSection.ofPolygons(cells, 'NonZero') : null;
}

/** Heights where a part has material anywhere in the band x ± w/2 (the crossing sheet's width): the line sampled across it. */
export function acrossSheet(polys: Poly[], X: number, w: number): [number, number][] {
  const n = 6;
  return unionIv(Array.from({ length: n + 1 }, (_, i) => lineIntervals(polys, X - w / 2 + (i * w) / n)).flat());
}
function unionIv(list: [number, number][]): [number, number][] {
  const s = [...list].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const iv of s) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], iv[1]);
    else out.push([...iv]);
  }
  return out;
}
function intersectIv(a: [number, number][], b: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const x of a)
    for (const y of b) {
      const lo = Math.max(x[0], y[0]), hi = Math.min(x[1], y[1]);
      if (hi - lo > 1e-6) out.push([lo, hi]);
    }
  return out.sort((p, q) => p[0] - q[0]);
}
const bboxOf = (polys: Poly[]) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of polys) for (const [x, y] of r) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
  return { x0, y0, x1, y1 };
};
const rect = (x0: number, x1: number, y0: number, y1: number): Poly => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

export function finishParts(k: Kernel, d: Design, m: WaffleModel): Finished {
  return scope(() => {
    const w = m.slot;
    const lig = minLigament(d);
    const parts = m.parts;
    const cs = new Map<string, CrossSection>(parts.map((p) => [p.key, k.CrossSection.ofPolygons(p.polys, 'NonZero')]));
    const bb = new Map(parts.map((p) => [p.key, bboxOf(p.polys)]));
    const bySlice = (fam: Fam, id: string) => parts.filter((p) => p.fam === fam && p.sliceId === id);
    const regions = (c: CrossSection) => c.decompose().length;
    const slotsOf = new Map<string, Poly[]>(parts.map((p) => [p.key, []]));
    const held = new Set<string>();
    const crossings: Crossing[] = [];
    const flat: Problem[] = [];
    const A = m.slices.filter((s) => s.fam === 'a'), B = m.slices.filter((s) => s.fam === 'b');
    // the clearance alone (the slot of a square crossing is t + it)
    const clear = w - m.t;
    for (const sa of A) {
      const pa = bySlice('a', sa.id);
      if (!pa.length) continue;
      for (const sb of B) {
        const pb = bySlice('b', sb.id);
        if (!pb.length) continue;
        // the line where the planes meet, in each one's frame (W2: at any angle; upright and square, x = at_b in
        // A's plane and x = −at_a in B's, running straight up)
        const X = crossLine(sa.frame, sb.frame);
        if (!X) continue;
        // a slot across a sheet met at θ: t/sinθ + t·|cotθ| + the clearance (MODEL_MODES_RESEARCH.md §2)
        const ws = (m.t * (1 + X.cos)) / X.sin + clear;
        // each part in the line's frame: x across the line, y along it (up)
        const inA = new Map(pa.map((p) => [p.key, toLine(p.polys, X.a)]));
        const inB = new Map(pb.map((p) => [p.key, toLine(p.polys, X.b)]));
        // what each part keeps across the other sheet's whole width, not on the line alone (W1, *give way*): at an
        // inside corner the line can miss the solid while the two sheets still overlap there
        const ivA = new Map(pa.map((p) => [p.key, acrossSheet(inA.get(p.key)!, 0, ws)]));
        const ivB = new Map(pb.map((p) => [p.key, acrossSheet(inB.get(p.key)!, 0, ws)]));
        const J = intersectIv(unionIv([...ivA.values()].flat()), unionIv([...ivB.values()].flat()));
        if (!J.length) continue;
        // a crossing flatter than 60°: long, weak slots (a warning; under 15° no slot is cut)
        const deg = Math.round((Math.asin(Math.min(1, X.sin)) * 180) / Math.PI);
        if (deg < 60) flat.push({ kind: 'flat', a: sa.label, b: sb.label, deg, fam: 'a', sliceId: sa.id });
        if (deg < 15) continue;
        const touches = (iv: [number, number][]) => iv.some((x) => J.some((j) => Math.min(x[1], j[1]) - Math.max(x[0], j[0]) > 1e-6));
        const aParts = pa.filter((p) => touches(ivA.get(p.key)!)).map((p) => p.key);
        const bParts = pb.filter((p) => touches(ivB.get(p.key)!)).map((p) => p.key);
        const topA = Math.max(...pa.map((p) => bboxOf(inA.get(p.key)!).y1)) + 1, botB = Math.min(...pb.map((p) => bboxOf(inB.get(p.key)!).y0)) - 1;
        // a slot in a part's own frame: the strip along the line from `lo` to `hi`
        const slotA = (lo: number, hi: number) => fromLine(rect(-ws / 2, ws / 2, lo, hi), X.a);
        const slotB = (lo: number, hi: number) => fromLine(rect(-ws / 2, ws / 2, lo, hi), X.b);
        // candidates: on each interval of J, tallest first
        const order = [...J].sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
        type Cand = { m: number; split: number; thin: number; dr: number };
        let best: Cand | null = null;
        const better = (x: Cand, y: Cand | null) => !y || x.split < y.split || (x.split === y.split && (x.thin < y.thin || (x.thin === y.thin && x.dr < y.dr - 1e-9)));
        for (const iv of order) {
          for (const r of RATIOS) {
            const mm = iv[0] + r * (iv[1] - iv[0]);
            const thin = (mm - iv[0] < lig ? 1 : 0) + (iv[1] - mm < lig ? 1 : 0);
            const c0: Cand = { m: mm, split: 0, thin, dr: Math.abs(r - 0.5) };
            // splitting is costly to test: skip a candidate that cannot beat the best on the cheap terms
            if (best && best.split === 0 && !better({ ...c0, split: 0 }, best)) continue;
            const ra = slotA(mm, topA), rb = slotB(botB, mm);
            let split = 0;
            for (const key of aParts) if (regions(cs.get(key)!.subtract([ra])) > 1) split++;
            for (const key of bParts) if (regions(cs.get(key)!.subtract([rb])) > 1) split++;
            const c: Cand = { ...c0, split };
            if (better(c, best)) best = c;
            if (best && best.split === 0 && best.thin === 0 && best.dr === 0) break;
          }
          if (best && best.split === 0 && best.thin === 0 && best.dr === 0) break;
        }
        // a split height chosen by hand (W2): on the tallest stretch, the slots meet there whatever splits
        const want = d.waffle?.ratios?.[`${sa.id}|${sb.id}`];
        if (want !== undefined) {
          const iv = order[0], r = Math.max(0.35, Math.min(0.65, want));
          const mm = iv[0] + r * (iv[1] - iv[0]);
          let split = 0;
          for (const key of aParts) if (regions(cs.get(key)!.subtract([slotA(mm, topA)])) > 1) split++;
          for (const key of bParts) if (regions(cs.get(key)!.subtract([slotB(botB, mm)])) > 1) split++;
          best = { m: mm, split, thin: (mm - iv[0] < lig ? 1 : 0) + (iv[1] - mm < lig ? 1 : 0), dr: Math.abs(r - 0.5) };
        }
        const mm = best!.m;
        const tall = order[0];
        const ratio = Math.round(((mm - tall[0]) / Math.max(1e-9, tall[1] - tall[0])) * 100) / 100;
        // slots reach 1 mm past the outline, so no hair-thin sliver is left
        for (const key of aParts) slotsOf.get(key)!.push(slotA(mm, topA));
        for (const key of bParts) slotsOf.get(key)!.push(slotB(botB, mm));
        for (const key of [...aParts, ...bParts]) held.add(key);
        crossings.push({ a: sa.id, b: sb.id, xa: X.a.p0[0], xb: X.b.p0[0], la: X.a, lb: X.b, ws, sin: X.sin, ratio, forced: want !== undefined, J, m: mm, splits: best!.split > 0, thin: best!.thin > 0, aParts, bParts });
      }
    }
    // slices of one family that cut through each other (a turned slice meeting its neighbour inside the solid)
    const clash: Problem[] = [];
    for (const fam of ['a', 'b'] as Fam[]) {
      const sl = m.slices.filter((s) => s.fam === fam);
      for (let i = 0; i < sl.length; i++)
        for (let j = i + 1; j < sl.length; j++) {
          const p = sl[i], q = sl[j];
          if (!p.tilt && !p.roll && !q.tilt && !q.roll) continue;
          const X = crossLine(p.frame, q.frame);
          if (!X) continue;
          const ws = (m.t * (1 + X.cos)) / Math.max(X.sin, 0.05) + clear;
          const ivP = unionIv(bySlice(fam, p.id).flatMap((x) => acrossSheet(toLine(x.polys, X.a), 0, ws)));
          const ivQ = unionIv(bySlice(fam, q.id).flatMap((x) => acrossSheet(toLine(x.polys, X.b), 0, ws)));
          if (intersectIv(ivP, ivQ).length) clash.push({ kind: 'clash', a: p.label, b: q.label, fam, sliceId: q.id });
        }
    }
    const problems: Problem[] = [...flat, ...clash];
    const tabs: Tab[] = [];
    const out: CutPart[] = parts.map((p) => {
      const slots = slotsOf.get(p.key)!;
      let cut = cs.get(p.key)!;
      if (slots.length) cut = cut.subtract(k.CrossSection.ofPolygons(slots, 'NonZero'));
      if (slots.length && cut.decompose().length > 1) problems.push({ kind: 'split', part: p.label, fam: p.fam, sliceId: p.sliceId });
      // tabs down through the base plate, on straight runs of the bottom outline along the plate's top
      if (m.plateY !== null && upright(p.frame)) {
        const mine = placeTabs(polysOfCs(cut), m.plateY, m.t, w, crossings.filter((c) => c.bParts.includes(p.key) && Math.abs(c.lb.dir[0]) < 1e-6).map((c) => c.xb));
        for (const x of mine) tabs.push({ part: p.key, fam: p.fam, at: p.at, x: x.c, w: x.w, frame: p.frame });
        if (mine.length) {
          cut = cut.add(k.CrossSection.ofPolygons(mine.map((x) => rect(x.c - x.w / 2, x.c + x.w / 2, m.plateY! - m.t, m.plateY! + 0.01)), 'NonZero'));
          held.add(p.key);
        }
      }
      const win = d.waffle?.windows;
      const holes = win ? windowsIn(k, cs.get(p.key)!, slots, win, Math.max(lig, 2 * m.t)) : null;
      if (holes) cut = cut.subtract(holes);
      const polys = slots.length || holes || tabs.some((x) => x.part === p.key) ? orderRings(polysOfCs(cut)) : p.polys;
      return { ...p, polys, engrave: [], held: held.has(p.key), bbox: bboxOf(polys) };
    });
    // the base plate: its outline with a slot for every tab (the tab plus the clearance each way)
    let plate: PlatePart | null = null;
    if (m.plate && m.plateY !== null) {
      const holes = tabs.map((tb) => {
        const f = tb.frame;
        const hu = (tb.w + (w - m.t)) / 2, hv = w / 2;
        return [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([u, v]) => {
          const px = f.o[0] + f.s[0] * (tb.x + u) + f.n[0] * v, pz = f.o[2] + f.s[2] * (tb.x + u) + f.n[2] * v;
          return [px, -pz] as [number, number];
        });
      });
      let pc = k.CrossSection.ofPolygons(m.plate, 'NonZero');
      if (holes.length) pc = pc.subtract(k.CrossSection.ofPolygons(holes, 'NonZero'));
      const polys = orderRings(polysOfCs(pc));
      plate = { key: 'w:base', label: BASE_LABEL, polys, engrave: [], bbox: bboxOf(polys), tabs };
      // a rim on its edge: no wider than the margin, so it stays clear of the tabs' holes
      const base = d.waffle?.base;
      const rw = Math.min(base?.rim ?? 0, (base?.margin ?? 0) - 1);
      if (rw >= Math.max(3, m.t)) {
        const outer = k.CrossSection.ofPolygons(m.plate, 'NonZero');
        const ring = outer.subtract(outer.offset(-rw, 'Miter'));
        const rp = orderRings(polysOfCs(ring));
        if (rp.length) plate.rim = { key: 'w:rim', label: RIM_LABEL, polys: rp, engrave: [], bbox: bboxOf(rp) };
      }
    }
    for (const c of crossings)
      if (c.thin)
        for (const key of [...c.aParts, ...c.bParts]) {
          const p = parts.find((x) => x.key === key)!;
          if (!problems.some((x) => x.kind === 'thin' && x.part === p.label)) problems.push({ kind: 'thin', part: p.label, fam: p.fam, sliceId: p.sliceId });
        }
    for (const p of out) if (!p.held) problems.push({ kind: 'unheld', part: p.label, fam: p.fam, sliceId: p.sliceId, at: (p.bbox.x0 + p.bbox.x1) / 2 });
    // slices of one family too close together
    for (const fam of ['a', 'b'] as Fam[]) {
      const sl = m.slices.filter((s) => s.fam === fam);
      for (let i = 0; i + 1 < sl.length; i++) if (sl[i + 1].at - sl[i].at < m.t + 2 - 1e-6) problems.push({ kind: 'close', fam, a: sl[i].label, b: sl[i + 1].label, ids: [sl[i].id, sl[i + 1].id] });
    }
    const asm = assemblyProblems(m, out, crossings, tabs, plate !== null);
    problems.push(...asm.problems);
    // thin spots: a neck narrower than the minimum ligament, where an opening by half of it (shrink, grow back) parts
    // the part in two; the bits it took that joined the pieces are lit. Points and horns beside a slot are not necks.
    // A part already said to be thin is not said twice.
    for (const p of out) {
      if (problems.some((x) => x.kind === 'thin' && x.part === p.label)) continue;
      const c = k.CrossSection.ofPolygons(p.polys, 'NonZero');
      const opened = c.offset(-lig / 2, 'Round').offset(lig / 2, 'Round');
      const pieces = opened.decompose().filter((x) => x.area() > lig * lig);
      if (pieces.length < 2) continue;
      const necks = c.subtract(opened).decompose().filter((g) => {
        const grown = g.offset(0.5, 'Square');
        return pieces.filter((q) => !grown.intersect(q).isEmpty()).length >= 2;
      });
      if (necks.length) problems.push({ kind: 'narrow', part: p.label, mm: Math.round(lig * 10) / 10, fam: p.fam, sliceId: p.sliceId, spots: necks.flatMap((x) => polysOfCs(x)) });
    }
    // shapes left out: one slice of A through each one's middle puts it in
    const fa = m.frames.a;
    for (const x of m.missed) problems.push({ kind: 'missed', shape: x.shape, at: Math.round(((x.at[0] - fa.c[0]) * fa.n[0] + (x.at[2] - fa.c[2]) * fa.n[2]) * 10) / 10 });
    // larger than the sheet both ways: said, or (asked) cut across into pieces that fit, joined by keys (W4, the
    // boards' splitter: its cuts keep clear of the outline's corners, so of every slot and window)
    const W = d.material.sheetW - 2 * d.sheetMargin, H = d.material.sheetH - 2 * d.sheetMargin;
    const canTurn = d.material.kind !== 'corrugated';
    const fits = (b: CutPart['bbox']) => {
      const pw = b.x1 - b.x0, ph = b.y1 - b.y0;
      return (pw <= W + 1e-6 && ph <= H + 1e-6) || (canTurn && ph <= W + 1e-6 && pw <= H + 1e-6);
    };
    const final: CutPart[] = [];
    for (const p of out) {
      if (fits(p.bbox)) {
        final.push(p);
        continue;
      }
      const cut = d.waffle?.splitBig ? splitPart(p, d, W, H, canTurn) : null;
      if (cut) final.push(...cut);
      else {
        final.push(p);
        problems.push({ kind: 'big', part: p.label, fam: p.fam, sliceId: p.sliceId });
      }
    }
    return { parts: final, crossings, problems, plate, order: asm.order };
  });
}

/** A part's rings closed, as one polygon-clipping polygon per outer ring (outers first, then holes, from `orderRings`). */
function asMulti(polys: Poly[]): MultiPolygon {
  const ring = (r: Poly) => [...r, r[0]] as [number, number][];
  const area = (r: Poly) => r.reduce((a, [x, y], i) => a + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0);
  const outers = polys.filter((r) => area(r) > 0), holes = polys.filter((r) => area(r) <= 0);
  return outers.length === 1 ? [[ring(outers[0]), ...holes.map(ring)]] : safeUnion(polys.map((r) => [ring(r)]));
}
/** W4: a part too big for the sheet cut into keyed pieces (`A3-1`, `A3-2`), or null when no cut is clear. */
function splitPart(p: CutPart, d: Design, W: number, H: number, canTurn: boolean): CutPart[] | null {
  const merged = asMulti(p.polys);
  const plan = planKeySplit(merged, [], d.material, W, H, canTurn);
  if (!plan) return null;
  const pieces = applyKeySplit(merged, plan);
  if (pieces.length < 2) return null;
  return pieces.map((mp, i) => {
    const polys = orderRings(mp.flatMap((poly) => poly.map((r) => r.slice(0, -1) as Poly)));
    const label = `${p.label}-${i + 1}`;
    return { ...p, key: `${p.key}-${i + 1}`, label, polys, engrave: [], bbox: bboxOf(polys), of: p.key };
  });
}

/**
 * W3, putting it together: A stands first, each B part slides down its slots onto it. Parts joined by slots or plate
 * tabs make groups (union-find); one apart from the rest is *adrift*. A B part whose slots run different ways in its
 * plane cannot slide (*jam*); one with A material above it in its path, where no slot lets it pass, is *blocked*.
 */
function assemblyProblems(m: WaffleModel, out: CutPart[], crossings: Crossing[], tabs: Tab[], plate: boolean): { problems: Problem[]; order: 'bDown' | 'aUp' } {
  const problems: Problem[] = [];
  const n = out.length;
  const ix = new Map(out.map((p, i) => [p.key, i]));
  const up = Array.from({ length: n + 1 }, (_, i) => i);
  const find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
  const join = (i: number, j: number) => void (up[find(i)] = find(j));
  for (const c of crossings) {
    const keys = [...c.aParts, ...c.bParts].map((k) => ix.get(k)).filter((i): i is number => i !== undefined);
    for (const i of keys.slice(1)) join(keys[0], i);
  }
  for (const tb of tabs) if (ix.has(tb.part)) join(ix.get(tb.part)!, n);
  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);
  const all = [...groups.entries()];
  const main = plate && all.some(([r]) => r === find(n)) ? find(n) : all.sort((a, b) => b[1].length - a[1].length)[0]?.[0];
  for (const [root, members] of groups) {
    if (root === main || members.length < 2) continue;
    const ps = members.map((i) => out[i]);
    const p = ps[0];
    problems.push({ kind: 'adrift', parts: ps.map((x) => x.label).join(', '), part: p.label, fam: p.fam, sliceId: p.sliceId, at: (p.bbox.x0 + p.bbox.x1) / 2 });
  }
  const label = (fam: Fam, id: string) => m.slices.find((s) => s.fam === fam && s.id === id)?.label ?? '';
  const A = m.slices.filter((s) => s.fam === 'a');
  // a part's slots all run one way in its plane, or the first two that do not
  const tol = Math.sin((0.5 * Math.PI) / 180);
  const odd = (p: CutPart): [Crossing, Crossing] | null => {
    const isB = p.fam === 'b';
    const mine = crossings.filter((c) => (isB ? c.bParts : c.aParts).includes(p.key));
    const dir = (c: Crossing) => (isB ? c.lb.dir : c.la.dir);
    const o = mine.find((c) => Math.abs(dir(c)[0] * dir(mine[0])[1] - dir(c)[1] * dir(mine[0])[0]) > tol);
    return o ? [mine[0], o] : null;
  };
  // B slides down onto A; where a turned A makes that impossible, A may still go up into B from below (not with a
  // plate: both stand in it)
  const jamB = out.filter((p) => p.fam === 'b').map((p) => [p, odd(p)] as const).filter(([, x]) => x);
  if (jamB.length && (plate || out.some((p) => p.fam === 'a' && odd(p)))) {
    for (const [p, x] of jamB) problems.push({ kind: 'jam', part: p.label, a: label('a', x![0].a), b: label('a', x![1].a), fam: 'b', sliceId: p.sliceId });
  }
  if (jamB.length) return { problems, order: plate ? 'bDown' : 'aUp' };
  for (const p of out.filter((x) => x.fam === 'b')) {
    const mine = crossings.filter((c) => c.bParts.includes(p.key));
    if (!mine.length) continue;
    const d0 = mine[0].lb.dir;
    // its path: every A slice whose line in this plane runs the way it slides
    const sb = m.slices.find((s) => s.fam === 'b' && s.id === p.sliceId)!;
    for (const sa of A) {
      const X = crossLine(sa.frame, sb.frame);
      if (!X || Math.abs(X.b.dir[0] * d0[1] - X.b.dir[1] * d0[0]) > 1e-3) continue;
      const half = (m.t / (2 * X.sin)) * 0.9;
      const mineIv = acrossSheet(toLine(p.polys, X.b), 0, 2 * half);
      if (!mineIv.length) continue;
      const bottom = Math.min(...mineIv.map((v) => v[0]));
      const inWay = out.filter((q) => q.fam === 'a' && q.sliceId === sa.id).find((q) => acrossSheet(toLine(q.polys, X.a), 0, 2 * half).some(([, y1]) => y1 > bottom + 0.5));
      if (inWay) {
        problems.push({ kind: 'blocked', part: p.label, other: inWay.label, fam: 'b', sliceId: p.sliceId });
        break;
      }
    }
  }
  return { problems, order: 'bDown' };
}

/**
 * Engraved labels (milestone 53), added only when the pieces are built (the cut plan, the export):
 * each part's label at its deepest point, the partner's beside each slot mouth, and the plate's.
 */
export function labelParts(m: WaffleModel, f: Finished, lines = false): Finished {
  const w = m.slot;
  const crossings = f.crossings;
  const parts = m.parts;
  const out = f.parts.map((p) => ({ ...p, engrave: [...p.engrave] }));
  const plate = f.plate ? { ...f.plate, engrave: [...f.plate.engrave] } : null;
    // labels: each part's at its deepest point, the partner's beside each slot mouth
    const sliceLabel = new Map(m.slices.map((sl) => [`${sl.fam}:${sl.id}`, sl.label]));
    for (const p of out) {
      p.engrave.push(...partLabel(p.polys, p.label, p.key));
      let n = 0;
      for (const c of crossings) {
        const isA = c.aParts.includes(p.of ?? p.key), isB = c.bParts.includes(p.of ?? p.key);
        if (!isA && !isB) continue;
        // the mouth on the crossing line (in the line's frame, then back in the part's: for an upright square
        // crossing the same x and height)
        const L = isA ? c.la : c.lb;
        const iv = lineIntervals(toLine(parts.find((q) => q.key === (p.of ?? p.key))!.polys, L), 0);
        if (!iv.length) continue;
        const [[mx, my]] = fromLine([[0, isA ? Math.max(...iv.map((v) => v[1])) : Math.min(...iv.map((v) => v[0]))]], L);
        const partner = sliceLabel.get(isA ? `b:${c.b}` : `a:${c.a}`) ?? '';
        p.engrave.push(...partnerLabel(p.polys, partner, p.key, n++, mx, Math.max(w, c.ws) / 2, my, isA));
      }
    }
    if (plate) plate.engrave.push(...partLabel(plate.polys, plate.label, plate.key));
    if (plate?.rim) plate.rim = { ...plate.rim, engrave: partLabel(plate.rim.polys, plate.rim.label, plate.rim.key) };
    // the partner sheet's two faces engraved where it passes the part's uncut stretch (W2): the slices line up by eye
    if (lines)
      for (const p of out)
        for (const c of crossings) {
          const isA = c.aParts.includes(p.of ?? p.key), isB = c.bParts.includes(p.of ?? p.key);
          if (!isA && !isB) continue;
          const L = isA ? c.la : c.lb;
          const inL = toLine(p.polys, L);
          const half = m.t / (2 * Math.max(c.sin, 0.25));
          for (const [j0, j1] of c.J) {
            const lo = isA ? j0 : Math.max(j0, c.m), hi = isA ? Math.min(j1, c.m) : j1;
            if (hi - lo < 1) continue;
            for (const off of [-half, half])
              for (const [y0, y1] of intersectIv(lineIntervals(inL, off), [[lo, hi]])) {
                if (y1 - y0 < 1) continue;
                const [a, b] = fromLine([[off, y0], [off, y1]], L);
                p.engrave.push({ op: 'engrave', role: 'line', contour: { closed: false, segs: [{ k: 'L', a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] } }] }, ref: { pieceKey: p.key } });
              }
          }
        }
  return { ...f, parts: out, plate };
}

const polysOfCs = (c: CrossSection): Poly[] => c.toPolygons().map((r) => r.map(([x, y]) => [x, y] as [number, number]));

/**
 * Tabs on a part's bottom outline where it runs along the plate's top (y = Y) for more than 3t: width
 * max(3t, 8 mm) clamped to the run, one per run under 60 mm and two above (at 25% and 75%), each
 * keeping t + 2 mm from any B slot mouth (`mouths`: slot centres, `w` their width).
 */
export function placeTabs(polys: Poly[], Y: number, t: number, w: number, mouths: number[]): { c: number; w: number }[] {
  const runs: [number, number][] = [];
  for (const r of polys)
    for (let i = 0; i < r.length; i++) {
      const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length];
      if (Math.abs(y0 - Y) < 1e-4 && Math.abs(y1 - Y) < 1e-4) runs.push([Math.min(x0, x1), Math.max(x0, x1)]);
    }
  const merged = unionIv(runs).filter(([a, b]) => b - a > 3 * t);
  const out: { c: number; w: number }[] = [];
  const keep = t + 2;
  for (const [a, b] of merged) {
    const len = b - a;
    const tw = Math.min(Math.max(3 * t, 8), len);
    const want = len < 60 ? [0.5] : [0.25, 0.75];
    for (const f of want) {
      let c = a + f * len;
      // the stretches of the run where a tab's middle may sit
      const lo = a + tw / 2, hi = b - tw / 2;
      const banned = mouths.map((x) => [x - w / 2 - keep - tw / 2, x + w / 2 + keep + tw / 2] as [number, number]);
      const ok = (x: number) => x >= lo - 1e-9 && x <= hi + 1e-9 && !banned.some(([p, q]) => x > p + 1e-9 && x < q - 1e-9);
      if (!ok(c)) {
        const options = [lo, hi, ...banned.flat()].filter(ok).sort((p, q) => Math.abs(p - c) - Math.abs(q - c));
        if (!options.length) continue;
        c = options[0];
      }
      if (!out.some((o) => Math.abs(o.c - c) < tw)) out.push({ c, w: tw });
    }
  }
  return out;
}
