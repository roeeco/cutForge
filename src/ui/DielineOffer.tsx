// Known packaging styles that fit (PACXIO_PORT_PLAN.md §4, Part B): at the top of the box's card, once the design has
// been still for a moment, the styles that keep its inside sizes and its opening are built a few at a time in the
// background. A banner says how many make the box better (or, when none does, how many others fit); it opens them:
// a picture, its name and code, why it is better in words and side by side with the box as it is (pieces, board,
// cutting, glue), what it costs more, what would not come along, and *Use this style* (one undo step). The other
// styles that fit follow, each with its trade-off (the owner, 6 December 2026: "sometimes one option is available.
// also, user needs to know why another option is better").
import { useEffect, useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { buildStyle, candidateStyles, leftBehind, measure, offer, ownVariant, readBox, replaceWith, swapForDieline, type Advantage, type Built, type Candidate, type Drawback, type Measure } from '../templates/dielines';
import { mainTray } from '../templates/structures/box';
import { styleCode, styleName } from '../templates/styles';
import { variantPicture } from './TemplateUI';
import { panelLabel } from '../model/names';
import { fmtNum, type MsgKey } from '../i18n';
import { Icon } from './icons';

/** How long the design is still before the styles are built, and how long one step of building may take (ms). */
const DELAY = 600, STEP = 40;
/** How many of each group are shown before *Show all*. */
const SHOWN = 3;

/** The offer for a design and its own measure: null until it has been worked out (the last one is kept, stale, while the next is). */
function useOffer(d: Design): { list: Candidate[]; cur: Measure | null; fresh: boolean } | null {
  const [res, setRes] = useState<{ d: Design; list: Candidate[]; cur: Measure | null } | null>(null);
  useEffect(() => {
    let stop = false;
    let timer = setTimeout(() => {
      const box = readBox(d);
      if (!box) return setRes({ d, list: [], cur: null });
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
        else setRes({ d, list: offer(box, cur, own, xs, { all: true }), cur });
      };
      step();
    }, DELAY);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [d]);
  return res ? { list: res.list, cur: res.cur, fresh: res.d === d } : null;
}

/** The design a style was just used for, and its name (its note shows until the next edit). */
let used: { design: Design; style: MsgKey } | null = null;

export function DielineOffer({ trayId }: { trayId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const res = useOffer(d);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [others, setOthers] = useState(false);
  const list = res?.list ?? [];
  const better = list.filter((c) => c.better), rest = list.filter((c) => !c.better);
  // with none better the others are the list, open at once
  const othersOpen = others || better.length === 0;
  const shown = useMemo(() => [...(all ? better : better.slice(0, SHOWN)), ...(othersOpen ? (all || better.length > 0 ? rest : rest.slice(0, SHOWN)) : [])], [all, better, rest, othersOpen]);
  // what each shown style would leave behind, worked out when the list is open
  const left = useMemo(() => new Map(open && res?.fresh ? shown.map((c) => [c, leftBehind(d, c.style.structure, c.params)] as const) : []), [open, shown, res, d]);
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
  const item = (c: Candidate) => {
    const id = c.variant ?? c.style.id;
    const lb = left.get(c);
    const lost = lb ? [...lb.boards.map((b) => panelLabel(d, b, t)), ...lb.shapes.map((s) => t('dl.leftShapes', { n: s.n, board: panelLabel(d, s.board, t) }))] : [];
    const src = variantPicture(c.style.structure, d.material, c.params);
    return (
      <div className="dieline-item" key={id} data-testid={`dieline-${id}`} data-better={c.better ? 'true' : 'false'}>
        {src ? <img src={src} alt="" width={96} height={64} /> : <span className="pic-blank" />}
        <div className="dieline-text">
          <strong>
            {t(styleName(c.style))}
            {/* the code where this board makes it (L4: styleCode) */}
            {styleCode(c.style, d.material.kind) && (
              <span className="dieline-code" dir="ltr" data-testid={`dieline-code-${id}`}>
                {' · '}
                {styleCode(c.style, d.material.kind)}
              </span>
            )}
          </strong>
          {c.same && <p className="note muted">{t('dl.same')}</p>}
          {c.advantages.length > 0 && (
            <p className="note" data-testid={`dieline-adv-${id}`}>
              {t(c.better ? 'dl.why' : 'dl.gives', { list: c.advantages.map((a) => advText(t, a)).join(' · ') })}
            </p>
          )}
          {c.drawbacks.length > 0 && (
            <p className="note muted" data-testid={`dieline-but-${id}`}>
              {t('dl.but', { list: c.drawbacks.map((a) => advText(t, a)).join(' · ') })}
            </p>
          )}
          {c.loses.length > 0 && (
            <p className="warn-text" data-testid={`dieline-loses-${id}`}>
              {t('dl.loses', { list: c.loses.map((x) => t(`dl.trait.${x}` as MsgKey)).join(' · ') })}
            </p>
          )}
          {res?.cur && <Compare t={t} cur={res.cur} c={c.measure} id={id} />}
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
  };
  const shownBetter = shown.filter((c) => c.better), shownRest = shown.filter((c) => !c.better);
  return (
    <div className="dieline-offer" data-testid="dieline-offer" data-fresh={res?.fresh ? 'true' : 'false'} data-tray={trayId} data-better={better.length} data-others={rest.length}>
      {list.length > 0 && (
        <button className={`dieline-badge${better.length ? ' better' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="dieline-badge" data-n={better.length || rest.length}>
          <Icon name="box" size={16} />
          <span>{better.length ? t('dl.badgeBetter', { n: better.length }) : t('dl.badge', { n: rest.length })}</span>
          <span className="dieline-open">{t(open ? 'dl.hide' : 'dl.compare')}</span>
        </button>
      )}
      {note && (
        <p className="note" role="status" data-testid="dieline-used">
          {t('dl.used', { name: t(note) })}
        </p>
      )}
      {open && list.length > 0 && (
        <div className="dieline-list" data-testid="dieline-list">
          <p className="note">{t('dl.note')}</p>
          {better.length === 0 && <p className="note" data-testid="dieline-none-better">{t('dl.noneBetter')}</p>}
          {shownBetter.map(item)}
          {better.length > SHOWN && (
            <button className="link" onClick={() => setAll(!all)} data-testid="dieline-all">
              {all ? t('dl.fewer') : t('dl.all', { n: better.length })}
            </button>
          )}
          {better.length > 0 && rest.length > 0 && (
            <button className="link" aria-expanded={others} onClick={() => setOthers(!others)} data-testid="dieline-others">
              {others ? t('dl.othersHide') : t('dl.others', { n: rest.length })}
            </button>
          )}
          {othersOpen && shownRest.length > 0 && better.length > 0 && <p className="note muted">{t('dl.othersNote')}</p>}
          {shownRest.map(item)}
          {better.length === 0 && rest.length > SHOWN && (
            <button className="link" onClick={() => setAll(!all)} data-testid="dieline-all">
              {all ? t('dl.fewer') : t('dl.all', { n: rest.length })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The box as it is beside the style, measure by measure: the better value marked. */
function Compare({ t, cur, c, id }: { t: ReturnType<typeof useT>; cur: Measure; c: Measure; id: string }) {
  const cm2 = (v: number) => t('dl.cm2', { v: fmtNum(v / 100, 0) });
  const m = (v: number) => t('dl.m', { v: fmtNum(v / 1000, 2) });
  const rows: [MsgKey, number, number, (v: number) => string][] = [
    ['dl.cmp.pieces', cur.pieces, c.pieces, String],
    ['dl.cmp.board', cur.board, c.board, cm2],
    ['dl.cmp.cut', cur.cut, c.cut, m],
    ['dl.cmp.glue', cur.glue, c.glue, String],
    ['dl.cmp.tabs', cur.tabs, c.tabs, String],
    ['dl.cmp.sheets', cur.sheets, c.sheets, String],
  ];
  // a row whose two values read the same says nothing (both no tabs, one sheet each)
  const shown = rows.filter(([, a, b, f]) => f(a) !== f(b));
  if (!shown.length) return null;
  return (
    <table className="dieline-cmp" data-testid={`dieline-cmp-${id}`}>
      <thead>
        <tr>
          <th />
          <th>{t('dl.cmp.yours')}</th>
          <th>{t('dl.cmp.this')}</th>
        </tr>
      </thead>
      <tbody>
        {shown.map(([k, a, b, f]) => (
          <tr key={k}>
            <th scope="row">{t(k)}</th>
            <td>{f(a)}</td>
            <td className={b < a ? 'gain' : 'loss'}>{f(b)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One advantage's or drawback's words. */
function advText(t: ReturnType<typeof useT>, a: Advantage | Drawback): string {
  if (a.kind === 'trait') return t(`dl.trait.${a.trait}` as MsgKey);
  const vars: Record<string, number> = 'pct' in a ? { pct: a.pct } : 'n' in a ? { n: a.n } : {};
  return t(`dl.${a.kind}` as MsgKey, vars);
}
