// The two-feature pick (mech_and_optimise plan A0 items 2–3): transient, never saved with the design, never in its
// history. It holds the first pick (stays fixed), the optional second (its board moves), the preview options and the
// outcome chosen. A change of design, tool or view, or Escape, cancels it; Cancel restores the selection.
import { create } from 'zustand';
import { useStore, type Selection } from './store';
import type { FeatureRef, MateSpec } from '../model/motionTypes';
import { MATE_DEFAULTS, type MateOptions } from '../model/mate';

export type MatePick = { design: string; first: FeatureRef; second: FeatureRef | null; opts: MateOptions; mode: MateSpec['mode']; prevSel: Selection };

type PickState = {
  pick: MatePick | null;
  start: (first: FeatureRef, second?: FeatureRef | null) => void;
  update: (p: Partial<Omit<MatePick, 'design' | 'prevSel'>>) => void;
  cancel: () => void;
  /** Clear without restoring the selection (after Apply). */
  done: () => void;
};

export const useMatePick = create<PickState>((set, get) => ({
  pick: null,
  start: (first, second = null) => {
    const s = useStore.getState();
    set({ pick: { design: s.design.id, first, second, opts: { ...MATE_DEFAULTS }, mode: 'align', prevSel: s.selection } });
  },
  update: (p) => {
    const cur = get().pick;
    if (cur) set({ pick: { ...cur, ...p } });
  },
  cancel: () => {
    const cur = get().pick;
    set({ pick: null });
    if (cur) useStore.getState().select(cur.prevSel);
  },
  done: () => set({ pick: null }),
}));

useStore.subscribe((s, prev) => {
  if (!useMatePick.getState().pick) return;
  if (s.design !== prev.design || s.tool !== prev.tool || s.view !== prev.view || s.foldT !== prev.foldT || s.assemble !== prev.assemble) useMatePick.getState().done();
});
