// The grow ghost as the grow card and the stage both see it: the joint, the
// part of the edge, and the outline (edited by hand on the ghost, or trimmed to
// what it would run into when adapting is on).
import type { Design, Panel, WallSketch } from '../model/types';
import { growKind, useStore, type CloseAs, type GrowOptions } from '../store/store';
import { closeAsRecipe, closeChoice, closeChoices, wallClosesBox } from '../easy/lid';
import { closeBoxGo } from '../easy/actions';
import { checkHinge } from '../model/hinge';
import { fromHinge } from '../model/hinge';
import { defaultOffset, growPanel, MIN_PANEL, seatingOf } from '../model/ops';
import { connectionsFor, gluesByDefault, matOf } from '../model/materials';
import { designKind } from '../model/jointDefaults';
import { netOverlaps } from '../model/pieces';
import type { ConnectionKind } from '../model/types';
import { adaptiveSketch, edgeFreeSpans, edgeHasRoom, ghostNeighbours, ghostPanel } from '../model/adapt';
import { edgeLength } from '../model/frame';
import { findEdge, isCurveKey, panelEdges, segLength } from '../model/edges';
import type { MsgKey } from '../i18n';
import { followChoice, followGo, followPreview, type FollowChoice } from './follow';

export type EffectiveGrow = {
  kind: ReturnType<typeof growKind>;
  angle: number;
  dir: 'up' | 'down';
  offset: number;
  span: [number, number] | null;
  /** The outline that will be committed (hand edits, else the adaptive trim when on), or null for a plain rectangle. */
  sketch: WallSketch | null;
  adaptive: WallSketch | null;
  ghost: Panel | null;
  /** The ghost before any outline change (for snapping). */
  plain: Panel | null;
};

export function effectiveGrow(d: Design, parentId: string, edge: string, grow: GrowOptions): EffectiveGrow {
  const kind = growKind(d, grow, parentId);
  const { angle, dir } = fromHinge(grow.angle);
  const parent = d.panels[parentId];
  const offset = defaultOffset(d, kind, parentId, angle);
  let span: [number, number] | null = grow.span ?? null;
  if (!span && parent && findEdge(parent, edge) && offset === 0) {
    // the largest free stretch; the whole edge stays "no span"
    const L = edgeLength(parent, edge);
    const free = edgeFreeSpans(d, parentId, edge);
    const best = free.reduce<[number, number] | null>((b, x) => (!b || x[1] - x[0] > b[1] - b[0] ? x : b), null);
    if (best && !(best[0] < 1e-6 && best[1] > L - 1e-6)) span = best;
  }
  const spec = { height: grow.height, angle, dir, kind, offset, seating: seatingOf(kind, angle), span };
  const plain = ghostPanel(d, parentId, edge, spec);
  const adaptive = grow.adapt !== false && plain ? adaptiveSketch(d, plain, ghostNeighbours(d, parentId)) : null;
  const sketch = grow.sketch ?? adaptive;
  const ghost = sketch ? ghostPanel(d, parentId, edge, { ...spec, sketch }) : plain;
  return { kind, angle, dir, offset, span, sketch, adaptive, ghost, plain };
}

/**
 * Grow the panel the grow ghost shows (its ✓): one undo step, then the new
 * panel is selected. `own` grows it as its own piece (a joint that is not a
 * fold), when a fold would make its net overlap when flat (milestone 35).
 */
export function doGrow(panelId: string, edge: string, own?: ConnectionKind): string | null {
  const st = useStore.getState();
  const grow = st.grow;
  let res: ReturnType<typeof growPanel> = null;
  st.apply((d) => void (res = growWith(d, panelId, edge, grow, own)));
  const r = res as ReturnType<typeof growPanel>;
  if (r) st.select({ kind: 'panel', id: r.panelId });
  // Quick build's Wall / lid goes back to Select (milestone 38)
  if (r && useStore.getState().tool === 'wall') useStore.getState().setTool('select');
  return r?.panelId ?? null;
}

/**
 * ✓ on a grow that closes a box (milestone 77): what the grow card chose, in
 * one undo step: the box's lid (lifts off, hinged), or the board grown with its
 * joint (*Fixed*), or folded with that closure style. Selects what was made.
 */
export function closeAsGo(panelId: string, edge: string, tray: string | null, choice: CloseAs): string | null {
  const st = useStore.getState();
  const grow = st.grow;
  let id: string | null = null;
  st.apply((d) => void (id = closeAsRecipe(d, tray, choice, (own) => growWith(d, panelId, edge, grow, own)?.panelId ?? null, panelId, grow.kind)));
  if (id) useStore.getState().select({ kind: 'panel', id });
  return id;
}

/** Grow what the grow ghost shows for these options (the edit `doGrow` makes). */
export function growWith(d: Design, panelId: string, edge: string, grow: GrowOptions, own?: ConnectionKind): ReturnType<typeof growPanel> {
  const effKind = own ?? growKind(d, grow, panelId);
  const eg = effectiveGrow(d, panelId, edge, grow);
  const { angle, dir } = fromHinge(grow.angle);
  // a joint the student did not pick follows the design's (or the material's) default whenever the angle allows
  const m = matOf(d, panelId);
  const sq = connectionsFor(m, 90);
  const pref = own ?? (grow.kind && grow.kind === effKind ? effKind : (designKind(d, 'base', sq, m.kind) ?? sq[0]));
  return growPanel(d, panelId, edge, { height: grow.height, angle, dir, kind: effKind, pref, span: eg.span, sketch: eg.sketch, slant: true });
}

/**
 * Would growing this fold make its net overlap when it lies flat (milestone
 * 35)? The overlapping panels, from a copy of the design with the panel grown.
 */
export function growOverlap(d: Design, panelId: string, edge: string, grow: GrowOptions): string[] {
  const eg = effectiveGrow(d, panelId, edge, grow);
  if (eg.kind !== 'fold') return [];
  const copy: Design = JSON.parse(JSON.stringify(d));
  const { angle, dir } = fromHinge(grow.angle);
  const r = growPanel(copy, panelId, edge, { height: grow.height, angle, dir, kind: 'fold', span: eg.span, sketch: eg.sketch, slant: true });
  if (!r) return [];
  return netOverlaps(copy)
    .filter((o) => o.a === r.panelId || o.b === r.panelId)
    .map((o) => (o.a === r.panelId ? o.b : o.a));
}

/** The joint a panel grown as its own piece uses: the design's wall-to-base kind if it is not a fold, else a glue flap on card and corrugated, tabs and slots otherwise. */
export function ownGrowKind(d: Design, panelId: string): ConnectionKind {
  const m = matOf(d, panelId);
  const ok = connectionsFor(m, 90).filter((k) => k !== 'fold');
  return designKind(d, 'base', ok, m.kind) ?? (gluesByDefault(m) ? 'glue' : 'tabslot');
}

/**
 * What the grow's ✓ does (milestone 114), for the 3D stage and the Net view
 * alike: in Quick build a ghost across a box's top makes the box's lid; in
 * Workshop one that closes a box makes what the grow card chose; otherwise
 * the board is grown. Disabled when the hinge is blocked, unless it closes a
 * box with a lid that opens. `over`: the boards the new one would overlap in
 * the flat, with `own` to cut it as its own piece instead.
 */
export type GrowConfirm = {
  ok: () => void;
  disabled: boolean;
  closes: ReturnType<typeof wallClosesBox>;
  closesW: ReturnType<typeof closeChoices>;
  closeAs: CloseAs | null;
  over: string[];
  own: () => void;
  blocked: boolean;
  /** Off a box wall's top edge: the lid that follows the walls, offered (and, when `on`, what ✓ makes). */
  follow: FollowChoice | null;
};
export function growConfirm(d: Design, panelId: string, edge: string, grow: GrowOptions, advanced: boolean): GrowConfirm | null {
  const parent = d.panels[panelId];
  if (!parent || !edgeHasRoom(d, panelId, edge)) return null;
  // a lid that follows the walls (5 December 2026): ✓ makes it, whatever the ghost's height and angle
  const follow = followChoice(d, panelId, edge, grow);
  if (follow?.on) {
    const made = !!followPreview(d, panelId, edge, follow.lock).made;
    return { ok: () => void followGo(panelId, edge, follow.lock), disabled: !made, closes: null, closesW: null, closeAs: null, over: [], own: () => undefined, blocked: false, follow };
  }
  const eg = effectiveGrow(d, panelId, edge, grow);
  if (!eg.ghost) return null;
  const check = checkHinge(d, panelId, edge, grow.angle, grow.height);
  const blocked = !!check.blocking;
  const closes = advanced ? null : wallClosesBox(d, panelId, edge, eg.ghost);
  const closesW = advanced ? closeChoices(d, panelId, edge, eg.ghost, grow.kind) : null;
  const closeAs = closesW ? closeChoice(closesW, grow.closeAs) : null;
  const over = growOverlap(d, panelId, edge, grow);
  return {
    ok: () => void (closes ? closeBoxGo(closes.tray, closes.choice) : closesW && closeAs ? closeAsGo(panelId, edge, closesW.tray, closeAs) : doGrow(panelId, edge)),
    disabled: blocked && !closes && !(closesW && closeAs && closeAs !== 'fixed' && !closeAs.startsWith('style:')),
    closes,
    closesW,
    closeAs,
    over,
    own: () => void doGrow(panelId, edge, ownGrowKind(d, panelId)),
    blocked,
    follow,
  };
}

/** The edges a board can grow a new one from (the Edges list, the edge chooser, the stage's edge handles): long enough, straight, with room. */
export function growableEdges(d: Design, panelId: string): string[] {
  const p = d.panels[panelId];
  if (!p) return [];
  return panelEdges(p)
    .filter((e) => segLength(e) >= MIN_PANEL && !isCurveKey(e.key) && edgeHasRoom(d, panelId, e.key, MIN_PANEL))
    .map((e) => e.key);
}

/**
 * What a grow makes, in the student's words (the Workshop brief, 5 December 2026, milestone 2): a lid when it closes a
 * box, a wall when it stands (or hangs) straight, else an extension of the board, flat or at an angle. Its size field
 * is named for it: *Height*, *Depth* or *Extension*.
 */
export type GrowResult = 'wall' | 'lid' | 'ext';
export function growResult(ghost: Pick<Panel, 'frame'> | null, closes: boolean): GrowResult {
  if (closes) return 'lid';
  const v = ghost?.frame.v;
  return v && Math.abs(v[1]) > 0.985 ? 'wall' : 'ext';
}

/**
 * How the grown board will be joined, as the grow summary words it: one piece with a fold (a living hinge in plywood),
 * a separate piece and its joint, or a lid of its own. `shut`: a board jointed across a box's top closes it for good.
 */
export function growJoin(d: Design, panelId: string, kind: ConnectionKind, closeAs: CloseAs | null): { key: MsgKey; joint?: ConnectionKind; style?: string; shut?: boolean } {
  const ply = matOf(d, panelId).kind === 'plywood';
  if (closeAs === 'liftoff') return { key: 'grow.join.liftoff' };
  if (closeAs?.startsWith('style:')) return { key: 'grow.join.foldStyle', style: closeAs.slice(6) };
  if (closeAs === 'hinged' || (kind === 'fold' && closeAs !== 'fixed')) return { key: ply ? 'grow.join.living' : 'grow.join.fold' };
  return { key: OWN_JOIN[kind] ?? 'grow.join.other', joint: kind, shut: closeAs === 'fixed' };
}
const OWN_JOIN: Partial<Record<ConnectionKind, MsgKey>> = {
  finger: 'grow.join.finger',
  tabslot: 'grow.join.tabslot',
  glue: 'grow.join.glue',
  lean: 'grow.join.lean',
  halflap: 'grow.join.halflap',
  lock: 'grow.join.lock',
};

/** The words on a grow's ✓ (canvas and card alike): *Add wall*, *Add lid* or *Add board*. */
export const growAddKey = (r: GrowResult): MsgKey => (r === 'wall' ? 'grow.add.wall' : r === 'lid' ? 'grow.add.lid' : 'grow.add.board');
