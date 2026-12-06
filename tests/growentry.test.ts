// The Workshop brief, milestone 2 (5 December 2026): *Add from an edge* opens a chooser of the board's free edges, named
// for the walls they grow (a flat board's front, right, back and left); the Grow preview says what ✓ makes (a wall, a
// lid or an extension, and its size) and how it is joined, from the same outcome the stage's ✓ uses.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import * as ops from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { edgeLabel } from '../src/model/names';
import { translate } from '../src/i18n';
import { effectiveGrow, growableEdges, growAddKey, growConfirm, growJoin, growResult } from '../src/views/ghost';
import { chooseEdge, openChooser } from '../src/ui/GrowEntry';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const t = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate('en', k, v);
const st = () => useStore.getState();

function board(m = PLY) {
  const d = ops.createDesign(m);
  const id = ops.addRootPanel(d, 0, 0, 120, 85);
  ops.solve(d);
  return { d, id };
}

beforeEach(() => {
  st().setPrefs({ mode: 'workshop', modeLocked: false, joints: false, outlineMode: false });
  st().replaceDesign(ops.createDesign(PLY));
  useStore.setState({ view: '3d', tool: 'select', tour: null });
});

describe('the edges offered', () => {
  it('a flat board offers its four edges, named front, right, back and left as the walls they grow', () => {
    const { d, id } = board();
    expect(growableEdges(d, id)).toEqual(['e0', 'e1', 'e2', 'e3']);
    expect(['e0', 'e1', 'e2', 'e3'].map((e) => edgeLabel(d, id, e, t))).toEqual(['front', 'right', 'back', 'left']);
    // a wall grown from the front edge is the Front wall, and its own edges are top, bottom, left, right
    const w = ops.growPanel(d, id, 'e0', { height: 35, angle: 90, dir: 'up', kind: 'finger' })!;
    expect(growableEdges(d, id)).toEqual(['e1', 'e2', 'e3']);
    expect(edgeLabel(d, w.panelId, 'e2', t)).toBe('top');
  });
});

describe('the chooser', () => {
  it('opens on the board, keeps it selected, closes on Esc-like clearing, another selection, tool, view or design', () => {
    st().apply((d) => void ops.addRootPanel(d, 0, 0, 120, 85));
    const id = st().design.order[0];
    st().select({ kind: 'panel', id });
    openChooser(id);
    expect(st().edgePick).toEqual({ panelId: id, focus: null });
    // the same board selected again keeps it open
    st().select({ kind: 'panel', id });
    expect(st().edgePick).not.toBeNull();
    st().setTool('panel');
    expect(st().edgePick).toBeNull();
    st().setTool('select');
    openChooser(id);
    st().setView('2d');
    expect(st().edgePick).toBeNull();
    // from another view it opens the 3D stage, where edges are clicked
    openChooser(id);
    expect(st().view).toBe('3d');
    st().replaceDesign(ops.createDesign(PLY));
    expect(st().edgePick).toBeNull();
  });

  it('choosing an edge selects it (the Grow preview) and closes the chooser; nothing is made yet', () => {
    st().apply((d) => void ops.addRootPanel(d, 0, 0, 120, 85));
    const id = st().design.order[0];
    st().select({ kind: 'panel', id });
    const past = st().past.length;
    openChooser(id);
    chooseEdge(id, 'e2');
    expect(st().selection).toEqual({ kind: 'edge', panelId: id, edge: 'e2' });
    expect(st().edgePick).toBeNull();
    expect(st().past.length).toBe(past);
    expect(st().design.order).toHaveLength(1);
  });
});

describe('what the preview says', () => {
  it('plywood: a 35 mm wall, a separate piece with a finger joint; ✓ makes it in one undo step and selects it', () => {
    st().apply((d) => void ops.addRootPanel(d, 0, 0, 120, 85));
    const id = st().design.order[0];
    st().setGrow({ height: 35, angle: 90, kind: undefined, closeAs: null });
    chooseEdge(id, 'e0');
    const d = st().design;
    const eg = effectiveGrow(d, id, 'e0', st().grow);
    expect(growResult(eg.ghost, false)).toBe('wall');
    expect(growAddKey('wall')).toBe('grow.add.wall');
    expect(growJoin(d, id, eg.kind, null)).toMatchObject({ key: 'grow.join.finger', joint: 'finger' });
    const past = st().past.length;
    growConfirm(d, id, 'e0', st().grow, true)!.ok();
    expect(st().past.length).toBe(past + 1);
    const sel = st().selection;
    expect(sel?.kind).toBe('panel');
    expect(st().design.panels[(sel as { id: string }).id].h).toBe(35);
    st().undo();
    expect(st().design.order).toHaveLength(1);
  });

  it('card: one piece with a fold', () => {
    const { d, id } = board(CARD);
    const eg = effectiveGrow(d, id, 'e0', { height: 35, angle: 90 });
    expect(eg.kind).toBe('fold');
    expect(growJoin(d, id, eg.kind, null).key).toBe('grow.join.fold');
    // plywood folded is a living hinge
    const p = board(PLY);
    expect(growJoin(p.d, p.id, 'fold', null).key).toBe('grow.join.living');
  });

  it('flat or angled it is an extension; across a box it is a lid, and the closing choice words the joint', () => {
    const { d, id } = board();
    expect(growResult(effectiveGrow(d, id, 'e0', { height: 60, angle: 180 }).ghost, false)).toBe('ext');
    expect(growResult(effectiveGrow(d, id, 'e0', { height: 60, angle: 135 }).ghost, false)).toBe('ext');
    ops.addTray(d, id, 40);
    ops.solve(d);
    const back = Object.values(d.connections).find((c) => c.grown && c.a.panelId === id && c.a.edge === 'e2')!.b.panelId;
    const g = { height: 85, angle: 90, closeAs: 'liftoff' as const };
    const gc = growConfirm(d, back, 'e2', g, true)!;
    expect(gc.closesW).toBeTruthy();
    expect(growResult(effectiveGrow(d, back, 'e2', g).ghost, true)).toBe('lid');
    expect(growJoin(d, back, 'fold', 'liftoff').key).toBe('grow.join.liftoff');
    expect(growJoin(d, back, 'finger', 'fixed')).toMatchObject({ key: 'grow.join.finger', shut: true });
    expect(growJoin(d, back, 'fold', 'style:tab').key).toBe('grow.join.foldStyle');
  });
});
