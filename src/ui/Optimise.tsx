// *Optimise* in the app (OPTIMISE_PLAN.md §7): the button that opens its result, the switch between the design's two
// dielines, and the small mark in 3D that the optimised one is in use. The result itself is OptimiseDialog (loaded when
// it is opened) and the optimised dieline's own flat view is views/OptimisedPlan.
import { useDeferredValue, useMemo } from 'react';
import type { Design } from '../model/types';
import { settledDesign } from '../easy/ready';
import { sheetUse } from '../easy/sheet';
import { shown, useFeature } from '../easy/features';
import { measure } from '../templates/dielines';
import { cutDesign, dielineFallback, optimise } from '../templates/optimise';
import { useStore, useT } from '../store/store';

type T = ReturnType<typeof useT>;

/** One dieline's flaps, parts and sheets, as the switch and the result say them. */
export function dielineSum(t: T, d: Design): string {
  const m = measure(d);
  return t('opt.sum', { glue: t('opt.glue', { n: m.glue }), pieces: t('opt.pieces', { n: m.pieces }), sheets: t('opt.sheets', { n: sheetUse(d).sheets }) });
}

const optimisable = (d: Design) => d.material.kind === 'card' || d.material.kind === 'corrugated';

/** Opens the result. Only for card and corrugated, and where the level offers it. */
export function OptimiseButton({ testId = 'optimise', className }: { testId?: string; className?: string }) {
  const t = useT();
  const on = shown(useFeature('optimise'));
  const can = useStore((s) => optimisable(s.design) && s.design.order.length > 0);
  if (!on || !can) return null;
  return (
    <button type="button" className={className} title={t('opt.help')} onClick={() => useStore.getState().set({ optimiseOpen: true })} data-testid={testId}>
      {t('opt.button')}
    </button>
  );
}

/**
 * *Original* · *Optimised*, with what each takes: what is chosen is what is cut. Shown at every level once the design has
 * an optimised dieline, so it can always be taken back.
 */
export function DielineSwitch({ testId = 'dieline-switch' }: { testId?: string }) {
  const t = useT();
  const d = useDeferredValue(useStore(settledDesign));
  const has = !!d.dieline;
  const sums = useMemo(() => {
    if (!has) return null;
    const o = optimise(d);
    return { original: dielineSum(t, d), optimised: o.ok ? dielineSum(t, o.design) : null, instead: o.ok && o.instead ? t(`opt.instead.${o.form}`, { why: t(o.instead) }) : null };
  }, [d, has, t]);
  if (!has || !sums) return null;
  const use = d.dieline!.use;
  const why = dielineFallback(d);
  const pick = (u: 'original' | 'optimised') => {
    const c = useStore.getState().design.dieline;
    if (c) useStore.getState().setDieline({ ...c, use: u });
  };
  return (
    <div className="dieline-switch" data-testid={testId} data-use={use} data-fallback={why ? 'true' : undefined}>
      <span className="seg" role="group" aria-label={t('opt.switch')}>
        {(['original', 'optimised'] as const).map((u) => (
          <button key={u} type="button" className={use === u ? 'on' : ''} aria-pressed={use === u} onClick={() => pick(u)} data-testid={`${testId}-${u}`}>
            <span>{t(`opt.${u}`)}</span>
            {sums[u] && <small>{sums[u]}</small>}
          </button>
        ))}
      </span>
      {!why && use === 'optimised' && sums.instead && (
        <p className="note" role="status" data-testid={`${testId}-instead`}>
          {sums.instead}
        </p>
      )}
      {why && (
        <p className="note warn-text" role="status" data-testid={`${testId}-why`}>
          {t('opt.fallback', { why: t(why) })}
        </p>
      )}
    </div>
  );
}

/** In 3D: the design looks as it is built, and this says that another dieline of it is cut. It opens the flat view. */
export function DielineMark() {
  const t = useT();
  const d = useDeferredValue(useStore(settledDesign));
  const chosen = d.dieline?.use === 'optimised';
  const why = useMemo(() => (chosen ? dielineFallback(d) : null), [d, chosen]);
  if (!chosen) return null;
  return (
    <button type="button" className={`dieline-mark${why ? ' warn' : ''}`} title={why ? t(why) : undefined} onClick={() => useStore.getState().setView('2d')} data-testid="dieline-mark" data-fallback={why ? 'true' : undefined}>
      {why ? t('opt.fallback', { why: t(why) }) : t('opt.inUse')}
    </button>
  );
}

/** Whether the flat view shows the optimised dieline (the design's own where that cannot be used). */
export function useOptimisedView(): boolean {
  const d = useStore((s) => s.design);
  return useMemo(() => cutDesign(d) !== d, [d]);
}
