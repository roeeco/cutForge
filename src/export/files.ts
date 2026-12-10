// The files an export writes (milestone 36; moved here in milestone 109 so Guided can download directly).
import type { Design } from '../model/types';
import { prepareExport, type KerfMode, type Prepared } from './prepare';
import { sheetToSvg, sheetsToSvg } from './svg';
import { downloadText, safeName } from '../ui/download';
import { fmtNum } from '../i18n';

/** One file per material, named by the material (and its kerf). */
export function exportFiles(name: string, p: Prepared, mode: KerfMode): { base: string; mat: string; sheets: Prepared['sheets'] }[] {
  return p.materials.map((m) => ({ base: `${safeName(name)}-${m.mat}-${mode}-kerf${fmtNum(m.profile.kerf, 2)}mm`, mat: m.mat, sheets: m.sheets }));
}

/** The SVG files of a design at nominal size (what the download dialog writes by default): name and contents. */
export function nominalSvgs(d: Design, kiss: { kissUp: string; kissUpShort: string }): { name: string; svg: string }[] {
  const p = prepareExport(d, 'nominal', kiss);
  return exportFiles(d.name || 'cutforge', p, 'nominal').map((f) => ({ name: `${f.base}.svg`, svg: f.sheets.length === 1 ? sheetToSvg(f.sheets[0]) : sheetsToSvg(f.sheets) }));
}

/** Download them (Guided's *Download the file*, milestone 109). */
export function downloadNominalSvg(d: Design, kiss: { kissUp: string; kissUpShort: string }) {
  for (const f of nominalSvgs(d, kiss)) downloadText(f.name, f.svg, 'image/svg+xml');
}

/**
 * The phone's *Download* (PHONE_SENTENCE_PLAN.md §2.4): the files through the phone's share sheet, where it takes
 * files (to save them, or send them on to a computer), else downloaded. `cancelled` when the sheet was closed.
 */
export async function shareNominalSvg(d: Design, kiss: { kissUp: string; kissUpShort: string }): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const fs = nominalSvgs(d, kiss);
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { canShare?: (x: ShareData) => boolean });
  const files = typeof File === 'undefined' ? [] : fs.map((f) => new File([f.svg], f.name, { type: 'image/svg+xml' }));
  if (files.length && nav?.share && nav.canShare?.({ files })) {
    try {
      await nav.share({ files, title: d.name || 'CutForge' });
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
    }
  }
  for (const f of fs) downloadText(f.name, f.svg, 'image/svg+xml');
  return 'downloaded';
}
