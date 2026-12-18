// Known packaging styles that fit (PACXIO_PORT_PLAN.md §4, Part B; L2/L3): at the top of the box's card (and from
// Plan2D's dock), once the design has been still for a moment, the Pareto non-dominated styles that keep its inside
// space (or outside dimensions) and opening are settled through `previewLayout`, presented side-by-side with folded 3D
// thumbnails and equal-scale 2D sheet previews, and committed atomically in one undo step (or as a copy).
import { useEffect, useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import type { Mode } from '../easy/features';
import type { SizeAs } from '../model/boxSize';
import { buildStyle, candidateStyles, leftBehind, measure, offer, ownVariant, readBox, type Advantage, type Built, type Candidate, type Drawback, type Measure } from '../templates/dielines';
import { scopeBox } from '../templates/layoutScope';
import { previewLayout, type LayoutPreview } from '../templates/layoutPreview';
import { styleCode, styleName } from '../templates/styles';
import { variantPicture } from './TemplateUI';
import { illustrationSvg } from '../views/illustrate';
import { prepareExport, type PreparedSheet } from '../export/prepare';
import { contourPathD } from '../export/svg';
import { LAYERS } from '../export/layers';
import { panelLabel } from '../model/names';
import { fmtNum, type MsgKey } from '../i18n';
import { Icon } from './icons';

/** How long the design is still before the styles are built, and how long one step of building may take (ms). */
const DELAY = 600, STEP = 40;
/** How many better alternatives are shown before *Show all* / *More ways*. */
const SHOWN_WORKSHOP = 3, SHOWN_SIMPLE = 2;
const SHEET_GAP = 10;

type SheetLayoutData = { sheets: PreparedSheet[]; totalW: number; maxH: number };

const sheetCache = new WeakMap<Design, SheetLayoutData>();

function sheetLayoutOf(d: Design): SheetLayoutData {
  const hit = sheetCache.get(d);
  if (hit) return hit;
  const one: Design = { ...d, pieces: {}, placements: {} };
  const sheets = prepareExport(one, 'nominal').sheets;
  const totalW = sheets.reduce((s, sh, i) => s + sh.w + (i > 0 ? SHEET_GAP : 0), 0) || d.material.sheetW;
  const maxH = Math.max(1, ...sheets.map((sh) => sh.h), d.material.sheetH);
  const res = { sheets, totalW, maxH };
  sheetCache.set(d, res);
  return res;
}

const illusCache = new WeakMap<Design, string | null>();

function illusUriOf(d: Design): string | null {
  if (illusCache.has(d)) return illusCache.get(d) ?? null;
  let uri: string | null = null;
  try {
    const svg = illustrationSvg(d, 96, 64);
    if (svg) uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  } catch {
    uri = null;
  }
  illusCache.set(d, uri);
  return uri;
}

type OfferState = {
  list: Candidate[];
  cur: Measure | null;
  previews: Map<string, Extract<LayoutPreview, { ok: true }>>;
  copyPreviews: Map<string, Extract<LayoutPreview, { ok: true }>>;
  blockReason: MsgKey | null;
  fresh: boolean;
};

/** The offer for a design and its own measure: null until worked out (the last one is kept, stale, while the next builds). */
function useOffer(d: Design, mode: Mode, trayId: string, sizeAs: SizeAs): OfferState | null {
  const [res, setRes] = useState<{
    d: Design;
    mode: Mode;
    sizeAs: SizeAs;
    list: Candidate[];
    cur: Measure | null;
    previews: Map<string, Extract<LayoutPreview, { ok: true }>>;
    copyPreviews: Map<string, Extract<LayoutPreview, { ok: true }>>;
    blockReason: MsgKey | null;
  } | null>(null);

  useEffect(() => {
    let stop = false;
    let timer = setTimeout(() => {
      const scope = scopeBox(d, trayId);
      const rawBox = readBox(d);
      if (!rawBox || !scope) return setRes({ d, mode, sizeAs, list: [], cur: null, previews: new Map(), copyPreviews: new Map(), blockReason: null });
      const blockReason: MsgKey | null = scope.canReplaceInPlace
        ? null
        : scope.unrelatedTrays.length
          ? 'dl.block.otherBox'
          : scope.unrelatedPanels.length
            ? 'dl.block.extraBoards'
            : (scope.unmapped[0]?.reason ?? 'dl.block.extraBoards');
      const box = sizeAs === rawBox.sizeAs ? rawBox : { ...rawBox, sizeAs };
      const cur = measure(d);
      const own = ownVariant(d);
      const styles = candidateStyles(box.material);
      const xs: (Built | null)[] = [];
      const previews = new Map<string, Extract<LayoutPreview, { ok: true }>>();
      const copyPreviews = new Map<string, Extract<LayoutPreview, { ok: true }>>();
      let i = 0;
      let j = 0;
      const step = () => {
        if (stop) return;
        const t0 = performance.now();
        while (i < styles.length && performance.now() - t0 < STEP) xs.push(buildStyle(styles[i++], box));
        if (i < styles.length) {
          timer = setTimeout(step, 0);
          return;
        }
        while (j < xs.length && performance.now() - t0 < STEP) {
          const b = xs[j];
          if (b) {
            if (!blockReason) {
              const p = previewLayout(d, mode, b.style.id, { trayId, params: b.design.template!.params, sizeAs });
              if (!p.ok) {
                xs[j] = null;
              } else {
                previews.set(b.style.id, p);
                copyPreviews.set(b.style.id, { ...p, applyAs: 'copy' });
                xs[j] = { ...b, measure: p.metrics.next };
              }
            } else {
              const cp = previewLayout(d, mode, b.style.id, { trayId, params: b.design.template!.params, applyAs: 'copy', sizeAs });
              if (cp.ok) {
                copyPreviews.set(b.style.id, cp);
                xs[j] = { ...b, measure: cp.metrics.next };
              }
            }
          }
          j++;
        }
        if (j < xs.length) {
          timer = setTimeout(step, 0);
          return;
        }
        setRes({ d, mode, sizeAs, list: offer(box, cur, own, xs, { all: true }), cur, previews, copyPreviews, blockReason });
      };
      step();
    }, DELAY);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [d, mode, trayId, sizeAs]);

  return res
    ? {
        list: res.list,
        cur: res.cur,
        previews: res.previews,
        copyPreviews: res.copyPreviews,
        blockReason: res.blockReason,
        fresh: res.d === d && res.mode === mode && res.sizeAs === sizeAs,
      }
    : null;
}

/** The design a style was just used for, and its name (its note shows until the next edit). */
let used: { design: Design; style: MsgKey } | null = null;

export function DielineOffer({ trayId }: { trayId: string; freehand?: boolean }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const mode = useStore((s) => s.viewPrefs.mode ?? 'workshop');
  const openReq = useStore((s) => s.openDielineCompare);
  const [keepInside, setKeepInside] = useState(true);
  const sizeAs: SizeAs = keepInside ? 'inside' : (d.sizeAs ?? 'outside');
  const res = useOffer(d, mode, trayId, sizeAs);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [others, setOthers] = useState(false);

  useEffect(() => {
    if (openReq) {
      setOpen(true);
      useStore.getState().set({ openDielineCompare: false });
    }
  }, [openReq]);

  const limit = mode === 'workshop' ? SHOWN_WORKSHOP : SHOWN_SIMPLE;
  const list = res?.list ?? [];
  const better = list.filter((c) => c.better), rest = list.filter((c) => !c.better);
  // with none better the others are the list, open at once
  const othersOpen = others || better.length === 0;
  const shown = useMemo(() => [...(all ? better : better.slice(0, limit)), ...(othersOpen ? (all || better.length > 0 ? rest : rest.slice(0, limit)) : [])], [all, better, rest, othersOpen, limit]);
  // what each shown style would leave behind, worked out when the list is open
  const left = useMemo(() => new Map(open && res?.fresh ? shown.map((c) => [c, leftBehind(d, c.style.structure, c.params)] as const) : []), [open, shown, res, d]);
  const note = used && used.design === d ? used.style : null;

  // Shared physical sheet scale across Your design and every displayed alternative
  const sheetLayouts = useMemo(() => {
    if (!open || !res?.fresh) return null;
    const curLayout = sheetLayoutOf(d);
    const items = new Map<string, SheetLayoutData>();
    let maxW = curLayout.totalW;
    let maxH = curLayout.maxH;
    for (const c of shown) {
      const p = res.previews.get(c.style.id) ?? res.copyPreviews.get(c.style.id);
      if (!p) continue;
      const sl = sheetLayoutOf(p.result);
      items.set(c.style.id, sl);
      if (sl.totalW > maxW) maxW = sl.totalW;
      if (sl.maxH > maxH) maxH = sl.maxH;
    }
    return { cur: curLayout, items, maxW, maxH };
  }, [open, res, d, shown]);

  const swap = (c: Candidate) => {
    const p = res?.previews.get(c.style.id);
    if (!p || !res?.fresh) return;
    if (!useStore.getState().commitLayoutPreview(p)) return;
    const now = useStore.getState().design;
    used = { design: now, style: styleName(c.style) };
    setOpen(false);
  };

  const openCopy = (c: Candidate) => {
    const cp = res?.copyPreviews.get(c.style.id);
    if (!cp || !res?.fresh) return;
    if (!useStore.getState().commitLayoutPreview(cp)) return;
    const now = useStore.getState().design;
    used = { design: now, style: styleName(c.style) };
    setOpen(false);
  };

  const item = (c: Candidate) => {
    const id = c.variant ?? c.style.id;
    const lb = left.get(c);
    const lost = lb ? [...lb.boards.map((b) => panelLabel(d, b, t)), ...lb.shapes.map((s) => t('dl.leftShapes', { n: s.n, board: panelLabel(d, s.board, t) }))] : [];
    const preview = res?.previews.get(c.style.id);
    const copyPreview = res?.copyPreviews.get(c.style.id);
    const src = variantPicture(c.style.structure, d.material, c.params) ?? (preview ? illusUriOf(preview.result) : copyPreview ? illusUriOf(copyPreview.result) : null);
    const sl = sheetLayouts?.items.get(c.style.id);
    return (
      <div className="dieline-item" key={id} data-testid={`dieline-${id}`} data-better={c.better ? 'true' : 'false'}>
        <div className="dieline-pics">
          {src ? <img src={src} alt="" width={96} height={64} /> : <span className="pic-blank" />}
          {sl && sheetLayouts && <MiniSheetSvg layout={sl} maxW={sheetLayouts.maxW} maxH={sheetLayouts.maxH} />}
        </div>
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
          {preview?.changes.map((ch, idx) => (
            <p className="note" key={idx} data-testid={`dieline-change-${id}`}>
              {t(ch.key, ch.vars)}
            </p>
          ))}
          {res?.cur && <Compare t={t} cur={res.cur} c={c.measure} id={id} />}
          {lost.length > 0 && (
            <p className="warn-text" data-testid={`dieline-left-${id}`}>
              {t('dl.left', { list: lost.join(', ') })}
            </p>
          )}
          <div className="dieline-actions">
            <button onClick={() => swap(c)} disabled={!res?.fresh || !preview} data-testid={`dieline-use-${id}`}>
              {t('dl.use')}
            </button>
            <button className="ghost" onClick={() => openCopy(c)} disabled={!res?.fresh || !copyPreview} data-testid="layout-copy" data-style={id}>
              {t('dl.openCopy')}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const shownBetter = shown.filter((c) => c.better), shownRest = shown.filter((c) => !c.better);
  const curImg = open && res?.fresh ? illusUriOf(d) : null;

  return (
    <div className="dieline-offer" data-testid="dieline-offer" data-fresh={res?.fresh ? 'true' : 'false'} data-tray={trayId} data-better={better.length} data-others={rest.length}>
      {list.length > 0 && (
        <button className={`dieline-badge dieline-row${better.length ? ' better' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="dieline-badge" data-n={better.length || rest.length}>
          <span className="dieline-badge-summary">{better.length ? t('dl.badgeBetter', { n: better.length }) : t('dl.badge', { n: rest.length })}</span>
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
          <div className="layout-compare" data-testid="layout-compare">
            <div className="layout-compare-head">
              <label className="check">
                <input type="checkbox" checked={keepInside} onChange={(e) => setKeepInside(e.target.checked)} data-testid="layout-inside" />
                {t('dl.keepInside')}
              </label>
              <button className="ghost" onClick={() => setOpen(false)} data-testid="layout-keep">
                {t('dl.keepYours')}
              </button>
            </div>
            <p className="note">{t('dl.note')}</p>
            {sheetLayouts && (
              <div className="dieline-item dieline-yours">
                <div className="dieline-pics">
                  {curImg ? <img src={curImg} alt="" width={96} height={64} /> : <span className="pic-blank" />}
                  <MiniSheetSvg layout={sheetLayouts.cur} maxW={sheetLayouts.maxW} maxH={sheetLayouts.maxH} />
                </div>
                <div className="dieline-text">
                  <strong>{t('dl.yourDesign')}</strong>
                </div>
              </div>
            )}
            {res?.blockReason && (
              <p className="warn-text" data-testid="dieline-blocked">
                {t(res.blockReason)}
              </p>
            )}
            {better.length === 0 && <p className="note" data-testid="dieline-none-better">{t('dl.noneBetter')}</p>}
            {shownBetter.map(item)}
            {better.length > limit && (
              <button className="link" onClick={() => setAll(!all)} data-testid="dieline-all">
                {all ? t('dl.fewer') : t('dl.all', { n: better.length })}
              </button>
            )}
            {better.length > 0 && rest.length > 0 && (
              <button className="link" aria-expanded={others} onClick={() => setOthers(!others)} data-testid="dieline-others">
                {others ? t('dl.othersHide') : t(mode === 'workshop' ? 'dl.moreWays' : 'dl.others', { n: rest.length })}
              </button>
            )}
            {othersOpen && shownRest.length > 0 && better.length > 0 && <p className="note muted">{t('dl.othersNote')}</p>}
            {shownRest.map(item)}
            {better.length === 0 && rest.length > limit && (
              <button className="link" onClick={() => setAll(!all)} data-testid="dieline-all">
                {all ? t('dl.fewer') : t('dl.all', { n: rest.length })}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MiniSheetSvg({ layout, maxW, maxH }: { layout: SheetLayoutData; maxW: number; maxH: number }) {
  let ox = 0;
  return (
    <svg className="dieline-sheet-mini" viewBox={`0 0 ${maxW} ${maxH}`} width={96} height={54} preserveAspectRatio="xMinYMin meet" aria-hidden="true">
      {layout.sheets.map((sh) => {
        const dx = ox;
        ox += sh.w + SHEET_GAP;
        return (
          <g key={sh.index} transform={`translate(${dx}, 0)`}>
            <rect x={0} y={0} width={sh.w} height={sh.h} fill="var(--surface)" stroke="var(--line)" strokeWidth={Math.max(1, maxW / 120)} />
            {sh.contours.map((c, idx) => (
              <path
                key={idx}
                d={contourPathD(c.contour, sh.h)}
                fill="none"
                stroke={LAYERS[c.op]?.hex ?? '#222'}
                strokeWidth={Math.max(0.8, maxW / 90)}
              />
            ))}
          </g>
        );
      })}
    </svg>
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
