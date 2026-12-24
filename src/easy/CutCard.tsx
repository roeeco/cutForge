// The Cut step's card (ONE_FRAME_PLAN.md U10; milestone 5 of WORKSHOP_UX_PLAN.md; EDITOR_CLARITY_PLAN.md §3 & §8.2):
// says first whether the design is ready to cut, stale after shape edits, unmade/empty, or blocked by kerf compensation.
import { useMemo } from 'react';
import { useStore, useT } from '../store/store';
import { backFoldCount, backFoldOf } from '../model/pieces';
import { navigateSculptStep } from '../ui/steps';
import { pressOutcome } from '../ui/MakeButtons';
import { Segmented } from '../ui/NumField';
import { OptimiseButton } from '../ui/Optimise';
import { cutDesign } from '../templates/optimise';
import { IssueRows } from './IssueRows';
import { useNoFix } from './ReadyBadge';
import { useReady } from './ready';
import { shown, useFeature } from './features';

export function CutCard() {
  const t = useT();
  const { d, output, issues, blockers, kerfErrors, checking, ok, empty } = useReady();
  const fallback = useNoFix();
  const on = shown(useFeature('cut.card'));
  if (!on) return null;
  if (output === 'empty-shapes') {
    return (
      <section className="cut-card" data-testid="cut-card" data-ok={false} data-n={0}>
        <p className="kicker">{t('step.cut')}</p>
        <h3>{t('ready.emptyShapes')}</h3>
        <button className="primary cut-go" onClick={() => navigateSculptStep('shape')} data-testid="cut-add-shape">
          {t('add.shape')}
        </button>
      </section>
    );
  }
  if (output === 'stale') {
    const prev = d.outcome;
    return (
      <section className="cut-card" data-testid="cut-card" data-ok={false} data-stale="true" data-n={blockers.length + 1}>
        <p className="kicker">{t('step.cut')}</p>
        <h3 className="cut-warn">{t('ready.stale')}</h3>
        <div className="cut-stale-actions">
          {prev && (
            <button
              className="primary cut-go"
              onClick={() => {
                useStore.getState().setSculpt({ pendingDestination: 'cut' });
                pressOutcome(prev, { withLid: !!d.make?.lid });
              }}
              data-testid="cut-update-prev"
            >
              {t('make.update')}
            </button>
          )}
          <button className="cut-go" onClick={() => navigateSculptStep('cut')} data-testid="cut-choose-method">
            {t('ready.chooseMethod')}
          </button>
          <button className="ghost" onClick={() => navigateSculptStep('shape')} data-testid="cut-back-shape">
            {t('make.chooserBack')}
          </button>
        </div>
      </section>
    );
  }
  if (empty || !issues) return null;
  const totalBlockers = blockers.length + kerfErrors.length;
  return (
    <section className="cut-card" data-testid="cut-card" data-ok={ok && !checking} data-checking={checking || undefined} data-n={totalBlockers}>
      <p className="kicker">{t('step.cut')}</p>
      <h3 className={checking ? 'note' : ok ? 'cut-ok' : 'cut-warn'}>
        {checking ? t('ready.checking') : ok ? t('ready.ok') : totalBlockers === 1 ? t('ready.one') : t('ready.many', { n: totalBlockers })}
      </h3>
      {!checking && ok && <p className="note">{t('cut.okLine')}</p>}
      {kerfErrors.length > 0 && (
        <ul className="issue-rows" data-testid="cut-kerf-errors">
          {kerfErrors.map((e, k) => (
            <li key={k} className="issue-row">
              <span>{t('export.compError', { panel: d.panels[e.panelId ?? e.pieceKey]?.name ?? e.pieceKey })}</span>{' '}
              <button
                className="link"
                onClick={() => {
                  const st = useStore.getState();
                  st.select({ kind: 'panel', id: e.panelId ?? e.pieceKey });
                  st.showParts([e.panelId ?? e.pieceKey], 'sheet');
                }}
                data-testid="cut-kerf-show"
              >
                {t('ready.show')}
              </button>
            </li>
          ))}
          <li className="note">{t('ready.kerfNominalHint')}</li>
        </ul>
      )}
      <IssueRows d={d} issues={issues} prefix="cut" fallback={fallback} />
      <CutDieline />
      <BackFoldChoice />
      <button
        className={ok && !checking ? 'primary cut-go' : 'cut-go'}
        onClick={() => navigateSculptStep('export')}
        data-testid="cut-download"
      >
        {t('top.download')}
      </button>
    </section>
  );
}

/** Which dieline is cut, once there are two, and the button that finds a better one (*Optimise*). The switch is over the sheet. */
function CutDieline() {
  const t = useT();
  const d = useStore((s) => s.design);
  const used = useMemo(() => (cutDesign(d) === d ? 'original' : 'optimised'), [d]);
  return (
    <div className="cut-dieline">
      {d.dieline && (
        <p className="note" data-testid="cut-dieline" data-use={used}>
          {t(`opt.cuts.${used}`)}
        </p>
      )}
      <OptimiseButton testId="cut-optimise" />
    </div>
  );
}

/** Crease (the default) or perforate the folds that bend away from the scored face; only where the design has some. */
function BackFoldChoice() {
  const t = useT();
  const d = useStore((s) => s.design);
  const n = useMemo(() => backFoldCount(cutDesign(d)), [d]);
  if (!n) return null;
  const value = backFoldOf(d);
  return (
    <div className="cut-backfold" data-testid="cut-backfold" data-n={n}>
      <Segmented
        label={t('cut.backFold')}
        value={value}
        options={(['score', 'perf'] as const).map((o) => ({ value: o, label: t(`cut.backFold.${o}`), testId: `cut-backfold-${o}` }))}
        onChange={(o) => useStore.getState().apply((x) => void (x.backFold = o))}
      />
      <p className="note">{t('cut.backFold.help')}</p>
    </div>
  );
}
