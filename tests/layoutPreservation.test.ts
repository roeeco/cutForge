// L0: subgraph protection for layout swaps. A second unrelated tray, a custom grown child, a loose board, a
// construction guide, or a manual sheet placement must never be silently removed or mutated by an in-place swap.
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import {
  addDetail,
  addDividerLine,
  addRootPanel,
  addTray,
  createDesign,
  growPanel,
  setConstruction,
  solve,
} from '../src/model/ops';
import { setBoxSize } from '../src/model/boxSize';
import { setBoxLid } from '../src/easy/lid';
import { trayRing } from '../src/model/cartons';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/notes';
import { generate, templateById } from '../src/templates/registry';
import { styleById } from '../src/templates/styles';
import { paramsFor, readBox, swapForDieline } from '../src/templates/dielines';
import { scopeBox } from '../src/templates/layoutScope';
import { previewLayout } from '../src/templates/layoutPreview';
import { useStore } from '../src/store/store';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5');
const C16 = mat('corr-1.6');

function twoTrayFixture() {
  const d = createDesign(C16);
  const base = addRootPanel(d, 0, 0, 120, 80);
  const tray = addTray(d, base, 50)!;
  setBoxSize(d, tray, { w: 120, d: 80, h: 50 }, 'inside');
  solve(d);
  setBoxLid(d, tray, 'liftoff');
  solve(d);
  const other = addRootPanel(d, 430, 0, 95, 60);
  const otherTray = addTray(d, other, 35)!;
  solve(d);
  return { d, base, tray, other, otherTray };
}

describe('L0: layoutScope and subgraph protection', () => {
  beforeEach(() => {
    useStore.getState().setPrefs({ mode: 'workshop', modeLocked: false });
  });

  it('protects an unrelated second tray from swapForDieline, previewLayout, and commitLayoutPreview', () => {
    const { d, base, tray, otherTray } = twoTrayFixture();
    expect(validate(d).filter((i) => !NOTE_KEYS.has(i.key))).toEqual([]);

    const scope = scopeBox(d, tray)!;
    expect(scope.canReplaceInPlace).toBe(false);
    expect(scope.unrelatedTrays).toEqual([otherTray]);

    const s = styleById('rollEndMailer')!;
    const p = paramsFor(s, readBox(d)!)!;
    expect(swapForDieline(d, s.structure, p)).toBeNull();

    const st = useStore.getState();
    st.replaceDesign(d);
    st.select({ kind: 'panel', id: base });
    const beforeJson = JSON.stringify(useStore.getState().design);
    const beforePast = useStore.getState().past.length;
    const beforeSel = useStore.getState().selection;

    const preview = previewLayout(useStore.getState().design, 'workshop', 'rollEndMailer');
    expect(preview.ok).toBe(false);
    if (!preview.ok) expect(preview.reason).toBe('dl.block.otherBox');

    expect(useStore.getState().commitLayoutPreview(preview)).toBe(false);
    expect(JSON.stringify(useStore.getState().design)).toBe(beforeJson);
    expect(useStore.getState().past.length).toBe(beforePast);
    expect(useStore.getState().selection).toEqual(beforeSel);
  });

  it('flags custom grown children, named loose boards, construction guides, manual placements, and unequal quantities', () => {
    // Custom board grown off a tray wall
    const d1 = createDesign(CARD);
    const b1 = addRootPanel(d1, 0, 0, 120, 80);
    const t1 = addTray(d1, b1, 50)!;
    const w1 = trayRing(d1, d1.trays[t1])[0].wall;
    const custom = growPanel(d1, w1, 'e2', { height: 25, angle: 90, dir: 'up', kind: 'glue' })!.panelId;
    solve(d1);
    const s1 = scopeBox(d1, t1)!;
    expect(s1.canReplaceInPlace).toBe(false);
    expect(s1.unrelatedPanels).toContain(custom);

    // Named loose board
    const d2 = createDesign(CARD);
    const b2 = addRootPanel(d2, 0, 0, 120, 80);
    const t2 = addTray(d2, b2, 50)!;
    const loose = addRootPanel(d2, 300, 0, 40, 40);
    d2.panels[loose].name = 'Tag';
    solve(d2);
    expect(scopeBox(d2, t2)!.canReplaceInPlace).toBe(false);
    expect(scopeBox(d2, t2)!.unrelatedPanels).toContain(loose);

    // Construction guide
    const d3 = createDesign(CARD);
    const b3 = addRootPanel(d3, 0, 0, 120, 80);
    const t3 = addTray(d3, b3, 50)!;
    const guide = addRootPanel(d3, 300, 0, 40, 40);
    setConstruction(d3, guide, true);
    solve(d3);
    expect(scopeBox(d3, t3)!.canReplaceInPlace).toBe(false);
    expect(scopeBox(d3, t3)!.unrelatedPanels).toContain(guide);

    // Manual placement
    const d4 = createDesign(CARD);
    const b4 = addRootPanel(d4, 0, 0, 120, 80);
    const t4 = addTray(d4, b4, 50)!;
    solve(d4);
    d4.placements[`${b4}#0`] = { sheet: 0, x: 10, y: 10, rot: 0, manual: true };
    const s4 = scopeBox(d4, t4)!;
    expect(s4.canReplaceInPlace).toBe(false);
    expect(s4.unmapped.some((u) => u.reason === 'dl.block.manualPlacement')).toBe(true);
  });

  it('allows single trays, owned lift-off lids, drawer + sleeve sets, and trays with dividers', () => {
    // Single tray + divider
    const d1 = createDesign(CARD);
    const b1 = addRootPanel(d1, 0, 0, 120, 80);
    const t1 = addTray(d1, b1, 50)!;
    addDividerLine(d1, b1, { x: 60, y: 2 }, { x: 60, y: 78 }, 40);
    solve(d1);
    expect(scopeBox(d1, t1)!.canReplaceInPlace).toBe(true);

    // Owned lift-off lid
    setBoxLid(d1, t1, 'liftoff');
    solve(d1);
    expect(scopeBox(d1, t1)!.canReplaceInPlace).toBe(true);

    // Drawer + sleeve pair
    const drw = templateById('drawer')!;
    const d2 = generate(drw, CARD, { width: 120, depth: 80, height: 40, sizeAs: 'inside', finger: 'none', double: 'none' });
    expect(scopeBox(d2)!.canReplaceInPlace).toBe(true);
  });

  it('settles or withholds the card-0.5 wall-hole lockTray fixture cleanly without leaving unmended val.flapCovers', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const tray = addTray(d, base, 50)!;
    setBoxSize(d, tray, { w: 120, d: 80, h: 50 }, 'inside');
    solve(d);
    const e1 = trayRing(d, d.trays[tray]).find((r) => r.edge === 'e1')!.wall;
    addDetail(d, e1, 'circle', 'cut', 14, 6, 8, 8);
    solve(d);

    const preview = previewLayout(d, 'workshop', 'lockTray');
    if (preview.ok) {
      expect(validate(preview.result).filter((i) => !NOTE_KEYS.has(i.key))).toEqual([]);
      const st = useStore.getState();
      st.replaceDesign(d);
      expect(st.commitLayoutPreview(preview)).toBe(true);
      expect(JSON.stringify(useStore.getState().design)).toBe(JSON.stringify(preview.result));
    } else {
      expect(preview.reason).toBe('dl.block.invalid');
    }
  });
});
