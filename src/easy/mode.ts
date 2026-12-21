// Switching between Quick build and Workshop (milestone 37): a viewer
// preference only; the design is never changed by a switch.
import type { Design } from '../model/types';
import { useStore } from '../store/store';
import { isConstruction } from '../model/place';
import { throughHits } from '../model/through';
import { isSculpture } from '../sculpt/ops';
import type { Mode } from './features';
import { api } from '../net/api';
import type { MsgKey } from '../i18n';

/** Each level's name and its one-line help (milestone 105). */
export const MODE_NAME = { guided: 'mode.guided', quick: 'mode.quick', workshop: 'mode.workshop' } as const satisfies Record<Mode, MsgKey>;
export const MODE_HELP = { guided: 'mode.guidedHelp', quick: 'mode.quickHelp', workshop: 'mode.workshopHelp' } as const satisfies Record<Mode, MsgKey>;

/**
 * The levels offered on the desktop. Guided and Quick build are hidden for now (the owner, 21 December 2026: the work
 * goes into Workshop, presets, pop-up and Build from shapes), so Workshop is the only one and the switches hide. Their
 * code stays: the phone still works at Guided's level, and adding a level back here brings back the switches, the
 * class setting and the saved choice.
 */
export const OFFERED_LEVELS: readonly Mode[] = ['workshop'];

export function levels(_p?: { guidedPreview?: boolean; mode?: Mode }): Mode[] {
  return [...OFFERED_LEVELS];
}

/** A level the desktop offers, or Workshop in its place (a saved, class or remembered level that is hidden now). */
export function offeredLevel(m: Mode | null | undefined): Mode {
  return m && OFFERED_LEVELS.includes(m) ? m : 'workshop';
}

export function setMode(m: Mode) {
  const st = useStore.getState();
  if (st.viewPrefs.modeLocked && st.viewPrefs.mode && st.viewPrefs.mode !== m) return;
  // a tool of the other mode stops (nothing it made is kept unconfirmed)
  st.setTool('select');
  // what the level left owned goes with it (ONE_FRAME_PLAN.md U6): the thing folded up again, Guided's space and note
  if ((st.viewPrefs.mode ?? 'workshop') !== m) {
    st.set({ foldT: 1, assemble: null });
    useStore.setState({ guidedSpace: null, guidedNote: null });
  }
  // the protractor is Workshop's (ONE_FRAME_PLAN.md U5)
  if (m !== 'workshop' && st.sculpt.protractor) st.setSculpt({ protractor: null });
  if (m === 'guided') {
    // Workshop's views do not follow into Guided (milestone 105): no joints view, no outline mode, no 2D editing,
    // no face-on view (setTool above already dropped anything waiting for ✓)
    if (st.view === 'solo') st.closeSolo();
    st.set({ editOutline: null, selVertex: null, edit2d: null, sel2d: null });
    st.setPrefs({ mode: m, joints: false, outlineMode: false });
    if (useStore.getState().view === '2d') st.setView('3d');
    useStore.setState({ step: 'shape', selection: null });
    return;
  }
  st.setPrefs({ mode: m });
  // from Guided, whose Cut step can show the thing in 3D: the step the view shows
  const now = useStore.getState();
  if (now.view === '2d') useStore.setState({ step: 'cut' });
  else if (now.view === '3d' && now.step === 'cut') useStore.setState({ step: 'shape' });
  // Workshop has no Shapes step on a board design (LEAN_LEVELS_PLAN.md): its rail holds those tools
  else if (m === 'workshop' && now.step === 'details' && !isSculpture(now.design)) useStore.setState({ step: 'shape' });
}

/** The class's choice (milestone 37): start in its mode, and keep it when it is locked. */
export function applyClassMode(mode: Mode | null, locked: boolean) {
  const st = useStore.getState();
  if (mode) st.setPrefs({ mode: offeredLevel(mode), modeLocked: locked });
  else if (st.viewPrefs.modeLocked) st.setPrefs({ modeLocked: false });
}

export type WorkshopWhy = 'angle' | 'foldover' | 'flap' | 'through' | 'material' | 'construction';

/**
 * Why a panel can only be changed in Workshop (Quick build shows it read-only),
 * or null: an angled hinge, a fold-over, a through-cut on or reaching it,
 * another material, a construction guide.
 */
export function workshopOnly(d: Design, panelId: string): WorkshopWhy | null {
  const p = d.panels[panelId];
  if (!p) return null;
  const c = Object.values(d.connections).find((x) => x.grown && x.b.panelId === panelId);
  if (c && Math.abs(c.angle - 90) > 1e-6) return 'angle';
  if (p.foldOvers?.length) return 'foldover';
  // a shaped flap (milestone 112) is set on Workshop's card
  if (p.edgeFlaps?.some((f) => f.shape && f.shape !== 'plain')) return 'flap';
  if (p.details.some((dt) => dt.through) || throughHits(d).has(panelId)) return 'through';
  if (p.material && p.material !== d.material.id) return 'material';
  // an open tray's base (milestone 68) is not a guide the student drew: its box's card is Quick build's own
  if (isConstruction(d, panelId) && !Object.values(d.trays ?? {}).some((t) => t.base === 'open' && t.baseId === panelId)) return 'construction';
  return null;
}

/**
 * A class link (`?class=CODE`, milestone 37): the code is remembered for
 * submitting, and the student starts in the class's mode.
 */
export async function joinClassFromLink(search = location.search) {
  const code = new URLSearchParams(search).get('class')?.trim().toUpperCase();
  if (!code) return;
  try {
    localStorage.setItem('cutforge.classCode', code);
  } catch {
    /* storage unavailable */
  }
  try {
    const cls = await api.classInfo(code);
    applyClassMode(cls.mode ?? null, !!cls.modeLocked);
    // the class's board too (milestone 106): Guided's gallery starts in it
    useStore.getState().setPrefs({ missions: cls.missions ?? undefined, classMaterial: cls.material ?? undefined });
  } catch {
    /* offline or no such class: the editor works the same */
  }
}
