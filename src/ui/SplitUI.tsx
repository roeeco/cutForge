// Splitting and nesting in the interface (milestone 69, PACKAGING_PLAN.md §9):
// a fold's Keep whole / Cut here, the cut plan's yield report with Use less
// board, and the design's split setting.
import { useDeferredValue, useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import { Segmented } from './NumField';
import { canCut, planSaveMaterial, splitMode, yieldReport, type SavePlan } from '../model/split';
import { useLayout } from './useLayout';
import { applySavePlan, setFoldCut, solve } from '../model/ops';
import type { Connection, Design } from '../model/types';
import { fmtNum } from '../i18n';
import { shown, useFeature } from '../easy/features';
import { LeftoversButton } from './Leftovers';
import { useFill } from './useFill';
import { filled, filledPlaces, setsOf, type FillPlan } from '../model/fill';
import { copiesOf } from '../model/layout';

/** A fold's cut choice: let the app decide, keep the net whole here, or cut it here. */
export function CutChoice({ c }: { c: Connection }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const f = shown(useFeature('split'));
  if (!f || !canCut(d, c)) return null;
  const v = c.cut ?? 'auto';
  return (
    <div className="cut-choice" data-testid="cut-choice">
      <Segmented
        label={t('split.fold')}
        value={v}
        options={[
          { value: 'auto', label: t('split.auto'), title: t('split.autoHelp'), testId: 'cut-auto' },
          { value: 'keep', label: t('split.keep'), testId: 'cut-keep' },
          { value: 'cut', label: t('split.cut'), testId: 'cut-cut' },
        ]}
        onChange={(x) => apply((dd) => setFoldCut(dd, c.id, x as 'auto' | 'cut' | 'keep'))}
      />
      {c.split && (
        <p className="note" data-testid="cut-note">
          {t(c.autoCut && !c.cut ? 'split.cutToFit' : 'split.cutHere', { joint: t(`conn.${c.kind}`) })}
        </p>
      )}
    </div>
  );
}

type T = ReturnType<typeof useT>;
/** The leftovers and whole sheets a layout takes, in words. */
function sheetsTaken(t: T, y: { sheets: number; leftovers: number }): string {
  return y.leftovers ? [t('yield.leftovers', { n: y.leftovers }), ...(y.sheets ? [sheetsText(t, y.sheets)] : [])].join(' + ') : sheetsText(t, y.sheets);
}
const sheetsText = (t: T, n: number) => (n === 0 ? t('yield.sheet0') : n === 1 ? t('yield.sheet1') : t('yield.sheets', { n }));

/** *Fill the sheet*'s answer: how many copies more, on the sheets the design takes already (NESTING_PLAN.md N4). */
function FillAnswer({ d, plan, close }: { d: Design; plan: FillPlan; close: () => void }) {
  const t = useT();
  const one = plan.pieces === 1, more = plan.sets - plan.now;
  const y = useMemo(() => {
    if (!more) return yieldReport(d);
    const after = filled(d, plan.sets);
    return yieldReport(after, { copies: copiesOf(after), placements: plan.placements, ready: true });
  }, [d, plan, more]);
  const vars = { more, n: plan.sets, now: plan.now, pieces: plan.pieces, sheets: sheetsTaken(t, y), pct: y.pct };
  return (
    <>
      <p data-testid="fill-text" data-sets={plan.sets}>
        {t(more ? (one ? 'fill.copies' : 'fill.sets') : one ? 'fill.fullCopy' : 'fill.fullSet', vars)}
        {plan.marks && ` ${t('fill.marks')}`}
      </p>
      <span className="row">
        {more > 0 && (
          <button
            className="primary"
            onClick={() => {
              const q = setsOf(d, plan.sets), places = filledPlaces(d, plan);
              useStore.getState().apply((x) => {
                for (const [id, quantity] of Object.entries(q)) x.pieces[id] = { ...x.pieces[id], quantity };
                if (places) x.placements = places;
              });
              close();
            }}
            data-testid="fill-apply"
          >
            {t('less.apply')}
          </button>
        )}
        <button onClick={close} data-testid="fill-close">
          {t(more ? 'less.leave' : 'yield.close')}
        </button>
      </span>
    </>
  );
}

/** The cut plan's yield report (§9.3), with *Use less board* and *Fill the sheet*. */
export function YieldBar() {
  const t = useT();
  const live = useStore((s) => s.design);
  const d = useDeferredValue(live);
  const laid = useLayout(d);
  const y = useMemo(() => (d.order.length ? yieldReport(d, laid) : null), [d, laid]);
  // the answer belongs to the design it was asked of
  const [less, setLess] = useState<{ d: Design; plan: SavePlan | null } | null>(null);
  const fYield = shown(useFeature('yield')), fLess = shown(useFeature('saveBoard')), fLeft = shown(useFeature('leftovers')), fFill = shown(useFeature('fillSheet'));
  const { fill, look, close: closeFill } = useFill();
  const [leftOpen, setLeftOpen] = useState(false);
  if (!y) return null;
  const glueText = (n: number) => (n === 1 ? t('less.glue1') : t('less.glue', { n }));
  const plan = less?.plan;
  return (
    <div className="yield-bar" dir="auto" data-testid="yield" data-sheets={y.sheets} data-pieces={y.pieces} data-ready={laid.ready}>
      {fYield && (
        <span className="yield-text" title={t('yield.title')}>
          {t('yield.line', { sheets: sheetsTaken(t, y), pct: y.pct, cut: fmtNum(y.cut / 1000, 1), pieces: y.pieces === 1 ? t('yield.piece1') : t('yield.pieces', { n: y.pieces }), glue: y.glue === 1 ? t('yield.glue1') : t('yield.glues', { n: y.glue }) })}
        </span>
      )}
      {/* the pieces are nested already; what is left to save is cutting along other folds, which changes the design */}
      {fLess && splitMode(d) !== 'never' && (
        <button
          onClick={() => {
            const now = useStore.getState().design;
            setLeftOpen(false);
            closeFill();
            setLess({ d: now, plan: planSaveMaterial(now, solve) });
          }}
          title={t('less.help')}
          data-testid="use-less"
        >
          {t('less.button')}
        </button>
      )}
      {fFill && (
        <button
          onClick={() => {
            setLeftOpen(false);
            setLess(null);
            look();
          }}
          title={t('fill.help')}
          data-testid="yield-fill"
        >
          {t('fill.button', { n: y.sheets + y.leftovers })}
        </button>
      )}
      {fLeft && <LeftoversButton open={leftOpen} setOpen={(v) => (setLeftOpen(v), v && (setLess(null), closeFill()))} />}
      {fill.state !== 'none' && (
        <div className="save-pop card" role="dialog" aria-label={t('fill.button', { n: y.sheets + y.leftovers })} aria-busy={fill.state === 'looking'} data-testid="fill-pop">
          {fill.state === 'looking' ? (
            <>
              <p data-testid="fill-looking">{t('fill.looking')}</p>
              <span className="row">
                <button onClick={closeFill} data-testid="fill-stop">
                  {t('fill.stop')}
                </button>
              </span>
            </>
          ) : (
            <FillAnswer d={live} plan={fill.plan} close={closeFill} />
          )}
        </div>
      )}
      {less && less.d === live && (
        <div className="save-pop card" role="dialog" aria-label={t('less.button')} data-testid="less-pop">
          <p data-testid="less-text">
            {plan
              ? `${
                  plan.after.sheets < plan.before.sheets
                    ? t('less.canSheets', { now: sheetsText(t, plan.before.sheets), can: sheetsText(t, plan.after.sheets), glue: glueText(plan.after.glue - plan.before.glue) })
                    : t('less.canArea', { now: sheetsText(t, plan.before.sheets), pct: Math.round((100 * (plan.before.area - plan.after.area)) / plan.before.area), glue: glueText(plan.after.glue - plan.before.glue) })
                } ${t('less.pieces', { a: plan.after.pieces, b: plan.before.pieces })}`
              : t('less.least')}
          </p>
          <span className="row">
            {plan && (
              <button
                className="primary"
                onClick={() => {
                  useStore.getState().apply((x) => applySavePlan(x, plan.cuts));
                  setLess(null);
                }}
                data-testid="less-apply"
              >
                {t('less.apply')}
              </button>
            )}
            <button onClick={() => setLess(null)} data-testid="less-close">
              {t(plan ? 'less.leave' : 'yield.close')}
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

/** The design's split setting, in *Material & sheet*. */
export function SplitSetting() {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  if (!shown(useFeature('split'))) return null;
  return (
    <Segmented
      label={t('split.mode')}
      value={splitMode(d)}
      options={[
        { value: 'must', label: t('split.must'), title: t('split.mustHelp'), testId: 'split-must' },
        { value: 'save', label: t('split.save'), title: t('split.saveHelp'), testId: 'split-save' },
        { value: 'never', label: t('split.never'), testId: 'split-never' },
      ]}
      onChange={(v) => apply((x) => void (v === 'must' ? delete x.split : (x.split = v as 'save' | 'never')))}
      testId="split-mode"
    />
  );
}
