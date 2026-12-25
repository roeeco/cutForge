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
import { GROW_STEPS, growBase, growCorner, growPair, growWalls } from '../src/tour/grow';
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
        for (const k of [s.title, typeof s.body === 'function' ? s.body(practiceDesign(m, '')) : s.body]) for (const cat of [en, he] as Record<string, string>[]) expect(cat[k], `${m.id} ${s.id}`).toBeTruthy();
  });

  it('skipped through on every board, it makes two walls that meet, changes a joint from each, and leaves nothing wrong', () => {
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
      expect(growPair(st().design)).toHaveLength(2);
      expect(growCorner(st().design)).not.toBeNull();
      st().endTour();
    }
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

  it('is due once for foldable board and once for plywood, and never while something is under way', () => {
    expect(growTourDue(st())).toBe('plywood');
    for (const busy of [{ needsMaterial: true }, { drawerOpen: true }, { tool: 'rect' as const }, { view: '2d' as const }]) expect(growTourDue({ ...st(), ...busy } as EditorState)).toBeNull();
    st().startGrowTour();
    expect(growTourDue(st())).toBeNull();
    st().endTour();
    expect(growTourSeen('plywood')).toBe(true);
    expect(growTourDue(st())).toBeNull();
    st().apply((d) => setMaterial(d, mat('card-0.5')));
    expect(growTourDue(st())).toBe('foldable');
    st().startGrowTour();
    st().endTour();
    st().apply((d) => setMaterial(d, mat('corr-4')));
    expect(familyOf(st().design.material)).toBe('foldable');
    expect(growTourDue(st())).toBeNull();
  });
});
