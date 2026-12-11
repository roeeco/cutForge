// The phone's setup screen (PHONE_SENTENCE_PLAN.md §2.2, milestone PS2; a spec sheet since 11 December 2026): the
// stage on top, then the sizes and a row a word, each opening its sheet; the add-ons as rows with ×, and *Add*; the
// last change's note with Undo; the line of values; *Make it yours* and *Get the file*.
import { useEffect, useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { fmtNum, type MsgKey } from '../i18n';
import { parts, clausesOf, readoutOf, slotsOf, type Readout } from '../sentence/model';
import { listOf, shownNow } from '../sentence/resolve';
import { issueVars } from '../model/names';
import { Icon } from '../ui/icons';
import { Stage } from './Stage';
import { PhoneTop } from './PhoneTop';
import { usePhone, type SheetOpen } from './state';
import { removeAddon, setWord } from './actions';
import { structureValue, wordsOfDesign, type Words } from './words';
import { cardText, entryText, entryTitle, noteText, optText, paramOf, shortText } from './text';
import { ADDON_ICON, moreOf, sheetAffects, SIZE_KEYS, SPACE_KEYS } from './sheets/PhoneSheets';
import { stepsFor } from './steps';

/** The sheet a word opens. */
export function sheetFor(key: string): SheetOpen {
  if (key === 'structure') return { kind: 'structure' };
  if (SIZE_KEYS.includes(key)) return { kind: 'size' };
  if (SPACE_KEYS.includes(key)) return { kind: 'spaces' };
  return { kind: 'word', key };
}

/** A word's value on its own: a choice's words, short (*Lid that lifts off*); a number with its unit. */
export function valueText(t: ReturnType<typeof useT>, w: Words, k: string): string {
  if (k === 'structure') return entryTitle(t, structureValue(w));
  const d = paramOf(w.def, k);
  if (!d) return '';
  const v = w.params[k];
  if (d.type === 'choice') return shortText(cardText(t, w.def, k, v));
  return `${fmtNum(Number(v), d.type === 'int' ? 0 : 1)}${d.type === 'number' ? ` ${t('unit.mm')}` : ''}`;
}

/** The icon of a row that is not an add-on. */
const WORD_ICON: Record<string, string> = { structure: 'box', shape: 'roundrect', sides: 'polygon' };

type Row = { key: string; label: string; value: string; icon: string; removable: boolean; keys: string[] };

/** The rows: what it is and its other words, then each add-on that is on (one row for all its words). */
function rowsOf(t: ReturnType<typeof useT>, w: Words): Row[] {
  const shown = (k: string) => {
    const d = paramOf(w.def, k);
    return !!d && shownNow(d, w.params, w.m);
  };
  const out: Row[] = [];
  for (const k of slotsOf(t(w.def.sentence!.main))) {
    if (SIZE_KEYS.includes(k) || k === 'sizeAs' || (k !== 'structure' && !shown(k))) continue;
    out.push({ key: k, label: k === 'structure' ? t('sen.structure') : t(paramOf(w.def, k)!.label), value: valueText(t, w, k), icon: WORD_ICON[k] ?? 'pencil', removable: false, keys: [k] });
  }
  for (const c of clausesOf(w.def, w.m, w.params)) {
    const d = paramOf(w.def, c.key);
    if (!d) continue;
    const slots = slotsOf(t(c.text)).filter(shown);
    const value =
      c.key === 'spacesBy'
        ? w.params.spacesBy === 'size'
          ? `${fmtNum(Number(w.params.sx))} × ${fmtNum(Number(w.params.sy))} ${t('unit.mm')}`
          : `${fmtNum(Number(w.params.nx))} × ${fmtNum(Number(w.params.ny))}`
        : (slots.length ? slots : [c.key]).map((k) => valueText(t, w, k)).join(' · ');
    out.push({ key: c.key, label: t(d.label), value, icon: ADDON_ICON[c.key] ?? WORD_ICON[c.key] ?? 'plus', removable: c.removable, keys: slots.length ? slots : [c.key] });
  }
  return out;
}

/**
 * The design as a spec sheet (the owner, 11 December 2026, from three mockups: *"go with A, with C's pictures in the
 * row sheets"*; the sentence is gone): the sizes as three large numbers with *inside / outside*, then a row a word —
 * its name, its value, a tap to its sheet (the choices as pictures) — the add-ons that are on as rows with their own
 * ×, and *Add* last. Nothing wraps word by word, so it reads the same however much is added.
 */
export function SpecSheet({ w, removable = true }: { w: Words; removable?: boolean }) {
  const t = useT();
  const flash = usePhone((s) => s.flash);
  const at = usePhone((s) => s.at);
  const main = slotsOf(t(w.def.sentence!.main));
  const shown = (k: string) => {
    const d = paramOf(w.def, k);
    return !!d && shownNow(d, w.params, w.m);
  };
  const sizes = SIZE_KEYS.filter((k) => main.includes(k) && shown(k));
  const asOpts = main.includes('sizeAs') && shown('sizeAs') ? listOf(w.def, w.m, w.params, 'sizeAs') : [];
  const rows = rowsOf(t, w);
  const more = moreOf(w);
  const open = (k: string) => usePhone.getState().set({ sheet: sheetFor(k) });
  const lit = (keys: string[]) => keys.some((k) => flash.includes(k));
  return (
    <div className="ph-spec" data-testid="ph-spec" data-structure={w.def.id}>
      {sizes.length > 0 && (
        <div className="ph-dims" style={{ gridTemplateColumns: `repeat(${sizes.length}, 1fr)` }}>
          {sizes.map((k) => {
            const d = paramOf(w.def, k)!;
            const text = fmtNum(Number(w.params[k]), d.type === 'int' ? 0 : 1);
            return (
              <button
                key={flash.includes(k) ? `${k}${at}` : k}
                type="button"
                className={`ph-dim${flash.includes(k) ? ' flash' : ''}`}
                aria-label={t('sen.change', { name: t(d.label), value: text })}
                onClick={() => usePhone.getState().set({ sheet: { kind: 'size' }, sizeKey: k })}
                data-testid={`ph-dim-${k}`}
              >
                <b>
                  <bdi dir="ltr">{text}</bdi>
                  <small>{t('unit.mm')}</small>
                </b>
                <span>{t(d.label)}</span>
              </button>
            );
          })}
        </div>
      )}
      {asOpts.length > 1 && (
        <div className="ph-seg ph-dims-as" role="radiogroup" aria-label={t(paramOf(w.def, 'sizeAs')!.label)}>
          {asOpts.map((v) => (
            <button key={String(v)} type="button" role="radio" aria-checked={w.params.sizeAs === v} onClick={() => v !== w.params.sizeAs && setWord('sizeAs', v)} data-testid={`ph-sizeAs-${v}`}>
              {cardText(t, w.def, 'sizeAs', v)}
            </button>
          ))}
        </div>
      )}
      <div className="ph-list">
        {rows.map((r) => (
          <div key={lit(r.keys) ? `${r.key}${at}` : r.key} className={`ph-li${lit(r.keys) ? ' flash' : ''}`} data-testid={`ph-spec-row-${r.key}`}>
            <button type="button" className="ph-li-open" aria-label={t('sen.change', { name: r.label, value: r.value })} onClick={() => open(r.key)} data-testid={`ph-spec-${r.key}`}>
              <span className="ic" aria-hidden>
                <Icon name={r.icon} />
              </span>
              <span className="k">{r.label}</span>
              <span className="v" dir="auto">
                {r.value}
              </span>
              <span className="ph-fwd" aria-hidden>
                <Icon name="chevRight" />
              </span>
            </button>
            {removable && r.removable && (
              <button type="button" className="ph-x" aria-label={t('sen.remove', { name: r.label })} onClick={() => removeAddon(r.key)} data-testid={`ph-remove-${r.key}`}>
                <Icon name="close" />
              </button>
            )}
          </div>
        ))}
        {more.length > 0 && (
          <button type="button" className="ph-li ph-li-add" onClick={() => usePhone.getState().set({ sheet: { kind: 'more' } })} data-testid="ph-more">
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
          </button>
        )}
      </div>
    </div>
  );
}

/** The sentence as a short line of its values (the wizard's summary under its stage, as the mockup's). */
export function summaryLine(t: ReturnType<typeof useT>, w: Words): string {
  const v = (k: string) => {
    const d = paramOf(w.def, k);
    return d && shownNow(d, w.params, w.m) ? w.params[k] : undefined;
  };
  const size = SIZE_KEYS.map(v).filter((x) => x !== undefined);
  const bits = [entryText(t, structureValue(w), structureValue(w))];
  if (size.length) bits.push(`${size.map((x) => fmtNum(Number(x))).join('×')} ${t('unit.mm')}`);
  for (const c of clausesOf(w.def, w.m, w.params)) {
    const d = paramOf(w.def, c.key);
    if (!d) continue;
    if (c.key === 'spacesBy') bits.push(w.params.spacesBy === 'size' ? `${fmtNum(Number(w.params.sx))}×${fmtNum(Number(w.params.sy))} ${t('unit.mm')}` : t('ph.sum.spaces', { n: fmtNum(Number(w.params.nx)), m: fmtNum(Number(w.params.ny)) }));
    else if (d.type === 'choice') bits.push(optText(t, w.def, c.key, w.params[c.key]));
  }
  return bits.join(' · ');
}

/** The sentence as one plain line (the wizard's summary under its stage). */
export function sentenceLine(t: ReturnType<typeof useT>, w: Words): string {
  const word = (k: string): string => {
    if (k === 'structure') return entryText(t, structureValue(w), structureValue(w));
    const d = paramOf(w.def, k);
    if (!d || !shownNow(d, w.params, w.m)) return '';
    return d.type === 'choice' ? optText(t, w.def, k, w.params[k]) : fmtNum(Number(w.params[k]), d.type === 'int' ? 0 : 1);
  };
  const say = (s: string) => parts(s).map((x) => ('slot' in x ? word(x.slot) : x.text)).join('');
  return (say(t(w.def.sentence!.main)) + clausesOf(w.def, w.m, w.params).map((c) => t('sen.join') + say(t(c.text))).join('') + t('sen.end')).replace(/\s+/g, ' ').trim();
}

/** The line of values of the design as it is, 150 ms after the last change. */
export function useReadout(d: Design, w: Words | null): Readout | null {
  const [out, setOut] = useState<Readout | null>(null);
  useEffect(() => {
    const h = setTimeout(() => setOut(readoutOf(d, w?.params ?? {})), 150);
    return () => clearTimeout(h);
  }, [d, w]);
  return out;
}

/** The last change's note, with Undo; or why the last change was refused. */
export function Notes({ w }: { w: Words | null }) {
  const t = useT();
  const notes = usePhone((s) => s.notes);
  const refused = usePhone((s) => s.refused);
  const g = useStore((s) => s.guidedNote);
  const note = notes[notes.length - 1];
  useEffect(() => {
    if (!g) return;
    const h = setTimeout(() => useStore.getState().guidedNote?.at === g.at && useStore.setState({ guidedNote: null }), 5000);
    return () => clearTimeout(h);
  }, [g]);
  return (
    <>
      {g && (
        <p className="ph-note warn" role="status" data-testid="g-note" data-key={g.key}>
          <Icon name="alert" />
          <span>{t(g.key, { ...g.vars, ...(g.why && g.whyDesign ? { why: t(g.why.key, issueVars(g.whyDesign, g.why, t)) } : {}) })}</span>
        </p>
      )}
      {refused && !g && (
        <p className="ph-note warn" role="status" data-testid="ph-refused">
          <Icon name="alert" />
          <span>{t('sen.refusedChoice', { why: t(refused.key, refused.vars) })}</span>
        </p>
      )}
      {note && !refused && !g && (
        <p className="ph-note" data-testid="ph-note">
          <Icon name="alert" />
          <span>{noteText(t, w?.def ?? null, note)}</span>
          <button type="button" className="ph-undo" onClick={() => (useStore.getState().undo(), usePhone.getState().set({ notes: [], flash: [] }))} data-testid="ph-note-undo">
            {t('top.undo')}
          </button>
        </p>
      )}
      <div className="sr-only" aria-live="polite">
        {notes.map((c) => noteText(t, w?.def ?? null, c)).join(' ')}
      </div>
    </>
  );
}

export function PhoneSentence() {
  const t = useT();
  const d = useStore((s) => s.design);
  const w = useMemo(() => wordsOfDesign(d), [d]);
  const sheet = usePhone((s) => s.sheet);
  const affects = useMemo(() => sheetAffects(w, sheet), [w, sheet]);
  const out = useReadout(d, w);
  const outside = out?.lines.find((l) => l.key === 'sen.out.outside');
  const rest = out?.lines.filter((l) => l.key !== 'sen.out.outside') ?? [];
  const toWizard = (last = false) => {
    const steps = stepsFor(w?.def ?? null, d.material, w?.params ?? {}, d);
    usePhone.getState().set({ screen: 'wizard', step: last ? 'send' : steps[0], sheet: null, notes: [], refused: null });
  };
  return (
    <div className="ph-screen ph-sentence-screen" data-testid="ph-sentence-screen">
      <PhoneTop title={w ? entryTitle(t, structureValue(w)) : d.name || t('top.untitled')} back={() => usePhone.getState().set({ screen: 'start', sheet: null })} backLabel={t('ph.back.start')} />
      <Stage affects={affects}>
        <span className="ph-chip hint" aria-hidden>
          <Icon name="persp" /> {t('ph.stage.turn')}
        </span>
        {outside && (
          <span className="ph-chip size" data-testid="ph-outside">
            <bdi dir="ltr">{t(outside.key, outside.vars)}</bdi>
          </span>
        )}
      </Stage>
      <div className="ph-card">
        <div className="ph-grab" aria-hidden />
        <div className="ph-scroll">
          {w ? <SpecSheet w={w} /> : <p className="ph-note-plain" data-testid="ph-no-words">{t('ph.noWords')}</p>}
          <Notes w={w} />
        </div>
        <div className="ph-bottom">
          <p className="ph-readout" data-testid="ph-readout">
            {!out ? (
              <span>{t('sen.out.checking')}</span>
            ) : (
              <>
                {rest.map((l, i) => (
                  <span key={i}>
                    <bdi>{t(l.key, l.vars)}</bdi>
                  </span>
                ))}
                <button type="button" className="mat" onClick={() => usePhone.getState().set({ sheet: { kind: 'material' } })} data-testid="ph-readout-material">
                  {t(d.material.nameKey as MsgKey)}
                </button>
                {out.problem && (
                  <span className="bad" data-testid="ph-problem">
                    {t('sen.out.problem', { issue: t(out.problem.key, issueVars(d, out.problem, t)) })}
                  </span>
                )}
              </>
            )}
          </p>
          <div className="ph-btns">
            <button type="button" className="ph-btn line" onClick={() => toWizard(true)} data-testid="ph-get-file">
              <Icon name="download" />
              {t('ph.getFile')}
            </button>
            <button type="button" className="ph-btn primary" onClick={() => toWizard()} data-testid="ph-make">
              {t('ph.make')}
              <span className="ph-flip">
                <Icon name="chevRight" />
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
