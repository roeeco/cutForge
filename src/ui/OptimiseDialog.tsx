// *Optimise*'s result (OPTIMISE_PLAN.md §7): the design's own dieline and the optimised one, flat at one scale, and how
// the optimised one folds. *Use this dieline* only changes which of the two is cut; the design stays as it is.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type { Design, DielineChoice, DielineForm, Strength } from '../model/types';
import { prepareExport, type PreparedSheet } from '../export/prepare';
import { contourPathD } from '../export/svg';
import { LAYERS } from '../export/layers';
import { perSheet } from '../templates/perSheet';
import { dielineIn, dielinesFor, optimise, type Optimised } from '../templates/optimise';
import { fmtNum } from '../i18n';
import { LidOffer } from './LidOffer';
import { ProjectOptimise } from './ProjectOptimise';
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

/** How many of it one sheet holds, counted once the dialog is up. */
function PerSheet({ d }: { d: Design }) {
  const t = useT();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    setN(null);
    const id = window.setTimeout(() => setN(perSheet(d)), 80);
    return () => clearTimeout(id);
  }, [d]);
  return n ? <span data-testid="optimise-per-sheet"> · {t('opt.perSheet', { n })}</span> : null;
}

const sheetsOf = (d: Design) => prepareExport(d, 'nominal').sheets;
const widthOf = (s: PreparedSheet[]) => s.reduce((w, x) => w + x.w, 0) + GAP * Math.max(0, s.length - 1);

export function OptimiseDialog() {
  const t = useT();
  const d = useStore((s) => s.design);
  const close = () => useStore.getState().set({ optimiseOpen: false });
  useEscape(close);
  const stronger = useStore((s) => s.optimiseOpen === 'stronger');
  const [bottom, setBottom] = useState<DielineChoice['bottom']>(d.dieline?.bottom);
  const [strong, setStrong] = useState<Strength[]>(d.dieline?.strong ?? (stronger ? ['flaps', 'overlap'] : []));
  // *Stronger* starts from the dieline that is cut now
  const [picked, setPicked] = useState<DielineForm | null>(stronger && d.dieline?.use !== 'optimised' ? 'own' : d.dieline?.form ?? null);
  const all = useMemo(() => dielinesFor(d, bottom, strong), [d, bottom, strong]);
  // the form in use, or the best there is
  const o: Optimised = useMemo(() => all.find((x) => x.form === picked) ?? all.at(0) ?? optimise(d), [d, all, picked]);
  const strip = o.form === 'strip';
  // forms with fewer parts or flaps than the one picked, passed over: not offered again after an edit
  const over = o.ok ? all.filter((x) => x.next.pieces < o.next.pieces || (x.next.pieces === o.next.pieces && x.next.glue < o.next.glue)).map((x) => x.form) : [];
  const choice: DielineChoice = { form: o.form, ...(bottom && strip ? { bottom } : {}), ...(strong.length ? { strong } : {}), ...(over.length ? { over } : {}), use: 'optimised' };
  const pics = useMemo(() => {
    if (!o.ok) return null;
    const a = sheetsOf(d), b = sheetsOf(o.design);
    return { a, b, w: Math.max(widthOf(a), widthOf(b)), h: Math.max(...a.map((s) => s.h), ...b.map((s) => s.h)) };
  }, [d, o]);
  const offered = o.ok && o.better && pics;
  const flapBottom = o.ok && o.bottoms.size > 0;
  const more = o.ok ? Math.round((100 * (o.next.board - o.now.board)) / Math.max(1, o.now.board)) : 0;
  const use = () => (useStore.getState().setDieline(choice), close());
  const keep = () => {
    const c = useStore.getState().design.dieline;
    if (c) useStore.getState().setDieline({ ...c, use: 'original' });
    close();
  };
  return (
    <div className="modal-back" onClick={close}>
      <div className={`modal opt-modal${offered ? '' : ' none'}`} role="dialog" aria-modal="true" aria-label={t(stronger ? 'stronger.button' : 'opt.button')} onClick={(e) => e.stopPropagation()} data-testid="optimise-dialog" data-ok={!!offered}>
        <h2>{offered ? t(stronger ? 'stronger.title' : 'opt.title') : t('opt.none')}</h2>
        {!offered && (
          <>
            <p data-testid="optimise-why">{t(o.ok ? 'opt.notBetter' : o.reason)}</p>
            <LidOffer d={d} than={null} />
            <ProjectOptimise />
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
                  <span>{dielineSum(t, d)}<PerSheet d={d} /></span>
                </figcaption>
                <Sheets sheets={pics.a} w={pics.w} h={pics.h} />
              </figure>
              <figure className="best" data-testid="optimise-optimised">
                <figcaption>
                  <strong>{t('opt.optimised')}</strong>
                  <span>{dielineSum(t, o.design)}<PerSheet d={o.design} /></span>
                </figcaption>
                <Sheets sheets={pics.b} w={pics.w} h={pics.h} />
              </figure>
            </div>
            <div className="opt-below">
              <div>
              <figure className="opt-folded" data-testid="optimise-folded">
                <Suspense fallback={null}>
                  <Preview3D design={o.design} />
                </Suspense>
                <figcaption>{t('opt.folded')}</figcaption>
              </figure>
              <LidOffer d={d} than={o.next} />
              <ProjectOptimise />
              </div>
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
                {all.length > 1 && (
                  <ul className="opt-compare" data-testid="optimise-compare">
                    {all.map((x) => (
                      <li key={x.form}>
                        <strong>{t(`opt.form.${x.form}`)}</strong> <span>{dielineSum(t, x.design)}<PerSheet d={x.design} /></span>
                      </li>
                    ))}
                  </ul>
                )}
                {strip && flapBottom && <Segmented
                  label={t('opt.bottom')}
                  value={bottom ?? 'slotted'}
                  options={(['slotted', 'snap'] as const).map((v) => ({ value: v, label: t(`opt.bottom.${v}`), testId: `optimise-bottom-${v}` }))}
                  onChange={(v) => setBottom(v === 'snap' ? 'snap' : undefined)}
                  testId="optimise-bottom"
                />}
                <StrongerChoice d={d} o={o} bottom={bottom} strong={strong} onChange={setStrong} />
                <ul data-testid="optimise-notes">
                  {strip && flapBottom && <li>{t(bottom === 'snap' ? 'opt.note.snap' : 'opt.note.tape')}</li>}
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

/**
 * *Stronger* (§6): what it can add, each with its price in board, and how much more is glued. It says glued area, not
 * strength: that is only a stand-in until boxes have been loaded until they break.
 */
function StrongerChoice({ d, o, bottom, strong, onChange }: { d: Design; o: Extract<Optimised, { ok: true }>; bottom: DielineChoice['bottom']; strong: Strength[]; onChange: (s: Strength[]) => void }) {
  const t = useT();
  const ways: Strength[] = o.form === 'strip' && o.bottoms.size > 0 && bottom !== 'snap' ? ['flaps', 'overlap'] : ['flaps'];
  // each worked out by itself, after the dialog is up: null where there is no room for it
  const [price, setPrice] = useState<Partial<Record<Strength, number | null>>>({});
  const key = ways.join();
  useEffect(() => {
    setPrice({});
    let i = 0, timer = 0;
    const next = () => {
      const s = ways[i++];
      if (!s) return;
      const plain = o.form === 'own' ? null : dielineIn(d, o.form, bottom), x = dielineIn(d, o.form, bottom, [s]);
      const board = plain?.ok ? plain.next.board : o.now.board;
      setPrice((p) => ({ ...p, [s]: x.ok && x.strong.includes(s) ? (x.next.board - board) / 100 : null }));
      timer = window.setTimeout(next, 30);
    };
    timer = window.setTimeout(next, 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, o.form, bottom, key]);
  const more = o.strong.length ? o.glued.with / Math.max(1, o.glued.without) : 1;
  return (
    <fieldset className="opt-strong" data-testid="stronger">
      <legend>{t('stronger.button')}</legend>
      {ways.map((s) => {
        const on = strong.includes(s), cost = price[s];
        // the design's own dieline is only another one by what is added to it
        const fixed = on && o.form === 'own';
        return (
          <label key={s} className="check">
            <input
              type="checkbox"
              checked={on && cost !== null}
              disabled={fixed || cost === null}
              onChange={(e) => onChange(e.target.checked ? (['flaps', 'overlap'] as const).filter((x) => x === s || strong.includes(x)) : strong.filter((x) => x !== s))}
              data-testid={`stronger-${s}`}
            />{' '}
            {t(`stronger.${s}`)}
            {cost !== undefined && <span className="muted"> {cost === null ? t('stronger.noRoom') : t('stronger.price', { n: fmtNum(Math.max(0, cost), 0) })}</span>}
          </label>
        );
      })}
      {more >= 1.05 && (
        <p className="note" data-testid="stronger-area">
          {t('stronger.area', { x: fmtNum(more, 1) })}
        </p>
      )}
    </fieldset>
  );
}
