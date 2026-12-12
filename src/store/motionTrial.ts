// The *Test motion* trial (mech_and_optimise plan M1 item 4): view state only, never part of the design, its history,
// its thumbnail or its export. Any change of design (an edit, Undo, Redo, opening another), of tool or of view puts
// the boards back at rest.
import { create } from 'zustand';
import { useStore } from './store';

export type MotionTrial = { design: string; motion: string; /** Degrees from rest for a pivot. */ value: number };

type TrialState = {
  trial: MotionTrial | null;
  playing: boolean;
  setTrial: (t: MotionTrial | null) => void;
  setPlaying: (on: boolean) => void;
};

export const useMotionTrial = create<TrialState>((set) => ({
  trial: null,
  playing: false,
  setTrial: (trial) => set(trial ? { trial } : { trial: null, playing: false }),
  setPlaying: (playing) => set({ playing }),
}));

/** Back to rest. */
export const resetTrial = () => useMotionTrial.getState().setTrial(null);

useStore.subscribe((s, prev) => {
  if (!useMotionTrial.getState().trial) return;
  if (s.design !== prev.design || s.tool !== prev.tool || s.view !== prev.view || s.foldT !== prev.foldT || s.assemble !== prev.assemble || s.exportOpen !== prev.exportOpen) resetTrial();
});
