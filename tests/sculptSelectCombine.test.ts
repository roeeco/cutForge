import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, kernelNow } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape, setHole } from '../src/sculpt/ops';
import { computeSculptStats } from '../src/sculpt/stats';
import { shapeSel, useStore } from '../src/store/store';
import { groupSelected, sculptKey, toggleAlignFaces } from '../src/sculpt/ui/commands';
import { marqueeBoxHits } from '../src/sculpt/ui/SculptView3D';
import { CARDSTOCK_MATERIAL } from '../src/model/materials';
import type { Design } from '../src/model/types';

function fakeKey(key: string, opts: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    preventDefault: () => {},
    ...opts,
  } as KeyboardEvent;
}

beforeAll(async () => {
  await kernel();
});

describe('Build-from-shapes selection gating and Solid+Hole combining', () => {
  it('ignores advanced shortcuts (p, w, f, m) in select mode when no shape is selected, and h opens Hole placement', () => {
    const d = createWaffleDesign(CARDSTOCK_MATERIAL);
    useStore.getState().replaceDesign(d, false);
    useStore.getState().enterBlank();
    useStore.setState({ selection: null, tool: 'select' });
    useStore.getState().setSculpt({
      stage: 'shape',
      protractor: null,
      picking: false,
      magnet: false,
      nextHole: false,
      alignFaces: null,
    });

    for (const k of ['p', 'w', 'f', 'm']) {
      expect(sculptKey(fakeKey(k)), `key ${k} should be ignored with no selection`).toBe(false);
    }
    const st = useStore.getState();
    expect(st.sculpt.protractor).toBeNull();
    expect(st.sculpt.picking).toBe(false);
    expect(st.tool).toBe('select');
    expect(st.sculpt.magnet).toBe(false);
    expect(st.sculpt.nextHole).toBe(false);

    // toggleAlignFaces is also a no-op with 0 shapes selected
    toggleAlignFaces();
    expect(useStore.getState().sculpt.alignFaces).toBeNull();

    // EDITOR_CLARITY_PLAN §1: H with no selection opens Hole placement
    expect(sculptKey(fakeKey('h'))).toBe(true);
    expect(useStore.getState().tool).toBe('shapes');
    expect(useStore.getState().sculpt.nextHole).toBe(true);
  });

  it('allows advanced shortcuts once a shape is selected', () => {
    const d = createWaffleDesign(CARDSTOCK_MATERIAL);
    const id = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 40));
    useStore.getState().replaceDesign(d, false);
    useStore.getState().enterBlank();
    useStore.setState({ selection: shapeSel([id]), tool: 'select' });
    useStore.getState().setSculpt({
      stage: 'shape',
      protractor: null,
      picking: false,
      magnet: false,
      alignFaces: null,
    });

    expect(sculptKey(fakeKey('p'))).toBe(true);
    expect(useStore.getState().sculpt.protractor).not.toBeNull();

    expect(sculptKey(fakeKey('w'))).toBe(true);
    expect(useStore.getState().sculpt.picking).toBe(true);

    expect(sculptKey(fakeKey('m'))).toBe(true);
    expect(useStore.getState().sculpt.magnet).toBe(true);

    expect(sculptKey(fakeKey('h'))).toBe(true);
    expect(useStore.getState().design.sculpt?.shapes[id]?.hole).toBe(true);

    expect(sculptKey(fakeKey('f'))).toBe(true);
    expect(useStore.getState().tool).toBe('radius');

    toggleAlignFaces();
    expect(useStore.getState().sculpt.alignFaces).not.toBeNull();
  });

  it('groupSelected() on a selected Solid + Hole deducts the hole from the solid', () => {
    const k = kernelNow()!;
    const d = createWaffleDesign(CARDSTOCK_MATERIAL);
    const solidId = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 100, d: 100 }, 40)); // 400 cm³
    const holeId = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 50, d: 50 }, 60)); // punches 100 cm³
    setHole(d, [holeId], true);
    useStore.getState().replaceDesign(d, false);
    useStore.getState().enterBlank();
    useStore.setState({ selection: shapeSel([solidId, holeId]), tool: 'select' });
    useStore.getState().setSculpt({ stage: 'shape' });

    groupSelected();
    const after = useStore.getState().design as Design;
    expect(after.sculpt!.order).toHaveLength(1);
    const stats = computeSculptStats(k, after);
    expect(stats.total!.volumeCm3).toBeCloseTo(300, 1);
  });

  it('marqueeBoxHits detects overlapping rectangles and ignores disjoint ones', () => {
    const items = [
      { id: 'inside', minX: 120, minY: 120, maxX: 160, maxY: 160 },
      { id: 'touch', minX: 190, minY: 140, maxX: 240, maxY: 180 },
      { id: 'outside', minX: 300, minY: 300, maxX: 350, maxY: 350 },
    ];
    // Reversed drag direction (right-to-left, bottom-to-top) should still work
    expect(marqueeBoxHits({ x0: 200, y0: 200, x1: 100, y1: 100 }, items)).toEqual(['inside', 'touch']);
  });
});
