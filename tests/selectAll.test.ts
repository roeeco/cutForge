import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { handleKey } from '../src/store/hooks';
import { panelSel, selectedDetailIds, selectedPanelIds, useStore } from '../src/store/store';
import { addDetail } from '../src/model/ops';
import { profileById } from '../src/model/boards';
import { defaults, generate, templateById } from '../src/templates/registry';
import { sketchViewKey } from '../src/sculpt/ui/sketch2d/keys';
import { addPt, addSeg } from '../src/sketch/model';
import { createWaffleDesign } from '../src/sculpt/ops';
import { CARDSTOCK_MATERIAL } from '../src/model/materials';
import { isSelectAll, isTextField } from '../src/ui/textSelect';

const st = () => useStore.getState();
let stopped = 0;
const key = (k: string, target: unknown = { tagName: 'BODY' }, o: Partial<KeyboardEvent> = {}) =>
  handleKey({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, target, preventDefault: () => void stopped++, ...o } as unknown as KeyboardEvent);
const all = (target?: unknown) => key('a', target, { metaKey: true });

beforeEach(() => {
  stopped = 0;
  const t = templateById('open-box') ?? templateById('tray')!;
  st().replaceDesign(generate(t, profileById('ply-3')!, defaults(t)), false);
  useStore.setState({ viewPrefs: { ...st().viewPrefs, mode: 'workshop' } });
  st().setView('3d');
  st().select(null);
});

describe('Ctrl+A selects objects, never the interface', () => {
  it('every board, and Delete then removes them all in one step', () => {
    const n = st().design.order.length;
    expect(n).toBeGreaterThan(3);
    all();
    expect(stopped).toBe(1);
    expect([...selectedPanelIds(st().selection)].sort()).toEqual([...st().design.order].sort());
    key('Delete');
    expect(st().design.order).toHaveLength(0);
    st().undo();
    expect(st().design.order).toHaveLength(n);
  });
  it('two boards selected: Delete removes both, and only them', () => {
    const [, a, b] = st().design.order;
    st().select(panelSel([a, b]));
    key('Delete');
    expect(st().design.panels[a]).toBeUndefined();
    expect(st().design.panels[b]).toBeUndefined();
    expect(st().design.order.length).toBeGreaterThan(0);
  });
  it('the shapes of one board, when one of them is selected or the board is seen alone', () => {
    const id = st().design.order[0];
    st().apply((d) => {
      addDetail(d, id, 'circle', 'cut', 20, 20, 8, 8);
      addDetail(d, id, 'circle', 'cut', 40, 20, 8, 8);
    });
    const ids = st().design.panels[id].details.map((x) => x.id);
    st().clickDetail(ids[0], false);
    all();
    expect(selectedDetailIds(st().selection)).toEqual(ids);
    st().select(null);
    st().openSolo(id);
    all();
    expect(selectedDetailIds(st().selection)).toEqual(ids);
  });
  it('in the sketcher: every point and line, with Select in hand', () => {
    st().replaceDesign(createWaffleDesign(CARDSTOCK_MATERIAL), false);
    st().openSketch(null);
    st().sketchEdit((sk) => {
      const a = addPt(sk as never, { x: 0, y: 0 }), b = addPt(sk as never, { x: 30, y: 0 });
      addSeg(sk as never, { k: 'line', a, b } as never);
    });
    st().setSketch({ tool: 'line' });
    expect(sketchViewKey({ key: 'a', metaKey: true, preventDefault: () => {} } as KeyboardEvent)).toBe(true);
    const k = st().sketch!;
    expect(k.tool).toBe('select');
    expect([k.sel.pts.length, k.sel.segs.length]).toEqual([2, 1]);
    st().setView('3d');
  });
  it('a field typed in keeps its own Ctrl+A; a slider does not', () => {
    all({ tagName: 'INPUT', type: 'text' });
    expect(st().selection).toBeNull();
    expect(stopped).toBe(0);
    all({ tagName: 'INPUT', type: 'range' });
    expect(selectedPanelIds(st().selection).length).toBe(st().design.order.length);
  });
  it('what counts as a text field, and as Ctrl+A', () => {
    const f = (x: object) => isTextField(x as EventTarget);
    for (const x of [{ tagName: 'INPUT', type: 'number' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) expect(f(x)).toBe(true);
    for (const x of [{ tagName: 'INPUT', type: 'checkbox' }, { tagName: 'SELECT' }, { tagName: 'BUTTON' }, {}]) expect(f(x)).toBe(false);
    expect(isSelectAll({ key: 'A', ctrlKey: true } as KeyboardEvent)).toBe(true);
    expect(isSelectAll({ key: 'a' } as KeyboardEvent)).toBe(false);
  });
  it('the page: words cannot be selected, fields can', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\nbody \{[^}]*user-select: none/);
    expect(css).toMatch(/\ninput, textarea,[^{]*\{[^}]*user-select: text/);
  });
});
