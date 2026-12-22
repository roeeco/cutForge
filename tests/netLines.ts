// Reads a made net's lines the way a hand folding it does, from the finished pieces only: the sheet between the lines is
// flooded, so a line that is missing lets one face run into the next, and what lies either side of a fold line is looked
// up, so a cut drawn as a fold shows as a fold between two parts that are not joined.
import type { Design, P2 } from '../src/model/types';
import type { TaggedContour } from '../src/geom/types';
import { compensatePiece } from '../src/export/prepare';
import { refitArcs } from '../src/geom/arcfit';
import { buildPieces, foldBand, foldHolds, netFolds } from '../src/model/pieces';
import { tOf } from '../src/model/materials';
import { panelExtras, panelNotches, panelOutlines } from '../src/model/geometry';
import { ownOutline } from '../src/model/outline';
import { applyX, flattenContour, pointInPolygon, polygonArea } from '../src/geom/vec';

/** Two parts of a net with no line between them (`missing`), a fold line between two parts that are not joined (`notAFold`), or a cut along a join (`cutJoin`). */
export type NetFault = { kind: 'missing' | 'notAFold' | 'cutJoin'; a: string; b: string; mm: number; at?: [P2, P2] };

const inset = (r: P2[], t: number): P2[] => {
  // points of a grid well inside a ring (away from its edge by t)
  const x0 = Math.min(...r.map((p) => p.x)), x1 = Math.max(...r.map((p) => p.x)), y0 = Math.min(...r.map((p) => p.y)), y1 = Math.max(...r.map((p) => p.y));
  const far = (q: P2) => r.every((a, i) => {
    const b = r[(i + 1) % r.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const s = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    return Math.hypot(q.x - a.x - s * dx, q.y - a.y - s * dy) > t;
  });
  const out: P2[] = [];
  const st = Math.max(0.5, Math.min(x1 - x0, y1 - y0) / 12);
  for (let x = x0 + st / 2; x < x1; x += st) for (let y = y0 + st / 2; y < y1; y += st) { const q = { x, y }; if (pointInPolygon(q, r) && far(q)) out.push(q); }
  return out;
};

const distTo = (q: P2, lines: P2[][]) => {
  let near = Infinity;
  for (const l of lines) for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i], dx = l[i + 1].x - a.x, dy = l[i + 1].y - a.y, s = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(q.x - a.x - s * dx, q.y - a.y - s * dy));
  }
  return near;
};

/** A piece's lines as the export hands them to the kerf step: flattened curves made arcs again. */
const asExported = (contours: TaggedContour[]) => contours.map((c) => (c.op === 'cut' && c.contour.closed ? { ...c, contour: refitArcs(c.contour) } : c));

/**
 * What is wrong with a design's pieces once the kerf is taken off, read from the lines alone: refused; `size`: the most an
 * outline lies from half a kerf off the drawn one (mm); `joined`: the most a drawn edge lies from the nearest cut, in
 * kerfs (0.5 beside a cut, 1.5 in the sharpest corner the beam still clears).
 */
export function kerfRead(d: Design): { ok: boolean; size: number; joined: number } {
  const kerf = d.material.kerf, out = { ok: true, size: 0, joined: 0 };
  const line = (c: TaggedContour) => { const p = flattenContour(c.contour, 0.001); return c.contour.closed ? [...p, p[0]] : p; };
  for (const piece of buildPieces(d)) {
    const r = compensatePiece(asExported(piece.contours), kerf);
    if (!r.ok) out.ok = false;
    const drawn = piece.contours.filter((c) => c.op === 'cut' && c.contour.closed).map(line);
    const cuts = r.contours.filter((c) => c.op === 'cut');
    for (const c of cuts) if (c.contour.closed) for (const q of line(c)) out.size = Math.max(out.size, Math.abs(distTo(q, drawn) - kerf / 2));
    const beams = cuts.map(line);
    // (a hole drawn in one face has no parts beside it: the beam rounds its sharp corners, and nothing is held)
    for (const l of piece.contours.filter((c) => c.op === 'cut' && c.contour.closed && !c.ref?.detailId).map(line)) for (let i = 0; i + 1 < l.length; i++) {
      const a = l[i], b = l[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.25));
      for (let j = 0; j <= n; j++) out.joined = Math.max(out.joined, distTo({ x: a.x + ((b.x - a.x) * j) / n, y: a.y + ((b.y - a.y) * j) / n }, beams) / kerf);
    }
  }
  return out;
}

/**
 * The cuts the kerf step adds to a piece (`gapLines`), and any of them (`bad`) that is not what it is for: an open cut
 * down waste narrower than the kerf, so with a drawn edge within half a kerf all along it and never on the board.
 * `kept`: the piece's own lines, one more or less than drawn where the beam closes a gap off or takes a hole whole.
 */
export function gapCuts(nominal: TaggedContour[], kerf: number): { added: TaggedContour[]; bad: TaggedContour[]; kept: number } {
  const contours = asExported(nominal);
  const all = compensatePiece(contours, kerf).contours;
  const added = all.filter((c) => c.op === 'cut' && !c.contour.closed).slice(contours.filter((c) => c.op === 'cut' && !c.contour.closed).length);
  const rings = contours.filter((c) => c.op === 'cut' && c.contour.closed).map((c) => flattenContour(c.contour, 0.002));
  const edges = rings.map((r) => [...r, r[0]]);
  const bad = added.filter((c) => {
    const [a, b] = flattenContour(c.contour);
    return Array.from({ length: 21 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 20, y: a.y + ((b.y - a.y) * i) / 20 })).some((q) => {
      const h = distTo(q, edges);
      return h > 0.55 * kerf || (h > 0.02 * kerf + 0.002 && rings.reduce((n, r) => n + (pointInPolygon(q, r) ? 1 : 0), 0) % 2 === 1);
    });
  });
  return { added, bad, kept: all.length - added.length };
}

/** Each piece's lines as they are cut: nominal, or with the kerf taken off as the export does. */
const linesOf = (d: Design, contours: TaggedContour[], kerf: number) => (kerf > 0 ? compensatePiece(asExported(contours), kerf).contours : contours);

/**
 * Ends of open cuts that stop short of the next line (a fold, the outline or another cut) by more than `tol`: the board
 * left between holds the parts together. An end that has just crossed one (by up to two thicknesses: creases shift the
 * parts by up to that) is not short. `kerf`: read the compensated file, where the beam's own half width counts.
 */
export function looseEnds(d: Design, kerf = 0, tol = 0.1): { at: P2; short: number }[] {
  const out: { at: P2; short: number }[] = [];
  for (const piece of buildPieces(d)) {
    const cs = linesOf(d, piece.contours, kerf).filter((c) => c.op === 'cut' || c.op === 'score');
    const lines = cs.map((c) => { const p = flattenContour(c.contour, 0.05); return c.contour.closed ? [...p, p[0]] : p; });
    // the net's own cuts: a line down a narrow wedge of waste, added with the kerf, ends at its point (see `kerfRead`)
    const mid = (c: TaggedContour) => { const p = flattenContour(c.contour, 0.05), q = p[p.length - 1]; return { x: (p[0].x + q.x) / 2, y: (p[0].y + q.y) / 2 }; };
    const own = piece.contours.filter((c) => c.op === 'cut' && !c.contour.closed).map(mid);
    cs.forEach((c, i) => {
      if (c.op !== 'cut' || c.contour.closed || !own.some((q) => Math.hypot(q.x - mid(c).x, q.y - mid(c).y) < 1e-6)) return;
      const t = tOf(d, piece.panels[0].panelId), li = lines[i];
      for (const [q, r] of [[li[0], li[li.length - 1]], [li[li.length - 1], li[0]]]) {
        const lq = Math.hypot(r.x - q.x, r.y - q.y) || 1, back = { x: q.x + ((r.x - q.x) / lq) * Math.min(lq, 2.1 * t), y: q.y + ((r.y - q.y) / lq) * Math.min(lq, 2.1 * t) };
        const side = (a: P2, b: P2, p: P2) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        const crossed = lines.some((l, j) => j !== i && l.some((a, k) => {
          const b = l[k + 1], e = 1e-3;
          if (!b || Math.abs(side(q, back, a) - side(q, back, b)) < 1e-6) return false;
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, w = Math.hypot(back.x - q.x, back.y - q.y) || 1;
          const s1 = side(a, b, q) / len, s2 = side(a, b, back) / len, r1 = side(q, back, a) / w, r2 = side(q, back, b) / w;
          return Math.min(s1, s2) <= e && Math.max(s1, s2) >= -e && Math.min(r1, r2) <= 0.06 && Math.max(r1, r2) >= -0.06;
        }));
        if (crossed) continue;
        let near = Infinity;
        lines.forEach((l, j) => j !== i && l.forEach((a, k) => {
          const b = l[k + 1];
          if (!b) return;
          const dx = b.x - a.x, dy = b.y - a.y, s = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          near = Math.min(near, Math.hypot(q.x - a.x - s * dx, q.y - a.y - s * dy) - (kerf / 2) * (cs[j].op === 'cut' ? 2 : 1));
        }));
        if (near > tol) out.push({ at: q, short: Math.round(near * 1000) / 1000 });
      }
    });
  }
  return out;
}

export function netFaults(d: Design, px = 0.2): NetFault[] {
  const out: NetFault[] = [];
  const joined = new Set(netFolds(d).flatMap((f) => [`${f.parent}~${f.child}`, `${f.child}~${f.parent}`]));
  // two parts that join flat are one to the eye: no line between them
  const flat = new Set<string>();
  const bands = Object.values(d.connections).filter((c) => (c.grown || c.hingeOf || c.wing) && foldHolds(d, c)).flatMap((c) => foldBand(d, c) ?? []);
  for (const b of bands) if (b.flat) flat.add(`${b.parent}~${b.child}`).add(`${b.child}~${b.parent}`);
  for (const piece of buildPieces(d)) {
    for (const b of bands) {
      const at = piece.panels.find((g) => g.panelId === b.parent);
      if (!at || !piece.panels.some((g) => g.panelId === b.child)) continue;
      const cuts = piece.contours.filter((c) => c.op === 'cut' && !c.contour.closed && !c.ref?.foldId).map((c) => flattenContour(c.contour, 0.05));
      for (const j of [...b.scores, ...(b.flat ? [b.flat] : [])]) {
        const p = applyX(at.xf, j.a), q = applyX(at.xf, j.b), n = 40;
        let cut = 0;
        for (let k = 0; k < n; k++) if (distTo({ x: p.x + ((q.x - p.x) * (k + 0.5)) / n, y: p.y + ((q.y - p.y) * (k + 0.5)) / n }, cuts) < 0.02) cut++;
        const mm = (cut / n) * Math.hypot(q.x - p.x, q.y - p.y);
        if (cut > 2 && mm > 1) out.push({ kind: 'cutJoin', a: b.parent, b: b.child, mm: Math.round(mm * 10) / 10, at: [p, q] });
      }
    }
    const parts: { id: string; of: string; ring: P2[]; holes: P2[][] }[] = [];
    for (const { panelId, xf } of piece.panels) {
      const p = d.panels[panelId];
      const own = ownOutline(p);
      const holes = own.holes.map((h) => h.map((q) => applyX(xf, q)));
      for (const r of own.rings) for (const o of panelOutlines(p, panelNotches(d, p), r)) parts.push({ id: panelId, of: panelId, ring: o.map((q) => applyX(xf, q)), holes });
      panelExtras(d, p).adds.forEach((a, i) => Math.abs(polygonArea(a)) > 1 && parts.push({ id: `${panelId}/flap${i}`, of: panelId, ring: a.map((q) => applyX(xf, q)), holes: [] }));
    }
    const all = piece.contours.flatMap((c) => flattenContour(c.contour, 0.05));
    const X0 = Math.min(...all.map((p) => p.x)) - 1, Y0 = Math.min(...all.map((p) => p.y)) - 1;
    const W = Math.ceil((Math.max(...all.map((p) => p.x)) + 1 - X0) / px), H = Math.ceil((Math.max(...all.map((p) => p.y)) + 1 - Y0) / px);
    const wall = new Uint8Array(W * H);
    const folds: [P2, P2][] = [];
    for (const c of piece.contours) {
      const pts = flattenContour(c.contour, 0.05);
      const n = c.contour.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b.x - a.x, b.y - a.y), k = Math.max(1, Math.ceil(L / (px / 3)));
        if (c.op === 'score' && L > 1.5) folds.push([a, b]);
        for (let j = 0; j <= k; j++) {
          const x = Math.floor((a.x + ((b.x - a.x) * j) / k - X0) / px), y = Math.floor((a.y + ((b.y - a.y) * j) / k - Y0) / px);
          // two wide, so a sloped line has no gaps between its corners
          for (const [u, v] of [[0, 0], [1, 0], [0, 1]]) if (x + u >= 0 && x + u < W && y + v >= 0 && y + v < H) wall[(y + v) * W + x + u] = 1;
        }
      }
    }
    // a line that stops a hair short of the next (the crease's own width at a corner) is no gap a hand would notice
    const t = tOf(d, piece.panels[0].panelId), reach = Math.max(0.6, 0.8 * t), R = Math.round(reach / px);
    const thin = wall.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (thin[y * W + x]) for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) if (u * u + v * v <= R * R && x + u >= 0 && x + u < W && y + v >= 0 && y + v < H) wall[(y + v) * W + x + u] = 1;
    // the sheet between the lines, each region numbered (the leftover sheet round the piece is region 1)
    const region = new Int32Array(W * H);
    let n = 0;
    for (let s = 0; s < W * H; s++) {
      if (wall[s] || region[s]) continue;
      n++;
      const stack = [s];
      region[s] = n;
      while (stack.length) {
        const c = stack.pop()!, x = c % W;
        for (const q of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) if (q >= 0 && q < W * H && !wall[q] && !region[q]) (region[q] = n), stack.push(q);
      }
    }
    const inside = parts.map((p) => inset(p.ring, reach + 0.3).filter((q) => !p.holes.some((h) => pointInPolygon(q, h))));
    const at = (q: P2) => region[Math.floor((q.y - Y0) / px) * W + Math.floor((q.x - X0) / px)] ?? 0;
    // a part's region: where most of its inner points are
    const main = parts.map((_, i) => {
      const count = new Map<number, number>();
      for (const q of inside[i]) if (at(q)) count.set(at(q), (count.get(at(q)) ?? 0) + 1);
      return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    });
    for (let i = 0; i < parts.length; i++) {
      if (main[i] === 1 && inside[i].length) out.push({ kind: 'missing', a: parts[i].id, b: 'the sheet round it', mm: 0 });
      for (let j = i + 1; j < parts.length; j++) if (main[i] > 1 && main[i] === main[j] && !flat.has(`${parts[i].id}~${parts[j].id}`) && parts[i].id !== parts[j].id && !(parts[i].of === parts[j].of && parts[i].id !== parts[i].of && parts[j].id !== parts[j].of)) out.push({ kind: 'missing', a: parts[i].id, b: parts[j].id, mm: 0 });
    }
    const partAt = (q: P2) => parts.filter((p) => pointInPolygon(q, p.ring));
    for (const [a, b] of folds) {
      const L = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L, o = Math.max(0.8, 1.2 * tOf(d, piece.panels[0].panelId));
      let bad = 0, who: [string, string] = ['', ''];
      const N = Math.max(4, Math.ceil(L));
      for (let k = 0; k < N; k++) {
        const s = (k + 0.5) / N, m = { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
        // a little off the fold, and close by it: a flap narrows from its fold, faster than a crease is offset on thick board
        let P: typeof parts = [], Q: typeof parts = [];
        if ([0.3, o].some((w) => {
          P = partAt({ x: m.x + nx * w, y: m.y + ny * w });
          Q = partAt({ x: m.x - nx * w, y: m.y - ny * w });
          return P.some((p) => Q.some((q) => (p.of === q.of && p.id !== q.id) || (p.id === p.of && q.id === q.of && joined.has(`${p.of}~${q.of}`))));
        })) continue;
        bad += L / N;
        who = [P[0]?.id ?? 'nothing', Q[0]?.id ?? 'nothing'];
      }
      if (bad > Math.max(4, 5 * tOf(d, piece.panels[0].panelId))) out.push({ kind: 'notAFold', a: who[0], b: who[1], mm: Math.round(bad * 10) / 10, at: [a, b] });
    }
  }
  return out;
}
