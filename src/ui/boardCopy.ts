// Duplicate boards from the stage, the card or the keyboard, and what the stage says of the copies held
// (src/easy/repeatBoard.ts; as src/sculpt/ui/commands.ts does for shapes).
import { produce } from 'immer';
import { panelSel, useStore, type Selection } from '../store/store';
import type { Design } from '../model/types';
import type { CopyWhy } from '../easy/repeatBoard';
import { copyBlocked, duplicateBoards, stepChanged, stepHeld, type BoardStep } from '../easy/repeatBoard';
import { panelLabel } from '../model/names';
import { translate, type MsgKey } from '../i18n';
import { tellUser } from './AppDialog';

const st = () => useStore.getState();
export const selectedBoards = (sel: Selection | null): string[] => (sel?.kind === 'panel' ? (sel.ids?.length ? sel.ids : [sel.id]) : []);

/** Why the boards cannot be duplicated, in words; null when they can. */
export function copyWhy(d: Design, ids: string[], t: (k: MsgKey, p?: Record<string, string | number>) => string): string | null {
  const why = copyBlocked(d, ids);
  return why && t(`board.copy.${why}`, { panel: panelLabel(d, ids[0], t as never) });
}

/**
 * Ctrl+D on boards: copies beside them, or for copies still held one more with what was done to them. Says why when
 * there is none (`quiet`: only returns it, for a card that says it itself).
 */
export function duplicateSelectedBoards(quiet = false): CopyWhy | null {
  const s = st(), ids = selectedBoards(s.selection).filter((id) => s.design.panels[id]);
  if (!ids.length || s.txnBase) return null;
  const t = (k: MsgKey, p?: Record<string, string | number>) => translate(s.lang, k, p);
  let made: ReturnType<typeof duplicateBoards> | null = null;
  // worked out first: with no room for one more, nothing is an edit to undo
  const next = produce(s.design, (d) => void (made = duplicateBoards(d as Design, ids, s.boardCopy)));
  const r = made as ReturnType<typeof duplicateBoards> | null;
  if (!r) return null;
  if ('why' in r) {
    if (!quiet) void tellUser(t(`board.copy.${r.why}`, { panel: panelLabel(s.design, ids[0], t as never) }));
    return r.why;
  }
  s.apply((d) => void Object.assign(d, next));
  const d = st().design;
  // refused as an edit that would break the box: its card says why
  if (!r.to.every((id) => d.panels[id])) return null;
  st().select(panelSel(r.to));
  st().set({ boardCopy: r.step });
  return null;
}

/** What the stage's hint says of the copies held: just made (`new`), or changed so that the next one repeats it (`ready`). */
export function boardCopyState(s: { design: Design; boardCopy: BoardStep | null; selection: Selection | null }): 'new' | 'ready' | null {
  const c = s.boardCopy, ids = selectedBoards(s.selection);
  if (!c || c.to.length !== ids.length || !c.to.every((id) => ids.includes(id)) || !stepHeld(s.design, c)) return null;
  return c.again || stepChanged(s.design, c) ? 'ready' : 'new';
}
