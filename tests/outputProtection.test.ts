import { describe, expect, it, vi } from 'vitest';
import { outputStatus, isStaleOrUnmade } from '../src/make/can';
import { readyOf } from '../src/easy/ready';
import { batchExport } from '../src/export/batch';
import { cutSvgs, downloadCutSvg } from '../src/export/files';
import { prepareExport } from '../src/export/prepare';
import { sheetsToDxf } from '../src/export/dxf';
import { sheetToSvg } from '../src/export/svg';
import { createDesign, addDetail } from '../src/model/ops';
import { createWaffleDesign, addShape, defaultPrimitive } from '../src/sculpt/ops';
import { solidKey } from '../src/sculpt/build';
import { MATERIALS } from '../src/model/materials';
import { submitDesign } from '../src/net/submit';
import { printPlan } from '../src/ui/printPlan';
import { useStore } from '../src/store/store';
import { goStep, navigateSculptStep } from '../src/ui/steps';

const ply3 = MATERIALS.find((m) => m.id === 'ply-3')!;
const card = MATERIALS.find((m) => m.id === 'card-0.5')!;
const KISS = { kissUp: 'THIS SIDE UP', kissUpShort: 'UP' };

function madeSculpture(as: 'fold' | 'boards' = 'boards', w = 40) {
  const d = createWaffleDesign(as === 'boards' ? ply3 : card);
  addShape(d, defaultPrimitive('box', [0, 0, 0]));
  const key = solidKey(d.sculpt!);
  d.outcome = as;
  d.make = { as, shapeKey: key };
  // minimal panel representing the made output
  d.panels.p1 = {
    id: 'p1',
    name: '1',
    w,
    h: 40,
    sketch: { kind: 'wall' },
    frame: { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], side: 1 },
    details: [],
  };
  d.order = ['p1'];
  d.pieces = { p1: { quantity: 1 } };
  return d;
}

describe('outputProtection (EDITOR_CLARITY_PLAN §3)', () => {
  it('distinguishes plain, empty-shapes, unmade, waffle, current, and stale designs', () => {
    const plain = createDesign(ply3);
    expect(outputStatus(plain)).toBe('plain');
    expect(isStaleOrUnmade(plain)).toBe(false);

    const empty = createWaffleDesign(ply3);
    expect(outputStatus(empty)).toBe('empty-shapes');
    expect(isStaleOrUnmade(empty)).toBe(true);

    const unmade = createWaffleDesign(ply3);
    addShape(unmade, defaultPrimitive('box', [0, 0, 0]));
    expect(outputStatus(unmade)).toBe('unmade');
    expect(isStaleOrUnmade(unmade)).toBe(true);

    const waffle = createWaffleDesign(ply3);
    addShape(waffle, defaultPrimitive('box', [0, 0, 0]));
    waffle.outcome = 'waffle';
    expect(outputStatus(waffle)).toBe('waffle');
    expect(isStaleOrUnmade(waffle)).toBe(false);

    const current = madeSculpture('boards');
    expect(outputStatus(current)).toBe('current');
    expect(isStaleOrUnmade(current)).toBe(false);
    expect(readyOf(current).ok).toBe(true);

    // P0 reproduction: add cylinder after making boards -> stale & not ready
    const stale = structuredClone(current);
    addShape(stale, defaultPrimitive('cylinder', [30, 0, 0]));
    expect(outputStatus(stale)).toBe('stale');
    expect(isStaleOrUnmade(stale)).toBe(true);
    expect(readyOf(stale).ok).toBe(false);
  });

  it('rejects stale or unmade designs in batchExport with named affected items, and succeeds when all are current', () => {
    const current = madeSculpture('boards');
    current.name = 'GoodBox';
    const current2 = madeSculpture('boards', 60);
    current2.id = 'good-2';
    current2.name = 'GoodBox2';
    const stale = structuredClone(current);
    stale.id = 'stale-id';
    stale.name = 'EditedBox';
    addShape(stale, defaultPrimitive('cylinder', [30, 0, 0]));

    const res = batchExport(
      [
        { id: current.id, label: 'GoodBox', design: current },
        { id: stale.id, label: 'EditedBox', design: stale },
      ],
      'nominal',
    );
    expect('error' in res).toBe(true);
    if ('error' in res && res.error === 'stale') {
      expect(res.stale).toEqual([{ id: 'stale-id', label: 'EditedBox' }]);
    } else {
      throw new Error(`Expected stale batch error, got ${JSON.stringify(res)}`);
    }

    const okRes = batchExport(
      [
        { id: current.id, label: 'GoodBox', design: current },
        { id: current2.id, label: 'GoodBox2', design: current2 },
      ],
      'compensated',
    );
    expect('sheets' in okRes).toBe(true);
  });

  it('blocks direct SVG download, submitDesign, and printPlan on stale/unmade or kerf-blocked designs', async () => {
    const current = madeSculpture('boards');
    expect(cutSvgs(current, KISS).length).toBe(1);

    const stale = structuredClone(current);
    addShape(stale, defaultPrimitive('cylinder', [30, 0, 0]));
    expect(cutSvgs(stale, KISS)).toEqual([]);
    expect(downloadCutSvg(stale, KISS)).toBe(false);
    expect(await submitDesign({ code: 'ABC123', name: 'Kid', title: 'Test', design: stale })).toEqual({ ok: false, error: 'badProject' });
    expect(printPlan(stale, 'A4', ((k: string) => k) as any, 'en')).toBe(false);

    // Unmade design also refused
    const unmade = createWaffleDesign(ply3);
    addShape(unmade, defaultPrimitive('box', [0, 0, 0]));
    expect(cutSvgs(unmade, KISS)).toEqual([]);
    expect(downloadCutSvg(unmade, KISS)).toBe(false);
    expect(printPlan(unmade, 'A4', ((k: string) => k) as any, 'en')).toBe(false);

    // Piece with kerf compensation error (hole smaller than kerf collapses under inward offset) refuses direct cutSvgs
    const thin = madeSculpture('boards', 40);
    thin.material = { ...thin.material, kerf: 2 };
    addDetail(thin, 'p1', 'rect', 'cut', 20, 20, 0.5, 0.5);
    expect(prepareExport(thin, 'compensated').errors.length).toBeGreaterThan(0);
    expect(cutSvgs(thin, KISS)).toEqual([]);
    expect(downloadCutSvg(thin, KISS)).toBe(false);
    expect(readyOf(thin, 'compensated').ok).toBe(false);
  });

  it('produces updated SVG & DXF after rebuilding a stale boards or fold sculpture', () => {
    for (const as of ['boards', 'fold'] as const) {
      const first = madeSculpture(as, 40);
      const svg1 = sheetToSvg(prepareExport(first, 'compensated').sheets[0]);
      const dxf1 = sheetsToDxf(prepareExport(first, 'compensated').sheets);

      const edited = structuredClone(first);
      addShape(edited, defaultPrimitive('cylinder', [30, 0, 0]));
      expect(outputStatus(edited)).toBe('stale');
      expect(cutSvgs(edited, KISS)).toEqual([]);

      // Simulate rebuild completing for the new solidKey with updated geometry
      edited.make = { as, shapeKey: solidKey(edited.sculpt!) };
      edited.panels.p1.w = 70;
      addDetail(edited, 'p1', 'circle', 'cut', 35, 20, 10, 10);
      expect(outputStatus(edited)).toBe('current');
      const prep2 = prepareExport(edited, 'compensated');
      const svg2 = sheetToSvg(prep2.sheets[0]);
      const dxf2 = sheetsToDxf(prep2.sheets);
      expect(svg2).not.toBe(svg1);
      expect(dxf2).not.toBe(dxf1);
    }
  });

  it('undoing an edit restores stale -> current status and ready state', () => {
    const current = madeSculpture('boards');
    const st = useStore.getState();
    st.setPrefs({ mode: 'workshop' });
    st.replaceDesign(current, false);
    expect(outputStatus(useStore.getState().design)).toBe('current');
    expect(readyOf(useStore.getState().design).ok).toBe(true);

    st.apply((d) => {
      addShape(d, defaultPrimitive('cylinder', [30, 0, 0]));
    });
    expect(outputStatus(useStore.getState().design)).toBe('stale');
    expect(readyOf(useStore.getState().design).ok).toBe(false);

    useStore.getState().undo();
    expect(outputStatus(useStore.getState().design)).toBe('current');
    expect(readyOf(useStore.getState().design).ok).toBe(true);
  });

  it('handles older saved designs without shapeKey, detached boards, and invalid/empty waffle solids', () => {
    // Older saved sculpture without shapeKey: stays current (no false stale on reopen)
    const legacy = madeSculpture('boards');
    delete legacy.make!.shapeKey;
    expect(outputStatus(legacy)).toBe('current');
    expect(readyOf(legacy).ok).toBe(true);

    // Detached boards (plain kind, no sculpt): stays plain and ready
    const detached = createDesign(ply3);
    detached.panels.p1 = legacy.panels.p1;
    detached.order = ['p1'];
    expect(outputStatus(detached)).toBe('plain');
    expect(readyOf(detached).ok).toBe(true);

    // Waffle with no slices / empty derived geometry reports empty & not ok
    const emptyWaffle = createWaffleDesign(ply3);
    addShape(emptyWaffle, defaultPrimitive('box', [0, 0, 0]));
    emptyWaffle.outcome = 'waffle';
    expect(outputStatus(emptyWaffle)).toBe('waffle');
    expect(readyOf(emptyWaffle).empty).toBe(true);
    expect(readyOf(emptyWaffle).ok).toBe(false);
  });

  it('routes unmade and stale Cut/Export requests back to 3D MakeChooser without pushing history', () => {
    const unmade = createWaffleDesign(ply3);
    addShape(unmade, defaultPrimitive('box', [0, 0, 0]));
    const st = useStore.getState();
    st.setPrefs({ mode: 'workshop' });
    st.replaceDesign(unmade, false);
    const pastBefore = useStore.getState().past.length;

    goStep('cut');
    const after = useStore.getState();
    expect(after.step).toBe('shape');
    expect(after.view).toBe('3d');
    expect(after.sculpt.makeChooserOpen).toBe(true);
    expect(after.sculpt.pendingDestination).toBe('cut');
    expect(after.past.length).toBe(pastBefore);

    // Download also restores 3D MakeChooser and remembers export destination
    navigateSculptStep('export');
    const afterExp = useStore.getState();
    expect(afterExp.step).toBe('shape');
    expect(afterExp.view).toBe('3d');
    expect(afterExp.sculpt.makeChooserOpen).toBe(true);
    expect(afterExp.sculpt.pendingDestination).toBe('export');
    expect(afterExp.exportOpen).toBe(false);
    expect(afterExp.past.length).toBe(pastBefore);
  });

  it('restores empty-shapes Cut request to 3D Shapes tool instead of empty sheet', () => {
    const empty = createWaffleDesign(ply3);
    const st = useStore.getState();
    st.setPrefs({ mode: 'workshop' });
    st.replaceDesign(empty, false);

    goStep('cut');
    const after = useStore.getState();
    expect(after.step).toBe('shape');
    expect(after.view).toBe('3d');
    expect(after.tool).toBe('shapes');
    expect(after.sculpt.makeChooserOpen).toBe(false);
  });

  it('aborts makeNow commit if shapes change while async unfoldFor is in flight', async () => {
    vi.resetModules();
    const { kernel } = await import('../src/sculpt/kernel');
    const { makeNow } = await import('../src/make/run');
    await kernel();

    const unmade = createWaffleDesign(card);
    addShape(unmade, defaultPrimitive('box', [0, 0, 0]));
    const st = useStore.getState();
    st.setPrefs({ mode: 'workshop' });
    st.replaceDesign(unmade, false);

    const p = makeNow('fold', {}, { play: false });
    // Mutate the design immediately while unfoldFor awaits
    useStore.getState().apply((d) => {
      addShape(d, defaultPrimitive('cylinder', [25, 0, 0]));
    });
    const ok = await p;
    expect(ok).toBe(false);
    expect(outputStatus(useStore.getState().design)).toBe('unmade');
  });
});
