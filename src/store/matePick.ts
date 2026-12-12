// Transient 3D two-feature pick & relocation state (inspired by kind-darwin-blk6h3):
// Never persisted with Design or added to history until Apply. Auto-clears on design/tool/view/fold changes.
import { create } from 'zustand';
import { useStore, type Selection } from './store';
import type { FastenerKind, FeatureRef, SlideMotion, SwingMotion } from '../model/motionTypes';
import { defaultFastenerFor } from '../model/motion';
import { matOf } from '../model/materials';

export type MateOutcome = 'align' | 'fixed' | 'spin' | 'swing' | 'slide' | 'pinSlot';
export type SnapLabel = 'hole' | 'center' | 'centerX' | 'centerY' | 'edge' | 'point' | null;

export type MatePick = {
  design: string;
  purpose: 'connect' | 'relocate';
  motionId?: string;
  relocateSide?: 'anchor' | 'mover';
  first: FeatureRef;
  second: FeatureRef | null;
  firstSnap?: SnapLabel;
  secondSnap?: SnapLabel;
  outcome: MateOutcome;
  flip: boolean;
  angleDeg: number;
  gapMm: number;
  swingStyle: SwingMotion['style'];
  slideStyle: SlideMotion['style'];
  slideVert: boolean;
  fastener: FastenerKind;
  prevSel: Selection;
};

type PickState = {
  pick: MatePick | null;
  startConnect: (first: FeatureRef, second?: FeatureRef | null) => void;
  startRelocate: (motionId: string, side: 'anchor' | 'mover', first: FeatureRef, second: FeatureRef) => void;
  update: (patch: Partial<Omit<MatePick, 'design' | 'prevSel'>>) => void;
  cancel: () => void;
  done: () => void;
};

export function inferOutcome(first: FeatureRef, second: FeatureRef | null): MateOutcome {
  if (first.kind === 'edge' && second?.kind === 'edge') return 'swing';
  if (first.kind === 'edge' && second?.kind === 'face') return 'swing';
  if (second?.kind === 'edge' && first.kind === 'face') return 'swing';
  if (first.kind === 'gear' || second?.kind === 'gear') return 'spin';
  return 'fixed';
}

export const useMatePick = create<PickState>((set, get) => ({
  pick: null,
  startConnect: (first, second = null) => {
    const s = useStore.getState();
    const outcome = inferOutcome(first, second);
    const fastener = s.design.panels[first.panelId] ? defaultFastenerFor(matOf(s.design, first.panelId)) : 'self';
    const angleDeg = outcome === 'swing' && first.kind === 'face' && second?.kind === 'edge' ? 90 : 0;
    set({
      pick: {
        design: s.design.id,
        purpose: 'connect',
        first,
        second,
        firstSnap: first.kind === 'edge' ? 'edge' : first.kind === 'hole' ? 'hole' : 'center',
        secondSnap: second ? (second.kind === 'edge' ? 'edge' : second.kind === 'hole' ? 'hole' : 'center') : null,
        outcome,
        flip: false,
        angleDeg,
        gapMm: 0,
        swingStyle: 'knuckle',
        slideStyle: 'rails',
        slideVert: false,
        fastener,
        prevSel: s.selection,
      },
    });
  },
  startRelocate: (motionId, relocateSide, first, second) => {
    const s = useStore.getState();
    const fastener = s.design.panels[first.panelId] ? defaultFastenerFor(matOf(s.design, first.panelId)) : 'self';
    set({
      pick: {
        design: s.design.id,
        purpose: 'relocate',
        motionId,
        relocateSide,
        first,
        second,
        firstSnap: null,
        secondSnap: null,
        outcome: 'spin',
        flip: false,
        angleDeg: 0,
        gapMm: 0,
        swingStyle: 'knuckle',
        slideStyle: 'rails',
        slideVert: false,
        fastener,
        prevSel: s.selection,
      },
    });
  },
  update: (patch) => {
    const cur = get().pick;
    if (cur) set({ pick: { ...cur, ...patch } });
  },
  cancel: () => {
    const cur = get().pick;
    set({ pick: null });
    if (cur) useStore.getState().select(cur.prevSel);
  },
  done: () => set({ pick: null }),
}));

useStore.subscribe((s, prev) => {
  const cur = useMatePick.getState().pick;
  if (!cur) return;
  if (cur.purpose === 'connect' && s.design !== prev.design) {
    useMatePick.getState().done();
    return;
  }
  if (s.design.id !== prev.design.id || s.tool !== prev.tool || s.view !== prev.view || s.foldT !== prev.foldT || s.assemble !== prev.assemble) {
    useMatePick.getState().done();
  }
});
