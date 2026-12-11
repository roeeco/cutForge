// The phone's sheets (PHONE_SENTENCE_PLAN.md §2.3, milestones PS1–PS2): whichever is open, for the design in the
// store. Choice words open picture cards; a number its row with the ruler; any size opens the three sizes together;
// the spaces their own sheet with a small top view; *+ more* the add-ons as tiles; the menu and the material.
import { useEffect, useMemo, useState } from 'react';
import { DividerPlan } from '../DividerPlan';
import { useStore, useT } from '../../store/store';
import type { Design } from '../../model/types';
import type { ParamDef } from '../../templates/types';
import { templateById } from '../../templates/registry';
import { listOf, rangeNow, shownNow, type Value } from '../../sentence/resolve';
import { addable, clausesOf, slotsOf } from '../../sentence/model';
import { picture } from '../../sentence/Sentence';
import { entryChoice, sentenceEntriesSoon } from '../../templates/catalogue';
import { MATERIALS } from '../../model/materials';
import { fmtNum, type MsgKey } from '../../i18n';
import { Icon } from '../../ui/icons';
import { spaces } from '../../guided/box';
import { usePhone } from '../state';
import { removeAddon, setEntry, setMaterial, setWord } from '../actions';
import { structureValue, wordsOfDesign, type Words } from '../words';
import { cardText, entryDetail, entryGroup, entryText, paramOf, shortText } from '../text';
import { ChoiceGrid, ChoiceSheet } from './ChoiceSheet';
import { NumberRow } from './NumberRow';
import { Sheet } from './Sheet';
import type { NumRange } from '../number';
import { leavePhone } from '../route';

/** Choices whose options are words, not things to picture. */
const NO_PICTURE = new Set(['sizeAs', 'spacesBy']);
import { SIZE_COLOUR, SIZE_KEYS, SPACE_KEYS } from './sizes';
export { SIZE_COLOUR, SIZE_KEYS, SPACE_KEYS };

const close = () => usePhone.getState().set({ sheet: null });

/** A number word's range now: its own first, the engine's (it can take builds) after the sheet has painted. */
function useRange(w: Words, d: ParamDef | undefined): NumRange {
  const own = d && 'min' in d ? { min: d.min, max: d.max } : { min: 0, max: 0 };
  const [r, setR] = useState<NumRange>(own);
  const key = JSON.stringify(w.params);
  useEffect(() => {
    if (!d) return;
    const h = setTimeout(() => {
      const x = rangeNow(w.def, d, w.params, w.m);
      setR({ min: x.min, max: x.max, why: x.why });
    }, 40);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, d?.key, w.def.id, w.m.id]);
  return r;
}

export function NumRowFor({ w, k, active, onActive, swatch, collapse }: { w: Words; k: string; active?: boolean; onActive?: () => void; swatch?: string; collapse?: boolean }) {
  const t = useT();
  const d = paramOf(w.def, k);
  const r = useRange(w, d);
  if (!d || d.type === 'choice') return null;
  return <NumberRow name={t(d.label)} value={Number(w.params[k])} int={d.type === 'int'} range={r} onCommit={(v) => setWord(k, v)} active={active} onActive={onActive} swatch={swatch} collapse={collapse} testId={`ph-num-${k}`} />;
}

export function shownKeys(w: Words, keys: string[]) {
  return keys.filter((k) => {
    const d = paramOf(w.def, k);
    return !!d && shownNow(d, w.params, w.m);
  });
}

/**
 * The sizes together: *inside / outside*, then a row each; the active one (the one tapped, its arrow on the stage)
 * has its ruler and range, the others only − value + (the mockup's).
 */
export function SizeBody({ w }: { w: Words }) {
  const t = useT();
  const keys = shownKeys(w, SIZE_KEYS);
  const want = usePhone((s) => s.sizeKey);
  const active = want && keys.includes(want) ? want : keys[0];
  const sizeAs = paramOf(w.def, 'sizeAs');
  const asShown = sizeAs && shownKeys(w, ['sizeAs']).length > 0;
  const asOpts = asShown ? listOf(w.def, w.m, w.params, 'sizeAs') : [];
  return (
    <>
      {asOpts.length > 1 && (
        <div className="ph-seg" role="radiogroup" aria-label={t(sizeAs!.label)}>
          {asOpts.map((v) => (
            <button key={String(v)} type="button" role="radio" aria-checked={w.params.sizeAs === v} onClick={() => setWord('sizeAs', v)} data-testid={`ph-sizeAs-${v}`}>
              {cardText(t, w.def, 'sizeAs', v)}
            </button>
          ))}
        </div>
      )}
      {keys.map((k) => (
        <NumRowFor key={k} w={w} k={k} active={active === k} onActive={() => usePhone.getState().set({ sizeKey: k })} swatch={SIZE_COLOUR[k]} collapse />
      ))}
    </>
  );
}

function SizeSheet({ w }: { w: Words }) {
  const t = useT();
  return (
    <Sheet title={t('ph.sheet.size')} onClose={close} tall testId="ph-sheet-size">
      <SizeBody w={w} />
    </Sheet>
  );
}

/** A top view of the spaces: the base and its dividers, as they are now. */
function MiniGrid({ d }: { d: Design }) {
  const ks = spaces(d);
  if (!ks.length) return null;
  const x0 = Math.min(...ks.map((k) => k.x0)), y0 = Math.min(...ks.map((k) => k.y0));
  const x1 = Math.max(...ks.map((k) => k.x1)), y1 = Math.max(...ks.map((k) => k.y1));
  const W = x1 - x0, H = y1 - y0;
  const pad = Math.max(W, H) * 0.06;
  return (
    <svg className="ph-minigrid" viewBox={`${x0 - pad} ${-(y1 + pad)} ${W + 2 * pad} ${H + 2 * pad}`} aria-hidden>
      <rect x={x0 - pad / 2} y={-(y1 + pad / 2)} width={W + pad} height={H + pad} rx={pad / 2} className="wall" />
      {ks.map((k, i) => (
        <rect key={i} x={k.x0} y={-k.y1} width={k.x1 - k.x0} height={k.y1 - k.y0} rx={pad / 4} className="space" />
      ))}
    </svg>
  );
}

/** The little plan, a tap away from the large one where the dividers move by hand. */
export function PlanButton({ d }: { d: Design }) {
  const t = useT();
  const [plan, setPlan] = useState(false);
  return (
    <>
      {plan && <DividerPlan onClose={() => setPlan(false)} />}
      <button type="button" className="ph-minigrid-btn" onClick={() => setPlan(true)} aria-label={t('ph.div.title')} data-testid="ph-divplan-open">
        <MiniGrid d={d} />
        <small>{t('ph.div.tap')}</small>
      </button>
    </>
  );
}

/** The spaces: by count or by size (or none, where the step shows it), the two numbers beside a top view, and the
 * size of each space as built. */
export function SpacesBody({ w, d, none = false }: { w: Words; d: Design; none?: boolean }) {
  const t = useT();
  const by = String(w.params.spacesBy ?? 'none');
  const opts = (shownKeys(w, ['spacesBy']).length ? listOf(w.def, w.m, w.params, 'spacesBy') : []).filter((v) => none || v !== 'none' || by === 'none');
  const ks = spaces(d);
  const ws = ks.map((k) => k.x1 - k.x0), ds = ks.map((k) => k.y1 - k.y0);
  const r1 = (v: number) => fmtNum(Math.round(v * 10) / 10);
  const same = ks.length > 0 && Math.max(...ws) - Math.min(...ws) < 0.11 && Math.max(...ds) - Math.min(...ds) < 0.11;
  const pick = (v: Value) => (v === 'none' ? removeAddon('spacesBy') : setWord('spacesBy', v));
  return (
    <>
      {opts.length > 1 && (
        <div className="ph-seg" role="radiogroup" aria-label={t('sen.spacesBy')}>
          {opts.map((v) => (
            <button key={String(v)} type="button" role="radio" aria-checked={by === v} onClick={() => pick(v)} data-testid={`ph-spacesBy-${v}`}>
              {v === 'none' ? t('ph.spaces.none') : cardText(t, w.def, 'spacesBy', v)}
            </button>
          ))}
        </div>
      )}
      {by !== 'none' && (
        <div className="ph-spaces">
          <div className="ph-spaces-rows">
            {shownKeys(w, by === 'size' ? ['sx', 'sy'] : ['nx', 'ny']).map((k) => (
              <NumRowFor key={k} w={w} k={k} collapse />
            ))}
          </div>
          {ks.length > 1 ? <PlanButton d={d} /> : <MiniGrid d={d} />}
        </div>
      )}
      {by !== 'none' && ks.length > 1 && (
        <p className="ph-each" data-testid="ph-spaces-each">
          {same ? t('ph.spaces.each', { w: r1(ws[0]), d: r1(ds[0]) }) : t('sen.out.spaceRange', { a: r1(Math.min(...ws, ...ds)), b: r1(Math.max(...ws, ...ds)) })}
        </p>
      )}
    </>
  );
}

function SpacesSheet({ w, d }: { w: Words; d: Design }) {
  const t = useT();
  return (
    <Sheet title={t('ph.sheet.spaces')} onClose={close} tall testId="ph-sheet-spaces">
      <SpacesBody w={w} d={d} />
    </Sheet>
  );
}

/** An add-on's icon on its tile. */
export const ADDON_ICON: Record<string, string> = { lid: 'closure', window: 'hole', finger: 'finger', handles: 'grow', stack: 'repack', rack: 'grid', cornerLock: 'lock', double: 'laminate', header: 'text', overhang: 'lean', spacesBy: 'divider', hanger: 'magnet', thumb: 'finger', tear: 'opCut', dust: 'fold', innerEars: 'tabslot', display: 'eye', backWall: 'wall', topFlaps: 'fold' };

/** An add-on's *off* in words (*no lid*), or *Off* where its option has no words of its own. */
export function offText(t: ReturnType<typeof useT>, w: Words, key: string): string {
  const p = paramOf(w.def, key);
  const off = p?.addon?.off;
  if (off === undefined) return t('ph.addon.off');
  const s = cardText(t, w.def, key, off);
  return s && s !== String(off) && !/^(none|off)$/i.test(s) ? s : t('ph.addon.off');
}

/** The add-ons that can be added now, as the sentence's *+ more* lists them. */
export function moreOf(w: Words): ParamDef[] {
  return addable(w.def, w.m, w.params).filter((d) => listOf(w.def, w.m, w.params, d.key).some((v) => v !== d.addon!.off));
}

function MoreSheet({ w }: { w: Words }) {
  const t = useT();
  const more = useMemo(() => moreOf(w), [w]);
  const add = (d: ParamDef) => {
    const opts = listOf(w.def, w.m, w.params, d.key).filter((v) => v !== d.addon!.off);
    if (!opts.length) return;
    const refused = setWord(d.key, opts[0]);
    if (refused) return close();
    // its choice sheet opens when there is more than one way to have it
    const next = d.key === 'spacesBy' ? ({ kind: 'spaces' } as const) : opts.length > 1 ? ({ kind: 'word', key: d.key } as const) : null;
    usePhone.getState().set({ sheet: next });
  };
  return (
    <Sheet title={t('ph.more.title')} onClose={close} testId="ph-sheet-more">
      {more.length ? (
        <div className="ph-tiles">
          {more.map((d) => (
            <button key={d.key} type="button" className="ph-tile" onClick={() => add(d)} data-testid={`ph-more-${d.key}`}>
              <Icon name={ADDON_ICON[d.key] ?? 'plus'} />
              <span>{t(d.label)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="ph-note-plain">{t('ph.more.none')}</p>
      )}
      <p className="ph-sheet-note">{t('ph.start.hidden')}</p>
    </Sheet>
  );
}

/** A material's picture: its cut edge close up (public/welcome). */
export const matPic = (nameKey: string) => `${import.meta.env.BASE_URL}welcome/${nameKey.replace(/^mat\./, 'mat-')}.jpg`;

function MaterialSheet({ d }: { d: Design }) {
  const t = useT();
  return (
    <Sheet title={t('start.material')} onClose={close} testId="ph-sheet-material">
      <div className="ph-matlist">
        {MATERIALS.map((m) => (
          <button key={m.id} type="button" className="ph-mat" aria-pressed={d.material.id === m.id} onClick={() => (setMaterial(m), close())} data-testid={`ph-mat-${m.id}`}>
            <img className="sw" src={matPic(m.nameKey)} alt="" />
            <span>{t(m.nameKey as MsgKey)}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function MenuSheet() {
  const t = useT();
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const item = (icon: string, label: string, go: () => void, testId: string, disabled = false) => (
    <button type="button" className="ph-menu-item" onClick={go} disabled={disabled} data-testid={testId}>
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
  return (
    <Sheet title={t('top.more')} onClose={close} testId="ph-sheet-menu">
      <div className="ph-menu">
        {item('undo', t('top.undo'), () => useStore.getState().undo(), 'ph-undo', !canUndo)}
        {item('redo', t('top.redo'), () => useStore.getState().redo(), 'ph-redo', !canRedo)}
        {item('material', t('start.material'), () => usePhone.getState().set({ sheet: { kind: 'material' } }), 'ph-menu-material')}
        {item('plus', t('ph.menu.new'), () => usePhone.getState().set({ sheet: null, screen: 'start' }), 'ph-menu-new')}
        {item('home', t('ph.menu.full'), leavePhone, 'ph-menu-full')}
      </div>
    </Sheet>
  );
}

export function PhoneSheets() {
  const t = useT();
  const sheet = usePhone((s) => s.sheet);
  const d = useStore((s) => s.design);
  const w = useMemo(() => wordsOfDesign(d), [d]);
  if (!sheet) return null;
  if (sheet.kind === 'menu') return <MenuSheet />;
  if (sheet.kind === 'material') return <MaterialSheet d={d} />;
  if (!w) return null;
  if (sheet.kind === 'size') return <SizeSheet w={w} />;
  if (sheet.kind === 'spaces') return <SpacesSheet w={w} d={d} />;
  if (sheet.kind === 'more') return <MoreSheet w={w} />;
  if (sheet.kind === 'structure') {
    const cur = structureValue(w);
    return (
      <ChoiceSheet
        title={t('sen.structure')}
        value={cur}
        options={(some, live) => sentenceEntriesSoon(w.m, w.params, cur, some, live)}
        text={(v) => entryText(t, v, cur)}
        detail={(v) => entryDetail(t, v, cur)}
        group={(v) => entryGroup(t, v)}
        picture={(v) => {
          const r = entryChoice(v, w.m, w.params, cur);
          return r ? picture(templateById(r.id)!, w.m, r.params, 160, 112) : null;
        }}
        onPick={setEntry}
        onClose={close}
        tall
        testId="ph-sheet-structure"
      />
    );
  }
  const p = paramOf(w.def, sheet.key);
  if (!p) return null;
  // the row's other words (*with {rails}, {rail} mm wide*): in the same sheet, under its pictures
  const clause = clausesOf(w.def, w.m, w.params).find((c) => c.key === p.key);
  const extras = clause ? slotsOf(t(clause.text)).filter((k) => k !== p.key && shownKeys(w, [k]).length > 0) : [];
  if (p.type !== 'choice' || extras.length)
    return (
      <Sheet title={t(p.label)} onClose={close} tall={p.type === 'choice'} testId={`ph-sheet-${p.key}`}>
        {p.type === 'choice' ? <WordChoices w={w} k={p.key} /> : <NumRowFor w={w} k={p.key} active />}
        {extras.map((k) => {
          const x = paramOf(w.def, k)!;
          return x.type === 'choice' ? (
            <section key={k} className="ph-sec">
              <h5>{t(x.label)}</h5>
              <WordChoices w={w} k={k} />
            </section>
          ) : (
            <NumRowFor key={k} w={w} k={k} />
          );
        })}
      </Sheet>
    );
  return (
    <ChoiceSheet
      key={p.key}
      title={t(p.label)}
      value={w.params[p.key] as Value}
      options={() => listOf(w.def, w.m, w.params, p.key)}
      text={(v) => optionText(t, w, p.key, v)}
      picture={NO_PICTURE.has(p.key) ? undefined : (v) => picture(w.def, w.m, { ...w.params, [p.key]: v }, 160, 112)}
      onPick={(v) => (p.addon && v === p.addon.off ? removeAddon(p.key) : setWord(p.key, v))}
      onClose={close}
      testId={`ph-sheet-${p.key}`}
    />
  );
}

/** An option's name on its card: short (*Lid that lifts off*), an add-on's *off* in its own words. */
export function optionText(t: ReturnType<typeof useT>, w: Words, key: string, v: Value): string {
  const p = paramOf(w.def, key);
  return p?.addon && v === p.addon.off ? shortText(offText(t, w, key)) : shortText(cardText(t, w.def, key, v));
}

/** A word's options as picture cards that stay open (a sheet with more than one word): drawn again as the words change. */
function WordChoices({ w, k }: { w: Words; k: string }) {
  const t = useT();
  const p = paramOf(w.def, k)!;
  return (
    <ChoiceGrid
      key={k + JSON.stringify(w.params) + w.m.id}
      title={t(p.label)}
      value={w.params[k] as Value}
      options={() => listOf(w.def, w.m, w.params, k)}
      text={(v) => optionText(t, w, k, v)}
      picture={NO_PICTURE.has(k) ? undefined : (v) => picture(w.def, w.m, { ...w.params, [k]: v }, 160, 112)}
      onPick={(v) => (v === w.params[k] ? undefined : p.addon && v === p.addon.off ? (removeAddon(k), close()) : setWord(k, v))}
      testId={`ph-sheet-${k}`}
    />
  );
}

/** The roles of the boards a sheet is about (the stage lights them). */
export function sheetAffects(w: Words | null, sheet: ReturnType<typeof usePhone.getState>['sheet']): string[] {
  if (!w || !sheet) return [];
  const of = (k: string) => paramOf(w.def, k)?.affects ?? [];
  if (sheet.kind === 'word') return of(sheet.key);
  if (sheet.kind === 'size') {
    const k = usePhone.getState().sizeKey;
    return k && SIZE_KEYS.includes(k) ? of(k) : [...new Set(SIZE_KEYS.flatMap(of))];
  }
  if (sheet.kind === 'spaces') return ['dividers'];
  return [];
}

