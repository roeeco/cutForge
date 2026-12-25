// One-click fixes for what the guardrails cannot prevent (milestone 39): a
// panel resized under its shapes, a material change, pieces moved on the
// sheet. `fixIssue` changes only what its issue is about.
import type { Design } from '../model/types';
import type { Issue } from '../model/validate';
import { findDetail, setClosure, setConnection, setEdgeFlap, setPanelSize, setPointRound, solve } from '../model/ops';
import { bandOf, foldRadius } from '../model/bands';
import { cornerOf, endPass } from '../model/wings';
import { forgetRoles } from '../model/names';
import { matOf, tOf } from '../model/materials';
import { findEdge } from '../model/edges';
import { FLAP_MIN_FAR, flapFarWidth } from '../model/edgeFeatures';
import { fitShape } from './guard';
import { lidLooseIssues, validate } from '../model/validate';
import { closureStyles, sealOf, styleFits } from '../model/closures';
import { pieceCopies } from '../model/pack';
import { pieceRoot } from '../model/pieces';
import { profileOf } from '../model/materials';
import { regenerate, templateById } from '../templates/registry';
import { foldIssues, type FoldIssue } from '../model/foldChecks';
import { flapWidth } from '../model/jointDefaults';
import { JOINT } from '../model/cartonRules';

/** The same issue (key and target) is still reported. */
const sheetIssueFor = (d: Design, i: Issue) => validate(d).some((x) => x.key === i.key && x.target.kind === i.target.kind && x.target.id === i.target.id);

/**
 * Shrink a piece too big for its sheet, uniformly, until its whole net fits inside the margin: its
 * root board (and the tray's height when it has walls) scaled by one factor, a few passes since
 * joints and folds do not scale exactly. Done only when it fits.
 */
function shrinkToSheet(d: Design, rootId: string): boolean {
  if (!d.panels[rootId]) return false;
  const fits = () => {
    const c = pieceCopies(d).find((x) => x.copy === 0 && pieceRoot(x.pieceKey) === rootId);
    if (!c) return { ok: true, f: 1 };
    const prof = profileOf(d, c.mat);
    const W = prof.sheetW - 2 * d.sheetMargin, H = prof.sheetH - 2 * d.sheetMargin;
    const canTurn = prof.grain === 'none' || !!d.allowRotate;
    const f0 = Math.min(W / c.w, H / c.h), f90 = canTurn ? Math.min(W / c.h, H / c.w) : 0;
    const f = Math.max(f0, f90);
    return { ok: f >= 1 - 1e-9, f };
  };
  for (let k = 0; k < 6; k++) {
    const r = fits();
    if (r.ok) {
      d.placements = {};
      return true;
    }
    const p = d.panels[rootId];
    if (!p) return false;
    const f = r.f * 0.995;
    for (const t of Object.values(d.trays ?? {})) if (t.baseId === rootId) t.height = Math.max(5, t.height * f);
    // what stands on the board keeps its place relative to it: dividers' offsets, boards placed on it
    for (const c of Object.values(d.connections)) if (c.grown && c.a.panelId === rootId && !c.trayId && c.offset > 0) c.offset *= f;
    for (const q of Object.values(d.panels)) if (q.place?.host === rootId) (q.place.x *= f), (q.place.y *= f);
    // a divider keeps its place and reach in proportion (milestone 44)
    for (const q of Object.values(d.panels))
      if (q.divider && q.place?.host === rootId) q.divider = { ...q.divider, at: { x: q.divider.at.x * f, y: q.divider.at.y * f }, reach: [q.divider.reach[0] * f, q.divider.reach[1] * f] };
    setPanelSize(d, rootId, p.w * f, p.h * f);
    solve(d);
  }
  return fits().ok;
}

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Put a copy's contents in place of a draft's (an immer draft cannot be reassigned): only what differs, and in a
 * record of boards, joints, pieces … only the entries that differ, so the rest keeps its identity (the template's
 * material, by which a hand edit is told from a setting; the views' and the caches' memos).
 */
function replaceWith(d: Design, src: Design) {
  const t = d as unknown as Record<string, unknown>, f = src as unknown as Record<string, unknown>;
  for (const k of Object.keys(t)) if (!(k in f)) delete t[k];
  for (const k of Object.keys(f)) {
    const a = t[k], b = f[k];
    if (same(a, b)) continue;
    if (!isRecord(a) || !isRecord(b)) {
      t[k] = b;
      continue;
    }
    for (const x of Object.keys(a)) if (!(x in b)) delete a[x];
    for (const x of Object.keys(b)) if (!same(a[x], b[x])) a[x] = b[x];
  }
  // what was worked out for the design it was is not the copy's
  endPass(d);
  forgetRoles(d);
}

/**
 * A template's design shrinks through its own sizes (milestone 92), so the
 * next change of a size does not grow it back: every size in millimetres is
 * scaled by one factor (never under its minimum) and the design regenerated,
 * a few passes, until the piece fits.
 */
function shrinkTemplate(d: Design): boolean {
  const t = d.template && templateById(d.template.id);
  if (!t) return false;
  let cur: Design = JSON.parse(JSON.stringify(d));
  for (let k = 0; k < 6; k++) {
    const still = validate(cur).find((x) => x.key === 'val.tooBig');
    if (!still) {
      replaceWith(d, cur);
      return true;
    }
    const c = pieceCopies(cur).find((x) => x.copy === 0 && pieceRoot(x.pieceKey) === still.target.id) ?? pieceCopies(cur).find((x) => x.copy === 0);
    if (!c) return false;
    const prof = profileOf(cur, c.mat);
    const W = prof.sheetW - 2 * cur.sheetMargin, H = prof.sheetH - 2 * cur.sheetMargin;
    const canTurn = prof.grain === 'none' || !!cur.allowRotate;
    const f = Math.min(0.995, Math.max(Math.min(W / c.w, H / c.h), canTurn ? Math.min(W / c.h, H / c.w) : 0) * 0.995);
    const params = { ...cur.template!.params };
    for (const p of t.params) if (p.type === 'number' && p.unit === 'mm' && typeof params[p.key] === 'number') params[p.key] = Math.max(p.min ?? 0, Math.round(Number(params[p.key]) * f * 10) / 10);
    cur = regenerate(cur, params).design;
  }
  return false;
}

/** Warnings that do not stop a cut: shown as notes, not as things to fix. */
import { NOTE_KEYS } from './notes';
import { grooveUnderFlaps } from '../model/settleDivider';
import { dividerSpanOf } from '../model/dividers';
export { NOTE_KEYS };
export const blocking = (i: Issue) => !NOTE_KEYS.has(i.key);

const FIXABLE = new Set(['val.holeOutside', 'val.tooThin', 'val.shapesOverlap', 'val.stencil', 'val.stencilShape', 'val.tooBig', 'val.tooBigGrain', 'val.offSheet', 'val.piecesOverlap', 'val.piecesOverlapCut', 'val.bendTight', 'val.bendStyle', 'val.bendRoom', 'val.fluteBend', 'val.flapNarrow', 'val.flapCovers', 'val.flapPast', 'val.flapsCollide', 'val.flapHitsDivider', 'val.flapHitsDividerEnd', 'val.lidLoose']);
export const canFix = (i: Issue) => FIXABLE.has(i.key);

/**
 * Milestone 184 (E9): a board too big for its sheet can instead be cut across into pieces that fit, joined by
 * puzzle keys (plywood first; card and corrugated since SHAPES_STUDIO_PLAN.md E5, the keys glued as on plywood) (`Panel.keyed`, keySplit.ts). Offered beside *Fix* (which shrinks it) when that cut can be made: the board
 * is its own piece and a clear place for each cut is found.
 */
export function canKeySplit(d: Design, i: Issue): boolean {
  if ((i.key !== 'val.tooBig' && i.key !== 'val.tooBigGrain') || i.target.kind !== 'panel') return false;
  const p = d.panels[i.target.id];
  if (!p || p.keyed) return false;
  const work = JSON.parse(JSON.stringify(d)) as Design;
  return keySplit(work, i);
}

/** Split the issue's board with keys (in place); false, and the design as it was, when it still does not fit. */
export function keySplit(d: Design, i: Issue): boolean {
  const p = i.target.kind === 'panel' ? d.panels[i.target.id] : undefined;
  if (!p) return false;
  p.keyed = true;
  const still = validate(d).some((x) => (x.key === 'val.tooBig' || x.key === 'val.tooBigGrain') && x.target.id === p.id);
  if (still) delete p.keyed;
  return !still;
}

/** An issue, as the same issue again after an edit: its key, its target and the boards it is between. */
export const issueSig = (i: Issue) => `${i.key}|${i.target.kind}:${i.target.id}|${[...(i.pair ?? [])].sort().join(',')}`;

/**
 * Apply the fix for an issue to the design (in place), tried on a copy first (the owner's ask: fortify the repair):
 * made only when the issue is gone and nothing new stops the cut; else false, and the design as it was.
 */
export function fixIssue(d: Design, i: Issue): boolean {
  const base = JSON.parse(JSON.stringify(d)) as Design;
  const had = new Set(validate(base).filter(blocking).map(issueSig));
  const work = JSON.parse(JSON.stringify(base)) as Design;
  if (!applyFix(work, i)) return false;
  const after = validate(work).filter(blocking).map(issueSig);
  if (after.includes(issueSig(i)) || after.some((x) => !had.has(x))) return false;
  replaceWith(d, work);
  return true;
}

/** Sheet fixes last: the others change the pieces they pack. */
const SHEET_KEYS = new Set(['val.offSheet', 'val.piecesOverlap', 'val.piecesOverlapCut', 'val.tooBigGrain']);

/**
 * *Fix all*: each problem that has a fix, fixed in turn (the sheet's last), each as `fixIssue` makes it; those it
 * could not fix are left. What was fixed.
 */
export function fixAll(d: Design): Issue[] {
  const done: Issue[] = [];
  const tried = new Set<string>();
  for (let n = 0; n < 40; n++) {
    const open = validate(d).filter((x) => blocking(x) && canFix(x) && !tried.has(issueSig(x)));
    const i = open.find((x) => !SHEET_KEYS.has(x.key)) ?? open[0];
    if (!i) break;
    tried.add(issueSig(i));
    if (fixIssue(d, i)) done.push(i);
  }
  return done;
}

/** The fix itself, in place; false when there is none or it did not work. */
function applyFix(d: Design, i: Issue): boolean {
  switch (i.key) {
    case 'val.lidLoose': {
      // a tuck flap into the box, or where it does not fit there its material's next closure that holds the lid (the
      // rest of its closure as the student had it)
      const id = i.target.id;
      const s = d.panels[id] ? sealOf(d, id) : null;
      const style = s && (['tuck', 'tuckLock', 'tab'] as const).find((x) => closureStyles(matOf(d, id).kind).includes(x) && styleFits(d, s, x));
      if (!style) return false;
      setClosure(d, id, { style });
      solve(d);
      return !lidLooseIssues(d).some((x) => x.target.id === id);
    }
    case 'val.holeOutside':
    case 'val.tooThin':
    case 'val.shapesOverlap':
      // move the shape inside, away from the edge, the joints and the other cut-outs
      // done only when the shape is clear of its problem
      return i.target.kind === 'detail' && fitShape(d, i.target.id) && !sheetIssueFor(d, i);
    case 'val.stencil':
    case 'val.stencilShape': {
      const f = i.target.kind === 'detail' ? findDetail(d, i.target.id) : null;
      if (!f) return false;
      f.detail.op = 'engrave';
      delete f.detail.through;
      delete f.detail.spare;
      return true;
    }
    case 'val.tooBig': {
      if (i.target.kind !== 'panel') return false;
      // done only when it fits and nothing new stops the cut (milestone 92); else the design is left as it was
      const work = JSON.parse(JSON.stringify(d)) as Design;
      const had = new Set(validate(work).filter((x) => !NOTE_KEYS.has(x.key)).map((x) => x.key));
      const ok = work.template ? shrinkTemplate(work) : shrinkToSheet(work, i.target.id);
      if (!ok || validate(work).some((x) => !NOTE_KEYS.has(x.key) && !had.has(x.key))) return false;
      replaceWith(d, work);
      return true;
    }
    case 'val.flapNarrow': {
      // make every too-narrow shaped flap on the board a plain one (milestone 112)
      const p = i.target.kind === 'panel' ? d.panels[i.target.id] : undefined;
      if (!p?.edgeFlaps) return false;
      const t = tOf(d, p.id);
      for (const f of [...p.edgeFlaps]) {
        const e = findEdge(p, f.edge);
        if (e && f.shape && f.shape !== 'plain' && flapFarWidth(e, f, t) < FLAP_MIN_FAR - 1e-6) setEdgeFlap(d, p.id, f.edge, { shape: undefined });
      }
      return !validate(d).some((x) => x.key === 'val.flapNarrow' && x.target.id === p.id);
    }
    case 'val.tooBigGrain':
      // it fits turned: let the packer turn pieces against the grain
      d.allowRotate = true;
      d.placements = {};
      return !sheetIssueFor(d, i);
    case 'val.bendTight':
    case 'val.bendStyle':
    case 'val.bendRoom':
    case 'val.fluteBend':
      return fixBend(d, i);
    case 'val.offSheet':
    case 'val.piecesOverlap':
    case 'val.piecesOverlapCut':
      // let the packer place every piece again; done only when the sheet check is clear of it (BUGFIX_PLAN B15)
      d.placements = {};
      return !sheetIssueFor(d, i);
    case 'val.flapCovers':
    case 'val.flapPast':
    case 'val.flapsCollide':
      return fixFold(d, i);
    case 'val.flapHitsDivider':
      return fixDividerHit(d, i);
    case 'val.flapHitsDividerEnd':
      return fixDividerEnd(d, i);
  }
  return false;
}

/** The fold check an issue was made from (its flaps' joints), if it is still there. */
function foldIssueOf(d: Design, i: Issue): FoldIssue | undefined {
  const [p, q] = i.pair ?? ['', ''];
  return foldIssues(d).find((x) => {
    if (x.key !== i.key) return false;
    if (x.key === 'val.flapCovers' || x.key === 'val.dustCovers') return x.detail === i.target.id && x.flap.owner === p && x.flap.panel === q;
    if (x.key === 'val.flapPast' || x.key === 'val.dustPast') return x.flap.panel === i.target.id && x.flap.owner === p;
    if (x.key === 'val.flapHitsDivider' || x.key === 'val.flapHitsDividerEnd') return x.divider === i.target.id && x.flap.owner === p;
    if (x.key === 'val.flapThroughBoard') return x.board === i.target.id && x.flap.owner === p;
    return x.flap.panel === i.target.id && ((x.flap.owner === p && x.other.owner === q) || (x.flap.owner === q && x.other.owner === p));
  });
}

/**
 * A divider with no room past it for a flap that comes down beside it as the box closes (a tuck going down inside the
 * front wall, a flap coming up from the floor at its end): it is ended short of the flap, by the least that clears it
 * (in 1 mm steps) and a millimetre's play, at whichever end that is least; it keeps its height. The joint at the end
 * it no longer reaches goes. Done only when the flap is clear of it and the
 * divider has no other problem; else it is as it was.
 */
function fixDividerEnd(d: Design, i: Issue): boolean {
  const x = foldIssueOf(d, i);
  if (!x || x.key !== 'val.flapHitsDividerEnd') return false;
  const id = x.divider;
  const D = d.panels[id];
  const span = dividerSpanOf(d, id);
  if (!D?.divider || !span) return false;
  const was = JSON.parse(JSON.stringify(D.divider)) as NonNullable<typeof D.divider>;
  const mine = (v: Issue) => v.target?.id === id || !!v.pair?.includes(id);
  const had = new Set(validate(d).filter(mine).map((v) => v.key));
  const len = span.t1 - span.t0;
  const MIN_LEFT = 20;
  // its free end, `k` short of where it ends now on that side
  const stop = (side: 0 | 1, k: number): [number | null, number | null] => {
    const s: [number | null, number | null] = [...(was.stop ?? [null, null])] as [number | null, number | null];
    s[side] = side === 0 ? -span.t0 - k : span.t1 - k;
    return s;
  };
  // the joint at an end it no longer reaches goes with it
  const joints = JSON.parse(JSON.stringify(d.connections)) as Design['connections'];
  const restore = () => {
    d.connections = JSON.parse(JSON.stringify(joints));
    d.panels[id].divider = { ...was };
    solve(d);
  };
  const setStop = (s: [number | null, number | null]) => {
    d.connections = JSON.parse(JSON.stringify(joints));
    d.panels[id].divider = { ...was, stop: s };
    solve(d);
    let gone = false;
    for (const c of Object.values(d.connections))
      if (c.broken && !c.grown && (c.a.panelId === id || c.b.panelId === id)) {
        delete d.connections[c.id];
        gone = true;
      }
    if (gone) solve(d);
  };
  let best: { side: 0 | 1; k: number } | null = null;
  for (const side of [0, 1] as const) {
    for (let k = 1; k <= len - MIN_LEFT && (!best || k < best.k); k++) {
      setStop(stop(side, k));
      if (foldIssueOf(d, i)) continue;
      if (validate(d).some((v) => mine(v) && !had.has(v.key) && v.key !== i.key)) continue;
      best = { side, k };
      break;
    }
    restore();
  }
  if (!best) return false;
  // and a millimetre's play, so the flap slides past rather than rubs (unless that leaves it too short)
  setStop(stop(best.side, best.k + 1 <= len - MIN_LEFT ? best.k + 1 : best.k));
  if (foldIssueOf(d, i)) setStop(stop(best.side, best.k));
  solve(d);
  return true;
}

/**
 * A divider in the way of a flap that comes in as the box closes (a dust flap under the lid): a groove cut down from its
 * top edge for the flap, the divider as tall as it was (the owner, 6 December 2026: lowered, the whole divider lost the
 * height one flap needed). Where that leaves the flap in its way, the divider made as much lower as the check said, and
 * a little more (`DIVIDER_CLEAR`). Done only when that flap is clear of it; else the divider is as it was.
 */
function fixDividerHit(d: Design, i: Issue): boolean {
  const x = foldIssueOf(d, i);
  if (!x || x.key !== 'val.flapHitsDivider') return false;
  const D = d.panels[x.divider];
  const was = { h: D.h, details: JSON.parse(JSON.stringify(D.details)) };
  // (a groove that leaves the divider with any other problem is no fix: one raised past the box's top goes through its lid)
  const mine = (v: Issue) => v.target?.id === x.divider || !!v.pair?.includes(x.divider);
  grooveUnderFlaps(d, x.divider);
  solve(d);
  if (!foldIssueOf(d, i) && !validate(d).some(mine)) return true;
  d.panels[x.divider].details = JSON.parse(JSON.stringify(was.details));
  setPanelSize(d, x.divider, undefined, Math.round((was.h - x.by) * 10) / 10);
  solve(d);
  if (!foldIssueOf(d, i)) return true;
  setPanelSize(d, x.divider, undefined, was.h);
  solve(d);
  return false;
}

/**
 * A fold check's fix (PACXIO_PORT_PLAN.md §3 step 4): the glue flaps it is about narrowed, a millimetre at a time,
 * until it is gone, never below the narrowest glue flap (`JOINT.least`); a flap past its board straight to what fits.
 * Done only when it is gone; else the flaps are as they were.
 */
function fixFold(d: Design, i: Issue): boolean {
  const x = foldIssueOf(d, i);
  if (!x) return false;
  const conns = [x.flap.conn, ...(x.key === 'val.flapsCollide' ? [x.other.conn] : [])];
  const was = conns.map((id) => d.connections[id].flap);
  const width = (id: string) => flapWidth(d, d.connections[id]);
  const set = (id: string, w: number) => setConnection(d, id, { flap: Math.round(w * 10) / 10 });
  if (x.key === 'val.flapPast') {
    const w = width(x.flap.conn) - x.by - 0.5;
    if (w >= JOINT.least) set(x.flap.conn, w);
  } else
    for (let k = 0; k < 40 && foldIssueOf(d, i); k++) {
      const ws = conns.map(width);
      if (ws.some((w) => w - 1 < JOINT.least)) break;
      conns.forEach((id, j) => set(id, ws[j] - 1));
    }
  if (!foldIssueOf(d, i)) return true;
  conns.forEach((id, j) => setConnection(d, id, { flap: was[j] ?? null }));
  return false;
}

/**
 * A fold's bend (milestone 63): too tight, it gets the radius it needs; a
 * chosen pattern that does not reach goes back to Automatic; a radius too
 * large for its boards comes down to the largest that fits.
 */
function fixBend(d: Design, i: Issue): boolean {
  const [pid, cid] = i.pair ?? [];
  // round a tray's rounded corner (milestone 64): its radius is the base's corner's
  const w = Object.values(d.connections).find((x) => x.wing && x.a.panelId === pid && x.b.panelId === cid);
  if (w && i.key === 'val.bendTight') {
    const k = cornerOf(d, w);
    if (!k) return false;
    // the base's corner radius the check worked out
    setPointRound(d, k.base, k.i, Number(i.vars.r));
    return !validate(d).some((x) => x.key.startsWith('val.bend') && x.pair?.[0] === pid && x.pair?.[1] === cid);
  }
  // across the flutes: perforations bend either way (milestone 66)
  if (i.key === 'val.fluteBend') {
    const c = w ?? Object.values(d.connections).find((x) => x.grown && x.a.panelId === pid && x.b.panelId === cid);
    if (!c) return false;
    setConnection(d, c.id, { bend: { pattern: 'perf' } });
    return !validate(d).some((x) => x.key === 'val.fluteBend' && x.pair?.[0] === pid && x.pair?.[1] === cid);
  }
  if (w && i.key === 'val.bendStyle') {
    setConnection(d, w.id, { bend: { pattern: 'auto' } });
    return true;
  }
  const c = Object.values(d.connections).find((x) => x.grown && x.a.panelId === pid && x.b.panelId === cid);
  if (!c) return false;
  if (i.key === 'val.bendStyle') setConnection(d, c.id, { bend: { pattern: 'auto' } });
  else if (i.key === 'val.bendTight') setConnection(d, c.id, { radius: Number(i.vars.r) });
  else {
    let lo = 0, hi = foldRadius(d, c);
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      setConnection(d, c.id, { radius: mid });
      if (bandOf(d, d.connections[c.id])?.fits) lo = mid;
      else hi = mid;
    }
    setConnection(d, c.id, { radius: Math.floor(lo * 10) / 10 });
  }
  return !validate(d).some((x) => x.key.startsWith('val.bend') && x.pair?.[1] === cid);
}
