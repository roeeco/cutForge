// Cartons (milestone 68, PACKAGING_PLAN.md §8.2, §8.3). A tray can be a tube:
// its base only places the walls (`Tray.base 'open'`, never cut), and the
// walls fold off each other in one strip, glued at one corner, the back left
// (the manufacturer's joint). Its ends close with a tuck lid folded off the
// back wall (a real panel the tray keeps, closed by milestone 67's closure),
// four seal flaps, or a snap-lock (1-2-3) bottom; the flaps are derived from
// the tray's choice on every solve, like a closure, as joints of their own.
import { crashDims, dustDepth, euroSlot, HANGER, overlapFlap, perfRuns, reducedFlap, SEAL, sideTuckDims, sealMajor, sealMinor, slottedFlap, slottedSlot, snapMajor, snapMinor, TEAR, tuckLength, tuckRadius } from './cartonRules';
import type { BoardLine, ConnGeom, Connection, Design, Detail, EndFlap, EndSpec, FlapEnd, Flap3d, P2, Panel, Tray, V3 } from './types';
import { findEdge, segLength } from './edges';
import { matDir, toLocal, toWorld } from './frame';
import { matOf, tOf } from './materials';
import { v3add, v3cross, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';
import { lidReach, reachFor } from './closures';
import { autoFlap, tubeSeam } from './seams';
import { linerRect, rollLidOver } from './foldover';
import { holeCuts } from './outline';
import { flattenContour } from '../geom/vec';
import { safeDifference } from '../geom/clip';
import type { Pair, Polygon } from 'polygon-clipping';

/** A tray's walls in its base's edge order, with the edge each stands on. */
export function trayRing(d: Design, t: Tray): { wall: string; edge: string }[] {
  const base = d.panels[t.baseId];
  if (!base) return [];
  const out: { wall: string; edge: string; at: number }[] = [];
  const keys = base.sketch.kind === 'poly' ? base.sketch.edgeIds : ['e0', 'e1', 'e2', 'e3'];
  for (const c of Object.values(d.connections)) {
    if (!c.grown || c.trayId !== t.id || c.a.panelId !== base.id || !d.panels[c.b.panelId]) continue;
    const k = findEdge(base, c.a.edge)?.key ?? c.a.edge;
    out.push({ wall: c.b.panelId, edge: k, at: keys.indexOf(k.replace(/#\d+$/, '')) });
  }
  return out.sort((a, b) => a.at - b.at).map(({ wall, edge }) => ({ wall, edge }));
}

/** Where a wall's edge is, in its base's coordinates: its middle. */
function edgeMid(base: Panel, key: string): P2 | null {
  const e = findEdge(base, key);
  return e ? { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 } : null;
}

/**
 * An open tray's strip (milestone 68): the walls fold off each other in the
 * base's order, from the wall after the glue seam; the seam is the corner
 * nearest the back left. Set as the tray's fold plan, so each wall's joint
 * with the next becomes a fold (`fixKind`) and the walls lie in one net.
 */
export function planOpenTrays(d: Design) {
  for (const t of Object.values(d.trays ?? {})) {
    if (t.base !== 'open') continue;
    // plywood does not fold (milestone 162): its open tray (a drawer's sleeve) is four boards of their own, fingered at the corners
    if (d.panels[t.baseId] && matOf(d, t.baseId).kind === 'plywood') {
      delete t.fixPlan;
      continue;
    }
    const base = d.panels[t.baseId];
    const ring = trayRing(d, t);
    if (!base || ring.length < 2) {
      delete t.fixPlan;
      continue;
    }
    // the glue seam: the corner (between wall i and wall i+1) nearest the back left
    let seam = 0, best = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const e = findEdge(base, ring[i].edge);
      if (!e) continue;
      const score = -e.b.x + e.b.y;
      if (score > best) (best = score), (seam = i);
    }
    const hinge: Record<string, string> = {};
    for (let k = 2; k <= ring.length; k++) {
      const cur = ring[(seam + k) % ring.length], prev = ring[(seam + k - 1) % ring.length];
      // (*Optimise*: a strip too long for the sheet starts a second piece here, glued like the seam)
      if (t.net?.cuts?.includes(cur.edge)) continue;
      hinge[cur.edge] = prev.wall;
    }
    t.fixPlan = { hinge };
  }
}

/** The tray's back wall (its edge's middle furthest back) and front wall (furthest forward). */
export function backAndFront(d: Design, t: Tray): { back?: { wall: string; edge: string }; front?: { wall: string; edge: string } } {
  const base = d.panels[t.baseId];
  const ring = trayRing(d, t);
  if (!base || !ring.length) return {};
  const y = (r: { edge: string }) => edgeMid(base, r.edge)?.y ?? 0;
  return { back: ring.reduce((a, b) => (y(b) > y(a) ? b : a)), front: ring.reduce((a, b) => (y(b) < y(a) ? b : a)) };
}

/** The lid a tray's tuck top keeps: its id, grown off the back wall's top edge (the front's, under a hanger). */
export const topLidId = (t: Tray) => `${t.id}/top`;

/** A hanger carton's header (`Tray.hanger`): its id, grown straight up off the back wall's top edge. */
export const hangerId = (t: Tray) => `${t.id}/hanger`;

/** A folded header's back plate (`Tray.hanger.folded`): its id, off the header's top, folded flat down behind it. */
export const hangerBackId = (t: Tray) => `${t.id}/hanger/back`;

/**
 * The wall a tray's tuck top folds off: the back, or the front when a header stands on the back; the other way round
 * when its top is turned front to back (`Tray.topWall`, STANDARD_LIBRARY_PLAN.md L5).
 */
export function tuckHinge(d: Design, t: Tray): { wall: string; edge: string } | undefined {
  const { back, front } = backAndFront(d, t);
  return (t.topWall === 'front') !== !!t.hanger ? front : back;
}

/** The wall a hanger carton's header stands on: the back, or the front when its top is turned (`Tray.topWall`). */
export function hangerWall(d: Design, t: Tray): { wall: string; edge: string } | undefined {
  const { back, front } = backAndFront(d, t);
  return t.topWall === 'front' ? front : back;
}

/**
 * Keep the tuck lid of every tray whose top is `tuck` (a real panel folded off
 * the back wall's top edge, at 90°, over the box), and none otherwise. Called
 * by `solve` with the trays' walls; its depth is fitted once frames are
 * placed (`fitTopLids`).
 */
export function reconcileTopLids(d: Design) {
  for (const t of Object.values(d.trays ?? {})) {
    const id = topLidId(t), cid = `${id}/c`;
    const back = tuckHinge(d, t);
    if (t.top !== 'tuck' || !back) {
      if (d.panels[id] && !d.panels[id].details.length) {
        delete d.panels[id];
        delete d.connections[cid];
        d.order = d.order.filter((x) => x !== id);
        delete d.pieces[id];
      }
      continue;
    }
    const W = d.panels[back.wall];
    if (!d.panels[id]) {
      d.panels[id] = { id, name: `${d.order.length + 1}`, w: W.w, h: 40, sketch: { kind: 'wall' }, frame: W.frame, details: [], ...(W.material ? { material: W.material } : {}) };
      d.order.push(id);
      d.pieces[id] = { quantity: 1 };
    }
    const cur = d.connections[cid];
    if (!cur || cur.a.panelId !== back.wall)
      d.connections[cid] = { id: cid, kind: 'fold', pref: 'fold', a: { panelId: back.wall, edge: 'e2' }, b: { panelId: id, edge: 'e0' }, grown: true, angle: 90, dir: 'up', offset: 0, fingers: null, tabs: null, flap: null, foldDir: 'valley' };
    // a lid that closes the roll-end way fits between the rolls (pacxio's fefco_0427); otherwise the whole edge
    const c = d.connections[cid];
    const span = rollLidSpan(d, id, W);
    if (!span) delete c.span;
    else if (!c.span || Math.abs(c.span[0] - span[0]) > 1e-6 || Math.abs(c.span[1] - span[1]) > 1e-6) c.span = span;
  }
}

/**
 * Where a roll-closing lid lies on its hinge wall's top edge (distances along the edge): between the two side walls'
 * rolls, its ends a dust flap's thickness and the clearance clear of their inner layers, so the dust flaps fold down
 * inside them. Null when the lid does not close that way (or the walls are not placed yet).
 */
export function rollLidSpan(d: Design, lidId: string, W: Panel): [number, number] | null {
  const L = d.panels[lidId];
  const e = findEdge(W, 'e2');
  if (!L || !e) return null;
  const sides = d.connections[`close:${lidId}`]?.covers?.slice(1) ?? [];
  if (sides.length !== 2 || sides.some((id) => !d.panels[id] || rollLidOver(d, d.panels[id]) !== lidId)) return null;
  const tL = tOf(d, lidId), clr = matOf(d, lidId).clearance;
  const dir = { x: e.b.x - e.a.x, y: e.b.y - e.a.y }, n = Math.hypot(dir.x, dir.y) || 1;
  const at = sides.map((id) => {
    const S = d.panels[id];
    const f = S.foldOvers!.find((x) => x.edge === 'e2' && x.depth === null)!;
    const lr = linerRect(d, S, f);
    if (!lr) return NaN;
    // the liner's inner face, then the dust flap and the clearance, as a point on the hinge wall's plane
    const z = lr.z0 + tOf(d, id) + tL + clr;
    const q = toLocal(W.frame, v3add(S.frame.o, v3mul(matDir(S.frame), z)));
    return ((q.x - e.a.x) * dir.x + (q.y - e.a.y) * dir.y) / n;
  });
  if (at.some((x) => !Number.isFinite(x))) return null;
  const s0 = Math.min(...at), s1 = Math.max(...at), len = segLength(e);
  return s0 > 0 && s1 < len && s1 - s0 > 20 ? [s0, s1] : null;
}

/** A header's outline: its top corners rounded (points along its top edge trace the arcs). */
function headerSketch(w: number, h: number): Panel['sketch'] {
  const r = Math.min(HANGER.r, w / 4, h / 4);
  if (r <= 0) return { kind: 'wall' };
  const steps = [22.5, 45, 67.5, 90];
  const near = steps.map((a, i) => ({ id: `hr${i}`, edge: 'e2' as const, t: (r - r * Math.cos((a * Math.PI) / 180)) / w, off: r * Math.sin((a * Math.PI) / 180) }));
  const far = steps.map((a, i) => ({ id: `hl${i}`, edge: 'e2' as const, t: 1 - (r - r * Math.cos((a * Math.PI) / 180)) / w, off: r * Math.sin((a * Math.PI) / 180) })).reverse();
  return { kind: 'wall', corners: { tl: { dx: 0, dy: -r }, tr: { dx: 0, dy: -r } }, inserts: [...near, ...far] };
}

/**
 * A hang hole as a detail: centred, `HANGER.top` below a board's top (`fromBottom`: above its bottom, the slot's rise
 * towards it; a folded header card's back half, its crease at its bottom); null when it does not fit inside its margin.
 */
export function hangHole(P: Panel, hole: 'euro' | 'round', fromBottom = false): Detail | null {
  const m = HANGER.margin;
  const at = (c: number) => (fromBottom ? P.h - c : c);
  if (hole === 'round') {
    const dd = HANGER.round;
    if (P.w < dd + 2 * m || P.h < HANGER.top + dd + m) return null;
    return { id: `${P.id}-hole`, shape: 'circle', op: 'cut', cx: P.w / 2, cy: at(P.h - HANGER.top - dd / 2), w: dd, h: dd };
  }
  const { h, rise } = HANGER.euro, w = Math.min(HANGER.euro.w, P.w - 2 * m - 2 * HANGER.r), tall = h + rise;
  // too narrow for a slot (its straight part gone): a round hole
  if (w <= h + 2 * rise) return hangHole(P, 'round', fromBottom);
  if (P.h < HANGER.top + tall + m) return null;
  const pts = euroSlot(w, h, rise).map((q) => ({ x: q.x / w, y: q.y / tall }));
  // turned over top to bottom (and its points reversed, to keep them counter-clockwise)
  const poly = fromBottom ? pts.map((q) => ({ x: q.x, y: -q.y })).reverse() : pts;
  return { id: `${P.id}-hole`, shape: 'polygon', op: 'cut', cx: P.w / 2, cy: at(P.h - HANGER.top - tall / 2), w, h: tall, path: { polys: [poly] } };
}

/**
 * Keep the header of every tray with a hanger and a tuck top (a panel folded straight up off the back wall's top edge,
 * its corners rounded, with its hang hole), and none otherwise. Called by `solve` after the tuck lids.
 */
export function reconcileHangers(d: Design) {
  for (const t of Object.values(d.trays ?? {})) {
    const id = hangerId(t), cid = `${id}/c`;
    const back = hangerWall(d, t);
    const drop = (x: string, xc: string) => {
      if (!d.panels[x]) return;
      delete d.panels[x];
      delete d.connections[xc];
      d.order = d.order.filter((y) => y !== x);
      delete d.pieces[x];
    };
    const bid = hangerBackId(t), bcid = `${bid}/c`;
    if (!t.hanger || t.top !== 'tuck' || !back) {
      drop(bid, bcid);
      drop(id, cid);
      continue;
    }
    // folded: the header's top is the fold, square; its rounded corners and the hole's second layer on the back plate
    const folded = !!t.hanger.folded;
    const sketchOf = (w: number, h: number) => (folded ? { kind: 'wall' as const } : headerSketch(w, h));
    const B = d.panels[back.wall];
    const h = Math.min(HANGER.max, Math.max(HANGER.min, t.hanger.h));
    // clear of the side walls' tops at the corners: in from each end by their thickness and 0.5
    const sides = trayRing(d, t).filter((r) => r.wall !== back.wall).map((r) => tOf(d, r.wall));
    const inset = Math.min(B.w / 4, Math.max(0, ...sides) + 0.5), w = B.w - 2 * inset;
    let P = d.panels[id];
    if (!P) {
      P = d.panels[id] = { id, name: `${d.order.length + 1}`, w, h, sketch: sketchOf(w, h), frame: B.frame, details: [], ...(B.material ? { material: B.material } : {}) };
      d.order.push(id);
      d.pieces[id] = { quantity: 1 };
    }
    if (Math.abs(P.w - w) > 1e-6 || P.h !== h || (P.sketch?.kind === 'wall' && !!P.sketch.inserts?.length) === folded) {
      P.w = w;
      P.h = h;
      P.sketch = sketchOf(w, h);
    }
    // its hang hole, kept as the tray says (moved back to its place when the header changes)
    const hole = t.hanger.hole === 'none' ? null : hangHole(P, t.hanger.hole);
    const i = P.details.findIndex((x) => x.id === `${id}-hole`);
    const cur = i >= 0 ? P.details[i] : null;
    if (!hole) {
      if (i >= 0) P.details.splice(i, 1);
    } else if (!cur || cur.shape !== hole.shape || Math.abs(cur.cy - hole.cy) > 1e-6 || Math.abs(cur.cx - hole.cx) > 1e-6 || cur.w !== hole.w) {
      if (i >= 0) P.details[i] = hole;
      else P.details.push(hole);
    }
    const c = d.connections[cid];
    const span: [number, number] = [inset, B.w - inset];
    if (!c || c.a.panelId !== back.wall)
      d.connections[cid] = { id: cid, kind: 'fold', pref: 'fold', a: { panelId: back.wall, edge: 'e2' }, b: { panelId: id, edge: 'e0' }, grown: true, angle: 180, dir: 'up', offset: 0, span, fingers: null, tabs: null, flap: null, foldDir: 'valley' };
    else if (!c.span || Math.abs(c.span[0] - span[0]) > 1e-6 || Math.abs(c.span[1] - span[1]) > 1e-6) c.span = span;
    if (!folded) {
      drop(bid, bcid);
      continue;
    }
    // short of the header's root, clear of the wall's top and the lid's crease there
    const hb = h - Math.max(2, 2 * tOf(d, back.wall));
    let Q = d.panels[bid];
    if (!Q) {
      Q = d.panels[bid] = { id: bid, name: `${d.order.length + 1}`, w, h: hb, sketch: headerSketch(w, hb), frame: P.frame, details: [], ...(B.material ? { material: B.material } : {}) };
      d.order.push(bid);
      d.pieces[bid] = { quantity: 1 };
    }
    if (Math.abs(Q.w - w) > 1e-6 || Q.h !== hb) {
      Q.w = w;
      Q.h = hb;
      Q.sketch = headerSketch(w, hb);
    }
    // the hole again, measured from the fold (its bottom here)
    const hole2 = t.hanger.hole === 'none' ? null : hangHole(Q, t.hanger.hole, true);
    const j = Q.details.findIndex((x) => x.id === `${bid}-hole`);
    if (!hole2) {
      if (j >= 0) Q.details.splice(j, 1);
    } else if (j < 0) Q.details.push(hole2);
    else if (Math.abs(Q.details[j].cy - hole2.cy) > 1e-6 || Math.abs(Q.details[j].cx - hole2.cx) > 1e-6 || Q.details[j].w !== hole2.w || Q.details[j].shape !== hole2.shape) Q.details[j] = hole2;
    const bc = d.connections[bcid];
    if (!bc)
      d.connections[bcid] = { id: bcid, kind: 'fold', pref: 'fold', a: { panelId: id, edge: 'e2' }, b: { panelId: bid, edge: 'e0' }, grown: true, angle: 0, dir: 'down', offset: 0, span: [0, w], fingers: null, tabs: null, flap: null, foldDir: 'valley' };
    else if (!bc.span || bc.span[0] !== 0 || Math.abs(bc.span[1] - w) > 1e-6) bc.span = [0, w];
  }
}

/** A tray's glue seam: the glue (or slit-lock) joint between two of its walls (the manufacturer's joint), if it has one. */
export function glueSeam(d: Design, t: Tray): Connection | undefined {
  const walls = new Set(trayRing(d, t).map((r) => r.wall));
  return Object.values(d.connections).find((c) => (c.kind === 'glue' || c.kind === 'lock') && walls.has(c.a.panelId) && walls.has(c.b.panelId));
}

/**
 * Where a tray's tear strip goes (`Tray.tear`, after pacxio): its two perforations' heights on the walls (their own
 * coordinates, from the bottom crease), its centre kept so both stay `TEAR.margin` clear of the glue flap's tapered
 * ends; null without one, or when the walls are too short for it.
 */
export function tearBand(d: Design, t: Tray): { lo: number; hi: number } | null {
  if (!t.tear || t.base !== 'open') return null;
  const ring = trayRing(d, t).filter((r) => d.panels[r.wall]);
  if (ring.length < 3) return null;
  const h = Math.min(...ring.map((r) => d.panels[r.wall].h));
  const seam = glueSeam(d, t);
  const m = seam ? matOf(d, seam.a.panelId) : null;
  // the flap's tapered end along the seam: a tube's side seam set in and bevelled (`tubeSeam`), else 45°
  const tube = seam ? tubeSeam(d, seam) : null;
  const flap = seam && m ? (seam.flap ?? d.joints?.[m.kind]?.flap ?? tube?.depth ?? autoFlap(m)) : 0;
  const end = (tube ? Math.min(tube.inset, h / 6) + Math.min(tube.taper(flap), h / 3) : Math.min(flap, h / 3)) + TEAR.margin;
  const half = Math.min(TEAR.max, Math.max(TEAR.min, t.tear.w)) / 2;
  if (end + half > h - end - half + 1e-9) return null;
  const y = Math.min(h - end - half, Math.max(end + half, t.tear.y ?? h / 2));
  return { lo: y - half, hi: y + half };
}

const TEAR_LINE = /^tear:/;

/** A perforation across a board at height `y`, from `x0` to `x1`: its whole cuts as one dashed line (pacxio's `_perf`). */
function tearPerf(id: string, x0: number, x1: number, y: number): BoardLine | null {
  const runs = perfRuns(Math.min(x0, x1), Math.max(x0, x1));
  if (!runs.length) return null;
  return { id, type: 'perf', dash: [TEAR.cut, TEAR.bridge], pts: [{ x: runs[0][0], y }, { x: runs[runs.length - 1][1], y }] };
}

/**
 * Keep every carton's tear strip (`Tray.tear`, pacxio's `_tear_strip`) on its walls: two perforations across each,
 * a bridge either side of every crease; on the front they start at a half-round pull tab cut 12 mm in from its left
 * edge (bowing towards it), where the strip ends. The glue flap's are its joint's (`connectionGeom`). Lines named
 * `tear:` are the model's; any other is the student's and kept.
 */
export function reconcileTearStrips(d: Design) {
  const want = new Map<string, BoardLine[]>();
  for (const t of Object.values(d.trays ?? {})) {
    const band = tearBand(d, t);
    if (!band) continue;
    const { front } = backAndFront(d, t);
    const base = d.panels[t.baseId];
    for (const r of trayRing(d, t)) {
      const W = d.panels[r.wall];
      if (!W) continue;
      const lines: BoardLine[] = [];
      let x0 = 0, x1 = W.w;
      if (r.wall === front?.wall && base) {
        // its left end, seen from outside: the one further left on the base (as the glue seam's "back left")
        const at = (x: number) => toLocal(base.frame, toWorld(W.frame, x, 0, 0)).x;
        const leftAt0 = at(0) <= at(W.w);
        const tab = leftAt0 ? Math.min(TEAR.tab, W.w / 2) : Math.max(W.w - TEAR.tab, W.w / 2);
        if (leftAt0) x0 = tab;
        else x1 = tab;
        // a half-round cut from one line to the other, bowing towards the left end (a bulge of 1: half a circle, counter-clockwise)
        const [p, q] = leftAt0 ? [band.hi, band.lo] : [band.lo, band.hi];
        lines.push({ id: 'tear:tab', type: 'cut', pts: [{ x: tab, y: p, bulge: 1 }, { x: tab, y: q }] });
      }
      for (const [id, y] of [['tear:hi', band.hi], ['tear:lo', band.lo]] as const) {
        const ln = tearPerf(id, x0, x1, y);
        if (ln) lines.push(ln);
      }
      want.set(W.id, lines);
    }
  }
  for (const P of Object.values(d.panels)) {
    const mine = want.get(P.id) ?? [];
    const cur = (P.lines ?? []).filter((l) => TEAR_LINE.test(l.id));
    if (!mine.length && !cur.length) continue;
    if (JSON.stringify(cur) === JSON.stringify(mine)) continue;
    const rest = (P.lines ?? []).filter((l) => !TEAR_LINE.test(l.id));
    const all = [...rest, ...mine];
    if (all.length) P.lines = all;
    else delete P.lines;
  }
}

/**
 * A tray's tuck lid reaches the front wall's inside face (once frames are placed); one that closes with a front lock or
 * a tear-off seal (pacxio's mailers), past its outside face (`lidReach`), resting on the front: the front a board lower
 * than the other walls (pacxio's `hf = hr − t`; its height is the tray's again at every solve).
 */
export function fitTopLids(d: Design) {
  for (const t of Object.values(d.trays ?? {})) {
    if (t.top !== 'tuck') continue;
    const L = d.panels[topLidId(t)];
    const c = d.connections[`${topLidId(t)}/c`];
    if (!L || !c) continue;
    const r = reachFor(d, L, c.a.panelId, c.id);
    if (!r) continue;
    const tL = tOf(d, L.id);
    // a plywood lid (a living hinge) lies on its walls (the owner, 6 December 2026, after boxes.py's flex boxes): it
    // reaches the front's outside face, and the front and the side walls under it are a board lower than the hinge
    // wall, so no wall's top runs into it; tabs on the side walls' tops close it into slots in it (`restTabs`)
    const rests = restsOnWalls(d, t);
    L.h = Math.max(5, rests ? r.yOut : lidReach(d, L.id, r));
    const F = d.panels[r.front];
    if (F && !F.customHeight && L.h > r.yIn + 1e-6 && (rests || L.h > r.yOut + 1e-6)) F.h = Math.max(5, F.h - tL);
    if (rests)
      for (const s of r.sides) {
        const S = d.panels[s.panelId];
        if (S && !S.customHeight) S.h = Math.max(5, S.h - tL);
      }
  }
}

/** Does a tray's tuck lid lie on its walls (a rigid board: plywood), rather than fold in between them (card, corrugated)? */
export function restsOnWalls(d: Design, t: Tray): boolean {
  return t.top === 'tuck' && !!d.panels[topLidId(t)] && matOf(d, topLidId(t)).kind === 'plywood';
}

// ---------------------------------------------------------------------------
// End flaps

/**
 * Whether the crash-lock (auto) bottom of milestone C3 is offered to students. Held back while the owner's patent
 * question was open (SENTENCE_STYLES_PLAN.md §0); the owner released it on 6 December 2026 (STANDARD_LIBRARY_PLAN.md
 * §8, question 3), so the sentence's word, its two styles (ECMA A60.20.00.01, FEFCO 0711) and the tray card's option are
 * offered. Off, only those are hidden: the engine builds it either way.
 */
export const CRASH_LOCK_OFFERED = true;

export const endId = (t: Tray, end: 'top' | 'bottom') => `end:${t.id}:${end}`;

const F = (kind: EndFlap['kind'], gap?: number): EndFlap => (gap === undefined ? { kind } : { kind, gap });
const all = (f: EndFlap): EndSpec => ({ front: f, back: f, left: f, right: f });

/**
 * The named end styles as lists of flaps by wall (milestone 149): each draws exactly what its style drew before.
 * `tuck` folds off the front (a reverse tuck), `tuckBack` off the back (a straight tuck). `full` (FEFCO 0203) is the
 * first style that is only a list; `overlap` (FEFCO 0202, after pacxio) has the outer flaps overlapping by 20 mm.
 */
export const END_STYLES: Record<'seal' | 'rsc' | 'overlap' | 'full' | 'snap' | 'snapBack' | 'crash' | 'tuck' | 'tuckBack' | FlapEnd, EndSpec> = {
  seal: all(F('half')),
  rsc: all(F('rsc')),
  overlap: all(F('overlap')),
  full: all(F('full')),
  snap: { back: F('lock'), left: F('hook'), right: F('hook'), front: F('tongue') },
  // L5: the snap-lock turned front to back, its tongue on the back (ECMA's 55 on 01)
  snapBack: { front: F('lock'), left: F('hook'), right: F('hook'), back: F('tongue') },
  crash: { back: F('crash'), front: F('crash'), left: F('half', 1), right: F('half', 1) },
  tuck: { front: F('tuck'), back: F('none'), left: F('dust'), right: F('dust') },
  tuckBack: { back: F('tuck'), front: F('none'), left: F('dust'), right: F('dust') },
  // L6 (pacxio's `full_long` and `reduced`): ECMA 10, the long flaps right across over slotted side flaps, and 11, one
  // flap right across glued over reduced ones; the front's outside, or the back's (`outside`)
  fullLong: { front: F('full'), back: F('full'), left: F('rsc'), right: F('rsc') },
  fullLongBack: { front: F('full'), back: F('full'), left: F('rsc'), right: F('rsc'), outside: 'back' },
  reduced: { front: F('full'), back: F('reduced'), left: F('reduced'), right: F('reduced') },
  reducedBack: { back: F('full'), front: F('reduced'), left: F('reduced'), right: F('reduced'), outside: 'back' },
  // ECMA 40 (pacxio's side tuck): the lid off the front (or the back), its wings in the side walls, the inner flap under it
  sideTuck: { front: F('sideTuck'), back: F('inner'), left: F('none'), right: F('none') },
  sideTuckBack: { back: F('sideTuck'), front: F('inner'), left: F('none'), right: F('none'), outside: 'back' },
};

/** The ends glued shut (ECMA 11, pacxio's `GLUED_KINDS`): glue on the flaps under the one that reaches right across. */
const GLUED_ENDS = new Set(['reduced', 'reducedBack']);

/** An end's flaps: the tray's own list, else its named style's; null when the end is not closed by flaps. */
export function endSpec(t: Tray, end: 'top' | 'bottom'): EndSpec | null {
  const own = t.ends?.[end];
  if (own) return own;
  if (end === 'top') return t.top && t.top !== 'tuck' ? END_STYLES[t.top] : null;
  return t.base === 'open' && t.bottom ? END_STYLES[t.bottom] : null;
}

/** The named style an end's flaps are, when they are one. */
export function endStyleOf(spec: EndSpec): keyof typeof END_STYLES | null {
  const same = (a: EndFlap, b: EndFlap) => a.kind === b.kind && (a.gap ?? null) === (b.gap ?? null);
  for (const [k, v] of Object.entries(END_STYLES)) if ((['front', 'back', 'left', 'right'] as const).every((r) => same(v[r], spec[r])) && (v.outside ?? null) === (spec.outside ?? null)) return k as keyof typeof END_STYLES;
  return null;
}

/** The ends of each tray that close with flaps (seal ends, snap-lock and reverse-tuck bottoms, and any end given flaps wall by wall). */
export function wantedEnds(d: Design): { id: string; tray: Tray; end: 'top' | 'bottom' }[] {
  const out: { id: string; tray: Tray; end: 'top' | 'bottom' }[] = [];
  for (const t of Object.values(d.trays ?? {})) {
    if (trayRing(d, t).length !== 4) continue;
    // a tuck top is a lid of its own (reconcileTopLids); its flaps are the closure's
    if (t.top !== 'tuck' && endSpec(t, 'top')) out.push({ id: endId(t, 'top'), tray: t, end: 'top' });
    if (t.base === 'open' && endSpec(t, 'bottom')) out.push({ id: endId(t, 'bottom'), tray: t, end: 'bottom' });
  }
  return out;
}

/** Keep a closure joint for every flapped end, and none elsewhere (with the lids' closures, `reconcileClosures`). */
export function reconcileEnds(d: Design) {
  const want = wantedEnds(d);
  const ids = new Set(want.map((w) => w.id));
  for (const c of Object.values(d.connections)) if (c.id.startsWith('end:') && !ids.has(c.id)) delete d.connections[c.id];
  for (const w of want) {
    const ring = trayRing(d, w.tray);
    const a = ring[0].wall, b = ring[2].wall;
    const ex = d.connections[w.id];
    if (ex && ex.a.panelId === a && ex.b.panelId === b) continue;
    d.connections[w.id] = { id: w.id, kind: 'closure', a: { panelId: a, edge: w.end === 'top' ? 'e2' : 'e0' }, b: { panelId: b, edge: 'face' }, grown: false, angle: 90, dir: 'up', offset: 0, fingers: null, tabs: null, flap: null, foldDir: 'valley', auto: true, covers: [] };
  }
}

/** What is cut in a base board by its own shapes, as rings. */
const baseWindows = (base: Panel): P2[][] => holeCuts(base).flatMap((h) => h.contours.map((c) => flattenContour(c, 0.2)));

/** A folded flap less the windows in it, as simple outlines (one inside it is reached by a slit), for the pictures. */
function pierced(poly: P2[], windows: P2[][]): P2[][] {
  if (!windows.length) return [poly];
  const ring = (ps: P2[]): Polygon => [ps.map((q): Pair => [q.x, q.y])];
  const left = safeDifference([ring(poly)], windows.map(ring));
  if (!left.length) return [poly];
  return left.map((pg) => {
    let out = pg[0].slice(0, -1).map(([x, y]) => ({ x, y }));
    for (const h of pg.slice(1)) {
      const hole = h.slice(0, -1).map(([x, y]) => ({ x, y }));
      let best = { i: 0, j: 0, r: Infinity };
      out.forEach((p, i) => hole.forEach((q, j) => { const r = Math.hypot(p.x - q.x, p.y - q.y); if (r < best.r) best = { i, j, r }; }));
      out = [...out.slice(0, best.i + 1), ...hole.slice(best.j), ...hole.slice(0, best.j + 1), ...out.slice(best.i)];
    }
    return out;
  });
}

const empty = (): ConnGeom => ({ edges: [], holes: [], adds: [], scores: [], flaps3d: [] });

/**
 * An end flap's hinge (milestone 148): its wall's end edge, in the wall's coordinates, ordered so that turning the
 * folded flap back by its 90° about it (as `flapMatrix` does with the fold slider, or a picture's pose) lays it in
 * line with its wall, past the edge (`out`: 1 past the top, -1 past the bottom).
 */
export function endHinge(P: Panel, e: { a: P2; b: P2 }, out: number, foldedWorld: V3[], t: number, outDir?: V3): Pick<Flap3d, 'owner' | 'hinge' | 'angle'> {
  const h0: V3 = [e.a.x, e.a.y, t / 2], h1: V3 = [e.b.x, e.b.y, t / 2];
  if (!foldedWorld.length) return {};
  const W0 = toWorld(P.frame, ...h0), W1 = toWorld(P.frame, ...h1);
  const k = v3norm(v3sub(W1, W0));
  const mid: V3 = [(W0[0] + W1[0]) / 2, (W0[1] + W1[1]) / 2, (W0[2] + W1[2]) / 2];
  const c: V3 = [0, 1, 2].map((i) => foldedWorld.reduce((s, q) => s + q[i], 0) / foldedWorld.length) as V3;
  const r = v3sub(c, mid);
  // turned by -90° about k: r' = -(k × r) + k (k · r)
  const kr = v3dot(k, r);
  const turned = v3add(v3mul(v3cross(k, r), -1), v3mul(k, kr));
  // (`outDir`: past an edge that is not a top or a bottom, the direction in world, e.g. past a lid's end)
  const outW = outDir ?? v3mul(P.frame.v, out);
  return { owner: P.id, angle: 90, hinge: v3dot(turned, outW) >= 0 ? [h0, h1] : [h1, h0] };
}

/**
 * The flaps of a tray's end, on its four walls' top (e2) or bottom (e0)
 * edges, in each wall's coordinates, folded in across the end in 3D (drawn on
 * the base's plane, or at the walls' tops, one layer above the other):
 *   seal   pacxio's sealed end (`SEAL`): the front and back flaps overlap by
 *          10 in the middle, glued there; the side flaps under them reach
 *          half the depth, or half the width less 1;
 *   snap   a snap-lock (1-2-3) bottom: the back flap with a notch, the side
 *          flaps slanted and barbed at the notched flap's end, the front flap
 *          narrowing to a tongue that locks under the back flap (pacxio's
 *          proportions, `cartonRules.ts`). Starting proportions: cut and try
 *          them on the material before a run;
 *   tuck   a reverse tuck bottom: the front wall's flap the whole depth with a
 *          lip, dust flaps on the sides.
 */
export function endGeom(d: Design, c: Connection): ConnGeom | null {
  const w = wantedEnds(d).find((x) => x.id === c.id);
  if (!w) return null;
  const t = w.tray, base = d.panels[t.baseId];
  const { back, front } = backAndFront(d, t);
  if (!base || !back || !front) return null;
  const ring = trayRing(d, t);
  const sides = ring.filter((r) => r.wall !== back.wall && r.wall !== front.wall);
  const B = d.panels[back.wall], F = d.panels[front.wall];
  if (!B || !F || sides.length !== 2) return null;
  const top = w.end === 'top';
  const spec = endSpec(t, w.end);
  if (!spec) return null;
  const g = empty();
  const m = matOf(d, B.id), tW = m.thickness;
  // the box's inside: width (along the front) and depth (front to back)
  const width = F.w, depth = Math.abs(v3dot(v3sub(B.frame.o, F.frame.o), matDir(F.frame))) - tW;
  const mb = matDir(base.frame);
  // how high the end is, along the base's normal (its plane, or the walls' tops)
  const endZ = top ? Math.max(...ring.map((r) => v3dot(v3sub(toWorld(d.panels[r.wall].frame, 0, d.panels[r.wall].h, 0), base.frame.o), mb))) : 0;
  let layer = 0;
  // a bottom that carries what the base has cut in it: the front and back flaps where the base lies, the sides' under
  // them, so that what stands in it stands on one level floor
  const through = !top && !!t.net?.through, windows = through ? baseWindows(base) : [];
  // (a snap-lock's notched flap is folded first and lies inside, where the base does; the others go under it)
  const snapped = [spec.back.kind, spec.front.kind].includes('lock');
  /**
   * A flap out from a wall's end edge: `shape` in (x along the edge, out from it) coordinates.
   * `fold3d`: the part of it folded flat across the end in 3D (default: all of it).
   */
  const flap = (P: Panel, shape: P2[], fold3d: P2[] = shape) => {
    const e = findEdge(P, top ? 'e2' : 'e0');
    if (!e) return;
    const L = segLength(e);
    const sx = (e.b.x - e.a.x) / L, sy = (e.b.y - e.a.y) / L;
    // outward from the wall: up past its top, down past its bottom
    const out = top ? 1 : -1;
    const at = (q: P2): P2 => ({ x: e.a.x + sx * q.x, y: e.a.y + sy * q.x + out * q.y });
    const poly = shape.map(at);
    g.adds.push({ panelId: P.id, poly });
    // Score only the foldable root interval where the flap actually meets the edge (y <= 0),
    // clipped to [0, L], so inset flaps never score along exposed cut shoulders.
    const rootXs: number[] = [];
    const nS = shape.length;
    for (let i = 0; i < nS; i++) {
      const p0 = shape[i], p1 = shape[(i + 1) % nS];
      if (p0.y <= 1e-6) rootXs.push(p0.x);
      if ((p0.y < -1e-6 && p1.y > 1e-6) || (p0.y > 1e-6 && p1.y < -1e-6)) {
        const u = (0 - p0.y) / (p1.y - p0.y);
        rootXs.push(p0.x + (p1.x - p0.x) * u);
      }
    }
    const rMin = rootXs.length ? Math.max(0, Math.min(...rootXs)) : 0;
    const rMax = rootXs.length ? Math.min(L, Math.max(...rootXs)) : L;
    if (rMax - rMin > 1e-4) g.scores.push({ panelId: P.id, a: at({ x: rMin, y: 0 }), b: at({ x: rMax, y: 0 }) });
    // folded in across the end: from the edge, along the wall's material direction (into the box)
    const mP = matDir(P.frame);
    const folded = fold3d.map((q) => {
      const p = at({ x: q.x, y: 0 });
      const wpt = toWorld(P.frame, p.x, p.y, tOf(d, P.id) / 2);
      return toLocal(base.frame, [wpt[0] + mP[0] * q.y, wpt[1] + mP[1] * q.y, wpt[2] + mP[2] * q.y]);
    });
    const sideFlap = P !== B && P !== F;
    const z = endZ + (top ? -tW * (layer + 1) : tW * (!through ? layer : snapped ? -layer : sideFlap ? -1 : 0));
    if (through) (g.floor ??= []).push({ panelId: P.id, base: base.id, poly, on: folded });
    for (const poly of pierced(folded, windows)) g.flaps3d.push({ panelId: base.id, poly, z0: z, z1: z + tW, ...endHinge(P, e, out, fold3d.length ? folded.map((q) => toWorld(base.frame, q.x, q.y, z)) : [], tOf(d, P.id)), endOf: top ? 'top' : 'bottom' });
    layer++;
  };
  const along = (P: Panel) => segLength(findEdge(P, top ? 'e2' : 'e0')!);
  const rect = (L: number, from: number, to: number, h: number, taper = 0): P2[] => [
    { x: from, y: -0.01 },
    { x: L - to, y: -0.01 },
    { x: L - to - taper, y: h },
    { x: from + taper, y: h },
  ];
  // the sides by where they are seen from the front (left: towards the front wall's start), in the ring's order
  const fMid = toWorld(F.frame, F.w / 2, 0, 0);
  const roleOf = (wall: string): 'left' | 'right' => (v3dot(v3sub(toWorld(d.panels[wall].frame, d.panels[wall].w / 2, 0, 0), fMid), F.frame.u) < 0 ? 'left' : 'right');
  const walls: Record<'front' | 'back' | 'left' | 'right', Panel> = { front: F, back: B, left: d.panels[sides[0].wall], right: d.panels[sides[1].wall] };
  const sideRoles = sides.map((r) => roleOf(r.wall));
  if (sideRoles[0] === sideRoles[1]) (sideRoles[0] = 'left'), (sideRoles[1] = 'right');
  sides.forEach((r, i) => (walls[sideRoles[i]] = d.panels[r.wall]));
  // the order they fold (and are cut): a snap-lock's back first, under its sides; otherwise the sides first, under the back and front
  // (L5: the tongue on the back, ECMA's 55 on 01, has the front's flap notched, first)
  // (L6: the back's flap outside, ECMA's 10 and 11 on 01, folds last)
  const order: ('front' | 'back' | 'left' | 'right')[] = spec.back.kind === 'lock' ? ['back', ...sideRoles, 'front'] : spec.front.kind === 'lock' ? ['front', ...sideRoles, 'back'] : spec.outside === 'back' ? [...sideRoles, 'front', 'back'] : [...sideRoles, 'back', 'front'];
  const isSide = (r: string) => r === 'left' || r === 'right';
  // a snap-lock's notched flap: the back's, unless the front has it (chosen wall by wall)
  const notchedWall = spec.front.kind === 'lock' && spec.back.kind !== 'lock' ? F : B;
  /** A point given along a wall's end edge and out from it, in the wall's coordinates. */
  const onEdge = (P: Panel) => {
    const e = findEdge(P, top ? 'e2' : 'e0');
    if (!e) return null;
    const L = segLength(e), sx = (e.b.x - e.a.x) / L, sy = (e.b.y - e.a.y) / L, out = top ? 1 : -1;
    return (q: P2): P2 => ({ x: e.a.x + sx * q.x, y: e.a.y + sy * q.x + out * q.y });
  };
  type Crash = NonNullable<ReturnType<typeof crashDims>>;
  /**
   * A crash-lock's major flap (pacxio's `CrashBottom`, `crashDims`): the tooth at full depth on the half away from the
   * glue web, a 45° shoulder down to the step, then half the side deep to the 45° crease from the corner at its end
   * (x = L); the web beyond the crease is cut clear of the corner and folds back onto the side flap, glued there. In 3D
   * the flap folds across the end without its web (which lies on the side flap).
   */
  const crashMajor = (P: Panel, c: Crash) => {
    const L = along(P), xm = L / 2, { major: D, half: R, step: s, corner: k, clear: q } = c;
    const p5 = { x: L - R, y: R }, p9 = { x: L - k, y: k };
    const web = [p5, { x: L - 2 * R + D, y: D }, { x: L - q, y: D }, { x: L - q, y: 2 * k - q }, p9];
    const head = [{ x: c.relief, y: -0.01 }, { x: c.inset, y: D }, { x: xm - (D - R - s), y: D }, { x: xm, y: R + s }, { x: xm, y: R }];
    const tail = [{ x: L, y: -0.01 }];
    const one = (pts: P2[]) => pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 1e-6);
    flap(P, one([...head, ...web, ...tail]), one([...head, p5, p9, ...tail]));
    const at = onEdge(P);
    if (!at) return;
    g.scores.push({ panelId: P.id, a: at(p9), b: at(p5) });
    (g.glueAt ??= []).push({ panelId: P.id, at: at({ x: web.reduce((a, p) => a + p.x, 0) / web.length, y: web.reduce((a, p) => a + p.y, 0) / web.length }) });
  };
  /** A crash-lock's side flap: half the side deep, its edge beside a major's glue web slanting in (`taper` per depth), the other at 45°. */
  const crashMinor = (P: Panel, c: Crash, webAtStart: boolean) => {
    const L = along(P), a = tW + 0.5, R = c.half;
    const shape = [{ x: a, y: -0.01 }, { x: L - a, y: -0.01 }, { x: L - a - R, y: R }, { x: a + R * c.taper, y: R }];
    flap(P, webAtStart ? shape : shape.map((q) => ({ x: L - q.x, y: q.y })).reverse());
  };
  if (spec.back.kind === 'crash' && spec.front.kind === 'crash' && spec.left.kind === 'half' && spec.right.kind === 'half') {
    // a crash-lock bottom: its majors off the longer pair of walls, reaching across the shorter way (pacxio asks L ≥ W)
    const Lw = walls.left, Rw = walls.right;
    const across = Math.abs(v3dot(v3sub(Lw.frame.o, Rw.frame.o), matDir(Lw.frame))) - tW;
    const swap = depth > across + 1e-6 && along(Lw) > along(F) + 1e-6;
    const majors = swap ? [Lw, Rw] : [B, F], minors = swap ? [B, F] : [Lw, Rw];
    const c = crashDims(m.kind, swap ? across : depth, along(majors[0]), along(minors[0]), tW);
    if (c) {
      // the webs at the majors' ends (x = L); a side flap slants in at the end beside one
      const webs = majors.map((P) => { const e = findEdge(P, top ? 'e2' : 'e0')!; return toWorld(P.frame, e.b.x, e.b.y, 0); });
      for (const P of minors) {
        const e = findEdge(P, top ? 'e2' : 'e0');
        if (!e) continue;
        const near = (q: P2) => Math.min(...webs.map((w) => Math.hypot(...v3sub(toWorld(P.frame, q.x, q.y, 0), w))));
        crashMinor(P, c, near(e.a) <= near(e.b));
      }
      for (const P of majors) crashMajor(P, c);
      return g;
    }
  }
  // the named sealed end: pacxio's proportions (`SEAL`); flaps given wall by wall as `half` keep their own
  const sealed = endStyleOf(spec) === 'seal';
  for (const role of order) {
    const f = spec[role], P = walls[role];
    if (!P || f.kind === 'none') continue;
    const L = along(P), side = isSide(role);
    // how far across the end a flap from this wall can reach: the width for a side, the depth for the front or back
    const span = side ? width : depth;
    if (f.kind === 'half' && sealed) {
      const r = SEAL.relief, h = side ? sealMinor(width - 2 * tW, depth) : sealMajor(depth);
      flap(P, side ? rect(L, tW + r, tW + r, h) : rect(L, r, r, h));
      // the glue band on the inner of the two that overlap (the back's, folded first), 1 in from its edge
      const at = role === 'back' ? onEdge(P) : null;
      if (at) (g.glueAt ??= []).push({ panelId: P.id, at: at({ x: L / 2, y: h - r - SEAL.band / 2 }) });
    } else if (f.kind === 'half') flap(P, side ? rect(L, tW + 0.5, tW + 0.5, Math.max(8, width / 2 - tW - (f.gap ?? 2)), 3) : rect(L, 0.5, 0.5, Math.max(8, depth / 2 - 0.5)));
    else if (f.kind === 'rsc') {
      // a regular slotted container (FEFCO 0201, C2): every flap half the box's smaller side deep, straight slots between them;
      // the long sides' flaps meet in the middle, the short sides' leave a gap. pacxio's sizes (`cartonRules.ts`): the
      // flap half the smaller side + t/2 − 1, the slot max(3, 2t) (the side flap's end set back by all of it but the
      // 0.5 the front's is)
      const h = slottedFlap(Math.min(width, depth), tW), inset = slottedSlot(tW) - 0.5;
      flap(P, side ? rect(L, inset, inset, h) : rect(L, 0.5, 0.5, h));
    } else if (f.kind === 'overlap') {
      // an overlap slotted container (FEFCO 0202, after pacxio): slotted flaps all the same depth, the outer pair overlapping
      // by 20 mm across the smaller side
      const h = overlapFlap(Math.min(width, depth), tW), inset = slottedSlot(tW) - 0.5;
      flap(P, side ? rect(L, inset, inset, h) : rect(L, 0.5, 0.5, h));
    } else if (f.kind === 'full') {
      // full overlap (FEFCO 0203, milestone 149): right across the end, the flaps lying one over another
      flap(P, side ? rect(L, tW + 0.5, tW + 0.5, Math.max(8, span - 2 * tW - 1), 3) : rect(L, 0.5, 0.5, Math.max(8, span - 0.5)));
    } else if (f.kind === 'reduced') {
      // ECMA 11 (L6): 0.4 of the depth; the side flaps slotted as a slotted container's and no deeper than that
      const r = reducedFlap(depth), inset = slottedSlot(tW) - 0.5;
      flap(P, side ? rect(L, inset, inset, Math.min(r, slottedFlap(Math.min(width, depth), tW))) : rect(L, 0.5, 0.5, r));
      // glued: the flap right across is glued down onto it (a spot on each, the middle of its free half)
      if (GLUED_ENDS.has(endStyleOf(spec) ?? '')) {
        const at = onEdge(P);
        if (at) (g.glueAt ??= []).push({ panelId: P.id, at: at({ x: L / 2, y: (side ? Math.min(r, slottedFlap(Math.min(width, depth), tW)) : r) / 2 }) });
      }
    } else if (f.kind === 'inner') {
      // ECMA 40's inner flap (L6): set in, tapered, under the side tuck's lid
      const st = sideTuckDims(L, depth, P.h, tW);
      flap(P, rect(L, st.inset, st.inset, st.len, st.taper));
    } else if (f.kind === 'sideTuck') {
      // ECMA 40's lid (L6): across the depth, a wing at each end beyond the wall's, standing clear of the side walls' top
      // edges by the clearance (pacxio slits the wing's root there); the wings fold down inside the side walls
      const st = sideTuckDims(L, depth, P.h, tW), { clear: c, wing: w, len, radius: r } = st;
      const arc = (cx: number, cy: number, a0: number): P2[] => [0.25, 0.5, 0.75].map((k) => ({ x: cx + r * Math.cos(((a0 + 90 * k) * Math.PI) / 180), y: cy + r * Math.sin(((a0 + 90 * k) * Math.PI) / 180) }));
      const shape: P2[] = [
        { x: 0, y: -0.01 }, { x: L, y: -0.01 },
        // the wing beyond the end at x = L
        { x: L, y: c }, { x: L + w, y: c }, { x: L + w, y: len - r }, ...arc(L + w - r, len - r, 0), { x: L + w - r, y: len }, { x: L, y: len },
        { x: L, y: depth }, { x: 0, y: depth },
        // and the one beyond x = 0
        { x: 0, y: len }, { x: -w + r, y: len }, ...arc(-w + r, len - r, 90), { x: -w, y: len - r }, { x: -w, y: c }, { x: 0, y: c },
      ];
      flap(P, shape, rect(L, 0, 0, depth));
      const at = onEdge(P);
      if (!at) continue;
      // the wings' creases, along the lid's ends
      for (const x of [0, L]) g.scores.push({ panelId: P.id, a: at({ x, y: c }), b: at({ x, y: len }) });
      // in 3D each wing stands down (up, at a bottom) inside the side wall at its end
      const e = findEdge(P, top ? 'e2' : 'e0');
      if (!e) continue;
      const mP = matDir(P.frame), down = v3mul(P.frame.v, top ? -1 : 1);
      for (const x of [0, L]) {
        const root = toWorld(P.frame, at({ x, y: 0 }).x, at({ x, y: 0 }).y, 0);
        const Q = [walls.left, walls.right].sort((a, b) => Math.hypot(...v3sub(toWorld(a.frame, a.w / 2, a.h / 2, 0), root)) - Math.hypot(...v3sub(toWorld(b.frame, b.w / 2, b.h / 2, 0), root)))[0];
        const pt = (y: number, u: number) => toLocal(Q.frame, v3add(v3add(root, v3mul(mP, y)), v3mul(down, u)));
        g.flaps3d.push({ panelId: Q.id, poly: [pt(c, 0), pt(len, 0), pt(len, w), pt(c, w)], z0: tW, z1: 2 * tW, owner: P.id });
      }
    } else if (f.kind === 'dust') flap(P, side ? rect(L, tW + 1, tW + 1, dustDepth(width, depth), 4) : rect(L, 0.5, 0.5, dustDepth(depth, width), 4));
    else if (f.kind === 'lock') {
      // 1: the back flap, three quarters of the depth (pacxio's, `cartonRules.ts`), notched in the middle of its free edge
      const s = snapMajor(side ? depth : width, span, tW), r0 = side ? tW + s.relief : s.relief, m = L / 2, nw = s.notchW / 2;
      flap(P, [{ x: r0, y: -0.01 }, { x: L - r0, y: -0.01 }, { x: L - r0, y: s.major }, { x: m + nw, y: s.major }, { x: m + nw, y: s.major - s.notchD }, { x: m - nw, y: s.major - s.notchD }, { x: m - nw, y: s.major }, { x: r0, y: s.major }]);
    } else if (f.kind === 'hook') {
      // 2 and 3: the side flaps, half the depth; the edge beside the notched flap slants in and turns back in a barb
      const N = notchedWall;
      const notchedAtEnd = Math.abs(v3dot(v3sub(toWorld(P.frame, L, 0, 0), N.frame.o), matDir(N.frame))) < Math.abs(v3dot(v3sub(toWorld(P.frame, 0, 0, 0), N.frame.o), matDir(N.frame)));
      const s = snapMinor(side ? depth : width, span), r0 = 0.5 * tW + 0.5;
      const a = (side ? tW : 0) + 0.5, b = L - (side ? tW : 0) - r0;
      // drawn with the notched flap's end at x = 0
      const shape: P2[] = [{ x: a, y: -0.01 }, { x: b, y: -0.01 }, { x: b, y: s.minor }, { x: Math.min(a + s.slant - s.barb, b - 1), y: s.minor }, { x: Math.min(a + s.slant, b - 0.5), y: s.slantAt }];
      flap(P, notchedAtEnd ? shape.map((q) => ({ x: L - q.x, y: q.y })).reverse() : shape);
    } else if (f.kind === 'tongue') {
      // 4: the front flap, three quarters of the depth, narrowing from its crease corners to a tongue with round corners
      // that locks under the back flap
      const s = snapMajor(side ? depth : width, span, tW), r0 = side ? tW + s.relief : s.relief, m = L / 2, hw = s.tongueW / 2, h = s.major, tl = s.tongueLen;
      const corner = (cx: number, from: number): P2[] => [0.25, 0.5, 0.75].map((k) => ({ x: cx + s.tongueR * Math.cos(((from + 90 * k) * Math.PI) / 180), y: h - s.tongueR + s.tongueR * Math.sin(((from + 90 * k) * Math.PI) / 180) }));
      flap(P, [
        { x: r0, y: -0.01 },
        { x: L - r0, y: -0.01 },
        { x: m + hw, y: h - tl },
        { x: m + hw, y: h - s.tongueR },
        ...corner(m + hw - s.tongueR, 0),
        { x: m + hw - s.tongueR, y: h },
        { x: m - hw + s.tongueR, y: h },
        ...corner(m - hw + s.tongueR, 90),
        { x: m - hw, y: h - s.tongueR },
        { x: m - hw, y: h - tl },
      ]);
    } else if (f.kind === 'crash') {
      // a crash-lock (auto) bottom: pacxio's major flap where the box takes it (`crashMajor`); else (too small, or on the
      // shorter walls) milestone C3's: half the depth deep, a 45° crease from its hinge corner to the middle that cuts off
      // a glue triangle (at diagonally opposite corners); glued in the flat at the triangles, it locks itself when the
      // carton is squared up
      const c = crashDims(m.kind, span, L, along(side ? F : walls.left), tW);
      if (c) {
        crashMajor(P, c);
        continue;
      }
      const h = Math.max(8, depth / 2 - 0.5);
      g.glueAt ??= [];
      const corner = L - 0.5, leg = Math.min(h, corner - 0.5);
      flap(P, rect(L, 0.5, 0.5, h));
      const e = findEdge(P, 'e0');
      if (!e) continue;
      const sx = (e.b.x - e.a.x) / segLength(e), sy = (e.b.y - e.a.y) / segLength(e);
      const at = (q: P2): P2 => ({ x: e.a.x + sx * q.x, y: e.a.y + sy * q.x - q.y });
      g.scores.push({ panelId: P.id, a: at({ x: corner, y: 0 }), b: at({ x: corner - leg, y: leg }) });
      g.glueAt.push({ panelId: P.id, at: at({ x: corner - leg / 3, y: (2 * leg) / 3 }) });
    } else if (f.kind === 'tuck') {
      // a tuck reaches across the end with a lip that turns up inside the wall opposite: a reverse tuck off the front, a
      // straight tuck (C2) off the back
      const Q = role === 'front' ? B : role === 'back' ? F : walls[role === 'left' ? 'right' : 'left'];
      const reach = side ? width : depth;
      // pacxio's tuck (`cartonRules.ts`): 0.2 of the reach + 6, 10–25, at most half the wall's height
      const lip = tuckLength(reach, P.h), r = tuckRadius(lip);
      const lipShape: P2[] = [{ x: L - tW - 0.5, y: reach }, { x: L - tW - 0.5, y: reach + lip - r }, { x: L - tW - 0.5 - r, y: reach + lip }, { x: tW + 0.5 + r, y: reach + lip }, { x: tW + 0.5, y: reach + lip - r }, { x: tW + 0.5, y: reach }];
      // in 3D the flap folds flat across the end and its lip turns up inside the opposite wall
      // (folded flat with the flap it ran on out past the opposite wall)
      flap(P, [{ x: 0.5, y: -0.01 }, { x: L - 0.5, y: -0.01 }, { x: L - 0.5, y: reach }, ...lipShape, { x: 0.5, y: reach }], [{ x: 0.5, y: -0.01 }, { x: L - 0.5, y: -0.01 }, { x: L - 0.5, y: reach }, { x: 0.5, y: reach }]);
      const eE = findEdge(P, top ? 'e2' : 'e0');
      if (eE && !top) {
        const LE = segLength(eE), sx = (eE.b.x - eE.a.x) / LE, sy = (eE.b.y - eE.a.y) / LE;
        const mE = matDir(P.frame), upQ = Q.frame.v;
        const lipOnQ = lipShape.map((q) => {
          // across the end to the opposite wall's inside, then up it
          const wv = toWorld(P.frame, eE.a.x + sx * q.x, eE.a.y + sy * q.x, 0);
          const up = q.y - reach;
          return toLocal(Q.frame, [wv[0] + mE[0] * reach + upQ[0] * up, wv[1] + mE[1] * reach + upQ[1] * up, wv[2] + mE[2] * reach + upQ[2] * up]);
        });
        g.flaps3d.push({ panelId: Q.id, poly: lipOnQ, z0: tW, z1: 2 * tW, owner: P.id });
      }
      if (eE) {
        const LE = segLength(eE), sx = (eE.b.x - eE.a.x) / LE, sy = (eE.b.y - eE.a.y) / LE;
        const out = top ? 1 : -1;
        const p2 = (x: number, y: number) => ({ x: eE.a.x + sx * x, y: eE.a.y + sy * x + out * y });
        g.scores.push({ panelId: P.id, a: p2(tW + 0.5, reach), b: p2(L - tW - 0.5, reach) });
      }
    }
  }
  return g;
}
