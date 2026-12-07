// One question on an edge (ONE_FRAME_PLAN.md U8): what a free edge can grow, as up to four pictures on the stage,
// each a faster way to a preview the edge already has. Nothing here edits the design until the student confirms:
// *Wall* and *Lid* set the grow preview (its ✓ makes the board, as before), *Flap* ends the edge with a flap (one edit,
// the same operation as the card's), and *More…* opens the edge's own card at its full depth. The app's own choice is
// marked, with one line of why.
import type { Design, FlapShape } from '../model/types';
import type { MsgKey } from '../i18n';
import { useStore, type GrowOptions } from '../store/store';
import type { Mode } from './features';
import { effectiveGrow, growResult } from '../views/ghost';
import { edgeHasRoom } from '../model/adapt';
import { closeChoices, heightMarks } from './lid';
import { matOf } from '../model/materials';
import { boardEnding, endingAdvice, type Ending } from '../model/endings';
import { edgeFeatureKind } from '../model/edgeFeatures';
import { addEdgeFlap, setEdgeFlap, setEnding } from '../model/ops';

export type EdgeEntry = 'wall' | 'lid' | 'flap' | 'more';

/** The grow a picture sets: its hinge (a grown fold's number) and its height. */
export type EdgeGrow = { angle: number; height: number };

export type EdgeMenu = {
  entries: EdgeEntry[];
  /** The app's choice, and why. */
  chosen: EdgeEntry;
  why: MsgKey;
  wall: EdgeGrow | null;
  lid: EdgeGrow | null;
  /** The flaps' row: *Plain · Tuck · Glue · More…*, the more unusual ones behind More…; null: no flap on this edge. */
  flaps: { first: Ending[]; more: Ending[]; why: Partial<Record<Ending, MsgKey>>; chosen: Ending; reason: MsgKey; now: Ending } | null;
};

/** The pictures a level shows (plan §6 U8 rule 4): Guided none of its own, Quick build three, Workshop all four. */
const LEVEL: Record<Mode, EdgeEntry[]> = { guided: [], quick: ['wall', 'lid', 'flap'], workshop: ['wall', 'lid', 'flap', 'more'] };

/** The hinges tried, in order: square up, square down, straight on. */
const HINGES = [90, 270, 180];

const plainAt = (d: Design, panelId: string, edge: string, angle: number, height: number) =>
  effectiveGrow(d, panelId, edge, { height, angle, adapt: false, span: null, sketch: null } as GrowOptions).plain;

/** A board standing up from this edge that closes nothing, at the height of the boards beside it (or 60 mm). */
export function wallGrow(d: Design, panelId: string, edge: string, height = 60): EdgeGrow | null {
  for (const angle of HINGES) {
    const g = plainAt(d, panelId, edge, angle, height);
    if (!g || growResult(g, false) !== 'wall') continue;
    if (closeChoices(d, panelId, edge, g)) continue;
    const beside = heightMarks(d, panelId, g).find((m) => m.key === 'grow.mark.asTall');
    return { angle, height: beside?.y ?? height };
  }
  return null;
}

/** A board from this edge that would reach the far wall and close the box: its hinge and that reach. */
export function lidGrow(d: Design, panelId: string, edge: string): EdgeGrow | null {
  for (const angle of HINGES.slice(0, 2)) {
    const tall = plainAt(d, panelId, edge, angle, 2000);
    const reach = tall && heightMarks(d, panelId, tall).find((m) => m.key === 'grow.mark.reach');
    if (!reach) continue;
    const g = plainAt(d, panelId, edge, angle, reach.y);
    if (g && closeChoices(d, panelId, edge, g)) return { angle, height: reach.y };
  }
  return null;
}

const FIRST: Ending[] = ['plain', 'tuck', 'glue'];
const MORE: Ending[] = ['dust', 'hang', 'foldover'];

/** The flaps' row for a free edge of card or corrugated (null on plywood, or an edge that takes none). */
export function flapRow(d: Design, panelId: string, edge: string): EdgeMenu['flaps'] {
  const p = d.panels[panelId];
  if (!p || matOf(d, panelId).kind === 'plywood') return null;
  const row = boardEnding(d, panelId, edge);
  const advice = endingAdvice(d, panelId, edge);
  if (row?.kind === 'free') return { first: FIRST, more: MORE, why: row.why, chosen: advice.ending, reason: advice.why, now: row.ending };
  if (row) return null;
  // a board not grown off another: a flap of any shape, no fold-over (its card's *Add flap*)
  // an edge no flap can go on (joined to another board, too short): no row (a joined edge's joint is on its pill)
  if (edgeFeatureKind('flap').blocked!(d, p, edge)) return null;
  const why: Partial<Record<Ending, MsgKey>> = { foldover: 'endings.why.notGrown' };
  const f = p.edgeFlaps?.find((x) => x.edge === edge);
  return { first: FIRST, more: MORE, why, chosen: advice.ending, reason: advice.why, now: f && f.shape !== 'lens' ? ((f.shape ?? 'plain') as Exclude<FlapShape, 'lens'>) : 'none' };
}

/** What a free edge offers at this level; null when it has no room to grow and takes no flap. */
export function edgeMenu(d: Design, panelId: string, edge: string, mode: Mode): EdgeMenu | null {
  const want = LEVEL[mode];
  if (!want.length || !d.panels[panelId]) return null;
  const room = edgeHasRoom(d, panelId, edge);
  const lid = room && want.includes('lid') ? lidGrow(d, panelId, edge) : null;
  const wall = room && want.includes('wall') ? wallGrow(d, panelId, edge) : null;
  const flaps = want.includes('flap') ? flapRow(d, panelId, edge) : null;
  const entries = want.filter((e) => (e === 'wall' ? !!wall : e === 'lid' ? !!lid : e === 'flap' ? !!flaps : room));
  if (!entries.length || (entries.length === 1 && entries[0] === 'more')) return null;
  // the app's choice: a lid where one closes the box, else a wall, else a flap
  const chosen: EdgeEntry = lid ? 'lid' : wall ? 'wall' : 'flap';
  const why: MsgKey = chosen === 'lid' ? 'edgeMenu.why.lid' : chosen === 'wall' ? 'edgeMenu.why.wall' : flaps!.reason;
  return { entries, chosen, why, wall, lid, flaps };
}

/**
 * A picture pressed (each an existing way in): *Wall* and *Lid* set the grow preview, whose ✓ makes the board;
 * *More…* opens the edge's card at its full depth; neither adds an undo step. A flap is one edit, as the card's.
 */
export function chooseEdge(entry: Exclude<EdgeEntry, 'flap'>, menu: EdgeMenu) {
  const st = useStore.getState();
  if (entry === 'more') return st.setPrefs({ growMore: true });
  const g = entry === 'lid' ? menu.lid : menu.wall;
  if (!g) return;
  // a lid that follows the walls is the card's own choice; these two are the plain preview
  st.setGrow({ angle: g.angle, height: g.height, follow: false, closeAs: null, span: null, sketch: null });
}

/** End a free edge with a flap of this shape (or none): the endings' operation where the board takes ends, else the card's *Add flap*. */
export function chooseFlap(panelId: string, edge: string, ending: Ending): boolean {
  const st = useStore.getState();
  let ok = false;
  st.apply((d) => {
    const row = boardEnding(d, panelId, edge);
    if (row?.kind === 'free') return void (ok = setEnding(d, panelId, edge, ending));
    const p = d.panels[panelId];
    const f = p?.edgeFlaps?.find((x) => x.edge === edge);
    if (ending === 'none') return void (f && (setEdgeFlap(d, panelId, edge, null), (ok = true)));
    if (ending === 'foldover') return;
    if (f) setEdgeFlap(d, panelId, edge, { shape: ending === 'plain' ? undefined : ending });
    else addEdgeFlap(d, panelId, edge, { shape: ending });
    ok = true;
  });
  return ok;
}
