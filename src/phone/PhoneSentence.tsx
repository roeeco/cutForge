// The sentence on the phone (PHONE_SENTENCE_PLAN.md §2.2, milestone PS2): the stage on top, then the sentence in
// large type with its words as pills (a thumb's size), each opening a sheet; the add-on clauses with × and *+ more*;
// the last change's note with Undo; the line of values; *Make it yours* and *Get the file*.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import { fmtNum, type MsgKey } from '../i18n';
import { parts, clausesOf, readoutOf, type Readout } from '../sentence/model';
import { shownNow } from '../sentence/resolve';
import { issueVars } from '../model/names';
import { Icon } from '../ui/icons';
import { Stage } from './Stage';
import { PhoneTop } from './PhoneTop';
import { usePhone, type SheetOpen } from './state';
import { removeAddon } from './actions';
import { structureValue, wordsOfDesign, type Words } from './words';
import { entryText, entryTitle, noteText, optText, paramOf } from './text';
import { ADDON_ICON, moreOf, sheetAffects, SIZE_KEYS, SPACE_KEYS } from './sheets/PhoneSheets';
import { STEP_NAME, STEP_ORDER, stepOf, stepsFor } from './steps';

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
      onClick={() => usePhone.getState().set({ sheet: sheetFor(k), ...(SIZE_KEYS.includes(k) ? { sizeKey: k } : {}) })}
      data-testid={`ph-pill-${k}`}
    >
      {num ? <bdi dir="ltr">{text}</bdi> : text}
    </button>
  );
}

/**
 * The sentence, kept readable however much is added (the owner, 10 December 2026: *"make the sentence much less
 * chaotic once add-ons are added"*). The thing and its size stay one short sentence; each add-on is a line of its
 * own under it, its words still pills, with its icon and its own ×, grouped by the wizard's steps (*Lid*, *Inside*,
 * *Extras*: `steps.ts`, so a new word finds its group by itself). *+ Add to it* ends the list.
 */
export function SentenceText({ w, removable = true }: { w: Words; removable?: boolean }) {
  const t = useT();
  const main = parts(t(w.def.sentence!.main));
  const clauses = clausesOf(w.def, w.m, w.params);
  const more = moreOf(w);
  const slot = (x: ReturnType<typeof parts>[number], i: number): ReactNode => ('slot' in x ? <Pill key={i} w={w} k={x.slot} /> : <span key={i}>{x.text}</span>);
  const stepOfClause = (key: string) => {
    const p = paramOf(w.def, key);
    return p ? stepOf(p) : 'extras';
  };
  // the clauses about the thing's size and shape (*with 6 sides*) stay in the sentence; the rest are lines
  const inline = clauses.filter((c) => stepOfClause(c.key) === 'size');
  const lines = clauses.filter((c) => stepOfClause(c.key) !== 'size');
  const groups = STEP_ORDER.map((s) => ({ s, cs: lines.filter((c) => stepOfClause(c.key) === s) })).filter((g) => g.cs.length > 0);
  const heads = lines.length > 1;
  return (
    <div className="ph-sen" data-testid="ph-sentence" data-structure={w.def.id}>
      <p className="ph-sentence">
        {main.map(slot)}
        {inline.map((c) => (
          <span key={c.key} className="ph-clause" data-testid={`ph-clause-${c.key}`}>
            {t('sen.join')}
            {parts(t(c.text)).map(slot)}
          </span>
        ))}
        {lines.length ? '' : t('sen.end')}
      </p>
      {groups.length > 0 && (
        <div className="ph-adds">
          {groups.map((g) => (
            <section key={g.s} className="ph-add-group" aria-label={t(STEP_NAME[g.s])}>
              {heads && <h5>{t(STEP_NAME[g.s])}</h5>}
              {g.cs.map((c) => (
                <div key={c.key} className="ph-add-row" data-testid={`ph-clause-${c.key}`}>
                  <button type="button" className="ph-add-ico" aria-label={t(paramOf(w.def, c.key)!.label)} onClick={() => usePhone.getState().set({ sheet: sheetFor(c.key) })} data-testid={`ph-add-open-${c.key}`}>
                    <Icon name={ADDON_ICON[c.key] ?? 'plus'} />
                  </button>
                  <p className="ph-add-text">{parts(t(c.text)).map(slot)}</p>
                  {removable && c.removable && (
                    <button type="button" className="ph-x" aria-label={t('sen.remove', { name: t(paramOf(w.def, c.key)!.label) })} onClick={() => removeAddon(c.key)} data-testid={`ph-remove-${c.key}`}>
                      <Icon name="close" />
                    </button>
                  )}
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
      {more.length > 0 && (
        <button type="button" className="ph-add-more" onClick={() => usePhone.getState().set({ sheet: { kind: 'more' } })} data-testid="ph-more">
          <span className="ph-add-ico">
            <Icon name="plus" />
          </span>
          <span className="txt">
            <b>{t('ph.more.title')}</b>
            <small>
              {more
                .slice(0, 3)
                .map((d) => t(d.label))
                .join(' · ')}
              {more.length > 3 ? ' …' : ''}
            </small>
          </span>
        </button>
      )}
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
