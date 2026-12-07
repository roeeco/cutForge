// Fold-over (double-wall) reinforcement, an edge feature of a wall
// (CORRUGATED_JOINTS.md §3, polygons-and-corrugated-agent-prompt.md §6.2).
//
// Beyond the wall's free edge, in the wall's own flat coordinates:
//   rim strip   2t + fa (+ the pocket), with a score half a thickness in from each of its edges
//   liner       h − t (down to the base, or to the wall's own glue flap lying on it) or `depth` (a partial hem,
//               ≤ 0.45h), shortened at each end where a neighbouring wall meets it: its thickness, and behind it its
//               own liner (and pocket) where it has one; at an end where this wall folds a corner flap onto the
//               neighbour, that flap's thickness too
//   lock tabs   trapezoids (sides tapered by 18% of the width) at the liner's
//               end, through slots in the base, scored at their root
// Folded, the rim makes the top of the wall and the liner lies on its inner
// face; the tabs pass through the base and fold under. The flat net needs no
// change: the extra material is drawn in the wall's own coordinates.
//
// The owner, 5 December 2026: "adding a double fold is an amazing feature but its current implementation ignores glue
// flaps and dividers". The corner flaps its neighbours fold onto a wall's inner face go in a pocket between the wall
// and its liner (as a double-walled tray's are tucked in: the liner holds them), a pocket as deep as the thickest of
// them, so the rim is that much wider. A board standing on the wall's face where the liner covers it (a divider's end)
// meets the liner: its joint goes through both layers and the pocket (seams.ts, `linerCover`), and its slots go on
// through the liner (`linerHoles`).
import type { ClosureStyle, ConnGeom, Connection, Design, FoldOver, P2, Panel } from './types';
import { edgeNeighbours, FACE, findEdge, segDir, segInward, segLength, type EdgeSeg } from './edges';
import { edgeLength, edgeWorld, matDir, toLocal, toWorld } from './frame';
import { matOf, minWeb, tOf } from './materials';
import { inwardWorld, offsetConvex } from './seams';
import { holeCuts } from './outline';
import { flattenContour } from '../geom/vec';
import { v3add, v3dot, v3mul, v3sub } from '../geom/v3';
import { memo } from './derived';
import { lugSlot } from './cartonRules';
import { STACK_CLEAR, stackTabSpan } from './stackTab';

/** The slope of an ear's free corners: 15° (pacxio's `et`). */
export const EAR_TAN = Math.tan((15 * Math.PI) / 180);

const parentConn = (d: Design, id: string) => Object.values(d.connections).find((c) => c.grown && c.b.panelId === id);

/** A corner joint whose owner folds a flap onto the receiver's face: a glue flap, or a slit lock (made from one). */
export function isCornerFlap(c: Connection): boolean {
  return (c.kind === 'glue' || c.kind === 'lock') && !c.grown && !c.seam && !c.wing && !c.bandEnd && c.b.edge !== FACE;
}

/**
 * How deep the pocket between a wall and its fold-over's liner is: the corner flaps its neighbours fold onto its inner
 * face (where the liner lies) go in it, the liner holding them. The thickest of them; 0 where there is none.
 */
export function pocketOf(d: Design, p: Panel): number {
  let pk = 0;
  for (const c of Object.values(d.connections)) if (c.b.panelId === p.id && onInnerFace(d, p, c)) pk = Math.max(pk, tOf(d, c.a.panelId));
  // and in front of them the ears of the neighbours' liners (pacxio's 0425 inner ears: four layers in all)
  pk += earsInto(d, p);
  // and behind them the ear of a roll-closing lid's tuck (pacxio's fefco_0427: the roll holds two layers)
  const lid = rollLidOver(d, p);
  return pk + (lid && rollStyleOf(d, lid) === 'roll' ? tOf(d, lid) : 0);
}

/** The walls beside this one (joined to it at a corner, not grown from it). */
function besides(d: Design, p: Panel): Panel[] {
  const out: Panel[] = [];
  for (const c of Object.values(d.connections)) {
    if (c.grown || c.kind === 'closure' || c.b.edge === FACE) continue;
    const o = c.a.panelId === p.id ? c.b.panelId : c.b.panelId === p.id ? c.a.panelId : null;
    const N = o ? d.panels[o] : undefined;
    if (N && !out.includes(N)) out.push(N);
  }
  return out;
}

/** Ears of a fold-over's liner (`FoldOver.ears`), when it has them. */
const earsOf = (p: Panel) => p.foldOvers?.find((f) => (f.ears ?? 0) > 0)?.ears ?? 0;

/**
 * How much the ears of its neighbours' liners add to a folded-over wall's pocket: the thickest of them (each lies at
 * one end, so they are one layer). 0 where the wall has no fold-over of its own to hold them.
 */
export function earsInto(d: Design, p: Panel): number {
  if (!p.foldOvers?.some((f) => f.depth === null)) return 0;
  let t = 0;
  for (const N of besides(d, p)) if (earsOf(N) > 0) t = Math.max(t, tOf(d, N.id));
  return t;
}

/** Is a wall rolled: its top edge folded over down to the base (pacxio's `fefco_0427` side walls)? */
export const rolledTop = (p: Panel | undefined) => !!p?.foldOvers?.some((f) => f.edge === 'e2' && f.depth === null);

/**
 * The closure styles of a lid that lies between two rolled side walls, its dust flaps down inside the rolls: pacxio's
 * `fefco_0427` cover (`roll`), and its other mailer closures over the same tray (`mailer_tuck`, `mailer_front_lock`,
 * `mailer_tear_seal`).
 */
export const BETWEEN_ROLLS: readonly ClosureStyle[] = ['roll', 'tuck', 'lock', 'tear'];

/** A roll lid's closure style as set (a lid over rolled walls closes the roll-end way unless it says otherwise; the style
 * it falls back to where a set one does not fit is one of these too: `closureStyleOf`). */
export const rollStyleOf = (d: Design, lid: string): ClosureStyle => d.closures?.[lid]?.style ?? 'roll';

/**
 * The lid that lies between the rolls over this side wall (pacxio's mailers: `BETWEEN_ROLLS`), or null: a box's own
 * hinged lid whose closure covers two rolled side walls, of card or corrugated, its style one of those (the roll the
 * default there).
 */
export function rollLidOver(d: Design, p: Panel): string | null {
  for (const c of Object.values(d.connections)) {
    if (c.kind !== 'closure' || !c.id.startsWith('close:') || !c.covers?.slice(1).includes(p.id)) continue;
    const sides = c.covers.slice(1);
    if (sides.length !== 2 || !sides.every((id) => rolledTop(d.panels[id]))) continue;
    const lid = c.a.panelId, k = matOf(d, lid).kind;
    // the box's own hinged lid (a tray's top: `cartons.topLidId`), which is narrowed to lie between them
    if (!lid.endsWith('/top') || d.trays?.[lid.slice(0, -4)]?.top !== 'tuck') continue;
    if ((k === 'card' || k === 'corrugated') && BETWEEN_ROLLS.includes(rollStyleOf(d, lid))) return lid;
  }
  return null;
}

/** The wall a roll-closing lid's tuck goes in behind (its closure's front), when this side wall is under it (the
 * `fefco_0427` cover only: its tuck reaches past the lid into the pockets). */
function rollFront(d: Design, p: Panel): { front: string; t: number } | null {
  const l = rollLidOver(d, p);
  const lid = l && rollStyleOf(d, l) === 'roll' ? l : null;
  const c = lid ? d.connections[`close:${lid}`] : undefined;
  return lid && c?.covers?.[0] ? { front: c.covers[0], t: tOf(d, lid) } : null;
}

/** Does this corner flap fold onto the wall's inner face, where its liner lies? A flap folds onto the face its owner stands at. */
function onInnerFace(d: Design, p: Panel, c: Connection): boolean {
  const O = d.panels[c.a.panelId];
  if (!O || !isCornerFlap(c)) return false;
  return v3dot(v3sub(toWorld(O.frame, O.w / 2, O.h / 2, tOf(d, O.id) / 2), p.frame.o), matDir(p.frame)) > tOf(d, p.id) / 2;
}

/**
 * The wall whose fold-over holds this glue flap in its pocket, so it needs no glue (pacxio's `fefco_0427` ears, between
 * the side wall and its inner layer): the flap lies on the wall's inner face, and the wall's top edge is folded over
 * down to the base and locked there with tabs. Null otherwise.
 */
export function heldBy(d: Design, c: Connection): string | null {
  if (c.kind !== 'glue') return null;
  const p = d.panels[c.b.panelId];
  if (!p?.foldOvers?.some((f) => f.lock === 'tabs' && f.depth === null && findEdge(p, f.edge)?.key === 'e2')) return null;
  return onInnerFace(d, p, c) ? p.id : null;
}

/** The wall's own glue flap at its foot, folded in onto the base under the liner's end: its thickness (0: none). */
function footFlap(d: Design, p: Panel): number {
  const pc = parentConn(d, p.id);
  const base = pc && d.panels[pc.a.panelId];
  if (!pc || !base || pc.kind !== 'glue' || pc.dir !== 'up' || !findEdge(base, pc.a.edge)) return 0;
  // it folds in towards the base's middle: under the liner when that is the side the wall's material faces
  return v3dot(inwardWorld(base, pc.a.edge), matDir(p.frame)) > 0.5 ? tOf(d, p.id) : 0;
}

/** Fold-over sizes for a wall edge. */
export function foldOverDims(d: Design, p: Panel, f: FoldOver) {
  const fm = matOf(d, p.id);
  const t = fm.thickness, fa = fm.foldAllowance;
  // the corner flaps tucked behind the liner widen the rim by their thickness
  const pocket = pocketOf(d, p);
  const rim = 2 * t + fa + pocket;
  // down to the base, or onto the wall's own glue flap lying on it
  const foot = footFlap(d, p);
  const full = p.h - t - foot;
  const liner = f.depth === null ? full : Math.min(f.depth, full);
  // through the base (and the glue flap on it), then folded under
  const lockDepth = f.lockDepth ?? foot + t + Math.max(4, 1.5 * t);
  return { t, fa, rim, liner, full, lockDepth, pocket, foot };
}

/** Lock tab width and positions (fractions of the liner length) for a liner of length L. */
export function lockTabs(d: Design, L: number, count: number | null, panelId?: string): { w: number; at: number[] } {
  const m = panelId ? matOf(d, panelId) : d.material;
  const t = m.thickness;
  const w = Math.max(Math.max(4, 3 * t), Math.min(Math.max(14, 6 * t), 0.16 * L));
  const two = L >= 2 * w + 3 * Math.max(minWeb(m), 2 * t);
  const n = count ?? (two ? 2 : 1);
  const at = n === 1 ? [0.5] : n === 2 ? [0.3, 0.7] : Array.from({ length: n }, (_, i) => (i + 1) / (n + 1));
  return { w, at };
}

/**
 * How much the liner gives way at each end for the walls that meet this one there: the other wall's thickness, and
 * behind it its own liner and pocket where it has a fold-over; at an end where this wall folds a corner flap onto the
 * other, that flap too (it lies on the other's inner face, beside this liner's end).
 */
function linerEnds(d: Design, p: Panel, e: EdgeSeg, ears = 0): { ends: [number, number]; rises: [boolean, boolean]; eared: [boolean, boolean] } {
  const nb = edgeNeighbours(p, e.key);
  if (!nb) return { ends: [0, 0], rises: [false, false], eared: [false, false] };
  const tP = tOf(d, p.id);
  const inw = segInward(e);
  // a neighbour standing up past this edge by more than the rim's own thickness (a counter display's back, carried up
  // into its header card): the rim would run into it
  const rises = (N: Panel) =>
    [[0, 0], [N.w, 0], [0, N.h], [N.w, N.h]].some(([x, y]) => {
      const q = toLocal(p.frame, toWorld(N.frame, x, y, 0));
      return -((q.x - e.a.x) * inw.x + (q.y - e.a.y) * inw.y) > tP + 1e-6;
    });
  const at = (side: EdgeSeg): [number, boolean, boolean] => {
    const c = Object.values(d.connections).find((x) => !x.grown && ((x.a.panelId === p.id && findEdge(p, x.a.edge)?.key === side.key) || (x.b.panelId === p.id && x.b.edge !== FACE && findEdge(p, x.b.edge)?.key === side.key)));
    if (!c) return [0, false, false];
    const N = d.panels[c.a.panelId === p.id ? c.b.panelId : c.a.panelId];
    if (!N) return [tP, false, false];
    const tN = tOf(d, N.id);
    // ears into a folded-over neighbour's pocket: the liner runs on to the pocket's last layer, its ear folded there
    if (ears > 0 && N.foldOvers?.some((f) => f.depth === null)) return [tN + pocketOf(d, N) - tP, rises(N), true];
    const own = c.a.panelId === p.id && isCornerFlap(c) ? tN + tP : 0;
    // a roll-closing lid's tuck comes down inside the front wall, in front of this liner's end (fefco_0427)
    const tuck = rf && rf.front === N.id ? rf.t + matOf(d, p.id).clearance : 0;
    return [Math.max(own, tN + tuck + (N.foldOvers?.length ? tN + pocketOf(d, N) : 0)), rises(N), false];
  };
  const rf = rollFront(d, p);
  // the edge before this one ends at its start, the one after starts at its end
  const a = at(nb[0]), b = at(nb[1]);
  return { ends: [a[0], b[0]], rises: [a[1], b[1]], eared: [a[2], b[2]] };
}

/**
 * A fold-over's liner as it lies folded on the wall's inner face, in the wall's coordinates: x0..x1 along the edge,
 * q0..q1 in from it, its back face z0 deep (behind the wall, z 0..t, and the pocket), its front face z0 + t.
 */
export type LinerRect = { e: EdgeSeg; x0: number; x1: number; q0: number; q1: number; z0: number; r0: number; r1: number; ears: [number, number] };

/**
 * `r0..r1`: the rim's stretch along the edge, the whole edge except at an end where the neighbouring wall stands up
 * past it (pacxio's counter display: the side rims stop short of the back carried up into the header card): there it
 * stops where the liner does, clear of that wall and its own liner.
 */
export function linerRect(d: Design, p: Panel, f: FoldOver): LinerRect | null {
  const e = findEdge(p, f.edge);
  if (!e) return null;
  const { t, liner, pocket } = foldOverDims(d, p, f);
  const ed = f.depth === null ? (f.ears ?? 0) : 0;
  const { ends: [cs, ce], rises, eared } = linerEnds(d, p, e, ed);
  const L = segLength(e);
  return { e, x0: cs, x1: L - ce, q0: t, q1: t + liner, z0: t + pocket, r0: rises[0] ? cs : 0, r1: rises[1] ? L - ce : L, ears: [eared[0] ? ed : 0, eared[1] ? ed : 0] };
}

/** How much deeper a wall is for a liner down to its foot: the pocket and the liner (0 for none, or only a hem). */
export function linedDepth(d: Design, p: Panel): number {
  return p.foldOvers?.some((f) => f.depth === null) ? tOf(d, p.id) + pocketOf(d, p) : 0;
}

/**
 * Where an edge of board O standing on board R's face (its stretch s0..s1) lies over R's fold-over liners: the
 * stretches they cover, and how deep R is there (its slab, the pocket and the liner). Null where R has no liner or O
 * stands at R's other face.
 */
export function linerCover(d: Design, O: Panel, eO: string, R: Panel, s0: number, s1: number): { runs: [number, number][]; depth: number } | null {
  if (!R.foldOvers?.length || s1 - s0 < 1e-9) return null;
  // O's body runs in from its edge towards R's inner face (the liner's side)
  if (v3dot(inwardWorld(O, eO), matDir(R.frame)) < 0.1) return null;
  const [w0, w1] = edgeWorld(O, eO);
  const L = edgeLength(O, eO);
  if (L < 1e-9) return null;
  const tR = tOf(d, R.id);
  const runs: [number, number][] = [];
  let depth = 0;
  for (const f of R.foldOvers) {
    const r = linerRect(d, R, f);
    if (!r || r.x1 - r.x0 < 1e-6 || r.q1 - r.q0 < 1e-6) continue;
    const dir = segDir(r.e), inw = segInward(r.e);
    // the edge's point at s, in the liner's terms: along its edge, and in from it
    const at = (s: number) => {
      const q = toLocal(R.frame, v3add(w0, v3mul(v3sub(w1, w0), s / L)));
      return { x: (q.x - r.e.a.x) * dir.x + (q.y - r.e.a.y) * dir.y, q: (q.x - r.e.a.x) * inw.x + (q.y - r.e.a.y) * inw.y };
    };
    const A = at(s0), B = at(s1);
    let lo = 0, hi = 1;
    const clip = (a: number, da: number, min: number, max: number) => {
      if (Math.abs(da) < 1e-12) {
        if (a < min - 1e-6 || a > max + 1e-6) hi = -1;
        return;
      }
      const l0 = (min - a) / da, l1 = (max - a) / da;
      lo = Math.max(lo, Math.min(l0, l1));
      hi = Math.min(hi, Math.max(l0, l1));
    };
    clip(A.x, B.x - A.x, r.x0, r.x1);
    clip(A.q, B.q - A.q, r.q0, r.q1);
    if (hi - lo < 1e-9) continue;
    runs.push([s0 + lo * (s1 - s0), s0 + hi * (s1 - s0)]);
    depth = Math.max(depth, r.z0 + tR);
  }
  if (!runs.length) return null;
  // overlapping liners (fold-overs on two edges) as one stretch
  runs.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return { runs: out, depth };
}

export type FoldOverGeom = ConnGeom & {
  /** Holes in the flat liner (the wall's cuts, and the slots of boards joined to its face, continued); not part of the wall's folded 3D shape. */
  linerHoles: P2[][];
  /** Open cut lines in the flat liner (a slit lock's slits, continued). */
  linerLines: { a: P2; b: P2 }[];
  /** Folded pose, in wall-local coordinates: the liner (x0..x1 along the edge, q0..q1 inward from it, z0..z0 + t deep), on the wall's inner face. */
  liner: LinerRect;
  /** Lock tabs in the folded pose: x0..x1 along the edge, reaching `depth` past the liner's far end. */
  tabs: { x0: number; x1: number; depth: number }[];
};

/** Geometry a fold-over contributes (adds and scores on the wall, slots in the base, liner holes). */
export function foldOverGeom(d: Design, p: Panel, f: FoldOver): FoldOverGeom | null {
  const lr = linerRect(d, p, f);
  if (!lr) return null;
  const { e, x0: cs, z0, r0, r1 } = lr;
  const { t, rim, liner, lockDepth, foot } = foldOverDims(d, p, f);
  const c = matOf(d, p.id).clearance;
  const L = segLength(e);
  const ce = L - lr.x1;
  const dir = segDir(e), inw = segInward(e);
  // point at distance s along the edge, `o` outward from it (the flat net beyond the edge)
  const at = (s: number, o: number): P2 => ({ x: e.a.x + dir.x * s - inw.x * o, y: e.a.y + dir.y * s - inw.y * o });
  const g: FoldOverGeom = { edges: [], holes: [], adds: [], scores: [], flaps3d: [], linerHoles: [], linerLines: [], liner: lr, tabs: [] };
  // rim strip, then the liner (narrower where neighbours meet it)
  g.adds.push({ panelId: p.id, poly: [at(r0, 0), at(r1, 0), at(r1, rim), at(r0, rim)] });
  g.adds.push({ panelId: p.id, poly: [at(cs, rim), at(L - ce, rim), at(L - ce, rim + liner), at(cs, rim + liner)] });
  // the liner's ears (pacxio's 0425 inner ears): beyond each end, scored there, clear of the neighbour's rim at the top
  // and their free corners cut back 15° (pacxio's `et`)
  for (const [k, ed] of lr.ears.entries()) {
    if (!(ed > 0)) continue;
    const s0 = k === 0 ? cs : L - ce, out = k === 0 ? -ed : ed;
    const g0 = t + c, ch = ed * EAR_TAN;
    g.adds.push({ panelId: p.id, poly: [at(s0, rim + g0), at(s0 + out, rim + g0 + ch), at(s0 + out, rim + liner - ch), at(s0, rim + liner)] });
    g.scores.push({ panelId: p.id, a: at(s0, rim + g0), b: at(s0, rim + liner) });
  }
  // a stacking tab standing up from the wall's top (stackTab.ts): the rim and liner notched round it, a clearance each
  // side and above, and the creases broken across the notch
  const tab = stackTabSpan(p, f.edge);
  const gap: [number, number] | null = tab && p.stackTab ? [tab[0] - STACK_CLEAR, tab[1] + STACK_CLEAR] : null;
  if (tab && gap && p.stackTab) {
    const top = p.stackTab.h + STACK_CLEAR;
    (g.cuts ??= []).push({ panelId: p.id, poly: [at(gap[0], 0), at(tab[0], 0), at(tab[0], p.stackTab.h), at(tab[1], p.stackTab.h), at(tab[1], 0), at(gap[1], 0), at(gap[1], top), at(gap[0], top)] });
  }
  // each crease in the middle of its corner: half a thickness past the wall's top and before the liner's (the rim is 2t, plus any fold allowance and the pocket)
  for (const o of [t / 2, rim - t / 2])
    for (const [s0, s1] of gap ? [[r0, gap[0]], [gap[1], r1]] : [[r0, r1]]) if (s1 - s0 > 1e-6) g.scores.push({ panelId: p.id, a: at(s0, o), b: at(s1, o), toward: 1 });
  // a point of the wall as folded (on the liner) to its place on the flat liner (folding maps inward q to outward
  // rim + q − t); null where the liner does not reach it (`tol` over its sides: < 0 for strictly inside)
  const flat = (q: P2, tol: number): P2 | null => {
    const s = (q.x - e.a.x) * dir.x + (q.y - e.a.y) * dir.y;
    const qi = (q.x - e.a.x) * inw.x + (q.y - e.a.y) * inw.y;
    if (qi < lr.q0 - tol || qi > lr.q1 + tol || s < lr.x0 - tol || s > lr.x1 + tol) return null;
    return at(s, rim + qi - t);
  };
  const flatAll = (pts: P2[], tol: number): P2[] | null => {
    const out: P2[] = [];
    for (const q of pts) {
      const m = flat(q, tol);
      if (!m) return null;
      out.push(m);
    }
    return out;
  };
  // the wall's cut holes continue through the liner, aligned (only where the hole lies over the liner)
  for (const h of holeCuts(p))
    for (const contour of h.contours) {
      const m = flatAll(flattenContour(contour, 0.05), -1e-9);
      if (m) g.linerHoles.push(m);
    }
  // the slots of the boards joined to its face go on through the liner where they meet it (their tabs pass through
  // both layers: seams.ts), and a slit lock's slits likewise; a slot may reach its clearance past the liner's side
  const tol = c + 0.5;
  for (const x of Object.values(d.connections)) {
    for (const h of x.geom?.throughLiner ?? []) {
      if (h.panelId !== p.id) continue;
      const m = flatAll(h.poly, tol);
      if (m) g.linerHoles.push(m);
    }
    for (const l of x.geom?.linesOnLiner ?? []) {
      if (l.panelId !== p.id) continue;
      const a = flat(l.a, tol), b = flat(l.b, tol);
      if (a && b) g.linerLines.push({ a, b });
    }
  }
  // lock tabs at the liner's end, through slots in the base (and in the wall's own glue flap lying on it)
  const pc = parentConn(d, p.id);
  const base = pc ? d.panels[pc.a.panelId] : undefined;
  if (f.lock === 'tabs' && base && f.depth === null) {
    const Ll = lr.x1 - lr.x0;
    const { w, at: where } = lockTabs(d, Ll, f.locks, p.id);
    const taper = 0.18 * w;
    const tB = tOf(d, base.id);
    // the wall's foot: the base's top face (the liner ends a glue flap's thickness above it)
    const qf = t + liner + foot;
    const e0 = foot > 0 ? findEdge(p, pc!.b.edge) : undefined;
    for (const k of where) {
      const s0 = cs + k * Ll - w / 2, s1 = s0 + w;
      const o0 = rim + liner;
      g.adds.push({ panelId: p.id, poly: [at(s0, o0), at(s1, o0), at(s1 - taper, o0 + lockDepth), at(s0 + taper, o0 + lockDepth)] });
      g.scores.push({ panelId: p.id, a: at(s0, o0), b: at(s1, o0) });
      g.tabs.push({ x0: s0, x1: s1, depth: lockDepth });
      // slot: the tab's volume inside the base, projected, + c/2 all round; set back for a web
      const corners: P2[] = [];
      for (const s of [s0, s1])
        for (const qi of [qf, qf + tB])
          for (const z of [z0, z0 + t]) {
            const lp = { x: e.a.x + dir.x * s + inw.x * qi, y: e.a.y + dir.y * s + inw.y * qi };
            corners.push(toLocal(base.frame, toWorld(p.frame, lp.x, lp.y, z)));
          }
      let slot = offsetConvex(hull(corners), c / 2);
      const be = findEdge(base, pc!.a.edge);
      if (be) {
        const bi = segInward(be);
        // as wide across as pacxio's lug slot (fefco_0427: max(5, t + 2) on corrugated), so the tab goes in at its fold
        const across = (q: P2) => (q.x - be.a.x) * bi.x + (q.y - be.a.y) * bi.y;
        const lo = Math.min(...slot.map(across)), hi = Math.max(...slot.map(across)), want = lugSlot(matOf(d, p.id).kind, t);
        if (hi - lo < want - 1e-9) {
          const mid = (lo + hi) / 2, k = want / Math.max(1e-9, hi - lo) - 1;
          slot = slot.map((q) => ({ x: q.x + bi.x * (across(q) - mid) * k, y: q.y + bi.y * (across(q) - mid) * k }));
        }
        const dist = Math.min(...slot.map((q) => (q.x - be.a.x) * bi.x + (q.y - be.a.y) * bi.y));
        const need = minWeb(matOf(d, base.id)) - dist;
        if (need > 0) slot = slot.map((q) => ({ x: q.x + bi.x * need, y: q.y + bi.y * need }));
      }
      g.holes.push({ panelId: base.id, poly: slot });
      // the wall's own glue flap at its foot lies under the liner's end: the tab passes through it too. Folded in
      // round the wall's inner foot, the flap's distance u out from the wall's bottom edge lies about u + t in from its
      // outer face: the tab's depth z0..z0 + t is u = z0 − t..z0 (a notch at the flap's root where there is no pocket)
      if (e0) {
        const d0 = segDir(e0), i0 = segInward(e0);
        const along = (s: number) => {
          const lp = { x: e.a.x + dir.x * s, y: e.a.y + dir.y * s };
          return (lp.x - e0.a.x) * d0.x + (lp.y - e0.a.y) * d0.y;
        };
        const a0 = Math.min(along(s0), along(s1)) - c / 2, a1 = Math.max(along(s0), along(s1)) + c / 2;
        const u0 = z0 - t - c / 2, u1 = z0 + c / 2;
        const pt = (s: number, u: number): P2 => ({ x: e0.a.x + d0.x * s - i0.x * u, y: e0.a.y + d0.y * s - i0.y * u });
        // taken from the piece, the wall and its flap together: it lies in the flap, and with no pocket across the
        // crease at its root (a counter display's back cut as its own piece), which the wall's outline alone calls an edge
        (g.cuts ??= []).push({ panelId: p.id, poly: [pt(a0, u0), pt(a1, u0), pt(a1, u1), pt(a0, u1)] });
      }
    }
  }
  return g;
}

function hull(pts: P2[]): P2[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cr = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: P2[] = [], up: P2[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-12) lo.pop();
    lo.push(q);
  }
  for (const q of [...p].reverse()) {
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 1e-12) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Every fold-over's geometry in a design. */
export function allFoldOvers(d: Design): { panelId: string; f: FoldOver; g: FoldOverGeom }[] {
  return memo(d, 'foldovers', () => foldOversOf(d));
}

function foldOversOf(d: Design): { panelId: string; f: FoldOver; g: FoldOverGeom }[] {
  const out: { panelId: string; f: FoldOver; g: FoldOverGeom }[] = [];
  for (const id of d.order) {
    const p = d.panels[id];
    for (const f of p?.foldOvers ?? []) {
      const g = foldOverGeom(d, p, f);
      if (g) out.push({ panelId: id, f, g });
    }
  }
  return out;
}
