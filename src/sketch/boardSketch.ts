// Sketching on a board's face in Workshop (the shapes workbench's 2D sketcher brought to the boards): the student picks
// a face, the sketch view opens square-on to it with the board drawn underneath, and Finish makes what was drawn a
// shape on the board (a cut-out, an engraving, a score line, added material) or a board of its own lying on it.
//
// The sketch is drawn in the board's own coordinates (millimetres from its corner), seen from the face picked: a face
// that shows the board the other way round (its coordinates' right hand to the left) is mirrored left to right, and
// the sketch mirrored back when it is written.
import type { Design, Detail, DetailOp, P2, Panel, SketchGraph } from '../model/types';
import { addPlacedOutline, findDetail, isSimplePolygon, newId, nextEdgeId, normalizeSketch, parentConnection, solve } from '../model/ops';
import { detailInstances, panelNotches, panelOutline } from '../model/geometry';
import { instancePolys } from '../model/outline';
import { isCurveKey, panelEdges } from '../model/edges';
import { onionSkin, type Onion } from '../model/onion';
import { panelPiece } from '../model/pieces';
import { snapContext } from '../model/snap';
import { outlineWhy } from '../model/outlineWhy';
import { isTurned } from '../model/turn';
import { toLocal, toWorld } from '../model/frame';
import { flattenContour } from '../geom/vec';
import type { Op } from '../geom/types';
import { ringsUnder, type Under } from './snap';
import { scaleSketch, transform, type Affine } from './ops';
import { sketchRegion } from './regions';
import { boardGraph, closedLoop, graphBoard, graphShape, shapeGraph } from './cutforge';

/** What a board sketch becomes: a shape of this kind on the board, or a board of its own lying on it. */
export type BoardSketchOp = DetailOp | 'board';

/** Where a sketch on a board's face is drawn and what Finish makes of it. */
export type BoardSketch = {
  panelId: string;
  /** The face it was picked on: 1 its material side, −1 the other. */
  side: 1 | -1;
  /** Seen from that face, the board's coordinates run right to left: the sketch is their mirror image. */
  mirror: boolean;
  op: BoardSketchOp;
  /** A cut through every board in its path (as the Shapes tool's *Cut through the whole design*). */
  through: boolean;
  /** What is being drawn again, in place: a shape on the board, or a board lying on it. Absent: something new. */
  edit?: { kind: 'detail' | 'panel'; id: string };
};

/** A point of the board as the sketch shows it (and back: the same mirror). */
export const boardToSketch = (mirror: boolean, p: P2): P2 => (mirror ? { x: -p.x, y: p.y } : p);

/**
 * Is a board seen mirrored from this face? Its coordinates read left to right seen from the side its frame's normal
 * points to; its material side (face 1) is that side when its frame says so (`side` 1), and the other otherwise.
 */
export const mirroredFrom = (frameSide: 1 | -1, face: 1 | -1): boolean => frameSide * face < 0;

/** The board and its shapes as outlines under the sketch, in sketch coordinates. */
export function boardUnderlay(d: Design, b: Pick<BoardSketch, 'panelId' | 'mirror'>): P2[][] {
  const p = d.panels[b.panelId];
  if (!p) return [];
  const rings: P2[][] = [panelOutline(p, panelNotches(d, p))];
  for (const dt of p.details) for (const inst of instancePolys(dt)) rings.push(...inst.polys);
  return rings.map((r) => r.map((q) => boardToSketch(b.mirror, q)));
}

/** The board under the sketch as its face view shows it: its lines as they are cut, where the other boards meet it, and what of these the sketch snaps to. All in sketch coordinates. */
export type BoardFace = { lines: { op: Op; outer: boolean; closed: boolean; pts: P2[] }[]; onion: Onion[]; under: Under };

/** The design without the shape being drawn again (the sketch shows it itself); its array's other copies stay. */
function withoutEdited(d: Design, b: Pick<BoardSketch, 'panelId' | 'edit'>): Design {
  const p = d.panels[b.panelId];
  if (!p || b.edit?.kind !== 'detail') return d;
  const details = p.details.flatMap((dt) => (dt.id !== b.edit!.id ? [dt] : detailInstances(dt).slice(1).map((i, k) => ({ ...i, id: `${dt.id}~${k}` }))));
  return { ...d, panels: { ...d.panels, [p.id]: { ...p, details } } };
}

/** A drawn shape with more corners than this (lettering, a traced picture) is snapped to as a box only. */
const MANY = 64;

export function boardFace(d0: Design, b: Pick<BoardSketch, 'panelId' | 'mirror' | 'edit'>): BoardFace {
  const d = withoutEdited(d0, b);
  const p = d.panels[b.panelId];
  const under: Under = { points: [], mids: [], centres: [], lines: [], align: [], boxes: [] };
  if (!p) return { lines: [], onion: [], under };
  const at = (q: P2) => boardToSketch(b.mirror, q);
  const lines = panelPiece(d, p.id).contours.map((c) => ({ op: c.op, outer: c.role === 'outer', closed: c.contour.closed, pts: flattenContour(c.contour, 0.01).map(at) }));
  const onion = onionSkin(d, p.id).map((o) => ({ id: o.id, pts: o.pts.map(at) }));

  // the board's plain sides and centre first: with finger joints, a side's middle is on no line that is cut
  for (const e of panelEdges(p)) {
    if (isCurveKey(e.key)) continue;
    const l = { a: at(e.a), b: at(e.b) };
    under.lines.push(l);
    under.points.push(l.a, l.b);
    under.mids.push({ x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 });
  }
  under.centres.push(at({ x: p.w / 2, y: p.h / 2 }));
  for (const dt of p.details) for (const i of detailInstances(dt)) under.centres.push(at({ x: i.cx, y: i.cy }));
  // what lines up: as when a shape is moved on this face (the teeth of a joint are left out)
  const ctx = snapContext(d, p.id, new Set());
  under.align.push(...(ctx?.points ?? []).map(at));
  under.boxes.push(...(ctx?.boxes ?? []).map((x) => (b.mirror ? { ...x, minX: -x.maxX, maxX: -x.minX } : x)));
  const add = (r: Under, o: { align: boolean }) => {
    under.points.push(...r.points);
    under.mids.push(...r.mids);
    under.lines.push(...r.lines);
    if (!o.align) return;
    under.centres.push(...r.centres);
    under.align.push(...r.align);
  };
  for (const l of lines) {
    if (!l.closed) {
      if (l.pts.length === 2) under.lines.push({ a: l.pts[0], b: l.pts[1] });
      continue;
    }
    const r = ringsUnder([l.pts]);
    if (r.points.length <= MANY || l.outer) add(r, { align: !l.outer });
  }
  add(ringsUnder(onion.map((o) => o.pts)), { align: true });
  return { lines, onion, under };
}

/** The sketch in the board's own coordinates (a copy). */
function onBoard(draft: SketchGraph, mirror: boolean): SketchGraph {
  const g: SketchGraph = JSON.parse(JSON.stringify(draft));
  if (mirror) scaleSketch(g, -1, 1);
  return g;
}

/** Why Finish cannot make this, or null: nothing closed to make, or a board from more than one outline. */
export function boardSketchBlock(draft: SketchGraph, op: BoardSketchOp): 'empty' | 'oneOutline' | null {
  const region = sketchRegion(draft);
  if (!region.length) return 'empty';
  if (op === 'board' && (region.length > 1 || region[0].length > 1)) return 'oneOutline';
  return null;
}

const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** Move a whole graph (locked points too) by an affine map. */
function mapGraph(g: SketchGraph, M: Affine): SketchGraph {
  const k = copy(g);
  const locked = Object.keys(k.pts).filter((id) => k.pts[id].lock);
  for (const id of locked) delete k.pts[id].lock;
  transform(k, { pts: Object.keys(k.pts) }, M);
  for (const id of locked) k.pts[id].lock = true;
  return k;
}

/** The turn-and-move that takes these three points (an origin, one along x, one along y; a unit apart) to where they are. */
const affine = (o: P2, x: P2, y: P2): Affine => [x.x - o.x, x.y - o.y, y.x - o.x, y.y - o.y, o.x, o.y].map((v) => Math.round(v * 1e12) / 1e12) as Affine;
const inverse = ([a, b, c, d, e, f]: Affine): Affine => {
  const D = a * d - b * c;
  return [d / D, -b / D, -c / D, a / D, (c * f - d * e) / D, (b * e - a * f) / D];
};

/** A shape's own frame on its board. */
function shapeFrame(dt: Detail): Affine {
  // an array turns as a group about its middle: its first copy is where it is drawn
  const at = detailInstances(dt)[0];
  const a = ((dt.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, at.cx, at.cy];
}

/** A lying board's own frame on its host's face, in the host's coordinates. */
function lyingFrame(d: Design, p: Panel): Affine | null {
  const H = p.place?.host ? d.panels[p.place.host]?.frame : null;
  if (!H) return null;
  const at = (x: number, y: number) => toLocal(H, toWorld(p.frame, x, y));
  return affine(at(0, 0), at(1, 0), at(0, 1));
}

const outerRing = (g: SketchGraph): P2[] | null => {
  const r = sketchRegion(g);
  return r.length === 1 && r[0].length === 1 ? r[0][0] : null;
};
const sizeOf = (pts: P2[]) => {
  const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

/**
 * The sketch a board was drawn with, at the size the board has now; null when its outline was changed some other way
 * since (its points moved, a corner rounded), or it was not drawn as one.
 */
function drawnOf(p: Panel): SketchGraph | null {
  const ring = p.drawn && outerRing(p.drawn);
  if (!ring || p.sketch.kind !== 'poly' || ring.length !== p.sketch.pts.length || p.sketch.pts.some((q) => q.curve)) return null;
  const b = sizeOf(ring);
  if (b.w <= 0 || b.h <= 0) return null;
  const kx = p.w / b.w, ky = p.h / b.h;
  const pts = p.sketch.pts;
  if (ring.some((q, i) => Math.hypot((q.x - b.x) * kx - pts[i].x, (q.y - b.y) * ky - pts[i].y) > 0.01)) return null;
  const g = mapGraph(p.drawn!, [1, 0, 0, 1, -b.x, -b.y]);
  if (Math.abs(kx - 1) > 1e-9 || Math.abs(ky - 1) > 1e-9) scaleSketch(g, kx, ky);
  return g;
}

/** Only straight lines and rounded corners in one closed outline: a board's own outline holds all of it. */
const plain = (g: SketchGraph) => g.order.every((id) => g.segs[id]?.k === 'line' && !g.segs[id].cons) && Object.values(g.pts).every((q) => !q.ch) && !!closedLoop(g);

/** A board made by a sketch, as a sketch again (its own coordinates); null for one that was not, or cannot be drawn here. */
function boardAsSketch(d: Design, p: Panel): SketchGraph | null {
  if (!p.drawn || !p.place?.host || p.place.pose !== 'flat' || isTurned(p.place) || outlineWhy(d, p.id) || parentConnection(d, p.id)) return null;
  const g = drawnOf(p);
  // a plain outline by the board's own points, whose sides keep their names (and their joints) when written back
  const own = !g || (plain(g) && !Object.values(g.pts).some((q) => q.r)) ? (p.sketch.kind === 'poly' && !p.sketch.pts.some((q) => q.curve === 'auto') ? boardGraph(p) : null) : null;
  return own ?? g;
}

/** Can this shape be drawn again in the sketcher: not lettering, nor a part drawn from its sizes. */
export const canReopen = (dt: Detail): boolean => dt.shape !== 'text' && !dt.part && !dt.labelOf;

/**
 * What opening something again in the sketcher starts from: where it is, seen from `side` (a lying board: from the side
 * it lies on), and its sketch there with all that was drawn. Null when it cannot be opened (lettering, a part drawn from
 * its sizes, an oval, a board not made by a sketch).
 */
export function reopenSketch(d: Design, t: { kind: 'detail' | 'panel'; id: string }, side: 1 | -1 = 1): { board: BoardSketch; draft: SketchGraph } | null {
  if (t.kind === 'detail') {
    const f = findDetail(d, t.id);
    if (!f || !canReopen(f.detail)) return null;
    const g = shapeGraph(f.detail);
    if (!g) return null;
    const mirror = mirroredFrom(f.panel.frame.side, side);
    return {
      board: { panelId: f.panel.id, side, mirror, op: f.detail.op, through: !!f.detail.through, edit: { ...t } },
      draft: onBoard(mapGraph(g, shapeFrame(f.detail)), mirror),
    };
  }
  const p = d.panels[t.id];
  const g = p && boardAsSketch(d, p), F = p && lyingFrame(d, p);
  if (!g || !F) return null;
  const host = d.panels[p.place!.host!];
  const mirror = mirroredFrom(host.frame.side, p.place!.face);
  return { board: { panelId: host.id, side: p.place!.face, mirror, op: 'board', through: false, edit: { ...t } }, draft: onBoard(mapGraph(g, F), mirror) };
}

/** Write a lying board's outline from its sketch (its own coordinates), in place: sides that are still there keep their names, and with them their joints. */
function redrawBoard(d: Design, p: Panel, g: SketchGraph): boolean {
  const own = p.sketch.kind === 'poly' ? new Set(p.sketch.edgeIds) : null;
  if (!own) return false;
  const ring = outerRing(g);
  if (!ring || ring.length < 3 || !isSimplePolygon(ring)) return false;
  const kept = copy(g);
  if (plain(g) && g.order.some((id) => own.has(id.replace(/[ab]+$/, '')))) {
    if (!graphBoard(d, p.id, copy(g))) return false;
    p.drawn = kept;
    return true;
  }
  if (p.sketch.kind !== 'poly') return false;
  const old = p.sketch.pts.map((q, i, all) => ({ id: (p.sketch as { edgeIds: string[] }).edgeIds[i], a: q as P2, b: all[(i + 1) % all.length] as P2 }));
  const free = new Set(old.map((e) => e.id));
  const ids: (string | null)[] = ring.map(() => null);
  const near = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-3;
  const take = (i: number, id: string | undefined) => {
    if (id && free.delete(id)) ids[i] = id;
  };
  const side = (i: number) => ({ a: ring[i], b: ring[(i + 1) % ring.length] });
  // where it was; then moved straight out or in; then, with as many sides as before, in the same turn round the outline
  ring.forEach((_, i) => take(i, old.find((e) => free.has(e.id) && near(e.a, side(i).a) && near(e.b, side(i).b))?.id));
  ring.forEach((_, i) => {
    if (ids[i]) return;
    const { a, b } = side(i), L = Math.hypot(b.x - a.x, b.y - a.y), u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    let best: { id: string; off: number } | null = null;
    for (const e of old) {
      const l = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
      if (!free.has(e.id) || ((e.b.x - e.a.x) * u.x + (e.b.y - e.a.y) * u.y) / l < 0.9998) continue;
      const s = [e.a, e.b].map((q) => (q.x - a.x) * u.x + (q.y - a.y) * u.y);
      if (Math.min(s[1], L) - Math.max(s[0], 0) < Math.min(l, L) / 2) continue;
      const off = Math.abs((e.a.x - a.x) * -u.y + (e.a.y - a.y) * u.x);
      if (!best || off < best.off) best = { id: e.id, off };
    }
    take(i, best?.id);
  });
  if (ring.length === old.length) {
    const k = ids.findIndex((x) => x), turn = k < 0 ? 0 : old.findIndex((e) => e.id === ids[k]) - k + old.length;
    ring.forEach((_, i) => !ids[i] && take(i, old[(i + turn) % old.length].id));
  }
  const all = old.map((e) => e.id);
  p.sketch = {
    kind: 'poly',
    pts: ring.map((q) => ({ x: q.x, y: q.y })),
    edgeIds: ids.map((x) => {
      const id = x ?? nextEdgeId(all);
      if (!x) all.push(id);
      return id;
    }),
  };
  p.drawn = kept;
  normalizeSketch(p);
  solve(d);
  return true;
}

/** Write what was drawn again over what it was opened from. */
function writeAgain(d: Design, b: BoardSketch, g: SketchGraph): { kind: 'detail' | 'panel'; id: string } | null {
  const e = b.edit!;
  if (e.kind === 'panel') {
    const p = d.panels[e.id], F = p && lyingFrame(d, p);
    return F && redrawBoard(d, p, mapGraph(g, inverse(F))) ? { ...e } : null;
  }
  const f = findDetail(d, e.id);
  if (!f) return null;
  const dt = f.detail;
  if (b.op === 'board') {
    const made = makeBoard(d, b, g);
    if (made) f.panel.details = f.panel.details.filter((x) => x.id !== e.id);
    return made;
  }
  const first = detailInstances(dt)[0];
  const was = { x: dt.cx, y: dt.cy };
  if (!graphShape(d, dt.id, mapGraph(g, inverse(shapeFrame(dt))))) return null;
  if (dt.array && dt.rot) {
    // the copies turn about the group's middle: moved so the one drawn again lands where it was drawn
    const want = { x: first.cx + dt.cx - was.x, y: first.cy + dt.cy - was.y };
    const now = detailInstances(dt)[0];
    dt.cx += want.x - now.cx;
    dt.cy += want.y - now.cy;
  }
  dt.op = b.op;
  if (b.through && b.op === 'cut') dt.through = true;
  else {
    delete dt.through;
    delete dt.spare;
  }
  dt.sketched = true;
  return { ...e };
}

/** A board of its own lying on the face, which keeps the sketch it was drawn with. */
function makeBoard(d: Design, b: BoardSketch, g: SketchGraph): { kind: 'panel'; id: string } | null {
  const id = addPlacedOutline(d, b.panelId, b.side, { kind: 'poly', pts: sketchRegion(g)[0][0] });
  if (!id) return null;
  const p = d.panels[id], F = lyingFrame(d, p);
  if (F) p.drawn = mapGraph(g, inverse(F));
  return { kind: 'panel', id };
}

/**
 * Write a finished board sketch into the design (one undo step at the caller): a shape on the board, which keeps the
 * sketch itself so its curves and corners stay editable (milestone 104), or a board lying on the face. Returns what was
 * made, or null when nothing could be.
 */
export function writeBoardSketch(d: Design, b: BoardSketch, draft: SketchGraph): { kind: 'detail' | 'panel'; id: string } | null {
  const p = d.panels[b.panelId];
  if (!p || boardSketchBlock(draft, b.op)) return null;
  const g = onBoard(draft, b.mirror);
  if (b.edit) return writeAgain(d, b, g);
  if (b.op === 'board') return makeBoard(d, b, g);
  const id = newId('x');
  p.details.push({ id, shape: 'polygon', op: b.op, cx: 0, cy: 0, w: 1, h: 1, path: { polys: [] }, sketched: true, ...(b.through && b.op === 'cut' ? { through: true } : {}) });
  if (!graphShape(d, id, g)) {
    p.details = p.details.filter((x) => x.id !== id);
    return null;
  }
  return { kind: 'detail', id };
}
