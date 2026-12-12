// L1: settled layout preview parity, strict object-identity guard on commit, single-step undo/redo, and rotated
// Hebrew text / mark preservation.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { FONTS } from '../src/text/fonts';
import { registerFont } from '../src/text/registerFont';
import { MATERIALS } from '../src/model/materials';
import {
  addDetail,
  addRootPanel,
  addText,
  addTray,
  createDesign,
  setPanelYaw,
  solve,
} from '../src/model/ops';
import { setBoxSize } from '../src/model/boxSize';
import { setBoxLid } from '../src/easy/lid';
import { trayRing } from '../src/model/cartons';
import { mainTray } from '../src/templates/structures/box';
import { previewLayout } from '../src/templates/layoutPreview';
import { useStore } from '../src/store/store';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const buf = (f: string) => {
  const b = readFileSync(`public/fonts/${f}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
for (const f of FONTS) registerFont(f.id, buf(`${f.file}-hebrew-400-normal.woff`), buf(`${f.file}-latin-400-normal.woff`));

function cardBoxWithLid() {
  const d = createDesign(CARD);
  const base = addRootPanel(d, 0, 0, 120, 80);
  const tray = addTray(d, base, 50)!;
  setBoxSize(d, tray, { w: 120, d: 80, h: 50 }, 'inside');
  solve(d);
  setBoxLid(d, tray, 'liftoff');
  solve(d);
  return { d, base, tray };
}

describe('L1: layoutPreview and store commitLayoutPreview', () => {
  beforeEach(() => {
    useStore.getState().setPrefs({ mode: 'workshop', modeLocked: false });
  });

  it('commits the exact preview design JSON and restores the source in one undo step', () => {
    const { d, base } = cardBoxWithLid();
    const st = useStore.getState();
    st.replaceDesign(d);
    st.select({ kind: 'panel', id: base });
    const source = useStore.getState().design;
    const beforeJson = JSON.stringify(source);

    const preview = previewLayout(source, 'workshop', 'hingedTray');
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    const previewJson = JSON.stringify(preview.result);

    expect(useStore.getState().commitLayoutPreview(preview)).toBe(true);
    expect(JSON.stringify(useStore.getState().design)).toBe(previewJson);
    expect(useStore.getState().past.length).toBe(1);

    useStore.getState().undo();
    expect(JSON.stringify(useStore.getState().design)).toBe(beforeJson);

    useStore.getState().redo();
    expect(JSON.stringify(useStore.getState().design)).toBe(previewJson);
  });

  it('rejects a stale preview after an edit and leaves no history when cancelled', () => {
    const { d, base } = cardBoxWithLid();
    const st = useStore.getState();
    st.replaceDesign(d);
    st.select({ kind: 'panel', id: base });
    const source = useStore.getState().design;

    const preview = previewLayout(source, 'workshop', 'hingedTray');
    expect(preview.ok).toBe(true);

    // Cancelled (never committed): zero history added
    expect(useStore.getState().past.length).toBe(0);
    expect(useStore.getState().selection).toEqual({ kind: 'panel', id: base });

    // Edit the design so `source` is stale by object identity
    useStore.getState().apply((x) => {
      x.name = 'Edited';
    });
    const editedJson = JSON.stringify(useStore.getState().design);
    const pastLen = useStore.getState().past.length;

    expect(useStore.getState().commitLayoutPreview(preview)).toBe(false);
    expect(JSON.stringify(useStore.getState().design)).toBe(editedJson);
    expect(useStore.getState().past.length).toBe(pastLen);
  });

  it('preserves off-center Hebrew text and an asymmetric cut on a rotated box', () => {
    const { d, base, tray } = cardBoxWithLid();
    setPanelYaw(d, base, 90);
    solve(d);
    const frontId = trayRing(d, d.trays[tray]).find((r) => r.edge === 'e0')!.wall;
    const F = d.panels[frontId];
    addText(d, frontId, F.w / 2 + 12, F.h / 2 - 4, 'שלום', 'engrave', 'rubik', 10);
    addDetail(d, frontId, 'rect', 'cut', F.w / 2 - 18, F.h / 2 + 6, 10, 6);
    solve(d);

    const preview = previewLayout(d, 'workshop', 'hingedTray');
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    const nfId = trayRing(preview.result, preview.result.trays[mainTray(preview.result)!]).find((r) => r.edge === 'e0')!.wall;
    const NF = preview.result.panels[nfId];
    const txt = NF.details.find((x) => x.shape === 'text');
    const rect = NF.details.find((x) => x.shape === 'rect');
    expect(txt?.text?.value).toBe('שלום');
    expect(txt!.cx - NF.w / 2).toBeCloseTo(12, 5);
    expect(txt!.cy - NF.h / 2).toBeCloseTo(-4, 5);
    expect(rect).toBeTruthy();
    expect(rect!.cx - NF.w / 2).toBeCloseTo(-18, 5);
    expect(rect!.cy - NF.h / 2).toBeCloseTo(6, 5);
  });
});
