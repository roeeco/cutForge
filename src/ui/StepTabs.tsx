// The step tabs (ONE_FRAME_PLAN.md U6): *Shape · Details · Cut* at every level, in the top bar. Shape and Cut keep the
// two view tabs' test ids. In Guided the Cut tab carries the dot that says whether anything needs fixing (milestone 109).
import { useStore, useT } from '../store/store';
import { useReady } from '../easy/ready';
import { goStep, STEP_ID, STEPS, stepOpen } from './steps';
import { shown, useFeature, useMode } from '../easy/features';
import { isSculpture } from '../sculpt/ops';

/** Guided's dot on Cut: amber while something needs fixing (the badge's own state, U10). */
function CutDot() {
  const toFix = !useReady().ok;
  return <span className={`g-dot ${toFix ? 'warn' : 'ok'}`} aria-hidden data-testid="step-cut-dot" data-warn={toFix} />;
}

export function StepTabs() {
  const t = useT();
  const step = useStore((s) => s.step);
  const guided = useStore((s) => s.viewPrefs.mode === 'guided');
  // re-render when a shapes design gains or loses its first shape (Details opens)
  useStore((s) => s.design.sculpt?.order.length ?? 0);
  // ONE_FRAME_PLAN.md U7: the Cut tab is the cut plan's own row, at every level (each column shows it today)
  const fCut = shown(useFeature('cutplan'));
  // LEAN_LEVELS_PLAN.md: Workshop's rail holds every tool, so a board design has Build · Cut there; a shapes design keeps
  // its made model as a step of its own
  const mode = useMode();
  const sculpture = useStore((s) => isSculpture(s.design));
  const twoSteps = mode === 'workshop' && !sculpture;
  return (
    <div className="seg view-seg step-tabs" role="tablist" aria-label={t('step.label')} data-testid="step-tabs">
      {STEPS.filter((s) => (s !== 'cut' || fCut) && (s !== 'details' || !twoSteps)).map((s, i) => (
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
