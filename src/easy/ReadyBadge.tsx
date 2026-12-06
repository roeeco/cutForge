// Quick build's Ready to cut badge and sheet meter (milestone 39): instead of
// the export check list, one green badge when nothing blocks cutting, or how
// many things to fix, each with one button that fixes it.
import { useDeferredValue, useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import { validateOrNull } from '../model/validate';
import { sheetUse } from './sheet';
import { blocking } from './fix';
import { IssueRows } from './IssueRows';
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
  const issues = useMemo(() => (d.order.length ? validateOrNull(d) : []), [d]);
  const use = useMemo(() => (d.order.length && issues ? sheetUse(d) : null), [d, issues]);
  const blockers = (issues ?? []).filter(blocking);
  const ok = blockers.length === 0;
  // a design that cannot be checked cannot be drawn either: the editor's recovery card says so (BUGFIX_PLAN B4)
  if (!d.order.length || !issues) return null;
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
          <IssueRows d={d} issues={issues} prefix="ready" onShow={() => setOpen(false)} fallback={problemsOnly ? undefined : () => setMode('workshop')} />
        </div>
      )}
    </div>
  );
}
