// *Slice it* (SHAPES_STUDIO_PLAN.md W0): the shapes become the waffle's slices. Nothing is stored but the outcome: the
// slices are cut from the shapes whenever they are drawn, so they always follow the form, and a later change to the
// shapes needs no Make again. Boards an earlier *Fold it* or *Build from boards* made are taken away (undo brings them).
// The slices then come in once (S5), as the boards do.
import { useStore } from '../store/store';
import { clearMade } from '../model/reassemble';
import { playAssembly } from '../easy/assemble';

export function makeWaffle() {
  const st = useStore.getState;
  st().apply((d) => {
    clearMade(d);
    delete d.make;
    d.outcome = 'waffle';
  });
  const pendingDest = st().sculpt.pendingDestination ?? null;
  st().setSculpt({ stage: 'make', pendingDestination: null, returnSelection: null });
  if (pendingDest === 'cut') {
    st().select(null);
    st().setStep('cut');
    return;
  }
  if (pendingDest === 'export') {
    st().select(null);
    st().setStep('cut');
    st().set({ exportOpen: true });
    return;
  }
  st().setView('3d');
  st().select(null);
  if (st().view === '3d') st().frameAll();
  // S5: the slices come in once, as the boards do after *Build from boards*
  playAssembly();
}
