// The three steps at every level (ONE_FRAME_PLAN.md U6; EDITOR_CLARITY_PLAN.md §3): *Shape*, *Details*, *Cut*.
// One shared navigation transition ensures unmade or stale sculptures restore the 3D workbench before opening Make,
// remember the requested destination without auto-downloading, and never push history entries.
import { useStore, type Step } from '../store/store';
import { outputStatus } from '../make/can';
import { isSculpture } from '../sculpt/ops';

export const STEPS: Step[] = ['shape', 'details', 'cut'];
/** The tabs' test ids: Shape and Cut keep the two view tabs' (`view-3d`, `view-2d`). */
export const STEP_ID: Record<Step, string> = { shape: 'view-3d', details: 'step-details', cut: 'view-2d' };

export type SculptDest = Step | 'export';

/** Can this step be entered now? A shapes design's Details needs a shape to make. */
export function stepOpen(s: Step, st = useStore.getState()): boolean {
  if (s !== 'details' || st.viewPrefs.mode === 'guided' || outputStatus(st.design) === 'plain') return true;
  return !!st.design.sculpt?.order.length;
}

/**
 * Shared transition for Step tabs, TopBar Download, CutCard, and MakeChooser.
 * Restores the 3D workbench before opening Make when a sculpture is unmade or stale.
 */
export function navigateSculptStep(dest: SculptDest) {
  const st = useStore.getState();
  const d = st.design;
  const status = outputStatus(d);
  if (status !== 'plain' && st.viewPrefs.mode !== 'guided') {
    if (dest === 'shape') {
      st.setStep('shape');
      if (st.view !== '3d') st.setView('3d');
      st.setSculpt({ stage: 'shape', makeChooserOpen: false, pendingDestination: null, returnSelection: null });
      return;
    }
    if (status === 'empty-shapes') {
      st.setStep('shape');
      if (st.view !== '3d') st.setView('3d');
      st.setSculpt({ stage: 'shape', makeChooserOpen: false, pendingDestination: null, returnSelection: null });
      st.setTool('shapes');
      return;
    }
    if (status === 'unmade' || status === 'stale') {
      const returnSelection = st.selection;
      if (st.view === 'solo') st.closeSolo();
      st.setStep('shape');
      if (st.view !== '3d') st.setView('3d');
      st.setSculpt({
        stage: 'shape',
        makeChooserOpen: true,
        pendingDestination: dest,
        returnSelection,
      });
      return;
    }
    // current or waffle (live slices)
    if (dest === 'details') {
      st.setStep('details');
      if (st.view !== '3d') st.setView('3d');
      st.setSculpt({ stage: 'make', makeChooserOpen: false, pendingDestination: null, returnSelection: null });
      st.select(null);
      return;
    }
    if (dest === 'cut') {
      if (st.selection?.kind === 'shape') st.select(null);
      st.setSculpt({ makeChooserOpen: false, pendingDestination: null, returnSelection: null });
      st.setStep('cut');
      return;
    }
    if (dest === 'export') {
      st.setSculpt({ makeChooserOpen: false, pendingDestination: null, returnSelection: null });
      st.set({ exportOpen: true });
      return;
    }
  }
  if (dest === 'export') {
    st.set({ exportOpen: true });
    return;
  }
  st.setStep(dest);
}

/** Go to a step (a tab pressed). */
export function goStep(s: Step) {
  navigateSculptStep(s);
}

/**
 * *Compare ways to build*, pressed on the cut plan: the comparison is on the box's own card, which the Cut step does not
 * show, so go to the boards (Build; Details in a design made from shapes), select the box and open it there.
 */
export function openCompareWays(baseId: string | undefined) {
  const d = useStore.getState().design;
  goStep(isSculpture(d) && d.outcome ? 'details' : 'shape');
  const st = useStore.getState();
  // shapes changed since they were made: the way to make them is asked first
  if (st.sculpt.makeChooserOpen) return;
  // after the step: going to Details lets the selection go
  if (baseId) st.select({ kind: 'panel', id: baseId });
  st.set({ openDielineCompare: true });
}
