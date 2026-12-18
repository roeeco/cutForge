import { contourBBox, xformContour } from '../geom/vec';
import { prepareExport, type KerfMode } from '../export/prepare';
import { addDetail, addRootPanel, createDesign } from '../model/ops';
import { pieceLabel } from '../export/label';
import type { PieceCopy } from '../model/pack';
import { minWeb } from '../model/materials';
import type { MaterialProfile } from '../model/types';
import { mm, runningSeries, slotSeries } from './measure';

export type CouponSetup = { setup: string; stock: string; face: string; grain: MaterialProfile['grain'] };

function fingerprint(values: unknown[]) {
  let hash = 2166136261;
  for (const char of JSON.stringify(values)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

export function couponId(type: 'kerf' | 'fit' | 'running', material: MaterialProfile, setup: CouponSetup, extra: unknown[] = []) {
  return fingerprint([1, type, material.id, material.kind, material.thickness, material.sheetW, material.sheetH,
    setup.setup, setup.stock, setup.face, setup.grain, ...extra]);
}

type Label = [text: string, x: number, y: number];
function notes(board: string, labels: Label[], c: PieceCopy) {
  if (c.pieceKey !== board) return [];
  return labels.flatMap(([text, x, y]) => pieceLabel(text, 20, 14).map((label) => ({
    ...label, contour: xformContour({ tx: x - 10 - c.origin.x, ty: y - 7 - c.origin.y, rot: 0 }, label.contour),
  })));
}

export function kerfCoupon(m: MaterialProfile, setup: CouponSetup) {
  const design = createDesign({ ...m, grain: setup.grain });
  design.sheetMargin = 5;
  const panel = addRootPanel(design, 0, 0, 38, 38);
  addDetail(design, panel, 'rect', 'cut', 19, 19, 20, 20, 'reference');
  const id = couponId('kerf', m, setup);
  return { id, output: prepareExport(design, 'nominal', undefined, (c) => notes(panel, [['X', 19, 5], ['Y', 5, 19], [id, 19, 33]], c)) };
}

export function fitCoupon(m: MaterialProfile, setup: CouponSetup, from: number, step: number, mode: KerfMode) {
  const slots = slotSeries(m.thickness, from, step);
  if (!slots || !Number.isFinite(m.kerf) || m.kerf < 0 || m.kerf > 2) return undefined;
  const max = slots.at(-1)!.width;
  const pitch = max + Math.max(6, minWeb(m) * 2) + m.kerf;
  const width = pitch * 5 + 8, height = 32;
  const design = createDesign({ ...m, grain: setup.grain });
  design.sheetMargin = 5;
  design.sheetSpacing = 4;
  const panel = addRootPanel(design, 0, 0, width, height);
  // Keep the left-to-right order fixed, even on stock without a grain setting.
  design.placements[panel + '#0'] = { x: 5, y: 5, sheet: 0, rot: 0, manual: true };
  const id = couponId('fit', m, setup, [m.kerf, from, step, mode]);
  const labels: Label[] = [[id, width / 2, 29]];
  addDetail(design, panel, 'rect', 'cut', 0, 3, 4, 4, 'orientation');
  for (const slot of slots) {
    const x = 4 + (slot.number - 0.5) * pitch;
    design.panels[panel].details.push({ id: `slot-${slot.number}`, shape: 'rect', op: 'cut', cx: x, cy: 17, w: slot.width, h: 14 });
    labels.push([String(slot.number), x, 6]);
  }
  const tongue = addRootPanel(design, 0, 0, 12, 30);
  const output = prepareExport(design, mode, undefined, (c) => [...notes(panel, labels, c), ...notes(tongue, [['T', 6, 15]], c)]);
  const holes = output.sheets.flatMap((s) => s.contours.filter((c) => c.role === 'hole'));
  const widths = holes.map((c) => {
    const b = contourBBox(c.contour);
    return mm(Math.min(b.maxX - b.minX, b.maxY - b.minY));
  }).sort((a, b) => a - b);
  const inset = mode === 'compensated' ? m.kerf : 0;
  const expected = slots.map((slot) => mm(slot.width - inset));
  if (output.errors.length || expected.some((w, i) => Math.abs(w - (widths[i] ?? Infinity)) > 0.002)
    || holes.length !== slots.length || width + 10 > m.sheetW || height + 10 > m.sheetH) return undefined;
  return { id, slots, mode, output, pathWidths: widths };
}

export function runningFitCoupon(m: MaterialProfile, setup: CouponSetup, from: number, step: number, mode: KerfMode) {
  const entries = runningSeries(m.thickness, from, step);
  if (!entries || !Number.isFinite(m.kerf) || m.kerf < 0 || m.kerf > 2) return undefined;
  const maxSlot = entries.at(-1)!.slot;
  const useSelfAxle = m.thickness >= 3 - 1e-6;
  const pitch = Math.max(maxSlot + Math.max(6, minWeb(m) * 2) + m.kerf, 16);
  const width = pitch * 5 + 8, height = 46;
  const design = createDesign({ ...m, grain: setup.grain });
  design.sheetMargin = 5;
  design.sheetSpacing = 4;
  const panel = addRootPanel(design, 0, 0, width, height);
  design.placements[panel + '#0'] = { x: 5, y: 5, sheet: 0, rot: 0, manual: true };
  const id = couponId('running', m, setup, [m.kerf, from, step, mode]);
  const labels: Label[] = [[id, width / 2, 43]];
  for (const entry of entries) {
    const x = 4 + (entry.number - 0.5) * pitch;
    const boreD = useSelfAxle ? mm(m.thickness * Math.SQRT2 + entry.clearance) : entry.bore;
    design.panels[panel].details.push(
      { id: `run-slot-${entry.number}`, shape: 'rect', op: 'cut', cx: x, cy: 14, w: entry.slot, h: 12 },
      { id: `run-bore-${entry.number}`, shape: 'circle', op: 'cut', cx: x, cy: 32, w: boreD, h: boreD },
    );
    labels.push([String(entry.number), x, 5]);
  }
  const tongue = addRootPanel(design, 0, 0, 12, 30);
  const output = prepareExport(design, mode, undefined, (c) => [...notes(panel, labels, c), ...notes(tongue, [['R', 6, 15]], c)]);
  if (output.errors.length || width + 10 > m.sheetW || height + 10 > m.sheetH) return undefined;
  return { id, entries, mode, output };
}
