// Template choice for a new design, and the template's parameter controls
// (derived from its schema) in the inspector.
import { useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import { NumField, Stepper } from './NumField';
import { regenerate, restructure, templateById, type Lost } from '../templates/registry';
import type { Design } from '../model/types';
import { choose, optionsNow, shownNow, type Change } from '../sentence/resolve';
import { fmtNum, type MsgKey } from '../i18n';
import { siblingsOf, variantOfWords } from '../templates/catalogue';
import { isAlias, styleById, styleName, styleOf } from '../templates/styles';
import { builtFor } from '../templates/structures/box';
import { designPicture } from '../views/picture';
import { presetAssetUrl } from '../views/presetArt';
import { PresetThumb } from './PresetThumb';
import { standardOf } from '../standards/name';
import { StdCode } from './StdCode';
import { SpecRows, keysInRows } from '../sentence/SpecSheet';
import type { Words } from '../sentence/spec';
import type { NumRange } from '../sentence/NumberWord';
import { stdText } from '../standards/entries';

type Translate = ReturnType<typeof useT>;

export function lostText(t: ReturnType<typeof useT>, lost: Lost[]) {
  return t('tpl.lost', { list: lost.map((l) => t('tpl.lostItem', { n: l.shapes, panel: l.panel })).join(', ') });
}

/** One line for the settings card's header: the template's name and its first three sizes. */
export function templateSummary(t: Translate, d: Design): string | null {
  const tpl = d.template && templateById(d.template.id);
  if (!tpl || !d.template) return null;
  const sizes = tpl.params.filter((p) => p.type === 'number' && (!p.only || p.only.includes(d.material.kind))).slice(0, 3);
  const nums = sizes.map((p) => String(Math.round(Number(d.template!.params[p.key] ?? p.default) * 10) / 10));
  // a standard package says its name and code while its words are still that package (STANDARD_LIBRARY_PLAN.md L4)
  const std = standardOf(d);
  // a named kind says its name (a crate, not a box)
  const style = styleOf(tpl.id, d.template.params);
  return [std ? stdText(t, std.name, std.vars) : style && !isAlias(style) ? t(styleName(style)) : t(tpl.name), std?.code ?? '', nums.length ? `${nums.join(' × ')} ${t('unit.mm')}` : ''].filter(Boolean).join(' · ');
}

/** The template's sizes; `bare`: without its own heading (inside the settings card's collapsible section). */
export function TemplateSection({ bare = false }: { bare?: boolean }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const [lost, setLost] = useState<Lost[]>([]);
  // milestone 99: the same checks as the sentence; what a change dropped or moved, or why it was refused
  const [notes, setNotes] = useState<Change[]>([]);
  const [refused, setRefused] = useState<{ key: string; min: number; max: number; why?: MsgKey } | null>(null);
  const tpl = d.template && templateById(d.template.id);
  const params = d.template?.params;
  // the lists a word offers now (each can take a build to answer; worked out once per set of words)
  const lists = useMemo(() => (tpl && params ? Object.fromEntries(tpl.params.filter((p) => p.type === 'choice').map((p) => [p.key, optionsNow(p, params, d.material)])) : {}), [tpl, params, d.material]);
  // a template with a sentence shows its words as the start screen's rows (DESKTOP_SPEC_PLAN.md §6, question 1); the
  // words no row has stay fields under them
  const words: Words | null = useMemo(() => {
    if (!tpl?.sentence || !params) return null;
    const full: Record<string, number | string> = {};
    for (const p of tpl.params) full[p.key] = params[p.key] ?? p.default;
    return { def: tpl, params: full, m: d.material };
  }, [tpl, params, d.material]);
  const inRows = useMemo(() => (words ? keysInRows(t, words) : new Set<string>()), [words, t]);
  if (!tpl || !d.template || !params) return null;
  const set = (key: string, v: number | string): NumRange | null => {
    const st = useStore.getState();
    const c = choose(tpl, st.design.material, params, key, v);
    if ('refused' in c) {
      setRefused({ key, ...c.refused });
      return c.refused;
    }
    setRefused(null);
    const r = regenerate(st.design, c.params);
    st.apply((x) => {
      // replace the whole design (one undo step)
      Object.assign(x, JSON.parse(JSON.stringify(r.design)));
    });
    setLost(r.lost);
    setNotes(c.changes);
    return null;
  };
  const label = (key: string) => {
    const p = tpl.params.find((x) => x.key === key);
    return p ? t(p.label) : key;
  };
  const optText = (key: string, v: number | string) => {
    const p = tpl.params.find((x) => x.key === key);
    const o = p?.type === 'choice' ? p.options.find((x) => x.value === v) : undefined;
    return o ? t(o.card ?? o.label) : String(v);
  };
  const mm = t('unit.mm');
  // milestone 151: the other ways of the same thing (the card's variants), as pictures, the one it is picked
  const siblings = siblingsOf(d);
  const current = variantOfWords(tpl, params);
  const [variantsOpen, setVariantsOpen] = useState(false);
  const pick = (to: Record<string, number | string>, id = tpl.id) => {
    const st = useStore.getState();
    // (a plywood card's kind on another structure, PLYWOOD_PRESETS_PLAN.md P1)
    const r = id === tpl.id ? regenerate(st.design, to) : restructure(st.design, id, to);
    st.apply((x) => {
      Object.assign(x, JSON.parse(JSON.stringify(r.design)));
    });
    setLost(r.lost);
    setNotes([]);
    setRefused(null);
  };
  const currentVariant = siblings.find((s) => s.v.id === current?.v.id) ?? siblings[0];
  const currentVariantName = currentVariant
    ? currentVariant.v.style
      ? t(styleName(styleById(currentVariant.v.style)!))
      : t(templateById(currentVariant.id)?.word ?? tpl.word ?? tpl.name)
    : '';
  return (
    <div data-testid="template-section">
      <StdCode />
      {siblings.length > 0 && (
        <div className="field variant-summary-row">
          <div className="variant-current">
            {currentVariant && (
              <span className="variant-current-thumb">
                <PresetThumb
                  src={presetAssetUrl(d.material.id, `v:${currentVariant.v.id}`) ?? variantPicture(currentVariant.id, d.material, currentVariant.params)}
                  matId={d.material.id}
                  cutPlanKey={`v:${currentVariant.v.id}`}
                  width={54}
                  height={36}
                />
              </span>
            )}
            <span>{currentVariantName}</span>
          </div>
          <button type="button" className="link" aria-expanded={variantsOpen} onClick={() => setVariantsOpen((v) => !v)} data-testid="variant-change">
            {t(variantsOpen ? 'tpl.hideKinds' : 'tpl.changeKind')}
          </button>
        </div>
      )}
      {siblings.length > 0 && variantsOpen && (
        <div className="field pictures-field">
          <span className="label">{t('tpl.variant')}</span>
          <span className={`pictures n${Math.min(4, siblings.length)}`} role="radiogroup" aria-label={t('tpl.variant')} data-testid="variant-switch">
            {siblings.map((s) => (
              <VariantButton
                key={s.v.id}
                name={s.v.style ? t(styleName(styleById(s.v.style)!)) : t(templateById(s.id)?.word ?? tpl.word ?? tpl.name)}
                on={current?.v.id === s.v.id}
                src={presetAssetUrl(d.material.id, `v:${s.v.id}`) ?? variantPicture(s.id, d.material, s.params)}
                matId={d.material.id}
                cutPlanKey={`v:${s.v.id}`}
                onPick={() => current?.v.id !== s.v.id && pick(s.params, s.id)}
                testId={`variant-${s.v.id}`}
              />
            ))}
          </span>
        </div>
      )}
      {!bare && (
        <>
          <p className="kicker">{t('tpl.title')}</p>
          <div className="card-head">
            <h3>{t(tpl.name)}</h3>
          </div>
        </>
      )}
      {words && <SpecRows w={words} onWord={(k, v) => (String(words.params[k]) === String(v) ? null : set(k, v))} ids="tp" compact />}
      {tpl.params
        .filter((p) => shownNow(p, params, d.material) && !inRows.has(p.key))
        .map((p) =>
          p.type === 'choice' ? (
            <div className="field" key={p.key}>
              <label htmlFor={`tp-${p.key}`}>{t(p.label)}</label>
              <select
                id={`tp-${p.key}`}
                value={String(params[p.key] ?? p.default)}
                onChange={(e) => set(p.key, typeof p.default === 'number' ? Number(e.target.value) : e.target.value)}
                data-testid={`tp-${p.key}`}
              >
                {p.options.filter((o) => (lists[p.key] ?? []).includes(o.value) || o.value === params[p.key]).map((o) => (
                  <option key={String(o.value)} value={String(o.value)}>
                    {t(o.card ?? o.label)}
                  </option>
                ))}
              </select>
            </div>
          ) : p.type === 'int' ? (
            <Stepper
              key={p.key}
              label={t(p.label)}
              value={Number(params[p.key] ?? p.default)}
              min={p.min}
              max={p.max}
              onCommit={(v) => set(p.key, Math.round(v))}
              testId={`tp-${p.key}`}
            />
          ) : (
            <NumField
              key={p.key}
              label={t(p.label)}
              value={Number(params[p.key] ?? p.default)}
              unit={mm}
              min={p.min}
              max={p.max}
              onCommit={(v) => set(p.key, v)}
              testId={`tp-${p.key}`}
            />
          ),
        )}
      {bare ? (
        <p className="note" title={t('tpl.note')}>
          {t('tpl.noteShort')}
        </p>
      ) : (
        <p className="note">{t('tpl.note')}</p>
      )}
      {refused && (
        <p className="warn-text" data-testid="template-refused">
          {label(refused.key)}: {refused.max > refused.min ? t('sen.refused', { min: fmtNum(refused.min, 1), max: fmtNum(refused.max, 1), why: refused.why ? t(refused.why) : '' }) : t('sen.refusedChoice', { why: t(refused.why ?? 'sen.why.engine') })}
        </p>
      )}
      {notes.length > 0 && (
        <div className="template-notes" role="status" data-testid="template-notes">
          {notes.map((c, i) => (
            <p key={i} className="note">
              ⓘ {t('sen.note', { what: `${label(c.key)}: ${optText(c.key, c.to)}`, why: t(c.why) })}
            </p>
          ))}
        </div>
      )}
      {lost.length > 0 && (
        <p className="warn-text" data-testid="template-lost">
          {lostText(t, lost)}
        </p>
      )}
    </div>
  );
}

const variantPics = new Map<string, string | null>();
/** A variant's picture at the design's sizes, small (cached). */
export function variantPicture(id: string, m: Design['material'], params: Record<string, number | string>): string | null {
  const key = JSON.stringify([id, m.id, m.thickness, params]);
  if (!variantPics.has(key)) {
    let src: string | null = null;
    try {
      src = designPicture(builtFor(templateById(id)!, m, params), 96, 64);
    } catch {
      src = null;
    }
    if (variantPics.size > 120) variantPics.clear();
    variantPics.set(key, src);
  }
  return variantPics.get(key) ?? null;
}

function VariantButton(props: { name: string; on: boolean; src: string | null; matId?: string; cutPlanKey?: string; onPick: () => void; testId: string }) {
  return (
    <button type="button" role="radio" aria-checked={props.on} className={props.on ? 'on' : ''} title={props.name} onClick={props.onPick} data-testid={props.testId}>
      {props.src ? <PresetThumb src={props.src} matId={props.matId} cutPlanKey={props.cutPlanKey} width={96} height={64} /> : <span className="pic-blank" />}
      <span className="pic-label">{props.name}</span>
    </button>
  );
}

