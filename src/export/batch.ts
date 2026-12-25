// Pack compatible student or project pieces onto shared sheets, each with
// its owner on the guide layer.
import type { Design, MaterialProfile, SheetLeftover } from '../model/types';
import { boardOf } from '../model/sheets';
import type { TaggedContour } from '../geom/types';
import { createDesign } from '../model/ops';
import { pieceCopies, placementXform, sheetGroups, type PieceCopy } from '../model/pack';
import { nest } from '../model/nest';
import { polygonContour, xformContour } from '../geom/vec';
import { outlineText } from '../text/outline';
import { blankSheets, compensatePiece, finishSheets, type KerfMode, type PreparedSheet, type PrepError } from './prepare';
import { bendOf, mixedMaterials } from '../model/materials';
import { isStaleOrUnmade } from '../make/can';
import { lineDashes } from '../model/lines';
import { labelInside, pieceLabel } from './label';
import { refitArcs } from '../geom/arcfit';
import { frameLines, frameName, frameRect, kitSheets, kitTabs, layKits, leftOfFrames, onSheet, type KitFrame, type KitSettings } from './kits';
import { leftoverContours } from './leftovers';

export type BatchItem = { design: Design; label: string; id: string };
/** `skipped`: the items (by id) that could not be included, e.g. a damaged submission. */
export type BatchResult = { sheets: PreparedSheet[]; errors: PrepError[]; skipped: string[]; /** The items with a part too large for a frame on any sheet, left out of the kits. */ big?: string[] } | { error: 'mixed' | 'mixedDesign' | 'empty' } | { error: 'stale'; stale: { id: string; label: string }[] };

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

/**
 * `cut`: cut what is left of the sheets to rectangles; `from`: leftovers to lay the pieces on first (NESTING_PLAN.md N6).
 * `kits`: each item's parts in a frame of their own, held by tabs (KITS_PLAN.md); `title` is engraved beside its name.
 */
export type BatchOpts = { cut?: boolean; from?: SheetLeftover[]; kits?: { title: string; of: (m: MaterialProfile) => KitSettings } };

export function productionBatches(items: BatchItem[], mode: KerfMode = 'nominal', opts: BatchOpts = {}) {
  const groups = new Map<string, BatchItem[]>();
  for (const item of items) {
    const key = productionKey(item.design, mode);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  // a leftover is cut once: the first batch of its board has it
  const taken = new Set<string>();
  return [...groups.values()].map((group, i) => {
    const material = group[0].design.material, from = opts.from?.filter((l) => l.board === boardOf(material) && !taken.has(l.id));
    const result = batchExport(group, mode, { ...opts, from });
    if (!('error' in result)) for (const s of result.sheets) if (s.leftover) taken.add(s.leftover);
    return { number: i + 1, items: group, material, result };
  });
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

export function batchExport(items: BatchItem[], kerfMode: KerfMode = 'nominal', opts: BatchOpts = {}): BatchResult {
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
  if (opts.from?.length) synth.leftovers = opts.from;
  // one submission that cannot be cut (a damaged design) is left out and named, never the whole batch
  const skipped: string[] = [];
  // a piece with kiss-scored bends is cut inside up, mirrored, with its note (as a student's own export does)
  const copies: (PieceCopy & { owner: string; item: number })[] = items.flatMap((it, i) => {
    try {
      return pieceCopies(it.design).map((c) => ({ ...c, mat: first.material.id, key: `${i}:${c.key}`, pieceKey: `${i}:${c.pieceKey}`, owner: it.label, item: i }));
    } catch {
      skipped.push(it.id);
      return [];
    }
  });
  const errors: PrepError[] = [];
  /** A copy as it is cut, in its own box: with its owner's name, mirrored where it is kiss-scored. */
  const asCut = (c: (typeof copies)[number], kerf: number, tabs = (list: TaggedContour[]) => list): TaggedContour[] => {
    // arcs the outline pipeline flattened become true arcs again (milestone 62), as in the student's own export
    let contours = c.contours.map((tc) => (tc.op === 'cut' && tc.contour.closed ? { ...tc, contour: refitArcs(tc.contour) } : tc));
    if (kerfMode === 'compensated') {
      const r = compensatePiece(contours, kerf);
      if (!r.ok && c.copy === 0) errors.push({ pieceKey: c.pieceKey });
      contours = r.contours;
    }
    // kiss-scored: mirrored in its box, the note in its upper half and the owner's name in the lower half
    const flip = (tc: TaggedContour): TaggedContour => (c.mirror ? { ...tc, contour: xformContour({ tx: c.w, ty: 0, rot: 0, mirror: true }, tc.contour) } : tc);
    const up = (tc: TaggedContour): TaggedContour => ({ ...tc, contour: xformContour({ tx: 0, ty: c.h / 2, rot: 0 }, tc.contour) });
    // the names lie on their own piece: beside a nested piece the middle of its box may be another's
    const notes = labelInside(c.mirror ? [pieceLabel(KISS_UP, c.w, c.h / 2, KISS_UP_SHORT).map(up), label(c.owner, c.w, c.h / 2)] : [label(c.owner, c.w, c.h)], contours.map(flip));
    return [...tabs(contours).map(flip), ...notes];
  };
  if (opts.kits) {
    const set = opts.kits.of(first.material);
    const { frames, big } = layKits(synth, items.map((_, i) => copies.filter((c) => c.item === i)), set);
    const sheets: PreparedSheet[] = kitSheets(synth, frames).map((z, index) => ({ index, w: z.w, h: z.h, contours: [], kits: [], ...(z.leftover ? { leftover: z.leftover } : {}) }));
    const kerf = first.material.kerf;
    for (const f of frames as (KitFrame & { copies: typeof copies })[]) {
      const it = items[f.item], s = sheets[f.place.sheet];
      for (const c of f.copies) {
        const to = onSheet(f, c);
        for (const tc of asCut(c, kerf, (list) => kitTabs(it.design, c, list, set, kerf))) s.contours.push({ ...tc, contour: to(tc.contour), ref: { ...tc.ref, pieceKey: c.key } });
      }
      s.contours.push(...frameName(f, it.label, opts.kits.title, `kit-${f.item}-${f.n}`));
      s.kits!.push({ id: it.id, label: it.label, n: f.n, of: f.of, ...frameRect(f) });
    }
    for (const s of sheets) {
      if (!s.kits!.length) continue;
      const left = opts.cut ? leftOfFrames(s.kits!, s.w, s.h) : [];
      if (left.length) (s.left = left), s.contours.push(...leftoverContours(left, s.w, s.h, first.material).filter((tc) => tc.op !== 'leftover'));
      s.contours.push(...frameLines([...s.kits!, ...left], s.w, s.h));
    }
    return { sheets: sheets.filter((s) => s.kits!.length).map((s, index) => ({ ...s, index })), errors, skipped, big: big.map((i) => items[i].id) };
  }
  // by true shape (NESTING_PLAN.md N1), or as boxes where that takes less board; equal pieces share their shapes
  const placements = copies.length ? nest(synth, copies) : {};
  const groups = sheetGroups(synth, placements).map((g) => ({ ...g, list: blankSheets(g, synth.material.id) }));
  for (const c of copies) {
    const pl = placements[c.key];
    const g = groups.find((x) => x.mat === (pl.mat ?? synth.material.id)) ?? groups[0];
    const xf = placementXform(pl, c.h, c.w);
    for (const tc of asCut(c, g.profile.kerf)) g.list[pl.sheet].contours.push({ ...tc, contour: xformContour(xf, tc.contour), ref: { ...tc.ref, pieceKey: c.key } });
  }
  const sheets = groups.flatMap((g) => finishSheets(synth, g, copies, placements, !!opts.cut && copies.length > 0));
  return { sheets, errors, skipped };
}
