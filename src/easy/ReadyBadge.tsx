// The Ready to cut badge and sheet meter (milestone 39; at every level, always, since ONE_FRAME_PLAN.md U10;
// EDITOR_CLARITY_PLAN.md §3 & §8.2): one green badge when nothing blocks cutting, Checking fit while catching up,
// stale-shape warnings, kerf-compensation blockers, or geometry blockers.
import { cutDesign } from '../templates/optimise';
import { useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { Issue } from '../model/validate';
import { navigateSculptStep } from '../ui/steps';
import { sheetUse } from './sheet';
import { useLayout } from '../ui/useLayout';
import { IssueRows } from './IssueRows';
import { setMode } from './mode';
import { useReady } from './ready';

/** For a problem with no fix: Quick build's *Fix it in Workshop*; Workshop has every tool, and Guided stays Guided. */
export function useNoFix(): ((i: Issue) => void) | undefined {
  const mode = useStore((s) => s.viewPrefs.mode ?? 'workshop');
  return mode === 'quick' ? () => setMode('workshop') : undefined;
}

export function ReadyBadge() {
  const t = useT();
  const { d, output, issues, blockers, kerfErrors, checking, ok, empty } = useReady();
  const [open, setOpen] = useState(false);
  // the sheets of what is cut (*Optimise*)
  const cut = useMemo(() => cutDesign(d), [d]);
  const laid = useLayout(cut);
  const use = useMemo(() => (!empty && issues && output !== 'stale' ? sheetUse(cut, laid) : null), [cut, laid, issues, empty, output]);
  const fallback = useNoFix();
  if (output === 'empty-shapes') return null;
  if (output === 'stale') {
    return (
      <div className="ready-wrap">
        <button
          className="ready-badge warn"
          aria-expanded={open}
          onClick={() => navigateSculptStep('cut')}
          data-testid="ready-badge"
          data-ok={false}
          data-stale="true"
          data-n={blockers.length + 1}
        >
          {t('ready.staleShort')}
        </button>
      </div>
    );
  }
  // a design that cannot be checked cannot be drawn either: the editor's recovery card says so (BUGFIX_PLAN B4)
  if (empty || !issues) return null;
  const totalBlockers = blockers.length + kerfErrors.length;
  const label = checking
    ? t('ready.checking')
    : ok
      ? t('ready.ok')
      : totalBlockers === 1
        ? t('ready.one')
        : t('ready.many', { n: totalBlockers });
  return (
    <div className="ready-wrap">
      <button
        className={`ready-badge ${checking ? 'checking' : ok ? 'ok' : 'warn'}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="ready-badge"
        data-ok={ok && !checking}
        data-checking={checking || undefined}
        data-n={totalBlockers}
      >
        {label}
      </button>
      {use && (
        <span className="sheet-meter" title={t('sheet.title')} data-testid="sheet-meter" data-sheets={use.sheets} data-pct={use.pct}>
          <svg viewBox={`0 0 ${use.W} ${use.H}`} width={30} height={(30 * use.H) / use.W} aria-hidden>
            <rect x={0} y={0} width={use.W} height={use.H} className="sheet" />
            {use.first.map((r, i) => (
              <rect key={i} x={r.x0} y={r.y0} width={r.x1 - r.x0} height={r.y1 - r.y0} className="piece" />
            ))}
          </svg>
          <span className="meter-text">{use.sheets === 1 ? t('sheet.one', { pct: use.pct }) : t('sheet.many', { n: use.sheets, pct: use.pct })}</span>
        </span>
      )}
      {open && (
        <div className="ready-pop card" role="dialog" aria-label={t('ready.title')} data-testid="ready-pop">
          <h4>{t('ready.title')}</h4>
          {checking && <p className="note">{t('ready.checking')}</p>}
          {!checking && ok && <p className="note">{t('ready.allGood')}</p>}
          {kerfErrors.length > 0 && (
            <ul className="issue-rows" data-testid="ready-kerf-errors">
              {kerfErrors.map((e, k) => (
                <li key={k} className="issue-row">
                  <span>{t('export.compError', { panel: d.panels[e.panelId ?? e.pieceKey]?.name ?? e.pieceKey })}</span>{' '}
                  <button
                    className="link"
                    onClick={() => {
                      const st = useStore.getState();
                      st.select({ kind: 'panel', id: e.panelId ?? e.pieceKey });
                      st.showParts([e.panelId ?? e.pieceKey], 'sheet');
                      setOpen(false);
                    }}
                    data-testid="ready-kerf-show"
                  >
                    {t('ready.show')}
                  </button>
                </li>
              ))}
              <li className="note">{t('ready.kerfNominalHint')}</li>
            </ul>
          )}
          <IssueRows d={d} issues={issues} prefix="ready" onShow={() => setOpen(false)} fallback={fallback} />
        </div>
      )}
    </div>
  );
}
