// The phone's landing page, above its start (the owner, 28 December 2026): one continuous scroll that shows what
// CutForge does and what a large screen adds. A closed box opens flat (fold.ts), the laser's lines are drawn on it, the
// flat net turns out to lie on a computer's screen, and the view goes round the app's modes there and comes back out
// (tour.ts); then things to start from pass by at three speeds, and the start itself (PhoneStart.tsx) comes up over them.
//
// Nothing here is state: React draws the page once, and the scroll moves it (motion.ts). With *less motion* asked for,
// the same page stands still.
import { memo, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useStore, useT } from '../../store/store';
import { Icon, Logo } from '../../ui/icons';
import { sampleImage } from '../../popup/sample';
import type { MsgKey } from '../../i18n';
import { BOARDS, CUT, NET, SCORE, THICK, type Board } from './fold';
import { K, poseBox, runStage, runWall } from './motion';
import { STAGE, STOPS } from './tour';
import './landing.css';

const file = (path: string) => `${import.meta.env.BASE_URL}${path}`;
const shot = (id: string, lang: string) => file(`landing/${id}-${lang}.webp`);

/** Is the page to stand still? When less motion is asked for, and on a phone turned on its side, too low for the stage. */
export function useStill(): boolean {
  const [q] = useState(() => (typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce), (max-height: 460px)') : null));
  const [still, setStill] = useState(!!q?.matches);
  useEffect(() => {
    const f = () => setStill(!!q?.matches);
    q?.addEventListener('change', f);
    return () => q?.removeEventListener('change', f);
  }, [q]);
  return still;
}

/** The page's address, for the computer: this one, without the phone's own part. */
const link = () => `${location.origin}${location.pathname}`;

// ---------- the box ----------

const kids = (id: string) => BOARDS.filter((b) => b.fold?.from === id);
const poly = (b: Board, flip: boolean) =>
  b.outline ? `polygon(${b.outline.map(([x, y]) => `${(flip ? b.at[2] - x : x) * K}px ${y * K}px`).join(',')})` : undefined;
const ORIGIN = { bottom: '50% 0', top: '50% 100%', left: '100% 50%', right: '0 50%' } as const;

function BoardEl({ b, from }: { b: Board; from?: Board }) {
  const style: CSSProperties = {
    left: (b.at[0] - (from ? from.at[0] : 0)) * K,
    top: (b.at[1] - (from ? from.at[1] : 0)) * K,
    width: b.at[2] * K,
    height: b.at[3] * K,
    transformOrigin: b.fold && ORIGIN[b.fold.side],
  };
  return (
    <div className="ld-board" data-board={b.id} style={style}>
      <i className="ld-in" style={{ clipPath: poly(b, false) }} />
      <i className="ld-out" style={{ clipPath: poly(b, true), transform: `translateZ(${-THICK * K}px) rotateY(180deg)` }}>
        {b.id === 'lid' && <Logo />}
      </i>
      {b.thick && ['t', 'r', 'b', 'l'].map((s) => <i key={s} className={`ld-edge ${s}`} style={{ [s === 't' || s === 'b' ? 'height' : 'width']: THICK * K }} />)}
      {kids(b.id).map((x) => (
        <BoardEl key={x.id} b={x} from={b} />
      ))}
    </div>
  );
}

/** The scene's element: the box, its shadow on the table, and the laser's lines over the flat net. */
function Box() {
  const base = BOARDS[0];
  return (
    <div className="ld-scene">
      <div className="ld-shadow" style={{ left: (base.at[0] - 60) * K, top: (base.at[1] - 40) * K, width: (base.at[2] + 120) * K, height: (base.at[3] + 110) * K, transform: `translateZ(${(-THICK - 1) * K}px)` }} />
      <BoardEl b={base} />
      <svg className="ld-lines" viewBox={NET.join(' ')} style={{ left: NET[0] * K, top: NET[1] * K, width: NET[2] * K, height: NET[3] * K }}>
        <path className="score" d={SCORE} />
        <path className="cut" d={CUT} pathLength={1} />
        <circle className="spot" r={9} />
        <circle className="spark" r={2.6} />
      </svg>
    </div>
  );
}

// ---------- the stage ----------

/** What goes by in front of the screen as each stop comes in. */
const FLOATS: Record<string, () => string> = {
  workshop: () => file('presets/ply-3/chest.webp'),
  shapes: () => file('presets/ply-3/finLantern.webp'),
  standards: () => file('presets/corr-1.6/mailer.webp'),
  popup: () => sampleImage('pine').url,
  automata: () => file('welcome/way-automata.svg'),
};

/** Two lines of text that come up under the screen and leave upward. */
function Caption({ id, head, line, children }: { id: string; head: MsgKey; line: MsgKey; children?: React.ReactNode }) {
  const t = useT();
  return (
    <div className="ld-cap" data-cap={id}>
      <h2>{t(head)}</h2>
      <p>{t(line, { name: t('app.name') })}</p>
      {children}
    </div>
  );
}

function ShareLink() {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = link();
    try {
      if (navigator.share) return await navigator.share({ title: t('app.name'), url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      /* the share sheet closed, or no clipboard: the address is on the page */
    }
  };
  return (
    <div className="ld-share">
      <button type="button" className="ph-btn" onClick={() => void share()} data-testid="land-share">
        <Icon name={copied ? 'check' : 'send'} />
        <span role="status">{t(copied ? 'land.copied' : 'land.share')}</span>
      </button>
      <code dir="ltr">{location.host}</code>
    </div>
  );
}

/** The pinned stage: the box, the computer, the captions, and what passes in front. */
function Stage({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const root = useRef<HTMLElement>(null);
  useEffect(() => (root.current && scroller.current ? runStage(root.current, scroller.current, lang) : undefined), [lang, scroller]);

  return (
    <section ref={root} className="ld-stage" style={{ height: `${STAGE * 100}cqh` }} aria-label={t('app.name')}>
      <div className="ld-pin">
        <div className="ld-specks" aria-hidden />
        <div className="ld-night" aria-hidden>
          <div className="ld-dots" />
        </div>
        <div className="ld-head">
          <h1>{t('land.title')}</h1>
          <p>{t('land.lead')}</p>
        </div>
        <div className="ld-boxwrap" aria-hidden dir="ltr">
          <Box />
        </div>
        <div className="ld-zone" aria-hidden dir="ltr">
          <div className="ld-monitor">
            <img src={shot('net', lang)} alt="" />
            {STOPS.map((s) => (
              <img key={s.id} data-shot={s.id} src={shot(s.id, lang)} alt="" decoding="async" fetchPriority="low" />
            ))}
          </div>
          <div className="ld-beam" />
          {STOPS.map((s) => (
            <img key={s.id} className="ld-float" data-float={s.id} src={FLOATS[s.id]()} alt="" />
          ))}
        </div>
        <div className="ld-caps">
          <Caption id="flat" head="land.flat" line="land.flat.line" />
          <Caption id="lines" head="land.lines" line="land.lines.line" />
          <Caption id="big" head="land.big" line="land.big.line" />
          {STOPS.map((s) => (
            <Caption key={s.id} id={s.id} head={s.title} line={s.line} />
          ))}
          <Caption id="back" head="land.back" line="land.back.line">
            <ShareLink />
          </Caption>
        </div>
      </div>
    </section>
  );
}

/** The same page with nothing moving: the box closed, then each mode as a picture and its words. */
function StillStage() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scene.current?.querySelector<HTMLElement>('.ld-scene');
    if (el) poseBox(el, 0, 1.3);
  }, []);
  return (
    <section className="ld-still" aria-label={t('app.name')}>
      <div className="ld-head">
        <h1>{t('land.title')}</h1>
        <p>{t('land.lead')}</p>
      </div>
      <div className="ld-still-box" ref={scene} aria-hidden dir="ltr">
        <Box />
      </div>
      <div className="ld-still-tour">
        <h2>{t('land.big')}</h2>
        <p>{t('land.big.line', { name: t('app.name') })}</p>
        {STOPS.map((s) => (
          <figure key={s.id}>
            <img src={shot(s.id, lang)} alt="" loading="lazy" />
            <figcaption>
              <h3>{t(s.title)}</h3>
              <p>{t(s.line)}</p>
            </figcaption>
          </figure>
        ))}
        <ShareLink />
      </div>
    </section>
  );
}

// ---------- things to start from ----------

const WALL: string[][] = [
  ['ply-3/slideBox', 'ply-3/heartBox', 'card-0.5/windowCarton', 'ply-3/rollTop', 'corr-1.6/counterDisplay', 'ply-3/castle', 'card-0.5/ringBox'],
  ['corr-1.6/mailer', 'ply-3/wavyPlanter', 'card-0.5/pillow', 'ply-3/drawerBox', 'corr-1.6/sub-rsc', 'ply-3/organiser'],
  ['corr-1.6/diceTower', 'ply-3/birdHouse', 'corr-1.6/gableBox', 'ply-3/starBox', 'card-0.5/gableBox', 'ply-3/bottleRack', 'ply-3/sub-flexBox'],
];
function Wall({ scroller, still }: { scroller: RefObject<HTMLDivElement | null>; still: boolean }) {
  const t = useT();
  const root = useRef<HTMLElement>(null);
  useEffect(() => (!still && root.current && scroller.current ? runWall(root.current, scroller.current) : undefined), [scroller, still]);
  return (
    <section className="ld-wall" ref={root}>
      <h2>{t('land.wall')}</h2>
      <p>{t('land.wall.line')}</p>
      <div className="ld-cols" aria-hidden dir="ltr">
        {WALL.map((c, i) => (
          <div key={i} className="ld-col">
            {c.map((x) => (
              <img key={x} src={file(`presets/${x}.webp`)} alt="" loading="lazy" width={420} height={280} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

/** The page above the start. Drawn once; the scroll moves it. */
export const Landing = memo(function Landing({ scroller, still }: { scroller: RefObject<HTMLDivElement | null>; still: boolean }) {
  return (
    <div className={`ld${still ? ' still' : ''}`} data-testid="landing">
      {still ? <StillStage /> : <Stage scroller={scroller} />}
      <Wall scroller={scroller} still={still} />
    </div>
  );
});
