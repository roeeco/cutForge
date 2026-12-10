// The sentence on the phone (PHONE_SENTENCE_PLAN.md §2.2, milestone PS2): the stage on top, then the sentence in
// large type with its words as pills (a thumb's size), each opening a sheet; the add-on clauses with × and *+ more*;
// the last change's note with Undo; the line of values; *Make it yours* and *Get the file*.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { fmtNum } from '../i18n';
import { parts, clausesOf, readoutOf, type Readout } from '../sentence/model';
import { shownNow } from '../sentence/resolve';
import { issueVars } from '../model/names';
import { Icon } from '../ui/icons';
import { Stage } from './Stage';
import { PhoneTop } from './PhoneTop';
import { usePhone, type SheetOpen } from './state';
import { removeAddon } from './actions';
import { structureValue, wordsOfDesign, type Words } from './words';
import { entryText, noteText, optText, paramOf } from './text';
import { moreOf, sheetAffects, SIZE_KEYS, SPACE_KEYS } from './sheets/PhoneSheets';
import { stepsFor } from './steps';

/** The sheet a word opens. */
export function sheetFor(key: string): SheetOpen {
  if (key === 'structure') return { kind: 'structure' };
  if (SIZE_KEYS.includes(key)) return { kind: 'size' };
  if (SPACE_KEYS.includes(key)) return { kind: 'spaces' };
  return { kind: 'word', key };
}

/** A word of the sentence: a pill that opens its sheet. It flashes once when it changed by itself. */
export function Pill({ w, k }: { w: Words; k: string }) {
  const t = useT();
  const flash = usePhone((s) => s.flash.includes(k));
  const at = usePhone((s) => s.at);
  if (k === 'structure') {
    const v = structureValue(w);
    return (
      <button type="button" key={flash ? at : 0} className={`ph-pill${flash ? ' flash' : ''}`} aria-label={t('sen.change', { name: t('sen.structure'), value: entryText(t, v, v) })} onClick={() => usePhone.getState().set({ sheet: sheetFor(k) })} data-testid="ph-pill-structure">
        {entryText(t, v, v)}
      </button>
    );
  }
  const d = paramOf(w.def, k);
  if (!d || !shownNow(d, w.params, w.m)) return null;
  const v = w.params[k];
  const num = d.type !== 'choice';
  const text = num ? fmtNum(Number(v), d.type === 'int' ? 0 : 1) : optText(t, w.def, k, v);
  return (
    <button
      type="button"
      key={flash ? at : 0}
      className={`ph-pill${num ? ' num' : ''}${flash ? ' flash' : ''}`}
      aria-label={t('sen.change', { name: t(d.label), value: text })}
      onClick={() => usePhone.getState().set({ sheet: sheetFor(k) })}
      data-testid={`ph-pill-${k}`}
    >
      {num ? <bdi dir="ltr">{text}</bdi> : text}
    </button>
  );
}

/** The sentence: its main part and its clauses, the words as pills. `compact`: one line, no pills (the wizard's). */
export function SentenceText({ w, removable = true }: { w: Words; removable?: boolean }) {
  const t = useT();
  const main = parts(t(w.def.sentence!.main));
  const clauses = clausesOf(w.def, w.m, w.params);
  const more = moreOf(w);
  const slot = (x: ReturnType<typeof parts>[number], i: number): ReactNode => ('slot' in x ? <Pill key={i} w={w} k={x.slot} /> : <span key={i}>{x.text}</span>);
  return (
    <p className="ph-sentence" data-testid="ph-sentence" data-structure={w.def.id}>
      {main.map(slot)}
      {clauses.map((c) => (
        <span key={c.key} className="ph-clause" data-testid={`ph-clause-${c.key}`}>
          {t('sen.join')}
          {parts(t(c.text)).map(slot)}
          {removable && c.removable && (
            <button type="button" className="ph-x" aria-label={t('sen.remove', { name: t(paramOf(w.def, c.key)!.label) })} onClick={() => (c.key === 'spacesBy' ? removeAddon('spacesBy') : removeAddon(c.key))} data-testid={`ph-remove-${c.key}`}>
              <Icon name="close" />
            </button>
          )}
        </span>
      ))}
      {t('sen.end')}{' '}
      {more.length > 0 && (
        <button type="button" className="ph-pill more" onClick={() => usePhone.getState().set({ sheet: { kind: 'more' } })} data-testid="ph-more">
          {t('sen.more')}
        </button>
      )}
    </p>
  );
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
      <PhoneTop title={w ? entryText(t, structureValue(w), structureValue(w)) : d.name || t('top.untitled')} back={() => usePhone.getState().set({ screen: 'start', sheet: null })} backLabel={t('ph.back.start')} />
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
          {w ? <SentenceText w={w} /> : <p className="ph-note-plain" data-testid="ph-no-words">{t('ph.noWords')}</p>}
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
                {out.problem && (
                  <span className="bad" data-testid="ph-problem">
                    {t('sen.out.problem', { issue: t(out.problem.key, issueVars(d, out.problem, t)) })}
                  </span>
                )}
              </>
            )}
          </p>
          <div className="ph-btns">
            <button type="button" className="ph-btn primary" onClick={() => toWizard()} data-testid="ph-make">
              {t('ph.make')}
              <span className="ph-flip">
                <Icon name="chevRight" />
              </span>
            </button>
            <button type="button" className="ph-btn line" onClick={() => toWizard(true)} data-testid="ph-get-file">
              <Icon name="download" />
              {t('ph.getFile')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
