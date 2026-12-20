import type { MsgKey } from '../i18n';
import { ClosedFootprintView, SideView } from './BookScene';
import { pullTabGeometry, wheelGeometry, type PullTab, type Wheel } from './attachments';
import type { Step } from './mechanisms';
import { CLEARANCE, hasStep, moveLayer, remaining, STEP_D_MIN, type Book, type BookMode, type Layer, type Support } from './model';

export function PopupClosingPanel({ book, shown, mode, angle, section, selected, supports, stepMounts, vslots, fix, canFix, nextFit, conflict, vslotConflict, mechanismProblem, overflowingStep, stepFix, wheels, pullTabs, wheelProblem, pullTabProblem, put, patchStepDepth, t }: {
  book: Book;
  shown: Book;
  mode: BookMode;
  angle: number;
  section: Layer | undefined;
  selected: Layer | undefined;
  supports: Map<string, Support>;
  stepMounts: { has(id: string): boolean };
  vslots: { contactConflicts: Set<string>; conflicts: Set<string> };
  fix: Layer | undefined;
  canFix: boolean;
  nextFit: number;
  conflict: Layer | undefined;
  vslotConflict: Layer | undefined;
  mechanismProblem: boolean;
  overflowingStep: Step | undefined;
  stepFix: number;
  wheels: readonly Wheel[];
  pullTabs: readonly PullTab[];
  wheelProblem: boolean;
  pullTabProblem: boolean;
  put: (layer: Layer) => void;
  patchStepDepth: (id: string, depth: number) => void;
  t: (key: MsgKey, vars?: Record<string, string | number>) => string;
}) {
  const size = shown.size;
  const clearance = (layer: Layer) => remaining(layer, size);
  const heading = fix ? t(clearance(fix) < 0 ? 'popup.sticks' : 'popup.tightFit', { name: fix.art.name })
    : overflowingStep ? t('popup.stepOutside')
      : conflict ? t('popup.support')
        : vslotConflict ? t('popup.vslot')
          : mechanismProblem ? t('popup.closingMechanism')
            : t('popup.closeFit');
  const hasProblem = !!(fix || conflict || vslotConflict || mechanismProblem || overflowingStep || wheelProblem || pullTabProblem);
  return (
    <section className="popup-card popup-side-card" data-testid="popup-closing-panel">
      <h2 className={hasProblem ? 'popup-warning' : 'popup-good'}>{heading}</h2>
      {fix && <p>{t(canFix ? 'popup.moveCloser' : 'popup.noDepth', { name: fix.art.name })}</p>}
      {mode === 'vslot' && <ClosedFootprintView book={shown} selected={selected} label={t('popup.closedFootprint')} />}
      {mode !== 'vslot' && section && <SideView angle={angle} layer={section} support={supports.get(section.id)} name={t('popup.sideOf', { name: section.art.name, angle })} paper={t('popup.support')} size={size} />}
      {fix && <p className="popup-warning" role="status">{t(clearance(fix) < 0 ? 'popup.outside' : 'popup.tight', { n: Math.abs(clearance(fix)) })}</p>}
      {fix && canFix && (
        <button type="button" className="popup-primary popup-full" onClick={() => put(fix.surface === 'vslot' ? moveLayer(fix, nextFit, 0, size) : moveLayer(fix, fix.x, nextFit, size))}>
          {t('popup.fix', { n: nextFit })}
        </button>
      )}
      {overflowingStep && !fix && (
        <div className="popup-warning" role="status">
          <p>{t('popup.stepClosingHint')}</p>
          {stepFix >= STEP_D_MIN && <button type="button" onClick={() => patchStepDepth(overflowingStep.id, stepFix)}>{t('popup.fix', { n: stepFix })}</button>}
        </div>
      )}
      {conflict && <p className="popup-warning">{t(hasStep(conflict) && !stepMounts.has(conflict.id) ? 'popup.stepContact' : 'popup.conflict', { name: conflict.art.name })}</p>}
      {vslotConflict && <p className="popup-warning">{t(vslots.contactConflicts.has(vslotConflict.id) ? 'popup.vslotContact' : 'popup.vslotConflict', { name: vslotConflict.art.name })}</p>}
      {mechanismProblem && <p className="popup-warning">{t('popup.mechanismConflict')}</p>}
      {!hasProblem && <p>{t('popup.checkClear')}</p>}
      {wheels.length > 0 && <p>{t('popup.wheelClosing', { n: Math.max(...wheels.map((w) => wheelGeometry(w, size.depth).closureGap)) })}</p>}
      {wheelProblem && <p className="popup-warning">{t('popup.wheelBlocked')}</p>}
      {pullTabs.length > 0 && <p>{t('popup.pullTabClosing', { n: Math.max(...pullTabs.map((pt) => pullTabGeometry(pt, size.depth, book.material?.thickness ?? 0.5).closureGap)) })}</p>}
      {pullTabProblem && <p className="popup-warning">{t('popup.pullTabBlocked')}</p>}
    </section>
  );
}
