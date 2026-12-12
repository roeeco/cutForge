// Cut and print: the printed pictures of a sheet, for the printer and with the cut file. Three registration marks
// (targets: a ring and a cross) stand round the pieces at the same sheet positions in the print (black) and in the cut
// file (the GUIDE layer, never cut), so a cutter's print-and-cut alignment can find the printed sheet. The marks are at
// three corners only (not the bottom-right), so the sheet's way round is plain.
import type { Contour, TaggedContour } from '../geom/types';
import type { P2 } from '../model/types';
import { flattenContour, pointInPolygon } from '../geom/vec';
import { imageMatrix } from '../model/prints';
import type { PreparedSheet, SheetPrint } from './prepare';
import { contourPathD, fmt } from './svg';

/** A mark's ring radius and arm length from its centre (mm). */
export const MARK_R = 4, MARK_ARM = 7;
/** How clear of every piece a mark stands, and how far in from the sheet's edge its centre is at least (mm). */
const MARK_CLEAR = MARK_ARM + 3, MARK_INSET = MARK_ARM + 1, STEP = 2;

/**
 * The marks of a sheet with prints (none without), sheet mm, y up: the free places nearest the sheet's top-left,
 * top-right and bottom-left corners, each at least MARK_CLEAR from every piece. Where the sheet has no free place for
 * one, it stands in its corner regardless.
 */
export function registrationMarks(sheet: PreparedSheet): P2[] {
  const inset = sheet.registrationInset ?? MARK_INSET;
  if (!sheet.prints?.length) return [];
  const polys = sheet.contours.filter((c) => c.role === 'outer' && c.contour.closed).map((c) => flattenContour(c.contour, 0.5));
  const boxes = polys.map((q) => ({ x0: Math.min(...q.map((p) => p.x)) - MARK_CLEAR, y0: Math.min(...q.map((p) => p.y)) - MARK_CLEAR, x1: Math.max(...q.map((p) => p.x)) + MARK_CLEAR, y1: Math.max(...q.map((p) => p.y)) + MARK_CLEAR }));
  const free = (m: P2) =>
    polys.every((q, i) => {
      const b = boxes[i];
      if (m.x < b.x0 || m.x > b.x1 || m.y < b.y0 || m.y > b.y1) return true;
      if (pointInPolygon(m, q)) return false;
      return q.every((a, k) => distToSeg(m, a, q[(k + 1) % q.length]) >= MARK_CLEAR);
    });
  const xs: number[] = [], ys: number[] = [];
  for (let x = inset; x <= sheet.w - inset + 1e-9; x += STEP) xs.push(x);
  for (let y = inset; y <= sheet.h - inset + 1e-9; y += STEP) ys.push(y);
  if (!xs.length || !ys.length) return [];
  const near = (corner: P2): P2 => {
    // the places in order of their distance from the corner, nearest first
    const cands: P2[] = [];
    for (const x of xs) for (const y of ys) cands.push({ x, y });
    cands.sort((a, b) => Math.hypot(a.x - corner.x, a.y - corner.y) - Math.hypot(b.x - corner.x, b.y - corner.y));
    return cands.find(free) ?? { x: Math.min(Math.max(corner.x, inset), sheet.w - inset), y: Math.min(Math.max(corner.y, inset), sheet.h - inset) };
  };
  return [near({ x: 0, y: sheet.h }), near({ x: sheet.w, y: sheet.h }), near({ x: 0, y: 0 })];
}

function distToSeg(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** A mark as outlines: its ring (two half arcs, a circle in DXF) and its cross. */
export function markContours(m: P2, op: TaggedContour['op'] = 'guide'): TaggedContour[] {
  const a = { x: m.x + MARK_R, y: m.y }, b = { x: m.x - MARK_R, y: m.y };
  const ring: Contour = { closed: true, segs: [{ k: 'A', a, b, c: m, r: MARK_R, ccw: true }, { k: 'A', a: b, b: a, c: m, r: MARK_R, ccw: true }] };
  const line = (p: P2, q: P2): Contour => ({ closed: false, segs: [{ k: 'L', a: p, b: q }] });
  return [
    { op, role: 'line', contour: ring },
    { op, role: 'line', contour: line({ x: m.x - MARK_ARM, y: m.y }, { x: m.x + MARK_ARM, y: m.y }) },
    { op, role: 'line', contour: line({ x: m.x, y: m.y - MARK_ARM }, { x: m.x, y: m.y + MARK_ARM }) },
  ];
}

/** The sheet with its marks on the GUIDE layer (the cut file's copy of them). */
export function withMarks(sheet: PreparedSheet): PreparedSheet {
  const ms = registrationMarks(sheet);
  return ms.length ? { ...sheet, contours: [...sheet.contours, ...ms.flatMap((m) => markContours(m))] } : sheet;
}

/** A picture's file for the SVG: a data: URL and its pixel size. */
export type PrintImage = { url: string; w: number; h: number };

/**
 * The sheet's prints as SVG (above the cut layers' groups in the file, drawn first so the lines lie over them): each
 * picture cut to its piece's outline, the front's in `PRINT`, the back's in `PRINT-BACK` (as seen through the sheet),
 * and, with `marks`, the registration marks in black in `PRINT-MARKS`. `H` is the sheet's height, `dy` its offset in a
 * file of several sheets. Pictures with no file are left out.
 */
export function printsSvg(sheet: PreparedSheet, images: Map<string, PrintImage>, H: number, dy: number, marks: boolean, indent = '  '): string {
  const prints = sheet.prints ?? [];
  if (!prints.length) return '';
  const tag = `${sheet.mat ? sheet.mat.replace(/[^\w-]/g, '_') + '-' : ''}${sheet.index}${dy ? '-' + Math.round(dy) : ''}`;
  const Y = (q: P2): P2 => ({ x: q.x, y: H - q.y + dy });
  // one clip path per piece outline (its prints share it)
  const clips = new Map<Contour[], string>();
  let defs = '';
  for (const pr of prints) {
    if (clips.has(pr.clip) || !images.has(pr.image)) continue;
    const id = `print-clip-${tag}-${clips.size + 1}`;
    clips.set(pr.clip, id);
    defs += `${indent}  <clipPath id="${id}" clipPathUnits="userSpaceOnUse"><path d="${pr.clip.map((c) => contourPathD(c, H, 0, dy)).join(' ')}" clip-rule="evenodd"/></clipPath>\n`;
  }
  // pictures kept to their own board: one more clip path each, the board's outline
  const withins = new Map<SheetPrint, string>();
  for (const pr of prints) {
    if (!pr.within?.length || !images.has(pr.image)) continue;
    const id = `print-board-${tag}-${withins.size + 1}`;
    withins.set(pr, id);
    defs += `${indent}  <clipPath id="${id}" clipPathUnits="userSpaceOnUse"><path d="${pr.within.map((c) => contourPathD(c, H, 0, dy)).join(' ')}"/></clipPath>\n`;
  }
  const image = (pr: SheetPrint) => {
    const img = images.get(pr.image);
    if (!img) return '';
    const [bl, , tr, tl] = pr.corners.map(Y);
    const [a, b, c, d, e, f] = imageMatrix(tl, tr, bl);
    // drawn at its pixel size, scaled to the sheet
    const m = [a / img.w, b / img.w, c / img.h, d / img.h, e, f].map(fmt).join(' ');
    const el = `<image width="${img.w}" height="${img.h}" preserveAspectRatio="none" transform="matrix(${m})" xlink:href="${img.url}" href="${img.url}"><title>${esc(pr.name)}</title></image>`;
    // kept to its own board: cut to the board's outline too
    const inner = withins.has(pr) ? `<g clip-path="url(#${withins.get(pr)})">${el}</g>` : el;
    return `${indent}  <g clip-path="url(#${clips.get(pr.clip)})">${inner}</g>\n`;
  };
  let out = defs ? `${indent}<defs>\n${defs}${indent}</defs>\n` : '';
  for (const face of ['back', 'front'] as const) {
    const body = prints.filter((p) => p.face === face).map(image).join('');
    if (body) out += `${indent}<g id="PRINT${face === 'back' ? '-BACK' : ''}-${tag}" xmlns:xlink="http://www.w3.org/1999/xlink">\n${body}${indent}</g>\n`;
  }
  if (marks) {
    const ms = registrationMarks(sheet);
    if (ms.length) {
      out += `${indent}<g id="PRINT-MARKS-${tag}" fill="none" stroke="#000000" stroke-width="0.5">\n`;
      for (const m of ms) {
        const d = markContours(m).map((c) => contourPathD(c.contour, H, 0, dy)).join(' ');
        const q = Y(m);
        out += `${indent}  <path d="${d}"/><circle cx="${fmt(q.x)}" cy="${fmt(q.y)}" r="0.6" fill="#000000" stroke="none"/>\n`;
      }
      out += `${indent}</g>\n`;
    }
  }
  return out;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Image sources a canvas can draw (an ImageBitmap or an <img>), by picture id. */
export type Drawable = CanvasImageSource & { width: number; height: number };

/** The largest side of a PNG (browsers refuse larger canvases). */
export const MAX_PNG_SIDE = 16000;

/**
 * One face of a sheet for the printer, at `dpi`: the pictures on that face cut to their outlines, transparent
 * elsewhere, and the marks in black. The back is mirrored (left to right) so that, printed on the sheet's other side,
 * it lies under its pieces. Null when the face has no pictures.
 */
export async function sheetPng(sheet: PreparedSheet, face: 'front' | 'back', images: Map<string, Drawable>, dpi: number, marks: boolean): Promise<Blob | null> {
  const prints = (sheet.prints ?? []).filter((p) => p.face === face && images.has(p.image));
  if (!prints.length) return null;
  let k = dpi / 25.4;
  k = Math.min(k, MAX_PNG_SIDE / sheet.w, MAX_PNG_SIDE / sheet.h);
  const W = Math.max(1, Math.round(sheet.w * k)), Hpx = Math.max(1, Math.round(sheet.h * k));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Hpx;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.imageSmoothingQuality = 'high';
  // sheet mm (y up) to pixels; the back seen from below
  const base = face === 'back' ? new DOMMatrix([-k, 0, 0, k, W, 0]) : new DOMMatrix([k, 0, 0, k, 0, 0]);
  for (const pr of prints) {
    const img = images.get(pr.image)!;
    g.save();
    g.setTransform(base);
    g.clip(new Path2D(pr.clip.map((c) => contourPathD(c, sheet.h)).join(' ')), 'evenodd');
    if (pr.within?.length) g.clip(new Path2D(pr.within.map((c) => contourPathD(c, sheet.h)).join(' ')));
    const [bl, , tr, tl] = pr.corners.map((q) => ({ x: q.x, y: sheet.h - q.y }));
    const [a, b, c, d, e, f] = imageMatrix(tl, tr, bl);
    g.transform(a / img.width, b / img.width, c / img.height, d / img.height, e, f);
    g.drawImage(img, 0, 0);
    g.restore();
  }
  if (marks) {
    g.save();
    g.setTransform(base);
    g.strokeStyle = '#000';
    g.fillStyle = '#000';
    g.lineWidth = 0.5;
    for (const m of registrationMarks(sheet)) {
      g.stroke(new Path2D(markContours(m).map((c) => contourPathD(c.contour, sheet.h)).join(' ')));
      g.beginPath();
      g.arc(m.x, sheet.h - m.y, 0.6, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob ? withDpi(blob, k * 25.4) : null;
}

/** A PNG with its resolution stated (a pHYs chunk after IHDR), so the printer prints it true to size. */
export async function withDpi(png: Blob, dpi: number): Promise<Blob> {
  const buf = new Uint8Array(await png.arrayBuffer());
  // signature (8) + IHDR (4 length + 4 type + 13 data + 4 crc)
  const at = 8 + 25;
  if (buf.length < at || String.fromCharCode(...buf.slice(12, 16)) !== 'IHDR') return png;
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
  dv.setUint32(8, ppm);
  dv.setUint32(12, ppm);
  chunk[16] = 1; // metres
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  return new Blob([buf.slice(0, at), chunk, buf.slice(at)], { type: 'image/png' });
}

let table: Uint32Array | null = null;
function crc32(a: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (const x of a) c = table[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
