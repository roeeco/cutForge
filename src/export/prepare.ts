// Export preparation: one prepared result shared by preview, validation and
// the file writers. The model is always nominal; kerf compensation happens
// here and only here, so it can never be applied twice.
import type { Design, MaterialProfile, P2 } from '../model/types';
import { boardClip, hasPrints, piecePrints, printClip, printInPiece } from '../model/prints';
import { bridgeWidth, withBridges } from './bridges';
import type { Contour, TaggedContour } from '../geom/types';
import { applyX, flattenContour, L, pointInPolygon, xformContour } from '../geom/vec';
import { pack, pieceCopies, placementXform, sheetGroups, type PieceCopy } from '../model/pack';
import { bufferContour, gapLines } from './buffer';
import { offsetContour } from './offset';
import { refitArcs } from '../geom/arcfit';
import { pieceLabel } from './label';
import { bandOf } from '../model/bands';
import { wingBands } from '../model/wings';

export type KerfMode = 'nominal' | 'compensated';

/** `index` counts the sheets of its material; `mat` names that material when it is not the working one. */
export type PreparedSheet = { index: number; w: number; h: number; contours: TaggedContour[]; mat?: string; /** Printed pictures on the sheet (cut and print); absent: none. */ prints?: SheetPrint[]; registrationInset?: number };
/**
 * A printed picture on a sheet (sheet millimetres, y up): its corners (the picture's bottom-left, bottom-right,
 * top-right, top-left) and the closed cut outlines of its piece, which it is cut to (even-odd). `face`: printed on the
 * face up (front) or down (back, drawn as seen through the sheet).
 */
export type SheetPrint = { image: string; name: string; face: 'front' | 'back'; corners: P2[]; clip: Contour[]; /** Kept to its own board (`Print.only`): also cut to the board's outline. */ within?: Contour[] };
export type PrepError = { pieceKey: string; panelId?: string };
/** `sheets`: every sheet, material by material; `materials`: the same sheets grouped by material (one group for one material). */
export type Prepared = { sheets: PreparedSheet[]; kerfMode: KerfMode; kerf: number; errors: PrepError[]; materials: { mat: string; profile: MaterialProfile; sheets: PreparedSheet[] }[] };

/**
 * Compensate the cut contours of one piece: a contour whose inside is
 * material (outer outline, island inside a cut-out) grows by kerf/2; a
 * contour whose inside is cut away (hole) shrinks by kerf/2. Which is which
 * follows from how many other cut contours contain it.
 */
export function compensatePiece(contours: TaggedContour[], kerf: number): { contours: TaggedContour[]; ok: boolean } {
  const cuts = contours.filter((c) => c.op === 'cut' && c.contour.closed);
  const polys = cuts.map((c) => flattenContour(c.contour, 0.05));
  const boxes = polys.map((pts) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const q of pts) {
      if (q.x < minX) minX = q.x;
      if (q.y < minY) minY = q.y;
      if (q.x > maxX) maxX = q.x;
      if (q.y > maxY) maxY = q.y;
    }
    return { minX, minY, maxX, maxY };
  });
  let ok = true;
  const gaps: TaggedContour[] = [];
  // a folded net (a fold is scored, or cut in dashes): its parts may touch, or pass closer than the kerf (a flat board
  // cut to fit has no business to)
  const net = contours.some((c) => !c.contour.closed && (c.op === 'score' || (c.op === 'cut' && !!c.ref?.foldId)));
  const out = contours.flatMap((c): TaggedContour | TaggedContour[] => {
    // an open cut line (a living hinge's slit, milestone 63) is shortened by half the kerf at each end, so it cuts its drawn length
    if (c.op === 'cut' && !c.contour.closed) return { ...c, contour: shortenOpen(c.contour, kerf / 2) };
    const i = cuts.indexOf(c);
    if (i < 0) return c;
    const probe = polys[i][0];
    const depth = polys.filter((p, j) => {
      if (j === i) return false;
      const b = boxes[j];
      return probe.x >= b.minX && probe.x <= b.maxX && probe.y >= b.minY && probe.y <= b.maxY && pointInPolygon(probe, p);
    }).length;
    const grow = depth % 2 === 0;
    // (a shape cut out of a board is the maker's own, and a bend's pattern is made to its size: left as drawn, and
    // refused where the beam cannot follow it)
    const parts = net && !c.ref?.detailId && !c.ref?.pattern;
    const r: Contour | null = offsetContour(c.contour, grow ? kerf / 2 : -kerf / 2);
    if (!r && !parts) {
      ok = false;
      return c;
    }
    const rings = r ? [{ contour: r, hole: !grow }] : bufferContour(c.contour, kerf / 2, !grow);
    if (parts) for (const [p, q] of gapLines(c.contour, rings.map((x) => x.contour), kerf / 2, !grow)) gaps.push({ op: 'cut', role: 'line', contour: { closed: false, segs: [L(p, q)] }, ref: c.ref });
    return rings.map((x) => ({ ...c, role: x.hole === !grow ? c.role : x.hole ? 'hole' : 'outer', contour: x.contour }));
  });
  return { contours: gaps.length ? [...out, ...gaps] : out, ok };
}

/** An open chain of straight segments with `k` mm taken off each end (a chain shorter than 2k is left as it is). */
export function shortenOpen(c: Contour, k: number): Contour {
  if (k <= 0 || c.closed || !c.segs.length || c.segs.some((s) => s.k !== 'L')) return c;
  const segs = c.segs.map((s) => ({ ...s, a: { ...s.a }, b: { ...s.b } }));
  const len = (s: { a: { x: number; y: number }; b: { x: number; y: number } }) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
  const total = segs.reduce((t, s) => t + len(s), 0);
  if (total <= 2 * k + 1e-6) return c;
  const f = segs[0], l = segs[segs.length - 1];
  const lf = len(f);
  if (lf > k) f.a = { x: f.a.x + ((f.b.x - f.a.x) * k) / lf, y: f.a.y + ((f.b.y - f.a.y) * k) / lf };
  const ll = len(l);
  if (ll > k) l.b = { x: l.b.x - ((l.b.x - l.a.x) * k) / ll, y: l.b.y - ((l.b.y - l.a.y) * k) / ll };
  return { closed: false, segs };
}

/** Text the export writes on the GUIDE layer (the student's language). */
export type ExportLabels = { kissUp: string; kissUpShort: string };
const LABELS: ExportLabels = { kissUp: 'THIS SIDE UP (kiss scores)', kissUpShort: 'UP' };

/** Boards whose bends are kiss-scored (milestone 66): their piece is cut with the band's inside face up. */
export function kissPanels(d: Design): Set<string> {
  const out = new Set<string>();
  for (const c of Object.values(d.connections)) {
    const bs = c.wing ? wingBands(d, c) : [bandOf(d, c)].filter((b): b is NonNullable<typeof b> => !!b);
    if (bs.some((b) => b.pattern.id === 'kiss')) out.add(bs[0].parent);
  }
  return out;
}

/** Export options beyond the kerf mode. `bridges`: leave holding bridges in plywood outlines (E8; not with printed pictures, whose marks keep clear of whole outlines). */
export type PrepOpts = { bridges?: boolean };

export function prepareExport(d: Design, kerfMode: KerfMode = 'nominal', labels: ExportLabels = LABELS, annotate?: (c: PieceCopy) => TaggedContour[], opts: PrepOpts = {}): Prepared {
  const bridges = !!opts.bridges && !hasPrints(d);
  const bridged = new Map<string, TaggedContour[]>();
  const copies = pieceCopies(d);
  const kissed = kissPanels(d);
  const placements = pack(d, copies);
  // each material its own sheets (milestone 36), in the layout's order: the working material first
  const groups = sheetGroups(d, placements).map((g) => ({
    ...g,
    list: Array.from({ length: g.sheets }, (_, i): PreparedSheet => ({ index: i, w: g.profile.sheetW, h: g.profile.sheetH, contours: [], ...(g.mat === d.material.id ? {} : { mat: g.mat }) })),
  }));
  const groupOf = (mat: string | undefined) => groups.find((g) => g.mat === (mat ?? d.material.id)) ?? groups[0];
  const errors: PrepError[] = [];
  const compensated = new Map<string, { contours: TaggedContour[]; ok: boolean }>();
  // arcs the outline pipeline flattened become true arcs again (milestone 62), once per piece
  const arced = new Map<string, TaggedContour[]>();
  for (const c of copies) {
    const pl = placements[c.key];
    if (!pl) continue;
    const g = groupOf(pl.mat);
    if (!arced.has(c.pieceKey)) arced.set(c.pieceKey, c.contours.map((tc) => (tc.op === 'cut' && tc.contour.closed ? { ...tc, contour: refitArcs(tc.contour) } : tc)));
    const base = arced.get(c.pieceKey)!;
    let contours = base;
    if (kerfMode === 'compensated') {
      // copies share geometry: compensate once per piece, with its own material's kerf
      if (!compensated.has(c.pieceKey)) compensated.set(c.pieceKey, compensatePiece(base, g.profile.kerf));
      const r = compensated.get(c.pieceKey)!;
      if (!r.ok && c.copy === 0) errors.push({ pieceKey: c.pieceKey, panelId: c.pieceKey });
      contours = r.contours;
    }
    // holding bridges (E8): after compensation, on plywood, once per piece
    if (bridges && g.profile.kind === 'plywood') {
      if (!bridged.has(c.pieceKey)) bridged.set(c.pieceKey, withBridges(contours, bridgeWidth(g.profile.thickness)));
      contours = bridged.get(c.pieceKey)!;
    }
    const xf = placementXform(pl, c.h, c.w);
    // a piece with kiss-scored bends is cut inside up: mirrored in its box, with a note on the guide layer (milestone 66)
    const kiss = c.panels.some((n) => kissed.has(n.panelId));
    const flip = (tc: TaggedContour): TaggedContour => (kiss ? { ...tc, contour: xformContour({ tx: c.w, ty: 0, rot: 0, mirror: true }, tc.contour) } : tc);
    const extra = [...(kiss ? pieceLabel(labels.kissUp, c.w, c.h, labels.kissUpShort) : []), ...(annotate ? annotate(c) : [])];
    for (const tc of [...contours.map(flip), ...extra]) g.list[pl.sheet].contours.push({ ...tc, contour: xformContour(xf, tc.contour), ref: { ...tc.ref, pieceKey: c.key } });
    // printed pictures (cut and print): placed as the piece is, cut to its nominal outline (the line the laser follows)
    const prs = piecePrints(d, c);
    if (prs.length) {
      const sheet = g.list[pl.sheet];
      const flipP = (q: P2) => (kiss ? { x: c.w - q.x, y: q.y } : q);
      const place = (q: P2) => applyX(xf, flipP({ x: q.x - c.origin.x, y: q.y - c.origin.y }));
      const clip = printClip(base).map((k) => xformContour(xf, kiss ? xformContour({ tx: c.w, ty: 0, rot: 0, mirror: true }, k) : k));
      for (const x of prs)
        (sheet.prints ??= []).push({
          image: x.print.image,
          name: x.print.name,
          face: x.print.face ?? 'front',
          corners: printInPiece(x.print, x.xf).map(place),
          clip,
          ...(x.print.only ? { within: boardClip(d, x.panelId, (q) => place(applyX(x.xf, q))) } : {}),
        });
    }
  }
  return {
    sheets: groups.flatMap((g) => g.list),
    kerfMode,
    kerf: d.material.kerf,
    errors,
    materials: groups.map((g) => ({ mat: g.mat, profile: g.profile, sheets: g.list })),
  };
}
