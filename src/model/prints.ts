// Pictures printed on boards (cut and print). A print is placed in its board's own coordinates, like a shape, and is
// drawn on one face of the sheet: the face up in the cut plan (front) or the face down (back). On the sheet it is cut
// to the outline of the piece it lies on, so a picture placed over a whole net is printed across all of its boards
// and folds with them. Prints are never cut: they change no outline, joint or check.
import type { Design, P2, Print } from './types';
import type { Contour, Xform2 } from '../geom/types';
import { applyX, invertPoint } from '../geom/vec';
import { copiesOf, layoutOf } from './layout';
import type { PieceCopy } from './pack';
import { ownOutline } from './outline';
import { frameNormal, toWorld } from './frame';
import { tOf } from './materials';
import { v3dot, v3mul, v3sub } from '../geom/v3';

let counter = 0;
const printId = () => `pr_${Math.random().toString(36).slice(2, 8)}${(counter = (counter + 1) % 1e6).toString(36)}`;

/**
 * Whether a print is drawn mirrored in its board's own coordinates: its board lies mirrored in its net (`netMirror`,
 * the net seen from the board's other face) or it is on the back of the sheet, but not both.
 */
export const printFlip = (pr: Pick<Print, 'face'>, netMirror: boolean) => !!netMirror !== (pr.face === 'back');

/** The picture's axes in its board's coordinates: `u` along its width (left to right), `v` along its height (up). */
export function printAxes(pr: Pick<Print, 'rot'>, flip: boolean): { u: P2; v: P2 } {
  const r = ((pr.rot ?? 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return { u: flip ? { x: -c, y: -s } : { x: c, y: s }, v: { x: -s, y: c } };
}

/** A point of the picture (u, v from 0 to 1, v = 1 its top edge) in its board's coordinates. */
export function printAt(pr: Print, flip: boolean, u: number, v: number): P2 {
  const ax = printAxes(pr, flip);
  const a = (u - 0.5) * pr.w, b = (v - 0.5) * pr.h;
  return { x: pr.cx + ax.u.x * a + ax.v.x * b, y: pr.cy + ax.u.y * a + ax.v.y * b };
}

/** Where a point of the board falls on the picture (u, v; outside 0..1 off the picture). */
export function printUV(pr: Print, flip: boolean, p: P2): [number, number] {
  const ax = printAxes(pr, flip);
  const dx = p.x - pr.cx, dy = p.y - pr.cy;
  return [(dx * ax.u.x + dy * ax.u.y) / (pr.w || 1) + 0.5, (dx * ax.v.x + dy * ax.v.y) / (pr.h || 1) + 0.5];
}

/** The picture's corners in its board's coordinates: bottom-left, bottom-right, top-right, top-left (of the picture). */
export function printCorners(pr: Print, flip: boolean): P2[] {
  return [printAt(pr, flip, 0, 0), printAt(pr, flip, 1, 0), printAt(pr, flip, 1, 1), printAt(pr, flip, 0, 1)];
}

/**
 * An SVG `matrix()` that draws an `<image width=1 height=1 preserveAspectRatio=none>` (its top-left at 0,0) with the
 * picture's top-left, top-right and bottom-left corners at `tl`, `tr`, `bl` (SVG coordinates).
 */
export function imageMatrix(tl: P2, tr: P2, bl: P2): [number, number, number, number, number, number] {
  return [tr.x - tl.x, tr.y - tl.y, bl.x - tl.x, bl.y - tl.y, tl.x, tl.y];
}

export const hasPrints = (d: Design) => d.order.some((id) => !!d.panels[id]?.prints?.length);

/** Every print in the design with its board. */
export function allPrints(d: Design): { panelId: string; print: Print }[] {
  return d.order.flatMap((id) => (d.panels[id]?.prints ?? []).map((print) => ({ panelId: id, print })));
}

export function findPrint(d: Design, id: string): { panelId: string; print: Print; index: number } | null {
  for (const pid of d.order) {
    const ps = d.panels[pid]?.prints;
    const i = ps?.findIndex((x) => x.id === id) ?? -1;
    if (ps && i >= 0) return { panelId: pid, print: ps[i], index: i };
  }
  return null;
}

/** The first copy of each piece a board lies in, with the board's place in it (several when cuts split it). */
export function netPlaces(d: Design, panelId: string): { copy: PieceCopy; xf: Xform2 }[] {
  const out: { copy: PieceCopy; xf: Xform2 }[] = [];
  for (const c of copiesOf(d)) {
    if (c.copy !== 0) continue;
    const n = c.panels.find((x) => x.panelId === panelId);
    if (n) out.push({ copy: c, xf: n.xf });
  }
  return out;
}

/** Whether a board lies mirrored in its net (its prints are drawn mirrored in its own coordinates, `printFlip`). */
export const netMirror = (d: Design, panelId: string) => !!netPlaces(d, panelId)[0]?.xf.mirror;

/**
 * Which face of the sheet is the outside of what a board is folded or joined into: a box's walls all stand to one side of
 * its boards, and the other is looked at. Null for a board with none beside it, or with as many on either side.
 */
export function outerFace(d: Design, panelId: string): 'front' | 'back' | null {
  const at = netPlaces(d, panelId)[0];
  if (!at) return null;
  const boards = new Map(at.copy.panels.map((n) => [n.panelId, !!n.xf.mirror]));
  let up = 0;
  for (const c of Object.values(d.connections))
    for (const [me, other] of [[c.a.panelId, c.b.panelId], [c.b.panelId, c.a.panelId]]) {
      const P = d.panels[me], Q = d.panels[other];
      if (!P || !Q || !boards.has(me)) continue;
      const off = v3dot(v3sub(toWorld(Q.frame, Q.w / 2, Q.h / 2), P.frame.o), frameNormal(P.frame));
      // (one in the board's own plane is on neither side)
      if (Math.abs(off) > 2 * tOf(d, me)) up += Math.sign(off) * (boards.get(me) ? -1 : 1);
    }
  return up > 0 ? 'back' : up < 0 ? 'front' : null;
}

/** Does a picture over a whole piece stand on its head on the wall that looks most to the front? */
function upsideDown(d: Design, panelId: string, pr: Print): boolean {
  const at = netPlaces(d, panelId)[0];
  let front = 0.5, up = 0;
  for (const n of at?.copy.panels ?? []) {
    const P = d.panels[n.panelId];
    if (!P) continue;
    // the way the printed face looks, and where the picture's top is on it
    const looks = v3mul(frameNormal(P.frame), !!n.xf.mirror === (pr.face === 'back') ? 1 : -1)[2];
    if (looks <= front) continue;
    const flip = printFlip(pr, !!at!.xf.mirror);
    const to = (v: number) => {
      const q = invertPoint(n.xf, applyX(at!.xf, printAt(pr, flip, 0.5, v)));
      return toWorld(P.frame, q.x, q.y)[1];
    };
    front = looks;
    up = to(1) - to(0);
  }
  return up < -1e-6;
}

/** The prints of a piece copy, each with its board's place in the piece. */
export function piecePrints(d: Design, copy: Pick<PieceCopy, 'panels'>): { panelId: string; print: Print; xf: Xform2 }[] {
  return copy.panels.flatMap((n) => (d.panels[n.panelId]?.prints ?? []).map((print) => ({ panelId: n.panelId, print, xf: n.xf })));
}

/** The closed cut outlines of a piece: what a print on it is cut to (even-odd: holes stay unprinted). */
export function printClip(contours: { op: string; contour: Contour }[]): Contour[] {
  return contours.filter((c) => c.op === 'cut' && c.contour.closed).map((c) => c.contour);
}

export function addPrint(d: Design, panelId: string, rec: Omit<Print, 'id'>): string | null {
  const p = d.panels[panelId];
  if (!p) return null;
  const id = printId();
  (p.prints ??= []).push({ ...rec, id });
  return id;
}

export function updatePrint(d: Design, id: string, patch: Partial<Omit<Print, 'id'>>) {
  const f = findPrint(d, id);
  if (!f) return;
  const pr = d.panels[f.panelId].prints![f.index];
  Object.assign(pr, patch);
  pr.w = Math.max(0.5, pr.w);
  pr.h = Math.max(0.5, pr.h);
  if (pr.face !== 'back') delete pr.face;
  if (!pr.rot) delete pr.rot;
  if (!pr.only) delete pr.only;
}

export function deletePrint(d: Design, id: string) {
  const f = findPrint(d, id);
  if (!f) return;
  const p = d.panels[f.panelId];
  p.prints!.splice(f.index, 1);
  if (!p.prints!.length) delete p.prints;
}

/** Move a print one place up (over the others) or down in its board's list. */
export function reorderPrint(d: Design, id: string, by: 1 | -1) {
  const f = findPrint(d, id);
  if (!f) return;
  const ps = d.panels[f.panelId].prints!;
  const j = f.index + by;
  if (j < 0 || j >= ps.length) return;
  [ps[f.index], ps[j]] = [ps[j], ps[f.index]];
}

/** The size of a picture `px` turned `rot`° that fits inside (`contain`) or covers (`cover`) a W × H box square to the board. */
export function fitSize(px: [number, number], rot: number, W: number, H: number, how: 'contain' | 'cover'): { w: number; h: number } {
  const r = (rot * Math.PI) / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  const a = Math.max(1, px[0]), b = Math.max(1, px[1]);
  const k = how === 'contain' ? Math.min(W / (a * c + b * s), H / (a * s + b * c)) : Math.max((W * c + H * s) / a, (W * s + H * c) / b);
  return { w: a * k, h: b * k };
}

/** A board's own outline box (its coordinates). */
export function boardBox(d: Design, panelId: string): { x0: number; y0: number; x1: number; y1: number } {
  const p = d.panels[panelId];
  const pts = ownOutline(p).rings.flat().flatMap((e) => [e.a, e.b]);
  if (!pts.length) return { x0: 0, y0: 0, x1: p.w, y1: p.h };
  return { x0: Math.min(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), x1: Math.max(...pts.map((q) => q.x)), y1: Math.max(...pts.map((q) => q.y)) };
}

/**
 * Place a print to fit its board (`contain`), cover it (`cover`), or cover the whole piece it lies on (`piece`, square
 * to the sheet as the cut plan shows it, before the piece is turned to pack): its sizes keep the picture's proportions.
 */
export function fitPrint(d: Design, id: string, how: 'contain' | 'cover' | 'piece') {
  const f = findPrint(d, id);
  if (!f) return;
  const pr = f.print;
  if (how === 'piece') {
    const at = netPlaces(d, f.panelId)[0];
    if (!at) return;
    const { copy, xf } = at;
    const c = invertPoint(xf, { x: copy.origin.x + copy.w / 2, y: copy.origin.y + copy.h / 2 });
    // the angle that lays the picture's width along the piece's x
    const rot = ((xf.mirror ? xf.rot : -xf.rot) * 180) / Math.PI;
    const s = fitSize(pr.px, 0, copy.w, copy.h, 'cover');
    // over the whole piece: no longer kept to its own board
    updatePrint(d, id, { cx: c.x, cy: c.y, rot: Math.round(rot * 1e6) / 1e6, ...s, only: false });
    // on the outside of a box it reads upright on the front
    if ((pr.face ?? 'front') === outerFace(d, f.panelId) && upsideDown(d, f.panelId, pr)) updatePrint(d, id, { rot: Math.round((rot > 0 ? rot - 180 : rot + 180) * 1e6) / 1e6 });
    return;
  }
  const b = boardBox(d, f.panelId);
  const s = fitSize(pr.px, pr.rot ?? 0, b.x1 - b.x0, b.y1 - b.y0, how);
  updatePrint(d, id, { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, ...s });
}

/** A new print's record for a picture dropped at `at` on a board: as large as fits the board, at most 80 % of it. */
export function newPrintAt(d: Design, panelId: string, img: { id: string; name: string; w: number; h: number }, at?: P2, face?: 'front' | 'back'): Omit<Print, 'id'> {
  const b = boardBox(d, panelId);
  const s = fitSize([img.w, img.h], 0, (b.x1 - b.x0) * 0.8, (b.y1 - b.y0) * 0.8, 'contain');
  const c = at ?? { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  return { image: img.id, name: img.name, px: [img.w, img.h], cx: c.x, cy: c.y, w: s.w, h: s.h, ...(face === 'back' ? { face } : {}) };
}

/** A board's own outline as polygons in its coordinates (a print kept to its board, `Print.only`, is cut to it). */
export function boardRings(d: Design, panelId: string): P2[][] {
  const p = d.panels[panelId];
  return p ? ownOutline(p).rings.map((r) => r.map((e) => e.a)) : [];
}

/** The same as closed contours, each point placed by `at` (e.g. the board's place in its piece). */
export function boardClip(d: Design, panelId: string, at: (q: P2) => P2, rings = boardRings(d, panelId)): Contour[] {
  return rings
    .filter((r) => r.length >= 3)
    .map((r) => {
      const q = r.map(at);
      return { closed: true, segs: q.map((a, i) => ({ k: 'L' as const, a, b: q[(i + 1) % q.length] })) };
    });
}

/** A print in a piece's coordinates: its corners (bottom-left, bottom-right, top-right, top-left of the picture). */
export function printInPiece(pr: Print, xf: Xform2): P2[] {
  return printCorners(pr, printFlip(pr, !!xf.mirror)).map((q) => applyX(xf, q));
}

/** A board's whole place on the sheet (its net's, then its piece copy's packing turn), without the shift. */
function sheetTurn(d: Design, panelId: string): Xform2 | null {
  const at = netPlaces(d, panelId)[0];
  if (!at) return null;
  const rot = layoutOf(d).placements[at.copy.key]?.rot ?? 0;
  const r = (rot * Math.PI) / 180;
  return { tx: 0, ty: 0, rot: r + at.xf.rot, mirror: at.xf.mirror };
}

/** Move a print `dx`, `dy` mm on the sheet as the cut plan shows it (x right, y up). */
export function nudgePrint(d: Design, id: string, dx: number, dy: number) {
  const f = findPrint(d, id);
  if (!f) return;
  const t = sheetTurn(d, f.panelId) ?? { tx: 0, ty: 0, rot: 0 };
  const q = invertPoint(t, { x: dx, y: dy });
  updatePrint(d, id, { cx: f.print.cx + q.x, cy: f.print.cy + q.y });
}
