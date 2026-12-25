// Pre-export checks, explained in plain language by the UI.
import { lockedCrossings } from './crossOrder';
import { outcomeHooks } from './pieces';
import { lineOutside, lineSplits } from './lines';
import type { Design, P2, Panel, V3 } from './types';
import { allFoldOvers, foldOverDims } from './foldover';
import { findEdge, segDir, segInward } from './edges';
import { edgeWorld, toWorld } from './frame';
import { instancePolys, isOutlineShape, ownOutline } from './outline';
import { throughHits, throughRegions } from './through';
import { isRectSketch, segLength, sketchRing } from './edges';
import { polygonArea } from '../geom/vec';
import type { MsgKey } from '../i18n';
import { crossesItself, detailBBox, panelExtras, panelNotches, panelOutline, panelOutlines } from './geometry';
import { bboxOf } from '../geom/vec';
import { bendOf, matOf, minWeb as materialMinWeb, profileOf, tOf } from './materials';
import { sheetAt } from './sheets';
import { findOpenSeams } from './seams';
import { leanSupported, pairKey } from './ops';
import { panelContacts, TOUCH_EPS } from './contact';
import { MIN_CORNER } from './seams';
import { templateIssues } from '../templates/registry';
import { detailInstances, detailPolys, shapeContours, textBox } from './geometry';
import { flattenContour, pointInPolygon, segDistPoint } from '../geom/vec';
import { pack, placementXform, type PieceCopy } from './pack';
import { copiesOf, layoutOf } from './layout';
import { foldHolds, netOverlaps, pieceRoot } from './pieces';
import { applyX } from '../geom/vec';
import polygonClipping from 'polygon-clipping';
import { outlineText } from '../text/outline';
import type { FontId } from '../text/fonts';
import { constructionSet } from './place';
import { bandLink, bandOf, foldRadius } from './bands';
import { cornerOf, wingBands } from './wings';
import { closureCovers, closureOf, sealOf } from './closures';
import { FLAP_MIN_FAR, edgeJoined, flapFarWidth } from './edgeFeatures';
import { bestReach } from './bendPatterns';
import { foldIssues } from './foldChecks';
import { panelCellGrid } from './cellGrid';
import { motionBoundaryPairs } from './mate';
import { motionIssues } from './motionChecks';

export type IssueTarget = { kind: 'panel'; id: string } | { kind: 'detail'; id: string } | { kind: 'shape'; id: string } | { kind: 'slice'; id: string; family: 'a' | 'b' } | { kind: 'none'; id: string };
/** `pair`: the two panels a joint message is about (both are selected when it is clicked). */
export type Issue = { key: MsgKey; vars: Record<string, string | number>; target: IssueTarget; pair?: [string, string] };

export function minWeb(d: Design, panelId?: string): number {
  return materialMinWeb(panelId ? matOf(d, panelId) : d.material);
}

/**
 * The design's problems, or null when it cannot be checked (a board the editor cannot draw either, BUGFIX_PLAN B4). For
 * what shows outside the editor's recovery card, the top bars: a design that cannot be drawn shows that card, and the
 * bar stays, instead of the whole app going blank.
 */
export function validateOrNull(d: Design): Issue[] | null {
  try {
    return validate(d);
  } catch {
    return null;
  }
}

export function validate(d: Design): Issue[] {
  // a sculpture with its own hooks runs their checks only (milestone 120)
  const hooks = d.kind === 'waffle' ? outcomeHooks(d) : null;
  if (hooks) return hooks.checks?.(d) ?? [];
  const issues: Issue[] = [];
  const name = (id: string) => d.panels[id]?.name ?? '?';
  const guides = constructionSet(d);
  // SHAPES_STUDIO_PLAN.md E2: a made model that leaves out part of its shape is not ready to cut
  const gone = d.make?.uncovered;
  if (gone?.faces.length) {
    const shapes = [...new Set(gone.faces.flatMap((f) => f.key.replace(/^lid\//, '').split(/\+(?=(?:hole:)?[^:+|]+:)/).map((r) => r.replace(/^hole:/, '').split(':')[0])))];
    // the shapes by id: named for the student where the message is shown (`issueVars`)
    issues.push({ key: gone.faces.length === 1 ? 'val.uncovered1' : 'val.uncovered', vars: { n: gone.faces.length, pct: gone.pct, shapes: shapes.filter((id) => d.sculpt?.shapes[id]).join(',') }, target: { kind: 'none', id: '' } });
  }
  for (const id of d.order) {
    const p = d.panels[id];
    // construction guides are never cut: nothing to check (milestone 28)
    if (!p || guides.has(id)) continue;
    // each board's own material: its web and its sheet
    const min = minWeb(d, id);
    const notches = panelNotches(d, p);
    const fit = panelFit(d, p);
    const { own } = fit;
    // a cut that splits the panel (its own shapes, or through-cuts from other panels), and pieces too thin to cut safely
    const hit = throughHits(d).get(id);
    const frags = hit ? fragmentsAfterThrough(d, id) : own.rings.length;
    // removed by a through-cut, or by its own shapes (a cut covering the whole board): flagged, not cut
    if (frags === 0) {
      issues.push({ key: 'val.removed', vars: { panel: p.name }, target: { kind: 'panel', id } });
      if (p.broken) issues.push({ key: 'val.orphan', vars: { panel: p.name }, target: { kind: 'panel', id } });
      continue;
    }
    else if (frags > 1) issues.push({ key: 'val.split', vars: { panel: p.name, n: frags }, target: { kind: 'panel', id } });
    if (hit?.approx && frags > 0) issues.push({ key: 'val.bevel', vars: { panel: p.name }, target: { kind: 'detail', id: hit.sources[0] } });
    // drawn lines (milestone 83): a cut from edge to edge splits the piece; a line wholly off the board is cut nowhere
    for (const ln of p.lines ?? []) {
      if (lineSplits(p, ln)) issues.push({ key: 'val.lineSplits', vars: { panel: p.name }, target: { kind: 'panel', id } });
      else if (lineOutside(p, ln)) issues.push({ key: 'val.lineOutside', vars: { panel: p.name }, target: { kind: 'panel', id } });
    }
    // 5a: a board left no straight part between two bands (a half-round end) is no sliver
    const link = bandLink(d, id);
    for (const r of own.rings) {
      if (link) break;
      const pts = r.map((e) => e.a);
      const per = r.reduce((s2, e) => s2 + segLength(e), 0);
      if (per > 0 && (2 * Math.abs(polygonArea(pts))) / per < min / 2) issues.push({ key: 'val.sliver', vars: { panel: p.name, min }, target: { kind: 'panel', id } });
    }
    if (p.broken) issues.push({ key: 'val.orphan', vars: { panel: p.name }, target: { kind: 'panel', id } });
    // a sketch whose edges cross (BUGFIX_PLAN B10: edits refuse this; older files may have one)
    if (crossesItself(sketchRing(p).map((e) => e.a))) issues.push({ key: 'val.selfCross', vars: { panel: p.name }, target: { kind: 'panel', id } });
    // joints on opposite edges that leave less than the web between them (a narrow wall with corner joints both sides, BUGFIX_PLAN B13)
    if (!link && thinBetweenJoints(p, notches, min)) issues.push({ key: 'val.sliver', vars: { panel: p.name, min }, target: { kind: 'panel', id } });
    const band = jointBands(p, notches);
    for (const dt of p.details) {
      const k = shapeFit(fit, p, dt, isOutlineShape(p, dt.id)) ?? (cutNearJoint(band, dt, min) ? 'val.tooThin' : null);
      if (k) issues.push({ key: k, vars: k === 'val.tooThin' ? { panel: p.name, min } : { panel: p.name }, target: { kind: 'detail', id: dt.id } });
    }
    if (p.cellGrid) {
      const cg = panelCellGrid(d, p);
      if (p.cellGrid.op === 'cut' && p.cellGrid.web < min - 1e-6) {
        issues.push({ key: 'val.cellGridThin', vars: { panel: p.name, min }, target: { kind: 'panel', id } });
      }
      if (cg.tooDense) {
        issues.push({ key: 'val.cellGridDense', vars: { panel: p.name }, target: { kind: 'panel', id } });
      } else if (cg.emptyFrame || cg.count === 0) {
        issues.push({ key: 'val.cellGridEmpty', vars: { panel: p.name }, target: { kind: 'panel', id } });
      }
    }
    const outline = panelOutline(p, notches);
    // with what joints add in the board's own plane (an integrated hinge's knuckle round its disc's hole)
    const flat = Object.values(d.connections).flatMap((c) => c.geom?.adds ?? []).filter((a) => a.flat && a.panelId === p.id);
    let outlines = [outline];
    if (flat.length) {
      const ring = (pts: P2[]) => pts.map((q) => [q.x, q.y] as [number, number]);
      try {
        outlines = polygonClipping.union([[ring(outline)]], ...flat.map((a) => [[ring(a.poly)]] as [number, number][][][])).map((poly) => poly[0].slice(0, -1).map(([x, y]) => ({ x, y })));
      } catch {
        outlines = [outline];
      }
    }
    for (const h of panelExtras(d, p).holes) {
      // a slot must lie inside the manufactured outline with at least a web of material around it
      const o = outlines.find((r) => h.every((q) => pointInPolygon(q, r)));
      if (!o || webTo(h, o) < min - 1e-6) issues.push({ key: 'val.slotEdge', vars: { panel: p.name, min }, target: { kind: 'panel', id } });
    }
  }
  issues.push(...foldOverIssues(d));
  // a shaped flap wider than its edge allows (milestone 112): its tapers are clamped, so it is not what was asked
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p?.edgeFlaps?.length || guides.has(id)) continue;
    for (const f of p.edgeFlaps) {
      const e = findEdge(p, f.edge);
      if (!e || !f.shape || f.shape === 'plain' || edgeJoined(d, p, f.edge)) continue;
      if (flapFarWidth(e, f, tOf(d, id)) < FLAP_MIN_FAR - 1e-6) issues.push({ key: 'val.flapNarrow', vars: { panel: p.name }, target: { kind: 'panel', id } });
    }
  }
  for (const c of Object.values(d.connections)) {
    if (guides.has(c.a.panelId) || guides.has(c.b.panelId)) continue;
    if (c.broken && c.thin) issues.push({ key: 'val.littleContact', vars: { a: name(c.a.panelId), b: name(c.b.panelId) }, target: { kind: 'panel', id: c.a.panelId }, pair: [c.a.panelId, c.b.panelId] });
    else if (c.broken) issues.push({ key: 'val.broken', vars: { a: name(c.a.panelId), b: name(c.b.panelId) }, target: { kind: 'panel', id: c.a.panelId }, pair: [c.a.panelId, c.b.panelId] });
    if (c.grown && c.kind === 'lean' && !leanSupported(d, c.b.panelId))
      issues.push({ key: 'val.unsupported', vars: { panel: name(c.b.panelId) }, target: { kind: 'panel', id: c.b.panelId } });
  }
  // a fold net that would not lie flat (milestone 35): auto trays are fixed in solve, so this names nets kept whole and panels grown by hand
  for (const o of netOverlaps(d)) issues.push({ key: 'val.netOverlap', vars: { a: name(o.a), b: name(o.b) }, target: { kind: 'panel', id: o.a }, pair: [o.a, o.b] });
  issues.push(...shapeIssues(d), ...sheetIssues(d));
  for (const ti of templateIssues(d)) issues.push({ key: ti.key, vars: ti.vars, target: { kind: 'panel', id: d.panels[ti.panel] ? ti.panel : d.order[0] } });
  for (const s of findOpenSeams(d)) {
    if (s.overlapping) issues.push({ key: 'val.overlap', vars: { a: name(s.a.panelId), b: name(s.b.panelId) }, target: { kind: 'panel', id: s.a.panelId }, pair: [s.a.panelId, s.b.panelId] });
  }
  issues.push(...contactIssues(d, issues));
  for (const ids of lockedCrossings(d)) issues.push({ key: 'val.crossLocked', vars: {}, target: { kind: 'panel', id: ids.find((id) => d.panels[id].place?.tilt) ?? ids[0] } });
  issues.push(...bendIssues(d, guides));
  issues.push(...foldCheckIssues(d));
  issues.push(...lidLooseIssues(d));
  issues.push(...motionIssues(d));
  // nothing to cut (milestone 137, REPORT.md #1 and H2): an empty design is never *Ready to cut*
  // (a sculpture not made yet is a shape on the Shapes stage, with its own steps: not an empty design)
  if (!d.sculpt && !d.order.some((id) => d.panels[id] && !guides.has(id))) issues.push({ key: 'val.empty', vars: {}, target: { kind: 'none', id: '' } });
  return issues;
}

/**
 * DIELINE_DNA_PLAN.md D4 item 4: a card or corrugated board folded over its box's opening, closing it, that only rests
 * on the walls (closure *Rests*) with no flap on any free edge: nothing holds it shut. Advice (a note), with the fix
 * *Give it a tuck flap*. A lid is folded off a level edge (a wall's top); a board folded off a wall's upright end that
 * rests against the next wall is an end wall, held by what closes over it (a folder box's ends, FEFCO 0443).
 */
export function lidLooseIssues(d: Design): Issue[] {
  const out: Issue[] = [];
  // only a board folded off another, on a level edge, can be a lid
  const folded = new Set(
    Object.values(d.connections)
      .filter((c) => {
        // a fold whose edge a cut or a deleted point took away does not fold (it is shown broken): no lid
        if (!c.grown || !foldHolds(d, c)) return false;
        const [a, b] = edgeWorld(d.panels[c.a.panelId], c.a.edge);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        return len > 1e-6 && Math.abs(b[1] - a[1]) / len < 0.5;
      })
      .map((c) => c.b.panelId),
  );
  for (const id of d.order) {
    const L = folded.has(id) ? d.panels[id] : undefined;
    if (!L || L.edgeFlaps?.length || matOf(d, id).kind === 'plywood' || !sealOf(d, id)) continue;
    if (closureOf(d, id).style !== 'rest') continue;
    out.push({ key: 'val.lidLoose', vars: { panel: L.name }, target: { kind: 'panel', id } });
  }
  return out;
}

/**
 * What folding shows (PACXIO_PORT_PLAN.md §3 step 4, `foldChecks.ts`): a glue flap over a hole in the board it is glued
 * to, one reaching past that board, and two lying on each other; the same of the flaps that come in as the box closes,
 * and a divider in their way. Each names the boards, as the student sees them.
 */
function foldCheckIssues(d: Design): Issue[] {
  const name = (id: string) => d.panels[id]?.name ?? '?';
  return foldIssues(d).map((i): Issue => {
    const f = i.flap;
    if (i.key === 'val.flapCovers' || i.key === 'val.dustCovers') return { key: i.key, vars: { panel: name(f.panel), other: name(f.owner) }, target: { kind: 'detail', id: i.detail }, pair: [f.owner, f.panel] };
    if (i.key === 'val.flapPast' || i.key === 'val.dustPast') return { key: i.key, vars: { panel: name(f.panel), other: name(f.owner), by: i.by }, target: { kind: 'panel', id: f.panel }, pair: [f.owner, f.panel] };
    // a closing flap and the divider in its way: the divider is the issue's board
    if (i.key === 'val.flapHitsDivider') return { key: i.key, vars: { panel: name(i.divider), other: name(f.owner), by: i.by }, target: { kind: 'panel', id: i.divider }, pair: [f.owner, i.divider] };
    // a glue flap folded into a board standing on the board it lies on: that board is the issue's
    if (i.key === 'val.flapThroughBoard') return { key: i.key, vars: { panel: name(f.panel), other: name(f.owner), board: name(i.board) }, target: { kind: 'panel', id: i.board }, pair: [f.owner, i.board] };
    if (i.key === 'val.flapHitsDividerEnd') return { key: i.key, vars: { panel: name(i.divider), other: name(f.owner) }, target: { kind: 'panel', id: i.divider }, pair: [f.owner, i.divider] };
    return { key: i.key, vars: { panel: name(f.panel), a: name(f.owner), b: name(i.other.owner) }, target: { kind: 'panel', id: f.panel }, pair: [f.owner, i.other.owner] };
  });
}

/**
 * Folds with a radius (milestone 63): a bend tighter than any of its material's
 * patterns reaches (a crease in plywood included), a chosen pattern that does
 * not reach it, a band too short for its pattern's lines, and a radius so
 * large that the cuts would take a whole board.
 */
function bendIssues(d: Design, guides: Set<string>): Issue[] {
  const out: Issue[] = [];
  // corrugated bends are checked against the flutes as their piece lies on the sheet (milestone 66): laid out once, when there are any
  let layout: { copies: PieceCopy[]; pl: ReturnType<typeof pack> } | null = null;
  const sheetAxis = (panelId: string, axis: P2): P2 | null => {
    layout ??= (() => {
      const l = turned(d);
      return { copies: l.copies, pl: l.placements };
    })();
    const copy = layout.copies.find((x) => x.copy === 0 && x.panels.some((n) => n.panelId === panelId));
    const n = copy?.panels.find((q) => q.panelId === panelId);
    const pl = copy && layout.pl[copy.key];
    if (!copy || !n || !pl) return null;
    const a = applyX({ ...n.xf, tx: 0, ty: 0 }, axis);
    return pl.rot === 90 || pl.rot === 270 ? { x: -a.y, y: a.x } : a;
  };
  for (const c of Object.values(d.connections)) {
    if (!((c.grown && c.kind === 'fold') || c.wing) || c.broken || guides.has(c.a.panelId) || guides.has(c.b.panelId)) continue;
    const P = d.panels[c.a.panelId], C = d.panels[c.b.panelId];
    if (!P || !C) continue;
    const vars = { panel: C.name, other: P.name };
    const pair: [string, string] = [P.id, C.id];
    const target: IssueTarget = { kind: 'panel', id: C.id };
    const m = matOf(d, P.id);
    if (m.kind === 'plywood' && foldRadius(d, c) <= 1e-6) {
      out.push({ key: 'val.bendTight', vars: { ...vars, r: bendOf(m).patternR }, target, pair });
      continue;
    }
    // a corner may go round several arcs (milestone 65): the first band that falls short speaks for it
    const all = c.wing ? wingBands(d, c) : [bandOf(d, c)].filter((x): x is NonNullable<typeof x> => !!x);
    const b = all.find((x) => !x.fits || x.pattern.why) ?? all[0];
    if (!b) continue;
    // round a tray's rounded corner (milestone 64) the radius to set is the base corner's: the band's inner radius plus the wall's thickness and how far in it stands
    const k = c.wing ? cornerOf(d, c) : null;
    const asked = (inner: number) => Math.ceil((k ? inner + b.t + (k.r - b.Ro) : inner) * 10) / 10;
    if (c.wing && !b.fits) {
      const need = bestReach({ m, r: 0, len: b.span[1] - b.span[0], width: b.lb, turn: b.phi });
      out.push({ key: 'val.bendTight', vars: { ...vars, r: asked(Number.isFinite(need) ? Math.max(need, 0.5) : 0.5) }, target, pair });
    } else if (!b.fits) out.push({ key: 'val.bendRoom', vars, target, pair });
    else if (b.pattern.why?.key === 'short') out.push({ key: 'val.bendShort', vars: { ...vars, len: b.pattern.why.value ?? 0 }, target, pair });
    else if (b.pattern.why) out.push({ key: b.pattern.auto ? 'val.bendTight' : 'val.bendStyle', vars: { ...vars, r: b.pattern.why.key === 'radius' ? asked(b.pattern.why.value ?? 0) : 0 }, target, pair });
    else if (m.kind === 'corrugated' && m.grain !== 'none') {
      // a smooth bend in corrugated needs its axis along the flutes: across them, the flutes crush (perforations or kiss scores work either way)
      const across = all.find((x) => {
        if (x.pattern.id !== 'smooth') return false;
        const P = d.panels[x.parent];
        const e = !x.wing && P ? findEdge(P, x.edge) : null;
        const axis = x.wing ? { x: 0, y: 1 } : e ? { x: (e.b.x - e.a.x) / Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y), y: (e.b.y - e.a.y) / Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) } : null;
        const on = axis && sheetAxis(x.parent, axis);
        const flute = m.grain === 'y' ? { x: 0, y: 1 } : { x: 1, y: 0 };
        return !!on && Math.abs(on.x * flute.x + on.y * flute.y) < Math.cos((15 * Math.PI) / 180);
      });
      if (across) out.push({ key: 'val.fluteBend', vars, target, pair });
    }
  }
  return out;
}

/** What the export check needs to place shapes on a panel (milestone 39: shared with Quick build's guard). */
export type PanelFit = { min: number; lim: { x0: number; y0: number; x1: number; y1: number }; own: ReturnType<typeof ownOutline>; plainRect: boolean; outlines: P2[][] };

export function panelFit(d: Design, p: Panel): PanelFit {
  const min = minWeb(d, p.id);
  const notches = panelNotches(d, p);
  // inner limits: an edge cut back by joint notches loses that depth
  const inset = [0, 1, 2, 3].map((e) => Math.max(0, ...(notches[`e${e}`] ?? []).map((n) => n.depth)));
  const lim = { x0: inset[3], y0: inset[0], x1: p.w - inset[1], y1: p.h - inset[2] };
  const own = ownOutline(p);
  // (G2: a wall running past slotted corners is notched deep at its ends only: its shapes are checked against its outline)
  const plainRect = !p.ext?.slot && own.rings.length === 1 && isRectSketch(p) && own.rings[0].length === 4 && own.rings[0].every((e, i) => e.key === `e${i}`);
  return { min, lim, own, plainRect, outlines: own.rings.flatMap((r) => panelOutlines(p, notches, r)) };
}

/** A shape's place on its panel: outside the panel, too close to its edge, or fine (null). */
export function shapeFit(fit: PanelFit, p: Panel, dt: Panel['details'][number], outlineShape: boolean): 'val.holeOutside' | 'val.tooThin' | null {
  const { min, lim, own, plainRect, outlines } = fit;
  if (dt.op === 'score') return null;
  // Adds and Cuts across the edge shape the outline: only one that misses the panel entirely is a problem
  if (dt.op === 'add' || outlineShape) {
    // an Add standing alone (its own ring), or a Cut that misses the material, does nothing useful
    const alone = dt.op === 'add' && own.rings.some((r) => r.every((e) => e.key.startsWith(dt.id + '.')));
    const misses = dt.op === 'cut' && !touchesMaterial(own, dt);
    return alone || misses ? 'val.holeOutside' : null;
  }
  if (!plainRect || (dt.rot && dt.shape !== 'circle')) {
    // any outline (or a turned shape): the shape must lie inside the panel's material, a cut with a web around it
    const polys = instancePolys(dt).flatMap((ip) => ip.polys);
    const inRing = (q: P2) => outlines.some((o) => pointInPolygon(q, o));
    if (!polys.every((poly) => poly.every(inRing))) return 'val.holeOutside';
    if (dt.op === 'cut' && polys.some((poly) => outlines.some((o) => webTo(poly, o) < min - 1e-9))) return 'val.tooThin';
    return null;
  }
  const bb = detailBBox(dt);
  if (bb.minX < 0 || bb.minY < 0 || bb.maxX > p.w || bb.maxY > p.h) return 'val.holeOutside';
  const thin = bb.minX - lim.x0 < min - 1e-9 || bb.minY - lim.y0 < min - 1e-9 || lim.x1 - bb.maxX < min - 1e-9 || lim.y1 - bb.maxY < min - 1e-9;
  return dt.op === 'cut' && thin ? 'val.tooThin' : null;
}

/** Smallest distance from a closed polygon's edges to a ring's edges (they do not cross). */
export function webTo(poly: P2[], ring: P2[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++)
    for (let j = 0; j < ring.length; j++) {
      best = Math.min(best, segDistPoint(poly[i], ring[j], ring[(j + 1) % ring.length]), segDistPoint(ring[j], poly[i], poly[(i + 1) % poly.length]));
    }
  return best;
}

/**
 * On a rectangular board (a plain rectangle, or a wall without moved corners or points), do the
 * cut-backs of two opposite edges come closer than the web at any height? e1 and e3 run in opposite
 * directions (e1 up from the bottom right, e3 down from the top left), as do e0 and e2.
 */
function thinBetweenJoints(p: Panel, notches: Record<string, { s0: number; s1: number; depth: number }[]>, min: number): boolean {
  const plain = p.sketch.kind === 'wall' ? !p.sketch.corners && !p.sketch.inserts?.length : isRectSketch(p);
  if (!plain || p.details.length) return false;
  const cutBacks = (k: string) => (notches[k] ?? []).filter((x) => x.depth > 1e-6);
  for (const [ka, kb, across, along] of [['e1', 'e3', p.w, p.h], ['e0', 'e2', p.h, p.w]] as const) {
    for (const x of cutBacks(ka))
      for (const y of cutBacks(kb)) {
        // y's range measured the same way as x's
        const y0 = along - y.s1, y1 = along - y.s0;
        if (Math.min(x.s1, y1) - Math.max(x.s0, y0) > 1e-6 && across - x.depth - y.depth < min - 1e-6) return true;
      }
  }
  return false;
}

/** Where each joint notch cuts back into the panel (a cut-back's rectangle along its edge), with that edge. */
function jointBands(p: Panel, notches: Record<string, { s0: number; s1: number; depth: number }[]>) {
  const out: { a: P2; b: P2; band: P2[] }[] = [];
  for (const e of ownOutline(p).rings.flat()) {
    const dir = segDir(e), ie = segInward(e);
    const at = (s: number, dd: number) => ({ x: e.a.x + dir.x * s + ie.x * dd, y: e.a.y + dir.y * s + ie.y * dd });
    for (const x of notches[e.key] ?? []) if (x.depth > 1e-6) out.push({ a: e.a, b: e.b, band: [at(x.s0, 0), at(x.s1, 0), at(x.s1, x.depth), at(x.s0, x.depth)] });
  }
  return out;
}

const segsMeet = (p1: P2, p2: P2, q1: P2, q2: P2) => {
  const cr = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d1 = cr(q1, q2, p1), d2 = cr(q1, q2, p2), d3 = cr(p1, p2, q1), d4 = cr(p1, p2, q2);
  return d1 * d2 <= 0 && d3 * d4 <= 0 && Math.min(p1.x, p2.x) <= Math.max(q1.x, q2.x) + 1e-9 && Math.min(q1.x, q2.x) <= Math.max(p1.x, p2.x) + 1e-9 && Math.min(p1.y, p2.y) <= Math.max(q1.y, q2.y) + 1e-9 && Math.min(q1.y, q2.y) <= Math.max(p1.y, p2.y) + 1e-9;
};

/**
 * A cut that comes into a joint's notch band, or closer to it than the
 * material's web, without crossing that edge (BUGFIX_PLAN B9): a notch cut
 * down from a wall's top into its bottom fingers. A cut across the jointed
 * edge itself is laid out around by the joint (surviving contact) instead.
 */
function cutNearJoint(bands: ReturnType<typeof jointBands>, dt: Panel['details'][number], min: number): boolean {
  if (dt.op !== 'cut' || dt.through || !bands.length) return false;
  for (const poly of instancePolys(dt).flatMap((x) => x.polys)) {
    for (const b of bands) {
      const crosses = poly.some((q, i) => segsMeet(q, poly[(i + 1) % poly.length], b.a, b.b));
      if (crosses) continue;
      const inside = poly.some((q) => pointInPolygon(q, b.band)) || b.band.some((q) => pointInPolygon(q, poly));
      if (inside || webTo(poly, b.band) < min - 1e-6) return true;
    }
  }
  return false;
}

/** Does a cut shape reach the panel's material (it changed the outline)? */
function touchesMaterial(own: ReturnType<typeof ownOutline>, dt: Panel['details'][number]): boolean {
  return own.rings.some((r) => r.some((e) => e.key.startsWith(dt.id + '.')));
}

/** Connected pieces a panel's material falls into after through-cuts (0 = removed). */
function fragmentsAfterThrough(d: Design, id: string): number {
  const p = d.panels[id];
  const own = ownOutline(p);
  try {
    const mat = own.rings.map((r) => [ring(r.map((e) => e.a))]);
    const left = polygonClipping.difference(mat, ...throughRegions(d, id).map((r) => [ring(r)]));
    return left.filter((pp) => Math.abs(polygonArea(pp[0].slice(0, -1).map(([x, y]) => ({ x, y })))) > 0.5).length;
  } catch {
    return own.rings.length;
  }
}

/** Which way each piece lies: only where pieces may be turned against the grain does that need the layout they are cut in. */
function turned(d: Design): { copies: PieceCopy[]; placements: ReturnType<typeof pack> } {
  if (d.allowRotate) return layoutOf(d);
  const copies = copiesOf(d);
  return { copies, placements: pack(d, copies) };
}

/** Fold-over rules (foldform's, plus webs, collisions and flute direction). */
function foldOverIssues(d: Design): Issue[] {
  const out: Issue[] = [];
  const fos = allFoldOvers(d);
  if (!fos.length) return out;
  const { copies, placements: pl } = turned(d);
  for (const { panelId, f, g } of fos) {
    const p = d.panels[panelId];
    const target = { kind: 'panel' as const, id: panelId };
    const fm = matOf(d, panelId);
    const t = fm.thickness, c = fm.clearance;
    const dims = foldOverDims(d, p, f);
    const vars = { panel: p.name };
    if (p.h <= 2 * t) out.push({ key: 'val.foldShort', vars, target });
    if (f.depth !== null && f.depth > 0.45 * p.h + 1e-9) out.push({ key: 'val.hemDeep', vars, target });
    if (f.lock === 'tabs') {
      if (f.depth !== null) out.push({ key: 'val.lockHem', vars, target });
      if (dims.lockDepth > 0.6 * p.h + 1e-9) out.push({ key: 'val.lockDeep', vars, target });
      const L = g.liner.x1 - g.liner.x0;
      const w = g.tabs[0] ? g.tabs[0].x1 - g.tabs[0].x0 : 0;
      if (L < 2 * c + 2 + 2 * w) out.push({ key: 'val.foldNarrow', vars, target });
    }
    // flute direction on 4 mm board: a fold-over score across the flutes cracks
    if (fm.kind === 'corrugated' && t >= 3.5 && fm.grain !== 'none') {
      const copy = copies.find((x) => x.copy === 0 && x.panels.some((n) => n.panelId === panelId));
      const place = copy && pl[copy.key];
      const n = copy?.panels.find((x) => x.panelId === panelId);
      if (place && n) {
        const e = g.liner.e;
        const a = applyX(n.xf, e.a), b = applyX(n.xf, e.b);
        let dx = b.x - a.x, dy = b.y - a.y;
        if (place.rot === 90 || place.rot === 270) [dx, dy] = [-dy, dx];
        const along = fm.grain === 'x' ? Math.abs(dx) : Math.abs(dy);
        if (along < 0.7 * Math.hypot(dx, dy)) out.push({ key: 'val.flute', vars, target });
      }
    }
  }
  // liners must not meet each other (inside corners)
  for (let i = 0; i < fos.length; i++)
    for (let j = i + 1; j < fos.length; j++) {
      const A = linerBox(d, fos[i]), B = linerBox(d, fos[j]);
      if (A && B && boxesOverlap(A, B)) out.push({ key: 'val.linerCollide', vars: { a: d.panels[fos[i].panelId].name, b: d.panels[fos[j].panelId].name }, target: { kind: 'panel', id: fos[i].panelId } });
    }
  return out;
}

/** World corner points of a folded liner slab. */
function linerBox(d: Design, fo: ReturnType<typeof allFoldOvers>[number]) {
  const p = d.panels[fo.panelId];
  const t = tOf(d, fo.panelId);
  const { e, x0, x1, q0, q1, z0 } = fo.g.liner;
  const dir = segDir(e), inw = segInward(e);
  const pts: V3[] = [];
  for (const s of [x0, x1]) for (const q of [q0, q1]) for (const z of [z0 + 0.01, z0 + t - 0.01]) pts.push(toWorld(p.frame, e.a.x + dir.x * s + inw.x * q, e.a.y + dir.y * s + inw.y * q, z));
  return pts;
}
/** Do two convex point sets' volumes overlap (separating-axis test on their bounding boxes in a shared frame)? */
function boxesOverlap(a: V3[], b: V3[]): boolean {
  for (let k = 0; k < 3; k++) {
    const amin = Math.min(...a.map((p) => p[k])), amax = Math.max(...a.map((p) => p[k]));
    const bmin = Math.min(...b.map((p) => p[k])), bmax = Math.max(...b.map((p) => p[k]));
    if (amax <= bmin + 1e-6 || bmax <= amin + 1e-6) return false;
  }
  return true;
}

type Poly = [number, number][];
const ring = (pts: { x: number; y: number }[]): Poly => pts.map((p) => [Math.round(p.x * 1e6) / 1e6, Math.round(p.y * 1e6) / 1e6]);
function overlapArea(a: Poly, b: Poly): number {
  try {
    const r = polygonClipping.intersection([a], [b]);
    let area = 0;
    for (const poly of r)
      poly.forEach((rg, i) => {
        let s = 0;
        for (let k = 0; k < rg.length - 1; k++) s += rg[k][0] * rg[k + 1][1] - rg[k + 1][0] * rg[k][1];
        area += (i === 0 ? 1 : -1) * Math.abs(s / 2);
      });
    return area;
  } catch {
    return 0;
  }
}

/** Text that failed to outline, cut-through letters with islands, and cut shapes that overlap (doubled cut lines). */
function shapeIssues(d: Design): Issue[] {
  const out: Issue[] = [];
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    const cuts: { id: string; inst: number; poly: Poly; bb: [number, number, number, number] }[] = [];
    for (const dt of p.details) {
      if (dt.shape === 'text' && dt.text) {
        const tb = textBox(dt);
        const o = outlineText(dt.text.value, dt.text.font as FontId, dt.text.size);
        if (!tb.ok) out.push({ key: 'val.textFailed', vars: { panel: p.name, chars: o?.missing.join(' ') ?? '' }, target: { kind: 'detail', id: dt.id } });
        if (dt.op === 'cut' && o && o.polys.some((a, i) => o.polys.some((b, j) => i !== j && pointInPolygon(a[0], b))))
          out.push({ key: 'val.stencil', vars: { panel: p.name }, target: { kind: 'detail', id: dt.id } });
        continue; // letters are allowed to touch each other
      }
      if (dt.op !== 'cut' || isOutlineShape(p, dt.id)) continue;
      // a cut-out path (a sticker, an imported drawing) with outlines inside its outlines: those islands fall out
      const polys = detailPolys(dt);
      if (dt.shape === 'path' && dt.path && polys.some((a, i) => polys.some((b, j) => i !== j && a.length && b.length >= 3 && pointInPolygon(a[0], b))))
        out.push({ key: 'val.stencilShape', vars: { panel: p.name }, target: { kind: 'detail', id: dt.id } });
      detailInstances(dt).forEach((inst, k) => {
        for (const c of shapeContours(inst)) {
          const pts = flattenContour(c, 0.05);
          const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
          cuts.push({ id: dt.id, inst: k, poly: ring(pts), bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
        }
      });
    }
    const flagged = new Set<string>();
    for (let i = 0; i < cuts.length; i++)
      for (let j = i + 1; j < cuts.length; j++) {
        const a = cuts[i], b = cuts[j];
        // one shape's own outlines (a sticker's eyes inside its face) are not two shapes overlapping (BUGFIX_PLAN B17)
        if (a.id === b.id && a.inst === b.inst) continue;
        if (a.bb[0] > b.bb[2] + 1e-6 || b.bb[0] > a.bb[2] + 1e-6 || a.bb[1] > b.bb[3] + 1e-6 || b.bb[1] > a.bb[3] + 1e-6) continue;
        const touching = overlapArea(a.poly, b.poly) > 1e-4;
        const key = `${a.id}|${b.id}`;
        if (touching && !flagged.has(key)) {
          flagged.add(key);
          out.push({ key: 'val.shapesOverlap', vars: { panel: p.name }, target: { kind: 'detail', id: b.id } });
        }
      }
  }
  return out;
}

/** Pieces that overlap each other or lie outside their sheet (after manual moves). */
function sheetIssues(d: Design): Issue[] {
  const out: Issue[] = [];
  // the pieces the app lays never touch: only those kept or placed by hand can, and the packer has them where they are
  const copies = copiesOf(d);
  const pl = pack(d, copies);
  const placed = copies
    .filter((c) => pl[c.key])
    .map((c) => {
      const xf = placementXform(pl[c.key], c.h, c.w);
      const outer = c.contours.find((x) => x.role === 'outer');
      const own = outer ? flattenContour(outer.contour, 0.2) : [];
      const pts = own.map((q) => applyX(xf, q));
      // the file cuts a kiss-scored piece mirrored in its box: the plan draws it as designed
      const cut = c.mirror ? own.map((q) => applyX(xf, { x: c.w - q.x, y: q.y })) : pts;
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
      const m = sheetAt(d, pl[c.key].mat, pl[c.key].sheet);
      return { c, sheet: `${pl[c.key].mat ?? ''}#${pl[c.key].sheet}`, W: m.w, H: m.h, poly: ring(pts), cut: ring(cut), bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    });
  const name = (k: string) => d.panels[pieceRoot(k)]?.name ?? '?';
  // a piece (its whole folded net) that cannot fit inside the margin, turned only where the grain allows (BUGFIX_PLAN B15)
  const big = new Set<string>(), named = new Set<string>();
  for (const c of copies) {
    if (c.copy) continue;
    const prof = profileOf(d, c.mat);
    const W = prof.sheetW - 2 * d.sheetMargin, H = prof.sheetH - 2 * d.sheetMargin;
    const fits0 = c.w <= W + 1e-6 && c.h <= H + 1e-6, fits90 = c.h <= W + 1e-6 && c.w <= H + 1e-6;
    const canTurn = prof.grain === 'none' || !!d.allowRotate;
    if (fits0 || (canTurn && fits90)) continue;
    big.add(c.pieceKey);
    const root = pieceRoot(c.pieceKey);
    if (named.has(root)) continue;
    named.add(root);
    out.push({ key: fits90 ? 'val.tooBigGrain' : 'val.tooBig', vars: { panel: name(root) }, target: { kind: 'panel', id: root } });
  }
  // milestone 184: a board split with keys is said, once (a note: it cuts as it is)
  const keyed = new Set<string>();
  for (const c of copies) {
    const root = pieceRoot(c.pieceKey);
    if (c.copy || !c.frag || !d.panels[root]?.keyed || keyed.has(root)) continue;
    keyed.add(root);
    out.push({ key: 'val.keyed', vars: { panel: name(root), n: c.frag.n }, target: { kind: 'panel', id: root } });
  }
  // a piece outside its sheet or in its margin (BUGFIX_PLAN B16); one too big for the sheet is reported as that instead
  const M = d.sheetMargin;
  for (const a of placed)
    if (!big.has(a.c.pieceKey) && (a.bb[0] < M - 1e-6 || a.bb[1] < M - 1e-6 || a.bb[2] > a.W - M + 1e-6 || a.bb[3] > a.H - M + 1e-6))
      out.push({ key: 'val.offSheet', vars: { panel: name(a.c.pieceKey), copy: a.c.copy + 1 }, target: { kind: 'panel', id: pieceRoot(a.c.pieceKey) } });
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i], b = placed[j];
      if (a.sheet !== b.sheet || a.bb[0] > b.bb[2] || b.bb[0] > a.bb[2] || a.bb[1] > b.bb[3] || b.bb[1] > a.bb[3]) continue;
      if (overlapArea(a.poly, b.poly) > 1e-3)
        out.push({ key: 'val.piecesOverlap', vars: { a: name(a.c.pieceKey), b: name(b.c.pieceKey) }, target: { kind: 'panel', id: pieceRoot(b.c.pieceKey) } });
      // clear on the plan, but not in the file
      else if ((a.c.mirror || b.c.mirror) && overlapArea(a.cut, b.cut) > 1e-3)
        out.push({ key: 'val.piecesOverlapCut', vars: { a: name(a.c.pieceKey), b: name(b.c.pieceKey) }, target: { kind: 'panel', id: pieceRoot(b.c.pieceKey) } });
    }
  return out;
}

/**
 * Panels that touch or run into each other with no joint between them
 * (milestone 16): never silent. Pairs already named by another joint message
 * are left to that message.
 */
/** Contacts shorter than this (mm) are reported as too short to join (a corner grazing another panel). */
const SHORT_CONTACT = 10;
/** How far a rigid lid may sit in a wall it covers before it is reported as running into it (mm): a clearance's worth. */
const RIGID_OVERLAP = 0.2;

function contactIssues(d: Design, already: Issue[]): Issue[] {
  const name = (id: string) => d.panels[id]?.name ?? '?';
  // a lid's closure joins it to every wall it covers (milestone 67)
  const covered = closureCovers(d);
  const joined = new Set([...Object.values(d.connections).map((c) => pairKey(c.a.panelId, c.b.panelId)), ...covered]);
  const named = new Set(already.filter((i) => i.pair).map((i) => pairKey(i.pair![0], i.pair![1])));
  const unjoined = new Set(d.noAutoSeams ?? []);
  const mob = motionBoundaryPairs(d);
  const out: Issue[] = [];
  for (const c of panelContacts(d)) {
    const k = pairKey(c.a, c.b);
    if (mob.has(k)) continue;
    // a lid lies on the walls it covers; a rigid lid that runs into one of them does not close (the owner, 6 December
    // 2026: a plywood hinged lid ran into its side walls' tops, with no message)
    if (covered.has(k) && !named.has(k) && c.depth > RIGID_OVERLAP && [c.a, c.b].every((id) => matOf(d, id).kind === 'plywood')) {
      out.push({ key: 'val.collide', vars: { a: name(c.a), b: name(c.b), angle: Math.round(c.angle), len: Math.round(c.extent) }, target: { kind: 'panel', id: c.a }, pair: [c.a, c.b] });
      continue;
    }
    if (joined.has(k) || named.has(k)) continue;
    // faces of a shape folded from card that meet only at a corner of the shape: the card bends there, so they do not
    // run into each other (the owner's report of 20 November: a 4-to-8 loft folded with four "run into each other"
    // problems, from the faces' thickness at its sharp top corners). Boards keep the check: they are thick.
    if (d.make?.as === 'fold' && meetAtCorner(d, c.a, c.b)) continue;
    // 5a: a board with no straight part between two bands (a half-round end) only touches what the bands curve round
    if (c.depth <= TOUCH_EPS && c.extent < SHORT_CONTACT && (bandLink(d, c.a) || bandLink(d, c.b))) continue;
    if (c.depth <= TOUCH_EPS && !unjoined.has(k) && c.extent <= Math.hypot(tOf(d, c.a), tOf(d, c.b)) + 2 * TOUCH_EPS && carriesOn(d, c.a, c.b)) continue;
    const key: MsgKey =
      c.depth > TOUCH_EPS
        ? 'val.collide'
        : c.coplanar
          ? 'val.notJoined.sideBySide'
          : c.angle < 0.02
            ? 'val.notJoined.faceToFace'
            : unjoined.has(k)
              ? 'val.notJoined.unjoined'
              : c.extent < SHORT_CONTACT
                ? 'val.notJoined.short'
              : c.angle < MIN_CORNER - 1e-6
                ? 'val.notJoined.angle'
                : 'val.notJoined.noFit';
    out.push({ key, vars: { a: name(c.a), b: name(c.b), angle: Math.round(c.angle), len: Math.round(c.extent) }, target: { kind: 'panel', id: c.a }, pair: [c.a, c.b] });
  }
  return out;
}

/**
 * Does one of two boards only carry on, flat, from a wall the other is joined to (a header standing up off the back wall)?
 * Its foot then rests on the end of the other over no more than their thickness: the wall holds both, and there is no
 * room for a joint.
 */
function carriesOn(d: Design, a: string, b: string): boolean {
  const cs = Object.values(d.connections).filter((c) => !c.broken);
  return [[a, b], [b, a]].some(([x, y]) =>
    cs.some((f) => f.grown && f.kind === 'fold' && f.b.panelId === x && Math.abs(f.angle - 180) < 1e-6 &&
      cs.some((c) => c.kind !== 'butt' && ((c.a.panelId === f.a.panelId && c.b.panelId === y) || (c.b.panelId === f.a.panelId && c.a.panelId === y)))));
}

/** Two faces of a made model that share a corner of the shape (and no more than that). */
function meetAtCorner(d: Design, a: string, b: string): boolean {
  const A = d.panels[a], B = d.panels[b];
  if (!A?.src || !B?.src) return false;
  const corners = (p: typeof A) => {
    const f = p.frame;
    const pts = p.sketch.kind === 'poly' ? p.sketch.pts : [{ x: 0, y: 0 }, { x: p.w, y: 0 }, { x: p.w, y: p.h }, { x: 0, y: p.h }];
    return pts.map((q) => [0, 1, 2].map((i) => f.o[i] + f.u[i] * q.x + f.v[i] * q.y));
  };
  const tol = Math.max(0.6, 2 * Math.max(tOf(d, a), tOf(d, b)));
  const pa = corners(A), pb = corners(B);
  const shared = pa.filter((p) => pb.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < tol)).length;
  return shared === 1;
}
