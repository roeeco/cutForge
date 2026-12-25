// The grow tutorial (the owner, 25 December 2026): its steps on a practice board, when it is due, and the student's own
// design kept and given back.
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { designToSave, useStore, type EditorState } from '../src/store/store';
import { addRootPanel, createDesign, growPanel, setMaterial } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { blocking } from '../src/easy/fix';
import { validate } from '../src/model/validate';
import { wallRecipe } from '../src/easy/recipes';
import { cutSince, dividerSince, GROW_STEPS, growBase, growCorner, growPair, growWalls, jointChanged, reshaped } from '../src/tour/grow';
import { litEdges } from '../src/tour/steps';
import { familyOf, forgetGrowTour, growTourSeen, practiceDesign } from '../src/tour/practice';
import { growTourDue, skipStep } from '../src/tour/TourOverlay';
import { en } from '../src/i18n/en';
import { he } from '../src/i18n/he';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const st = () => useStore.getState();
/** The Workshop with one board of the student's, of this material, nothing under way. */
function editor(id: string) {
  const d = createDesign(mat(id));
  addRootPanel(d, 0, 0, 77, 55);
  st().replaceDesign(d, false);
  useStore.setState({ tour: null, view: '3d', tool: 'select', needsMaterial: false, drawerOpen: false });
  st().setPrefs({ mode: 'workshop' });
}

beforeEach(() => {
  forgetGrowTour();
  try {
    localStorage.clear();
  } catch {
    /* none here */
  }
  editor('ply-3');
});

describe('the grow tutorial', () => {
  it('has words in both languages for every step on every board', () => {
    for (const m of MATERIALS)
      for (const s of GROW_STEPS)
        for (const k of [s.title, ...(typeof s.body === 'function' ? [undefined, st(), { ...st(), selection: { kind: 'edge', panelId: 'x', edge: 'e0' } }, { ...st(), tour: { again: true } }, { ...st(), pending: {} }, { ...st(), tool: 'panel' }, { ...st(), tool: 'circle' }, { ...st(), tool: 'divider' }, { ...st(), viewPrefs: { joints: true, outlineMode: true } }].map((x) => (s.body as any)(practiceDesign(m, ''), x)) : [s.body])]) for (const cat of [en, he] as Record<string, string>[]) expect(cat[k], `${m.id} ${s.id}`).toBeTruthy();
  });

  it('skipped through on every board, it makes the walls, the hole, the other joint, the new outline and the divider, and leaves nothing wrong', () => {
    for (const m of MATERIALS) {
      editor(m.id);
      st().startGrowTour();
      st().tourNext();
      for (const s of GROW_STEPS.slice(1, -1)) {
        const t = st().tour!;
        expect(GROW_STEPS[t.step].id).toBe(s.id);
        s.prepare?.(st());
        expect(!!s.done?.(st(), t.entry), `${m.id} ${s.id} before`).toBe(false);
        skipStep(s, t);
        expect(s.next || s.done!(st(), t.entry), `${m.id} ${s.id}`).toBe(true);
        expect(validate(st().design).filter(blocking), `${m.id} ${s.id}`).toEqual([]);
      }
      const d = st().design, start = practiceDesign(m, '');
      expect(growPair(d)).toHaveLength(2);
      expect(growCorner(d)).not.toBeNull();
      expect(growWalls(d)).toHaveLength(4);
      expect(cutSince(st(), start), m.id).toBe(true);
      expect(d.order.some((p) => (d.panels[p].sketch as any).corners), m.id).toBe(true);
      expect(dividerSince(d, start), m.id).toBe(true);
      st().endTour();
    }
  });

  it('starts on the stage: nothing selected, and the edges to click lit, first the board’s, then those beside the wall', () => {
    st().startGrowTour();
    st().tourNext();
    const enter = () => GROW_STEPS[st().tour!.step].prepare?.(st());
    enter();
    const b = growBase(st().design)!;
    expect(GROW_STEPS[1].id).toBe('grow-first');
    expect(st().selection).toBeNull();
    expect(litEdges(st()).sort()).toEqual(['e0', 'e1', 'e2', 'e3'].map((e) => `${b} ${e}`));
    // one chosen: the light goes, and the words are about its height
    st().select({ kind: 'edge', panelId: b, edge: 'e0' });
    expect(litEdges(st())).toEqual([]);
    expect((GROW_STEPS[1].body as any)(st().design, st())).toBe('grow.tour.pull');
    st().apply((d) => void wallRecipe(d, b, 'e0', 40));
    // the hole, then the second wall
    st().tourNext();
    enter();
    expect(litEdges(st())).toEqual([]);
    st().tourNext();
    enter();
    expect(GROW_STEPS[st().tour!.step].id).toBe('grow-second');
    expect(st().selection).toBeNull();
    expect(litEdges(st()).sort()).toEqual([`${b} e1`, `${b} e3`]);
    st().endTour();
    expect(litEdges(st())).toEqual([]);
  });

  it('says so when the second wall stands across from the first, and goes on once a wall joins them', () => {
    const d = practiceDesign(mat('ply-3'), '');
    const b = growBase(d)!;
    wallRecipe(d, b, 'e0', 40);
    wallRecipe(d, b, 'e2', 40);
    const second = GROW_STEPS.find((s) => s.id === 'grow-second')!;
    const s = () => ({ ...st(), design: d }) as EditorState;
    expect(second.done!(s(), d)).toBe(false);
    expect(second.notQuite!(s(), d)).toBe('grow.tour.second.notQuite');
    wallRecipe(d, b, 'e1', 40);
    expect(growWalls(d)).toHaveLength(3);
    expect(second.done!(s(), d)).toBe(true);
    expect(second.notQuite!(s(), d)).toBeNull();
  });

  it('runs on a board of its own: the design saved is still the student’s, and it is back with its undo steps at the end', () => {
    st().apply((d) => void growPanel(d, d.order[0], 'e0', { height: 30, angle: 90, dir: 'up', kind: 'finger' }));
    const own = st().design, past = st().past;
    expect(past.length).toBeGreaterThan(0);
    st().startGrowTour();
    expect(st().design).toBe(own);
    st().tourNext();
    expect(st().design.id).not.toBe(own.id);
    expect(st().design.material.id).toBe('ply-3');
    st().apply((d) => void wallRecipe(d, d.order[0], 'e0', 40));
    expect(designToSave(st())).toBe(own);
    // back at the welcome card and on again, it is still the student's design that is kept
    st().tourBack();
    st().tourNext();
    expect(designToSave(st())).toBe(own);
    st().endTour();
    expect(st().design).toBe(own);
    expect(st().past).toBe(past);
    expect(designToSave(st())).toBe(own);
  });

  it('a design opened in the middle of it ends it, and is not swapped away', () => {
    st().startGrowTour();
    st().tourNext();
    const other = createDesign(mat('card-0.5'));
    st().replaceDesign(other, false);
    expect(st().tour).toBeNull();
    expect(designToSave(st())).toBe(other);
  });

  it('a joint counts as changed by its kind or by how its tabs hold; a new wall’s joints do not', () => {
    const d = practiceDesign(mat('ply-3'), ''), b = growBase(d)!;
    wallRecipe(d, b, 'e0', 40);
    const entry = structuredClone(d);
    wallRecipe(d, b, 'e1', 40);
    expect(jointChanged(d, entry)).toBe(false);
    expect(reshaped(d, d)).toBe(false);
    d.connections[growWalls(d)[0].joint].kind = 'tabslot';
    expect(jointChanged(d, entry)).toBe(true);
  });

  it('is due once, and never while something is under way', () => {
    expect(growTourDue(st())).toBe('plywood');
    for (const busy of [{ needsMaterial: true }, { drawerOpen: true }, { tool: 'rect' as const }, { view: '2d' as const }]) expect(growTourDue({ ...st(), ...busy } as EditorState)).toBeNull();
    st().startGrowTour();
    expect(growTourDue(st())).toBeNull();
    st().endTour();
    expect(growTourDue(st())).toBeNull();
  });

  const onCard = () => st().apply((d) => setMaterial(d, mat('card-0.5')));

  it('left in any way, it does not come back, on this kind of board or the other', () => {
    const leave: Record<string, () => void> = {
      'Not now': () => st().endTour(),
      'End tour': () => (st().tourNext(), st().endTour()),
      'another design opened': () => (st().tourNext(), st().replaceDesign(createDesign(mat('ply-3')), false)),
      // (nothing ends it: what was stored when it came up is all there is)
      'the page reloaded': () => useStore.setState({ tour: null }),
    };
    for (const [how, go] of Object.entries(leave)) {
      forgetGrowTour();
      editor('ply-3');
      expect(growTourDue(st()), how).toBe('plywood');
      st().startGrowTour();
      go();
      expect(st().tour, how).toBeNull();
      expect(growTourDue(st()), how).toBeNull();
      onCard();
      expect(growTourDue(st()), how).toBeNull();
    }
  });

  it('finished, it comes once more on the other kind of board, and says what differs there', () => {
    st().startGrowTour();
    expect(st().tour!.again).toBe(false);
    st().endTour(true);
    expect(growTourSeen('plywood')).toBe(true);
    expect(growTourDue(st())).toBeNull();
    onCard();
    expect(growTourDue(st())).toBe('foldable');
    st().startGrowTour();
    expect((GROW_STEPS[0].body as any)(st().design, st())).toBe('grow.tour.again.foldable');
    st().endTour(true);
    st().apply((d) => setMaterial(d, mat('corr-4')));
    expect(familyOf(st().design.material)).toBe('foldable');
    expect(growTourDue(st())).toBeNull();
    st().apply((d) => setMaterial(d, mat('ply-3')));
    expect(growTourDue(st())).toBeNull();
  });
});
