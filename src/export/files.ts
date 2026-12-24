// The files an export writes (milestone 36; moved here in milestone 109 so Guided can download directly).
import type { Design } from '../model/types';
import { prepareExport, type KerfMode, type Prepared } from './prepare';
import { sheetToSvg, sheetsToSvg } from './svg';
import { downloadText, safeName } from '../ui/download';
import { useStore } from '../store/store';
import { noteCut } from '../store/leftovers';
import { fmtNum } from '../i18n';
import { isStaleOrUnmade } from '../make/can';
import { cutDesign } from '../templates/optimise';

/** One file per material, named by the material (and its kerf). */
export function exportFiles(name: string, p: Prepared, mode: KerfMode): { base: string; mat: string; sheets: Prepared['sheets'] }[] {
  return p.materials.map((m) => ({ base: `${safeName(name)}-${m.mat}-${mode}-kerf${fmtNum(m.profile.kerf, 2)}mm`, mat: m.mat, sheets: m.sheets }));
}

/**
 * The SVG files of a design as the download dialog writes them by default: the kerf taken off in the file (owner,
 * 18 December 2026; before, nominal). Returns empty when the design is stale/unmade or fails kerf compensation,
 * so direct downloads never silently downgrade to nominal or export an outdated model (EDITOR_CLARITY_PLAN.md §3, §8.2).
 */
export function cutSvgs(d: Design, kiss: { kissUp: string; kissUpShort: string }, cut = false, done?: (p: Prepared) => void): { name: string; svg: string }[] {
  if (isStaleOrUnmade(d)) return [];
  const p = prepareExport(cutDesign(d), 'compensated', kiss, undefined, { leftovers: cut });
  if (p.errors.length > 0) return [];
  done?.(p);
  return exportFiles(d.name || 'cutforge', p, 'compensated').map((f) => ({ name: `${f.base}.svg`, svg: f.sheets.length === 1 ? sheetToSvg(f.sheets[0]) : sheetsToSvg(f.sheets) }));
}

/** Are leftovers cut to rectangles in this browser (NESTING_PLAN.md N6)? */
const cutsLeftovers = () => !!useStore.getState().viewPrefs.cutLeftovers;
const note = (d: Design, p: Prepared | undefined) => p && noteCut({ id: d.id, name: d.name }, p.materials);

/** Download them (Guided's *Download the file*, milestone 109). Returns false if blocked/stale. */
export function downloadCutSvg(d: Design, kiss: { kissUp: string; kissUpShort: string }): boolean {
  let made: Prepared | undefined;
  const fs = cutSvgs(d, kiss, cutsLeftovers(), (p) => (made = p));
  if (!fs.length) return false;
  for (const f of fs) downloadText(f.name, f.svg, 'image/svg+xml');
  note(d, made);
  return true;
}

/**
 * The phone's *Download* (PHONE_SENTENCE_PLAN.md §2.4): the files through the phone's share sheet, where it takes
 * files (to save them, or send them on to a computer), else downloaded. `cancelled` when the sheet was closed or blocked.
 */
export async function shareCutSvg(d: Design, kiss: { kissUp: string; kissUpShort: string }): Promise<'shared' | 'downloaded' | 'cancelled'> {
  let made: Prepared | undefined;
  const fs = cutSvgs(d, kiss, cutsLeftovers(), (p) => (made = p));
  if (!fs.length) return 'cancelled';
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { canShare?: (x: ShareData) => boolean });
  const files = typeof File === 'undefined' ? [] : fs.map((f) => new File([f.svg], f.name, { type: 'image/svg+xml' }));
  if (files.length && nav?.share && nav.canShare?.({ files })) {
    try {
      await nav.share({ files, title: d.name || 'CutForge' });
      note(d, made);
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
    }
  }
  for (const f of fs) downloadText(f.name, f.svg, 'image/svg+xml');
  note(d, made);
  return 'downloaded';
}
