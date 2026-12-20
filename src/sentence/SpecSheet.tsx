// The desktop's spec sheet (DESKTOP_SPEC_PLAN.md, milestones DS2–DS3; in the sentence's place since 11 December
// 2026): the thing's name, its sizes as three large numbers with *inside / outside*, then a row a word (the phone's
// rows, src/sentence/spec.ts) — its icon, name and value said short — each add-on that is on with its ×, and *Add to
// it* last. A row opens in place, one at a time: its choices as picture cards, its other words under them, while the
// picture beside it lights the boards the row is about. The last change's note with Undo, the line of values and
// *Start* at its foot. The design is rebuilt 150 ms after the last change.
//
// The words keep the sentence's test ids (a row's or a size's, its list's, an option's, *Add*'s, a remove button's, an
// add-on row's), so a word is found the same way it was.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Design, MaterialProfile } from '../model/types';
import type { MsgKey } from '../i18n';
import { useStore, useT } from '../store/store';
import { templateById } from '../templates/registry';
import type { ParamDef } from '../templates/types';
import { presetChoice, presetEntries, variantOfValue, warmPresets } from '../templates/catalogue';
import { hasCutPlan, presetAssetUrl } from '../views/presetArt';
import { CutPlanOf } from '../ui/PresetThumb';
import { Icon } from '../ui/icons';
import { Preview3D } from '../views/Preview3D';
import { designPicture } from '../views/picture';
import { litBoards } from '../views/litBoards';
import { StageLit } from '../easy/features';
import { choose, listOf, rangeNow, type Change, type Value } from './resolve';
import { readout, type Readout, type SentenceValue } from './model';
import { NumberWord, type NumRange } from './NumberWord';
import { ChoiceCards } from './ChoiceCards';
import { picture } from './picture';
import { entryDetail, entryGroup, entryTitle, noteText, paramOf, cardText } from './text';
import { ADDON_ICON, extrasOf, moreOf, optionText, rowsOf, sizesOf, structureValue, type Row, type Words } from './spec';

/** Choices whose options are words, not things to picture. */
const NO_PICTURE = new Set(['sizeAs', 'spacesBy']);

/** The old picture, drawn only where there is no WebGL for the 3D one. */
function FlatPicture({ d, w, h }: { d: Design; w: number; h: number }) {
  const src = useMemo(() => designPicture(d, w, h), [d, w, h]);
  return src ? <img src={src} alt="" /> : null;
}

/** Change a word: null when taken (or nothing changed), else the range it was refused with. */
export type OnWord = (key: string, v: Value) => NumRange | null;

/**
 * The sizes, *inside / outside*, the rows and *Add to it*, a row opened in place: the start screen's card and the
 * settings card after Start. `ids` prefixes the test ids (`sen`, the settings card's `tp`); without `onEntry` there is
 * no *What to make* row.
 */
export function SpecRows(props: {
  w: Words;
  onWord: OnWord;
  onEntry?: (v: Value) => void;
  ids?: string;
  compact?: boolean;
  onAffects?: (affects: string[]) => void;
  /** The preset key of the structure option the pointer is over (its cut plan shows under the picture). */
  onPlan?: (key: string | null) => void;
}) {
  const t = useT();
  const { w, onWord } = props;
  const { def, m, params: p } = w;
  const ids = props.ids ?? 'sen';
  const [open, setOpen] = useState<string | null>(null);
  // the row opened from the keyboard or a click takes its cards' focus; one opened by *Add* too
  const [focusOpen, setFocusOpen] = useState(false);
  const [sizeKey, setSizeKey] = useState<string | null>(null);
  const rowBtns = useRef(new Map<string, HTMLElement>());
  const uid = useId();
  const pdef = (key: string) => paramOf(def, key);

  const toggle = (key: string, focus = true) => {
    setFocusOpen(focus);
    setOpen((o) => (o === key ? null : key));
  };
  const closeRow = () => {
    const k = open;
    setOpen(null);
    if (k) rowBtns.current.get(k)?.focus();
  };

  // the boards the open row (or the size being changed) is about
  const onAffects = props.onAffects;
  const affects = useMemo(() => {
    const of = (k: string) => (k === 'spacesBy' ? ['dividers'] : (paramOf(def, k)?.affects ?? []));
    if (open && open !== 'more') return of(open);
    if (sizeKey) return of(sizeKey);
    return [];
  }, [open, sizeKey, def]);
  useEffect(() => onAffects?.(affects), [affects, onAffects]);

  const numberWord = (k: string, d: ParamDef, cls?: string) => {
    const own = d as Extract<ParamDef, { min: number }>;
    return (
      <NumberWord
        name={t(d.label)}
        value={Number(p[k])}
        int={d.type === 'int'}
        quick={{ min: own.min, max: own.max }}
        full={(): NumRange => {
          const r = rangeNow(def, d, p, m);
          return { min: r.min, max: r.max, why: r.why };
        }}
        onCommit={(v) => onWord(k, v)}
        onFocus={cls === 'dim' ? () => setSizeKey(k) : undefined}
        testId={`${ids}-${k}`}
      />
    );
  };

  /** A choice word's cards (a row's own, or one of its other words). */
  const cards = (k: string, focus: boolean, closeOnPick: boolean) => {
    const d = pdef(k)!;
    return (
      <ChoiceCards
        key={`${k}:${JSON.stringify(p)}:${m.id}`}
        name={t(d.label)}
        value={p[k] as Value}
        options={() => listOf(def, m, p, k)}
        text={(v) => optionText(t, w, k, v)}
        picture={NO_PICTURE.has(k) ? undefined : (v) => picture(def, m, { ...p, [k]: v }, 160, 112)}
        onPick={(v) => {
          if (!onWord(k, v) && closeOnPick) closeRow();
        }}
        onClose={closeRow}
        focus={focus}
        testId={`${ids}-${k}`}
      />
    );
  };

  const panel = (r: Row) => {
    if (r.key === 'structure') {
      const cur = structureValue(w);
      return (
        <ChoiceCards
          key={`structure:${m.id}`}
          name={t('sen.structure')}
          value={cur}
          options={() => presetEntries(m, cur)}
          text={(v) => entryTitle(t, v)}
          detail={(v) => entryDetail(t, v, cur)}
          group={(v) => entryGroup(t, v)}
          picture={(v) => {
            const at = variantOfValue(v);
            const staticUrl = at ? presetAssetUrl(m.id, at.card.id) : null;
            if (staticUrl) return staticUrl;
            const x = presetChoice(v, m);
            return x ? picture(templateById(x.id)!, m, x.params, 160, 112) : null;
          }}
          onHover={props.onPlan && ((v) => props.onPlan!(v === null ? null : variantOfValue(v)?.card.id ?? null))}
          onPick={(v) => {
            props.onPlan?.(null);
            props.onEntry?.(v);
            closeRow();
          }}
          onClose={closeRow}
          focus={focusOpen}
          testId={`${ids}-structure`}
        />
      );
    }
    const extras = extrasOf(t, w, r.key);
    return (
      <>
        {cards(r.key, focusOpen, extras.length === 0)}
        {extras.map((k) => {
          const x = pdef(k)!;
          return x.type === 'choice' ? (
            <section key={k} className="spec-sub">
              <h5>{t(x.label)}</h5>
              {cards(k, false, false)}
            </section>
          ) : (
            <div key={k} className="spec-numrow">
              <span aria-hidden>{t(x.label)}</span>
              {numberWord(k, x)}
              {x.type === 'number' && <small>{t('unit.mm')}</small>}
            </div>
          );
        })}
      </>
    );
  };

  const { sizes, asOpts } = sizesOf(t, w);
  const rows = rowsOf(t, w).filter((r) => r.key !== 'structure' || props.onEntry);
  const more = moreOf(w);

  const addOne = (key: string) => {
    const d = pdef(key)!;
    const opts = listOf(def, m, p, key).filter((v) => v !== d.addon!.off);
    if (!opts.length) return;
    const r = choose(def, m, p, key, opts[0]);
    if (onWord(key, opts[0]) || 'refused' in r) {
      setOpen(null);
      return;
    }
    // its row opens when there is more than one way to have it, or more words to it
    const again = opts.length > 1 || extrasOf(t, { def, params: r.params, m }, key).length > 0;
    setFocusOpen(true);
    setOpen(again ? key : null);
    if (!again) setTimeout(() => rowBtns.current.get(key)?.focus(), 0);
  };

  const rowHead = (r: Row) => {
    const d = r.key === 'structure' ? null : pdef(r.key);
    const isOpen = open === r.key;
    // a number of its own (a card's corners count): its field in the row, nothing to open
    if (d && d.type !== 'choice')
      return (
        <div className="spec-row-head spec-row-num">
          <span className="ic" aria-hidden>
            <Icon name={r.icon} />
          </span>
          <span className="k">{r.label}</span>
          <span className="v">
            {numberWord(r.key, d)}
            {d.type === 'number' && <small>{t('unit.mm')}</small>}
          </span>
        </div>
      );
    return (
      <div className="spec-row-head">
        <button
          ref={(el) => {
            if (el) rowBtns.current.set(r.key, el);
            else rowBtns.current.delete(r.key);
          }}
          type="button"
          className="spec-row-btn"
          aria-expanded={isOpen}
          aria-controls={isOpen ? `${uid}-${r.key}` : undefined}
          aria-label={t('sen.change', { name: r.label, value: r.value })}
          onClick={() => toggle(r.key)}
          onKeyDown={(e) => {
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !isOpen) (e.preventDefault(), toggle(r.key));
          }}
          data-testid={`${ids}-${r.key}`}
        >
          <span className="ic" aria-hidden>
            <Icon name={r.icon} />
          </span>
          <span className="k">{r.label}</span>
          <span className="v" dir="auto">
            {r.value}
          </span>
          <span className="fwd" aria-hidden>
            <Icon name="chevRight" />
          </span>
        </button>
        {r.removable && (
          <button type="button" className="spec-x" aria-label={t('sen.remove', { name: r.label })} onClick={() => (onWord(r.key, pdef(r.key)!.addon!.off), open === r.key && setOpen(null))} data-testid={`${ids}-remove-${r.key}`}>
            <Icon name="close" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className={`spec-rows${props.compact ? ' compact' : ''}`}>
      {sizes.length > 0 && (
        <div className="spec-dims" style={{ gridTemplateColumns: `repeat(${sizes.length}, minmax(0, 1fr))` }}>
          {sizes.map((k) => {
            const d = pdef(k)!;
            return (
              <div key={k} className="spec-dim" onBlur={() => setSizeKey(null)}>
                <span className="n">
                  {numberWord(k, d, 'dim')}
                  <small>{t('unit.mm')}</small>
                </span>
                <span className="l" aria-hidden>
                  {t(d.label)}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {asOpts.length > 1 && (
        <div className="spec-seg spec-as" role="radiogroup" aria-label={t(pdef('sizeAs')!.label)}>
          {asOpts.map((v) => (
            <button key={String(v)} type="button" role="radio" aria-checked={p.sizeAs === v} onClick={() => v !== p.sizeAs && onWord('sizeAs', v)} data-testid={`${ids}-sizeAs-opt-${v}`}>
              {cardText(t, def, 'sizeAs', v)}
            </button>
          ))}
        </div>
      )}
      <div className="spec-list" data-testid={`${ids}-spec-list`}>
        {rows.map((r) => (
          <div key={r.key} className={`spec-li${open === r.key ? ' open' : ''}`} data-testid={r.clause ? `${ids}-clause-${r.key}` : `${ids}-row-${r.key}`}>
            {rowHead(r)}
            {open === r.key && (
              <div
                className="spec-panel"
                id={`${uid}-${r.key}`}
                role="group"
                aria-label={r.label}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') (e.preventDefault(), closeRow());
                }}
              >
                {panel(r)}
              </div>
            )}
          </div>
        ))}
        {more.length > 0 && (
          <div className={`spec-li spec-add${open === 'more' ? ' open' : ''}`}>
            <div className="spec-row-head">
              <button
                ref={(el) => {
                  if (el) rowBtns.current.set('more', el);
                  else rowBtns.current.delete('more');
                }}
                type="button"
                className="spec-row-btn"
                aria-expanded={open === 'more'}
                aria-controls={open === 'more' ? `${uid}-more` : undefined}
                onClick={() => toggle('more')}
                data-testid={`${ids}-more`}
              >
                <span className="ic" aria-hidden>
                  <Icon name="plus" />
                </span>
                <span className="k">
                  <b>{t('ph.more.title')}</b>
                  <small>
                    {more
                      .slice(0, 4)
                      .map((d) => t(d.label))
                      .join(' · ')}
                    {more.length > 4 ? ' …' : ''}
                  </small>
                </span>
                <span className="fwd" aria-hidden>
                  <Icon name="chevRight" />
                </span>
              </button>
            </div>
            {open === 'more' && (
              <div
                className="spec-panel"
                id={`${uid}-more`}
                role="group"
                aria-label={t('ph.more.title')}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') (e.preventDefault(), closeRow());
                }}
              >
                <ChoiceCards
                  key={JSON.stringify(p)}
                  name={t('ph.more.title')}
                  value=""
                  options={() => more.map((d) => d.key)}
                  text={(k) => t(pdef(String(k))!.label)}
                  icon={(k) => <Icon name={ADDON_ICON[String(k)] ?? 'plus'} />}
                  onPick={(k) => addOne(String(k))}
                  onClose={closeRow}
                  focus={focusOpen}
                  testId={`${ids}-more`}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** The words a spec sheet shows in rows (the settings card lists the rest as fields). */
export function keysInRows(t: ReturnType<typeof useT>, w: Words): Set<string> {
  const { sizes, asOpts } = sizesOf(t, w);
  const out = new Set<string>([...sizes, ...(asOpts.length ? ['sizeAs'] : [])]);
  for (const r of rowsOf(t, w)) {
    out.add(r.key);
    for (const k of r.keys) out.add(k);
    for (const k of extrasOf(t, w, r.key)) out.add(k);
  }
  for (const d of moreOf(w)) out.add(d.key);
  return out;
}

type Props = {
  m: MaterialProfile;
  value: SentenceValue;
  onChange: (v: SentenceValue, changes: Change[]) => void;
  /** Notes from outside (the material chosen made a word what it can be). */
  notes?: Change[];
  top?: ReactNode;
  actions?: ReactNode;
  picture?: [number, number];
};

/** The start screen's card: the name, the rows, the picture beside them, the note with Undo, the values and Start. */
export function SpecSheet(props: Props) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const { m, value } = props;
  const def = templateById(value.id)!;
  const p = value.params;
  const w: Words = useMemo(() => ({ def, params: p, m }), [def, p, m]);
  const [affects, setAffects] = useState<string[]>([]);
  const [planKey, setPlanKey] = useState<string | null>(null);
  const [notes, setNotes] = useState<Change[]>([]);
  const [prev, setPrev] = useState<SentenceValue | null>(null);
  const [refusedChoice, setRefusedChoice] = useState<MsgKey | null>(null);
  const [out, setOut] = useState<Readout | null>(null);
  const [built, setBuilt] = useState<Design | null>(null);
  const [busy, setBusy] = useState(false);
  const [pw, ph] = props.picture ?? [300, 210];

  useEffect(() => {
    if (props.notes?.length) setNotes(props.notes);
  }, [props.notes]);
  // the line of values and the picture, 150 ms after the last change
  useEffect(() => {
    setBusy(true);
    const h = setTimeout(() => {
      const r = readout(def, m, p);
      setOut(r);
      setBusy(false);
      setBuilt(r.design);
    }, 150);
    return () => clearTimeout(h);
  }, [def, m, p]);

  const change = (v: SentenceValue, changes: Change[]) => {
    setPrev(value);
    setRefusedChoice(null);
    setNotes(changes);
    props.onChange(v, changes);
  };
  const onWord: OnWord = (key, v) => {
    if (String(p[key]) === String(v)) return null;
    const r = choose(def, m, p, key, v);
    if ('refused' in r) {
      if (paramOf(def, key)?.type === 'choice') setRefusedChoice(r.refused.why ?? 'sen.why.engine');
      return { min: r.refused.min, max: r.refused.max, why: r.refused.why };
    }
    change({ id: def.id, params: r.params }, r.changes);
    return null;
  };
  // each preset at its own sizes (the list hangs on the board alone): worked out ahead, so the menu opens at once
  useEffect(() => {
    const h = window.setTimeout(() => void warmPresets(m), 300);
    return () => clearTimeout(h);
  }, [m]);
  const onEntry = (v: Value) => {
    const x = presetChoice(v, m);
    if (x) change({ id: x.id, params: x.params }, x.changes);
  };
  const undo = () => {
    if (!prev) return;
    props.onChange(prev, []);
    setPrev(null);
    setNotes([]);
    setRefusedChoice(null);
  };
  // the boards the open row is about, lit in the picture
  const lit = useMemo(() => (built ? litBoards(built, affects) : null), [built, affects]);
  const note = notes[notes.length - 1];

  const readoutLine = (
    <p className="sen-out spec-out" data-testid="sen-out">
      {busy || !out ? (
        t('sen.out.checking')
      ) : (
        <>
          {out.lines.map((l, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <bdi>{t(l.key, l.vars)}</bdi>
            </span>
          ))}
          {out.problem && (
            <span className="warn-text" data-testid="sen-problem">
              {' · '}
              {t('sen.out.problem', { issue: t(out.problem.key, out.problem.vars) })}
            </span>
          )}
        </>
      )}
    </p>
  );

  return (
    <div className="spec-card" data-testid="sentence" data-structure={def.id} lang={lang}>
      <div className="spec-side">
        <div className="sen-picture spec-picture" aria-label={t('sen.picture')} role="img" data-testid="sen-picture" data-lit={lit ? lit.size : undefined}>
          <StageLit.Provider value={lit}>
            <Preview3D design={built} fallback={built ? <FlatPicture d={built} w={pw} h={ph} /> : null} />
          </StageLit.Provider>
        </div>
        {planKey && hasCutPlan(m.id, planKey) && (
          <figure className="spec-plan" data-testid="spec-plan">
            <CutPlanOf matId={m.id} planKey={planKey} />
            <figcaption>{t('top.view2d')}</figcaption>
          </figure>
        )}
      </div>
      <fieldset className="spec-body">
        <legend className="sr-only">{t('sen.legend')}</legend>
        {props.top}
        <h2 className="spec-title" data-testid="spec-title">
          {entryTitle(t, structureValue(w))}
        </h2>
        <SpecRows w={w} onWord={onWord} onEntry={onEntry} onAffects={setAffects} onPlan={setPlanKey} />
        {refusedChoice && (
          <p className="sen-note spec-note warn" data-testid="sen-refused">
            <Icon name="alert" />
            <span>{t('sen.refusedChoice', { why: t(refusedChoice) })}</span>
          </p>
        )}
        {note && !refusedChoice && (
          <p className="sen-note spec-note" data-testid="sen-note">
            <Icon name="alert" />
            <span>{noteText(t, def, note)}</span>
            {prev && (
              <button type="button" className="spec-undo" onClick={undo} data-testid="sen-undo">
                {t('top.undo')}
              </button>
            )}
          </p>
        )}
        <div className="sr-only" aria-live="polite" data-testid="sen-live">
          {notes.map((c) => noteText(t, def, c)).join(' ')}
        </div>
        <div className="spec-foot">
          {readoutLine}
          {props.actions}
        </div>
      </fieldset>
    </div>
  );
}

