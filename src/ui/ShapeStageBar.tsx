// A sculpture's stage bar (milestone 120; SHAPES_TO_DIELINES_PLAN.md decision 0):
// 1 Shape, then the one-click buttons *Fold it* and *Build from boards*. An outcome's
// button works once its code has registered (`registerOutcomeUi` with `make`); until
// then it is greyed, *coming next*. Loaded with the top bar, so it never imports the kernel.
import { useEffect, useState } from 'react';
import { useStore, useT } from '../store/store';
import { onOutcomes, outcomeUi, PLANNED_OUTCOMES, type OutcomeId } from '../sculpt/outcomes';
import type { MsgKey } from '../i18n';
import { shapesChanged } from '../make/can';
import { switchLabel } from '../make/ask';

export const NAME: Record<string, MsgKey> = { fold: 'make.fold', boards: 'make.boards' };
export const HELP: Record<string, MsgKey> = { fold: 'make.foldHelp', boards: 'make.boardsHelp' };

/**
 * A Make button pressed (the stage bar's, or one of the workbench card's two ways, U5): the made model as it is, unless
 * the shapes changed since; then it is made again (U1, T2: the old model was shown).
 */
export function pressOutcome(id: OutcomeId) {
  const st = useStore.getState;
  if (st().design.outcome === id && !shapesChanged(st().design)) return (st().setSculpt({ stage: 'make' }), st().select(null));
  outcomeUi(id)?.make?.();
}

export function ShapeStageBar() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const material = useStore((s) => s.design.material);
  const stage = useStore((s) => s.sculpt.stage);
  const changed = useStore((s) => shapesChanged(s.design));
  const outcome = useStore((s) => s.design.outcome ?? null);
  const empty = useStore((s) => !s.design.sculpt?.order.length);
  const sketching = useStore((s) => s.view === 'sketch' && !!s.sketch);
  // re-render when an outcome registers its code
  const [, bump] = useState(0);
  useEffect(() => onOutcomes(() => bump((n) => n + 1)), []);
  const st = useStore.getState;
  const toShape = () => (st().setSculpt({ stage: 'shape' }), st().setView('3d'), st().select(null));
  const press = pressOutcome;
  return (
    <div className="seg stage-seg" role="radiogroup" aria-label={t('stage.label')} data-testid="stage-stepper">
      <button role="radio" aria-checked={stage === 'shape'} className={stage === 'shape' ? 'on' : ''} disabled={sketching} onClick={toShape} data-testid="stage-shape">
        {t('stage.shape')}
      </button>
      {PLANNED_OUTCOMES.map((id) => {
        const ready = !!outcomeUi(id)?.make;
        const on = stage === 'make' && outcome === id;
        return (
          <button
            key={id}
            role="radio"
            aria-checked={on}
            className={on ? 'on' : ''}
            disabled={sketching || empty || !ready}
            title={ready ? t(HELP[id]) : t('make.comingNext')}
            onClick={() => press(id)}
            data-testid={`make-${id}`}
          >
            {t(NAME[id])}
            {/* the board it switches to, when the design's cannot make it (U1, T3); the press asks first */}
            {ready && !(outcome === id && !changed) && <small className="switch-to" data-testid={`make-${id}-switch`}>{switchLabel(lang, id as 'fold' | 'boards', material)}</small>}
            {!ready && <small className="soon"> · {t('make.comingNext')}</small>}
          </button>
        );
      })}
    </div>
  );
}
