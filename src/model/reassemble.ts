// Reassembly (milestones 125–127, SHAPES_TO_DIELINES_PLAN.md §4.5): a face graph and a
// Make spec into ordinary boards and joints, in the design itself, so every Workshop tool
// works on the result. *Fold it*: the unfolder picks the folds, each cut seam gets the
// chooser's flap or lock. *Build from boards*: a board on each face, material inward (the
// shape is the outside), corners found as for any box and given the chooser's joint.
// Pure and deterministic: ids come from keys, the unfolder's seed is the design's id.
import type { Connection, ConnectionKind, Design, MakeSpec, MaterialProfile, Panel, V3, WallInsert } from './types';
import type { EdgeKey, FaceKey, PEdge, Polyhedron } from './polyhedron';
import { keyParts, polyIssues, thickFaces, type PolyIssue } from './polyhedron';
import { addFreePanel, autoConnect, brimDepth, connectSeam, deletePanel, growPanel, jointWorks, laminateBoards, placeBoardOn, setClosure, setEnding, solve } from './ops';
import { addSeamNet, boardId, seamId } from './seamNet';
import { islandOrder, unfold, type Unfolding, type UnfoldIssue, type UnfoldSpec } from './unfold';
import { netGroups, netOverlaps } from './pieces';
import { bossJoint, chooseJoint, closingFace, type SeamCtx, type SeamRole } from './jointChoice';
import { cornerFit, MAX_CORNER, MIN_CORNER } from './seams';
import { boardReliefs } from './boardRelief';
import { FACE, findEdge, panelEdges } from './edges';
import { edgeWorld, matDir, toLocal, toWorld } from './frame';
import { tOf } from './materials';
import { pieceRoot, placementPiece } from './keys';
import { v3dot, v3len, v3norm, v3sub } from '../geom/v3';
import type { MsgKey } from '../i18n';

export type MakeIssue =
  | { kind: 'poly'; issue: PolyIssue }
  | { kind: 'unfold'; issue: UnfoldIssue }
  | { kind: 'corner'; edge: EdgeKey; dihedral: number }
  | { kind: 'empty' }
  | { kind: 'noLast' }
  | { kind: 'holeWall'; n: number }
  | { kind: 'overlap'; edges: EdgeKey[] }
  // a lid by a cut that does not fit the shape (ONE_FRAME_PLAN.md U1, T8): the deepest that would, and one to offer
  | { kind: 'lid'; max: number; fit: number }
  // a face made a lid that could not be (U3): left open, and why
  | { kind: 'lidFace'; face: FaceKey; why: 'shape' | 'hinge' };
/**
 * What a remake could not keep (milestone 129): hand-added work on faces and choices on edges that no longer exist; and
 * boards grown by hand off a made board whose face is gone (U1, T9), left where they were, unjoined.
 */
export type Lost = { faces: FaceKey[]; edges: EdgeKey[]; boards: string[] };
/** How many things a remake could not keep, as the Make card counts them. */
export const lostCount = (l: Lost) => l.faces.length + l.edges.length + (l.boards?.length ?? 0);

/** The hem Make itself puts round a lid by a cut's rim on card (an edge flap with this id prefix): Make's, not the student's. */
export const MADE_HEM = 'hem-';
export type MakeResult = { unfolding?: Unfolding; issues: MakeIssue[]; changed?: number; lost?: Lost };

/** What the student added to a made model, by key, to carry across a remake. */
type Carry = {
  details: Record<FaceKey, Pick<Panel, 'details' | 'lines' | 'edgeFlaps' | 'foldOvers'>>;
  /** Which way each carried face looked (its outward normal), to find the face nearest it when it is gone. */
  normals: Record<FaceKey, [number, number, number]>;
  joints: Record<EdgeKey, ConnectionKind>;
  opts: Record<EdgeKey, Partial<Pick<Connection, 'fingers' | 'tabs' | 'crease' | 'flap' | 'tabLen' | 'lockDepth'>>>;
  cuts: Record<EdgeKey, 'fold' | 'cut'>;
  /** Boards grown by hand off a made board (U1, T9): their joint to it, by the face it was made from. */
  grown: { face: FaceKey; c: Connection }[];
  /** Boards the student named (ONE_FRAME_PLAN.md U4): their names win over the made names, by face. */
  names: Record<FaceKey, string>;
};

/** Gather what the student did on the last made model (milestone 129, §4.5 step 3). */
function gather(d: Design): Carry {
  const c: Carry = { details: {}, normals: {}, joints: {}, opts: {}, cuts: {}, grown: [], names: {} };
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p?.src) continue;
    if (!/^\d*$/.test(p.name.trim())) c.names[p.src.face] = p.name;
    // the hems Make put round a lid's rim are made again with the lid, or go with it: not the student's (U1, T5:
    // ticking and unticking *A lid by a cut* said 4 changes could not be kept)
    const flaps = p.edgeFlaps?.filter((f) => !f.id.startsWith(MADE_HEM));
    if (p.details.length || p.lines?.length || flaps?.length || p.foldOvers?.length)
    {
      c.details[p.src.face] = JSON.parse(JSON.stringify({ details: p.details, lines: p.lines, edgeFlaps: flaps?.length ? flaps : undefined, foldOvers: p.foldOvers }));
      c.normals[p.src.face] = normalOf(p);
    }
  }
  for (const x of Object.values(d.connections)) {
    // a board grown by hand off a made board: its joint is taken away with the made board, and put back on the board
    // made from the same face (U1, T9)
    if (x.grown && d.panels[x.a.panelId]?.src && d.panels[x.b.panelId] && !d.panels[x.b.panelId].src) c.grown.push({ face: d.panels[x.a.panelId].src!.face, c: JSON.parse(JSON.stringify(x)) });
    if (!x.src) continue;
    if (x.picked) c.joints[x.src] = x.kind;
    // a seam kind the student picked keeps its edge cut, whatever net a remake finds
    if (x.picked && x.kind !== 'fold' && d.make?.as === 'fold') c.cuts[x.src] = 'cut';
    // a fold the student cut (or kept) in the cut plan (milestone 69)
    if (x.seam && x.cut) c.cuts[x.src] = x.cut === 'cut' ? 'cut' : 'fold';
    if (x.picked) {
      const o: Carry['opts'][string] = {};
      for (const k of ['fingers', 'tabs', 'crease', 'tabLen', 'lockDepth'] as const) if (x[k] !== undefined && x[k] !== null) (o as Record<string, unknown>)[k] = x[k];
      if (Object.keys(o).length) c.opts[x.src] = o;
    }
  }
  return c;
}

/** The sheet the unfolder lays a net on: the material's, less the design's margins. */
export const sheetOf = (d: Pick<Design, 'sheetMargin'>, m: MaterialProfile) => ({ w: m.sheetW - 2 * (d.sheetMargin ?? 5), h: m.sheetH - 2 * (d.sheetMargin ?? 5) });

/** How far a face reaches back from one of its edges, on average: its area over the edge's length. */
const span = (P: Polyhedron, f: FaceKey, e: PEdge) => Math.abs(P.faces[f].area) / Math.max(1e-6, e.len);

/** The unfolder's spec for a Make (all but the flap depths, which `unfoldFlaps` gives): the same here and in the Worker. */
export function unfoldSpecOf(d: Pick<Design, 'id' | 'sheetMargin'>, mat: MaterialProfile, spec: MakeSpec, P?: Polyhedron): Omit<UnfoldSpec, 'flap'> {
  const lid = P ? lidEdges(P, spec) : {};
  const fixed = Object.keys(lid).length ? { ...(spec.edges ?? {}), ...lid } : spec.edges;
  return { sheet: sheetOf(d, mat), prefer: spec.prefer, fixed, open: spec.open, seed: d.id, clearance: mat.thickness, foldAllowance: mat.foldAllowance };
}

/** The faces made lids (ONE_FRAME_PLAN.md U3): laid by the unfolder, then grown off their hinge instead. */
export const lidKeys = (spec: Pick<MakeSpec, 'lids'>): FaceKey[] => Object.keys(spec.lids ?? {});

/** Every face Make leaves out of the net it lays itself: the open ones and the lids (grown afterwards). */
const leftOut = (spec: MakeSpec) => new Set([...(spec.open ?? []), ...lidKeys(spec)]);

/** The edge two faces share (on their outlines), if any. */
function sharedEdge(P: Polyhedron, a: FaceKey, b: FaceKey): PEdge | undefined {
  return Object.values(P.edges).find((e) => ((e.a === a && e.b === b) || (e.a === b && e.b === a)) && e.ea.ring === 0 && e.eb.ring === 0);
}

/**
 * A lid face's edges for the unfolder (U3): its hinge a fold, the rest cut, so the net keeps room for the lid where it
 * folds off its hinge, and nothing is joined to its free edges.
 */
export function lidEdges(P: Polyhedron, spec: Pick<MakeSpec, 'lids'>): Record<EdgeKey, 'fold' | 'cut'> {
  const out: Record<EdgeKey, 'fold' | 'cut'> = {};
  for (const [k, l] of Object.entries(spec.lids ?? {})) {
    if (!P.faces[k]) continue;
    const hinge = sharedEdge(P, k, l.hinge);
    for (const e of Object.values(P.edges)) if (e.a === k || e.b === k) out[e.key] = e === hinge ? 'fold' : 'cut';
  }
  return out;
}

/** How many times Make re-unfolds after finding folds the engine could not lay (each try cuts them). */
const REPAIRS = 6;

/**
 * The net as the engine laid it, checked (papercraft's lesson: the pieces are what the laid
 * net is, not what the unfolder planned): seam folds it could not lay, and boards of one
 * piece that overlap. Returns the folds to cut so each problem goes: a fold that could not
 * be laid, and for an overlap the fold between the two boards whose cut frees the fewest boards.
 */
function netProblems(d: Design): EdgeKey[] {
  const out = new Set<EdgeKey>();
  const folds = Object.values(d.connections).filter((c) => c.seam && c.kind === 'fold' && c.src && d.panels[c.a.panelId]?.src && d.panels[c.b.panelId]?.src);
  for (const c of folds) if (c.broken) out.add(c.src!);
  if (out.size) return [...out];
  const adj = new Map<string, { to: string; edge: EdgeKey }[]>();
  for (const c of folds) {
    adj.set(c.a.panelId, [...(adj.get(c.a.panelId) ?? []), { to: c.b.panelId, edge: c.src! }]);
    adj.set(c.b.panelId, [...(adj.get(c.b.panelId) ?? []), { to: c.a.panelId, edge: c.src! }]);
  }
  // the boards reached from `from` without crossing `cut`
  const reach = (from: string, cut?: EdgeKey) => {
    const seen = new Set([from]);
    const q = [from];
    while (q.length) for (const n of adj.get(q.shift()!) ?? []) if (n.edge !== cut && !seen.has(n.to)) seen.add(n.to), q.push(n.to);
    return seen;
  };
  for (const o of netOverlaps(d, 0.5, (g) => g.some((n) => d.panels[n.panelId]?.src))) {
    // the folds on the way from one board to the other
    const back = new Map<string, { from: string; edge: EdgeKey }>([[o.a, { from: '', edge: '' }]]);
    const q = [o.a];
    while (q.length && !back.has(o.b)) {
      const f = q.shift()!;
      for (const n of adj.get(f) ?? []) if (!back.has(n.to)) back.set(n.to, { from: f, edge: n.edge }), q.push(n.to);
    }
    if (!back.has(o.b)) continue;
    const path: EdgeKey[] = [];
    for (let at = o.b; at !== o.a; at = back.get(at)!.from) path.push(back.get(at)!.edge);
    if ([...path].some((e) => out.has(e))) continue;
    const all = reach(o.a).size;
    let best: EdgeKey | null = null, bestN = Infinity;
    for (const e of path.sort()) {
      const side = reach(o.a, e).size;
      const n = Math.min(side, all - side);
      if (n < bestN) (bestN = n), (best = e);
    }
    if (best) out.add(best);
  }
  return [...out].sort();
}

/** The depth the unfolder fits each cut edge's flap to (a slit lock's with its tongue), for a Worker that cannot take a function. */
export function unfoldFlaps(P: Polyhedron, mat: MaterialProfile, spec: MakeSpec): Record<EdgeKey, number> {
  const open = leftOut(spec);
  const last = closingFace(Object.values(P.faces).filter((f) => !open.has(f.key)).map((f) => ({ key: f.key, n: f.n, area: f.area })));
  const out: Record<EdgeKey, number> = {};
  for (const e of Object.values(P.edges)) {
    // a lid's free edges have no flap (U3)
    if (spec.lids && (spec.lids[e.a] || spec.lids[e.b])) {
      out[e.key] = 0;
      continue;
    }
    const ch = seamChoice(P, e, mat, last, spec.seams);
    out[e.key] = ch.kind === 'glue' || ch.kind === 'lock' ? (ch.params.flap ?? 0) + (ch.kind === 'lock' ? lockTongue(mat) : 0) : 0;
  }
  return out;
}

/** How far a slit lock's tongue reaches past its flap's far edge (as `slitLock` cuts it). */
export const lockTongue = (m: MaterialProfile) => (m.kind === 'card' ? 5 : m.thickness + 4);

/** The chooser's choice for a cut seam in a net, with the Make card's *Seams* setting over it where the seam allows. */
function seamChoice(P: Polyhedron, e: PEdge, mat: MaterialProfile, last: FaceKey | null, seams: MakeSpec['seams']) {
  const ch = chooseJoint(seamCtx(P, e, mat, 'seam', last));
  if (!seams || seams === ch.kind) return ch;
  const flap = (ch.params.flap ?? chooseJoint(seamCtx(P, e, mat, 'seam', null)).params.flap) || undefined;
  if (seams === 'tabslot') return e.dihedral >= 30 && e.dihedral <= 150 && e.len >= 18 ? { kind: 'tabslot' as const, params: {}, why: 'joint.why.asked' as MsgKey } : { kind: 'glue' as const, params: { flap }, why: 'joint.why.outsideAngle' as MsgKey };
  if (seams === 'lock' && e.len < 25) return { kind: 'glue' as const, params: { flap }, why: 'joint.why.short' as MsgKey };
  return { kind: seams, params: { flap }, why: 'joint.why.asked' as MsgKey };
}

/** The chooser's context for one edge. */
export function seamCtx(P: Polyhedron, e: PEdge, mat: MaterialProfile, role: SeamRole, last: FaceKey | null): SeamCtx {
  return { mat, role, len: e.len, dihedral: e.dihedral, spanA: span(P, e.a, e), spanB: span(P, e.b, e), closesLast: !!last && (e.a === last || e.b === last) };
}

/** Remove what an earlier Make made: boards with a face key and every joint touching them. */
export function clearMade(d: Design) {
  const made = new Set(d.order.filter((id) => d.panels[id]?.src));
  for (const c of Object.values(d.connections)) if (made.has(c.a.panelId) || made.has(c.b.panelId)) delete d.connections[c.id];
  for (const id of made) {
    delete d.panels[id];
    delete d.pieces[id];
  }
  // and where they were laid on the sheets: the next Make's boards take the same ids (one per face), but not their
  // sizes, so a place kept from before laid a new board over others (exploratory test report, finding 2)
  for (const k of Object.keys(d.placements)) if (made.has(pieceRoot(placementPiece(k)))) delete d.placements[k];
  d.order = d.order.filter((id) => !made.has(id));
}

/** The chooser's choice applied to a joint (unless the student picked it, or Make's spec names one). */
function applyChoice(c: Connection, kind: ConnectionKind, params: Partial<Connection>, why: MsgKey) {
  c.kind = kind;
  c.pref = kind;
  Object.assign(c, params);
  c.why = why;
}

/**
 * Make the design's shapes into boards and joints (its `make` spec). `P` is the face graph
 * (with Make's facets); `unfolding` an unfolder result already worked out (a Worker's), else
 * it is worked out here. The design is solved.
 */
export function reassemble(d: Design, P: Polyhedron, spec0: MakeSpec, unfolding?: Unfolding): MakeResult {
  // the student's work on the last made model, carried across by key (milestone 129)
  const carry = gather(d);
  const spec: MakeSpec = { ...spec0, joints: { ...carry.joints, ...(spec0.joints ?? {}) }, edges: { ...carry.cuts, ...(spec0.edges ?? {}) } };
  if (!Object.keys(spec.joints!).length) delete spec.joints;
  if (!Object.keys(spec.edges!).length) delete spec.edges;
  // E2: what the last model left out is the caller's to measure again (make/coverage.ts)
  delete spec.uncovered;
  const r = build(d, P, spec, unfolding);
  r.lost = applyCarry(d, P, carry, spec);
  if (lostCount(r.lost)) solve(d);
  return r;
}

/** Put the carried work back on the boards and joints that still exist; the rest is lost and listed. */
function applyCarry(d: Design, P: Polyhedron, carry: Carry, spec: MakeSpec): Lost {
  const lost: Lost = { faces: [], edges: [], boards: [] };
  const byFace = new Map(d.order.filter((id) => d.panels[id]?.src).map((id) => [d.panels[id].src!.face, d.panels[id]]));
  const taken = new Set<string>();
  for (const [face, w] of Object.entries(carry.details)) {
    let p = byFace.get(face);
    // a ready shape's face that is gone (Guided's pyramid or diamond with fewer sides): its shapes go to the face that
    // looks most nearly the same way and has none of its own, centred on it (milestone 139, REPORT.md B8: a name was
    // dropped with no note); a face the student's own shape lost is listed as lost (milestone 129)
    if (!p && spec.solid && w.details.length && carry.normals[face]) {
      const n = carry.normals[face];
      const near = [...byFace.entries()]
        .filter(([k, q]) => !carry.details[k] && !taken.has(q.id) && !q.details.length)
        .map(([, q]) => ({ q, dot: normalOf(q).reduce((a, x, i) => a + x * n[i], 0) }))
        .sort((a, b) => b.dot - a.dot)[0];
      if (near && near.dot > 0.3) {
        p = near.q;
        const cx = w.details.reduce((a, x) => a + x.cx, 0) / w.details.length, cy = w.details.reduce((a, x) => a + x.cy, 0) / w.details.length;
        w.details = w.details.map((x) => ({ ...x, cx: x.cx - cx + p!.w / 2, cy: x.cy - cy + p!.h / 2 }));
        // lines and flaps belong to the old face's edges: not moved
        w.lines = undefined;
        w.edgeFlaps = undefined;
        w.foldOvers = undefined;
      }
    }
    if (!p) {
      lost.faces.push(face);
      continue;
    }
    taken.add(p.id);
    p.details = w.details;
    if (w.lines) p.lines = w.lines;
    // the student's flaps beside the hems a lid by a cut made again
    if (w.edgeFlaps) p.edgeFlaps = [...(p.edgeFlaps ?? []).filter((f) => f.id.startsWith(MADE_HEM) && !w.edgeFlaps!.some((x) => x.edge === f.edge)), ...w.edgeFlaps];
    if (w.foldOvers) p.foldOvers = w.foldOvers;
  }
  // the student's names, on the board of the same face; a named face that is gone is listed with the faces lost
  for (const [face, name] of Object.entries(carry.names)) {
    const p = byFace.get(face);
    if (p) p.name = name;
    else if (!lost.faces.includes(face)) lost.faces.push(face);
  }
  // boards grown off a made board, joined again to the board of the same face where it still has that edge free; one
  // whose face or edge is gone is left where it was and listed once
  for (const { face, c } of carry.grown) {
    const p = byFace.get(face);
    const child = d.panels[c.b.panelId];
    if (!child) continue;
    const joined = p && Object.values(d.connections).some((x) => (x.a.panelId === p.id && x.a.edge === c.a.edge) || (x.b.panelId === p.id && x.b.edge === c.a.edge));
    if (!p || !findEdge(p, c.a.edge) || joined) {
      if (!lost.boards.includes(child.id)) lost.boards.push(child.id);
      continue;
    }
    d.connections[c.id] = { ...c, a: { ...c.a, panelId: p.id } };
  }
  const byEdge = new Map(Object.values(d.connections).filter((c) => c.src).map((c) => [c.src!, c]));
  for (const [edge, o] of Object.entries(carry.opts)) {
    const c = byEdge.get(edge);
    if (c) Object.assign(c, o);
  }
  // a choice on an edge that is gone: dropped from the spec and listed
  for (const k of [...Object.keys(spec.joints ?? {}), ...Object.keys(spec.edges ?? {})])
    if (!P.edges[k]) {
      if (!lost.edges.includes(k)) lost.edges.push(k);
      if (spec.joints) delete spec.joints[k];
      if (spec.edges) delete spec.edges[k];
    }
  if (Object.keys(carry.details).length || carry.grown.length) solve(d);
  return lost;
}

function build(d: Design, P: Polyhedron, spec: MakeSpec, unfolding?: Unfolding): MakeResult {
  clearMade(d);
  d.make = spec;
  d.outcome = spec.as;
  const issues: MakeIssue[] = polyIssues(P, d.material.thickness).map((issue) => ({ kind: 'poly' as const, issue }));
  // the faces left open, and the lids (U3: laid by the unfolder, but grown off their hinge once the net is laid)
  const open = leftOut(spec);
  if (!Object.keys(P.faces).some((k) => !open.has(k))) {
    solve(d);
    return { issues: [{ kind: 'empty' }] };
  }
  const mat = d.material;
  const faces = Object.values(P.faces).filter((f) => !open.has(f.key));
  const last = closingFace(faces.map((f) => ({ key: f.key, n: f.n, area: f.area })));
  if (spec.as === 'fold') {
    // E6: faces the folds of a sheet this thick would use up (one problem, naming how many; a tiny face is said already)
    const said = new Set(issues.flatMap((i) => (i.kind === 'poly' && i.issue.face ? [i.issue.face] : [])));
    const thick = thickFaces(P, mat.thickness, open).filter((k) => !said.has(k));
    if (thick.length) issues.push({ kind: 'poly', issue: { kind: 'thick', face: thick[0], n: thick.length } });
    // a slit lock's tongues reach past its flap (as slitLock lays them): the unfolder fits the flap and its tongue
    const tongue = lockTongue(mat);
    const flapOf = (e: PEdge) => {
      if (spec.lids && (spec.lids[e.a] || spec.lids[e.b])) return 0;
      const ch = seamChoice(P, e, mat, last, spec.seams);
      return ch.kind === 'glue' || ch.kind === 'lock' ? (ch.params.flap ?? 0) + (ch.kind === 'lock' ? tongue : 0) : 0;
    };
    const base = unfoldSpecOf(d, mat, spec, P);
    let u = unfolding ?? unfold(P, { ...base, flap: flapOf });
    // lay the net, check it as laid, and cut what the engine could not lay (then unfold again)
    const avoid: EdgeKey[] = [];
    let lidIssues: MakeIssue[] = [];
    for (let k = 0; ; k++) {
      if (k) clearMade(d);
      layFold(d, P, spec, u, mat, last, tongue, open);
      solve(d);
      lidIssues = growLids(d, P, spec);
      const bad = k < REPAIRS ? netProblems(d).filter((e) => !avoid.includes(e)) : [];
      if (!bad.length) break;
      avoid.push(...bad);
      u = unfold(P, { ...base, flap: flapOf, avoid: [...avoid] });
    }
    // repairs run out with the net still overlapping itself: said, with the folds to cut (milestone 189; only the
    // export check said it before)
    const left = netProblems(d);
    if (left.length) issues.push({ kind: 'overlap', edges: left });
    issues.push(...lidIssues);
    // the pieces are the net as laid: a split is told by its real count
    const pieces = netGroups(d).filter((g) => d.panels[g[0].panelId]?.src).length;
    for (const issue of u.issues) {
      if (issue.kind === 'split') continue;
      issues.push({ kind: 'unfold', issue });
    }
    const split = u.issues.find((i) => i.kind === 'split');
    // a lid by a cut is a second body, not a split of the first (milestone 137: "lies flat in 2 pieces" was the box
    // and its lid)
    const bodies = spec.lid ? 2 : 1;
    if (pieces > bodies) issues.push({ kind: 'unfold', issue: { kind: 'split', n: pieces, why: split?.kind === 'split' ? split.why : 'overlap' } });
    return { unfolding: u, issues };
  }
  const Pboards = d.sizeAs === 'inside' ? offsetPolyForInside(P, mat.thickness, open) : P;
  const boardFaces = Object.values(Pboards.faces).filter((f) => !open.has(f.key));
  const r = buildBoards(d, Pboards, spec, mat, boardFaces, last, issues);
  r.issues.push(...growLids(d, Pboards, spec));
  if (spec.lid) lidLips(d, Pboards, spec.lid);
  return r;
}

/**
 * Shift every non-open face of `P` outward by `t` so boards placed with `side: -1` (material inward) leave the
 * original polyhedron as the exact **inside** cavity (milestone 127 leftover: *Size is: Inside* for Make boards).
 */
export function offsetPolyForInside(P: Polyhedron, t: number, open: Set<FaceKey> = new Set()): Polyhedron {
  if (!(t > 0)) return P;
  const faceEdges = new Map<FaceKey, Map<string, PEdge>>();
  for (const e of Object.values(P.edges)) {
    (faceEdges.get(e.a) ?? faceEdges.set(e.a, new Map()).get(e.a)!).set(`${e.ea.ring}:${e.ea.i}`, e);
    (faceEdges.get(e.b) ?? faceEdges.set(e.b, new Map()).get(e.b)!).set(`${e.eb.ring}:${e.eb.i}`, e);
  }
  const ringArea = (pts: { x: number; y: number }[]) => pts.reduce((s, p, i) => s + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0) / 2;
  const offsetRing = (fk: FaceKey, ringIdx: number, pts: { x: number; y: number }[]) => {
    const n = pts.length;
    if (n < 3) return pts;
    const em = faceEdges.get(fk);
    const lines = pts.map((a, i) => {
      const b = pts[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
      const ux = dx / L, uy = dy / L;
      const nx = uy, ny = -ux;
      const e = em?.get(`${ringIdx}:${i}`);
      let s = 0;
      if (e) {
        const other = e.a === fk ? e.b : e.a;
        const th = (e.dihedral * Math.PI) / 180;
        const sinT = Math.sin(th), cosT = Math.cos(th);
        if (Math.abs(sinT) > 1e-4) {
          const raw = open.has(other) ? (t * cosT) / sinT : (t * (1 + cosT)) / sinT;
          s = Math.max(-4 * t, Math.min(4 * t, raw));
        }
      }
      return { px: a.x + nx * s, py: a.y + ny * s, dx: ux, dy: uy, nx, ny, s };
    });
    const out = pts.map((p, i) => {
      const l1 = lines[(i - 1 + n) % n], l2 = lines[i];
      const den = l1.dx * l2.dy - l1.dy * l2.dx;
      if (Math.abs(den) < 1e-7) return { x: p.x + l2.nx * l2.s, y: p.y + l2.ny * l2.s };
      const u = ((l2.px - l1.px) * l2.dy - (l2.py - l1.py) * l2.dx) / den;
      return { x: l1.px + u * l1.dx, y: l1.py + u * l1.dy };
    });
    const a0 = ringArea(pts), a1 = ringArea(out);
    if (!out.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)) || a0 * a1 <= 0 || Math.abs(a1) < 1e-4) return pts;
    return out;
  };
  const faces: Polyhedron['faces'] = {};
  for (const [k, f] of Object.entries(P.faces)) {
    if (open.has(k)) {
      faces[k] = f;
      continue;
    }
    const o: V3 = [f.frame.o[0] + t * f.n[0], f.frame.o[1] + t * f.n[1], f.frame.o[2] + t * f.n[2]];
    const outer = offsetRing(k, 0, f.outer);
    const holes = f.holes.map((h, idx) => offsetRing(k, idx + 1, h));
    const area = ringArea(outer) + holes.reduce((s, h) => s + ringArea(h), 0);
    faces[k] = { ...f, frame: { ...f.frame, o }, outer, holes, area };
  }
  const edges: Polyhedron['edges'] = {};
  for (const [k, e] of Object.entries(P.edges)) {
    const fa = faces[e.a];
    const ring = e.ea.ring === 0 ? fa.outer : fa.holes[e.ea.ring - 1];
    const pa = ring?.[e.ea.i], pb = ring?.[(e.ea.i + 1) % ring.length];
    if (!pa || !pb) {
      edges[k] = e;
      continue;
    }
    const p = faceAt(fa, pa), q = faceAt(fa, pb);
    edges[k] = { ...e, p, q, len: v3len(v3sub(q, p)) };
  }
  return { ...P, faces, edges };
}

/** A lid by a cut's lip strip on boards is Make's own, by this prefix and the wall's face key. */
export const LIP_FACE = 'lip/';

/**
 * A lid by a cut on boards gets a lip, so it locates on its box (ONE_FRAME_PLAN.md U3 item 5): a strip glued face to
 * face inside each of the box's walls at the cut, standing up past it into the lid as a telescoping lid's rim does
 * (src/model/lid.ts), half its height on the wall and half above. The lid's walls go round it; each strip stops short
 * of the walls across its ends and their strips (two thicknesses and 1 mm), and stands no higher than the lid's inside.
 * A wall that does not stand across the cut (a slope cut nearly along itself), or too short a strip, gets none.
 */
function lidLips(d: Design, P: Polyhedron, lid: number) {
  const cut = P.faces['cut'];
  if (!cut) return;
  let any = false;
  for (const e of Object.values(P.edges)) {
    const k = e.a === 'cut' ? e.b : e.b === 'cut' ? e.a : null;
    const W = k ? d.panels[boardId(k)] : undefined;
    if (!k || !W || Math.abs(v3dot(P.faces[k].n, cut.n)) > 0.5) continue;
    const t = tOf(d, W.id);
    const rise = Math.min(brimDepth(lid * 2, t), lid - t - 1);
    const down = Math.min(rise, reach(P, k, e) - t - 1);
    const s = 2 * t + 1;
    if (rise < 4 || down < 4 || e.len - 2 * s < 10) continue;
    // in the wall's own coordinates: along the cut, and across it into the wall (towards the face's middle)
    const a = toLocal(W.frame, e.p), b = toLocal(W.frame, e.q);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
    const f = P.faces[k];
    const mid = toLocal(W.frame, faceAt(f, f.outer.reduce((m, q) => ({ x: m.x + q.x / f.outer.length, y: m.y + q.y / f.outer.length }), { x: 0, y: 0 })));
    const sg = (mid.x - a.x) * -uy + (mid.y - a.y) * ux >= 0 ? 1 : -1;
    const nx = -uy * sg, ny = ux * sg;
    const at = (along: number, into: number) => ({ x: a.x + ux * along + nx * into, y: a.y + uy * along + ny * into });
    let pts = [at(s, -rise), at(len - s, -rise), at(len - s, down), at(s, down)];
    const area = pts.reduce((m, q, i) => m + q.x * pts[(i + 1) % 4].y - pts[(i + 1) % 4].x * q.y, 0);
    if (area < 0) pts = pts.reverse();
    const x0 = Math.min(...pts.map((q) => q.x)), y0 = Math.min(...pts.map((q) => q.y));
    const id = placeBoardOn(d, W.id, { face: 1, x: x0, y: y0, rot: 0, pose: 'flat' }, pts.map((q) => ({ x: q.x - x0, y: q.y - y0 })), `lip-${W.id}`);
    d.panels[id].src = { face: `${LIP_FACE}${k}` };
    laminateBoards(d, W.id, id);
    any = true;
  }
  if (any) solve(d);
}

/** Is a face a rectangle, with no holes (a lid grown off one of its edges is a rectangle)? */
export function faceIsRect(f: Polyhedron['faces'][string]): boolean {
  const o = f.outer;
  if (o.length !== 4 || f.holes.length) return false;
  for (let i = 0; i < 4; i++) {
    const a = o[i], b = o[(i + 1) % 4], c = o[(i + 2) % 4];
    const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
    if (Math.abs(ux * vx + uy * vy) > 1e-3 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return false;
  }
  return true;
}

/** A point of a face, in world. */
const faceAt = (f: Polyhedron['faces'][string], q: { x: number; y: number }): V3 => [0, 1, 2].map((i) => f.frame.o[i] + f.frame.u[i] * q.x + f.frame.v[i] * q.y) as V3;

/**
 * Each face made a lid (ONE_FRAME_PLAN.md U3), grown off its hinge's board: a board folded off that edge, as deep as
 * the face reaches back from it, turned to lie where the face is, its other edges free. The closures then close it
 * where it reaches its box (`sealOf`, a box with no tray). It is Make's own (`src`: its face key), so a remake makes it
 * again and the student's work on it is carried as on any made board. A face of any other outline (a gable, a slope
 * of a pyramid) is the same board drawn to the face's outline (`traceFace`), a hinged flap: on card and corrugated its
 * edge farthest from the hinge ends in a tuck flap (milestones 161–163's endings), the rest free. A face with a hole
 * in it, one whose outline a board grown off that hinge cannot follow, or whose hinge is not a made board's free edge,
 * is left open and said. The design is solved.
 */
function growLids(d: Design, P: Polyhedron, spec: MakeSpec): MakeIssue[] {
  const issues: MakeIssue[] = [];
  for (const [k, l] of Object.entries(spec.lids ?? {})) {
    const f = P.faces[k];
    const e = f ? sharedEdge(P, k, l.hinge) : undefined;
    const hingeId = boardId(l.hinge);
    const ref = e && (e.a === l.hinge ? e.ea : e.eb);
    if (!f || !e || !ref || !d.panels[hingeId]) {
      issues.push({ kind: 'lidFace', face: k, why: 'hinge' });
      continue;
    }
    const rect = faceIsRect(f);
    if (!rect && f.holes.length) {
      issues.push({ kind: 'lidFace', face: k, why: 'shape' });
      continue;
    }
    const edge = `e${ref.i}`;
    // a rectangle as deep as it reaches back from the hinge; any other outline as far as its farthest point
    const height = rect ? span(P, k, e) : reach(P, k, e);
    const mid = f.outer.reduce((a, q) => ({ x: a.x + q.x / f.outer.length, y: a.y + q.y / f.outer.length }), { x: 0, y: 0 });
    const at = faceAt(f, mid);
    // the grow that lies where the face is: the turn inside the solid, or its other side, either way up; of those that
    // do, folded, the one whose material lies into the solid, as every made board's does (its dust flaps then fold in
    // under it); boards, the one resting on its walls
    const tol = Math.max(2, 2 * d.material.thickness) + 1;
    let best: { opts: Parameters<typeof growPanel>[3]; gap: number; liked: boolean } | null = null;
    for (const angle of [...new Set([Math.round(e.dihedral * 1000) / 1000, Math.round((360 - e.dihedral) * 1000) / 1000])])
      for (const dir of ['up', 'down'] as const) {
        const opts = { height, angle, dir, kind: 'fold' as const };
        const x: Design = JSON.parse(JSON.stringify(d));
        const g = growPanel(x, hingeId, edge, opts);
        if (!g) continue;
        const L = x.panels[g.panelId];
        const c = toWorld(L.frame, L.w / 2, L.h / 2, 0);
        // a rectangle: its middle on the face's; any other outline: the face's middle in the board's plane, on its
        // side of the hinge (a triangle's middle is a third of the way up, not half)
        const q = toLocal(L.frame, at);
        const off = Math.abs(v3dot(v3sub(at, L.frame.o), matDir(L.frame)));
        const gap = rect ? v3len(v3sub(c, at)) : q.y > 0 && q.y < L.h ? off : Infinity;
        const liked = (v3dot(matDir(L.frame), f.n) < 0) === (spec.as === 'fold');
        const better = !best || (gap < tol) !== (best.gap < tol) ? gap < tol || !best : liked !== best.liked ? liked : gap < best.gap;
        if (better) best = { opts, gap, liked };
      }
    const g = best && best.gap < tol ? growPanel(d, hingeId, edge, best.opts) : null;
    if (!g) {
      issues.push({ kind: 'lidFace', face: k, why: 'hinge' });
      continue;
    }
    const L = d.panels[g.panelId];
    L.src = { face: k };
    if (!rect) {
      solve(d);
      if (!traceFace(d, g.panelId, f)) {
        deletePanel(d, g.panelId);
        issues.push({ kind: 'lidFace', face: k, why: 'shape' });
        continue;
      }
      // the boards round it, which it closes on (its hinge's apart)
      const round = Object.values(P.edges)
        .filter((x) => (x.a === k || x.b === k) && x !== e && x.ea.ring === 0 && x.eb.ring === 0)
        .map((x) => boardId(x.a === k ? x.b : x.a))
        .filter((id, i, all) => d.panels[id] && id !== hingeId && all.indexOf(id) === i);
      if (round.length) d.panels[g.panelId].restsOn = round;
      solve(d);
      tuckFarEdge(d, g.panelId);
      continue;
    }
    if (l.closure) setClosure(d, g.panelId, { style: l.closure });
  }
  solve(d);
  return issues;
}

/** How far a face reaches back from one of its edges: its farthest point's distance from the edge's line. */
function reach(P: Polyhedron, k: FaceKey, e: PEdge): number {
  const f = P.faces[k];
  const u = v3norm(v3sub(e.q, e.p));
  let most = 0;
  for (const q of f.outer) {
    const w = v3sub(faceAt(f, q), e.p);
    const along = v3dot(w, u);
    most = Math.max(most, v3len([w[0] - u[0] * along, w[1] - u[1] * along, w[2] - u[2] * along]));
  }
  return most;
}

/**
 * Draw a board grown off a lid's hinge to its face's outline: the face's corners, in the board's own frame, become
 * its free corners (the hinge's ends its bottom corners, slid along the hinge; two more its top corners) and points
 * inserted on its free edges. Each split of the corners between the top two and the inserts is tried until the
 * board's outline is the face's (within a tenth of a millimetre at every corner). False when none is.
 */
function traceFace(d: Design, id: string, f: Polyhedron['faces'][string]): boolean {
  const B = d.panels[id];
  if (!B || B.sketch.kind !== 'wall') return false;
  const raw = f.outer.map((q) => toLocal(B.frame, faceAt(f, q)));
  const n = raw.length;
  // the hinge's ends: the two lowest corners, next to each other round the outline and level with each other (the face
  // lies on the board's outer face, a board's thickness or so off its frame: measured from them)
  const low = Math.min(...raw.map((q) => q.y));
  let a = -1;
  for (let i = 0; i < n; i++) {
    const p = raw[i], q = raw[(i + 1) % n];
    if (Math.abs(p.y - q.y) < 0.05 && p.y < low + 0.05) a = i;
  }
  if (a < 0) return false;
  const y0 = raw[a].y;
  if (Math.abs(y0) > 2 * tOf(d, id) + 0.5) return false;
  const pts = raw.map((q) => ({ x: q.x, y: q.y - y0 }));
  const b = (a + 1) % n;
  // walk the free corners from the bottom right corner's end round to the bottom left's
  const [left, right] = pts[a].x <= pts[b].x ? [a, b] : [b, a];
  const step = right === b ? 1 : -1;
  const chain: { x: number; y: number }[] = [];
  for (let i = (right + step + n) % n; i !== left; i = (i + step + n) % n) chain.push(pts[i]);
  if (!chain.length) return false;
  const h = Math.max(...chain.map((q) => q.y));
  if (h < 1) return false;
  const want = [pts[left], pts[right], ...chain];
  const close = (es: { a: { x: number; y: number } }[]) =>
    es.length === want.length && want.every((q) => es.some((e) => Math.hypot(e.a.x - q.x, e.a.y - q.y) < 0.1));
  const keep = { w: B.w, h: B.h, sketch: B.sketch };
  B.h = h;
  for (let i = 0; i < chain.length; i++)
    for (let j = i; j < chain.length; j++) {
      const ins: WallInsert[] = [];
      // the board's free edges, from its corners as drawn: e1 (bottom right to top right), e2 (to top left), e3
      const br = { x: pts[right].x, y: 0 }, tr = chain[i], tl = chain[j], bl = { x: pts[left].x, y: 0 };
      const put = (edge: 'e1' | 'e2' | 'e3', from: { x: number; y: number }, to: { x: number; y: number }, qs: { x: number; y: number }[]) => {
        const L = Math.hypot(to.x - from.x, to.y - from.y);
        if (L < 1e-6) return qs.length === 0;
        const u = { x: (to.x - from.x) / L, y: (to.y - from.y) / L };
        // outward of a counter-clockwise outline: the edge's right-hand side
        const out = { x: u.y, y: -u.x };
        let last = 0;
        for (const q of qs) {
          const t = ((q.x - from.x) * u.x + (q.y - from.y) * u.y) / L;
          if (t <= last + 1e-6 || t >= 1 - 1e-6) return false;
          last = t;
          ins.push({ id: `${edge}l${ins.length}`, edge, t, off: (q.x - from.x) * out.x + (q.y - from.y) * out.y });
        }
        return true;
      };
      if (!put('e1', br, tr, chain.slice(0, i)) || !put('e2', tr, tl, chain.slice(i + 1, j)) || !put('e3', tl, bl, chain.slice(j + 1))) continue;
      B.sketch = {
        kind: 'wall',
        corners: { bl: { dx: bl.x, dy: 0 }, br: { dx: br.x - B.w, dy: 0 }, tr: { dx: tr.x - B.w, dy: tr.y - h }, tl: { dx: tl.x, dy: tl.y - h } },
        ...(ins.length ? { inserts: ins } : {}),
      };
      if (close(panelEdges(B))) return true;
    }
  Object.assign(B, keep);
  return false;
}

/** A lid drawn to its face (card, corrugated): its free edge farthest from the hinge ends in a tuck flap, where one can. */
function tuckFarEdge(d: Design, id: string) {
  const B = d.panels[id];
  if (!B) return;
  const free = panelEdges(B).filter((e) => e.key !== 'e0' && Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) >= 10);
  const far = free.sort((x, y) => (y.a.y + y.b.y) / 2 - (x.a.y + x.b.y) / 2)[0];
  if (far) setEnding(d, id, far.key, 'tuck') || setEnding(d, id, far.key, 'plain');
}

/** Lay a fold net: its boards, folds and seams from an unfolding, each joint chosen (the design is not solved). */
function layFold(d: Design, P: Polyhedron, spec: MakeSpec, u: Unfolding, mat: MaterialProfile, last: FaceKey | null, tongue: number, open: Set<FaceKey>) {
  addSeamNet(d, P, {
    folds: u.folds,
    flapOn: u.flapOn,
    flapDepth: u.flapDepth,
    flapTaper: u.flapTaper,
    flapTaperB: u.flapTaperB,
    flapInset: u.flapInset,
    flapInsetB: u.flapInsetB,
    open,
    order: islandOrder(P, u),
    seam: (e) => seamChoice(P, e, mat, last, spec.seams).kind,
  });
  for (const e of Object.values(P.edges)) {
    const c = d.connections[seamId(e.key)];
    if (!c) continue;
    // a hole's wall glued round its rim: a glue flap, as the unfolder fitted it (milestone 186)
    if (c.b.edge === FACE) {
      applyChoice(c, 'glue', {}, 'joint.why.rim');
      continue;
    }
    const role: SeamRole = c.kind === 'fold' ? 'fold' : 'seam';
    const ch = role === 'fold' ? chooseJoint(seamCtx(P, e, mat, role, last)) : seamChoice(P, e, mat, last, spec.seams);
    // the unfolder's flap size (it fitted the net with it) wins over the chooser's; a lock's less its tongue
    // a lock squeezed below the room its tongue needs is glued with the flap the net has room for
    const squeezed = ch.kind === 'lock' && !spec.joints?.[e.key] && c.flap !== null && c.flap - tongue < 3;
    const fitted = c.flap !== null ? (ch.kind === 'lock' && !spec.joints?.[e.key] && !squeezed ? c.flap - tongue : c.flap) : null;
    const params = { ...ch.params, ...(fitted !== null ? { flap: fitted } : {}) };
    if (squeezed) {
      applyChoice(c, 'glue', params, 'joint.why.short');
      continue;
    }
    if (role === 'fold') applyChoice(c, ch.kind === 'fold' ? 'fold' : 'fold', ch.kind === 'fold' ? params : {}, ch.why);
    else {
      const picked = spec.joints?.[e.key];
      applyChoice(c, picked ?? ch.kind, picked ? {} : params, picked ? 'joint.why.yours' : ch.why);
      if (picked) c.picked = true;
    }
    // a flap that found no room in the net: the seam is left plain and listed
    if (role === 'seam' && (c.kind === 'glue' || c.kind === 'lock') && u.issues.some((i) => i.kind === 'flapDropped' && i.edge === e.key)) c.kind = 'butt';
  }
  // a lid by a cut on card (milestone 130): a hem round the lid's rim, so it keeps its shape
  if (mat.kind === 'card')
    for (const e of Object.values(P.edges)) {
      const rim = e.a === 'lid/cut' ? e.b : e.b === 'lid/cut' ? e.a : null;
      if (!rim || !open.has('lid/cut')) continue;
      const p = d.panels[boardId(rim)];
      const ref = e.a === rim ? e.ea : e.eb;
      if (!p || ref.ring !== 0) continue;
      (p.edgeFlaps ??= []).push({ id: `${MADE_HEM}${ref.i}`, edge: `e${ref.i}`, len: Math.min(10, Math.max(6, e.len / 6)), angle: 180, dir: 'in' });
    }

}

/** Build from boards: a board on each face, corners joined and chosen. */
function buildBoards(d: Design, P: Polyhedron, spec: MakeSpec, mat: MaterialProfile, faces: Polyhedron['faces'][string][], last: FaceKey | null, issues: MakeIssue[]): MakeResult {
  // boards: one on each face, material inward; corners joined as for any box, then chosen.
  // A face's inner ring is one of two things (SHAPES_STUDIO_PLAN.md E1). A hole's rim: the wall from it goes into the
  // solid (an outside corner, under 180°); those walls meet the boards round the hole along its rim, where no corner
  // joint can be cut: they are left out and listed (the hole stays a cut-out). A boss's foot: the wall stands out of
  // the face (an inside corner, over 180°); its walls are boards like any other, standing on the host board's outer
  // face, glued there edge to face, and the host board is whole under it.
  const rings = rimRings(P);
  const walls = faces.filter((f) => rings.holeWalls.has(f.key)).map((f) => f.key);
  if (walls.length) issues.push({ kind: 'holeWall', n: walls.length });
  // no face faces up: no board can go in last from outside
  if (!last) issues.push({ kind: 'noLast' });
  const ids: Record<FaceKey, string> = {};
  const order = faces.filter((f) => !walls.includes(f.key)).map((f) => f.key).sort((a, b) => (a === last ? 1 : b === last ? -1 : Math.abs(P.faces[b].area) - Math.abs(P.faces[a].area) || (a < b ? -1 : 1)));
  // boards that meet at a point, or at an edge too sharp or too flat for a joint: the smaller is trimmed where it
  // would run into the other (milestone 187); an edge that takes a joint is cut back by its joint
  const relief = boardReliefs(P, order, mat.thickness, jointable, 0.05, rings.pairs);
  for (const k of order) {
    const f = P.faces[k];
    const r = relief[k];
    // a boss's foot is no hole in the board it stands on
    const feet = rings.feet.get(k);
    const holes = feet ? f.holes.filter((_, i) => !feet.has(i + 1)) : f.holes;
    const base = { id: boardId(k), name: `${d.order.length + 1}`, frame: f.frame, side: -1 as const, holes, src: k };
    // a trimmed outline the board refuses (not simple): the face as it is, never a lost board
    const id = (r && addFreePanel(d, { ...base, outer: r.outer, edgeIds: r.edgeIds })) || addFreePanel(d, { ...base, outer: f.outer });
    if (id) ids[k] = id;
  }
  solve(d);
  autoConnect(d);
  // a boss's walls and the board they stand on: joined below, glued edge to face, never by the general search's corner
  for (const c of Object.values(d.connections)) {
    const fa = d.panels[c.a.panelId]?.src?.face, fb = d.panels[c.b.panelId]?.src?.face;
    if (fa && fb && rings.pairs.has(fa < fb ? `${fa}|${fb}` : `${fb}|${fa}`)) delete d.connections[c.id];
  }
  // each corner: which face-graph edge it is, then the chooser's joint
  const edgeOfPair = new Map<string, PEdge[]>();
  for (const e of Object.values(P.edges)) {
    const pa = ids[e.a], pb = ids[e.b];
    if (!pa || !pb) continue;
    const key = pa < pb ? `${pa}|${pb}` : `${pb}|${pa}`;
    edgeOfPair.set(key, [...(edgeOfPair.get(key) ?? []), e]);
  }
  const joined = new Set<EdgeKey>();
  for (const c of Object.values(d.connections)) {
    if (c.grown) continue;
    const key = c.a.panelId < c.b.panelId ? `${c.a.panelId}|${c.b.panelId}` : `${c.b.panelId}|${c.a.panelId}`;
    const es = edgeOfPair.get(key);
    if (!es) continue;
    // the face-graph edge this corner runs along (the panels share one line per edge)
    const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
    const e = es.find((x) => {
      const ea = x.a === A.src?.face ? x.ea : x.eb, eb = x.a === A.src?.face ? x.eb : x.ea;
      return `e${ea.i}` === (findEdge(A, c.a.edge)?.key ?? c.a.edge) || `e${eb.i}` === (findEdge(B, c.b.edge)?.key ?? c.b.edge);
    }) ?? es[0];
    // an edge on a face at an angle no corner joint takes (the general joiner found where a trimmed board stands on
    // the other): left to the glued butt below, never an ordinary joint, which would be broken there (milestone 189)
    if ((c.a.edge === FACE || c.b.edge === FACE) && !jointable(e) && Object.values(relief).some((r) => r.butts.some((b) => b.edge === e.key))) {
      delete d.connections[c.id];
      continue;
    }
    joined.add(e.key);
    c.src = e.key;
    const picked = spec.joints?.[e.key];
    const ch = chooseJoint(seamCtx(P, e, mat, 'corner', last));
    applyChoice(c, picked ?? ch.kind, picked ? {} : ch.params, picked ? 'joint.why.yours' : ch.why);
    if (picked) c.picked = true;
    // an edge glued on a face (an inside corner past a joint's range, twin spheres' waist): the glued edge-to-face
    // seam, which cuts nothing and so never breaks; as a plain corner butt it had no geometry off the square
    // (milestone 189)
    if (c.kind === 'butt' && (c.a.edge === FACE || c.b.edge === FACE)) {
      if (c.a.edge === FACE) [c.a, c.b] = [c.b, c.a];
      c.seam = true;
    }
    // the board that closes last carries the tabs, so it drops in from outside
    if (c.kind === 'tabslot' && last && ids[last] === c.b.panelId) [c.a, c.b] = [c.b, c.a];
    c.auto = false;
  }
  // an edge that takes a joint which the general search did not find (both its boards trimmed where they meet others,
  // their edges no longer the same length): joined from the face graph, which knows it is a corner (milestone 189)
  for (const e of Object.values(P.edges)) {
    const pa = ids[e.a], pb = ids[e.b];
    if (!pa || !pb || joined.has(e.key) || e.ea.ring || e.eb.ring || !jointable(e)) continue;
    const ka = `e${e.ea.i}`, kb = `e${e.eb.i}`;
    if (!findEdge(d.panels[pa], ka) || !findEdge(d.panels[pb], kb)) continue;
    const cid = connectSeam(d, { type: 'corner', a: { panelId: pa, edge: ka }, b: { panelId: pb, edge: kb }, overlapping: false }, undefined, false);
    const c = cid ? d.connections[cid] : undefined;
    if (!c) continue;
    if (c.broken) {
      delete d.connections[c.id];
      continue;
    }
    c.src = e.key;
    const picked = spec.joints?.[e.key];
    const ch = chooseJoint(seamCtx(P, e, mat, 'corner', last));
    applyChoice(c, picked ?? ch.kind, picked ? {} : ch.params, picked ? 'joint.why.yours' : ch.why);
    if (picked) c.picked = true;
    c.auto = false;
    joined.add(e.key);
  }
  // an edge too sharp or too flat for a joint, where one board was trimmed to stand on the other's inside face: glued
  // there edge to face (milestone 187)
  for (const [k, r] of Object.entries(relief))
    for (const b of r.butts) {
      const e = P.edges[b.edge];
      const A = d.panels[ids[k]], B = d.panels[ids[b.on]];
      if (!e || !A || !B || joined.has(e.key)) continue;
      const edge = buttEdge(A, B, e, tOf(d, B.id));
      if (!edge) continue;
      const id = `s:${e.key}`;
      d.connections[id] = { id, kind: 'butt', pref: 'butt', a: { panelId: A.id, edge }, b: { panelId: B.id, edge: FACE }, grown: false, angle: e.dihedral, dir: 'up', offset: 0, fingers: null, tabs: null, flap: null, foldDir: 'valley', auto: false, seam: true, src: e.key, why: 'joint.why.outsideAngle' };
      joined.add(e.key);
    }
  // a boss's walls: each foot on the board it stands on (E1), held by tabs through slots in it where the material
  // and the foot's length allow (`bossJoint`), else glued edge to face; the student's pick (tabs or glued) wins
  const feet: string[] = [];
  for (const e of rings.boss) {
    const host = e.ea.ring > 0 ? e.a : e.b, wall = host === e.a ? e.b : e.a;
    const A = d.panels[ids[wall]], B = d.panels[ids[host]];
    if (!A || !B || joined.has(e.key)) continue;
    const ref = wall === e.a ? e.ea : e.eb;
    const edge = findEdge(A, `e${ref.i}`)?.key;
    if (!edge) continue;
    const id = `s:${e.key}`;
    const picked = spec.joints?.[e.key];
    const ch = picked === 'tabslot' || picked === 'butt' ? { kind: picked, params: picked === 'tabslot' ? { tabs: bossJoint(mat, e.len, 90).params.tabs ?? 1 } : {}, why: 'joint.why.yours' as MsgKey } : bossJoint(mat, e.len, 360 - e.dihedral);
    d.connections[id] = { id, kind: ch.kind, pref: ch.kind, a: { panelId: A.id, edge }, b: { panelId: B.id, edge: FACE }, grown: false, angle: e.dihedral, dir: 'up', offset: 0, fingers: null, tabs: null, flap: null, foldDir: 'valley', auto: false, ...(ch.kind === 'butt' ? { seam: true as const } : {}), ...ch.params, src: e.key, why: ch.why, ...(picked === ch.kind ? { picked: true as const } : {}) };
    if (ch.kind === 'tabslot') feet.push(id);
    joined.add(e.key);
  }
  // E2 follow-up: non-hole solid inner-ring walls (such as a torus's inner bore) are boards glued edge-to-face onto
  // their host face's inside surface instead of being skipped as hole walls
  for (const e of rings.inner) {
    const host = e.ea.ring > 0 ? e.a : e.b, wall = host === e.a ? e.b : e.a;
    const A = d.panels[ids[wall]], B = d.panels[ids[host]];
    if (!A || !B || joined.has(e.key)) continue;
    const ref = wall === e.a ? e.ea : e.eb;
    const edge = findEdge(A, `e${ref.i}`)?.key;
    if (!edge) continue;
    const id = `s:${e.key}`;
    d.connections[id] = { id, kind: 'butt', pref: 'butt', a: { panelId: A.id, edge }, b: { panelId: B.id, edge: FACE }, grown: false, angle: e.dihedral, dir: 'up', offset: 0, fingers: null, tabs: null, flap: null, foldDir: 'valley', auto: false, seam: true, src: e.key, why: 'joint.why.outsideAngle' };
    joined.add(e.key);
  }
  if (feet.length) {
    solve(d);
    // tabs that cannot be cut there (a slot past the host board's edge, or too near it): glued edge to face instead
    let back = false;
    for (const id of feet) {
      const c = d.connections[id];
      if (jointWorks(d, c)) continue;
      Object.assign(c, { kind: 'butt', pref: 'butt', tabs: null, seam: true, why: 'joint.why.boss' });
      delete c.picked;
      back = true;
    }
    if (back) solve(d);
  }
  for (const e of Object.values(P.edges))
    if (ids[e.a] && ids[e.b] && !joined.has(e.key) && e.ea.ring === 0 && e.eb.ring === 0) issues.push({ kind: 'corner', edge: e.key, dihedral: e.dihedral });
  solve(d);
  return { issues };
}

/**
 * The inner rings of a face graph's faces, told apart (SHAPES_STUDIO_PLAN.md E1 + E2 follow-up):
 * - a real hole's rim (`hole:` face key parts), whose wall goes into the solid (`dihedral <= 180°`);
 * - a solid inner-ring wall (`inner`, e.g. a torus bore), whose wall goes into the solid (`dihedral <= 180°`) without being a `hole:`;
 * - a boss's foot (`boss`), whose wall stands out of the face (`dihedral > 180°`).
 */
export function rimRings(P: Polyhedron): { boss: PEdge[]; inner: PEdge[]; feet: Map<FaceKey, Set<number>>; pairs: Set<string>; holeWalls: Set<FaceKey> } {
  const boss: PEdge[] = [];
  const inner: PEdge[] = [];
  const holeWalls = new Set<FaceKey>();
  const byRing = new Map<string, boolean>();
  const isHole = (key: FaceKey) => keyParts(key.replace(/^lid\//, '').replace(/\*\d+$/, '')).every((p) => p.startsWith('hole:'));
  for (const e of Object.values(P.edges)) {
    if (!e.ea.ring === !e.eb.ring) continue;
    const [host, ring, wall] = e.ea.ring > 0 ? [e.a, e.ea.ring, e.b] : [e.b, e.eb.ring, e.a];
    const isBoss = e.dihedral > 180 + 1e-6;
    if (isBoss) boss.push(e);
    else if (isHole(wall)) holeWalls.add(wall);
    else inner.push(e);
    const k = `${host}\u0000${ring}`;
    byRing.set(k, (byRing.get(k) ?? true) && isBoss);
  }
  const feet = new Map<FaceKey, Set<number>>();
  for (const [k, all] of byRing) {
    if (!all) continue;
    const [host, ring] = k.split('\u0000');
    (feet.get(host) ?? feet.set(host, new Set()).get(host)!).add(Number(ring));
  }
  const pairs = new Set<string>();
  for (const e of [...boss, ...inner]) pairs.add(e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`);
  const wallOf = (e: PEdge) => (e.ea.ring > 0 ? e.b : e.a);
  // a wall that is also a hole's wall elsewhere stays left out (the hole's rim cannot be joined)
  return { boss: boss.filter((e) => !holeWalls.has(wallOf(e))), inner: inner.filter((e) => !holeWalls.has(wallOf(e))), feet, pairs, holeWalls };
}

/** Does a board corner along e take a joint (30–150°; an inside corner, past 180°, read from its other side): its boards are not trimmed. */
const jointable = (e: PEdge) => {
  const a = e.dihedral > 180 ? 360 - e.dihedral : e.dihedral;
  return a >= MIN_CORNER - 1e-6 && a <= MAX_CORNER + 1e-6;
};

/** The edge of trimmed board A that stands on board B's inside face along face-graph edge e (its longest such), or null. */
function buttEdge(A: Panel, B: Panel, e: PEdge, tB: number): string | null {
  const m = matDir(B.frame);
  const dir = v3norm(v3sub(e.q, e.p));
  let best: string | null = null, bl = 1;
  for (const x of panelEdges(A)) {
    const [w0, w1] = edgeWorld(A, x.key);
    const L = v3len(v3sub(w1, w0));
    if (L <= bl || Math.abs(v3dot(v3sub(w1, w0), dir)) / L < 0.99) continue;
    // its outer corners lie within B's thickness of B's inside face (the trim stops it there, at any angle)
    const depth = (w: V3) => v3dot(v3sub(w, B.frame.o), m);
    if ([w0, w1].every((w) => depth(w) > -0.05 && depth(w) < 2 * tB + 0.05)) (best = x.key), (bl = L);
  }
  return best;
}

/**
 * The material or thickness changed (R6): every made joint the student did not pick is
 * chosen again for the new material. Returns how many changed kind.
 */
export function rechooseJoints(d: Design, P: Polyhedron): number {
  if (!d.make) return 0;
  const mat = d.material;
  const open = new Set(d.make.open ?? []);
  const last = closingFace(Object.values(P.faces).filter((f) => !open.has(f.key)).map((f) => ({ key: f.key, n: f.n, area: f.area })));
  let changed = 0;
  for (const c of Object.values(d.connections)) {
    // a hole's wall stays glued round its rim
    if (!c.src || c.picked || c.b.edge === FACE) continue;
    const e = P.edges[c.src];
    if (!e) continue;
    const role: SeamRole = d.make.as === 'boards' ? 'corner' : c.kind === 'fold' && c.seam ? 'fold' : 'seam';
    const ch = chooseJoint(seamCtx(P, e, mat, role, last));
    // a fold stays a fold (the net is not re-cut by a change of board); its crease may change
    const kind = role === 'fold' ? 'fold' : ch.kind;
    if (kind !== c.kind) changed++;
    for (const k of ['fingers', 'tabs', 'crease'] as const) delete c[k];
    if (role === 'fold') applyChoice(c, 'fold', ch.kind === 'fold' ? ch.params : {}, ch.why);
    else applyChoice(c, kind, { ...ch.params, ...(c.seam && c.flap !== null && (kind === 'glue' || kind === 'lock') ? { flap: Math.min(c.flap, ch.params.flap ?? c.flap) } : {}) }, ch.why);
  }
  solve(d);
  return changed;
}

/**
 * Detach (milestone 129, one way): the made model becomes a plain box design. The shapes,
 * the Make spec and every key go; the boards and joints stay as they are (a seam keeps
 * laying out as a seam). Its undo restores the link.
 */
export function detach(d: Design) {
  delete d.make;
  delete d.outcome;
  delete d.kind;
  delete d.sculpt;
  for (const id of d.order) delete d.panels[id]?.src;
  for (const c of Object.values(d.connections)) {
    delete c.src;
    delete c.why;
    delete c.picked;
  }
}

export { cornerFit };

/** A board's outward normal (its frame's u × v). */
function normalOf(p: Panel): [number, number, number] {
  const { u, v } = p.frame;
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}
