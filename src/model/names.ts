// Display names for panels. A panel the student has not renamed (its stored
// name is the automatic number) is named by its role: template roles
// (`t:wall0` …) or, for hand-built designs, how it was made (the floor panel,
// the wall grown from its front edge, a divider, a leaning panel). The model
// keeps the stored name; only the display changes, so switching language
// renames parts and old projects get role names too.
import type { Design, Panel } from './types';
import { defaultOffset } from './ops';
import { followChain, followLidOf, reachFor, sealFor } from './closures';
import { matOf } from './materials';
import { isCurveKey, isRectSketch, panelEdges, rectEdgeIndex, segLength } from './edges';
import type { MsgKey } from '../i18n';
import { frameNormal, toWorld } from './frame';
import { keyParts } from './polyhedron';
import type { V3 } from './types';

export type T = (key: MsgKey, vars?: Record<string, string | number>) => string;

const SIDE: MsgKey[] = ['part.front', 'part.right', 'part.back', 'part.left'];

export function isAutoName(name: string): boolean {
  return !name.trim() || /^\d+$/.test(name.trim());
}

function templateRole(t: T, id: string): string | null {
  const m = /^t:(lid)?(base|wall(\d)|divX(\d+)|divY(\d+)|side(\d+)|support(\d+)|lip)$/.exec(id);
  if (!m) return null;
  const lid = !!m[1];
  if (m[2] === 'base') return t(lid ? 'part.lidTop' : 'part.base');
  if (m[3] !== undefined) return t(lid ? 'part.lidWall' : 'part.wallSide', { side: t(SIDE[Number(m[3])]) });
  if (m[4] !== undefined) return t('part.divider', { n: m[4] });
  if (m[5] !== undefined) return t('part.crossDivider', { n: m[5] });
  if (m[6] !== undefined) return t('part.sideWall');
  if (m[7] !== undefined) return t('part.support', { n: m[7] });
  return t('part.lip');
}

/**
 * Display name of a panel edge: front/right/back/left on a rectangle sketch
 * (with the piece number when a cut split it), otherwise "edge n", counting
 * only edges long enough to grow from.
 */
export function edgeLabel(d: Design, panelId: string, key: string, t: T): string {
  const p = d.panels[panelId];
  if (p?.src && d.make) {
    const made = madeEdgeLabel(p, key, t);
    if (made) return made;
  }
  const m = /^(e[0-3])(?:#(\d+))?$/.exec(key);
  const i = m ? rectEdgeIndex(m[1]) : null;
  if (p && i !== null && isRectSketch(p)) {
    // a board lying flat with nothing under it (the Workshop brief, milestone 2): its edges are named for the walls they
    // grow, front, right, back and left (a base's "top edge" was its back)
    const flat = Math.abs(p.frame.u[1]) < 1e-6 && Math.abs(p.frame.v[1]) < 1e-6 && !Object.values(d.connections).some((c) => c.grown && c.b.panelId === panelId);
    const name = t((flat ? `edge.flat.${i}` : `edge.name.${i}`) as MsgKey);
    return m![2] !== undefined ? `${name} (${Number(m![2]) + 1})` : name;
  }
  const n = p ? panelEdges(p).filter((e) => segLength(e) >= 5).findIndex((e) => e.key === key) : -1;
  return t('edge.nameN', { n: n + 1 });
}

export function panelLabel(d: Design, id: string, t: T): string {
  const p = d.panels[id];
  if (!p) return '?';
  if (!isAutoName(p.name)) return p.name;
  const tr = templateRole(t, id);
  if (tr) return tr;
  // a board made from a shape's face (ONE_FRAME_PLAN.md U4): named by where it faces
  const made = p.src && d.make ? madeNames(d).get(id) : undefined;
  if (made) return made(t);
  const conns = Object.values(d.connections);
  // a box's lid (milestone 73): a cap is *Lid* with a *Lid rim*, a lid folded off a wall is *Lid* (they were *Panel 6*, *Wall 1*)
  const lid = lidRole(d, id, t);
  if (lid) return lid;
  // a divider (milestone 44): numbered among the dividers
  if (p.divider) return t('part.divider', { n: d.order.filter((x) => d.panels[x]?.divider).indexOf(id) + 1 });
  const parentC = conns.find((c) => c.grown && c.b.panelId === id);
  if (!parentC) {
    // every box's base is a *Base* (milestone 137: a second box's was "Panel 3"), numbered when there are several
    const bases = Object.values(d.trays ?? {}).filter((x) => !x.lidOf && d.panels[x.baseId]).map((x) => x.baseId);
    if (bases.includes(id)) return bases.length > 1 ? t('part.baseN', { n: bases.indexOf(id) + 1 }) : t('part.base');
    const roots = d.order.filter((x) => !d.panels[x]?.divider && !conns.some((c) => c.grown && c.b.panelId === x) && !bases.includes(x));
    // a model made from shapes: *Base* is the face it stands on, if any (milestone 137: a pyramid's net called a
    // side *Base* and its base *Panel 6*); the other faces are numbered
    if (d.make) {
      const floor = floorFace(d, roots);
      const rest = roots.filter((x) => x !== floor);
      return id === floor ? t('part.base') : t('part.panel', { n: rest.indexOf(id) + 1 });
    }
    return roots[0] === id && !bases.length ? t('part.base') : t('part.panel', { n: roots.indexOf(id) + 1 });
  }
  if (parentC.kind === 'lean') return t('part.leaning');
  const isDivider = (c: (typeof conns)[number]) => c.offset > defaultOffset(d, c.kind) + 1e-6;
  if (isDivider(parentC)) {
    const divs = d.order.filter((x) => conns.some((c) => c.grown && c.b.panelId === x && isDivider(c)));
    return t('part.divider', { n: divs.indexOf(id) + 1 });
  }
  const parentIsRoot = !conns.some((c) => c.grown && c.b.panelId === parentC.a.panelId);
  const side = parentIsRoot && isRectSketch(d.panels[parentC.a.panelId]) ? rectEdgeIndex(parentC.a.edge) : null;
  if (side !== null && Math.abs(parentC.angle - 90) < 1e-6) return t('part.wallSide', { side: t(SIDE[side]) });
  if (parentIsRoot && side === null && Math.abs(parentC.angle - 90) < 1e-6) {
    // counted among the straight edges: the facets of a rounded corner or a round base's arcs are not
    // walls (they made "Wall 24", "Wall 47" on a rounded tray)
    const n = ownEdgeIndex(d.panels[parentC.a.panelId], parentC.a.edge);
    if (n >= 0) return t('part.wallN', { n: n + 1 });
  }
  return t('part.panel', { n: d.order.indexOf(id) + 1 });
}

/** What a board is in its box, for its colour on the stage: its base, a lid (with its rim and lip), a lid's tuck, a divider, or the rest. */
export type PartRole = 'base' | 'lid' | 'tuck' | 'divider' | 'body';
const ROLE_KEY: T = (key) => key;
const roleCache = new WeakMap<Design, Map<string, PartRole>>();
/** Forget a design's roles: it was changed by other means (a fix worked out on a copy put in its place). */
export const forgetRoles = (d: Design) => void roleCache.delete(d);

/** Every board's role in a design (worked out once for each design). */
export function partRoles(d: Design): Map<string, PartRole> {
  let m = roleCache.get(d);
  if (m) return m;
  m = new Map();
  const conns = Object.values(d.connections);
  const bases = new Set(Object.values(d.trays ?? {}).filter((x) => !x.lidOf && d.panels[x.baseId]).map((x) => x.baseId));
  const isDivider = (c: (typeof conns)[number]) => c.offset > defaultOffset(d, c.kind) + 1e-6;
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    const tr = /^t:(lid)?(base|divX\d+|divY\d+)$/.exec(id);
    const lid = lidRole(d, id, ROLE_KEY);
    const parent = conns.find((c) => c.grown && c.b.panelId === id);
    m.set(
      id,
      // a shaped box's own boards (the mailer's lid and its tuck) by their template names
      id === 't:tuck'
        ? 'tuck'
        : (tr && tr[1]) || id === 't:lid' || (lid && lid !== 'part.hangTab')
        ? 'lid'
        : p.divider || (tr && tr[2] !== 'base') || (parent && isDivider(parent))
          ? 'divider'
          : bases.has(id) || id === 't:base'
            ? 'base'
            : 'body',
    );
  }
  roleCache.set(d, m);
  return m;
}

/**
 * An edge's place among the board's own straight edges, for *Wall 3*, *Lid rim 3*: the facets of a curve and the edges
 * of shapes added to the board's outline (`<shape>.<edge>`) are not counted (exploratory test report, finding 18: rims
 * numbered 1, 2, then 41–46).
 */
function ownEdgeIndex(p: Panel, key: string): number {
  return panelEdges(p).filter((e) => !isCurveKey(e.key) && !e.key.includes('.')).findIndex((e) => e.key === key);
}

/** A board's name as part of a box's lid, or null. */
function lidRole(d: Design, id: string, t: T): string | null {
  // a lid that follows the walls (5 December 2026): *Lid*, then *Lid 2*, *Lid 3* … along it, and its lip
  const fl = followLidOf(d, id);
  if (fl) {
    if (id === fl) return t('part.lid');
    if (id === d.panels[fl].followLid!.lip) return t(matOf(d, id).kind === 'plywood' ? 'part.lip' : 'part.lidFlap');
    return t('part.lidN', { n: followChain(d, fl).indexOf(id) + 1 });
  }
  // an integrated hinge's disc, turning in a side wall's knuckle
  const disc = d.panels[id]?.disc;
  if (disc) return t('part.hingeDisc', { side: t(disc.side === 'left' ? 'part.left' : 'part.right') });
  const trays = Object.values(d.trays ?? {});
  if (trays.some((x) => x.lidOf && x.baseId === id)) return t('part.lid');
  // a Flat lid (milestone 79)
  if (d.panels[id]?.lidOf) return t('part.lid');
  // a hanger carton's tab standing up off its back wall (after pacxio, `Tray.hanger`)
  if (trays.some((x) => x.hanger && x.top === 'tuck' && `${x.id}/hanger` === id)) return t('part.hangTab');
  const c = Object.values(d.connections).find((x) => x.grown && x.b.panelId === id);
  if (!c) return null;
  const tray = c.trayId ? d.trays?.[c.trayId] : undefined;
  if (tray?.lidOf) {
    // a cap's rim: by its side on a rectangle, else numbered
    const base = d.panels[tray.baseId];
    const side = base && isRectSketch(base) ? rectEdgeIndex(c.a.edge) : null;
    if (side !== null) return t('part.lidRimSide', { side: t(SIDE[side]) });
    const n = base ? ownEdgeIndex(base, c.a.edge) : -1;
    return t('part.lidRimN', { n: n + 1 });
  }
  // folded off a box wall's top edge, across the box: a lid (a tuck top, a living hinge, an arched lid)
  const wallC = Object.values(d.connections).find((x) => x.grown && x.b.panelId === c.a.panelId);
  const onWallTop = !!wallC?.trayId && c.a.edge.split('#')[0] === 'e2' && Math.abs(c.angle - 90) < 1e-6;
  if (onWallTop && (id.endsWith('/top') || sealFor(d, d.panels[id], c.a.panelId, c.id) || reachesAcross(d, id, c.a.panelId, c.id))) return t('part.lid');
  // an arched lid's front flap
  if (c.kind === 'fold' && lidRole(d, c.a.panelId, t) === t('part.lid') && !trays.some((x) => x.lidOf && x.baseId === c.a.panelId)) return t('part.lidFlap');
  return null;
}

/** An arched lid reaches the far wall at its depth (its flap goes down inside it). */
function reachesAcross(d: Design, id: string, parentId: string, cid: string): boolean {
  const r = reachFor(d, d.panels[id], parentId, cid);
  return !!r && Object.values(d.connections).some((x) => x.grown && x.kind === 'fold' && x.a.panelId === id);
}

/**
 * An issue's message variables with its boards named as the rest of the
 * editor names them. The checks store a board's own name, which for a board
 * the student never named is a bare number ("The bend between 3 and 4"):
 * each name is mapped back to the board the issue points at (its target, or
 * the pair of a joint message) and shown as its label ("Front wall").
 */
export function issueVars(d: Design, i: { key?: string; vars: Record<string, string | number>; target: { kind: 'panel' | 'detail' | 'shape' | 'slice' | 'none'; id: string }; pair?: [string, string] }, t: T): Record<string, string | number> {
  const v = { ...i.vars };
  const targetPanel = i.target.kind === 'panel' ? i.target.id : d.order.find((id) => d.panels[id]?.details.some((x) => x.id === i.target.id));
  const swap = (k: string, id: string | undefined) => {
    const p = id ? d.panels[id] : undefined;
    if (p && typeof v[k] === 'string' && (v[k] === p.name || v[k] === '?')) v[k] = panelLabel(d, id!, t);
  };
  if (i.pair) {
    swap('a', i.pair[0]);
    swap('b', i.pair[1]);
    // a bend's message: the board it bends (the target) and the one it bends off
    swap('other', i.pair[0] === targetPanel ? i.pair[1] : i.pair[0]);
  }
  swap('panel', targetPanel);
  // E2: the shapes a made model leaves faces of, by their names ("Torus 1")
  if ((i.key === 'val.uncovered' || i.key === 'val.uncovered1') && typeof v.shapes === 'string') v.shapes = v.shapes.split(',').filter(Boolean).map((id) => shapeName(d, id, t)).join(', ');
  // W3: the shape a waffle leaves out, by its name
  if (i.key === 'val.w.missed' && typeof v.shape === 'string') v.shape = shapeName(d, v.shape, t) || v.shape;
  return v;
}

/** "Box 2": a shape's name for the student (its own, else its kind and its number among shapes of that kind). */
export function shapeName(d: Design, id: string, t: T): string {
  const sc = d.sculpt;
  const s = sc?.shapes[id];
  if (!sc || !s) return '';
  if (s.name) return s.name;
  const n = Object.values(sc.shapes).filter((x) => x.kind === s.kind).map((x) => x.id).indexOf(id) + 1;
  return t('sculpt.named', { kind: t(`sculpt.kind.${s.kind}` as MsgKey), n });
}

/** The face a made model stands on: a level board whose middle is the lowest of all; null when none is (a diamond). */
function floorFace(d: Design, ids: string[]): string | null {
  const mid = (id: string) => {
    const p = d.panels[id];
    const f = p.frame;
    return [0, 1, 2].map((i) => f.o[i] + (f.u[i] * p.w) / 2 + (f.v[i] * p.h) / 2);
  };
  const level = (id: string) => {
    const f = d.panels[id].frame;
    const ny = f.u[2] * f.v[0] - f.u[0] * f.v[2];
    return Math.abs(ny) > 0.99;
  };
  const all = d.order.filter((id) => d.panels[id]).map((id) => mid(id)[1]);
  const low = Math.min(...all);
  const cand = ids.filter((id) => d.panels[id] && level(id) && mid(id)[1] < low + 1);
  return cand[0] ?? null;
}

// ---- Names of a model made from shapes (ONE_FRAME_PLAN.md U4) ----

type Named = (t: T) => string;
const madeCache = new WeakMap<Design, Map<string, Named>>();
/** Front, right, back, left: the outward directions of SIDE, in world x and z (front is +z). */
const AXES: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** A facet of a curve: a cylinder's or a sphere's, a rounded corner's, a curved sketch segment's. */
const FACET = /^(f\d|corner\d|seg:.*\/f\d|a-?\d)/;

/** A made board's face key, in parts: whether it is the lid's (a lid by a cut), and each (shape, role) it merges. */
function faceParts(face: string) {
  const lid = face.startsWith('lid/');
  const parts = keyParts(face.replace(/^lid\//, '').replace(/\*\d+$/, ''))
    .map((q) => {
      const hole = q.startsWith('hole:');
      const r = hole ? q.slice(5) : q;
      const i = r.indexOf(':');
      return { hole, shape: r.slice(0, i), role: r.slice(i + 1) };
    });
  return { lid, parts };
}

/** A made board's outward normal (its frame's normal points into the solid). */
const outward = (p: Panel): V3 => frameNormal(p.frame).map((x) => -x) as V3;

/** The side (0 front … 3 left) a horizontal direction points to, when it is within 8° of one; else -1. */
function sideOf(x: number, z: number): number {
  const l = Math.hypot(x, z);
  if (l < 1e-9) return -1;
  let best = -1, bd = Math.cos((8 * Math.PI) / 180);
  AXES.forEach(([ax, az], i) => {
    const dd = (x * ax + z * az) / l;
    if (dd >= bd) (bd = dd), (best = i);
  });
  return best;
}

/**
 * Every made board's name, worked out once for each design: *Top*, *Base*, *Front wall* …, *Roof, front slope*,
 * *Front slope*; the facets round a curve, and walls that face no side, *Side n of N* among their shape's, from the
 * front round to the right; a hole's walls *Hole, side n of N*; a lid by a cut's boards *Lid* and *Lid · Front wall*.
 * Merged faces are named by where they face. Two boards with one name are numbered.
 */
export function madeNames(d: Design): Map<string, Named> {
  let m = madeCache.get(d);
  if (m) return m;
  // a lid by a cut's lip strips (U3 item 5) are named after the wall each is glued inside
  const isLip = (id: string) => d.panels[id].src!.face.startsWith('lip/');
  const ids = d.order.filter((id) => d.panels[id]?.src && !isLip(id));
  // a face made a lid (U3) is grown off its hinge, its material lying either way: away from the model's middle
  const lids = new Set(Object.keys(d.make?.lids ?? {}));
  const mid = (p: Panel) => toWorld(p.frame, p.w / 2, p.h / 2, 0);
  const all = ids.map((id) => mid(d.panels[id]));
  const c = [0, 1, 2].map((i) => all.reduce((s, q) => s + q[i], 0) / Math.max(1, all.length)) as V3;
  const out = (p: Panel): V3 => {
    const n = outward(p);
    if (!lids.has(p.src!.face)) return n;
    const q = mid(p);
    return n[0] * (q[0] - c[0]) + n[1] * (q[1] - c[1]) + n[2] * (q[2] - c[2]) < 0 ? (n.map((x) => -x) as V3) : n;
  };
  m = faceNames(ids.map((id) => ({ id, face: d.panels[id].src!.face, n: out(d.panels[id]), ...(lids.has(d.panels[id].src!.face) ? { lid: true } : {}) })));
  const byFace = new Map(ids.map((id) => [d.panels[id].src!.face, id]));
  for (const id of d.order.filter((x) => d.panels[x]?.src && isLip(x))) {
    const wall = m.get(byFace.get(d.panels[id].src!.face.slice(4)) ?? '');
    m.set(id, (t) => t('part.lipOf', { part: wall ? wall(t) : '' }));
  }
  madeCache.set(d, m);
  return m;
}

/**
 * Names for faces of a made model or of the shapes' face graph (ONE_FRAME_PLAN.md U2: the sides left open, which have
 * no board), each by its face key and outward normal, as `madeNames` names boards.
 */
export function faceNames(items: { id: string; face: string; n: V3; /** a face made a lid (U3): a top is *Lid* */ lid?: boolean }[]): Map<string, Named> {
  const m = new Map<string, Named>();
  type Entry = { id: string; lid: boolean; n: V3; fixed?: { key: MsgKey; vars?: Record<string, string> }; family?: string; hole?: boolean };
  const entries: Entry[] = [];
  for (const { id, face, n, lid: made } of items) {
    const { lid: cut, parts } = faceParts(face);
    const lid = cut || !!made;
    const e: Entry = { id, lid, n };
    const shape = parts[0]?.shape ?? '';
    if (parts.every((x) => x.hole)) (e.family = `hole:${shape}`), (e.hole = true);
    else if (parts.every((x) => FACET.test(x.role))) e.family = `${lid ? 'lid/' : ''}${shape}`;
    else if (n[1] > 0.99) e.fixed = { key: lid ? 'part.lid' : 'part.top' };
    else if (n[1] < -0.99) e.fixed = { key: 'part.base' };
    else {
      const side = sideOf(n[0], n[2]);
      if (side < 0 || n[1] < -0.05) e.family = `${lid ? 'lid/' : ''}${shape}`;
      else if (Math.abs(n[1]) <= 0.05) e.fixed = { key: 'part.wallSide', vars: { side: SIDE[side] } };
      else e.fixed = { key: (parts.some((x) => x.role.startsWith('slope')) ? `part.roof.${side}` : `part.slope.${side}`) as MsgKey };
    }
    entries.push(e);
  }
  // families: numbered round the vertical axis from the front towards the right, then from the bottom up
  const fams = new Map<string, Entry[]>();
  for (const e of entries) if (e.family) fams.set(e.family, [...(fams.get(e.family) ?? []), e]);
  for (const list of fams.values()) {
    const az = (e: Entry) => {
      const a = Math.atan2(e.n[0], e.n[2]);
      return Math.abs(e.n[0]) + Math.abs(e.n[2]) < 1e-6 ? 0 : (a + 2 * Math.PI + 1e-6) % (2 * Math.PI);
    };
    list.sort((a, b) => az(a) - az(b) || a.n[1] - b.n[1]);
    list.forEach((e, i) => (e.fixed = { key: e.hole ? 'part.holeSide' : 'part.sideOf', vars: { n: String(i + 1), total: String(list.length) } }));
  }
  // one name twice: numbered in the boards' order
  const sig = (e: Entry) => `${e.lid}|${e.fixed!.key}|${JSON.stringify(e.fixed!.vars ?? {})}`;
  const count = new Map<string, number>();
  for (const e of entries) count.set(sig(e), (count.get(sig(e)) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const e of entries) {
    const s = sig(e);
    const k = (seen.get(s) ?? 0) + 1;
    seen.set(s, k);
    const { key, vars } = e.fixed!;
    const inLid = e.lid && key !== 'part.lid';
    const numbered = (count.get(s) ?? 0) > 1;
    m.set(e.id, (t) => {
      const v: Record<string, string> = { ...(vars ?? {}) };
      if (v.side) v.side = t(v.side as MsgKey);
      let name = t(key, v);
      if (inLid) name = t('part.lidPart', { part: name });
      return numbered ? t('part.numbered', { name, n: k }) : name;
    });
  }
  return m;
}

/**
 * A made board's edge named by where it lies (ONE_FRAME_PLAN.md U4): on a level board front, right, back or left; on
 * any other, top, bottom, left or right as seen from outside; numbered when two lie the same way. Null for a key the
 * board does not have.
 */
function madeEdgeLabel(p: Panel, key: string, t: T): string | null {
  const edges = panelEdges(p).filter((e) => segLength(e) >= 5 || e.key === key);
  if (!edges.some((e) => e.key === key)) return null;
  const pts = edges.flatMap((e) => [e.a, e.b]);
  const cx = (Math.min(...pts.map((q) => q.x)) + Math.max(...pts.map((q) => q.x))) / 2;
  const cy = (Math.min(...pts.map((q) => q.y)) + Math.max(...pts.map((q) => q.y))) / 2;
  const n = outward(p);
  const { u, v } = p.frame;
  const level = Math.abs(n[1]) > 0.99;
  const up: V3 = [-n[0] * n[1], 1 - n[1] * n[1], -n[2] * n[1]];
  const ul = Math.hypot(...up) || 1;
  const upN = up.map((x) => x / ul) as V3;
  const right: V3 = [upN[1] * n[2] - upN[2] * n[1], upN[2] * n[0] - upN[0] * n[2], upN[0] * n[1] - upN[1] * n[0]];
  const nameOf = (e: (typeof edges)[number]): string => {
    const dx = (e.a.x + e.b.x) / 2 - cx, dy = (e.a.y + e.b.y) / 2 - cy;
    const w: V3 = [u[0] * dx + v[0] * dy, u[1] * dx + v[1] * dy, u[2] * dx + v[2] * dy];
    if (level) {
      let best = 0, bd = -Infinity;
      AXES.forEach(([ax, az], i) => {
        const dd = w[0] * ax + w[2] * az;
        if (dd > bd) (bd = dd), (best = i);
      });
      return `edge.flat.${best}`;
    }
    const a = w[0] * upN[0] + w[1] * upN[1] + w[2] * upN[2];
    const b = w[0] * right[0] + w[1] * right[1] + w[2] * right[2];
    return `edge.name.${Math.abs(a) >= Math.abs(b) ? (a > 0 ? 2 : 0) : b > 0 ? 1 : 3}`;
  };
  const names = edges.map(nameOf);
  const i = edges.findIndex((e) => e.key === key);
  const name = t(names[i] as MsgKey);
  const same = names.filter((x) => x === names[i]).length;
  return same > 1 ? `${name} (${names.slice(0, i + 1).filter((x) => x === names[i]).length})` : name;
}
