// Live solid statistics bar for Build-from-shapes (volume, surface area, mass,
// bounding box), with selection/total switching, Predict-then-Verify stat
// masking for math missions, and fabrication facts once made.
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { selectedShapeIds, useStore, useT } from '../../store/store';
import { fmtNum } from '../../i18n';
import { isSculpture } from '../ops';
import { kernelNow, onKernel } from '../kernel';
import { computeSculptStats } from '../stats';
import { maskedStatsFor } from '../missionDefs';
import { yieldReport } from '../../model/split';
import { useLayout } from '../../ui/useLayout';
import { Icon } from '../../ui/icons';

export function SolidStatsBar() {
  const t = useT();
  const live = useStore((s) => s.design);
  const d = useDeferredValue(live);
  const sel = useStore((s) => s.selection);
  const view = useStore((s) => s.view);
  const stage = useStore((s) => s.sculpt.stage);
  const needsMaterial = useStore((s) => s.needsMaterial);
  const [ready, setReady] = useState(() => !!kernelNow());
  const [scopeMode, setScopeMode] = useState<'sel' | 'total'>('sel');

  useEffect(() => {
    if (ready) return;
    return onKernel(() => setReady(true));
  }, [ready]);

  const selIds = useMemo(() => selectedShapeIds(sel), [sel]);
  const stats = useMemo(() => {
    const k = ready ? kernelNow() : null;
    if (!k || !isSculpture(d)) return null;
    try {
      return computeSculptStats(k, d, selIds);
    } catch {
      return null;
    }
  }, [ready, d, selIds]);

  const laid = useLayout(d);
  const fab = useMemo(() => {
    if (!d.order.length || (stage !== 'make' && view !== '2d' && view !== 'solo')) return null;
    try {
      return yieldReport(d, laid);
    } catch {
      return null;
    }
  }, [d, laid, stage, view]);

  if (!isSculpture(live) || view === 'sketch' || needsMaterial) return null;
  if (!stats || (!stats.total && !stats.selection)) return null;

  const hasSel = !!stats.selection && selIds.length > 0;
  const active = hasSel && scopeMode === 'sel' ? stats.selection! : stats.total;
  if (!active) return null;

  const masked = maskedStatsFor(live);
  const maskVol = masked.has('volume');
  const maskArea = masked.has('surfaceArea');
  const maskMass = masked.has('mass');

  const metric = (
    key: string,
    label: string,
    value: string,
    unit: string,
    isMasked: boolean,
    testId: string,
  ) => (
    <span
      key={key}
      className={`ssb-item${isMasked ? ' is-masked' : ''}`}
      title={isMasked ? t('stats.maskedHelp') : label}
      data-testid={testId}
      data-masked={isMasked || undefined}
    >
      <span className="ssb-lbl">{label}</span>
      <span className="ssb-val" dir="ltr">
        {isMasked && <Icon name="padlock" size={11} />}
        {isMasked ? '?' : value}
        <span className="ssb-unit">{unit}</span>
      </span>
    </span>
  );

  return (
    <div className="solid-stats-bar" role="status" aria-label={t('stats.title')} data-testid="solid-stats-bar">
      {hasSel && stats.total && (
        <div className="ssb-scope" role="group" aria-label={t('stats.scope')}>
          <button
            type="button"
            className={scopeMode === 'sel' ? 'on' : ''}
            aria-pressed={scopeMode === 'sel'}
            onClick={() => setScopeMode('sel')}
            data-testid="stats-scope-sel"
          >
            {t('stats.selection')}
          </button>
          <button
            type="button"
            className={scopeMode === 'total' ? 'on' : ''}
            aria-pressed={scopeMode === 'total'}
            onClick={() => setScopeMode('total')}
            data-testid="stats-scope-total"
          >
            {t('stats.total')}
          </button>
        </div>
      )}
      {metric('vol', t('stats.volume'), fmtNum(active.volumeCm3, 1), t('unit.cm3'), maskVol, 'stats-volume')}
      {metric('area', t('stats.area'), fmtNum(active.surfaceAreaCm2, 1), t('unit.cm2'), maskArea, 'stats-area')}
      {metric('mass', t('stats.mass'), fmtNum(active.massG, 1), t('unit.g'), maskMass, 'stats-mass')}
      <span className="ssb-item" title={t('stats.bbox')} data-testid="stats-bbox">
        <span className="ssb-lbl">{t('stats.bbox')}</span>
        <span className="ssb-val" dir="ltr">
          {fmtNum(active.bbox.w, 1)} × {fmtNum(active.bbox.d, 1)} × {fmtNum(active.bbox.h, 1)}
          <span className="ssb-unit">{t('unit.mm')}</span>
        </span>
      </span>
      {fab && (
        <>
          <span className="ssb-sep" aria-hidden />
          <span className="ssb-item ssb-fab" title={t('facts.pieces')} data-testid="stats-fab">
            <span className="ssb-val" dir="ltr">
              {t('stats.fabSummary', {
                p: fab.pieces,
                s: fab.sheets,
                pct: fab.pct,
                cut: fmtNum(fab.cut / 1000, 1),
              })}
            </span>
          </span>
        </>
      )}
    </div>
  );
}
