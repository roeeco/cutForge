// *Make it yours* (PHONE_SENTENCE_PLAN.md §2.4, milestones PS4–PS6): the steps as dots with names, Guided's own stage
// (a tap picks a space or a side), the sentence collapsed to one line (a tap goes back to it), the step's controls,
// and *Back* / *Next*. The steps are the design's (`stepsFor`); each holds the sentence's own words for its topic and
// Guided's hands-on actions. A change here and in the sentence is the same change, with the same notes and undo.
import { useEffect, useMemo } from 'react';
import { useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import type { ParamDef } from '../templates/types';
import { fmtNum } from '../i18n';
import { listOf } from '../sentence/resolve';
import { Icon } from '../ui/icons';
import { kindOf } from '../guided/box';
import { MoreAboutBox } from '../guided/steps/Build';
import { Decorate } from '../guided/steps/Decorate';
import { Send } from '../guided/steps/Send';
import { Stage } from './Stage';
import { PhoneTop } from './PhoneTop';
import { usePhone } from './state';
import { removeAddon, setWord } from './actions';
import { wordsOfDesign, type Words } from './words';
import { cardText, optText } from './text';
import { sheetAffects, SIZE_KEYS, SPACE_KEYS } from './sheets/PhoneSheets';
import { Notes, sentenceLine, sheetFor } from './PhoneSentence';
import { STEP_NAME, stepsFor, wordsOf, type StepId } from './steps';
import { InsideStep } from './steps/Inside';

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

/** An add-on's row: a switch puts it on (its first allowed way) or takes it off; on, a tap opens its choices. */
function AddonRow({ w, d }: { w: Words; d: ParamDef }) {
  const t = useT();
  const off = d.addon!.off;
  const v = w.params[d.key];
  const on = v !== off;
  const opts = useMemo(() => listOf(w.def, w.m, w.params, d.key).filter((x) => x !== off), [w, d.key, off]);
  if (!on && !opts.length) return null;
  const toggle = () => (on ? removeAddon(d.key) : setWord(d.key, opts[0]));
  return (
    <div className={`ph-toggle${on ? ' on' : ''}`} data-testid={`ph-addon-${d.key}`}>
      <button type="button" className="txt" onClick={() => (on && opts.length > 1 ? usePhone.getState().set({ sheet: sheetFor(d.key) }) : toggle())} data-testid={`ph-addon-${d.key}-open`}>
        {t(d.label)}
        <small dir="auto">{on ? optText(t, w.def, d.key, v) : t('ph.addon.off')}</small>
      </button>
      <button type="button" role="switch" aria-checked={on} aria-label={t(d.label)} className="ph-switch" onClick={toggle} data-testid={`ph-addon-${d.key}-switch`} />
    </div>
  );
}

/** A step made of the sentence's words: the sizes as one row, the spaces as one, the add-ons as switches. */
function WordsStep({ w, step, d }: { w: Words; step: StepId; d: Design }) {
  const t = useT();
  const words = wordsOf(w.def, w.m, w.params, step);
  const sizes = words.filter((x) => SIZE_KEYS.includes(x.key));
  const rest = words.filter((x) => !SIZE_KEYS.includes(x.key) && x.key !== 'sizeAs' && !(step !== 'inside' && SPACE_KEYS.includes(x.key)));
  const sizeText = sizes.map((x) => fmtNum(Number(w.params[x.key]))).join(' × ');
  return (
    <div className="ph-panel" data-testid={`ph-step-${step}-words`}>
      {sizes.length > 0 && (
        <button type="button" className="ph-row" onClick={() => usePhone.getState().set({ sheet: { kind: 'size' } })} data-testid="ph-row-size">
          <span className="txt">
            {t('ph.sheet.size')}
            <small>
              <bdi dir="ltr">
                {sizeText} {t('unit.mm')}
              </bdi>
              {w.params.sizeAs !== undefined && ` · ${cardText(t, w.def, 'sizeAs', w.params.sizeAs)}`}
            </small>
          </span>
          <span className="ph-fwd" aria-hidden>
            <Icon name="chevRight" />
          </span>
        </button>
      )}
      {rest.map((x) => (x.addon ? <AddonRow key={x.key} w={w} d={x} /> : <WordRow key={x.key} w={w} d={x} />))}
      {step === 'size' && kindOf(d) === 'box' && <p className="ph-hint">{t('ph.hint.arrows')}</p>}
      {step === 'extras' && kindOf(d) === 'box' && (
        <div className="ph-more-about">
          <MoreAboutBox d={d} />
        </div>
      )}
    </div>
  );
}

export function Wizard() {
  const t = useT();
  const d = useStore((s) => s.design);
  const w = useMemo(() => wordsOfDesign(d), [d]);
  const step = usePhone((s) => s.step);
  const sheet = usePhone((s) => s.sheet);
  const steps = useMemo(() => stepsFor(w?.def ?? null, d.material, w?.params ?? {}, d), [w, d]);
  const cur: StepId = steps.includes(step) ? step : steps[0];
  const i = steps.indexOf(cur);
  const affects = useMemo(() => sheetAffects(w, sheet), [w, sheet]);
  // the store's step: Guided's arrows, spaces and grips on the word steps and Inside; a tap on a side in Decorate
  useEffect(() => {
    const st = useStore.getState();
    const want = cur === 'decorate' || cur === 'send' ? 'details' : 'shape';
    if (st.step !== want || st.view !== '3d') st.setStep(want);
  }, [cur]);
  const go = (s: StepId) => usePhone.getState().set({ step: s, sheet: null, notes: [], flash: [], refused: null });
  const back = () => {
    const st = useStore.getState();
    if (st.view !== '3d') st.setView('3d');
    usePhone.getState().set({ screen: 'sentence', sheet: null, notes: [], refused: null });
  };
  return (
    <div className="ph-screen ph-wizard" data-testid="ph-wizard" data-step={cur}>
      <PhoneTop title={t('ph.make')} back={back} backLabel={t('ph.back.sentence')} />
      <nav className="ph-steps" aria-label={t('ph.steps')}>
        {steps.map((s, k) => (
          <button key={s} type="button" className={`ph-stp${k < i ? ' done' : ''}`} aria-current={s === cur ? 'step' : undefined} onClick={() => go(s)} data-testid={`ph-stp-${s}`}>
            <i>{k < i ? <Icon name="check" /> : k + 1}</i>
            {t(STEP_NAME[s])}
          </button>
        ))}
      </nav>
      <Stage live affects={affects} />
      <div className="ph-card">
        {w && (
          <button type="button" className="ph-summary" onClick={back} data-testid="ph-summary">
            <Icon name="pencil" />
            <span dir="auto">{sentenceLine(t, w)}</span>
          </button>
        )}
        <div className="ph-scroll">
          <Notes w={w} />
          {cur === 'inside' ? (
            <InsideStep w={w} d={d} />
          ) : cur === 'decorate' ? (
            <div className="ph-panel ph-guided" data-testid="ph-step-decorate">
              <Decorate bare />
            </div>
          ) : cur === 'send' ? (
            <div className="ph-panel ph-guided" data-testid="ph-step-send">
              <Send bare />
            </div>
          ) : w ? (
            <WordsStep w={w} step={cur} d={d} />
          ) : null}
        </div>
        <div className="ph-bottom ph-nav">
          <button type="button" className="ph-btn ghost" disabled={i <= 0} onClick={() => go(steps[i - 1])} data-testid="ph-prev">
            <span className="ph-back-ico">
              <Icon name="chevRight" />
            </span>
            {i > 0 ? t(STEP_NAME[steps[i - 1]]) : t('ph.prev')}
          </button>
          {i < steps.length - 1 ? (
            <button type="button" className="ph-btn primary" onClick={() => go(steps[i + 1])} data-testid="ph-next">
              {t(STEP_NAME[steps[i + 1]])}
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
