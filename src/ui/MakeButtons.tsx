// A shapes design's ways to make it (milestone 120; SHAPES_TO_DIELINES_PLAN.md decision 0): *Fold it*, *Build from
// boards* and *Slice it*. Loaded with the shell, so it never imports the kernel.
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
 * A Make choice pressed: reuses the made model unless shapes changed since OR lid intent changed.
 */
export function pressOutcome(id: OutcomeId, opts?: { withLid?: boolean }) {
  const st = useStore.getState;
  const d = st().design;
  const hadLid = !!d.make?.lid;
  const wantLid = !!opts?.withLid;
  const lidMatches = id === 'waffle' || opts?.withLid === undefined || hadLid === wantLid;
  if (d.outcome === id && !shapesChanged(d) && lidMatches) {
    const pendingDest = st().sculpt.pendingDestination ?? null;
    st().setSculpt({ stage: 'make', makeChooserOpen: false, pendingDestination: null, returnSelection: null });
    if (pendingDest === 'cut') {
      st().select(null);
      st().setStep('cut');
      return;
    }
    if (pendingDest === 'export') {
      st().select(null);
      st().setStep('cut');
      st().set({ exportOpen: true });
      return;
    }
    st().setView('3d');
    st().select(null);
    return;
  }
  if (opts?.withLid && id !== 'waffle' && outcomeUi(id)?.makeLid) {
    outcomeUi(id)?.makeLid?.();
    return;
  }
  if (opts?.withLid === false && id !== 'waffle' && hadLid) {
    outcomeUi(id)?.make?.({ lid: undefined });
    return;
  }
  outcomeUi(id)?.make?.();
}

export function MakeButtons() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const material = useStore((s) => s.design.material);
  const changed = useStore((s) => shapesChanged(s.design));
  const outcome = useStore((s) => s.design.outcome ?? null);
  const empty = useStore((s) => !s.design.sculpt?.order.length);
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
            {ready && id !== 'waffle' && !(outcome === id && !changed) && (
              <small className="switch-to" data-testid={`make-${id}-switch`}>
                {switchLabel(lang, id as 'fold' | 'boards', material).replace(/^ · /, '')}
              </small>
            )}
          </button>
        );
      })}
    </>
  );
}
