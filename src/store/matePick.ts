// Transient 3D picks: two features to align or connect (inspired by kind-darwin-blk6h3), and the board a movement is on.
// Never persisted with Design or added to history until Apply. Auto-clears on design/tool/view/fold changes.
import { create } from 'zustand';
import { useStore, type Selection } from './store';
import type { FastenerKind, FeatureRef } from '../model/motionTypes';
import { defaultFastenerFor } from '../model/motion';
import { movableOn, startMove, type MoveKind } from '../model/moving';
import { matOf } from '../model/materials';

export type MateOutcome = 'align' | 'fixed' | 'spin' | 'slide';
export type SnapLabel = 'hole' | 'center' | 'centerX' | 'centerY' | 'edge' | 'point' | null;

export type MatePick = {
  design: string;
  /** `host`: `first` is made to move, and the next click says on which board (`hosts`). */
  purpose: 'connect' | 'host';
  move?: MoveKind;
  hosts?: string[];
  first: FeatureRef;
  second: FeatureRef | null;
  firstSnap?: SnapLabel;
  secondSnap?: SnapLabel;
  outcome: MateOutcome;
  flip: boolean;
  angleDeg: number;
  gapMm: number;
  slideVert: boolean;
  fastener: FastenerKind;
  prevSel: Selection;
};

type PickState = {
  pick: MatePick | null;
  startConnect: (first: FeatureRef, second?: FeatureRef | null) => void;
  startHost: (moverId: string, move: MoveKind) => void;
  update: (patch: Partial<Omit<MatePick, 'design' | 'prevSel'>>) => void;
  cancel: () => void;
  done: () => void;
};

export function inferOutcome(first: FeatureRef, second: FeatureRef | null): MateOutcome {
  if (first.kind === 'gear' || second?.kind === 'gear') return 'spin';
  return 'fixed';
}

export const useMatePick = create<PickState>((set, get) => ({
  pick: null,
  startConnect: (first, second = null) => {
    const s = useStore.getState();
    const outcome = inferOutcome(first, second);
    const fastener = s.design.panels[first.panelId] ? defaultFastenerFor(matOf(s.design, first.panelId)) : 'self';
    const angleDeg = first.kind === 'face' && second?.kind === 'edge' ? 90 : 0;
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
        slideVert: false,
        fastener,
        prevSel: s.selection,
      },
    });
  },
  startHost: (moverId, move) => {
    const s = useStore.getState();
    const first: FeatureRef = { kind: 'face', panelId: moverId, side: 1 };
    set({ pick: { design: s.design.id, purpose: 'host', move, hosts: movableOn(s.design, moverId), first, second: null, outcome: move, flip: false, angleDeg: 0, gapMm: 0, slideVert: false, fastener: 'self', prevSel: s.selection } });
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
  if (s.design !== prev.design) {
    useMatePick.getState().done();
    return;
  }
  if (s.design.id !== prev.design.id || s.tool !== prev.tool || s.view !== prev.view || s.foldT !== prev.foldT || s.assemble !== prev.assemble) {
    useMatePick.getState().done();
  }
});

/** A movement just made, by its id: the card plays it through once (`MotionUI.tsx`). */
export const justMade: { id: string | null } = { id: null };

/** Make `moverId` move on `hostId`; it stays selected. */
export function makeMove(hostId: string, moverId: string, move: MoveKind) {
  let id: string | null = null;
  useStore.getState().resetMotionTrial();
  useStore.getState().apply((d) => void (id = startMove(d, hostId, moverId, move)?.id ?? null));
  justMade.id = id;
  useStore.getState().select({ kind: 'panel', id: moverId });
}

/** The board a movement is on is chosen: it is made. */
export function chooseMoveHost(hostId: string) {
  const { pick, done } = useMatePick.getState();
  if (!pick || pick.purpose !== 'host' || !pick.move) return;
  const { move, first } = pick;
  done();
  makeMove(hostId, first.panelId, move);
}
