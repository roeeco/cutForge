// *Optimise*'s result (OPTIMISE_PLAN.md §7): the design's own dieline and the optimised one, flat at one scale, and how
// the optimised one folds. *Use this dieline* only changes which of the two is cut; the design stays as it is.
import { Suspense, lazy, useMemo, useState } from 'react';
import type { Design, DielineChoice, DielineForm } from '../model/types';
import { prepareExport, type PreparedSheet } from '../export/prepare';
import { contourPathD } from '../export/svg';
import { LAYERS } from '../export/layers';
import { dielinesFor, optimise, type Optimised } from '../templates/optimise';
import { useEscape } from '../store/hooks';
import { useStore, useT } from '../store/store';
import { Segmented } from './NumField';
import { dielineSum } from './Optimise';

const Preview3D = lazy(() => import('../views/Preview3D').then((m) => ({ default: m.Preview3D })));

const GAP = 12;

/** The sheets a dieline takes, side by side, at a scale both dielines share. */
function Sheets({ sheets, w, h }: { sheets: PreparedSheet[]; w: number; h: number }) {
  const at = sheets.map((_, i) => sheets.slice(0, i).reduce((s, x) => s + x.w + GAP, 0));
  const px = w / 420;
  return (
    <svg className="opt-sheets" viewBox={`${-px} ${-px} ${w + 2 * px} ${h + 2 * px}`} preserveAspectRatio="xMidYMin meet" aria-hidden="true">
      {sheets.map((s, i) => (
        <g key={i} transform={`translate(${at[i]}, 0)`}>
          <rect width={s.w} height={s.h} className="opt-sheet" strokeWidth={px} />
          {s.contours.map((c, k) => (
            <path key={k} d={contourPathD(c.contour, s.h)} fill="none" stroke={LAYERS[c.op]?.hex ?? '#222'} strokeWidth={px * 1.2} />
          ))}
        </g>
      ))}
    </svg>
  );
}

const sheetsOf = (d: Design) => prepareExport(d, 'nominal').sheets;
const widthOf = (s: PreparedSheet[]) => s.reduce((w, x) => w + x.w, 0) + GAP * Math.max(0, s.length - 1);

export function OptimiseDialog() {
  const t = useT();
  const d = useStore((s) => s.design);
  const close = () => useStore.getState().set({ optimiseOpen: false });
  useEscape(close);
  const [bottom, setBottom] = useState<DielineChoice['bottom']>(d.dieline?.bottom);
  const [picked, setPicked] = useState<DielineForm | null>(d.dieline?.form ?? null);
  const all = useMemo(() => dielinesFor(d, bottom), [d, bottom]);
  // the form in use, or the best there is
  const o: Optimised = useMemo(() => all.find((x) => x.form === picked) ?? all.at(0) ?? optimise(d), [d, all, picked]);
  const strip = o.form === 'strip';
  const choice: DielineChoice = { form: o.form, ...(bottom && strip ? { bottom } : {}), use: 'optimised' };
  const pics = useMemo(() => {
    if (!o.ok) return null;
    const a = sheetsOf(d), b = sheetsOf(o.design);
    return { a, b, w: Math.max(widthOf(a), widthOf(b)), h: Math.max(...a.map((s) => s.h), ...b.map((s) => s.h)) };
  }, [d, o]);
  const offered = o.ok && o.better && pics;
  const loose = o.ok && Object.values(o.design.trays).some((x) => x.net?.open.length);
  const more = o.ok ? Math.round((100 * (o.next.board - o.now.board)) / Math.max(1, o.now.board)) : 0;
  const use = () => (useStore.getState().setDieline(choice), close());
  const keep = () => {
    const c = useStore.getState().design.dieline;
    if (c) useStore.getState().setDieline({ ...c, use: 'original' });
    close();
  };
  return (
    <div className="modal-back" onClick={close}>
      <div className={`modal opt-modal${offered ? '' : ' none'}`} role="dialog" aria-modal="true" aria-label={t('opt.button')} onClick={(e) => e.stopPropagation()} data-testid="optimise-dialog" data-ok={!!offered}>
        <h2>{offered ? t('opt.title') : t('opt.none')}</h2>
        {!offered && (
          <>
            <p data-testid="optimise-why">{t(o.ok ? 'opt.notBetter' : o.reason)}</p>
            <div className="modal-actions">
              <button className="primary" onClick={close} data-testid="optimise-close">
                {t('opt.close')}
              </button>
            </div>
          </>
        )}
        {offered && o.ok && (
          <>
            <div className="opt-pair">
              <figure data-testid="optimise-original">
                <figcaption>
                  <strong>{t('opt.original')}</strong>
                  <span>{dielineSum(t, d)}</span>
                </figcaption>
                <Sheets sheets={pics.a} w={pics.w} h={pics.h} />
              </figure>
              <figure className="best" data-testid="optimise-optimised">
                <figcaption>
                  <strong>{t('opt.optimised')}</strong>
                  <span>{dielineSum(t, o.design)}</span>
                </figcaption>
                <Sheets sheets={pics.b} w={pics.w} h={pics.h} />
              </figure>
            </div>
            <div className="opt-below">
              <figure className="opt-folded" data-testid="optimise-folded">
                <Suspense fallback={null}>
                  <Preview3D design={o.design} />
                </Suspense>
                <figcaption>{t('opt.folded')}</figcaption>
              </figure>
              <div className="opt-notes">
                {all.length > 1 && (
                  <Segmented
                    label={t('opt.form')}
                    value={o.form}
                    options={all.map((x) => ({ value: x.form, label: t(`opt.form.${x.form}`), testId: `optimise-form-${x.form}` }))}
                    onChange={setPicked}
                    testId="optimise-form"
                  />
                )}
                {strip && <Segmented
                  label={t('opt.bottom')}
                  value={bottom ?? 'slotted'}
                  options={(['slotted', 'snap'] as const).map((v) => ({ value: v, label: t(`opt.bottom.${v}`), testId: `optimise-bottom-${v}` }))}
                  onChange={(v) => setBottom(v === 'snap' ? 'snap' : undefined)}
                  testId="optimise-bottom"
                />}
                <ul data-testid="optimise-notes">
                  {strip && <li>{t(bottom === 'snap' ? 'opt.note.snap' : 'opt.note.tape')}</li>}
                  {loose && <li data-testid="optimise-loose">{t('opt.note.loose')}</li>}
                  {o.slotted > 0 && <li data-testid="optimise-slotted">{t('opt.note.slotted', { n: o.slotted })}</li>}
                  {o.changed > 0 && <li data-testid="optimise-changed">{t('opt.note.changed', { n: o.changed })}</li>}
                  {more > 0 && <li>{t('opt.note.board', { pct: more })}</li>}
                  {more < 0 && <li>{t('opt.note.lessBoard', { pct: -more })}</li>}
                  <li>{t('opt.note.stays')}</li>
                </ul>
              </div>
            </div>
            <div className="modal-actions">
              <button onClick={keep} data-testid="optimise-keep">
                {t('opt.keep')}
              </button>
              <button className="primary" onClick={use} data-testid="optimise-use">
                {t('opt.use')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
