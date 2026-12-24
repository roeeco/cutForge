// WORKSHOP_CONTROLS_PLAN.md: which jobs (Move, Turn, Size) a selection has, and which one the stage's handles are for.
import { describe, expect, it } from 'vitest';
import { addDetail, addDividerLine, addPlacedPanel, addRootPanel, addTray, createDesign, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { FIRST_JOBS, jobNow, jobsOf, sizableShape } from '../src/ui/jobs';

function tray() {
  const d = createDesign(MATERIALS.find((m) => m.kind === 'plywood')!);
  const base = addRootPanel(d, -80, 60, 160, 120);
  addTray(d, base, 50);
  const divider = addDividerLine(d, base, { x: 60, y: 10 }, { x: 60, y: 100 }, 30)!;
  solve(d);
  const wall = Object.values(d.connections).find((c) => c.a.panelId === base && c.b.panelId !== divider && d.panels[c.b.panelId] && !d.panels[c.b.panelId].divider)!.b.panelId;
  return { d, base, wall, divider };
}
const panel = (id: string, ids?: string[]) => ({ kind: 'panel', id, ids });
const shape = (...ids: string[]) => ({ kind: 'detail', id: ids[0], ids });

describe('jobs of a selection', () => {
  it('a base has all three and opens on its size', () => {
    const { d, base } = tray();
    const set = jobsOf(d, panel(base))!;
    expect(set).toEqual({ kind: 'board', jobs: ['move', 'turn', 'size'] });
    expect(jobNow(set, FIRST_JOBS)).toBe('size');
  });

  it('a grown wall moves with what it stands on: its Move names the root, and is never the job in effect', () => {
    const { d, base, wall } = tray();
    const set = jobsOf(d, panel(wall))!;
    expect(set).toEqual({ kind: 'grown', jobs: ['move', 'turn', 'size'], root: base });
    expect(jobNow(set, { ...FIRST_JOBS, grown: 'move' })).toBe('size');
    expect(jobNow(set, { ...FIRST_JOBS, grown: 'turn' })).toBe('turn');
  });

  it('a divider is a kind of its own and opens on moving', () => {
    const { d, divider } = tray();
    const set = jobsOf(d, panel(divider))!;
    expect(set.kind).toBe('divider');
    expect(jobNow(set, FIRST_JOBS)).toBe('move');
  });

  it('a board put on another turns and moves for itself', () => {
    const { d, base } = tray();
    const id = addPlacedPanel(d, { host: base, face: 1, x: 40, y: 40, rot: 0, pose: 'flat', side: 1 }, 30, 20)!;
    expect(jobsOf(d, panel(id))).toEqual({ kind: 'board', jobs: ['move', 'turn', 'size'] });
  });

  it('shapes: a circle has no Turn, text no corners, several only move and turn', () => {
    const { d, base } = tray();
    const rect = addDetail(d, base, 'rect', 'cut', 40, 40, 20, 10)!;
    const circle = addDetail(d, base, 'circle', 'cut', 90, 40, 20, 20)!;
    const text = addDetail(d, base, 'text', 'engrave', 40, 90, 20, 10)!;
    expect(jobsOf(d, shape(rect))!.jobs).toEqual(['move', 'turn', 'size']);
    expect(jobsOf(d, shape(circle))!.jobs).toEqual(['move', 'size']);
    expect(jobsOf(d, shape(text))!.jobs).toEqual(['move', 'turn']);
    expect(sizableShape(d, text)).toBe(false);
    expect(jobsOf(d, shape(rect, circle))!.jobs).toEqual(['move', 'turn']);
    // the last job is kept from shape to shape, and gives way where a shape has not got it
    expect(jobNow(jobsOf(d, shape(circle))!, { ...FIRST_JOBS, shape: 'turn' })).toBe('move');
  });

  it('nothing to choose with nothing selected, or several boards, or a board that is gone', () => {
    const { d, base, wall } = tray();
    expect(jobsOf(d, null)).toBeNull();
    expect(jobsOf(d, panel(base, [base, wall]))).toBeNull();
    expect(jobsOf(d, panel('gone'))).toBeNull();
    expect(jobsOf(d, shape('gone'))).toBeNull();
  });
});
