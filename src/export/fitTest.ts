// The fit test (SHAPES_STUDIO_PLAN.md E7): before a whole design is cut, a small sheet of the joints it uses, each a
// corner of two small boards made by the engine itself (so its fingers or tabs and slots are the ones the design's
// boards get), at the material's clearance and a step looser and tighter. Cut it, push each pair together, and keep
// the clearance that went together snug: the label on each pair says which. A waffle's sheet is its crossing slots (W1). Kerf is as the design's own export sets it.
import type { ConnectionKind, Design, MaterialProfile } from '../model/types';
import type { TaggedContour } from '../geom/types';
import { L, xformContour } from '../geom/vec';
import { addRootPanel, createDesign, growPanel, setMaterial, solve } from '../model/ops';
import { pieceCopies } from '../model/pack';
import { pieceLabel } from './label';
import type { PreparedSheet } from './prepare';

/** The joints whose fit the clearance sets, in the order the sheet shows them. */
export const FIT_KINDS: ConnectionKind[] = ['finger', 'tabslot'];

/** The joints a design's fit test shows: a waffle's crossing slots (a cross half-lap, W1), else the ones it uses, else its material's boards'. */
export function fitKinds(d: Pick<Design, 'connections' | 'material'> & Partial<Pick<Design, 'outcome'>>): ConnectionKind[] {
  if (d.outcome === 'waffle') return ['halflap'];
  const used = new Set(Object.values(d.connections).map((c) => c.kind));
  const kinds = FIT_KINDS.filter((k) => used.has(k));
  if (kinds.length) return kinds;
  return d.material.kind === 'plywood' ? ['finger', 'tabslot'] : ['tabslot'];
}

/** The clearances tried: a step tighter, the material's, a step looser (none below 0). */
export function fitClearances(m: MaterialProfile): number[] {
  const step = m.thickness >= 1 ? 0.1 : 0.05;
  const r = (x: number) => Math.round(x * 100) / 100;
  return [...new Set([r(Math.max(0, m.clearance - step)), r(m.clearance), r(m.clearance + step)])];
}

/** One joint's coupon: two boards meeting at a right angle by `kind`, as the cut lays them (each piece's contours). */
export function coupon(m: MaterialProfile, kind: ConnectionKind, clearance: number): { contours: TaggedContour[]; w: number; h: number }[] {
  if (kind === 'halflap') return crossCoupon(m, clearance);
  const d = createDesign();
  d.id = `fit-${kind}-${clearance}`;
  setMaterial(d, { ...m, clearance });
  // about three fingers' or tabs' worth along the joint, and room for the slots' web
  const len = Math.max(50, 12 * m.thickness), h = Math.max(30, 8 * m.thickness);
  const base = addRootPanel(d, 0, 0, len, h);
  if (!growPanel(d, base, 'e0', { height: h, angle: 90, dir: 'up', kind })) return [];
  solve(d);
  return pieceCopies(d).map((c) => ({ contours: c.contours, w: c.w, h: c.h }));
}

/**
 * A waffle's crossing (SHAPES_STUDIO_PLAN.md W1): two strips, one slotted from the top and one from the bottom to half
 * its height, each slot the waffle's own width (t + clearance), so they push together as two crossing slices do.
 */
function crossCoupon(m: MaterialProfile, clearance: number): { contours: TaggedContour[]; w: number; h: number }[] {
  const w = Math.max(40, 10 * m.thickness), h = Math.max(24, 6 * m.thickness), s = m.thickness + clearance;
  const x0 = (w - s) / 2, x1 = (w + s) / 2, mid = h / 2;
  const ring = (pts: [number, number][]): TaggedContour => ({ op: 'cut', role: 'outer', contour: { closed: true, segs: pts.map((a, i) => L({ x: a[0], y: a[1] }, { x: pts[(i + 1) % pts.length][0], y: pts[(i + 1) % pts.length][1] })) } });
  // y up: the slot from the top edge down to the middle, and the one from the bottom edge up to it
  const top = ring([[0, 0], [w, 0], [w, h], [x1, h], [x1, mid], [x0, mid], [x0, h], [0, h]]);
  const bottom = ring([[0, 0], [x0, 0], [x0, mid], [x1, mid], [x1, 0], [w, 0], [w, h], [0, h]]);
  return [
    { contours: [top], w, h },
    { contours: [bottom], w, h },
  ];
}

/**
 * The fit test as one sheet, ready for the SVG or DXF writer: a row for each joint the design uses, a pair of boards
 * for each clearance tried, each pair labelled by `label(clearance)`.
 */
export function fitTestSheet(d: Pick<Design, 'connections' | 'material'> & Partial<Pick<Design, 'outcome'>>, label: (kind: ConnectionKind, clearance: number) => string): PreparedSheet {
  const m = d.material;
  const gap = Math.max(6, 2 * m.thickness), margin = 10, textH = 8;
  const contours: TaggedContour[] = [];
  let y = 0, W = 0;
  for (const kind of fitKinds(d)) {
    let x = 0, rowH = 0;
    for (const c of fitClearances(m)) {
      const pieces = coupon(m, kind, c);
      if (!pieces.length) continue;
      const x0 = x;
      let h = 0;
      for (const p of pieces) {
        for (const q of p.contours) contours.push({ ...q, contour: xformContour({ tx: x, ty: y + textH + 2, rot: 0 }, q.contour) });
        x += p.w + gap;
        h = Math.max(h, p.h);
      }
      // the pair's clearance (and joint) under it
      const lw = x - gap - x0;
      for (const g of pieceLabel(label(kind, c), lw, textH)) contours.push({ ...g, contour: xformContour({ tx: x0, ty: y, rot: 0 }, g.contour) });
      x += 2 * gap;
      rowH = Math.max(rowH, h + textH + 2);
    }
    W = Math.max(W, x - 2 * gap);
    y += rowH + 2 * gap;
  }
  const shift = (c: TaggedContour): TaggedContour => ({ ...c, contour: xformContour({ tx: margin, ty: margin, rot: 0 }, c.contour) });
  return { index: 0, w: W + 2 * margin, h: Math.max(0, y - 2 * gap) + 2 * margin, contours: contours.map(shift) };
}
