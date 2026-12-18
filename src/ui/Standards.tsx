// The library of standard packages (STANDARD_LIBRARY_PLAN.md §2, L3): a fourth way in on the welcome screen
// (Workshop). Laid out after pacxio's structure library: the families as picture tiles, a sidebar of boxes to tick with
// how many each leaves (greyed at 0, never hidden), one bar with the search and the count, the ticked filters as tags to
// remove, and the cards, the common ones first. A card opens a sheet with the board, the sizes and *Open in Workshop*.
// The package opens as a normal design.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, useT } from '../store/store';
import { fmtNum, type MsgKey } from '../i18n';
import type { MaterialKind, MaterialProfile } from '../model/types';
import { designPicture } from '../views/picture';
import { STD_ORDER, stdText, traitsFor, type StdCatalogue, type StdEntry, type StdFamily } from '../standards/entries';
import { boardsFor, buildStd, resolveStd, setSize, sizeRange, sizeWords } from '../standards/build';
import { facetCounts, filterStd, NO_FILTER, picked as pickedOf, toggle, type StdFilter, type StdRow } from '../standards/filter';
import { generate } from '../templates/registry';
import type { Params } from '../templates/types';
import type { Trait } from '../templates/dielines';
import { Icon } from './icons';
import { Disclosure } from './Section';
import { packshotOf } from '../standards/packshots';
import { NumField } from './NumField';

/** Cards drawn at first; *Show more* draws the rest. */
export const STD_FIRST = 12;

// ---------------------------------------------------------------------------
// Pictures: drawn one per frame, cached by entry, board and sizes

const picCache = new Map<string, string | null>();
const queue: { key: string; make: () => string | null; done: Set<() => void> }[] = [];
let running = false;
function pump() {
  const job = queue.shift();
  if (!job) {
    running = false;
    return;
  }
  if (!picCache.has(job.key)) {
    let src: string | null = null;
    try {
      src = job.make();
    } catch {
      src = null;
    }
    picCache.set(job.key, src);
  }
  for (const f of job.done) f();
  requestAnimationFrame(pump);
}
function usePicture(key: string, make: () => string | null): string | null {
  const [src, setSrc] = useState<string | null>(() => picCache.get(key) ?? null);
  useEffect(() => {
    if (picCache.has(key)) return setSrc(picCache.get(key) ?? null);
    let live = true;
    const done = () => live && setSrc(picCache.get(key) ?? null);
    const hit = queue.find((j) => j.key === key);
    if (hit) hit.done.add(done);
    else queue.push({ key, make, done: new Set([done]) });
    if (!running) {
      running = true;
      requestAnimationFrame(pump);
    }
    return () => {
      live = false;
      hit?.done.delete(done);
    };
    // the key says everything `make` draws
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return src;
}

const pictureKey = (e: StdEntry, m: MaterialProfile, sizes: Params | undefined, w: number) => JSON.stringify([e.id, m.id, m.thickness, sizes ?? null, w]);
/** A package's picture: its packshot when it has one and `shot` (a card, a tile), else drawn on this board and these sizes. */
function StdPicture({ e, m, sizes, w, h, shot = false }: { e: StdEntry; m: MaterialProfile; sizes?: Params; w: number; h: number; shot?: boolean }) {
  const photo = shot ? packshotOf(e.id) : null;
  return photo ? <img src={photo} alt="" className="std-shot" /> : <DrawnPicture e={e} m={m} sizes={sizes} w={w} h={h} />;
}
function DrawnPicture({ e, m, sizes, w, h }: { e: StdEntry; m: MaterialProfile; sizes?: Params; w: number; h: number }) {
  const src = usePicture(pictureKey(e, m, sizes, w), () => {
    const d = buildStd(e, m, sizes);
    return d ? designPicture(d, w, h) : null;
  });
  return src ? <img src={src} alt="" /> : <span className="std-pic-wait" aria-hidden />;
}

/** The way card's picture: the roll-end mailer (FEFCO 0427), drawn when the welcome screen opens. */
export function StdWayArt({ m }: { m: MaterialProfile }) {
  const e = STD_ORDER.find((x) => x.id === 'fefco-0427')!;
  const board = boardsFor(e).find((b) => b.kind === m.kind) ?? boardsFor(e)[0];
  return board ? <StdPicture e={e} m={board} w={290} h={150} shot /> : null;
}

// ---------------------------------------------------------------------------

/** The board a card is drawn on: of the boards it is listed on, the first of a kind picked, else its first. */
function boardOf(e: StdEntry, kinds: MaterialKind[]): MaterialProfile | null {
  const all = boardsFor(e);
  return all.find((m) => kinds.includes(m.kind)) ?? all[0] ?? null;
}

const famKey = (f: StdFamily) => `std.fam.${f}` as MsgKey;
const traitKey = (x: Trait) => `std.trait.${x}` as MsgKey;
const catKey = (c: StdCatalogue) => `std.cat.${c}` as MsgKey;
const kindKey = (k: MaterialKind) => `std.kind.${k}` as MsgKey;

export function Standards(props: { m: MaterialProfile; onBack: () => void }) {
  const t = useT();
  const [f, setF] = useState<StdFilter>(() => ({ ...NO_FILTER }));
  const [more, setMore] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const words = (e: StdEntry) => `${stdText(t, e.name, e.vars)} ${stdText(t, e.desc, e.vars)} ${t(famKey(e.family))}`;
  const list = useMemo(() => filterStd(STD_ORDER, f, words), [f, t]);
  const facets = useMemo(() => facetCounts(STD_ORDER, f, words), [f, t]);
  const shownCards = more ? list : list.slice(0, STD_FIRST);
  const picked = pick ? STD_ORDER.find((e) => e.id === pick) ?? null : null;
  const change = (next: StdFilter) => {
    setF(next);
    setMore(false);
  };
  const label = (row: StdRow, v: string) => t(row === 'families' ? famKey(v as StdFamily) : row === 'traits' ? traitKey(v as Trait) : row === 'catalogues' ? catKey(v as StdCatalogue) : kindKey(v as MaterialKind));
  const on = (row: StdRow, v: string) => (f[row] as string[]).includes(v);
  const ticked = pickedOf(f);

  /** A group of boxes to tick in the sidebar: its title, *Clear* while something in it is ticked, each option and its count. */
  const group = <R extends Exclude<StdRow, 'families'>>(row: R, title: MsgKey) => {
    const activeCount = f[row].length;
    const isOpen = openGroups[row] ?? activeCount > 0;
    return (
      <div className="std-group" role="group" aria-label={t(title)} data-testid={`std-row-${row}`}>
        <Disclosure
          title={t(title)}
          count={activeCount || undefined}
          open={isOpen}
          onToggle={() => setOpenGroups((prev) => ({ ...prev, [row]: !isOpen }))}
          headTestId={`std-head-${row}`}
        >
          {activeCount > 0 && (
            <button type="button" className="std-clear" onClick={() => change({ ...f, [row]: [] })} data-testid={`std-clear-${row}`}>
              {t('std.clear')}
            </button>
          )}
          {(facets[row] as { value: string; n: number }[]).map(({ value, n }) => {
            const checked = on(row, value);
            return (
              <label key={value} className={`std-opt${!checked && n === 0 ? ' none' : ''}`}>
                <input type="checkbox" checked={checked} disabled={!checked && n === 0} onChange={() => change(toggle(f, row, value as StdFilter[R][number]))} data-testid={`std-chip-${row}-${value}`} />
                <span className="std-opt-name">{label(row, value)}</span>
                <span className="std-opt-n">{n}</span>
              </label>
            );
          })}
        </Disclosure>
      </div>
    );
  };

  return (
    <section className="std" aria-labelledby="std-title" data-testid="standards">
      <div className="std-head">
        <button type="button" className="link std-back" onClick={props.onBack} data-testid="std-back">
          <span className="back-chev">
            <Icon name="chevRight" size={14} />
          </span>{' '}
          {t('std.back')}
        </button>
        <h2 id="std-title" className="cs-way-title">
          {t('std.title')}
        </h2>
      </div>
      <div className="std-layout">
        <aside className="std-side" aria-label={t('std.filters')}>
          {group('kinds', 'std.row.board')}
          {group('traits', 'std.row.traits')}
          {group('catalogues', 'std.row.catalogue')}
        </aside>
        <div className="std-main">
          <div className="std-fams" role="group" aria-label={t('std.row.families')} data-testid="std-row-families">
            {facets.families.map(({ value, n }) => {
              const checked = on('families', value);
              return (
                <button key={value} type="button" className="std-fam" aria-pressed={checked} disabled={!checked && n === 0} onClick={() => change(toggle(f, 'families', value))} data-testid={`std-chip-families-${value}`}>
                  <span className="art" aria-hidden>
                    <FamilyPicture family={value} />
                  </span>
                  <span className="std-fam-name">{t(famKey(value))}</span>
                  <span className="std-opt-n">{n}</span>
                </button>
              );
            })}
          </div>
          <div className="std-bar">
            <span className="std-search-wrap">
              <Icon name="search" size={16} />
              <input
                type="search"
                className="std-search"
                placeholder={t('std.search')}
                aria-label={t('std.search')}
                value={f.q}
                onChange={(ev) => change({ ...f, q: ev.target.value })}
                data-testid="std-search"
              />
            </span>
            <span className="std-count" data-testid="std-count" aria-live="polite">
              {list.length === STD_ORDER.length ? t('std.count', { n: list.length }) : t('std.countOf', { n: list.length, total: STD_ORDER.length })}
            </span>
          </div>
          {ticked.length > 0 && (
            <div className="std-ticked" data-testid="std-ticked">
              {ticked.map((x) => (
                <button key={`${x.row}:${x.value}`} type="button" className="std-tag" aria-label={t('std.remove', { what: label(x.row, x.value) })} onClick={() => change(toggle(f, x.row, x.value as never))} data-testid={`std-tag-${x.row}-${x.value}`}>
                  {label(x.row, x.value)}
                  <Icon name="close" size={12} />
                </button>
              ))}
              <button type="button" className="link std-clear-all" onClick={() => change({ ...NO_FILTER, q: f.q })} data-testid="std-clear-all">
                {t('std.clearAll')}
              </button>
            </div>
          )}
          {list.length === 0 ? (
            <p className="note" data-testid="std-empty">
              {t('std.empty')}
            </p>
          ) : (
            <div className="std-grid">
              {shownCards.map((e) => {
                const m = boardOf(e, f.kinds);
                return (
                  <button key={e.id} type="button" className="std-card" aria-pressed={e.id === pick} onClick={() => setPick(e.id)} data-testid={`std-card-${e.id}`}>
                    <span className={e.code ? 'std-code' : 'std-code none'} dir="ltr">
                      {e.code ?? t('std.noCode')}
                    </span>
                    <span className="art" aria-hidden>
                      {m && <StdPicture e={e} m={m} w={260} h={160} shot />}
                    </span>
                    <span className="cap">
                      <span className="std-kicker">
                        <span>{t(famKey(e.family))}</span>
                        <span>{e.kinds.map((k) => t(kindKey(k))).join(' · ')}</span>
                      </span>
                      <strong>{stdText(t, e.name, e.vars)}</strong>
                      <small>{stdText(t, e.desc, e.vars)}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {!more && list.length > STD_FIRST && (
            <button type="button" className="std-more" onClick={() => setMore(true)} data-testid="std-more">
              {t('std.more', { n: list.length - STD_FIRST })}
            </button>
          )}
        </div>
      </div>
      {picked && <StdSheet key={picked.id} e={picked} kinds={f.kinds} m={props.m} onClose={() => setPick(null)} />}
    </section>
  );
}

/** A family's tile picture: its first package (the common ones first), on the first board that makes it. */
function FamilyPicture({ family }: { family: StdFamily }) {
  const e = STD_ORDER.find((x) => x.family === family);
  const m = e ? boardsFor(e)[0] : undefined;
  return e && m ? <StdPicture e={e} m={m} w={120} h={80} shot /> : null;
}

/** The picked package in a sheet over the cards, at the page's end side; Escape or the scrim closes it. */
function StdSheet(props: { e: StdEntry; kinds: MaterialKind[]; m: MaterialProfile; onClose: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [props.onClose]);
  return (
    <>
      <div className="std-scrim" onClick={props.onClose} aria-hidden />
      <div className="std-sheet" role="dialog" aria-modal="true" aria-label={stdText(t, props.e.name, props.e.vars)} tabIndex={-1} ref={ref} data-testid="std-panel">
        <button type="button" className="icon-btn std-sheet-close" aria-label={t('std.close')} onClick={props.onClose} data-testid="std-close">
          <Icon name="close" size={18} />
        </button>
        <StdPanel e={props.e} kinds={props.kinds} m={props.m} />
      </div>
    </>
  );
}

/** A picked entry: its picture, name, code and line, its traits, the board, the sizes and *Open in Workshop*. */
function StdPanel({ e, kinds, m: wanted }: { e: StdEntry; kinds: MaterialKind[]; m: MaterialProfile }) {
  const t = useT();
  const boards = boardsFor(e);
  // the board chosen on the welcome screen when it makes this, else the first of a kind picked, else its first
  const [boardId, setBoardId] = useState(() => (boards.find((b) => b.id === wanted.id) ?? boardOf(e, kinds) ?? boards[0])?.id);
  const m = boards.find((b) => b.id === boardId) ?? boards[0];
  const [params, setParams] = useState<Params | null>(() => (m ? resolveStd(e, m)?.params ?? null : null));
  const [refused, setRefused] = useState<{ key: string; min: number; max: number; why?: MsgKey } | null>(null);
  if (!m || !params) return null;
  const r = resolveStd(e, m, params) ?? resolveStd(e, m);
  if (!r) return null;
  const sizes = sizeWords(r.def, m, r.params);
  const own: Params = Object.fromEntries(sizes.map((w) => [w.key, r.params[w.key]]));

  const pickBoard = (id: string) => {
    const b = boards.find((x) => x.id === id)!;
    setBoardId(id);
    setRefused(null);
    // the sizes typed so far, kept where the new board takes them
    setParams((resolveStd(e, b, own) ?? resolveStd(e, b))!.params);
  };
  const commit = (key: string, v: number) => {
    const x = setSize(e, m, r.params, key, v);
    if ('refused' in x) return setRefused({ key, ...x.refused });
    setRefused(null);
    setParams(x.params);
  };
  const open = () => {
    const s = useStore.getState();
    s.replaceDesign(generate(r.def, m, r.params), false);
    // the 3D stage with the Select tool, nothing left half-made (as Start blank)
    useStore.getState().enterBlank();
  };
  const traits = [...traitsFor(e, [m.kind])];

  return (
    <div className="std-detail" data-testid="std-detail" data-entry={e.id}>
      <div className="art" aria-hidden>
        <StdPicture e={e} m={m} sizes={own} w={360} h={240} />
      </div>
      <h3>
        {stdText(t, e.name, e.vars)}{' '}
        <span className={e.code ? 'std-code' : 'std-code none'} dir="ltr" data-testid="std-detail-code">
          {e.code ?? t('std.noCode')}
        </span>
      </h3>
      <p>{stdText(t, e.desc, e.vars)}</p>
      {traits.length > 0 && (
        <ul className="std-traits">
          {traits.map((x) => (
            <li key={x}>{t(`dl.trait.${x}` as MsgKey)}</li>
          ))}
        </ul>
      )}
      <div className="std-field" role="radiogroup" aria-label={t('std.board')}>
        <span className="std-row-title">{t('std.board')}</span>
        <div className="std-chips">
          {boards.map((b) => (
            <button key={b.id} type="button" className="std-chip" role="radio" aria-checked={b.id === m.id} onClick={() => pickBoard(b.id)} data-testid={`std-board-${b.id}`}>
              {t(b.nameKey.replace(/^mat\./, 'mat.short.') as MsgKey)}
            </button>
          ))}
        </div>
      </div>
      <div className="std-sizes">
        {sizes.map((w) => {
          const g = sizeRange(r.def, m, r.params, w.key);
          return (
            <div key={w.key} className="std-size">
              <NumField label={t(w.label)} value={Number(r.params[w.key])} unit="mm" onCommit={(v) => commit(w.key, v)} testId={`std-size-${w.key}`} />
              <small className="note" dir="auto">
                {t('sen.refusedBare', { min: fmtNum(g.min, 1), max: fmtNum(g.max, 1) })}
              </small>
            </div>
          );
        })}
      </div>
      {refused && (
        <p className="std-refused" role="alert" data-testid="std-refused">
          {refused.why ? t('sen.refused', { min: fmtNum(refused.min, 1), max: fmtNum(refused.max, 1), why: t(refused.why) }) : t('sen.refusedBare', { min: fmtNum(refused.min, 1), max: fmtNum(refused.max, 1) })}
        </p>
      )}
      <button type="button" className="primary go std-open" onClick={open} data-testid="std-open">
        {t('std.open')}
      </button>
    </div>
  );
}
