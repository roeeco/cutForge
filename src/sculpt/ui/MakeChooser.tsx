// Whole-model Make chooser inside the right card (EDITOR_CLARITY_PLAN.md §4).
// Keeps active shape selection in memory while letting the learner inspect and compare Fold it, Build from boards, and Slice it.
import { useEffect, useState } from 'react';
import { useStore, useT } from '../../store/store';
import { PLANNED_OUTCOMES, outcomeUi, type OutcomeId } from '../outcomes';
import { shapesChanged } from '../../make/can';
import { switchLabel } from '../../make/ask';
import { HELP, NAME, pressOutcome } from '../../ui/MakeButtons';
import { ChoiceCard } from '../../ui/Section';
import { Icon } from '../../ui/icons';
import type { MsgKey } from '../../i18n';
import { useOutcomePreviews } from './useOutcomePreviews';

const FALLBACK_ICON: Record<OutcomeId, string> = { fold: 'fold', boards: 'finger', waffle: 'halflap' };

export function MakeChooser() {
  const t = useT();
  const d = useStore((s) => s.design);
  const lang = useStore((s) => s.lang);
  const previews = useOutcomePreviews(d);
  const [withLid, setWithLid] = useState(() => !!d.make?.lid);
  useEffect(() => {
    setWithLid(!!d.make?.lid);
  }, [d.make?.lid]);
  const hasLidCapableOutcome = PLANNED_OUTCOMES.some((id) => id !== 'waffle' && previews[id].ready);
  const count = d.sculpt?.order.length ?? 0;
  const changed = shapesChanged(d);
  const prevOutcome = d.outcome ?? null;
  const close = () => {
    const st = useStore.getState();
    const ret = st.sculpt.returnSelection;
    st.setSculpt({ makeChooserOpen: false, pendingDestination: null, returnSelection: null });
    if (ret !== undefined && ret !== null) st.select(ret);
  };
  const pick = (id: OutcomeId) => pressOutcome(id, { withLid: id === 'waffle' ? undefined : withLid });

  return (
    <section className="make-chooser" data-testid="make-chooser">
      <div className="chooser-head">
        <button type="button" className="ghost chooser-back" onClick={close} data-testid="make-chooser-back">
          <Icon name="back" size={16} />
          <span>{t('make.chooserBack')}</span>
        </button>
        <div className="chooser-titles">
          <h3>{t('make.chooserTitle')}</h3>
          <p className="note" data-testid="make-chooser-scope">
            {t('make.chooserScope', { n: count })}
          </p>
        </div>
      </div>

      {prevOutcome && changed && (
        <div className="issues" role="status" data-testid="make-stale-note">
          <p>{t('ready.stale')}</p>
          {outcomeUi(prevOutcome)?.make && (
            <button
              type="button"
              className="primary full chooser-update"
              onClick={() => pick(prevOutcome)}
              data-testid="make-update-prev"
            >
              {t('make.updatePrev', { method: t(NAME[prevOutcome]) })}
            </button>
          )}
        </div>
      )}

      <div className="subsection choice-cards make-outcomes" data-testid="make-outcomes">
        {PLANNED_OUTCOMES.map((id: OutcomeId) => {
          const { ready, preview: p } = previews[id];
          const switchText =
            ready && id !== 'waffle' && !(prevOutcome === id && !changed)
              ? switchLabel(lang, id as 'fold' | 'boards', d.material).replace(/^ · /, '')
              : '';
          const line =
            p === undefined
              ? t('make.outcomeWorking')
              : p === null
                ? t('make.outcomeNot')
                : t(id === 'fold' ? 'make.outcomeFold' : id === 'waffle' ? 'make.outcomeWaffle' : 'make.outcomeBoards', {
                    n: p.n,
                    material: t(`make.kind.${p.material.kind}` as MsgKey),
                  });
          const media = p?.picture ? <img src={p.picture} alt="" draggable={false} /> : <Icon name={FALLBACK_ICON[id]} size={24} />;
          return (
            <ChoiceCard
              key={id}
              media={media}
              title={t(NAME[id])}
              caption={<span data-testid={`make-outcome-line-${id}`}>{line}</span>}
              badge={switchText ? <span data-testid={`make-${id}-switch`}>{switchText}</span> : undefined}
              active={prevOutcome === id && !changed}
              disabled={!count || !ready}
              why={ready ? t(HELP[id]) : t('make.comingNext')}
              onClick={() => pick(id)}
              testId={`make-${id}`}
            />
          );
        })}
      </div>

      {hasLidCapableOutcome && (
        <label className="check make-with-lid">
          <input
            type="checkbox"
            checked={withLid}
            onChange={(e) => setWithLid(e.target.checked)}
            data-testid="make-with-lid-check"
          />
          <span>{t('make.withLid')}</span>
        </label>
      )}
    </section>
  );
}
