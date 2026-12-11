// The phone's start (PHONE_SENTENCE_PLAN.md §2.1, milestone PS2): the material as swatch chips in a row that scrolls
// sideways, then the sentence's first word as a gallery, picture cards in two columns under the catalogue's group
// headings. Only cards the material can make are shown (`sentenceEntries`, as the sentence lists them), found a few at
// a time (`sentenceEntriesSoon`: checking them all takes seconds on a phone, and the screen paints first). A tap opens
// the sentence with that card's words. *Keep working* goes back to the design open now.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, useT } from '../store/store';
import { MATERIALS, DEFAULT_MATERIAL } from '../model/materials';
import { fmtNum, type MsgKey } from '../i18n';
import { defaults, templateById } from '../templates/registry';
import { entryChoice, sentenceEntriesSoon, variantOfValue } from '../templates/catalogue';
import { presetAssetUrl } from '../views/presetArt';
import { picture } from '../sentence/picture';
import type { Value } from '../sentence/resolve';
import { designPicture } from '../views/picture';
import { Logo } from '../ui/icons';
import { startFrom } from './actions';
import { usePhone } from './state';
import { entryBlurb, entryGroup, entryTitle } from './text';
import { matPic } from './sheets/PhoneSheets';
import { LangSwitch } from './PhoneTop';

/** A material's short name without its thickness (*Corrugated*), shown over it on the chip. */
const matTitle = (s: string) => s.replace(/\s*[\d.,]+\s*(mm|מ״מ|מ"מ)\s*$/, '');
const short = (nameKey: string) => nameKey.replace(/^mat\./, 'mat.short.') as MsgKey;

export function PhoneStart() {
  const t = useT();
  const open = useStore((s) => (s.design.order.length > 0 ? s.design : null));
  // the class's board first, and chosen at the start (PHONE_SENTENCE_PLAN.md §2.1); the others stay a tap away
  const cls = useStore((s) => s.viewPrefs.classMaterial ?? null);
  const mats = useMemo(() => (cls ? [cls, ...MATERIALS.filter((x) => x.id !== cls.id)] : MATERIALS), [cls]);
  const [matId, setMatId] = useState(() => (open ? open.material.id : (cls?.id ?? useStore.getState().viewPrefs.guidedMaterial ?? DEFAULT_MATERIAL.id)));
  const m = mats.find((x) => x.id === matId) ?? cls ?? DEFAULT_MATERIAL;
  const base = useMemo(() => defaults(templateById('box')!), []);
  // the cards, as they are found; `done` once the list is whole
  const [found, setFound] = useState<{ mat: string; entries: Value[]; done: boolean }>({ mat: m.id, entries: [], done: false });
  useEffect(() => {
    let live = true;
    setFound({ mat: m.id, entries: [], done: false });
    void sentenceEntriesSoon(m, base, undefined, (entries) => live && setFound({ mat: m.id, entries, done: false }), () => live).then(
      (entries) => live && entries && setFound({ mat: m.id, entries, done: true }),
    );
    return () => {
      live = false;
    };
  }, [m, base]);
  const entries = found.mat === m.id ? found.entries : [];
  // the cards' pictures, one at a time after the gallery has painted, each drawn once
  const [pics, setPics] = useState<Record<string, string | null>>({});
  const drawn = useRef(new Set<string>());
  useEffect(() => {
    let live = true, h = 0;
    const next = () => {
      if (!live) return;
      const v = entries.find((x) => !drawn.current.has(`${m.id}:${String(x)}`));
      if (v === undefined) return;
      const key = `${m.id}:${String(v)}`;
      drawn.current.add(key);
      const at = variantOfValue(v);
      const staticUrl = at ? presetAssetUrl(m.id, at.card.id) : null;
      const r = staticUrl ? null : entryChoice(v, m, base);
      const src = staticUrl ?? (r ? picture(templateById(r.id)!, m, r.params, 200, 130) : null);
      setPics((p) => ({ ...p, [key]: src }));
      h = window.setTimeout(next, 0);
    };
    h = window.setTimeout(next, 30);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [entries, m, base]);
  const openPic = useMemo(() => {
    if (!open) return null;
    try {
      return designPicture(open, 160, 110);
    } catch {
      return null;
    }
  }, [open]);

  const groups: { name: string; items: Value[] }[] = [];
  for (const v of entries) {
    const g = entryGroup(t, v);
    const last = groups[groups.length - 1];
    if (last && last.name === g) last.items.push(v);
    else groups.push({ name: g, items: [v] });
  }

  return (
    <div className="ph-screen ph-start" data-testid="ph-start">
      <div className="ph-top">
        <span className="ph-brand">
          <Logo />
          <span>{t('app.name')}</span>
        </span>
        <span className="ph-top-title" />
        <LangSwitch />
      </div>
      <div className="ph-start-scroll">
        <h2>{t('ph.start.title')}</h2>
        <p className="ph-lead">{t('ph.start.lead')}</p>
        {open && (
          <button type="button" className="ph-keep" onClick={() => usePhone.getState().set({ screen: 'sentence' })} data-testid="ph-keep">
            <span className="pic">{openPic && <img src={openPic} alt="" />}</span>
            <span className="txt">
              <b dir="auto">{open.name || t('top.untitled')}</b>
              <small>{t('ph.start.keep')}</small>
            </span>
          </button>
        )}
        <p className="ph-label" id="ph-mat-label">
          {t('start.material')}
        </p>
        <div className="ph-mats" role="radiogroup" aria-labelledby="ph-mat-label">
          {mats.map((x) => (
            <button key={x.id} type="button" role="radio" className="ph-mat" aria-checked={x.id === m.id} aria-label={t(x.nameKey as MsgKey)} onClick={() => setMatId(x.id)} data-testid={`ph-start-mat-${x.id}`}>
              <img className="sw" src={matPic(x.nameKey)} alt="" />
              <span className="txt">
                <b>{matTitle(t(short(x.nameKey)))}</b>
                <small>{x.id === cls?.id ? t('ph.start.class') : `${fmtNum(x.thickness)} ${t('unit.mm')}`}</small>
              </span>
            </button>
          ))}
        </div>
        <p className="ph-label">{t('ph.start.what')}</p>
        <div aria-busy={!found.done}>
        {groups.map((g) => (
          <section key={g.name} className="ph-group-cards">
            <h3>{g.name}</h3>
            <div className="ph-grid2">
              {g.items.map((v) => (
                <button key={String(v)} type="button" className="ph-thing" onClick={() => startFrom(v, m, base)} data-testid={`ph-card-${v}`}>
                  <span className="pic">{pics[`${m.id}:${String(v)}`] ? <img src={pics[`${m.id}:${String(v)}`]!} alt="" /> : null}</span>
                  <b>{entryTitle(t, v)}</b>
                  {entryBlurb(t, v) && <span>{entryBlurb(t, v)}</span>}
                </button>
              ))}
            </div>
          </section>
        ))}
        </div>
        {found.done || found.mat !== m.id ? (
          <p className="ph-hidden-note">{t('ph.start.hidden')}</p>
        ) : (
          <p className="ph-finding" role="status" data-testid="ph-finding">
            <span className="ph-spin" aria-hidden="true" />
            {t('ph.start.finding')}
          </p>
        )}
      </div>
    </div>
  );
}
