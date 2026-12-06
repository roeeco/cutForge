// The Cut step's card (ONE_FRAME_PLAN.md U10; milestone 5 of WORKSHOP_UX_PLAN.md): with nothing selected on the Cut
// plan, the card says first whether the design is ready to cut. Each problem is named by its parts, with *Show* and its
// one-click fix where there is one (the badge's rows), then Download. The design's settings follow, as on the 3D view.
import { useStore, useT } from '../store/store';
import { IssueRows } from './IssueRows';
import { useNoFix } from './ReadyBadge';
import { useReady } from './ready';
import { shown, useFeature } from './features';

export function CutCard() {
  const t = useT();
  const { d, issues, blockers, ok, empty } = useReady();
  const fallback = useNoFix();
  const on = shown(useFeature('cut.card'));
  if (!on || empty || !issues) return null;
  return (
    <section className="cut-card" data-testid="cut-card" data-ok={ok} data-n={blockers.length}>
      <p className="kicker">{t('step.cut')}</p>
      <h3 className={ok ? 'cut-ok' : 'cut-warn'}>{ok ? t('ready.ok') : blockers.length === 1 ? t('ready.one') : t('ready.many', { n: blockers.length })}</h3>
      {ok && <p className="note">{t('cut.okLine')}</p>}
      <IssueRows d={d} issues={issues} prefix="cut" fallback={fallback} />
      <button className={ok ? 'primary cut-go' : 'cut-go'} onClick={() => useStore.getState().set({ exportOpen: true })} data-testid="cut-download">
        {t('top.download')}
      </button>
    </section>
  );
}
