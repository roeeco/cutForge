// The grow tutorial's steps (the owner, 25 December 2026: "a short tutorial shows how to grow a wall, a second wall, the
// resulting joint and how to change the joint type in the context card - both to rhe wall and to the base"; and 26
// December: "our biggest interface innovation is the fact we can grow walls by clicking on board and other walls edges,
// without even using the context card's buttons. THIS should be the first interaction to be practiced"). So the walls are
// grown on the stage, by clicking the edges lit there. The rest is the main flow (the same day: "we don't need to to tour
// the card, only the main interface and flow"): a hole, a second wall, their joint, *Joints*, *Outlines*, a divider and
// *Download for laser*; nothing in the card is part of it. Done on a
// practice board (`practice.ts`), so nothing of the student's own design is touched; the same steps on foldable board
// and on plywood, in words that fit each.
import type { Connection, Design, V3 } from '../model/types';
import type { EditorState } from '../store/store';
import type { MsgKey } from '../i18n';
import { addDetail, addDividerFor, parentConnection, setConnection, setWallCorner } from '../model/ops';
import { tOf } from '../model/materials';
import { toWorld } from '../model/frame';
import { edgeNeighbours, findEdge } from '../model/edges';
import { allowedKinds } from '../model/jointDefaults';
import { wallRecipe } from '../easy/recipes';
import { requestCamera, stageCamera } from './stage';
import { familyOf } from './practice';
import { growableEdges } from '../views/ghost';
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

/** A joint of another kind than when the step began, or whose tabs hold in another way. */
export function jointChanged(d: Design, entry: Design): boolean {
  return Object.values(d.connections).some((c) => {
    const was = entry.connections[c.id];
    return !!was && (was.kind !== c.kind || was.tabLen !== c.tabLen);
  });
}

/** The details cut out since the step began, and kept (not still waiting for their ✓). */
export function cutSince(s: Pick<EditorState, 'design' | 'pending'>, entry: Design): boolean {
  const had = new Set(entry.order.flatMap((id) => entry.panels[id].details.map((x) => x.id))), wait = new Set(s.pending?.ids ?? []);
  return s.design.order.some((id) => s.design.panels[id].details.some((x) => x.op === 'cut' && !had.has(x.id) && !wait.has(x.id)));
}

/** A wall whose outline is not what it was when the step began. */
export function reshaped(d: Design, entry: Design): boolean {
  return d.order.some((id) => !!entry.panels[id] && JSON.stringify(d.panels[id].sketch) !== JSON.stringify(entry.panels[id].sketch));
}

/** A divider put in since the step began. */
export const dividerSince = (d: Design, entry: Design): boolean => d.order.some((id) => !!d.panels[id].divider && !entry.panels[id]);

/** The board's edges with no wall. (One with a wall may still have room beside it.) */
const openEdges = (d: Design): string[] => {
  const b = growBase(d), had = new Set(growWalls(d).map((w) => w.edge.split('#')[0]));
  return b ? growableEdges(d, b).filter((e) => !had.has(e.split('#')[0])) : [];
};
/** Walls on those too, as tall as the first: a divider stands between walls that face each other. */
export function closeBox(d: Design) {
  const b = growBase(d), h = growWalls(d)[0] && d.panels[growWalls(d)[0].id].h;
  if (b && h) for (const e of openEdges(d)) wallRecipe(d, b, e, h);
}

/** The wall whose joints are shown: the newer one. */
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
function look(s: EditorState, to: readonly [number, number], side = 45, high = 215) {
  const b = growBase(s.design);
  if (!b) return;
  const p = s.design.panels[b], c = toWorld(p.frame, p.w / 2, p.h / 2, 0);
  const n = Math.hypot(...to) || 1, x = to[0] / n, z = to[1] / n;
  const k = s.lang === 'he' ? -side : side, at: V3 = [c[0] - z * k, 14, c[2] + x * k];
  requestCamera([at[0] + x * 280, high, at[2] + z * 280], at);
}

const byFamily = (key: string) => (d: Design) => `${key}.${familyOf(d.material)}` as MsgKey;
const plain = (s: EditorState) => {
  if (s.tool !== 'select') s.setTool('select');
  if (s.viewPrefs.joints || s.viewPrefs.outlineMode) s.setPrefs({ joints: false, outlineMode: false });
};
const onBoard = (s: EditorState, board: string | null) => {
  plain(s);
  // (selected anew: the board just grown has the selection, or its joint is still open on the card)
  s.set({ openJoint: null, edgePick: null });
  if (board) s.select({ kind: 'panel', id: board });
};

/** Worked out once a design: the ring asks on every frame. */
const once = (f: (d: Design) => string[]) => {
  const had = new WeakMap<Design, string[]>();
  return (d: Design): string[] => {
    let r = had.get(d);
    if (!r) had.set(d, (r = f(d)));
    return r;
  };
};

/** The edges to click, as `board edge`: the board's own, then those beside the first wall. */
const boardEdges = once((d) => {
  const b = growBase(d);
  return openEdges(d).map((e) => `${b} ${e}`);
});
const besideEdges = once((d) => {
  const free = boardEdges(d), b = growBase(d);
  return [...new Set(growWalls(d).flatMap((w) => beside(d, w.edge)))].map((e) => `${b} ${e}`).filter((e) => free.includes(e));
});
/** Boards grown from the walls. */
export const grownFromWalls = (d: Design): string[] => {
  const ws = new Set(growWalls(d).map((w) => w.id));
  return d.order.filter((p) => ws.has(parentConnection(d, p)?.a.panelId ?? ''));
};

/** A place on an edge. */
const onEdge = (d: Design, key: string, k: number): V3 | null => {
  const [board, edge] = key.split(' ');
  const p = d.panels[board], s = p && findEdge(p, edge);
  return s ? toWorld(p.frame, s.a.x + (s.b.x - s.a.x) * k, s.a.y + (s.b.y - s.a.y) * k, tOf(d, board) / 2) : null;
};

/** Of these edges, the one toward the viewer (the others may be behind a wall), off its middle: a size arrow can have that. */
const nearest = (d: Design, edges: string[]): V3 | null => {
  const c = stageCamera();
  const far = (e: string) => {
    const p = onEdge(d, e, 0.5);
    return c && p ? Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) : 0;
  };
  const e = edges.reduce<string | null>((a, x) => (a === null || far(x) < far(a) - 1e-6 ? x : a), null);
  return e ? onEdge(d, e, 0.3) : null;
};

/** One of the lit edges, then ✓. (Whoever goes by the card's *Add from an edge* is followed there.) */
const growing = (lit: (d: Design) => string[]) => (s: EditorState): Anchor => {
  if (s.selection?.kind === 'edge') return first(id('grow-go'), id('grow-card-go'));
  if (s.edgePick) return first(id('edge-chooser'));
  return { stage: (d) => nearest(d, lit(d)) };
};
/** What to do about the edge, until one is chosen; then its height and ✓. */
const growWords = (key: MsgKey) => (_: Design, s?: EditorState): MsgKey => (s?.selection?.kind === 'edge' ? 'grow.tour.pull' : key);
/** Nothing selected: the edges take a click as they are, and no card offers another way. */
const bare = (s: EditorState) => {
  plain(s);
  s.set({ openJoint: null, edgePick: null });
  s.select(null);
};
/** A place on a wall, `x` and `y` parts of its width and height. */
const onWall = (d: Design, wall: string | undefined, x: number, y: number): V3 | null => {
  const p = wall ? d.panels[wall] : null;
  return p ? toWorld(p.frame, p.w * x, p.h * y, tOf(d, wall!) / 2) : null;
};
/** The wall to reshape: the shorter of the two, since a divider across the box is slotted into the longer ones. */
const shapely = (d: Design): string | undefined => (growPair(d) ?? growWalls(d).map((w) => w.id)).reduce<string | undefined>((a, w) => (!a || d.panels[w].w < d.panels[a].w ? w : a), undefined);
/** Its top corner away from the other, clear of the joint between them. */
const freeCorner = (d: Design): 'tl' | 'tr' => {
  const w = shapely(d), at = growCorner(d), l = onWall(d, w, 0, 1), r = onWall(d, w, 1, 1);
  if (!at || !l || !r) return 'tr';
  const far = (q: V3) => Math.hypot(q[0] - at[0], q[2] - at[2]);
  return far(l) > far(r) ? 'tl' : 'tr';
};
const drawing = (s: EditorState) => ['panel', 'rect', 'roundrect', 'circle', 'polygon'].includes(s.tool);
/** A shape drawn now is a board of its own, not a cut in one. */
const boarding = (s: EditorState) => s.tool === 'panel' || s.shapeBoard;
/** Where the hole goes: off the wall's middle, where the divider will stand. */
const HOLE = 0.3;
/** The camera on a wall's outer side. */
const facing = (s: EditorState, wall: string | undefined, side: number, high: number) => {
  const m = onWall(s.design, wall, 0.5, 0.5), b = growBase(s.design);
  if (!m || !b) return;
  const p = s.design.panels[b], c = toWorld(p.frame, p.w / 2, p.h / 2, 0), x = m[0] - c[0], z = m[2] - c[2], n = Math.hypot(x, z) || 1;
  // (a little from one side, so that the walls beside it show)
  look(s, [x / n - (z / n) * 0.45, z / n + (x / n) * 0.45], side, high);
};

export const GROW_STEPS: TourStep[] = [
  { id: 'grow-welcome', anchor: { centre: true }, title: 'grow.tour.welcome.title', body: (d, s) => (s?.tour?.again ? byFamily('grow.tour.again')(d) : 'grow.tour.welcome.body') },
  {
    id: 'grow-first',
    side: true,
    anchor: growing(boardEdges),
    lit: boardEdges,
    title: 'grow.tour.first.title',
    body: growWords('grow.tour.first.body'),
    prepare: (s) => {
      bare(s);
      look(s, [170, 300], 48);
    },
    done: (s) => growWalls(s.design).length > 0,
    skip: (d) => {
      const b = growBase(d);
      if (b) wallRecipe(d, b, 'e0', 45);
    },
  },
  {
    id: 'grow-hole',
    side: true,
    anchor: (s) => {
      if (s.pending) return first(id('ghost-ok'));
      if (!drawing(s)) return first(id('tool-shapes'));
      if (boarding(s)) return first(id('op-cut'));
      return { stage: (d) => onWall(d, growWalls(d)[0]?.id, HOLE, 0.5) };
    },
    title: 'grow.tour.hole.title',
    body: (_, s) => (s?.pending ? 'grow.tour.hole.keep' : !s || !drawing(s) ? 'grow.tour.hole.tool' : boarding(s) ? 'grow.tour.hole.cut' : 'grow.tour.hole.draw'),
    prepare: (s) => {
      bare(s);
      facing(s, growWalls(s.design)[0]?.id, 45, 150);
    },
    done: (s, entry) => cutSince(s, entry),
    skip: (d) => {
      const w = growWalls(d)[0];
      if (w) addDetail(d, w.id, 'circle', 'cut', d.panels[w.id].w * HOLE, d.panels[w.id].h / 2, 16, 16);
    },
    skipUi: (s) => s.setTool('select'),
  },
  {
    id: 'grow-second',
    side: true,
    anchor: growing(besideEdges),
    lit: besideEdges,
    title: 'grow.tour.second.title',
    body: growWords('grow.tour.second.body'),
    prepare: (s) => {
      bare(s);
      facing(s, growWalls(s.design)[0]?.id, 45, 215);
    },
    done: (s) => !!growPair(s.design),
    notQuite: (s) => (growPair(s.design) ? null : growWalls(s.design).length > 1 ? 'grow.tour.second.notQuite' : grownFromWalls(s.design).length ? 'grow.tour.second.fromWall' : null),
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
    // the corner is turned to the front
    prepare: (s) => {
      onBoard(s, wallOf(s.design));
      const at = growCorner(s.design), b = growBase(s.design);
      if (!at || !b) return;
      const p = s.design.panels[b], c = toWorld(p.frame, p.w / 2, p.h / 2, 0);
      look(s, [at[0] - c[0], at[2] - c[2]]);
    },
    next: true,
  },
  {
    // the *Joints* switch, a label, another picture in its menu: all on the stage
    id: 'grow-joints-mode',
    side: true,
    anchor: (s) => (s.viewPrefs.joints ? first(id('joint-menu'), '[data-testid^="seam-pill-"]') : first(id('toggle-joints'))),
    title: 'grow.tour.joints.title',
    body: (_, s) => (s?.viewPrefs?.joints ? 'grow.tour.joints.pick' : 'grow.tour.joints.on'),
    // (its labels are the selected board's)
    prepare: (s) => onBoard(s, wallOf(s.design)),
    done: (s, entry) => jointChanged(s.design, entry),
    skip: (d) => change(d, growWalls(d).find((w) => w.id === wallOf(d))?.joint),
  },
  {
    id: 'grow-outline',
    side: true,
    anchor: (s) => (s.viewPrefs.outlineMode ? { stage: (d) => onWall(d, shapely(d), freeCorner(d) === 'tl' ? 0 : 1, 1) } : first(id('toggle-outline'))),
    title: 'grow.tour.outline.title',
    body: (_, s) => (s?.viewPrefs?.outlineMode ? 'grow.tour.outline.drag' : 'grow.tour.outline.on'),
    prepare: (s) => {
      bare(s);
      facing(s, shapely(s.design), 45, 150);
    },
    done: (s, entry) => reshaped(s.design, entry),
    skip: (d) => {
      const w = shapely(d);
      if (w) setWallCorner(d, w, freeCorner(d), { dx: 0, dy: -d.panels[w].h / 4 });
    },
  },
  {
    id: 'grow-divider',
    side: true,
    anchor: (s) => (s.tool === 'divider' ? (s.panelGhost && !s.panelGhost.drawing ? first(id('ghost-ok')) : { stage: (d) => { const b = growBase(d); return b ? toWorld(d.panels[b].frame, d.panels[b].w / 2, d.panels[b].h / 2, tOf(d, b)) : null; } }) : first(id('tool-divider'))),
    title: 'grow.tour.divider.title',
    body: (_, s) => (s?.tool === 'divider' ? 'grow.tour.divider.draw' : 'grow.tour.divider.tool'),
    // the other two walls are put up, and the camera looks in from higher up
    prepare: (s) => {
      bare(s);
      if (openEdges(s.design).length) s.apply(closeBox);
      look(s, [170, 300], 45, 360);
    },
    done: (s, entry) => dividerSince(s.design, entry),
    skip: (d) => {
      // (across the box, as a click in it goes: between the longer walls first)
      const ws = growWalls(d).map((w) => w.id).sort((a, b) => d.panels[b].w - d.panels[a].w);
      for (const a of ws) for (const b of ws) if (a !== b && addDividerFor(d, a, b)) return;
    },
    skipUi: (s) => s.setTool('select'),
  },
  {
    id: 'grow-finish',
    side: true,
    anchor: first(id('open-export')),
    title: 'grow.tour.finish.title',
    body: 'grow.tour.finish.body',
    prepare: bare,
    next: true,
  },
];
