// The phone's own state (PHONE_SENTENCE_PLAN.md §2): which screen and step, the open sheet, and the last change's
// note. The design itself is the app's store's; nothing here is saved.
import { create } from 'zustand';
import type { Change } from '../sentence/resolve';
import type { MsgKey } from '../i18n';
import type { StepId } from './steps';

export type Screen = 'start' | 'sentence' | 'wizard';

/** A sheet: a word's (choice or number), the sizes together, the spaces, *+ more*, the material, the menu. */
export type SheetOpen =
  | { kind: 'word'; key: string }
  | { kind: 'structure' }
  | { kind: 'size' }
  | { kind: 'spaces' }
  | { kind: 'more' }
  | { kind: 'material' }
  | { kind: 'menu' };

type PhoneState = {
  screen: Screen;
  step: StepId;
  sheet: SheetOpen | null;
  /** The changes the last word made (the note shows the last; the screen reader hears them all). */
  notes: Change[];
  /** Words that changed by themselves with the last change: their pills flash once. */
  flash: string[];
  /** When the last change happened (so a flash replays for the same word). */
  at: number;
  /** Why the last change was not made, or null. */
  refused: { key: MsgKey; vars?: Record<string, string | number> } | null;
  /** The size being changed (its row open, its arrow on the stage), or null. */
  sizeKey: string | null;
  set: (p: Partial<Omit<PhoneState, 'set'>>) => void;
};

export const usePhone = create<PhoneState>((set) => ({
  screen: 'start',
  step: 'size',
  sheet: null,
  notes: [],
  flash: [],
  at: 0,
  refused: null,
  sizeKey: null,
  set: (p) => set(p),
}));
