// *Optimise* (OPTIMISE_PLAN.md §3): a second dieline for a card or corrugated design. The design is what the student
// built; the dieline worked out here is another way to cut the same thing, and only ever a result. Nothing here writes
// to the design it is given: a copy of it is folded another way, and what is cut is asked of `cutDesign`.
//
// The copy keeps every board, lid, divider, window and word because it *is* the design: only how each box's walls hang
// together changes. Two forms of that:
// - the strip (FEFCO 0200): the four walls in a row, one glue flap, and a bottom of four flaps. Only for a box on a
//   plain rectangle with nothing in or on its bottom, which is then flaps and no board;
// - the net: the bottom stays, some walls fold off their neighbours instead of off it, and only the corners and feet
//   the box needs to hold its shape are glued. For any outline.
// Then the copy is held against the design, board by board (`kept`), and to the app's own checks: what it cannot keep,
// or what would bring a warning the design has not, is not used.
import type { Connection, ConnectionKind, Design, Detail, DielineChoice, DielineForm, P2, Panel, Strength, Tray, V3 } from '../model/types';
import type { MsgKey } from '../i18n';
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping';
import { wallRing } from '../model/adoptBox';
import { boxSize, setBoxSize, type BoxDims } from '../model/boxSize';
import { dividersOn } from '../model/dividers';
import { findEdge, panelEdges } from '../model/edges';
import { foldIssues } from '../model/foldChecks';
import { matDir, toLocal, toWorld } from '../model/frame';
import { matOf, tOf } from '../model/materials';
import { autoConnect, setConnection, setTrayEnds, solve } from '../model/ops';
import { validate } from '../model/validate';
import { prepareExport } from '../export/prepare';
import { NOTE_KEYS } from '../easy/notes';
import { v3dot, v3len, v3sub } from '../geom/v3';
import { nest } from '../model/nest';
import { pack, pieceCopies, sheetCount } from '../model/pack';
import { joints } from '../model/split';
import { measure, type Measure } from './dielines';
import { gluedArea, grower, MORE_BOARD, wellGlued } from './stronger';

export type Optimised =
  | {
      ok: true;
      /** The form it has (the one asked for, or the other one where that cannot hold the design). */
      form: DielineForm;
      /** Why the form asked for is not the one it has. */
      instead?: MsgKey;
      /** What is cut: the design's own boards, by their own ids, folded another way. */
      design: Design;
      now: Measure;
      next: Measure;
      /** The bottoms that are flaps here: by each of their walls, the design's own bottom board. */
      bottoms: Map<string, string>;
      /** Joints the student chose that this form makes otherwise (a locked corner that became a fold). */
      changed: number;
      /** Dividers that stand in slots in the bottom here, and were glued to it. */
      slotted: number;
      /** Bottoms that stay one board and hang from one wall of a strip: taped to the others. */
      taped: number;
      /** Glued area (mm²): with what *Stronger* adds, and of the same dieline without it. */
      glued: { with: number; without: number };
      /** What *Stronger* added, of what was asked for. */
      strong: Strength[];
      /** Fewer flaps or parts than the design's own dieline, or its own with more glue: worth offering. */
      better: boolean;
    }
  | { ok: false; form: DielineForm; reason: MsgKey };

export const DIELINE_FORMS: DielineForm[] = ['strip', 'net'];

const nothing = (v: unknown) => v === undefined || v === null || v === false || v === 0 || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Object.keys(v as object).length);
const only = (x: object, known: Set<string>) => Object.entries(x).every(([k, v]) => known.has(k) || nothing(v));
/**
 * What may be on a joint or a tray whose way of holding together is changed: what says how it is cut and glued. Anything
 * else on it (a rounded fold, a crease of its own, a tear strip, something added to the app later) leaves that box as it is.
 */
const JOINT = new Set(['id', 'kind', 'a', 'b', 'grown', 'angle', 'dir', 'offset', 'fingers', 'tabs', 'flap', 'foldDir', 'pref', 'auto', 'geom', 'trayId', 'thin', 'flapOut', 'tabLen', 'lockDepth', 'hingeOf', 'cut', 'autoCut', 'split', 'seam', 'flapTaper', 'flapTaperB', 'flapInset', 'flapInsetB', 'why', 'picked', 'src']);
const TRAY = new Set(['id', 'baseId', 'height', 'wallKind', 'cornerKind', 'openEdges', 'top', 'topWall', 'hanger', 'tabLen', 'flat', 'fixes', 'fixPlan', 'pin', 'closeAt', 'seamRun', 'curveKind', 'insideCorners', 'outsideCorners', 'lidOf', 'lidAt']);
const ownChoice = (c: Connection) => !!c.picked && c.kind !== 'fold' && c.kind !== 'glue';

// ---- a box as a ring of walls ----

type Side = { edge: string; wall?: string; foot?: Connection; free: boolean; a: P2; b: P2; out: P2; h: number };
type Corner = { joint?: Connection; folds: boolean; holds: boolean; /** Turning inwards (an L's): its walls fold off each other only in a strip. */ inward: boolean };
type Ring = { sides: Side[]; corners: Corner[] };

const HOLDS = new Set<ConnectionKind>(['glue', 'lock', 'tabslot', 'finger', 'gusset', 'halflap', 'key']);

/** A tray's walls round its base, the corner after each, and which of them could be put together another way. */
function ringOf(d: Design, t: Tray): Ring | null {
  const base = d.panels[t.baseId];
  if (!base || !only(t, TRAY)) return null;
  const sides = panelEdges(base).map((e): Side => {
    const L = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) || 1;
    const s: Side = { edge: e.key, free: false, a: e.a, b: e.b, out: { x: (e.b.y - e.a.y) / L, y: -(e.b.x - e.a.x) / L }, h: 0 };
    const foot = Object.values(d.connections).find((c) => c.grown && c.trayId === t.id && c.a.panelId === base.id && (c.a.edge === e.key || findEdge(base, c.a.edge)?.key === e.key));
    const W = foot && d.panels[foot.b.panelId];
    if (!foot || !W) return s;
    return { ...s, wall: W.id, foot, h: W.h, free: only(foot, JOINT) && !ownChoice(foot) && foot.dir === 'up' };
  });
  const n = sides.length;
  const corners = sides.map((s, i): Corner => {
    const q = sides[(i + 1) % n];
    if (!s.wall || !q.wall) return { folds: false, holds: false, inward: false };
    const joint = Object.values(d.connections).find((c) => !c.grown && c.b.edge !== 'face' && ((c.a.panelId === s.wall && c.b.panelId === q.wall) || (c.b.panelId === s.wall && c.a.panelId === q.wall)));
    const turn = (s.b.x - s.a.x) * (q.b.y - q.a.y) - (s.b.y - s.a.y) * (q.b.x - q.a.x);
    return {
      joint,
      folds: !!joint && !joint.broken && joint.trayId === t.id && Math.abs(turn) > 1e-6 && only(joint, JOINT) && !ownChoice(joint),
      inward: turn < 0,
      holds: !!joint && !joint.broken && HOLDS.has(joint.kind),
    };
  });
  return { sides, corners };
}

// ---- the net: which walls fold off which ----

type NetPlan = { net: NonNullable<Tray['net']>; /** The bottom hangs from one side only: taped to the others. */ taped: boolean; glue: number; w: number; h: number; /** Longer than the sheet, even without its flaps. */ over?: boolean };

const gluedNow = (r: Ring) => r.corners.filter((c) => c.joint?.kind === 'glue').length + r.sides.filter((s) => s.foot?.kind === 'glue').length;

/**
 * Every way to put a box's walls in chains, each chain on the bottom by one wall, that takes fewer glue flaps than now.
 * `taped`: a strip, whose bottom may hang from one wall and be taped to the others.
 */
function netPlans(r: Ring, taped: boolean): NetPlan[] {
  const n = r.sides.length, now = gluedNow(r), at = (i: number) => ((i % n) + n) % n;
  const folds = (c: Corner) => c.folds && (taped || !c.inward);
  const mustCut = r.corners.flatMap((c, i) => (folds(c) ? [] : [i])), mayCut = r.corners.flatMap((c, i) => (folds(c) ? [i] : []));
  // a ring needs a cut somewhere; more than two that are not forced on it only add glue
  const sets: number[][] = [];
  // a strip that would stand open at a corner is none
  if (taped && mustCut.some((i) => r.sides[i].wall && r.sides[at(i + 1)].wall && !r.corners[i].holds)) return [];
  if (mustCut.length) sets.push(mustCut);
  for (const [k, i] of mayCut.entries()) {
    sets.push([...mustCut, i]);
    if (!taped) for (const j of mayCut.slice(k + 1)) sets.push([...mustCut, i, j]);
  }
  const out: NetPlan[] = [];
  const outline = r.sides.map((s) => s.a);
  for (const cuts of sets) {
    const cut = new Set(cuts), first = [...cut].sort((a, b) => a - b);
    const chains = first.map((c, k) => {
      const len = at(first[(k + 1) % first.length] - c) || n;
      return Array.from({ length: len }, (_, m) => at(c + 1 + m)).filter((i) => r.sides[i].wall);
    }).filter((c) => c.length);
    // the wall a chain hangs on the bottom by: any that may; on a box of many sides its middle one
    const heads = chains.map((c) => {
      const stuck = c.filter((i) => !r.sides[i].free);
      if (stuck.length > 1) return [];
      if (stuck.length) return stuck;
      return n > 6 && !taped ? [c[c.length >> 1]] : c;
    });
    if (heads.some((h) => !h.length)) continue;
    const pick = (k: number, on: number[]) => {
      if (k < chains.length) return heads[k].forEach((h) => pick(k + 1, [...on, h]));
      const hinge: Record<string, string> = {}, open: string[] = [];
      const joined = new Set(on), loose: number[] = [];
      let glue = cuts.filter((i) => r.corners[i].joint?.kind === 'glue').length;
      chains.forEach((c, m) => {
        const h = c.indexOf(on[m]);
        c.forEach((i, p) => {
          if (p === h) return;
          hinge[r.sides[i].edge] = r.sides[c[p < h ? p + 1 : p - 1]].wall!;
          // held at both its ends, or by its foot
          const ends = [at(i - 1), i].every((q) => (cut.has(q) ? r.corners[q].holds : true));
          if (ends) loose.push(i);
          else (joined.add(i), glue++);
        });
      });
      // the bottom is held on two sides that face each other, or it would hang from one
      const faces = (i: number, j: number) => r.sides[i].out.x * r.sides[j].out.x + r.sides[i].out.y * r.sides[j].out.y;
      const js = [...joined];
      const held = js.some((i) => js.some((j) => faces(i, j) < -0.45));
      if (!taped && !held) {
        const far = loose.map((i) => ({ i, f: Math.min(...js.map((j) => faces(i, j))) })).sort((x, y) => x.f - y.f)[0];
        if (!far || far.f > -0.45) return;
        (joined.add(far.i), glue++);
      }
      for (const i of loose) if (!joined.has(i)) open.push(r.sides[i].edge);
      if (!Object.keys(hinge).length || glue >= now) return;
      const size = flatSize(outline, r, chains, on);
      if (size) out.push({ net: { hinge, open }, taped: taped && !held, glue, ...size });
    };
    pick(0, []);
  }
  return out;
}

/** The flat net's size, its chains laid beside the bottom; null where they would lie on each other. */
function flatSize(outline: P2[], r: Ring, chains: number[][], on: number[]): { w: number; h: number } | null {
  const len = (i: number) => Math.hypot(r.sides[i].b.x - r.sides[i].a.x, r.sides[i].b.y - r.sides[i].a.y);
  const rects = chains.map((c, m) => {
    const s = r.sides[on[m]], L = len(on[m]), u = { x: (s.b.x - s.a.x) / L, y: (s.b.y - s.a.y) / L };
    const h = c.indexOf(on[m]);
    const back = c.slice(0, h).reduce((t, i) => t + len(i), 0), fore = c.slice(h + 1).reduce((t, i) => t + len(i), 0), H = Math.max(...c.map((i) => r.sides[i].h));
    const p = (x: number, y: number): P2 => ({ x: s.a.x + u.x * x + s.out.x * y, y: s.a.y + u.y * x + s.out.y * y });
    // a hair inside, so that sides that only touch do not count
    return [p(-back + 0.5, 0.5), p(L + fore - 0.5, 0.5), p(L + fore - 0.5, H), p(-back + 0.5, H)];
  });
  const ring = (ps: P2[]): Polygon => [ps.map((q): Pair => [q.x, q.y])];
  const all = [outline, ...rects];
  for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) if (polygonClipping.intersection(ring(all[i]), ring(all[j])).length) return null;
  const xs = all.flat().map((q) => q.x), ys = all.flat().map((q) => q.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** The sheet's long and short side, inside its margin. */
function room(d: Design, t: Tray) {
  const { sheetW, sheetH } = matOf(d, t.baseId);
  return { long: Math.max(sheetW, sheetH) - 2 * d.sheetMargin, short: Math.min(sheetW, sheetH) - 2 * d.sheetMargin };
}

/** The plans worth making, best first: fewest flaps, then one that fits the sheet, then the smallest. */
function ranked(d: Design, t: Tray, r: Ring, taped = false): NetPlan[] {
  const { long, short } = room(d, t);
  const plans = netPlans(r, taped).map((p) => ({ ...p, over: Math.max(p.w, p.h) > long || Math.min(p.w, p.h) > short }));
  return plans.sort((a, b) => a.glue - b.glue || +a.over - +b.over || a.w * a.h - b.w * b.h).slice(0, taped ? 10 : 5);
}

// ---- the strip ----

/** Why a box cannot be a strip on flaps, or null. */
function noStrip(d: Design, t: Tray, r: Ring): MsgKey | null {
  const base = d.panels[t.baseId];
  const s = base.sketch;
  const area = r.sides.reduce((a, x) => a + x.a.x * x.b.y - x.b.x * x.a.y, 0) / 2;
  if (r.sides.length !== 4 || r.sides.some((x) => !x.wall) || Math.abs(Math.abs(area) - base.w * base.h) > 0.01 * base.w * base.h || (s.kind === 'poly' && (s.round || s.pts.some((p) => p.curve)))) return 'opt.why.outline';
  // a lid's top is what is looked at: one board, not flaps
  if (t.lidOf) return 'opt.why.lid';
  if (dividersOn(d, base.id).length) return 'opt.why.dividers';
  if (base.details.length || !nothing(base.prints) || !nothing(base.lines) || !nothing(base.foldOvers) || !nothing(base.edgeFlaps)) return 'opt.why.bottom';
  const feet = new Set(r.sides.map((x) => x.foot!.id));
  if (Object.values(d.connections).some((c) => !feet.has(c.id) && (c.a.panelId === base.id || c.b.panelId === base.id)) || Object.values(d.panels).some((p) => p.place?.host === base.id)) return 'opt.why.bottom';
  if (r.sides.some((x) => !only(x.foot!, JOINT) || Math.abs(x.foot!.angle - 90) > 1e-6) || r.corners.some((c) => !c.joint || !only(c.joint, JOINT))) return 'opt.why.walls';
  return null;
}

// ---- holding the result against the design ----

const mine = (p: Panel) => p.details.filter((x) => !x.id.startsWith('mot:'));
/** A board but for its size, its place and what is worked out for it. */
const stays = (p: Panel) => {
  const { w: _w, h: _h, frame: _f, sketch: _s, details, ext: _e, reach: _r, customHeight: _c, ...rest } = p;
  return JSON.stringify([Object.entries(rest).filter(([, v]) => !nothing(v)).sort(([a], [b]) => (a < b ? -1 : 1)), details.filter((x) => !x.id.startsWith('mot:')).map(({ cx: _x, cy: _y, ...x }) => x)]);
};

/** A shape stays where it was in the box, though its wall is a board's thickness longer or shorter now. */
function shapesBack(d: Design, x: Design, flaps: Set<string>) {
  for (const id of d.order) {
    const P = d.panels[id], Q = x.panels[id];
    if (!Q || flaps.has(id)) continue;
    for (const s of mine(P)) {
      const y = Q.details.find((q: Detail) => q.id === s.id);
      if (!y) continue;
      const at = toLocal(Q.frame, toWorld(P.frame, s.cx, s.cy));
      if (Math.hypot(at.x - y.cx, at.y - y.cy) > 0.005) (y.cx = at.x), (y.cy = at.y);
    }
  }
}

const between = (d: Design, a: string, b: string) => Object.values(d.connections).some((c) => (c.a.panelId === a && c.b.panelId === b) || (c.a.panelId === b && c.b.panelId === a));

/** Is everything the design has in the copy too, where it was? (`flaps`: bottoms that are flaps now; `boxes`: trays put together another way.) */
function kept(d: Design, x: Design, flaps: Set<string>, boxes: Set<string>, slotted: Set<string>): boolean {
  if (d.order.length !== x.order.length || d.order.some((id) => !x.panels[id])) return false;
  for (const id of d.order) {
    const P = d.panels[id], Q = x.panels[id], t = tOf(d, id);
    if (stays(P) !== stays(Q)) return false;
    if (flaps.has(id)) continue;
    // the same face up, or a word would be cut in mirror writing; its middle to within the walls' thickness
    if (v3dot(matDir(P.frame), matDir(Q.frame)) < 0.9999 || v3dot(P.frame.u, Q.frame.u) < 0.9999 || v3dot(P.frame.v, Q.frame.v) < 0.9999) return false;
    const off: V3 = v3sub(toWorld(P.frame, P.w / 2, P.h / 2), toWorld(Q.frame, Q.w / 2, Q.h / 2));
    if (v3len(off) > 2 * t + 0.05 || Math.abs(P.w - Q.w) > 4 * t + 0.05 || Math.abs(P.h - Q.h) > 2 * t + 0.05) return false;
    if (mine(P).some((s) => { const y = Q.details.find((q) => q.id === s.id)!; return v3len(v3sub(toWorld(P.frame, s.cx, s.cy), toWorld(Q.frame, y.cx, y.cy))) > 0.05; })) return false;
  }
  for (const c of Object.values(d.connections)) {
    const y = x.connections[c.id];
    // (walls that only touched at an inside corner, and are joined there now)
    if (!y && c.kind === 'slide' && c.trayId && boxes.has(c.trayId) && between(x, c.a.panelId, c.b.panelId)) continue;
    if (!y) return false;
    if (c.trayId && boxes.has(c.trayId) ? !!y.broken && !c.broken : (!slotted.has(c.id) && y.kind !== c.kind) || !!y.broken !== !!c.broken) return false;
  }
  // nothing joined that was not (a strip's bottom is closed, with nothing cut or glued for it)
  if (Object.values(x.connections).some((c) => !d.connections[c.id] && c.kind !== 'closure' && c.kind !== 'butt' && !(c.trayId && boxes.has(c.trayId) && between(d, c.a.panelId, c.b.panelId)))) return false;
  for (const id of Object.keys(d.trays)) {
    const a = boxSize(d, id, 'inside'), b = boxSize(x, id, 'inside');
    if (!!a !== !!b || (a && b && (['w', 'd', 'h'] as (keyof BoxDims)[]).some((k) => Math.abs(a[k] - b[k]) > 0.1))) return false;
  }
  return true;
}

/** The app's checks on a design, each with how often it is said. */
function said(d: Design): Map<string, number> {
  const n = new Map<string, number>();
  for (const x of [...validate(d), ...foldIssues(d)]) if (!NOTE_KEYS.has(x.key)) n.set(x.key, (n.get(x.key) ?? 0) + 1);
  const errors = prepareExport(d, 'compensated').errors.length;
  if (errors) n.set('export', errors);
  return n;
}
const TOO_BIG = new Set(['val.tooBig', 'val.tooBigGrain', 'val.offSheet']);

// ---- working it out ----

type Work = { d: Design; now: Measure; was: Map<string, number>; x: Design; flaps: Set<string>; boxes: Set<string>; slotted: Set<string>; taped: Set<string> };

/** Try a change on the copy: kept where the result passes, else the copy is as it was and the reason is given. */
function attempt(w: Work, note: Partial<Record<'flaps' | 'boxes' | 'slotted', string>>, change: (x: Design) => void, holds: (x: Design) => boolean = () => true): MsgKey | null {
  const x: Design = structuredClone(w.x);
  const add = (s: Set<string>, id?: string) => (id ? new Set([...s, id]) : s);
  const flaps = add(w.flaps, note.flaps), boxes = add(w.boxes, note.boxes), slotted = add(w.slotted, note.slotted);
  change(x);
  shapesBack(w.d, x, flaps);
  solve(x);
  if (!kept(w.d, x, flaps, boxes, slotted)) return 'opt.why.shapes';
  if (!holds(x)) return 'opt.why.clash';
  if (measure(x).pieces > w.now.pieces) return 'opt.why.sheet';
  for (const [key, n] of said(x)) if (n > (w.was.get(key) ?? 0)) return TOO_BIG.has(key) ? 'opt.why.sheet' : 'opt.why.clash';
  Object.assign(w, { x, flaps, boxes, slotted });
  return null;
}

const FOLDED = new Set(['card', 'corrugated']);

function start(d: Design): Work {
  const x: Design = structuredClone(d);
  delete x.dieline;
  // (its own sizes are the design's: a size is applied to the design, and its dieline worked out from that; pieces
  // placed by hand on the sheet are the first dieline's own)
  delete x.sizes;
  x.placements = {};
  // walls raised one by one round a board are a box too
  for (const id of x.order) {
    if (Object.values(x.trays).some((t) => t.baseId === id)) continue;
    const r = wallRing(x, id);
    if (!r) continue;
    const tid = `opt:${id}`;
    x.trays[tid] = { id: tid, baseId: id, height: r.height, wallKind: r.wallKind, cornerKind: r.cornerKind, openEdges: [] };
    for (const c of [...r.wallConns, ...r.corners]) x.connections[c].trayId = tid;
  }
  solve(x);
  return { d: { ...d, trays: structuredClone(x.trays), connections: structuredClone(x.connections) }, now: measure(d), was: said(d), x, flaps: new Set(), boxes: new Set(), slotted: new Set(), taped: new Set() };
}

function work(d: Design, form: DielineForm, bottom: DielineChoice['bottom'], strong: Strength[]): Optimised {
  const no = (reason: MsgKey): Optimised => ({ ok: false, form, reason });
  if (!Object.values(d.trays).some((t) => d.panels[t.baseId] && FOLDED.has(matOf(d, t.baseId).kind)) && !FOLDED.has(d.material.kind)) return no('opt.why.material');
  const w = start(d);
  const boxes = Object.values(w.x.trays).filter((t) => w.x.panels[t.baseId] && FOLDED.has(matOf(w.x, t.baseId).kind));
  if (form === 'own') {
    const s = strengthen(w, strong, new Set());
    if (!s.strong.length || s.glued.with < 1.1 * gluedArea(d)) return no('opt.why.noRoom');
    return { ok: true, form, design: w.x, now: w.now, next: measure(w.x), bottoms: new Map(), changed: 0, slotted: 0, taped: 0, glued: { ...s.glued, without: gluedArea(d) }, strong: s.strong, better: true };
  }
  if (!boxes.length) return no('opt.why.notBox');
  if (boxes.every((t) => t.base === 'open')) return no('opt.why.already');
  let why: MsgKey | null = null, strips = 0;
  const bottoms = new Map<string, string>();
  for (const { id, base, baseId } of boxes) {
    if (base === 'open') continue;
    const ring = ringOf(w.x, w.x.trays[id]);
    if (!ring) {
      why ??= 'opt.why.walls';
      continue;
    }
    if (form === 'strip') {
      const size = boxSize(w.d, id, 'inside');
      const strip = (half?: number) => attempt(w, { flaps: baseId, boxes: id }, (x) => {
        delete x.trays[id].pin;
        setTrayEnds(x, id, { base: 'open', bottom: bottom === 'snap' ? 'snap' : 'rsc' });
        setBoxSize(x, id, size!, 'inside');
        // too long for the sheet: cut at a corner that folds, glued there too
        if (half === undefined) return;
        const start = ring.sides.findIndex((s) => !x.trays[id].fixPlan?.hinge?.[s.edge]);
        x.trays[id].net = { hinge: {}, open: [], cuts: [ring.sides[(Math.max(0, start) + half) % ring.sides.length].edge] };
        solve(x);
      });
      let bad = size ? noStrip(w.x, w.x.trays[id], ring) : 'opt.why.outline';
      const around = ring.sides.reduce((s, x) => s + Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y), 0), { long } = room(w.x, w.x.trays[id]);
      // (its walls alone are longer than the sheet, or than two)
      const whole = around <= long, halves = w.now.pieces > 1 && around <= 2 * long;
      if (!bad && !whole && !halves) bad = 'opt.why.sheet';
      if (!bad) for (const half of [...(whole ? [undefined] : []), ...(halves ? [2, 1, 3] : [])]) if ((bad = strip(half)) !== 'opt.why.sheet') break;
      if (!bad) {
        strips++;
        for (const s of ring.sides) bottoms.set(s.wall!, baseId);
        continue;
      }
      why ??= bad;
    }
    // the walls at a corner turning inwards only touch, one's end on the other's face: for a strip they reach on until
    // they meet, and fold there
    const meet = (x: Design) => {
      x.trays[id].insideCorners = 'finger';
      solve(x);
      autoConnect(x);
    };
    const net = (plans: NetPlan[], first?: (x: Design) => void): MsgKey | null => {
      let miss: MsgKey | null = null;
      const glue = joints(w.x) - gluedNow(ring);
      // first as planned; then also cut in two by the app where that is still an improvement
      const cutNow = Object.values(w.d.connections).some((c) => c.split);
      for (const [p, whole] of [...plans.map((p) => [p, true] as const), ...(cutNow ? plans : []).map((p) => [p, false] as const)]) {
        if (whole && p.over) {
          miss = 'opt.why.sheet';
          continue;
        }
        miss = attempt(w, { boxes: id }, (x) => {
          delete x.trays[id].pin;
          first?.(x);
          x.trays[id].net = p.net;
          solve(x);
        }, (x) => (!whole || joints(x) <= glue + p.glue) && wellGlued(x, Object.values(x.connections).filter((c) => c.trayId === id).map((c) => c.id)));
        if (miss) continue;
        if (p.taped) w.taped.add(baseId);
        break;
      }
      return miss;
    };
    // where flaps cannot be the bottom, it stays one board: the walls still in a row, the bottom off one of them
    if (form === 'strip' && !w.x.trays[id].lidOf) {
      const inward = ring.corners.some((c) => c.inward);
      const y = inward ? structuredClone(w.x) : w.x;
      if (inward) meet(y);
      const plans = ranked(y, y.trays[id], (inward && ringOf(y, y.trays[id])) || ring, true).filter((p) => p.taped);
      const bad = plans.length ? net(plans, inward ? meet : undefined) : null;
      if (plans.length && !bad) {
        strips++;
        continue;
      }
      // (what stood in the way of flaps under it does not matter any more: this is why it is no strip)
      why = bad ?? why;
    }
    const plans = ranked(w.x, w.x.trays[id], ring), miss = net(plans);
    if (form === 'net') why ??= !plans.length && gluedNow(ring) > 2 ? 'opt.why.walls' : miss;
  }
  if (form === 'strip' && !strips) return no(why ?? 'opt.why.already');
  // a divider's foot stands in slots in the bottom (its ends stay glued to the walls)
  for (const { baseId } of boxes)
    for (const id of w.flaps.has(baseId) ? [] : dividersOn(w.x, baseId)) {
      const foot = Object.values(w.x.connections).find((c) => c.kind === 'glue' && !c.picked && ((c.a.panelId === id && c.b.panelId === baseId) || (c.b.panelId === id && c.a.panelId === baseId)));
      if (foot) attempt(w, { slotted: foot.id }, (x) => (setConnection(x, foot.id, { kind: 'tabslot' }), void delete x.connections[foot.id].picked));
    }
  if (!w.boxes.size && !w.slotted.size) return no(why ?? 'opt.why.already');

  const { glued, strong: added } = strengthen(w, strong, bottom === 'snap' ? new Set() : new Set(boxes.filter((t) => w.flaps.has(t.baseId)).map((t) => t.id)));
  const { now, x } = w, next = measure(x);
  return {
    ok: true,
    form,
    design: x,
    now,
    next,
    bottoms,
    changed: Object.values(d.connections).filter((c) => ownChoice(c) && x.connections[c.id].kind !== c.kind).length,
    slotted: w.slotted.size,
    taped: w.taped.size,
    glued,
    strong: added,
    better: next.pieces <= now.pieces && next.glue <= now.glue && (next.pieces < now.pieces || next.glue < now.glue),
  };
}

/** Grow the copy's flaps: square ends always, and what *Stronger* asks for (`strips`: the boxes whose bottom is slotted flaps). */
function strengthen(w: Work, strong: Strength[], strips: Set<string>): { glued: { with: number; without: number }; strong: Strength[] } {
  const g = grower(w.x, (y) => kept(w.d, y, w.flaps, w.boxes, w.slotted) && [...said(y)].every(([key, n]) => n <= (w.was.get(key) ?? 0)));
  const most = g.board * (1 + MORE_BOARD), added: Strength[] = [];
  g.square();
  const without = g.area;
  if (strong.includes('overlap') && strips.size) {
    const lap = [...strips].filter((id) => g.step((y) => {
      const size = boxSize(w.d, id, 'inside');
      setTrayEnds(y, id, { bottom: 'overlap' });
      if (size) setBoxSize(y, id, size, 'inside');
      shapesBack(w.d, y, w.flaps);
    }, most) === 'ok');
    if (lap.length) added.push('overlap');
  }
  if (strong.includes('flaps') && g.longer(most).length) added.push('flaps');
  w.x = g.design;
  return { glued: { with: g.area, without }, strong: added };
}

/** Its pieces fitted into each other by their true shapes, where that takes fewer sheets (*Fit closer* does it for the original). */
function fitted(x: Design): Design['placements'] {
  const copies = pieceCopies(x);
  const boxes = copies.length > 1 && copies.length <= 40 ? sheetCount(pack(x, copies)) : 1;
  if (boxes < 2) return {};
  const shapes = nest(x, copies);
  return sheetCount(shapes) < boxes ? shapes : {};
}

// worked out once for each design and choice: designs are never changed in place once the store has them
const done = new WeakMap<Design, Map<string, Optimised>>();

/** The design's dieline in one form, or why it has none. The design is only read. */
export function dielineIn(d: Design, form: DielineForm, bottom?: DielineChoice['bottom'], strong: Strength[] = []): Optimised {
  const key = [form, form === 'strip' ? bottom : '', ...[...strong].sort()].join('/');
  const hit = done.get(d)?.get(key);
  if (hit) return hit;
  let out: Optimised;
  try {
    out = work(d, form, bottom, strong);
    if (out.ok) out.design.placements = fitted(out.design);
  } catch {
    out = { ok: false, form, reason: 'opt.why.clash' };
  }
  if (Object.isFrozen(d)) {
    if (!done.has(d)) done.set(d, new Map());
    done.get(d)!.set(key, out);
  }
  return out;
}

/** The design's optimised dieline: in the form that was chosen, or in the other while that one cannot hold the design. */
export function optimise(d: Design, choice: Pick<DielineChoice, 'form' | 'bottom' | 'strong'> = d.dieline ?? { form: 'strip' }): Optimised {
  const o = dielineIn(d, choice.form, choice.bottom, choice.strong);
  // (the design's own dieline with longer flaps has none to stand in for it but itself)
  if (o.ok || choice.form === 'own') return o;
  for (const f of DIELINE_FORMS) {
    if (f === choice.form) continue;
    const x = dielineIn(d, f, choice.bottom, choice.strong);
    if (x.ok) return { ...x, instead: o.reason };
    // the net is refused for the design's own sake, the strip only for not being one
    if (f === 'net') return x;
  }
  return o;
}

/** Every form worth having for a design, best first: fewest parts, then fewest glue flaps, then the least board. */
export function dielinesFor(d: Design, bottom?: DielineChoice['bottom'], strong: Strength[] = []): Extract<Optimised, { ok: true }>[] {
  return [...DIELINE_FORMS, ...(strong.length ? (['own'] as const) : [])]
    .map((f) => dielineIn(d, f, bottom, strong))
    .filter((o) => o.ok && o.better)
    .map((o) => o as Extract<Optimised, { ok: true }>)
    .sort((a, b) => a.next.pieces - b.next.pieces || a.next.glue - b.next.glue || a.next.board - b.next.board);
}

/**
 * What is cut for a design: its optimised dieline where that is chosen and can hold the design as it is now, else the
 * design itself. Every sheet, file, plan and count of pieces asks this.
 */
export function cutDesign(d: Design): Design {
  if (d.dieline?.use !== 'optimised') return d;
  const o = optimise(d);
  return o.ok ? o.design : d;
}

const plain = new WeakMap<Design, Design>();
/** The design with its dieline chosen as it is but for *Stronger*. */
export function plainDesign(d: Design): Design {
  const c = d.dieline;
  if (!c?.strong?.length) return d;
  const hit = plain.get(d);
  if (hit) return hit;
  const { strong: _s, ...rest } = c;
  const x = Object.freeze({ ...d, dieline: rest.form === 'own' ? undefined : rest }) as Design;
  plain.set(d, x);
  return x;
}

/** The optimised dieline is chosen but cannot be used for the design as it is now: why. */
export function dielineFallback(d: Design): MsgKey | null {
  if (d.dieline?.use !== 'optimised') return null;
  const o = optimise(d);
  return o.ok ? null : o.reason;
}
