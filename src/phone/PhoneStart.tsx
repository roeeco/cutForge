// The phone's start (PHONE_SENTENCE_PLAN.md §2.1, milestone PS2). Since 28 December 2026 it is the end of one continuous
// page: the landing (landing/Landing.tsx: what CutForge does, and what a large screen adds) scrolls into it, *Make
// something now* goes straight to it, and a phone with a design open, or in a class kept to one level, starts at it.
//
// The start itself: the material, chosen as on the computer (`MaterialPicker`), staying at the top while the gallery
// scrolls; then the sentence's first word as a gallery, picture cards in two columns under the catalogue's group
// headings, with a chip to each group. Only cards the material can make are shown (`sentenceEntries`, as the sentence
// lists them), found a few at a time (`sentenceEntriesSoon`: checking them all takes seconds on a phone, and the screen
// paints first). A tap opens the sentence with that card's words. *Keep working* goes back to the design open now.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useStore, useT } from '../store/store';
import { MATERIALS, DEFAULT_MATERIAL } from '../model/materials';
import { templateById } from '../templates/registry';
import { presetChoice, presetEntriesSoon } from '../templates/catalogue';
import { entryArtKey, presetAssetUrl } from '../views/presetArt';
import { picture } from '../sentence/picture';
import type { Value } from '../sentence/resolve';
import { designPicture } from '../views/picture';
import { Icon, Logo } from '../ui/icons';
import { MaterialPicker } from '../ui/MaterialPicker';
import { startFrom } from './actions';
import { usePhone } from './state';
import { entryBlurb, entryGroup, entryTitle } from './text';
import { LangSwitch } from './PhoneTop';
import { Landing, useStill } from './landing/Landing';
import { nightFrom } from './landing/motion';

/** Where the page is scrolled to for the start: its title just clear of the bar, its card's rounded top behind it. */
const topOf = (el: HTMLElement) => Math.max(0, el.offsetTop - 28);

export function PhoneStart() {
  const t = useT();
  const scroller = useRef<HTMLDivElement>(null);
  const maker = useRef<HTMLElement>(null);
  // a class kept to one level has none of what the landing shows
  const landing = useStore((s) => !s.viewPrefs.modeLocked);
  const still = useStill();
  // the bar's look, and whether *Make something now* is still needed: what the scroll changes, set only when it does
  const [at, setAt] = useState<'day' | 'night' | 'start'>('day');
  const started = useRef(false);
  const [jumping, setJumping] = useState(false);
  useLayoutEffect(() => {
    const sc = scroller.current, mk = maker.current;
    if (!sc || !mk) return;
    // a design is open: the student has been here, and wants the gallery (*Make something else*). A phone turned while
    // at the start stays at it: the landing is of another length on its side
    if (landing && (started.current || useStore.getState().design.order.length > 0)) sc.scrollTop = topOf(mk);
    const look = () => {
      const y = sc.scrollTop, top = topOf(mk);
      started.current = !landing || y > top - 8;
      setAt(started.current ? 'start' : y > nightFrom(sc) ? 'night' : 'day');
    };
    look();
    sc.addEventListener('scroll', look, { passive: true });
    return () => sc.removeEventListener('scroll', look);
  }, [landing, still]);
  const near = at === 'start';
  // straight there: a scroll through ten screens would only blur them, so the page dips out and in again
  const jump = () => {
    setJumping(true);
    setTimeout(() => {
      const sc = scroller.current, mk = maker.current;
      if (sc && mk) {
        sc.scrollTop = topOf(mk);
        mk.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
      }
      setJumping(false);
    }, 170);
  };
  return (
    <div className={`ph-screen ph-start${jumping ? ' jumping' : ''}`} data-testid="ph-start">
      <div className="ph-top ph-start-top" data-at={at}>
        <span className="ph-brand">
          <Logo />
          <span>{t('app.name')}</span>
        </span>
        <span className="ph-top-title" />
        <LangSwitch />
      </div>
      <div className="ph-start-scroll" ref={scroller} data-testid="ph-start-scroll">
        {landing && <Landing scroller={scroller} still={still} />}
        <Maker root={maker} scroller={scroller} />
      </div>
      {landing && (
        <div className="ph-go" data-at={at} data-hidden={near || undefined}>
          <button type="button" className="ph-btn primary" onClick={jump} tabIndex={near ? -1 : 0} aria-hidden={near || undefined} data-testid="ph-go">
            {t('land.go')}
            <Icon name="chevDown" />
          </button>
        </div>
      )}
    </div>
  );
}

/** The start: the material, and what to make in it. */
function Maker({ root, scroller }: { root: RefObject<HTMLElement | null>; scroller: RefObject<HTMLDivElement | null> }) {
  const t = useT();
  const open = useStore((s) => (s.design.order.length > 0 ? s.design : null));
  // the class's board first, and chosen at the start (PHONE_SENTENCE_PLAN.md §2.1); the others stay a tap away
  const cls = useStore((s) => s.viewPrefs.classMaterial ?? null);
  const mats = useMemo(() => (cls ? [cls, ...MATERIALS.filter((x) => x.id !== cls.id)] : MATERIALS), [cls]);
  const [matId, setMatId] = useState(() => (open ? open.material.id : (cls?.id ?? useStore.getState().viewPrefs.guidedMaterial ?? DEFAULT_MATERIAL.id)));
  const m = mats.find((x) => x.id === matId) ?? cls ?? DEFAULT_MATERIAL;
  // the cards, as they are found; `done` once the list is whole
  const [found, setFound] = useState<{ mat: string; entries: Value[]; done: boolean }>({ mat: m.id, entries: [], done: false });
  useEffect(() => {
    let live = true;
    setFound({ mat: m.id, entries: [], done: false });
    void presetEntriesSoon(m, undefined, (entries) => live && setFound({ mat: m.id, entries, done: false }), () => live).then(
      (entries) => live && entries && setFound({ mat: m.id, entries, done: true }),
    );
    return () => {
      live = false;
    };
  }, [m]);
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
      const art = entryArtKey(m, v);
      const staticUrl = art ? presetAssetUrl(m.id, art) : null;
      const r = staticUrl ? null : presetChoice(v, m);
      const src = staticUrl ?? (r ? picture(templateById(r.id)!, m, r.params, 200, 130) : null);
      setPics((p) => ({ ...p, [key]: src }));
      h = window.setTimeout(next, 0);
    };
    h = window.setTimeout(next, 30);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [entries, m]);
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

  // to a group, its heading clear of the bar and the material kept above it
  const toGroup = (i: number) => {
    const sc = scroller.current, g = root.current?.querySelectorAll<HTMLElement>('.ph-group-cards')[i], bar = root.current?.querySelector<HTMLElement>('.ph-pick');
    if (!sc || !g || !bar) return;
    const y = g.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    sc.scrollTo({ top: y - 56 - bar.offsetHeight - 6, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <section className="ph-maker" ref={root} aria-labelledby="ph-maker-title">
      <h2 id="ph-maker-title" tabIndex={-1}>
        {t('ph.start.title')}
      </h2>
      <p className="ph-lead">{t('ph.start.lead')}</p>
      {open && (
        <button type="button" className="ph-keep" onClick={() => usePhone.getState().set({ screen: 'sentence' })} data-testid="ph-keep">
          <span className="pic">{openPic && <img src={openPic} alt="" />}</span>
          <span className="txt">
            <b dir="auto">{open.name || t('top.untitled')}</b>
            <small>{t('ph.start.keep')}</small>
          </span>
          <span className="ph-fwd">
            <Icon name="chevRight" />
          </span>
        </button>
      )}
      <div className="ph-pick">
        <MaterialPicker materials={mats} value={m.id} onPick={(x) => setMatId(x.id)} testId="ph-start-mat-" triggerTestId="ph-start-mat" menuTestId="ph-start-mats" note={(x) => (x.id === cls?.id ? t('ph.start.class') : null)} />
        {groups.length > 1 && (
          <nav className="ph-jumps" aria-label={t('ph.start.groups')}>
            {groups.map((g, i) => (
              <button key={g.name} type="button" onClick={() => toGroup(i)}>
                {g.name}
              </button>
            ))}
          </nav>
        )}
      </div>
      <div aria-busy={!found.done}>
        {groups.map((g) => (
          <section key={g.name} className="ph-group-cards">
            <h3>{g.name}</h3>
            <div className="ph-grid2">
              {g.items.map((v) => (
                <button key={String(v)} type="button" className="ph-thing" onClick={() => startFrom(v, m)} data-testid={`ph-card-${v}`}>
                  <span className="pic">{pics[`${m.id}:${String(v)}`] ? <img src={pics[`${m.id}:${String(v)}`]!} alt="" loading="lazy" /> : null}</span>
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
    </section>
  );
}
