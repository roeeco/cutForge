// ONE_FRAME_PLAN.md U6: one top bar and three steps (Shape, Details, Cut) at every level. The step follows the view
// outside Guided, Details on a shapes design is the made model, and a level change leaves nothing of the last one.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../src/store/store';
import { createDesign, setMaterial } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { setMode } from '../src/easy/mode';
import { goStep, STEP_ID, STEPS, stepOpen } from '../src/ui/steps';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape, updateShape } from '../src/sculpt/ops';
import { makeNow } from '../src/make/run';
import { featureState } from '../src/easy/features';
import '../src/make/register';
import type { Design } from '../src/model/types';

const s = () => useStore.getState();
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;

beforeAll(async () => {
  await kernel();
  // a Make from the tab plays the fold (no frames in this run)
  vi.stubGlobal('requestAnimationFrame', () => 0);
});
beforeEach(() => {
  s().setPrefs({ mode: 'quick', modeLocked: false });
  s().replaceDesign(createDesign());
  s().apply((d) => setMaterial(d, PLY));
  s().setView('3d');
});

function shapes(): string {
  const d = createWaffleDesign(CARD);
  const id = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 60));
  s().replaceDesign(d);
  return id;
}

describe('three steps', () => {
  it('are Shape, Details and Cut; Shape and Cut keep the view tabs’ test ids', () => {
    expect(STEPS).toEqual(['shape', 'details', 'cut']);
    expect(STEP_ID).toEqual({ shape: 'view-3d', details: 'step-details', cut: 'view-2d' });
    // the level switch and the steps are in the bar at every level; the tools behind them stay as they were
    for (const m of ['guided', 'quick', 'workshop'] as const) expect(featureState('sculpt.tools', m)).toBe(m === 'workshop' ? 'show' : 'hide');
  });

  it('outside Guided the step follows the view: the Cut plan is Cut, the 3D view Shape or Details', () => {
    expect(s().step).toBe('shape');
    s().setView('2d');
    expect(s().step).toBe('cut');
    s().setView('3d');
    expect(s().step).toBe('shape');
    goStep('details');
    expect(s()).toMatchObject({ step: 'details', view: '3d' });
    // Details survives the face-on view and back
    s().setView('3d');
    expect(s().step).toBe('details');
    goStep('cut');
    expect(s()).toMatchObject({ step: 'cut', view: '2d' });
    goStep('shape');
    expect(s()).toMatchObject({ step: 'shape', view: '3d' });
  });

  it('a step changed adds nothing to undo', () => {
    const past = s().past.length;
    for (const st of ['details', 'cut', 'shape'] as const) goStep(st);
    expect(s().past.length).toBe(past);
  });

  it('a new design starts on Shape', () => {
    goStep('cut');
    s().replaceDesign(createDesign());
    expect(s().step).toBe('shape');
  });
});

describe('a shapes design: Shape is the workbench, Details the made model', () => {
  it('Details waits for a first shape', () => {
    s().replaceDesign(createWaffleDesign(CARD));
    expect(stepOpen('details')).toBe(false);
    goStep('details');
    expect(s().step).toBe('shape');
    shapes();
    expect(stepOpen('details')).toBe(true);
  });

  it('made, it is on Details; Shape goes back to the shapes, and Details shows the made model without a new Make', async () => {
    shapes();
    await makeNow('fold', {}, { play: false });
    expect(s()).toMatchObject({ step: 'details', sculpt: { stage: 'make' } });
    goStep('shape');
    expect(s()).toMatchObject({ step: 'shape', sculpt: { stage: 'shape' } });
    const past = s().past.length;
    goStep('details');
    expect(s()).toMatchObject({ step: 'details', sculpt: { stage: 'make' } });
    expect(s().past.length).toBe(past);
  });

  it('Details after the shapes changed makes it again, as the kind it was made as', async () => {
    const id = shapes();
    await makeNow('fold', {}, { play: false });
    goStep('shape');
    s().apply((d) => updateShape(d as Design, id, { size: [60, 80, 60] }));
    const past = s().past.length;
    goStep('details');
    await vi.waitFor(() => expect(s().past.length).toBeGreaterThan(past), { timeout: 20000 });
    expect(s()).toMatchObject({ step: 'details', sculpt: { stage: 'make' } });
    expect(s().design.outcome).toBe('fold');
  });

  it('never made: Details makes it, Fold it on a board that folds', async () => {
    shapes();
    goStep('details');
    await vi.waitFor(() => expect(s().design.outcome).toBe('fold'), { timeout: 20000 });
    expect(s().step).toBe('details');
  });
});

describe('a level change leaves nothing of the last level', () => {
  it('the thing folded up again; Guided starts on Shape and keeps its step when its Cut shows the thing in 3D', () => {
    s().set({ foldT: 0.3 });
    setMode('workshop');
    expect(s().foldT).toBe(1);
    s().setView('2d');
    setMode('guided');
    expect(s()).toMatchObject({ step: 'shape', view: '3d' });
    s().setStep('cut');
    expect(s()).toMatchObject({ step: 'cut', view: '2d' });
    // Guided's Cut step may show the thing in 3D: the step stays
    s().setView('3d');
    expect(s().step).toBe('cut');
    // back to Quick build on the 3D view: the step the view shows
    setMode('quick');
    expect(s().step).toBe('shape');
    s().setView('2d');
    setMode('guided');
    s().setStep('cut');
    setMode('workshop');
    expect(s()).toMatchObject({ step: 'cut', view: '2d' });
  });
});
