// Sketching on a board's face in Workshop (the shapes workbench's 2D sketcher brought to the boards): the student picks
// a face, the sketch view opens square-on to it with the board drawn underneath, and Finish makes what was drawn a
// shape on the board (a cut-out, an engraving, a score line, added material) or a board of its own lying on it.
//
// The sketch is drawn in the board's own coordinates (millimetres from its corner), seen from the face picked: a face
// that shows the board the other way round (its coordinates' right hand to the left) is mirrored left to right, and
// the sketch mirrored back when it is written.
import type { Design, DetailOp, P2, SketchGraph } from '../model/types';
import { addPlacedOutline, newId } from '../model/ops';
import { detailInstances, panelNotches, panelOutline } from '../model/geometry';
import { instancePolys } from '../model/outline';
import { isCurveKey, panelEdges } from '../model/edges';
import { onionSkin, type Onion } from '../model/onion';
import { panelPiece } from '../model/pieces';
import { snapContext } from '../model/snap';
import { flattenContour } from '../geom/vec';
import type { Op } from '../geom/types';
import { ringsUnder, type Under } from './snap';
import { scaleSketch } from './ops';
import { sketchRegion } from './regions';
import { graphShape } from './cutforge';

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

/** A drawn shape with more corners than this (lettering, a traced picture) is snapped to as a box only. */
const MANY = 64;

export function boardFace(d: Design, b: Pick<BoardSketch, 'panelId' | 'mirror'>): BoardFace {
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

/**
 * Write a finished board sketch into the design (one undo step at the caller): a shape on the board, which keeps the
 * sketch itself so its curves and corners stay editable (milestone 104), or a board lying on the face. Returns what was
 * made, or null when nothing could be.
 */
export function writeBoardSketch(d: Design, b: BoardSketch, draft: SketchGraph): { kind: 'detail' | 'panel'; id: string } | null {
  const p = d.panels[b.panelId];
  if (!p || boardSketchBlock(draft, b.op)) return null;
  const g = onBoard(draft, b.mirror);
  if (b.op === 'board') {
    const ring = sketchRegion(g)[0][0];
    const id = addPlacedOutline(d, p.id, b.side, { kind: 'poly', pts: ring });
    return id ? { kind: 'panel', id } : null;
  }
  const id = newId('x');
  p.details.push({ id, shape: 'polygon', op: b.op, cx: 0, cy: 0, w: 1, h: 1, path: { polys: [] }, ...(b.through && b.op === 'cut' ? { through: true } : {}) });
  if (!graphShape(d, id, g)) {
    p.details = p.details.filter((x) => x.id !== id);
    return null;
  }
  return { kind: 'detail', id };
}
