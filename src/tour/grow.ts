// The grow tutorial's steps (the owner, 25 December 2026: "a short tutorial shows how to grow a wall, a second wall, the
// resulting joint and how to change the joint type in the context card - both to rhe wall and to the base"). Done on a
// practice board (`practice.ts`), so nothing of the student's own design is touched; the same steps on foldable board
// and on plywood, in words that fit each.
import type { Connection, Design, V3 } from '../model/types';
import type { EditorState } from '../store/store';
import type { MsgKey } from '../i18n';
import { parentConnection, setConnection } from '../model/ops';
import { tOf } from '../model/materials';
import { toWorld } from '../model/frame';
import { edgeNeighbours, findEdge } from '../model/edges';
import { allowedKinds } from '../model/jointDefaults';
import { wallRecipe } from '../easy/recipes';
import { requestCamera } from './stage';
import { familyOf, growTourSeen } from './practice';
import type { Anchor, TourStep } from './steps';

/** The first of these that is on screen, in this order. */
const first = (...sel: string[]): Anchor => ({ dom: sel[0], or: sel.slice(1) });
const id = (x: string) => `[data-testid="${x}"]`;

/** The practice board. */
export const growBase = (d: Design): string | null => d.order.find((p) => !parentConnection(d, p)) ?? null;

/** The walls grown from it, oldest first. */
export function growWalls(d: Design): { id: string; edge: string; joint: string }[] {
  const b = growBase(d);
  return d.order.flatMap((p) => {
    const c = parentConnection(d, p);
    return c && c.a.panelId === b ? [{ id: p, edge: c.a.edge, joint: c.id }] : [];
  });
}

const beside = (d: Design, edge: string): string[] => {
  const b = growBase(d);
  return (b && edgeNeighbours(d.panels[b], edge)?.map((e) => e.key)) || [];
};

/** Two walls on edges beside each other, the newer second: the pair whose joint is shown. */
export function growPair(d: Design): [string, string] | null {
  const ws = growWalls(d);
  for (let j = ws.length - 1; j > 0; j--) for (let i = 0; i < j; i++) if (beside(d, ws[j].edge).includes(ws[i].edge)) return [ws[i].id, ws[j].id];
  return null;
}

/** Half way up the corner where the two walls meet. */
export function growCorner(d: Design): V3 | null {
  const pair = growPair(d), b = growBase(d);
  if (!pair || !b) return null;
  const ws = growWalls(d), p = d.panels[b];
  const [e, f] = pair.map((w) => findEdge(p, ws.find((x) => x.id === w)!.edge)!);
  const ends = (s: typeof e) => [s.a, s.b];
  const at = ends(e).find((x) => ends(f).some((y) => Math.hypot(x.x - y.x, x.y - y.y) < 1e-3));
  return at ? toWorld(p.frame, at.x, at.y, tOf(d, b) + Math.min(d.panels[pair[0]].h, d.panels[pair[1]].h) / 2) : null;
}

/** A joint of the board that is of another kind than when the step began. */
export function jointChanged(d: Design, entry: Design, board: string | null): boolean {
  return Object.values(d.connections).some((c) => (c.a.panelId === board || c.b.panelId === board) && !!entry.connections[c.id] && entry.connections[c.id].kind !== c.kind);
}

/** The wall whose joint is changed from its own card: the newer one. */
const wallOf = (d: Design) => growPair(d)?.[1] ?? growWalls(d).at(-1)?.id ?? null;

/** Another kind for a joint, one that holds (edge to edge last). */
function another(d: Design, c: Connection | null) {
  const ks = c ? allowedKinds(d, c).filter((k) => k !== c.kind) : [];
  return ks.find((k) => k !== 'butt') ?? ks[0];
}
const change = (d: Design, joint: string | undefined) => {
  const c = joint ? d.connections[joint] : null, k = another(d, c);
  if (c && k) setConnection(d, c.id, { kind: k });
};

/** The camera out toward `to` (x, z) from the board's middle, set to one side so that the board stands clear of the step's card beside the rail. */
function look(s: EditorState, to: readonly [number, number]) {
  const b = growBase(s.design);
  if (!b) return;
  const p = s.design.panels[b], c = toWorld(p.frame, p.w / 2, p.h / 2, 0);
  const n = Math.hypot(...to) || 1, x = to[0] / n, z = to[1] / n;
  const k = s.lang === 'he' ? -42 : 42, at: V3 = [c[0] - z * k, 14, c[2] + x * k];
  requestCamera([at[0] + x * 350, 250, at[2] + z * 350], at);
}

const byFamily = (key: string) => (d: Design) => `${key}.${familyOf(d.material)}` as MsgKey;
const plain = (s: EditorState) => {
  if (s.tool !== 'select') s.setTool('select');
  if (s.viewPrefs.joints) s.setPrefs({ joints: false });
};
const onBoard = (s: EditorState, board: string | null) => {
  plain(s);
  // (selected anew: the board just grown has the selection, or its joint is still open on the card)
  s.set({ openJoint: null, edgePick: null });
  if (board) s.select({ kind: 'panel', id: board });
};

/** *Add from an edge*, then the edge (`want`, or any), then ✓. */
const growing = (want: (d: Design) => string[]) => (s: EditorState): Anchor => {
  if (s.selection?.kind === 'edge') return first(id('grow-go'), id('grow-card-go'));
  if (s.edgePick) return first(...want(s.design).map((e) => id(`edge-choice-${e}`)), id('edge-chooser'));
  const b = growBase(s.design);
  if (s.selection?.kind === 'panel' && s.selection.id === b) return first(id('add-from-edge'));
  return { stage: (d) => (b && d.panels[b] ? toWorld(d.panels[b].frame, d.panels[b].w / 2, d.panels[b].h / 2, tOf(d, b)) : null) };
};
/** The pictures; until they are there, what opens them: the menu, the joint's row, the *Joints* section. */
const joints = first(id('conn-kind-tiles'), id('conn-kind'), `${id('inspector-connection')} .conn-row`, id('joints-advanced'));

export const GROW_STEPS: TourStep[] = [
  { id: 'grow-welcome', anchor: { centre: true }, title: 'grow.tour.welcome.title', body: (d) => (growTourSeen(familyOf(d.material) === 'plywood' ? 'foldable' : 'plywood') ? byFamily('grow.tour.again')(d) : 'grow.tour.welcome.body') },
  {
    id: 'grow-first',
    side: true,
    anchor: growing(() => []),
    title: 'grow.tour.first.title',
    body: 'grow.tour.first.body',
    prepare: (s) => {
      onBoard(s, growBase(s.design));
      look(s, [170, 300]);
    },
    done: (s) => growWalls(s.design).length > 0,
    skip: (d) => {
      const b = growBase(d);
      if (b) wallRecipe(d, b, 'e0', 45);
    },
  },
  {
    id: 'grow-second',
    side: true,
    anchor: growing((d) => growWalls(d).flatMap((w) => beside(d, w.edge))),
    title: 'grow.tour.second.title',
    body: 'grow.tour.second.body',
    prepare: (s) => onBoard(s, growBase(s.design)),
    done: (s) => !!growPair(s.design),
    notQuite: (s) => (growWalls(s.design).length > 1 && !growPair(s.design) ? 'grow.tour.second.notQuite' : null),
    skip: (d) => {
      const b = growBase(d), w = growWalls(d)[0];
      if (b && w) wallRecipe(d, b, beside(d, w.edge)[1], d.panels[w.id].h);
    },
  },
  {
    id: 'grow-joint',
    side: true,
    anchor: { stage: growCorner },
    title: 'grow.tour.joint.title',
    body: byFamily('grow.tour.joint'),
    // the joints' labels are on, for the wall just grown, and the corner is turned to the front
    prepare: (s) => {
      onBoard(s, wallOf(s.design));
      s.setPrefs({ joints: true });
      const at = growCorner(s.design), b = growBase(s.design);
      if (!at || !b) return;
      const p = s.design.panels[b], c = toWorld(p.frame, p.w / 2, p.h / 2, 0);
      look(s, [at[0] - c[0], at[2] - c[2]]);
    },
    next: true,
  },
  {
    id: 'grow-wall-card',
    side: true,
    anchor: joints,
    title: 'grow.tour.wall.title',
    body: 'grow.tour.wall.body',
    prepare: (s) => onBoard(s, wallOf(s.design)),
    done: (s, entry) => jointChanged(s.design, entry, wallOf(entry)),
    skip: (d) => change(d, growWalls(d).find((w) => w.id === wallOf(d))?.joint),
  },
  {
    id: 'grow-base-card',
    side: true,
    anchor: joints,
    title: 'grow.tour.base.title',
    body: 'grow.tour.base.body',
    prepare: (s) => onBoard(s, growBase(s.design)),
    done: (s, entry) => jointChanged(s.design, entry, growBase(entry)),
    skip: (d) => change(d, growWalls(d)[0]?.joint),
  },
  {
    id: 'grow-finish',
    side: true,
    // the hoop that bends the wall: the one thing of a grown wall not used here
    anchor: first(id('panel-hinge-angle')),
    title: 'grow.tour.finish.title',
    body: 'grow.tour.finish.body',
    prepare: (s) => onBoard(s, wallOf(s.design)),
    next: true,
  },
];
