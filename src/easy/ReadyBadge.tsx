// The Ready to cut badge and sheet meter (milestone 39; at every level, always, since ONE_FRAME_PLAN.md U10): one green
// badge when nothing blocks cutting, or how many things to fix, each with one button that fixes it.
import { useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { Issue } from '../model/validate';
import { sheetUse } from './sheet';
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
  const { d, issues, blockers, ok, empty } = useReady();
  const [open, setOpen] = useState(false);
  const use = useMemo(() => (!empty && issues ? sheetUse(d) : null), [d, issues, empty]);
  const fallback = useNoFix();
  // a design that cannot be checked cannot be drawn either: the editor's recovery card says so (BUGFIX_PLAN B4)
  if (empty || !issues) return null;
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
          <IssueRows d={d} issues={issues} prefix="ready" onShow={() => setOpen(false)} fallback={fallback} />
        </div>
      )}
    </div>
  );
}
