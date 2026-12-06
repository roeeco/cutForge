// Known packaging styles that fit (PACXIO_PORT_PLAN.md §4, Part B): on the box's card, once the design has been still
// for a moment, the styles that keep its inside sizes, its opening and what it is good for, and do something better,
// are built a few at a time in the background; a badge says how many, and opens them: a picture, what each does
// better and what it costs more, what would not come along, and *Use this style* (one undo step).
import { useEffect, useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { buildStyle, candidateStyles, leftBehind, measure, offer, ownVariant, readBox, replaceWith, swapForDieline, type Advantage, type Built, type Candidate, type Drawback } from '../templates/dielines';
import { mainTray } from '../templates/structures/box';
import { styleCode, styleName } from '../templates/styles';
import { variantPicture } from './TemplateUI';
import { panelLabel } from '../model/names';
import type { MsgKey } from '../i18n';

/** How long the design is still before the styles are built, and how long one step of building may take (ms). */
const DELAY = 600, STEP = 40;
/** How many are shown before *Show all*. */
const SHOWN = 3;

/** The offer for a design: null until it has been worked out (the last one is kept, stale, while the next is). */
function useOffer(d: Design): { list: Candidate[]; fresh: boolean } | null {
  const [res, setRes] = useState<{ d: Design; list: Candidate[] } | null>(null);
  useEffect(() => {
    let stop = false;
    let timer = setTimeout(() => {
      const box = readBox(d);
      if (!box) return setRes({ d, list: [] });
      const cur = measure(d);
      const own = ownVariant(d);
      const styles = candidateStyles(box.material);
      const xs: (Built | null)[] = [];
      let i = 0;
      const step = () => {
        if (stop) return;
        const t0 = performance.now();
        while (i < styles.length && performance.now() - t0 < STEP) xs.push(buildStyle(styles[i++], box));
        if (i < styles.length) timer = setTimeout(step, 0);
        else setRes({ d, list: offer(box, cur, own, xs) });
      };
      step();
    }, DELAY);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [d]);
  return res ? { list: res.list, fresh: res.d === d } : null;
}

/** The design a style was just used for, and its name (its note shows until the next edit). */
let used: { design: Design; style: MsgKey } | null = null;

export function DielineOffer({ trayId, title }: { trayId: string; title: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const res = useOffer(d);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const list = res?.list ?? [];
  const shown = all ? list : list.slice(0, SHOWN);
  // what each shown style would leave behind, worked out when the list is open
  const left = useMemo(() => (open && res?.fresh ? (all ? res.list : res.list.slice(0, SHOWN)).map((c) => leftBehind(d, c.style.structure, c.params)) : []), [open, all, res, d]);
  const note = used && used.design === d ? used.style : null;
  const swap = (c: Candidate) => {
    const st = useStore.getState();
    const r = swapForDieline(st.design, c.style.structure, c.params);
    if (!r) return;
    st.apply((x) => replaceWith(x as Design, r.design));
    const now = useStore.getState().design;
    used = { design: now, style: styleName(c.style) };
    const nt = mainTray(now);
    if (nt) useStore.getState().select({ kind: 'panel', id: now.trays[nt].baseId });
    setOpen(false);
  };
  // the badge sits in the card's heading, so nothing below it moves when it comes
  return (
    <div className="dieline-offer" data-testid="dieline-offer" data-fresh={res?.fresh ? 'true' : 'false'} data-tray={trayId}>
      <h4 className="dieline-head">
        <span>{title}</span>
        {list.length > 0 && (
          <button className="dieline-badge" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="dieline-badge" data-n={list.length}>
            {t('dl.badge', { n: list.length })}
          </button>
        )}
      </h4>
      {note && (
        <p className="note" role="status" data-testid="dieline-used">
          {t('dl.used', { name: t(note) })}
        </p>
      )}
      {open && list.length > 0 && (
        <div className="dieline-list" data-testid="dieline-list">
          <p className="note">{t('dl.note')}</p>
          {shown.map((c, i) => {
            const id = c.variant ?? c.style.id;
            const lb = left[i];
            const lost = lb ? [...lb.boards.map((b) => panelLabel(d, b, t)), ...lb.shapes.map((s) => t('dl.leftShapes', { n: s.n, board: panelLabel(d, s.board, t) }))] : [];
            return (
              <div className="dieline-item" key={id} data-testid={`dieline-${id}`}>
                {(() => {
                  const src = variantPicture(c.style.structure, d.material, c.params);
                  return src ? <img src={src} alt="" width={96} height={64} /> : <span className="pic-blank" />;
                })()}
                <div className="dieline-text">
                  <strong>
                    {t(styleName(c.style))}
                    {styleCode(c.style, d.material.kind) && (
                      <>
                        {' '}
                        <span className="std-code" dir="ltr" data-testid={`dieline-code-${id}`}>
                          {styleCode(c.style, d.material.kind)}
                        </span>
                      </>
                    )}
                  </strong>
                  <p className="note" data-testid={`dieline-adv-${id}`}>
                    {c.advantages.map((a) => advText(t, a)).join(' · ')}
                  </p>
                  {c.drawbacks.length > 0 && (
                    <p className="note muted" data-testid={`dieline-but-${id}`}>
                      {t('dl.but', { list: c.drawbacks.map((a) => advText(t, a)).join(' · ') })}
                    </p>
                  )}
                  {lost.length > 0 && (
                    <p className="warn-text" data-testid={`dieline-left-${id}`}>
                      {t('dl.left', { list: lost.join(', ') })}
                    </p>
                  )}
                  <button onClick={() => swap(c)} disabled={!res?.fresh} data-testid={`dieline-use-${id}`}>
                    {t('dl.use')}
                  </button>
                </div>
              </div>
            );
          })}
          {list.length > SHOWN && (
            <button className="link" onClick={() => setAll(!all)} data-testid="dieline-all">
              {all ? t('dl.fewer') : t('dl.all', { n: list.length })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** One advantage's or drawback's words. */
function advText(t: ReturnType<typeof useT>, a: Advantage | Drawback): string {
  if (a.kind === 'trait') return t(`dl.trait.${a.trait}` as MsgKey);
  const vars: Record<string, number> = 'pct' in a ? { pct: a.pct } : 'n' in a ? { n: a.n } : {};
  return t(`dl.${a.kind}` as MsgKey, vars);
}
