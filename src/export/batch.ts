// Fit compatible student or project pieces onto shared sheets by their true
// shape, each with its owner on the guide layer.
import type { Design } from '../model/types';
import type { TaggedContour } from '../geom/types';
import { createDesign } from '../model/ops';
import { pieceCopies, placementXform, sheetGroups, type PieceCopy } from '../model/pack';
import { layoutShared } from '../model/nest';
import { flattenContour, pointInPolygon, polygonContour, xformContour } from '../geom/vec';
import { outlineText } from '../text/outline';
import { compensatePiece, kissPanels, type KerfMode, type PreparedSheet, type PrepError } from './prepare';
import { bendOf, mixedMaterials } from '../model/materials';
import { isStaleOrUnmade } from '../make/can';
import { lineDashes } from '../model/lines';
import { pieceLabel } from './label';
import { refitArcs } from '../geom/arcfit';

export type BatchItem = { design: Design; label: string; id: string };
/** `skipped`: the items (by id) that could not be included, e.g. a damaged submission. */
export type BatchResult = { sheets: PreparedSheet[]; errors: PrepError[]; skipped: string[] } | { error: 'mixed' | 'mixedDesign' | 'empty' } | { error: 'stale'; stale: { id: string; label: string }[] };

function settings(d: Design, mode: KerfMode) {
  const m = d.material;
  const bend = bendOf(m);
  const lines = lineDashes(m);
  return {
    material: [m.kind, m.thickness], kerf: [m.kerf, mode], fit: m.clearance,
    setup: m.setup ?? '', sheet: [m.sheetW, m.sheetH, d.sheetMargin, d.sheetSpacing],
    orientation: [m.grain, !!d.allowRotate],
    bends: [m.foldAllowance, bend.smoothR, bend.patternR, bend.pitch, bend.k, bend.strain ?? 0.016, lines.perf, lines.crease],
  };
}

/** Production settings that must agree before two designs share sheets. */
export const productionKey = (d: Design, mode: KerfMode) => JSON.stringify(settings(d, mode));

export function productionDifferences(designs: readonly Design[], mode: KerfMode = 'nominal') {
  const [first, ...rest] = designs.map((d) => settings(d, mode));
  if (!first) return [];
  return (Object.keys(first) as (keyof typeof first)[]).filter((k) =>
    rest.some((current) => JSON.stringify(current[k]) !== JSON.stringify(first[k])));
}

export function productionBatches(items: BatchItem[], mode: KerfMode = 'nominal') {
  const groups = new Map<string, BatchItem[]>();
  for (const item of items) {
    const key = productionKey(item.design, mode);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return [...groups.values()].map((group, i) => ({
    number: i + 1, items: group, material: group[0].design.material, result: batchExport(group, mode),
  }));
}

/** The kiss-score note (the export's own words; a teacher's batch has no student language). */
const KISS_UP = 'THIS SIDE UP (kiss scores)', KISS_UP_SHORT = 'UP';

/** The smallest label text worth drawing (mm); a piece too small for it gets none (BUGFIX_PLAN B21). */
const MIN_LABEL = 1;

/** Name label, or initials when the name does not fit the piece, scaled to fit it both ways (or none). */
function label(text: string, w: number, h: number): TaggedContour[] {
  let size = Math.min(5, h / 4);
  if (size < MIN_LABEL) return [];
  let o = outlineText(text, 'rubik', size);
  if (o && o.maxX - o.minX > w * 0.8) {
    text = text.split(/\s+/).filter(Boolean).map((s) => [...s][0]).join('');
    o = outlineText(text, 'rubik', size);
  }
  if (!o) return [];
  const f = Math.min(1, (w * 0.8) / Math.max(1e-9, o.maxX - o.minX), (h * 0.8) / Math.max(1e-9, o.maxY - o.minY));
  if (f < 1) {
    size *= f;
    if (size < MIN_LABEL) return [];
    o = outlineText(text, 'rubik', size);
    if (!o) return [];
  }
  // centred on the piece
  const cx = (o.minX + o.maxX) / 2, cy = (o.minY + o.maxY) / 2;
  return o.polys.map((p) => ({ op: 'guide' as const, role: 'line' as const, contour: polygonContour(p.map((q) => ({ x: q.x - cx + w / 2, y: q.y - cy + h / 2 }))) }));
}

type Box = { x: number; y: number; w: number; h: number };

/** Is a point on the piece's board: inside its outline and in none of its holes? */
function onBoard(contours: TaggedContour[]): (x: number, y: number) => boolean {
  const flat = (cs: TaggedContour[]) => cs.map((t) => flattenContour(t.contour, 0.2));
  const outers = flat(contours.filter((t) => t.role === 'outer'));
  const holes = flat(contours.filter((t) => t.role !== 'outer' && t.op === 'cut' && t.contour.closed));
  return (x, y) => outers.some((o) => pointInPolygon({ x, y }, o)) && !holes.some((o) => pointInPolygon({ x, y }, o));
}

/** The largest upright box of whole board in a piece, on a grid of 32 cells along its longer side. */
function roomIn(on: (x: number, y: number) => boolean, w: number, h: number): Box | null {
  const s = Math.max(w, h) / 32, nx = Math.max(1, Math.floor(w / s)), ny = Math.max(1, Math.floor(h / s));
  const cw = w / nx, ch = h / ny;
  const up = new Array<number>(nx).fill(0);
  let best: Box | null = null;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const whole = [0.02, 0.5, 0.98].every((a) => [0.02, 0.5, 0.98].every((b) => on((i + a) * cw, (j + b) * ch)));
      up[i] = whole ? up[i] + 1 : 0;
    }
    for (let i = 0; i < nx; i++)
      for (let k = i, low = up[i]; k < nx && (low = Math.min(low, up[k])) > 0; k++) {
        const b = { x: i * cw, y: (j + 1 - low) * ch, w: (k - i + 1) * cw, h: low * ch };
        if (!best || b.w * b.h > best.w * best.h + 1e-9) best = b;
      }
  }
  return best;
}

/**
 * A piece's notes, on its board: in the middle of its box as ever, and where that would fall off it (a cut-away corner
 * or a window, where another student's piece may lie since pieces fit into each other) in its largest whole part.
 */
function notesOn(contours: TaggedContour[], w: number, h: number, draw: (w: number, h: number) => TaggedContour[]): TaggedContour[] {
  const on = onBoard(contours);
  const mid = draw(w, h);
  if (mid.every((t) => flattenContour(t.contour).every((q) => on(q.x, q.y)))) return mid;
  const box = roomIn(on, w, h);
  return box ? draw(box.w, box.h).map((t) => ({ ...t, contour: xformContour({ tx: box.x, ty: box.y, rot: 0 }, t.contour) })) : [];
}

export function batchExport(items: BatchItem[], kerfMode: KerfMode = 'nominal'): BatchResult {
  if (!items.length) return { error: 'empty' };
  if (items.some((it) => mixedMaterials(it.design))) return { error: 'mixedDesign' };
  const stale = items.filter((it) => isStaleOrUnmade(it.design)).map((it) => ({ id: it.id, label: it.label }));
  if (stale.length) return { error: 'stale', stale };
  const key = productionKey(items[0].design, kerfMode);
  if (items.some((it) => productionKey(it.design, kerfMode) !== key)) return { error: 'mixed' };
  const first = items[0].design;
  const synth = createDesign(first.material);
  synth.sheetMargin = first.sheetMargin;
  synth.sheetSpacing = first.sheetSpacing;
  synth.allowRotate = first.allowRotate;
  // one submission that cannot be cut (a damaged design) is left out and named, never the whole batch
  const skipped: string[] = [];
  // a piece with kiss-scored bends is cut inside up, mirrored, with its note (as a student's own export does)
  const copies: (PieceCopy & { owner: string })[] = items.flatMap((it, i) => {
    try {
      const k = kissPanels(it.design);
      return pieceCopies(it.design).map((c) => ({ ...c, mat: first.material.id, key: `${i}:${c.key}`, pieceKey: `${i}:${c.pieceKey}`, owner: it.label, mirrored: c.panels.some((n) => k.has(n.panelId)) }));
    } catch {
      skipped.push(it.id);
      return [];
    }
  });
  const placements = layoutShared(synth, copies);
  const groups = sheetGroups(synth, placements).map((g) => ({ ...g, list: Array.from({ length: g.sheets }, (_, i): PreparedSheet => ({ index: i, w: g.profile.sheetW, h: g.profile.sheetH, contours: [], ...(g.mat === synth.material.id ? {} : { mat: g.mat }) })) }));
  const errors: PrepError[] = [];
  for (const c of copies) {
    const pl = placements[c.key];
    const g = groups.find((x) => x.mat === (pl.mat ?? synth.material.id)) ?? groups[0];
    // arcs the outline pipeline flattened become true arcs again (milestone 62), as in the student's own export
    let contours = c.contours.map((tc) => (tc.op === 'cut' && tc.contour.closed ? { ...tc, contour: refitArcs(tc.contour) } : tc));
    if (kerfMode === 'compensated') {
      const r = compensatePiece(contours, g.profile.kerf);
      if (!r.ok && c.copy === 0) errors.push({ pieceKey: c.pieceKey });
      contours = r.contours;
    }
    const xf = placementXform(pl, c.h, c.w);
    // kiss-scored: mirrored in its box, the note in its upper half and the owner's name in the lower half
    const flip = (tc: TaggedContour): TaggedContour => (c.mirrored ? { ...tc, contour: xformContour({ tx: c.w, ty: 0, rot: 0, mirror: true }, tc.contour) } : tc);
    const notes = notesOn(c.contours.map(flip), c.w, c.h, (w, h) => {
      if (!c.mirrored) return label(c.owner, w, h);
      const up = (tc: TaggedContour): TaggedContour => ({ ...tc, contour: xformContour({ tx: 0, ty: h / 2, rot: 0 }, tc.contour) });
      return [...pieceLabel(KISS_UP, w, h / 2, KISS_UP_SHORT).map(up), ...label(c.owner, w, h / 2)];
    });
    for (const tc of [...contours.map(flip), ...notes]) g.list[pl.sheet].contours.push({ ...tc, contour: xformContour(xf, tc.contour), ref: { ...tc.ref, pieceKey: c.key } });
  }
  const sheets = groups.flatMap((g) => g.list);
  return { sheets, errors, skipped };
}
