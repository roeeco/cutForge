// The dieline as a document (milestone 89, LIDS_LINES_PROJECTS_PLAN.md §9):
// what a piece says about itself — its boards' names, its blank size, the
// word *glue* on each glue flap — in the piece's own coordinates. The cut
// plan draws them as text behind *Dimensions*; the export outlines them onto
// the GUIDE layer when asked (off by default, so files do not change).
import { edgeFeatures } from '../model/edgeFeatures';
import type { Design, P2 } from '../model/types';
import type { TaggedContour } from '../geom/types';
import type { PieceCopy } from '../model/pack';
import { applyX, L, polygonContour } from '../geom/vec';
import { outlineText } from '../text/outline';
import { fmtNum } from '../i18n';
import { seamNumbers } from '../model/assembly';
import { edgeInwardLocal, edgeLocal } from '../model/frame';
import { findEdge } from '../model/edges';
import { heldBy } from '../model/foldover';
import { heldCode } from '../standards/name';

export type Annotation = { text: string; at: P2; size: number; kind: 'name' | 'size' | 'glue' | 'seam' };

/** A piece's annotations, piece-local (its box from (0, 0) to (w, h)); `name` gives a board's label. */
export function annotations(d: Design, c: PieceCopy, name: (panelId: string) => string, unit = 'mm'): Annotation[] {
  const out: Annotation[] = [];
  const shift = (q: P2) => ({ x: q.x - c.origin.x, y: q.y - c.origin.y });
  for (const n of c.panels) {
    const p = d.panels[n.panelId];
    if (!p) continue;
    const size = Math.max(2, Math.min(5, Math.min(p.w, p.h) / 8));
    out.push({ text: name(p.id), at: shift(applyX(n.xf, { x: p.w / 2, y: p.h / 2 })), size, kind: 'name' });
    // glue flaps cut from this board: the word on each, so the student knows where the glue goes (not on one a double
    // wall holds in its pocket: pacxio's fefco_0427 ears)
    for (const conn of Object.values(d.connections)) {
      if (conn.kind !== 'glue' || !conn.geom || heldBy(d, conn)) continue;
      for (const a of conn.geom.adds) {
        if (a.panelId !== p.id || a.poly.length < 3) continue;
        const m = a.poly.reduce((s, q) => ({ x: s.x + q.x / a.poly.length, y: s.y + q.y / a.poly.length }), { x: 0, y: 0 });
        out.push({ text: 'glue', at: shift(applyX(n.xf, m)), size: 2, kind: 'glue' });
      }
    }
    // milestone C3: glue on a part of another joint (a crash-lock bottom's triangles)
    for (const conn of Object.values(d.connections))
      for (const g of conn.geom?.glueAt ?? []) if (g.panelId === p.id) out.push({ text: 'glue', at: shift(applyX(n.xf, g.at)), size: 2, kind: 'glue' });
    // milestone 112's glue-shaped flaps
    for (const h of edgeFeatures(d, p.id))
      if (h.panelId === p.id && h.kind === 'flap' && p.edgeFlaps?.find((f) => f.id === h.key)?.shape === 'glue')
        for (const a of h.out.adds) {
          const m = a.reduce((s2, q) => ({ x: s2.x + q.x / a.length, y: s2.y + q.y / a.length }), { x: 0, y: 0 });
          out.push({ text: 'glue', at: shift(applyX(n.xf, m)), size: 2, kind: 'glue' });
        }
  }
  // a made model's seams (milestone 131): each flap and its partner edge carry the seam's number
  const nums = d.make ? seamNumbers(d) : null;
  if (nums?.size) {
    const where = new Map(c.panels.map((n) => [n.panelId, n.xf]));
    for (const [cid, num] of nums) {
      const conn = d.connections[cid];
      if (!conn) continue;
      const flap = conn.geom?.adds.find((a) => a.panelId === conn.a.panelId && a.poly.length >= 3);
      const xa = where.get(conn.a.panelId);
      if (xa && flap) {
        const m = flap.poly.reduce((s, q) => ({ x: s.x + q.x / flap.poly.length, y: s.y + q.y / flap.poly.length }), { x: 0, y: 0 });
        out.push({ text: String(num), at: shift(applyX(xa, m)), size: 3, kind: 'seam' });
      } else if (xa) out.push({ text: String(num), at: shift(applyX(xa, edgeMark(d.panels[conn.a.panelId], conn.a.edge))), size: 3, kind: 'seam' });
      const xb = where.get(conn.b.panelId);
      if (xb) out.push({ text: String(num), at: shift(applyX(xb, edgeMark(d.panels[conn.b.panelId], conn.b.edge))), size: 3, kind: 'seam' });
    }
  }
  // the blank's overall size, at its bottom left, inside it; after the trade code while the design is still that
  // package (STANDARD_LIBRARY_PLAN.md L4)
  const code = heldCode(d);
  out.push({ text: `${code ? `${code} · ` : ''}${fmtNum(c.w)} × ${fmtNum(c.h)} ${unit}`, at: { x: 2, y: 2 }, size: 2.5, kind: 'size' });
  return out;
}

/** A point 5 mm inside the middle of a board's edge, where its seam number goes. */
function edgeMark(p: Design['panels'][string], edge: string): P2 {
  if (!p || !findEdge(p, edge)) return { x: 0, y: 0 };
  const [a, b] = edgeLocal(p, edge);
  const i = edgeInwardLocal(p, edge);
  return { x: (a.x + b.x) / 2 + i.x * 5, y: (a.y + b.y) / 2 + i.y * 5 };
}

/** Piece-local polygons of all non-held glue flaps on a piece (milestone 131 leftover: shaded glue areas). */
export function glueAreaPolys(d: Design, c: PieceCopy): P2[][] {
  const out: P2[][] = [];
  const shift = (q: P2) => ({ x: q.x - c.origin.x, y: q.y - c.origin.y });
  for (const n of c.panels) {
    const p = d.panels[n.panelId];
    if (!p) continue;
    for (const conn of Object.values(d.connections)) {
      if (conn.kind !== 'glue' || !conn.geom || heldBy(d, conn)) continue;
      for (const a of conn.geom.adds) {
        if (a.panelId !== p.id || a.poly.length < 3) continue;
        out.push(a.poly.map((q) => shift(applyX(n.xf, q))));
      }
    }
    for (const h of edgeFeatures(d, p.id))
      if (h.panelId === p.id && h.kind === 'flap' && p.edgeFlaps?.find((f) => f.id === h.key)?.shape === 'glue')
        for (const a of h.out.adds) if (a.length >= 3) out.push(a.map((q) => shift(applyX(n.xf, q))));
  }
  return out;
}

/** 45° diagonal hatch segments clipped inside a polygon (x + y = k * step). */
export function hatchPolygon(poly: P2[], step = 3): [P2, P2][] {
  if (poly.length < 3 || !(step > 0)) return [];
  const vals = poly.map((p) => p.x + p.y);
  const lo = Math.ceil((Math.min(...vals) + 1e-6) / step) * step;
  const hi = Math.floor((Math.max(...vals) - 1e-6) / step) * step;
  const segs: [P2, P2][] = [];
  for (let c = lo; c <= hi + 1e-6; c += step) {
    const hits: P2[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const va = a.x + a.y, vb = b.x + b.y;
      if ((va <= c && vb > c) || (vb <= c && va > c)) {
        const t = (c - va) / (vb - va);
        hits.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    hits.sort((a, b) => a.x - b.x);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      if (Math.hypot(hits[i + 1].x - hits[i].x, hits[i + 1].y - hits[i].y) > 0.2) segs.push([hits[i], hits[i + 1]]);
    }
  }
  return segs;
}

/** The annotations as outlined text on the GUIDE layer (or ENGRAVE for plywood seam numbers when asked). */
export function annotationContours(list: Annotation[], opts?: { gluePolys?: P2[][]; engraveSeams?: boolean }): TaggedContour[] {
  const out: TaggedContour[] = [];
  for (const a of list) {
    const o = outlineText(a.text, 'rubik', a.size);
    if (!o) continue;
    // names and glue centred on their point; the size from its corner
    const dx = a.kind === 'size' ? a.at.x - o.minX : a.at.x - (o.minX + o.maxX) / 2;
    const dy = a.kind === 'size' ? a.at.y - o.minY : a.at.y - (o.minY + o.maxY) / 2;
    const op = opts?.engraveSeams && a.kind === 'seam' ? 'engrave' : 'guide';
    for (const p of o.polys) out.push({ op, role: 'line', contour: polygonContour(p.map((q) => ({ x: q.x + dx, y: q.y + dy }))) });
  }
  for (const poly of opts?.gluePolys ?? []) {
    for (const [a, b] of hatchPolygon(poly)) out.push({ op: 'guide', role: 'line', contour: { closed: false, segs: [L(a, b)] } });
  }
  return out;
}
