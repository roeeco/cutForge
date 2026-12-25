// The export check's problems as the student reads them (Workshop M5, the owner's brief, 6 December 2026): each names
// the boards it is about, says what it does to the cut or the box, and offers to show them where they can be seen (the
// sheets for what is on the sheets, 3D for the rest). A fix is named by what it does (*Repack sheets*, *Narrow the
// flap*, *Shrink to fit the sheet* …), and one that changes the design says what it will change before it is made:
// worked out by making it on a copy and comparing.
import type { MsgKey } from '../i18n';
import type { Design } from '../model/types';
import type { Issue } from '../model/validate';
import { findDetail } from '../model/ops';
import { flapWidth } from '../model/jointDefaults';
import { foldRadius } from '../model/bands';
import { canFix, fixAll, fixIssue } from './fix';

/** Where an issue can be seen: on the sheets (where pieces lie), or in 3D (the boards as they go together). */
const ON_SHEET = new Set(['val.offSheet', 'val.piecesOverlap', 'val.piecesOverlapCut', 'val.tooBig', 'val.tooBigGrain', 'val.netOverlap']);
export const issueWhere = (i: Issue): 'sheet' | '3d' => (ON_SHEET.has(i.key) ? 'sheet' : '3d');

/** The boards an issue is about: both of a pair, a shape's board, or its own. */
export function issueParts(d: Design, i: Issue): string[] {
  if (i.pair) return i.pair.filter((id) => d.panels[id]);
  if (i.target.kind === 'panel') return d.panels[i.target.id] ? [i.target.id] : [];
  if (i.target.kind === 'detail') {
    const f = findDetail(d, i.target.id);
    return f ? [f.panel.id] : [];
  }
  return [];
}

/** What a problem does to the cut or the box, where its own words do not say. */
const EFFECT: Record<string, MsgKey> = {
  'val.offSheet': 'eff.offSheet',
  'val.piecesOverlap': 'eff.piecesOverlap',
  'val.piecesOverlapCut': 'eff.piecesOverlap',
  'val.tooBig': 'eff.tooBig',
  'val.holeOutside': 'eff.holeOutside',
  'val.tooThin': 'eff.tooThin',
  'val.sliver': 'eff.tooThin',
  'val.bendTight': 'eff.bend',
  'val.bendStyle': 'eff.bend',
  'val.bendRoom': 'eff.bend',
  'val.bendShort': 'eff.bend',
  'val.flapsCollide': 'eff.fold',
  'val.foldNarrow': 'eff.fold',
  'val.foldShort': 'eff.fold',
  'val.dustCollide': 'eff.fold',
  'val.linerCollide': 'eff.fold',
  'val.lockDeep': 'eff.fold',
  'val.lockHem': 'eff.fold',
  'val.hemDeep': 'eff.fold',
  'val.collide': 'eff.together',
  'val.overlap': 'eff.together',
  'val.broken': 'eff.together',
  'val.orphan': 'eff.together',
  'val.littleContact': 'eff.together',
  'val.netOverlap': 'eff.netOverlap',
  'val.selfCross': 'eff.outline',
  'val.slotEdge': 'eff.tooThin',
  'val.fluteBend': 'eff.bend',
  'val.flute': 'eff.bend',
  'val.flapNarrow': 'eff.fold',
  'val.dividerTall': 'eff.fold',
  'val.flapHitsDivider': 'eff.fold',
  'val.flapHitsDividerEnd': 'eff.fold',
  'val.standDepth': 'eff.together',
  'val.unsupported': 'eff.together',
  'val.flapCovers': 'eff.flapShows',
};
export const issueEffect = (i: Issue): MsgKey | null => EFFECT[i.key] ?? null;

/** A fix by what it does. */
const FIX_LABEL: Record<string, MsgKey> = {
  'val.offSheet': 'fix.repack',
  'val.lidLoose': 'fix.tuckFlap',
  'val.piecesOverlap': 'fix.repack',
  'val.piecesOverlapCut': 'fix.repack',
  'val.tooBig': 'fix.shrink',
  'val.tooBigGrain': 'fix.turn',
  'val.holeOutside': 'fix.moveShape',
  'val.tooThin': 'fix.moveShape',
  'val.shapesOverlap': 'fix.moveShape',
  'val.stencil': 'fix.engrave',
  'val.stencilShape': 'fix.engrave',
  'val.flapNarrow': 'fix.plainFlaps',
  'val.bendTight': 'fix.bend',
  'val.bendStyle': 'fix.bend',
  'val.bendRoom': 'fix.bend',
  'val.fluteBend': 'fix.bend',
  'val.flapCovers': 'fix.narrowFlap',
  'val.flapPast': 'fix.narrowFlap',
  'val.flapsCollide': 'fix.narrowFlap',
  'val.flapHitsDivider': 'fix.lowerDivider',
  'val.flapHitsDividerEnd': 'fix.shortenDivider',
};
export const fixLabel = (i: Issue): MsgKey => FIX_LABEL[i.key] ?? 'ready.fix';
/** Fixes that only place the pieces again or let them turn: the design's boards are as they were. */
const SHEET_ONLY = new Set(['val.offSheet', 'val.piecesOverlap', 'val.piecesOverlapCut', 'val.tooBigGrain']);

export type Change = { key: MsgKey; vars: Record<string, string | number> };
const r1 = (x: number) => Math.round(x * 10) / 10;
const near = (a: number, b: number) => Math.abs(a - b) < 0.05;

/** What changed from `a` to `b`, in sentences (the boards named by `name`); the boards in `first` first. */
export function changesBetween(a: Design, b: Design, name: (id: string) => string, first: string[] = []): Change[] {
  const out: { c: Change; at: string }[] = [];
  const put = (at: string, key: MsgKey, vars: Record<string, string | number>) => out.push({ at, c: { key, vars } });
  for (const id of a.order) {
    const p = a.panels[id],
      q = b.panels[id];
    if (!p || !q) continue;
    if (!near(p.w, q.w)) put(id, 'fixd.size', { panel: name(id), w: r1(q.w), h: r1(q.h), w0: r1(p.w), h0: r1(p.h) });
    else if (!near(p.h, q.h)) put(id, 'fixd.height', { panel: name(id), h: r1(q.h), h0: r1(p.h) });
    if (p.sketch.kind === 'poly' && q.sketch.kind === 'poly' && p.sketch.pts.length === q.sketch.pts.length) {
      const k = q.sketch.pts.findIndex((x, j) => (x.r ?? 0) !== ((p.sketch as typeof q.sketch).pts[j].r ?? 0));
      if (k >= 0) put(id, 'fixd.corner', { panel: name(id), r: r1(q.sketch.pts[k].r ?? 0) });
    }
    let moved = 0,
      engraved = false;
    for (const x of p.details) {
      const y = q.details.find((z) => z.id === x.id);
      if (!y) continue;
      if (x.op !== 'engrave' && y.op === 'engrave') engraved = true;
      moved = Math.max(moved, Math.hypot(y.cx - x.cx, y.cy - x.cy));
    }
    if (engraved) put(id, 'fixd.engrave', { panel: name(id) });
    if (moved > 0.05) put(id, 'fixd.move', { panel: name(id), by: r1(moved) });
    if ((p.edgeFlaps ?? []).some((f) => f.shape && f.shape !== 'plain' && !(q.edgeFlaps ?? []).find((g) => g.edge === f.edge)?.shape))
      put(id, 'fixd.plain', { panel: name(id) });
  }
  for (const c of Object.values(a.connections)) {
    const e = b.connections[c.id];
    if (!e || !a.panels[c.a.panelId] || !a.panels[c.b.panelId]) continue;
    const pair = { a: name(c.a.panelId), b: name(c.b.panelId) };
    const fa = c.kind === 'glue' ? flapWidth(a, c) : 0,
      fb = e.kind === 'glue' ? flapWidth(b, e) : 0;
    if (c.kind === 'glue' && !near(fa, fb)) put(c.b.panelId, 'fixd.flap', { ...pair, w: r1(fb), w0: r1(fa) });
    if ((c.radius ?? null) !== (e.radius ?? null) && e.radius != null) put(c.b.panelId, 'fixd.radius', { ...pair, r: r1(e.radius), r0: r1(foldRadius(a, c)) });
    if (c.bend?.pattern !== e.bend?.pattern) put(c.b.panelId, e.bend?.pattern === 'perf' ? 'fixd.perf' : 'fixd.pattern', pair);
  }
  if (!a.allowRotate && b.allowRotate) put('', 'fixd.turn', {});
  const rank = (at: string) => (first.includes(at) ? 0 : 1);
  return out.sort((x, y) => rank(x.at) - rank(y.at)).map((x) => x.c);
}

/** How many sentences a fix is described in; the rest are counted (pieces placed by hand placed again is always said). */
export const SHOWN_CHANGES = 3;

/** A fix in sentences, by `t`: the first few changes, how many more, and the pieces placed by hand that it places again. */
export function describeChanges(t: (key: MsgKey, vars?: Record<string, string | number>) => string, cs: Change[]): string {
  const keep = cs.filter((c) => c.key === 'fixd.repackManual'),
    rest = cs.filter((c) => c.key !== 'fixd.repackManual');
  return [
    ...rest.slice(0, SHOWN_CHANGES).map((c) => t(c.key, c.vars)),
    ...(rest.length > SHOWN_CHANGES ? [t('fixd.more', { n: rest.length - SHOWN_CHANGES })] : []),
    ...keep.map((c) => t(c.key, c.vars)),
  ].join(' ');
}

export type FixPreview = { ok: boolean; changes: Change[] };

/** The pieces placed by hand in `a` that are not where they were in `b` (the packer places them again). */
function lostManual(a: Design, b: Design): Change[] {
  const n = Object.entries(a.placements).filter(([k, p]) => p.manual && !p.nested && !b.placements[k]?.manual).length;
  return n ? [{ key: 'fixd.repackManual', vars: { n } }] : [];
}

/** What fixing `i` would do to `d` (made on a copy), or that it cannot be done without another problem. */
export function previewFix(d: Design, i: Issue, name: (id: string) => string): FixPreview {
  if (!canFix(i)) return { ok: false, changes: [] };
  const work = JSON.parse(JSON.stringify(d)) as Design;
  if (!fixIssue(work, i)) return { ok: false, changes: [] };
  // the sheet's fixes leave the boards as they were: what they do is said in one sentence
  if (SHEET_ONLY.has(i.key))
    return { ok: true, changes: [{ key: i.key === 'val.tooBigGrain' ? 'fixd.turn' : 'fixd.repack', vars: {} }, ...lostManual(d, work)] };
  return { ok: true, changes: [...changesBetween(d, work, name, issueParts(d, i)), ...lostManual(d, work)] };
}

/** What *Fix all* would change (made on a copy), and how many problems it fixes. */
export function previewFixAll(d: Design, name: (id: string) => string): { n: number; changes: Change[] } {
  const work = JSON.parse(JSON.stringify(d)) as Design;
  const done = fixAll(work);
  const sheet = done.some((i) => i.key === 'val.offSheet' || i.key === 'val.piecesOverlap' || i.key === 'val.piecesOverlapCut');
  return {
    n: done.length,
    changes: [...changesBetween(d, work, name), ...(sheet ? [{ key: 'fixd.repack' as MsgKey, vars: {} }] : []), ...lostManual(d, work)],
  };
}
