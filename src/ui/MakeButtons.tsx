// A shapes design's two ways to make it (milestone 120; SHAPES_TO_DIELINES_PLAN.md decision 0): *Fold it* and *Build
// from boards*, on the Shape step's add bar since ONE_FRAME_PLAN.md U6 (they were the stage bar's, in the top bar). An
// outcome's button works once its code has registered (`registerOutcomeUi` with `make`); until then it is greyed.
// Loaded with the shell, so it never imports the kernel.
import { useEffect, useState } from 'react';
import { useStore, useT } from '../store/store';
import { onOutcomes, outcomeUi, PLANNED_OUTCOMES, type OutcomeId } from '../sculpt/outcomes';
import type { MsgKey } from '../i18n';
import { shapesChanged } from '../make/can';
import { switchLabel } from '../make/ask';
import { Icon } from './icons';

export const NAME: Record<string, MsgKey> = { fold: 'make.fold', boards: 'make.boards', waffle: 'make.waffle' };
export const HELP: Record<string, MsgKey> = { fold: 'make.foldHelp', boards: 'make.boardsHelp', waffle: 'make.waffleHelp' };
const ICON: Record<string, string> = { fold: 'fold', boards: 'finger', waffle: 'halflap' };

/**
 * A Make button pressed (the add bar's, or one of the workbench card's two ways, U5): the made model as it is, unless
 * the shapes changed since; then it is made again (U1, T2: the old model was shown).
 */
export function pressOutcome(id: OutcomeId) {
  const st = useStore.getState;
  if (st().design.outcome === id && !shapesChanged(st().design)) return (st().setSculpt({ stage: 'make' }), st().setView('3d'), st().select(null));
  outcomeUi(id)?.make?.();
}

export function MakeButtons() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const material = useStore((s) => s.design.material);
  const changed = useStore((s) => shapesChanged(s.design));
  const outcome = useStore((s) => s.design.outcome ?? null);
  const empty = useStore((s) => !s.design.sculpt?.order.length);
  // re-render when an outcome registers its code
  const [, bump] = useState(0);
  useEffect(() => onOutcomes(() => bump((n) => n + 1)), []);
  return (
    <>
      {PLANNED_OUTCOMES.map((id) => {
        const ready = !!outcomeUi(id)?.make;
        return (
          <button key={id} className="make-btn" disabled={empty || !ready} title={ready ? t(HELP[id]) : t('make.comingNext')} onClick={() => pressOutcome(id)} data-testid={`make-${id}`}>
            <Icon name={ICON[id]} />
            <span>{t(NAME[id])}</span>
            {/* the board it switches to, when the design's cannot make it (U1, T3); the press asks first */}
            {ready && id !== 'waffle' && !(outcome === id && !changed) && (
              <small className="switch-to" data-testid={`make-${id}-switch`}>
                {switchLabel(lang, id as 'fold' | 'boards', material)}
              </small>
            )}
          </button>
        );
      })}
    </>
  );
}
