// Quick build's Ready to cut badge and sheet meter (milestone 39): instead of
// the export check list, one green badge when nothing blocks cutting, or how
// many things to fix, each with one button that fixes it.
import { useDeferredValue, useMemo, useState } from 'react';
import { issueVars } from '../model/names';
import { issueSelection, useStore, useT } from '../store/store';
import { validate, type Issue } from '../model/validate';
import { sheetUse } from './sheet';
import { blocking, canFix, canKeySplit, keySplit } from './fix';
import { setMode } from './mode';

/**
 * `problemsOnly` (Workshop, milestone 138): shown only while something blocks cutting, so a too-tight bend is seen as it
 * happens and not first at *Download*; Workshop keeps its export check for the rest.
 */
export function ReadyBadge({ problemsOnly = false }: { problemsOnly?: boolean } = {}) {
  const t = useT();
  const live = useStore((s) => s.design);
  const d = useDeferredValue(live);
  const [open, setOpen] = useState(false);
  const issues = useMemo(() => (d.order.length ? validate(d) : []), [d]);
  const use = useMemo(() => (d.order.length ? sheetUse(d) : null), [d]);
  const blockers = issues.filter(blocking), notes = issues.filter((i) => !blocking(i));
  const ok = blockers.length === 0;
  const fix = (i: Issue) => useStore.getState().fix(i);
  const fixable = blockers.filter(canFix).length;
  const show = (i: Issue) => {
    useStore.getState().select(issueSelection(i));
    setOpen(false);
  };
  if (!d.order.length) return null;
  if (problemsOnly && ok) return null;
  return (
    <div className="ready-wrap">
      <button className={`ready-badge ${ok ? 'ok' : 'warn'}`} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="ready-badge" data-ok={ok} data-n={blockers.length}>
        {ok ? t('ready.ok') : blockers.length === 1 ? t('ready.one') : t('ready.many', { n: blockers.length })}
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
          {ok && <p className="note">{t('ready.allGood')}</p>}
          {fixable > 1 && (
            <p className="row">
              <button className="primary" onClick={() => useStore.getState().fixAll()} data-testid="ready-fix-all">
                {t('ready.fixAll', { n: fixable })}
              </button>
            </p>
          )}
          <ul>
            {blockers.map((i, k) => (
              <li key={k} data-testid="ready-issue" data-key={i.key}>
                <span dir="auto">{t(i.key, issueVars(d, i, t))}</span>
                <span className="row">
                  <button className="link" onClick={() => show(i)}>
                    {t('ready.show')}
                  </button>
                  {canKeySplit(d, i) && (
                    // milestone 184: a plywood board too big for its sheet, cut into pieces joined by puzzle keys
                    <button onClick={() => useStore.getState().apply((x) => void keySplit(x, i))} title={t('ready.keySplitHelp')} data-testid="ready-key-split">
                      {t('ready.keySplit')}
                    </button>
                  )}
                  {canFix(i) ? (
                    <button className="primary" onClick={() => fix(i)} data-testid="ready-fix">
                      {t('ready.fix')}
                    </button>
                  ) : problemsOnly ? null : (
                    <button onClick={() => (show(i), setMode('workshop'))} data-testid="ready-workshop">
                      {t('ready.noFix')}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {notes.length > 0 && (
            <>
              <h4>{t('ready.notes')}</h4>
              <ul className="notes">
                {notes.map((i, k) => (
                  <li key={k} className="note" dir="auto">
                    {t(i.key, issueVars(d, i, t))}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
