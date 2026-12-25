// A class batch cut as kits (KITS_PLAN.md): each student's parts in a frame of their own, held in it by small tabs, the
// frames side by side on the sheets with one cut between them. What lies between the parts stays as the web that holds
// them. The frames are cut last, on the layer of the leftovers, with the student's name engraved on each.
import type { Design, MaterialProfile, P2, SheetPlacement } from '../model/types';
import type { Contour, TaggedContour } from '../geom/types';
import { L, applyX, polygonContour, xformContour } from '../geom/vec';
import { packRects } from '../model/rects';
import { placedRect, placementXform, type PieceCopy } from '../model/pack';
import { nest } from '../model/nest';
import { largestFree, leftoverLines, type FreeRect } from '../model/leftovers';
import { boardOf, leftoversFor, sheetAt } from '../model/sheets';
import { outlineText } from '../text/outline';
import { bridgeWidth, tabbed } from './bridges';

/** `tab`: how wide the board left at each tab is; `every`: about how far apart they go round a part; `frame`: how wide the frame is (mm). */
export type KitSettings = { tab: number; every: number; frame: number };
export const KIT_LIMITS = { tab: [0.2, 5], every: [30, 400], frame: [4, 30] } as const;

/** What kits start from on a board. */
export function kitDefaults(m: Pick<MaterialProfile, 'kind' | 'thickness'>): KitSettings {
  if (m.kind === 'card') return { tab: 0.5, every: 120, frame: 6 };
  if (m.kind === 'corrugated') return { tab: m.thickness < 2.5 ? 1 : 1.5, every: 120, frame: 8 };
  return { tab: bridgeWidth(m.thickness), every: 150, frame: 8 };
}
/** The settings kept for a board, or its defaults, inside their limits. */
export function kitSettings(m: Pick<MaterialProfile, 'kind' | 'thickness'>, kept: Record<string, Partial<KitSettings>> | undefined): KitSettings {
  const s = { ...kitDefaults(m), ...kept?.[boardOf(m)] };
  const within = (k: keyof KitSettings) => (Number.isFinite(s[k]) ? Math.min(KIT_LIMITS[k][1], Math.max(KIT_LIMITS[k][0], s[k])) : kitDefaults(m)[k]);
  return { tab: within('tab'), every: within('every'), frame: within('frame') };
}

/** One way to lay a frame's parts: its outside size, its sides (across and up) and where each part is in it (from its bottom-left corner). */
type Shape = { w: number; h: number; bx: number; by: number; at: Record<string, SheetPlacement> };
/** One student's frame: `n` of `of`. */
export type KitFrame = { item: number; n: number; of: number; copies: PieceCopy[]; shape: Shape; place: SheetPlacement };
/** A frame on a prepared sheet: whose it is, and its rectangle. */
export type SheetKit = { id: string; label: string; n: number; of: number } & FreeRect;

/** How many widths a kit's parts are tried in. */
const WIDTHS = 7;

/**
 * Every item's parts laid in frames, and the frames on sheets. An item whose parts do not fit one frame takes more. A part
 * nearly as long as the sheet has a thinner frame at its ends, never thinner than the sheet's own margin. `big`: the items
 * with a part no sheet holds, left out.
 */
export function layKits(synth: Design, items: PieceCopy[][], set: KitSettings): { frames: KitFrame[]; big: number[] } {
  const m = synth.material, turn = m.grain === 'none' || !!synth.allowRotate;
  // the frame reaches the sheet's edge, whose margin it is; a frame thinner than the margin leaves the rest of it
  const edge = Math.max(0, synth.sheetMargin - set.frame);
  const sheetW = m.sheetW - 2 * edge, sheetH = m.sheetH - 2 * edge;
  const roomW = m.sheetW - 2 * synth.sheetMargin, roomH = m.sheetH - 2 * synth.sheetMargin;
  const lay = (copies: PieceCopy[], W: number, H: number) =>
    nest({ ...synth, material: { ...m, sheetW: W, sheetH: H }, sheetMargin: 0, placements: {}, leftovers: undefined }, copies);
  const shape = (copies: PieceCopy[], pl: Record<string, SheetPlacement>): Shape => {
    const r = copies.map((c) => placedRect(pl[c.key], c.w, c.h));
    const x0 = Math.min(...r.map((q) => q.x0)), y0 = Math.min(...r.map((q) => q.y0)), w = Math.max(...r.map((q) => q.x1)) - x0, h = Math.max(...r.map((q) => q.y1)) - y0;
    const bx = Math.min(set.frame, (sheetW - w) / 2), by = Math.min(set.frame, (sheetH - h) / 2);
    return { w: w + 2 * bx, h: h + 2 * by, bx, by, at: Object.fromEntries(copies.map((c) => [c.key, { ...pl[c.key], sheet: 0, x: pl[c.key].x - x0 + bx, y: pl[c.key].y - y0 + by }])) };
  };
  /** The parts of one frame laid in a few widths: the smallest frames, one for each width, smallest first. */
  const shapes = (copies: PieceCopy[], whole: Record<string, SheetPlacement>, W: number, H: number): Shape[] => {
    const all = [shape(copies, whole)];
    if (copies.length > 1) {
      const least = Math.max(...copies.map((c) => (turn ? Math.min(c.w, c.h) : c.w)));
      for (let i = 0; i < WIDTHS; i++) {
        const w = least + ((W - least) * i) / WIDTHS + 1e-6;
        const pl = lay(copies, w, H);
        if (copies.every((c) => pl[c.key].sheet === 0 && ((r) => r.x1 <= w + 1e-6 && r.y1 <= H + 1e-6 && r.x0 >= -1e-6 && r.y0 >= -1e-6)(placedRect(pl[c.key], c.w, c.h)))) all.push(shape(copies, pl));
      }
    }
    const area = (s: Shape) => s.w * s.h;
    all.sort((a, b) => area(a) - area(b) || a.h - b.h);
    return all.filter((s, i) => area(s) <= 1.35 * area(all[0]) && !all.slice(0, i).some((q) => q.w <= s.w + 0.5 && q.h <= s.h + 0.5)).slice(0, 5);
  };
  const frames: (Omit<KitFrame, 'place'> & { shapes: Shape[] })[] = [], big: number[] = [];
  items.forEach((copies, item) => {
    if (!copies.length) return;
    const holds = (c: PieceCopy, W: number, H: number) => (c.w <= W + 1e-6 && c.h <= H + 1e-6) || (turn && c.h <= W + 1e-6 && c.w <= H + 1e-6);
    if (!copies.every((c) => holds(c, roomW, roomH))) return void big.push(item);
    const thin = !copies.every((c) => holds(c, sheetW - 2 * set.frame, sheetH - 2 * set.frame));
    const W = thin ? roomW : sheetW - 2 * set.frame, H = thin ? roomH : sheetH - 2 * set.frame;
    const pl = lay(copies, W, H), of = Math.max(...copies.map((c) => pl[c.key].sheet)) + 1;
    for (let n = 0; n < of; n++) {
      const mine = copies.filter((c) => pl[c.key].sheet === n), s = shapes(mine, pl, W, H);
      frames.push({ item, n: n + 1, of, copies: mine, shape: s[0], shapes: s });
    }
  });
  if (!frames.length) return { frames: [], big };
  // the frames on the sheets, touching, each in the shape that fits best; the leftovers chosen are filled first
  const left = leftoversFor(synth).length;
  const puts = packRects(frames.map((f) => f.shapes), (n) => ((z) => ({ w: z.w - 2 * edge, h: z.h - 2 * edge }))(sheetAt(synth, undefined, n)), left, turn);
  return {
    frames: frames.map(({ shapes: s, ...f }, i) => {
      const p = puts[i], q = s[p.shape], h = p.turned ? q.w : q.h;
      return { ...f, shape: q, place: { sheet: p.sheet, x: edge + p.x, y: sheetAt(synth, undefined, p.sheet).h - edge - p.y - h, rot: p.turned ? 90 : 0, manual: false } };
    }),
    big,
  };
}

/** A frame's rectangle on its sheet. */
export function frameRect(f: KitFrame): FreeRect {
  const r = placedRect(f.place, f.shape.w, f.shape.h);
  return { x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0 };
}
/** From a part's own coordinates, once cut, to the sheet's. */
export function onSheet(f: KitFrame, c: PieceCopy): (k: Contour) => Contour {
  const part = placementXform(f.shape.at[c.key], c.h, c.w), kit = placementXform(f.place, f.shape.h, f.shape.w);
  return (k) => xformContour(kit, xformContour(part, k));
}

/** A part's outlines with its tabs left in them: clear of its corners and creases, and off its glue flaps where there is room. */
export function kitTabs(d: Design, c: PieceCopy, contours: TaggedContour[], set: KitSettings, kerf: number): TaggedContour[] {
  const flaps: P2[][] = [];
  const at = new Map(c.panels.map((n) => [n.panelId, n.xf]));
  for (const k of Object.values(d.connections)) {
    if (k.kind !== 'glue') continue;
    for (const a of k.geom?.adds ?? []) {
      const xf = at.get(a.panelId);
      if (xf) flaps.push(a.poly.map((q) => applyX(xf, q)).map((q) => ({ x: q.x - c.origin.x, y: q.y - c.origin.y })));
    }
  }
  const creases = contours.filter((t) => t.op === 'score' && !t.contour.closed && t.contour.segs.length).flatMap((t) => [t.contour.segs[0].a, t.contour.segs[t.contour.segs.length - 1].b]);
  // the beam takes its own width off a tab
  const opts = { gap: set.tab + kerf, every: set.every, creases, flaps };
  return contours.flatMap((t) => (t.op === 'cut' && t.role === 'outer' && t.contour.closed ? tabbed(t.contour, opts).map((contour) => ({ ...t, contour })) : [t]));
}

/** What is engraved on a frame: along its top side, or up its left one where the top is thinner. */
export function frameName(f: KitFrame, name: string, title: string, id: string): TaggedContour[] {
  const { w, h, bx, by } = f.shape, up = by < bx - 1e-6;
  const long = (up ? h : w) - 6, thick = up ? bx : by;
  const part = f.of > 1 ? ` ${f.n}/${f.of}` : '';
  let o: ReturnType<typeof outlineText> = null, k = 0;
  // the class is left out where it would make the name too small to read
  for (const text of [title && `${name}${part} · ${title}`, `${name}${part}`].filter(Boolean)) {
    o = outlineText(text, 'rubik', 5);
    if (!o) return [];
    k = Math.min((thick - 2) / 5, long / Math.max(1e-9, o.maxX - o.minX), 1);
    if (k >= 0.5) break;
  }
  if (!o || k * 5 < 1) return [];
  const cy = (o.minY + o.maxY) / 2, x0 = o.minX;
  const kit = placementXform(f.place, h, w);
  const put = (q: P2): P2 => {
    const u = 3 + (q.x - x0) * k, v = (q.y - cy) * k;
    return applyX(kit, up ? { x: bx / 2 - v, y: u } : { x: u, y: h - by / 2 + v });
  };
  return o.polys.map((p) => ({ op: 'engrave' as const, role: 'fill' as const, contour: polygonContour(p.map(put)), ref: { detailId: id } }));
}

/** The rectangles clear of the frames on a sheet that are worth keeping, largest first: they share the frames' own cuts. */
export function leftOfFrames(rects: FreeRect[], W: number, H: number, most = 6): FreeRect[] {
  const cut = (v: number[]) => [...new Set(v.map((x) => Math.round(x * 1e4) / 1e4))].sort((a, b) => a - b);
  const xs = cut([0, W, ...rects.flatMap((r) => [r.x, r.x + r.w])]), ys = cut([0, H, ...rects.flatMap((r) => [r.y, r.y + r.h])]);
  const nx = xs.length - 1, ny = ys.length - 1, free = new Uint8Array(nx * ny).fill(1);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
      if (rects.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h)) free[j * nx + i] = 0;
    }
  const out: FreeRect[] = [];
  while (out.length < most) {
    const r = largestFree(free, nx, ny, (c) => ({ w: xs[c.i1] - xs[c.i0], h: ys[c.j1] - ys[c.j0] }));
    if (!r) break;
    for (let j = r.j0; j < r.j1; j++) free.fill(0, j * nx + r.i0, j * nx + r.i1);
    out.push({ x: xs[r.i0], y: ys[r.j0], w: r.w, h: r.h });
  }
  return out;
}

/** The lines that part the frames, and what is kept beside them: a side two share is cut once, the sheet's own edges not at all. */
export const frameLines = (rects: FreeRect[], W: number, H: number): TaggedContour[] =>
  leftoverLines(rects, W, H).map(([a, b]) => ({ op: 'leftover', role: 'line', contour: { closed: false, segs: [L(a, b)] } }));

/** The sheets the frames take: the leftovers chosen, then whole ones. */
export function kitSheets(synth: Design, frames: KitFrame[]) {
  const n = Math.max(leftoversFor(synth).length, 0, ...frames.map((f) => f.place.sheet + 1));
  return Array.from({ length: n }, (_, i) => sheetAt(synth, undefined, i));
}
