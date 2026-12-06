// The Workshop brief, milestone 1 (5 December 2026): Start blank opens the 3D stage with the Select tool and nothing
// left half-made; the empty Workshop stage offers *Draw your first board* (the Board tool drawing a flat rectangle,
// however the Shapes tool was last set) and *Enter exact size* (Width and Depth, a preview centred on the grid's
// origin, *Add board*), which makes the board as a drawn one is made: one undo step, selected, the Select tool back.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import * as ops from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { createWaffleDesign } from '../src/sculpt/ops';
import { addExactBoard, firstBoardStage } from '../src/views/FirstBoard';
import { confirmPanelGhost } from '../src/views/panelTool';
import { frameNormal } from '../src/model/frame';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const st = () => useStore.getState();

beforeEach(() => {
  st().setPrefs({ mode: 'workshop', modeLocked: false, joints: false, outlineMode: false });
  st().replaceDesign(ops.createDesign(PLY));
  useStore.setState({ view: '3d', tool: 'select', panelPose: 'flat', tour: null });
});

describe('what the empty stage shows', () => {
  const base = { design: { order: [] as string[], kind: undefined }, mode: 'workshop' as const, tool: 'select', pose: 'flat' as const, exact: false, tour: false };
  it('the card with the Select tool, the instruction while the Board tool draws flat, the typed size while it is open', () => {
    expect(firstBoardStage(base)).toBe('idle');
    expect(firstBoardStage({ ...base, tool: 'panel' })).toBe('drawing');
    expect(firstBoardStage({ ...base, tool: 'panel', exact: true })).toBe('typing');
    // another tool, or a standing board, has its own hint
    expect(firstBoardStage({ ...base, tool: 'panel', pose: 'standing' })).toBeNull();
    expect(firstBoardStage({ ...base, tool: 'text' })).toBeNull();
  });
  it('nothing once there is a board, in Guided, on a sculpture, or in the tour', () => {
    expect(firstBoardStage({ ...base, design: { order: ['p1'], kind: undefined } })).toBeNull();
    // Quick build's empty stage has it too (ONE_FRAME_PLAN.md U11)
    expect(firstBoardStage({ ...base, mode: 'quick' })).toBe('idle');
    expect(firstBoardStage({ ...base, mode: 'guided' })).toBeNull();
    expect(firstBoardStage({ ...base, design: createWaffleDesign(PLY) })).toBeNull();
    expect(firstBoardStage({ ...base, tour: true })).toBeNull();
  });
});

describe('Start blank', () => {
  it('opens the 3D stage with the Select tool, nothing half-made, from the cut plan with a tool and a ghost in use', () => {
    const d = ops.createDesign(PLY);
    const b = ops.addRootPanel(d, 0, 0, 100, 60);
    st().replaceDesign(d);
    st().setPrefs({ joints: true });
    st().setView('2d');
    useStore.setState({
      tool: 'rect',
      selection: { kind: 'panel', id: b },
      editOutline: b,
      extrude: { baseId: b, height: 40 },
      spanPick: { panelId: b, edge: '0', s0: 10, s1: null, typed: '' },
      panelGhost: { host: null, face: 1, pose: 'flat', a: { x: 0, y: 0 }, b: { x: 30, y: 30 }, height: 40, side: 1, drawing: false },
      drawerOpen: true,
      foldT: 0.4,
    });
    // what the welcome screen's Start blank does over an open design
    st().replaceDesign(ops.createDesign(PLY), false);
    st().enterBlank();
    const s = st();
    expect(s.view).toBe('3d');
    expect(s.tool).toBe('select');
    expect(s.design.order).toEqual([]);
    expect(s.selection).toBeNull();
    for (const k of ['panelGhost', 'exactBoard', 'pending', 'extrude', 'spanPick', 'editOutline', 'sketch', 'soloPanel'] as const) expect(s[k], k).toBeNull();
    expect(s.drawerOpen).toBe(false);
    expect(s.foldT).toBe(1);
    expect(s.viewPrefs.joints).toBe(false);
    expect(firstBoardStage({ design: s.design, mode: 'workshop', tool: s.tool, pose: s.panelPose, exact: false, tour: false })).toBe('idle');
  });
  it('from the face-on view goes back to 3D too', () => {
    const d = ops.createDesign(PLY);
    const b = ops.addRootPanel(d, 0, 0, 100, 60);
    st().replaceDesign(d);
    st().openSolo(b);
    expect(st().view).toBe('solo');
    st().replaceDesign(ops.createDesign(PLY), false);
    st().enterBlank();
    expect(st().view).toBe('3d');
    expect(st().soloPanel).toBeNull();
  });
});

describe('Draw your first board', () => {
  it('is the Board tool drawing a flat rectangle, whatever the Shapes tool last drew', () => {
    // the Shapes tool last cut circles, and boards were to stand
    useStore.setState({ shapeFoot: 'circle', shapeBoard: false, panelPose: 'standing', tool: 'select' });
    st().drawFirstBoard();
    const s = st();
    expect(s.tool).toBe('panel');
    expect(s.panelPose).toBe('flat');
    expect(s.shapeFoot).toBe('rect');
    expect(s.shapeBoard).toBe(true);
  });
  it('from the cut plan, on the 3D stage', () => {
    st().setView('2d');
    st().drawFirstBoard();
    expect(st().view).toBe('3d');
    expect(st().tool).toBe('panel');
  });
});

describe('Enter exact size', () => {
  it('previews the board centred on the origin and makes it at that size: one undo step, selected, Select back', () => {
    st().setExactBoard({ w: 120, h: 85 });
    let s = st();
    expect(s.tool).toBe('panel');
    expect(s.exactBoard).toEqual({ w: 120, h: 85 });
    // the Board tool's ghost, on the floor, a corner on the grid
    expect(s.panelGhost).toMatchObject({ host: null, pose: 'flat', drawing: false, a: { x: -60, y: -43 }, b: { x: 60, y: 42 } });
    // a change of size moves the preview with it
    st().setExactBoard({ w: 121, h: 85 });
    expect(st().panelGhost).toMatchObject({ a: { x: -61, y: -43 }, b: { x: 60, y: 42 } });
    st().setExactBoard({ w: 120, h: 85 });
    const id = addExactBoard()!;
    s = st();
    expect(id).toBeTruthy();
    expect(s.design.order).toEqual([id]);
    const p = s.design.panels[id];
    expect([p.w, p.h]).toEqual([120, 85]);
    // lying on the floor around the origin
    expect(frameNormal(p.frame)[1]).toBeCloseTo(1, 9);
    expect(p.frame.o[0]).toBe(-60);
    expect(p.frame.o[2] - p.h / 2).toBeCloseTo(0.5, 9);
    expect(s.selection).toEqual({ kind: 'panel', id });
    expect(s.tool).toBe('select');
    expect(s.exactBoard).toBeNull();
    expect(s.panelGhost).toBeNull();
    expect(s.past.length).toBe(1);
    st().undo();
    expect(st().design.order).toEqual([]);
  });
  it('never below the smallest board', () => {
    st().setExactBoard({ w: 1, h: 0 });
    expect(st().exactBoard).toEqual({ w: ops.MIN_PANEL, h: ops.MIN_PANEL });
    const id = confirmPanelGhost()!;
    expect([st().design.panels[id].w, st().design.panels[id].h]).toEqual([ops.MIN_PANEL, ops.MIN_PANEL]);
  });
  it('closes with another tool, another view, a new design or Cancel, and leaves nothing behind', () => {
    for (const close of [() => st().setTool('select'), () => st().setTool('text'), () => st().setView('2d'), () => st().replaceDesign(ops.createDesign(PLY)), () => st().setExactBoard(null)]) {
      useStore.setState({ view: '3d' });
      st().setExactBoard({ w: 120, h: 85 });
      expect(st().panelGhost).not.toBeNull();
      close();
      expect(st().exactBoard).toBeNull();
      expect(st().panelGhost).toBeNull();
      expect(st().design.order).toEqual([]);
      expect(st().past.length).toBe(0);
    }
  });
});
