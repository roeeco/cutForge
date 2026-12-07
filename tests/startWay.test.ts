// ONE_FRAME_PLAN.md U11: every way in from the welcome screen lands on the same first step: the Shape step in 3D, the
// Select tool on, nothing selected and nothing left from the design before. The sentence's box shows its sizes.
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { useStore } from '../src/store/store';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, setMaterial } from '../src/model/ops';
import { defaults, templateById } from '../src/templates/registry';
import { startWay } from '../src/ui/startWay';
import { isSculpture } from '../src/sculpt/ops';

const s = () => useStore.getState();
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const BOX = { id: 'box', params: defaults(templateById('box')!) };

/** A design left on the Cut plan, a board selected, the Board tool on and a fold half open. */
function leftBehind() {
  const d = createDesign();
  setMaterial(d, PLY);
  const id = addRootPanel(d, 0, 0, 120, 80);
  s().replaceDesign(d);
  s().setView('2d');
  s().select({ kind: 'panel', id });
  s().setTool('panel');
  s().set({ foldT: 0.4 });
  useStore.setState({ needsMaterial: true });
}

beforeEach(() => {
  s().setPrefs({ mode: 'quick', modeLocked: false });
  leftBehind();
});

describe('every way in lands on the Shape step', () => {
  for (const [what, mat] of [
    ['', PLY],
    ['shapes', CARD],
    ['sentence', PLY],
  ] as const)
    it(`${what || 'blank'}: 3D, Shape, Select, nothing selected or half-made`, () => {
      startWay(what, mat, BOX);
      expect(s()).toMatchObject({ view: '3d', step: 'shape', tool: 'select', selection: null, needsMaterial: false, foldT: 1, pending: null, exactBoard: null });
      expect(s().past).toEqual([]);
      expect(s().design.material.id).toBe(mat.id);
    });

  it('each with its own first thing: an empty stage, an empty workbench, or the box with its sizes open', () => {
    startWay('', PLY, BOX);
    expect(s().design.order).toEqual([]);
    expect(s().sizesFirst).toBe(false);
    leftBehind();
    startWay('shapes', CARD, BOX);
    expect(isSculpture(s().design)).toBe(true);
    expect(s().design.sculpt!.order).toEqual([]);
    expect(s().sculpt.stage).toBe('shape');
    expect(s().sizesFirst).toBe(false);
    leftBehind();
    startWay('sentence', PLY, BOX);
    expect(s().design.template?.id).toBe('box');
    expect(s().design.order.length).toBeGreaterThan(0);
    expect(s().sizesFirst).toBe(true);
  });

  it('the sizes stay open only for the box just made', () => {
    startWay('sentence', PLY, BOX);
    expect(s().sizesFirst).toBe(true);
    s().replaceDesign(createDesign());
    expect(s().sizesFirst).toBe(false);
  });
});
