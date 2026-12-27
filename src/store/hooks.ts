import { deletePrint, nudgePrint } from '../model/prints';
import { sculptKey, sketchKey } from '../sculpt/ui/commands';
import { isSculpture, shapeViewHosts } from '../sculpt/ops';
import { TOOL_KEYS } from '../ui/Toolbar';
import { chooseSketch } from '../ui/PartTools';
import { JOB_KEYS } from '../ui/jobs';
import { chooseJob } from '../ui/stageJobs';
import { QUICK_KEYS, startAction } from '../easy/QuickRail';
import { useEffect } from 'react';
import { useStore } from './store';
import { deleteBox } from '../easy/wholeBox';
import { libraryChannel, loadLocal, saveLocal, TAB } from './persist';
import { migrateDesign } from '../model/serialize';
import { deletePanel, findDetail } from '../model/ops';
import { deleteDetails, duplicateDetails, moveDetailsVisual } from '../model/edit';
import { boxAround, boxesFirst, boxSelected, designToSave, detailSel, panelSel, selectPrint, selectedDetailIds, selectedPanelIds, type Tool } from './store';
import { boxCardOf } from '../model/trays';
import { isSelectAll, isTextField } from '../ui/textSelect';
import { validate } from '../model/validate';
import { featureState, shown } from '../easy/features';
import { isDivider } from '../model/dividers';
import { duplicateSelectedBoards } from '../ui/boardCopy';
import { boxBaseOf, dividerClipOf, nudgeDivider, pasteDivider } from '../easy/dividerTools';
import type { Design } from '../model/types';
import { isBad, rememberGood } from './goodDesign';

/** A design as saved, as text: two designs with the same text are the same save. */
export const savedText = (d: unknown) => JSON.stringify(d);

/** A short hash of a saved text (FNV-1a), sent with each save so other tabs can tell a save of what they have. */
export function hashOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Load the autosaved design once, then save every committed change. */
export function useAutosave(onLoaded: () => void) {
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsub = () => {};
    (async () => {
      try {
        const raw = await loadLocal();
        if (raw && !cancelled) {
          const d = migrateDesign(raw);
          useStore.getState().replaceDesign(d, false);
          rememberGood(d);
        }
      } catch {
        /* no saved design or storage blocked: start fresh */
      }
      if (cancelled) return;
      onLoaded();
      // what this tab last loaded or saved, as text (milestone 136): a change that leaves it the same is not saved,
      // so opening a design in a second tab does not tell the first that it changed
      let base = savedText(designToSave(useStore.getState()));
      // another tab saved the design open here (milestone 86): say so, never overwrite it silently. A save of the
      // very content this tab has as its base is not a change (milestone 136, REPORT.md A10).
      const ch = libraryChannel();
      if (ch)
        ch.onmessage = (ev: MessageEvent) => {
          const m = ev.data as { saved?: string; by?: string; hash?: number };
          if (!m?.saved || m.by === TAB || m.saved !== useStore.getState().design.id) return;
          if (m.hash !== undefined && m.hash === hashOf(base)) return;
          useStore.setState({ otherTab: true });
          // autosave waits for the student's choice (Reload or Keep mine): the label says so
          if (useStore.getState().saveState === 'saving') useStore.getState().set({ saveState: 'paused' });
        };
      unsub = useStore.subscribe((s, prev) => {
        // a drag commits by ending its transaction without a new design object: save then too
        const committed = !!prev.txnBase && !s.txnBase && s.design !== prev.txnBase;
        // a draft waiting for ✓ is never saved (milestone 92): its base is, and the design once ✓ or ✗ ends it
        const ended = !!prev.pending && !s.pending;
        if ((s.design === prev.design && !committed && !ended) || s.txnBase) return;
        if (timer) clearTimeout(timer);
        useStore.getState().set({ saveState: 'saving' });
        timer = setTimeout(async () => {
          timer = undefined;
          const d = designToSave(useStore.getState());
          // another tab changed this design: nothing is saved until the student chooses (milestone 136: not
          // "Saving…" for ever)
          if (useStore.getState().otherTab) {
            useStore.getState().set({ saveState: 'paused' });
            return;
          }
          const text = savedText(d);
          if (text === base) {
            useStore.getState().set({ saveState: 'saved' });
            return;
          }
          // only a design that validates and that the editor could draw is saved (BUGFIX_PLAN B4)
          try {
            if (isBad(d)) throw new Error('not drawable');
            validate(d);
          } catch {
            useStore.getState().set({ saveState: 'failed' });
            return;
          }
          rememberGood(d);
          try {
            await saveLocal(d, undefined, hashOf(text));
            base = text;
            useStore.getState().set({ saveState: 'saved' });
          } catch {
            useStore.getState().set({ saveState: 'failed' });
          }
        }, 400);
      });
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, []);
}

const isTyping = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

/** A divider made by a key (pasted, repeated): one undo step, then selected; nothing happens where it does not fit. */
function madeDivider(make: (d: Design) => string | null): string | null {
  let id: string | null = null;
  useStore.getState().apply((d) => void (id = make(d as Design)));
  if (id) useStore.getState().select({ kind: 'panel', id });
  return id;
}

/**
 * Ctrl+A: every board; with a shape on a board selected, or a board seen alone, every shape on that board. Guided works
 * on one thing at a time, so there it selects nothing.
 */
export function selectAllBoards() {
  const s = useStore.getState(), d = s.design;
  if (s.txnBase || s.editOutline || s.edit2d || s.viewPrefs.mode === 'guided') return;
  const on = s.view === 'solo' ? s.soloPanel : s.selection?.kind === 'detail' ? findDetail(d, s.selection.id)?.panel.id : null;
  // (a carton's open base is not drawn: the wall that carries its settings stands for it)
  const next = on ? detailSel(d.panels[on]?.details.map((x) => x.id) ?? []) : panelSel(d.order.filter((id) => boxCardOf(d, id) === id));
  if (!next) return;
  if (s.tool !== 'select') s.setTool('select');
  useStore.getState().select(next);
}

/** A dialog that covers the design is open: its keys are its own (6 December 2026: Delete behind *Download for laser* deleted the base). */
const dialogOpen = () => typeof document !== 'undefined' && !!document.querySelector('[aria-modal="true"]');

/** Close a dialog with Esc (the app's keys stand aside while it is open). */
export function useEscape(close: () => void) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [close]);
}

/** The app's keys (exported for tests, milestone 105). */
export function handleKey(e: KeyboardEvent) {
  if (dialogOpen()) return;
  {
    {
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      // the sketch view has its own history and keys (milestone 120, from claude/guided-mode)
      const sketching = s.view === 'sketch' && !!s.sketch;
      if (mod && !isTyping(e) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (sketching) return e.shiftKey ? s.sketchRedo() : s.sketchUndo();
        return e.shiftKey ? s.redo() : s.undo();
      }
      if (mod && !isTyping(e) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        return sketching ? s.sketchRedo() : s.redo();
      }
      // (a slider or a tick box last clicked is no text: Ctrl+A is still for the objects)
      const all = isSelectAll(e) && !isTextField(e.target);
      if (isTyping(e) && !all) return;
      if (sketching) return void sketchKey(e);
      // a sculpture's shape stage has its own keys; once made, stage 2 and the cut plan use the box keys
      if (isSculpture(s.design) && s.view === '3d' && shapeViewHosts(s.design, s.sculpt.stage)) return void sculptKey(e);
      if (all) {
        e.preventDefault();
        return selectAllBoards();
      }
      const sel = s.selection;
      const ids = selectedDetailIds(sel);
      // Guided (milestone 105) has no clipboard: a paste would wait for ✓, which Guided never asks for
      const clip = shown(featureState('keys.clipboard'));
      // copy and paste shapes (milestone 33): the paste follows the pointer, a click puts it down, ✓ keeps it
      if (clip && mod && e.key.toLowerCase() === 'c' && ids.length) {
        e.preventDefault();
        s.copyShapes();
        s.set({ dividerClip: null });
        return;
      }
      // a divider (the owner, 5 December 2026: "easy copy and paste"): Ctrl+C / Ctrl+V, Ctrl+D repeats it at its spacing,
      // the arrows nudge it across its row (Shift: 10 mm)
      const divSel = sel?.kind === 'panel' && !sel.ids?.length && isDivider(s.design.panels[sel.id]) ? sel.id : null;
      if (clip && mod && e.key.toLowerCase() === 'c' && divSel) {
        e.preventDefault();
        s.set({ dividerClip: dividerClipOf(s.design, divSel) });
        useStore.setState({ clipboard: null });
        return;
      }
      if (clip && mod && e.key.toLowerCase() === 'v' && s.dividerClip && !s.clipboard?.length) {
        e.preventDefault();
        const into = sel?.kind === 'panel' && !sel.ids?.length ? boxBaseOf(s.design, sel.id) : null;
        return void madeDivider((d) => pasteDivider(d, s.dividerClip!, into));
      }
      // a board or several, and what they carry: again while the copy is held repeats what was done to it
      if (clip && mod && e.key.toLowerCase() === 'd' && sel?.kind === 'panel') {
        e.preventDefault();
        return void duplicateSelectedBoards();
      }
      // a printed picture (cut and print): the arrows move it on the sheet (Shift: 10 mm), Delete removes it, Esc lets it go
      if (s.printSel && !mod) {
        const id = s.printSel;
        if (e.key.startsWith('Arrow')) {
          const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0;
          s.apply((d) => void nudgePrint(d, id, dx, dy));
          e.preventDefault();
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          s.apply((d) => void deletePrint(d, id));
          e.preventDefault();
          return;
        }
        if (e.key === 'Escape') return void selectPrint(null);
      }
      if (divSel && !mod && !e.altKey && e.key.startsWith('Arrow')) {
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0;
        s.apply((d) => void nudgeDivider(d, divSel, dx, dy));
        e.preventDefault();
        return;
      }
      if (clip && mod && e.key.toLowerCase() === 'v' && s.clipboard?.length) {
        e.preventDefault();
        s.pasteShapes();
        return;
      }
      if (clip && mod && e.key.toLowerCase() === 'd' && ids.length) {
        e.preventDefault();
        let copies: string[] = [];
        s.apply((d) => void (copies = duplicateDetails(d, ids)));
        s.select(detailSel(copies));
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (ids.length) s.apply((d) => deleteDetails(d, ids));
        // Guided removes only a divider (its sides and bottom are the thing itself)
        else if (sel?.kind === 'panel' && !s.editOutline && (s.viewPrefs.mode !== 'guided' || isDivider(s.design.panels[sel.id]))) {
          const box = boxSelected(s);
          // several boards: all of them, as one step (a divider may already have gone with its board)
          const many = selectedPanelIds(sel);
          s.apply((d) => {
            if (box) return deleteBox(d as Design, box);
            for (const id of many) if (d.panels[id]) deletePanel(d, id);
          });
        }
        e.preventDefault();
      } else if (e.key === 'Escape') {
        if (s.txnBase) return; // views cancel their own gestures
        // a board being drawn: the stage drops it (the tool stays)
        if (s.panelGhost?.drawing) return;
        // ruler draft cancelled before exiting the tool
        if (s.tool === 'ruler' && (s.ruler.draft3d || s.ruler.draft2d)) {
          s.setRulerDraft3D(null);
          s.setRulerDraft2D(null);
          return;
        }
        // *Add from an edge* (the Workshop brief, milestone 2): back to the board, still selected
        if (s.edgePick) return void s.set({ edgePick: null });
        // *Divide box…* open: closed, the Divider tool kept
        if (s.divideBox) return void s.set({ divideBox: null });
        if (s.tool !== 'select') s.setTool('select');
        else if (s.selection) {
          // a board of a box goes back to its box first (CASCADING_WORKSHOP_PLAN.md §4)
          const box = s.selection.kind === 'panel' && !s.selection.ids && !s.editOutline && boxesFirst(s) && !boxSelected(s) ? boxAround(s.design, s.selection) : null;
          s.select(box ? { kind: 'panel', id: box } : null);
        }
        else if (s.view === 'solo') s.closeSolo();
      } else if (!mod && !e.altKey && e.key.toLowerCase() === 'i') {
        // Snapping Ruler shortcut works in both Quick build and Workshop across 3D, 2D, and solo
        s.setTool(s.tool === 'ruler' ? 'select' : 'ruler');
      } else if (s.viewPrefs.mode === 'quick' && !mod && !e.altKey && e.key.length === 1 && QUICK_KEYS[e.key.toLowerCase()]) {
        // Quick build's actions (milestone 37)
        const a = QUICK_KEYS[e.key.toLowerCase()];
        if (a === 'select') s.setTool('select');
        // D again: Divider and Standing board take turns (milestone 44)
        else if (a === 'divider' && s.view === '3d' && s.tool === 'divider') (s.setBoardPose('standing'), startAction('board'));
        // P again: the board lies flat or stands (as Workshop's P)
        else if (a === 'board' && s.view === '3d' && s.tool === 'panel') s.setBoardPose(s.panelPose === 'standing' ? 'flat' : 'standing');
        else if (s.view === '3d' || a === 'hole' || a === 'text') startAction(a);
      } else if (shown(featureState('stage.jobs')) && !mod && !e.altKey && JOB_KEYS[e.key] && chooseJob(JOB_KEYS[e.key])) {
        // 1, 2 and 3: Move, Turn and Size, for what is selected (chooseJob did it)
        e.preventDefault();
      } else if (shown(featureState('keys.tools')) && !mod && !e.altKey && e.key.length === 1 && TOOL_KEYS[e.key.toLowerCase()]) {
        const k = TOOL_KEYS[e.key.toLowerCase()];
        // the Shapes tool (milestone 75): P is a rectangle that makes a board, P again flat ↔ standing;
        // R, U, C and G choose the footprint and keep the operator
        if (k === 'ruler') s.setTool(s.tool === 'ruler' ? 'select' : 'ruler');
        else if (k === 'panel') {
          if (s.view !== '3d') return;
          if (s.tool === 'panel') s.setBoardPose(s.panelPose === 'standing' ? 'flat' : 'standing');
          else {
            s.setBoardPose('flat');
            s.chooseShape('rect', true);
          }
        } else if (k === 'rect' || k === 'rounded' || k === 'circle' || k === 'polygon' || k === 'line') s.chooseShape(k);
        else if (k === 'divider') s.view === '3d' && s.setTool(k);
        else if (k === 'sketch') chooseSketch();
        else s.setTool(k as Tool);
      } else if (e.key.startsWith('Arrow') && ids.length) {
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0;
        s.apply((d) => moveDetailsVisual(d, ids, dx, dy, s.view === 'solo' ? s.soloPanel : null));
        e.preventDefault();
      }
    }
  }
}

export function useKeyboard(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [enabled]);
}
