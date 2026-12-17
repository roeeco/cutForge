// *Slice it* (SHAPES_STUDIO_PLAN.md W0): the shapes become the waffle's slices. Nothing is stored but the outcome: the
// slices are cut from the shapes whenever they are drawn, so they always follow the form, and a later change to the
// shapes needs no Make again. Boards an earlier *Fold it* or *Build from boards* made are taken away (undo brings them).
import { useStore } from '../store/store';
import { clearMade } from '../model/reassemble';

export function makeWaffle() {
  const st = useStore.getState;
  st().apply((d) => {
    clearMade(d);
    delete d.make;
    d.outcome = 'waffle';
  });
  st().setSculpt({ stage: 'make' });
  st().setView('3d');
  st().select(null);
  if (st().view === '3d') st().frameAll();
}
