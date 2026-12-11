// *Make it yours* (PHONE_SENTENCE_PLAN.md §2.4, milestones PS4–PS6, PS9): the steps as chips with names, Guided's own
// stage (a tap picks a space or a side), the sentence as one short line of its values (a tap goes back to it), the
// step's controls in place as the mockup has them, and *Back* / *Next: Lid*. A swipe sideways goes to the next step or
// back. The steps are the design's (`stepsFor`); each holds the sentence's own words for its topic and Guided's
// hands-on actions. A change here and in the sentence is the same change, with the same notes and undo.
//
// In a step: the sizes are rows (the active one with its ruler), the step's main choice (the lid, the corners) its
// picture cards, other numbers their rows, add-ons switches with their icon; a choice with many options opens its sheet.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import type { ParamDef } from '../templates/types';
import { fmtNum } from '../i18n';
import { listOf, type Value } from '../sentence/resolve';
import { picture } from '../sentence/Sentence';
import { partRoles } from '../model/names';
import { Icon } from '../ui/icons';
import { boxTrayOf, kindOf } from '../guided/box';
import { MoreAboutBox } from '../guided/steps/Build';
import { Decorate } from '../guided/steps/Decorate';
import { Send } from '../guided/steps/Send';
import { Stage } from './Stage';
import { PhoneTop } from './PhoneTop';
import { usePhone } from './state';
import { removeAddon, setWord } from './actions';
import { wordsOfDesign, type Words } from './words';
import { cardText, optText } from './text';
import { ADDON_ICON, NumRowFor, offText, sheetAffects, SizeBody, SIZE_KEYS, SPACE_KEYS } from './sheets/PhoneSheets';
import { ChoiceGrid } from './sheets/ChoiceSheet';
import { Notes, sheetFor, summaryLine } from './PhoneSentence';
import { STEP_NAME, stepsFor, wordsOf, type StepId } from './steps';
import { InsideStep } from './steps/Inside';
import { SheetPicture } from './SheetPicture';

/** The boards a step is about, lit on its stage. */
const STEP_LIT: Partial<Record<StepId, string[]>> = { lid: ['lid'], inside: ['dividers'] };

/** Choices whose options are words, not things to picture. */
const NO_PICTURE = new Set(['sizeAs', 'spacesBy']);

/** A word's row: its name and value; a tap opens its sheet. */
function WordRow({ w, d }: { w: Words; d: ParamDef }) {
  const t = useT();
  const v = w.params[d.key];
  const text = d.type === 'choice' ? cardText(t, w.def, d.key, v) : `${fmtNum(Number(v), d.type === 'int' ? 0 : 1)}${d.type === 'number' ? ` ${t('unit.mm')}` : ''}`;
  return (
    <button type="button" className="ph-row" onClick={() => usePhone.getState().set({ sheet: sheetFor(d.key) })} data-testid={`ph-row-${d.key}`}>
      <span className="txt">
        {t(d.label)}
        <small dir="auto">{text}</small>
      </span>
      <span className="ph-fwd" aria-hidden>
        <Icon name="chevRight" />
      </span>
    </button>
  );
}

/** An add-on's row: its icon, its name and what it is now; a switch puts it on (its first allowed way) or takes it
 *  off; on, a tap on its name opens its choices. */
function AddonRow({ w, d, order = 0 }: { w: Words; d: ParamDef; order?: number }) {
  const t = useT();
  const off = d.addon!.off;
  const v = w.params[d.key];
  const on = v !== off;
  const opts = useMemo(() => listOf(w.def, w.m, w.params, d.key).filter((x) => x !== off), [w, d.key, off]);
  // its picture, put on (the way it is, or its first way), drawn once the step has painted: each is a build
  const [src, setSrc] = useState<string | null>(null);
  const shownAs = on ? v : opts[0];
  useEffect(() => {
    if (shownAs === undefined) return;
    const h = setTimeout(() => setSrc(picture(w.def, w.m, { ...w.params, [d.key]: shownAs }, 112, 84)), 60 + order * 40);
    return () => clearTimeout(h);
  }, [w, d.key, shownAs, order]);
  if (!on && !opts.length) return null;
  const toggle = () => (on ? removeAddon(d.key) : setWord(d.key, opts[0]));
  return (
    <div className={`ph-toggle${on ? ' on' : ''}`} data-testid={`ph-addon-${d.key}`}>
      <span className={`ph-addpic${src ? ' pic' : ''}`} aria-hidden>
        {src ? <img src={src} alt="" /> : <Icon name={ADDON_ICON[d.key] ?? 'plus'} />}
      </span>
      <button type="button" className="txt" onClick={() => (on && opts.length > 1 ? usePhone.getState().set({ sheet: sheetFor(d.key) }) : toggle())} data-testid={`ph-addon-${d.key}-open`}>
        {t(d.label)}
        <small dir="auto">
          {on ? optText(t, w.def, d.key, v) : offText(t, w, d.key)}
          {on && opts.length > 1 && <Icon name="chevDown" />}
        </small>
      </button>
      <button type="button" role="switch" aria-checked={on} aria-label={t(d.label)} className="ph-switch" onClick={toggle} data-testid={`ph-addon-${d.key}-switch`} />
    </div>
  );
}

/** How many picture cards a choice shows in place (the rest are a tap away, in its sheet). */
const IN_PLACE = 4;

/** A choice in place: its picture cards (or a segmented control when its options are words); a long list shows its
 *  first few and the one chosen, and *More kinds* opens the whole list. */
function ChoiceHere({ w, d }: { w: Words; d: ParamDef }) {
  const t = useT();
  const off = d.addon?.off;
  const v = w.params[d.key] as Value;
  const all = useMemo(() => listOf(w.def, w.m, w.params, d.key), [w, d.key]);
  // the first few, the chosen one kept among them
  const cards = all.length <= IN_PLACE + 1 || all.slice(0, IN_PLACE).includes(v) ? all.slice(0, all.length <= IN_PLACE + 1 ? all.length : IN_PLACE) : [...all.slice(0, IN_PLACE - 1), v];
  return (
    <section className="ph-sec" data-testid={`ph-here-${d.key}`}>
      <h5>{t(d.label)}</h5>
      <ChoiceGrid
        // drawn again when the words change: the options and their pictures follow the design
        key={d.key + JSON.stringify(w.params) + w.m.id}
        title={t(d.label)}
        value={v}
        options={() => cards}
        text={(x) => (off !== undefined && x === off ? offText(t, w, d.key) : cardText(t, w.def, d.key, x))}
        picture={NO_PICTURE.has(d.key) ? undefined : (x) => picture(w.def, w.m, { ...w.params, [d.key]: x }, 160, 112)}
        onPick={(x) => (x === v ? undefined : off !== undefined && x === off ? removeAddon(d.key) : setWord(d.key, x))}
        testId={`ph-here-${d.key}`}
      />
      {cards.length < all.length && (
        <button type="button" className="ph-here-more" onClick={() => usePhone.getState().set({ sheet: sheetFor(d.key) })} data-testid={`ph-here-${d.key}-more`}>
          {t('ph.here.more')}
          <Icon name="chevRight" />
        </button>
      )}
    </section>
  );
}

/** *Open the lid* / *Close the lid* (*Put the lid on* / *Take it off* for one that lifts off), shown on the stage. */
function LidPose({ d, w }: { d: Design; w: Words | null }) {
  const t = useT();
  const tray = boxTrayOf(d);
  const shut = useStore((s) => (tray ? !!s.lidShut[tray] : false));
  const hasLid = useMemo(() => [...partRoles(d).values()].some((r) => r === 'lid'), [d]);
  if (!tray || !hasLid) return null;
  const liftoff = w?.params.lid === 'liftoff';
  return (
    <button type="button" className="ph-chip-btn ph-lidpose" aria-pressed={shut} onClick={() => useStore.getState().setLidShut(tray, !shut)} data-testid="ph-lid-pose">
      <Icon name="closure" />
      {t(liftoff ? (shut ? 'lid.takeOff' : 'lid.putOn') : shut ? 'lid.open' : 'lid.close')}
    </button>
  );
}

/** A step made of the sentence's words. */
function WordsStep({ w, step, d }: { w: Words; step: StepId; d: Design }) {
  const t = useT();
  const words = wordsOf(w.def, w.m, w.params, step);
  const sizes = words.filter((x) => SIZE_KEYS.includes(x.key));
  const rest = words.filter((x) => !SIZE_KEYS.includes(x.key) && x.key !== 'sizeAs' && !(step !== 'inside' && SPACE_KEYS.includes(x.key)));
  // the step's main choice, in place (the lid's kinds, the shape): the lid in *Lid*, else the first choice word of
  // *Size* and *Lid* with a few options
  const main =
    step === 'size' || step === 'lid'
      ? (rest.find((x) => x.key === 'lid') ?? rest.find((x) => x.type === 'choice' && listOf(w.def, w.m, w.params, x.key).length <= 8))
      : undefined;
  const addons = rest.filter((x) => x !== main && x.addon);
  const others = rest.filter((x) => x !== main && !x.addon);
  return (
    <div className="ph-panel" data-testid={`ph-step-${step}-words`}>
      {sizes.length > 0 && (
        <section className="ph-sec" data-testid="ph-row-size">
          <h5>{t('ph.sheet.size')}</h5>
          <SizeBody w={w} />
          {step === 'size' && kindOf(d) === 'box' && <p className="ph-hint">{t('ph.hint.arrows')}</p>}
        </section>
      )}
      {main && <ChoiceHere w={w} d={main} />}
      {step === 'lid' && <LidPose d={d} w={w} />}
      {others.length > 0 && (
        <section className="ph-sec">
          {!main && sizes.length === 0 && <h5>{t(STEP_NAME[step])}</h5>}
          {others.map((x) => (x.type === 'choice' ? <WordRow key={x.key} w={w} d={x} /> : <NumRowFor key={x.key} w={w} k={x.key} />))}
        </section>
      )}
      {addons.length > 0 && (
        <section className="ph-sec">
          <h5>{t(step === 'extras' ? 'ph.more.title' : 'ph.more.also')}</h5>
          {addons.map((x, k) => (
            <AddonRow key={x.key} w={w} d={x} order={k} />
          ))}
        </section>
      )}
      {step === 'extras' && kindOf(d) === 'box' && (
        <div className="ph-more-about">
          <MoreAboutBox d={d} />
        </div>
      )}
    </div>
  );
}

/** A swipe sideways on the step: the next step (towards the reading direction's end) or the one before. */
function useSwipe(go: (by: 1 | -1) => void, rtl: boolean) {
  const at = useRef<{ x: number; y: number; t: number } | null>(null);
  // where a sideways drag means something else: rulers, rows that scroll sideways, the stage
  const skip = (el: EventTarget | null) => !!(el as HTMLElement | null)?.closest?.('[role=slider], .ph-mats, .g-bare-bar, .ph-steps, input, textarea, .ph-stage');
  return {
    onPointerDown: (e: React.PointerEvent) => {
      at.current = e.pointerType === 'touch' && !skip(e.target) ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    },
    onPointerUp: (e: React.PointerEvent) => {
      const a = at.current;
      at.current = null;
      if (!a) return;
      const dx = e.clientX - a.x, dy = e.clientY - a.y;
      if (Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(dy) || performance.now() - a.t > 700) return;
      // a swipe to the left reads on in English, to the right in Hebrew
      go((dx < 0) !== rtl ? 1 : -1);
    },
    onPointerCancel: () => (at.current = null),
  };
}

export function Wizard() {
  const t = useT();
  const d = useStore((s) => s.design);
  const rtl = useStore((s) => s.lang === 'he');
  const w = useMemo(() => wordsOfDesign(d), [d]);
  const step = usePhone((s) => s.step);
  const sheet = usePhone((s) => s.sheet);
  const steps = useMemo(() => stepsFor(w?.def ?? null, d.material, w?.params ?? {}, d), [w, d]);
  const cur: StepId = steps.includes(step) ? step : steps[0];
  const i = steps.indexOf(cur);
  // what a sheet is about, else the step's boards (the lid in *Lid*, the dividers in *Inside*)
  const affects = useMemo(() => (sheet ? sheetAffects(w, sheet) : (STEP_LIT[cur] ?? [])), [w, sheet, cur]);
  const chips = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // the store's step: Guided's arrows, spaces and grips on the word steps and Inside; a tap on a side in Decorate
  useEffect(() => {
    const st = useStore.getState();
    const want = cur === 'decorate' || cur === 'send' ? 'details' : 'shape';
    if (st.step !== want || st.view !== '3d') st.setStep(want);
  }, [cur]);
  // the current step's chip in view, and the step from its top
  useEffect(() => {
    chips.current?.querySelector('[aria-current=step]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    body.current?.scrollTo({ top: 0 });
  }, [cur]);
  const go = (s: StepId) => usePhone.getState().set({ step: s, sheet: null, notes: [], flash: [], refused: null });
  const back = () => {
    const st = useStore.getState();
    if (st.view !== '3d') st.setView('3d');
    usePhone.getState().set({ screen: 'sentence', sheet: null, notes: [], refused: null });
  };
  const [under, setUnder] = useState(false);
  useEffect(() => setUnder(false), [cur]);
  const swipe = useSwipe((by) => {
    const n = steps[i + by];
    if (n) go(n);
  }, rtl);
  const next = steps[i + 1];
  return (
    <div className="ph-screen ph-wizard" data-testid="ph-wizard" data-step={cur}>
      <PhoneTop title={t('ph.make')} back={back} backLabel={t('ph.back.sentence')} />
      <nav ref={chips} className="ph-steps" aria-label={t('ph.steps')}>
        {steps.map((s, k) => (
          <button key={s} type="button" className={`ph-stp${k < i ? ' done' : ''}`} aria-current={s === cur ? 'step' : undefined} onClick={() => go(s)} data-testid={`ph-stp-${s}`}>
            <i>{k < i ? <Icon name="check" /> : k + 1}</i>
            {t(STEP_NAME[s])}
          </button>
        ))}
      </nav>
      <Stage live affects={affects} />
      {/* content scrolled up under the summary fades out, and the summary's lower edge takes the colour instead of
          a sliced-off button (the owner, 11 December 2026) */}
      <div className="ph-card" data-scrolled={under || undefined}>
        {w && (
          <button type="button" className="ph-summary" onClick={back} aria-label={t('ph.back.sentence')} data-testid="ph-summary">
            <Icon name="pencil" />
            <span dir="auto">{summaryLine(t, w)}</span>
          </button>
        )}
        <div ref={body} className="ph-scroll" onScroll={(e) => setUnder(e.currentTarget.scrollTop > 2)} {...swipe}>
          <Notes w={w} />
          {cur === 'inside' ? (
            <InsideStep w={w} d={d} />
          ) : cur === 'decorate' ? (
            <div className="ph-panel ph-guided" data-testid="ph-step-decorate">
              <Decorate bare />
            </div>
          ) : cur === 'send' ? (
            <div className="ph-panel ph-guided" data-testid="ph-step-send">
              <SheetPicture />
              <Send bare sheetView={false} />
            </div>
          ) : w ? (
            <WordsStep w={w} step={cur} d={d} />
          ) : null}
        </div>
        <div className="ph-bottom ph-nav">
          {i > 0 && (
            <button type="button" className="ph-btn ghost" onClick={() => go(steps[i - 1])} aria-label={t('ph.prevStep', { step: t(STEP_NAME[steps[i - 1]]) })} data-testid="ph-prev">
              <span className="ph-back-ico">
                <Icon name="chevRight" />
              </span>
              {t('ph.prev')}
            </button>
          )}
          {next ? (
            <button type="button" className="ph-btn primary" onClick={() => go(next)} data-testid="ph-next">
              <span>{t('ph.nextStep', { step: t(STEP_NAME[next]) })}</span>
              <span className="ph-fwd">
                <Icon name="chevRight" />
              </span>
            </button>
          ) : (
            <button type="button" className="ph-btn line" onClick={back} data-testid="ph-finish">
              <Icon name="check" />
              {t('ph.finish')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
