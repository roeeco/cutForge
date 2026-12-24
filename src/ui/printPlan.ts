// *Print a plan* (milestone 90; moved out of the download dialog in milestone 109 so Guided's Send can print
// without loading the dialog): the pieces at a stated scale, on A4 or Letter, in the browser's print window.
import type { Design } from '../model/types';
import { specHtml, specPages, type Paper, type SpecText } from '../export/spec';
import { panelLabel } from '../model/names';
import { assemblySteps } from '../model/assembly';
import { pieceCopies } from '../model/pack';
import { fmtNum, type MsgKey } from '../i18n';
import type { Lang } from '../i18n';
import { heldCode } from '../standards/name';
import { motionHardwareSummary } from '../model/motion';
import { outcomeHooks } from '../model/pieces';
import { isStaleOrUnmade } from '../make/can';
import { cutDesign } from '../templates/optimise';

type T = (k: MsgKey, v?: Record<string, string | number>) => string;

/** The words a printed plan uses, in the interface's language. */
export function specText(d: Design, t: T, lang: Lang): SpecText {
  const hw = motionHardwareSummary(d);
  const hwNotes: string[] = [];
  if (hw.selfPinCount > 0) hwNotes.push(t('spec.hardware.selfPin', { n: hw.selfPinCount }));
  if (hw.splitPinCount > 0) hwNotes.push(t('spec.hardware.splitPin', { n: hw.splitPinCount, d: fmtNum(hw.splitPinDiameter, 1) }));
  // a sculpture's own outcome (a waffle, W5): its steps and its fit
  const own = d.kind === 'waffle' ? outcomeHooks(d)?.spec?.(d, (k, v) => t(k as MsgKey, v)) ?? null : null;
  if (own?.note) hwNotes.push(own.note);
  return {
    // the trade code beside the name while the design is still that package (STANDARD_LIBRARY_PLAN.md L4)
    title: [d.name || t('top.untitled'), heldCode(d)].filter(Boolean).join(' · '),
    date: new Date().toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-GB'),
    material: t(d.material.nameKey as 'mat.ply3'),
    blank: t('spec.blank'),
    pieces: t('spec.pieces'),
    glue: t('spec.glue'),
    kerf: t('spec.kerf', { k: fmtNum(d.material.kerf, 2) }),
    scale: t('spec.scale'),
    legend: { cut: t('ann.legend.cut'), score: t('ann.legend.score'), engrave: t('ann.legend.engrave'), guide: t('ann.legend.guide') },
    glueWord: t('ann.glue'),
    unit: t('unit.mm'),
    name: (id) => panelLabel(d, id, t),
    // a made model (milestone 131): its seams in order, on each piece's page
    seams: (pieceKey) => {
      if (own) return own.line(pieceKey);
      const steps = assemblySteps(d);
      if (!steps.length) return null;
      const here = new Set(pieceCopies(d).find((c) => c.pieceKey === pieceKey)?.panels.map((n) => n.panelId) ?? []);
      const mine = steps.filter((s) => here.has(s.a) || here.has(s.b));
      return mine.length ? t('spec.seams', { list: mine.map((s) => `${s.n} ${t(`make.step.${s.kind === 'lock' ? 'lock' : s.kind === 'tabslot' ? 'tabs' : s.kind === 'finger' ? 'fingers' : 'glue'}`)}`).join(' · ') }) : null;
    },
    ...(hwNotes.length ? { hardware: hwNotes.join(' · ') } : {}),
  };
}

/** Open the plan in a print window (refuses stale/unmade sculpture designs). */
export function printPlan(design: Design, paper: Paper, t: T, lang: Lang): boolean {
  if (isStaleOrUnmade(design)) return false;
  const d = cutDesign(design);
  const pages = specPages(d, paper, specText(d, t, lang));
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(specHtml(pages, paper, d.name || 'CutForge', lang === 'he' ? 'rtl' : 'ltr'));
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}
