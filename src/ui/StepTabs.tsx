// The step tabs (ONE_FRAME_PLAN.md U6): *Shape · Details · Cut* at every level, in the top bar. Shape and Cut keep the
// two view tabs' test ids. In Guided the Cut tab carries the dot that says whether anything needs fixing (milestone 109).
import { useDeferredValue, useMemo } from 'react';
import { useStore, useT } from '../store/store';
import { validateOrNull } from '../model/validate';
import { blocking } from '../easy/fix';
import { goStep, STEP_ID, STEPS, stepOpen } from './steps';

/** Guided's dot on Cut: amber while something needs fixing. */
function CutDot() {
  const live = useStore((s) => s.design);
  const deferred = useDeferredValue(live);
  // a design that cannot be checked shows the editor's recovery card, and the bar stays (BUGFIX_PLAN B4)
  const toFix = useMemo(() => deferred.order.length > 0 && !!validateOrNull(deferred)?.some(blocking), [deferred]);
  return <span className={`g-dot ${toFix ? 'warn' : 'ok'}`} aria-hidden data-testid="step-cut-dot" data-warn={toFix} />;
}

export function StepTabs() {
  const t = useT();
  const step = useStore((s) => s.step);
  const guided = useStore((s) => s.viewPrefs.mode === 'guided');
  // re-render when a shapes design gains or loses its first shape (Details opens)
  useStore((s) => s.design.sculpt?.order.length ?? 0);
  return (
    <div className="seg view-seg step-tabs" role="tablist" aria-label={t('step.label')} data-testid="step-tabs">
      {STEPS.map((s, i) => (
        <button key={s} role="tab" aria-selected={step === s} className={step === s ? 'on' : ''} disabled={!stepOpen(s)} onClick={() => goStep(s)} data-testid={STEP_ID[s]}>
          <span className="step-n" aria-hidden>
            {i + 1}
          </span>
          {t(`step.${s}`)}
          {guided && s === 'cut' && <CutDot />}
        </button>
      ))}
    </div>
  );
}
