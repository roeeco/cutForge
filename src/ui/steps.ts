// The three steps at every level (ONE_FRAME_PLAN.md U6): *Shape*, *Details*, *Cut*. On a shapes design, Shape is the
// workbench and Details the made model: entering Details makes it, or makes it again when the shapes changed since,
// with the kind it was made as (else Fold it when the board folds, Build from boards when not), so nothing is asked.
// Guided keeps its own steps' sheets; its ready shapes are made by Guided itself.
import { useStore, type Step } from '../store/store';
import { isSculpture } from '../sculpt/ops';
import { shapesChanged } from '../make/can';

export const STEPS: Step[] = ['shape', 'details', 'cut'];
/** The tabs' test ids: Shape and Cut keep the two view tabs' (`view-3d`, `view-2d`). */
export const STEP_ID: Record<Step, string> = { shape: 'view-3d', details: 'step-details', cut: 'view-2d' };

/** Can this step be entered now? A shapes design's Details needs a shape to make. */
export function stepOpen(s: Step, st = useStore.getState()): boolean {
  if (s !== 'details' || st.viewPrefs.mode === 'guided' || !isSculpture(st.design)) return true;
  return !!st.design.sculpt?.order.length;
}

/** Go to a step (a tab pressed). */
export function goStep(s: Step) {
  const st = useStore.getState();
  const d = st.design;
  if (isSculpture(d) && st.viewPrefs.mode !== 'guided') {
    if (s === 'shape') {
      st.setStep('shape');
      st.setSculpt({ stage: 'shape', makeChooserOpen: false });
      st.select(null);
      return;
    }
    if (s === 'details') {
      if (!stepOpen('details', st)) return;
      // made, and the shapes as they were: open the made model straight away
      if (d.outcome && !shapesChanged(d)) {
        st.setStep('details');
        st.setSculpt({ stage: 'make', makeChooserOpen: false });
        st.select(null);
        return;
      }
      // unmade or changed: open the Make chooser without regenerating or mutating history
      st.setSculpt({ stage: 'shape', makeChooserOpen: true });
      return;
    }
  }
  st.setStep(s);
}
