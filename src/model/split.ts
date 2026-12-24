// Splitting a net into pieces (milestone 69, PACKAGING_PLAN.md §9.1).
//
// A net may be cut at any grown fold, except a closure's hinge and a fold with
// a radius (a band). A cut fold becomes the joint a wall cut as its own piece
// already gets: a glue flap, or for a tray wall the design's wall-to-base joint
// (`ownKind`). Cuts come from three places:
//   - the student's pin on the fold (`Connection.cut`: 'cut' or 'keep');
//   - the app, when a net does not fit its sheet (`Connection.autoCut`): kept
//     until the net would fit whole again, never re-planned behind the
//     student's back (§4.6 rule 5);
//   - *Save material* (`planSaveMaterial`), which proposes cuts that lower the
//     sheets (then the sheet area) the layout takes; applied, they are pins.
import type { Connection, ConnectionKind, Design, P2 } from './types';
import type { Xform2 } from '../geom/types';
import { applyX, composeX, contourArea, flattenContour, IDENTITY, invertPoint } from '../geom/vec';
import { findEdge, panelEdges } from './edges';
import { extrasByPanel } from './geometry';
import { matIdOf, matOf, profileOf } from './materials';
import { grownFoldXform, netFolds, pieceKeyOf } from './pieces';
import { constructionSet } from './place';
import { bandOf } from './bands';
import { closureId } from './closures';
import { noGlue, ownKind } from './flatnet';
import { wingStrip } from './wings';
import { heldBy } from './foldover';
import { pack, quantityRoot } from './pack';
import { layoutOf, type Laid } from './layout';
import { leftOn } from './leftovers';
import { leftoversFor, sheetAt } from './sheets';

export type SplitMode = 'must' | 'save' | 'never';
export const splitMode = (d: Design): SplitMode => d.split ?? 'must';

/** A fold that may be cut: grown, a crease (not a band), not a closure's hinge, both edges there. */
export function canCut(d: Design, c: Connection): boolean {
  if (!c.grown || c.wing || c.broken || !(c.kind === 'fold' || c.split)) return false;
  if ((c.radius ?? 0) > 0 || d.connections[closureId(c.b.panelId)]) return false;
  const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
  if (!A || !B || !findEdge(A, c.a.edge) || !findEdge(B, c.b.edge)) return false;
  return c.split || !bandOf(d, c);
}

/** Is this fold to be cut (the student's pin first)? */
function wantsCut(d: Design, c: Connection): boolean {
  if (c.cut) return c.cut === 'cut';
  return !!c.autoCut && splitMode(d) !== 'never';
}

/** The joint a cut fold's two parts are joined with. */
export function cutKind(d: Design, c: Connection): ConnectionKind {
  // a tray wall: the design's wall-to-base joint; any other grown panel keeps its place on the edge with a glue flap
  return c.trayId ? ownKind(d, c.a.panelId, c.b.panelId) : noGlue(d, matOf(d, c.b.panelId).kind) ? 'lock' : 'glue';
}

/**
 * During `solve`, once a grown joint's kind is fitted: a fold to be cut takes
 * its cut kind (and is marked `split`).
 */
export function applyCut(d: Design, c: Connection) {
  delete c.split;
  if (c.kind !== 'fold' || !wantsCut(d, c) || !canCut(d, c)) return;
  c.kind = cutKind(d, c);
  c.split = true;
}

// ---------------------------------------------------------------- whole nets

type VFold = { id: string; parent: string; child: string; xf: Xform2 };
/** A net as it would be with every cut fold folded: its panels (from the root) and the folds joining them. */
type Whole = { root: string; panels: { id: string; xf: Xform2; via?: string; parent?: string }[] };

/** The nets with every cut fold folded again (student cuts included). */
function wholeNets(d: Design): Whole[] {
  const folds: VFold[] = [];
  for (const f of netFolds(d)) {
    const xf = f.xf(d);
    if (xf) folds.push({ id: f.id, parent: f.parent, child: f.child, xf });
  }
  for (const c of Object.values(d.connections)) if (c.split && canCut(d, c)) folds.push({ id: c.id, parent: c.a.panelId, child: c.b.panelId, xf: grownFoldXform(d, c) });
  const guides = constructionSet(d);
  const seen = new Set<string>();
  const out: Whole[] = [];
  const grow = (id: string) => {
    const panels: Whole['panels'] = [{ id, xf: IDENTITY }];
    seen.add(id);
    for (let i = 0; i < panels.length; i++)
      for (const f of folds) {
        if (f.parent !== panels[i].id || seen.has(f.child) || guides.has(f.child)) continue;
        panels.push({ id: f.child, xf: composeX(panels[i].xf, f.xf), via: f.id, parent: panels[i].id });
        seen.add(f.child);
      }
    out.push({ root: id, panels });
  };
  for (const id of d.order) if (d.panels[id] && !seen.has(id) && !guides.has(id) && !folds.some((f) => f.child === id)) grow(id);
  for (const id of d.order) if (d.panels[id] && !seen.has(id) && !guides.has(id)) grow(id);
  return out;
}

/** The strips of corner bands (milestone 64) a wall carries past its end, by wall: drawn with the net, not as joint geometry. */
function wingPoints(d: Design): Map<string, P2[]> {
  const out = new Map<string, P2[]>();
  for (const c of Object.values(d.connections)) {
    if (!c.wing) continue;
    const s = wingStrip(d, c);
    if (s) out.set(s.parent, [...(out.get(s.parent) ?? []), ...s.strip]);
  }
  return out;
}

/** Each panel's outline points (panel-local), with the flaps and tabs joints add to it and the bands it carries. */
function panelPoints(d: Design): (id: string) => P2[] {
  const extras = extrasByPanel(d);
  const wings = wingPoints(d);
  const cache = new Map<string, P2[]>();
  return (id) => {
    let pts = cache.get(id);
    if (!pts) {
      const p = d.panels[id];
      pts = p ? panelEdges(p).map((e) => e.a) : [];
      for (const poly of extras.get(id)?.adds ?? []) pts = pts.concat(poly);
      pts = pts.concat(wings.get(id) ?? []);
      cache.set(id, pts);
    }
    return pts;
  };
}

export type Part = { root: string; panels: string[]; w: number; h: number; mat: string; via?: string; q: number };

/** The parts a whole net falls into with `cuts` cut, each measured in its own root's frame. */
function partsOf(d: Design, net: Whole, cuts: Set<string>, pts: (id: string) => P2[]): Part[] {
  const parts = new Map<string, Part>();
  const xfOf = new Map(net.panels.map((p) => [p.id, p.xf]));
  const partOf = new Map<string, string>();
  for (const p of net.panels) {
    // a panel reached over a cut fold starts a part; any other is in its parent's
    const parentPart = p.via && !cuts.has(p.via) ? partOf.get(p.parent!) : undefined;
    const r = parentPart ?? p.id;
    partOf.set(p.id, r);
    if (!parts.has(r)) parts.set(r, { root: r, panels: [], w: 0, h: 0, mat: matIdOf(d, r), via: p.via && cuts.has(p.via) ? p.via : undefined, q: Math.max(1, d.pieces[net.root]?.quantity ?? 1) });
    parts.get(r)!.panels.push(p.id);
  }
  for (const part of parts.values()) {
    const rx = xfOf.get(part.root)!;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of part.panels) {
      const xf = xfOf.get(id)!;
      for (const q of pts(id)) {
        const w = invertPoint(rx, applyX(xf, q));
        if (w.x < x0) x0 = w.x;
        if (w.x > x1) x1 = w.x;
        if (w.y < y0) y0 = w.y;
        if (w.y > y1) y1 = w.y;
      }
    }
    part.w = x1 > x0 ? x1 - x0 : 0;
    part.h = y1 > y0 ? y1 - y0 : 0;
  }
  return [...parts.values()];
}

/** How far (mm) a part is from fitting inside its sheet's margin, turned where the grain allows. */
function overflow(d: Design, p: Part): number {
  const m = profileOf(d, p.mat);
  const W = m.sheetW - 2 * d.sheetMargin, H = m.sheetH - 2 * d.sheetMargin;
  const o0 = Math.max(0, p.w - W) + Math.max(0, p.h - H);
  const turn = m.grain === 'none' || !!d.allowRotate;
  return turn ? Math.min(o0, Math.max(0, p.h - W) + Math.max(0, p.w - H)) : o0;
}

/** The folds of a whole net the app may cut (not pinned either way). */
function freeFolds(d: Design, net: Whole): string[] {
  return net.panels.flatMap((p) => {
    const c = p.via ? d.connections[p.via] : undefined;
    return c && !c.cut && canCut(d, c) ? [c.id] : [];
  });
}

const totalOver = (d: Design, parts: Part[]) => parts.reduce((s, p) => s + overflow(d, p), 0);

/** The cuts that make a net fit its sheet, starting from `start` (kept where they still help). */
function fitNet(d: Design, net: Whole, fixed: Set<string>, start: string[], pts: (id: string) => P2[]): string[] {
  const free = freeFolds(d, net);
  let cur = start.filter((id) => free.includes(id));
  const over = (cs: string[]) => totalOver(d, partsOf(d, net, new Set([...fixed, ...cs]), pts));
  const prune = () => {
    // a cut that no longer helps goes
    for (const id of [...cur].sort()) {
      const without = cur.filter((x) => x !== id);
      if (over(without) <= over(cur) + 1e-6) cur = without;
    }
  };
  prune();
  for (let it = 0; it < free.length && over(cur) > 1e-6; it++) {
    let best: { id: string; o: number; big: number } | null = null;
    for (const id of free) {
      if (cur.includes(id)) continue;
      const parts = partsOf(d, net, new Set([...fixed, ...cur, id]), pts);
      const o = totalOver(d, parts);
      const big = Math.max(...parts.map((p) => p.w * p.h));
      if (!best || o < best.o - 1e-6 || (Math.abs(o - best.o) <= 1e-6 && (big < best.big - 1e-6 || (Math.abs(big - best.big) <= 1e-6 && id < best.id)))) best = { id, o, big };
    }
    if (!best || best.o >= over(cur) - 1e-6) break;
    cur = [...cur, best.id];
  }
  prune();
  return cur.sort();
}

/**
 * After a solve: cut nets that do not fit their sheet (and uncut those that
 * fit whole again), unless the design says never. Returns true when it changed
 * a cut (the design is then solved again).
 */
export function fitSplit(d: Design): boolean {
  const mode = splitMode(d);
  const had = Object.values(d.connections).filter((c) => c.autoCut);
  if (mode === 'never') {
    for (const c of had) delete c.autoCut;
    return had.some((c) => c.split);
  }
  const nets = wholeNets(d);
  // the quick look: every net inside its sheet and nothing cut by the app. It measures what the
  // cut plan cuts, flaps and lips included: an outline with a fixed allowance for them called a
  // card box with a tuck lid "fitting" when its lip and dust flaps took it a few mm over the sheet
  const pts = panelPoints(d);
  if (!had.length && nets.every((n) => partsOf(d, n, new Set(), pts).every((p) => overflow(d, p) <= 0))) return false;
  const fixed = new Set(Object.values(d.connections).filter((c) => c.cut === 'cut' && c.split).map((c) => c.id));
  const want = new Set<string>();
  for (const net of nets) {
    const start = net.panels.filter((p) => p.via && d.connections[p.via]?.autoCut).map((p) => p.via!);
    for (const id of fitNet(d, net, fixed, start, pts)) want.add(id);
  }
  let changed = false;
  for (const c of Object.values(d.connections)) {
    const w = want.has(c.id);
    if (w && !c.autoCut) (c.autoCut = true), (changed = true);
    else if (!w && c.autoCut) {
      delete c.autoCut;
      // a stale flag on a fold it never cut changes nothing
      if (c.split && !c.cut) changed = true;
    }
  }
  return changed;
}

// ---------------------------------------------------------------- Save material

/** What a layout costs: sheets, the sheet area it takes, pieces, glue joints, cut length. */
export type Yield = { sheets: number; area: number; pieces: number; glue: number };

/** Rough layout of parts as boxes (the bounding-box packer): sheets and the area they take. */
function boxLayout(d: Design, parts: Part[]): { sheets: number; area: number } {
  const copies = parts.flatMap((p) => {
    return Array.from({ length: p.q }, (_, i) => ({ key: `${p.root}#${i}`, pieceKey: p.root, copy: i, contours: [], w: p.w, h: p.h, origin: { x: 0, y: 0 }, panels: [], mat: p.mat }));
  });
  const pl = pack({ ...d, placements: {} }, copies);
  return layoutCost(d, copies, pl);
}

/**
 * Sheets a layout takes and the area it covers: whole sheets, then the used part of each material's last sheet (`kept`:
 * the part of it left once the largest rectangle worth keeping is taken off). Leftovers the design is cut from are free.
 */
export function layoutCost(d: Design, copies: { key: string; w: number; h: number }[], pl: Record<string, { sheet: number; x: number; y: number; rot: number; mat?: string }>, kept?: (mat: string | undefined, sheet: number) => number): { sheets: number; area: number } {
  const last = new Map<string, number>();
  for (const p of Object.values(pl)) last.set(p.mat ?? '', Math.max(last.get(p.mat ?? '') ?? 0, p.sheet));
  let sheets = 0, area = 0;
  for (const [mat, n] of last) {
    const m = profileOf(d, mat || undefined), free = leftoversFor(d, mat || undefined).length;
    if (n < free) continue;
    sheets += n + 1 - free;
    area += (n - free) * m.sheetW * m.sheetH;
    // the used band of the last sheet: from its top edge (the packer fills from the top-left) to the lowest piece
    let low = m.sheetH;
    for (const c of copies) {
      const p = pl[c.key];
      if (!p || (p.mat ?? '') !== mat || p.sheet !== n) continue;
      low = Math.min(low, p.y);
    }
    const band = m.sheetW * (m.sheetH - low);
    area += kept ? Math.min(band, m.sheetW * m.sheetH - kept(mat || undefined, n)) : band;
  }
  return { sheets, area };
}

export type SavePlan = {
  /** Folds to cut. */
  cuts: string[];
  before: Yield;
  after: Yield;
};

/**
 * Glue joints in what is cut: joints held by a glue flap (a rounded corner's
 * glued lip among them) and lids closed with glue, once for each copy cut.
 * Finger joints, tabs, slit locks, keys and folds hold without glue. (It
 * counted every joint that was not a fold: a plywood finger box had "4 glue
 * joints", a glue-free slit-lock tray too, glued corners none.)
 */
export function joints(d: Design): number {
  const guides = constructionSet(d);
  const copies = (id: string) => Math.max(1, d.pieces[quantityRoot(d, pieceKeyOf(d, id))]?.quantity ?? 1);
  let n = 0;
  for (const c of Object.values(d.connections)) {
    if (guides.has(c.a.panelId) || guides.has(c.b.panelId) || !d.panels[c.a.panelId]) continue;
    // an ear a rolled wall holds between its layers is not glued (pacxio's fefco_0427), nor the foot of a divider held
    // by its ends alone
    const glued = (c.kind === 'glue' && !heldBy(d, c) && c.geom?.dividerNote !== 'endsOnly') || (c.kind === 'closure' && [c.a.panelId, c.b.panelId].some((id) => d.closures?.[id]?.style === 'glued'));
    if (glued) n += copies(c.a.panelId);
  }
  return n;
}

/**
 * *Save material*: look for folds to cut so the layout takes fewer sheets
 * (then less sheet area), with as few cuts as that takes. A beam search over
 * the nets' folds, scored with the parts' boxes; the answer is then checked by
 * solving the design with the cuts and laying it out as the sheet meter does.
 * `measure` lays out a solved design (nested, as it is cut).
 * Null when no cut saves anything.
 */
export function planSaveMaterial(d: Design, solveFn: (d: Design) => void, measure: (d: Design) => Yield = measureYield): SavePlan | null {
  const nets = wholeNets(d);
  const pts = panelPoints(d);
  const fixed = new Set(Object.values(d.connections).filter((c) => c.split).map((c) => c.id));
  const free = nets.flatMap((n) => freeFolds(d, n)).filter((id) => !fixed.has(id));
  if (!free.length) return null;
  const score = (cuts: string[]) => {
    const set = new Set([...fixed, ...cuts]);
    const parts = nets.flatMap((n) => partsOf(d, n, set, pts));
    const over = totalOver(d, parts);
    const { sheets, area } = boxLayout(d, parts);
    return { cuts, key: [over > 1e-6 ? 1 : 0, sheets, Math.round(area / 100), cuts.length] };
  };
  const better = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };
  const start = score([]);
  let best = start;
  // each better answer found on the way: by its true shapes an earlier one can take less board than the last
  const found: string[][] = [];
  let beam = [start];
  const seen = new Set<string>(['']);
  for (let depth = 0; depth < 3; depth++) {
    const next: typeof beam = [];
    for (const s of beam)
      for (const id of free) {
        if (s.cuts.includes(id)) continue;
        const cuts = [...s.cuts, id].sort();
        const k = cuts.join(',');
        if (seen.has(k)) continue;
        seen.add(k);
        next.push(score(cuts));
      }
    next.sort((a, b) => (better(a.key, b.key) ? -1 : better(b.key, a.key) ? 1 : 0));
    beam = next.slice(0, 3);
    for (const b of beam) if (better(b.key, start.key)) found.push(b.cuts);
    if (beam[0] && better(beam[0].key, best.key)) best = beam[0];
    if (!beam.length) break;
  }
  if (!best.cuts.length) return null;
  // checked for real: solved with the cuts, laid out
  const before = measure(d);
  // fewer sheets, or at least a twentieth of a sheet less
  const enough = 0.05 * d.material.sheetW * d.material.sheetH;
  let plan: SavePlan | null = null;
  for (const cuts of [best.cuts, ...found.filter((x) => x !== best.cuts)].slice(0, CHECKED)) {
    const probe = structuredClone(d) as Design;
    for (const id of cuts) if (probe.connections[id]) probe.connections[id].cut = 'cut';
    probe.placements = Object.fromEntries(Object.entries(probe.placements).filter(([, p]) => p.manual && !p.nested));
    solveFn(probe);
    const after = measure(probe);
    const than = plan?.after ?? before;
    if (after.sheets < than.sheets || (after.sheets === than.sheets && after.area < than.area - enough)) plan = { cuts, before, after };
  }
  return plan;
}
/** How many of the search's answers are laid out for real. */
const CHECKED = 4;

/** A solved design's yield as its pieces are laid out to be cut. */
export function measureYield(d: Design): Yield {
  const { copies, placements } = layoutOf(d);
  const { sheets, area } = layoutCost(d, copies, placements, (mat, n) => leftOn(d, copies, placements, mat, n, 1).reduce((a, r) => a + r.w * r.h, 0));
  return { sheets, area, pieces: copies.length, glue: joints(d) };
}

/** The yield report (§9.3): whole sheets, leftovers cut from, percent of them used, total cut length (mm), pieces, glue joints. */
export type YieldReport = { sheets: number; leftovers: number; pct: number; cut: number; pieces: number; glue: number };

export function yieldReport(d: Design, { copies, placements: pl }: Laid = layoutOf(d)): YieldReport {
  let used = 0, total = 0, cut = 0, leftovers = 0;
  const seen = new Set<string>();
  const len = new Map<string, number>();
  for (const c of copies) {
    const p = pl[c.key];
    if (!p) continue;
    used += c.contours.filter((x) => x.role === 'outer').reduce((s, x) => s + Math.abs(contourArea(x.contour)), 0);
    let l = len.get(c.pieceKey);
    if (l === undefined) {
      l = 0;
      for (const x of c.contours) {
        if (x.op !== 'cut') continue;
        const pts = flattenContour(x.contour, 0.1);
        for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      }
      len.set(c.pieceKey, l);
    }
    cut += l;
    const k = `${p.mat ?? ''}#${p.sheet}`;
    if (!seen.has(k)) {
      seen.add(k);
      const m = sheetAt(d, p.mat, p.sheet);
      if (m.leftover) leftovers++;
      total += m.w * m.h;
    }
  }
  return { sheets: Math.max(leftovers ? 0 : 1, seen.size - leftovers), leftovers, pct: total ? Math.round((100 * used) / total) : 0, cut, pieces: copies.length, glue: joints(d) };
}
