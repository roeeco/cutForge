// What the scroll does to the landing page (Landing.tsx): each frame of it writes transforms and opacities straight to
// the elements, by the timeline in tour.ts and the box in fold.ts. Nothing here is React state.
import type { Lang } from '../../i18n';
import { NET, THICK, ease, foldAt, mix, range, viewAt } from './fold';
import { BACK, SCREEN, STAGE, STOPS, T, caption, kept, lookAt, netLook, wiped, type Look } from './tour';

/** The app's screen's part of the height, the words under it having the rest: less on a short phone, whose words need it. */
const zoneOf = (h: number) => (h < 640 ? 0.52 : 0.6);

/** The top bar over the page (px). */
const BAR = 56;
/** Page pixels a millimetre is laid out at; the scene is scaled down from it, so it stays sharp. */
export const K = 2;

/** Put the box at `p` (0 closed, 1 flat), `s` page pixels a millimetre, its middle at the scene's middle. */
export function poseBox(scene: HTMLElement, p: number, s: number) {
  const v = viewAt(p);
  const flat = ease(range(p, 0.2, 1));
  // the middle of what is seen: the base's while it is a box, the whole net's once it is flat
  const cx = mix(203.5, NET[0] + NET[2] / 2, flat), cy = mix(254, NET[1] + NET[3] / 2, flat), cz = mix(26, 0, flat);
  scene.style.transform = `scale(${(s / K).toFixed(4)}) rotateX(${v.rx.toFixed(2)}deg) rotateZ(${v.rz.toFixed(2)}deg) translate3d(${(-cx * K).toFixed(1)}px,${(-cy * K).toFixed(1)}px,${(-cz * K).toFixed(1)}px)`;
  for (const b of foldAt(p, v)) {
    const el = scene.querySelector<HTMLElement>(`[data-board="${b.id}"]`);
    if (!el) continue;
    el.style.transform = b.css;
    el.style.setProperty('--in', b.inner.toFixed(2));
    el.style.setProperty('--out', b.outer.toFixed(2));
  }
  const sh = scene.querySelector<HTMLElement>('.ld-shadow');
  if (sh) sh.style.opacity = (1 - flat).toFixed(2);
}

/** When each caption is up (screens scrolled). */
const CAPS: Record<string, readonly [number, number]> = {
  flat: [0.95, 1.72],
  lines: [1.75, 2.92],
  big: [3.08, T.first + 0.1],
  ...Object.fromEntries(STOPS.map((s, i) => [s.id, [T.first + i * T.each + 0.08, T.first + (i + 1) * T.each + 0.12]])),
  back: [BACK[0] + 0.25, 99],
};

/** Move the pinned stage with the scroll of `sc`; returns what stops it. */
export function runStage(el: HTMLElement, sc: HTMLElement, lang: Lang): () => void {
  const q = <E extends Element = HTMLElement>(s: string) => el.querySelector<E>(s)!;
  const scene = q('.ld-scene'), cut = q<SVGPathElement>('.cut'), score = q<SVGPathElement>('.score'), spot = q<SVGElement>('.spot'), spark = q<SVGElement>('.spark');
  const monitor = q('.ld-monitor'), night = q('.ld-night'), head = q('.ld-head'), beam = q('.ld-beam'), dots = q('.ld-dots'), specks = q('.ld-specks'), box = q('.ld-boxwrap');
  const shots = STOPS.map((s) => q<HTMLElement>(`[data-shot="${s.id}"]`));
  const caps = Object.entries(CAPS).map(([id, at]) => [q(`[data-cap="${id}"]`), at] as const);
  const floats = STOPS.map((s) => q(`[data-float="${s.id}"]`));
  const length = cut.getTotalLength();
  const rtl = lang === 'he' ? -1 : 1;
  let W = 0, H = 0, raf = 0, last = -1;

  const draw = () => {
    raf = 0;
    const u = sc.scrollTop / H;
    if (u === last) return;
    last = u;
    // past the stage: it is off the screen, nothing to move
    if (u > STAGE + 0.05) return;
    const zone = zoneOf(H) * H, wide = Math.min(W, 560);
    const mid = BAR + (zone - BAR) / 2;

    // the box, opening; then flat, the laser's lines drawn on it
    const p = range(u, T.open[0], T.open[1]);
    const flatS = Math.min((wide * 0.9) / NET[2], (zone - BAR - 24) / NET[3]);
    const inBox = u < T.out[0];
    box.style.visibility = inBox ? 'visible' : 'hidden';
    if (inBox) {
      const boxS = Math.min((wide * 0.92) / 232, (H * 0.44) / 170);
      poseBox(scene, p, mix(boxS, flatS, ease(range(p, 0.1, 0.72))));
      // closed, it stands in the middle of the space under the headline; flat, in the screen's place
      box.style.transform = `translate(${W / 2}px,${mix(H * 0.6, mid, ease(range(u, 0.1, 1.5))).toFixed(1)}px)`;
      const c = range(u, T.cut[0], T.cut[1]);
      cut.style.strokeDashoffset = String(1 - c);
      // (an undrawn line still leaves a dot where it starts)
      cut.style.opacity = c > 0 ? '1' : '0';
      score.style.opacity = String(range(u, T.score[0], T.score[1]));
      const at = cut.getPointAtLength(length * c), hot = c > 0 && c < 1 ? '1' : '0';
      for (const x of [spot, spark]) {
        x.setAttribute('transform', `translate(${at.x} ${at.y})`);
        x.style.opacity = hot;
      }
    }
    head.style.transform = `translateY(${(-u * H * 0.12).toFixed(1)}px)`;
    head.style.opacity = String(1 - range(u, 0.14, 0.38));
    head.style.visibility = u < 0.4 ? 'visible' : 'hidden';

    // the computer's screen, seen through the zone
    const on = range(u, T.screen[0], T.screen[1]);
    monitor.style.opacity = String(on);
    monitor.style.visibility = on > 0 ? 'visible' : 'hidden';
    const net = netLook(lang, (flatS * NET[2]) / W);
    // whole, the computer fits between the bar and the words with its stand
    const whole = Math.min(0.86, (zone - BAR - 70) / (W * SCREEN));
    const look: Look = kept(lookAt(u, lang, net, whole, Math.min(1, 700 / W)), (zone - BAR) / W);
    const w = W * look[2];
    monitor.style.transform = `translate(${(W / 2 - look[0] * w).toFixed(2)}px,${(mid - BAR - look[1] * w * SCREEN).toFixed(2)}px) scale(${(w / monitor.offsetWidth).toFixed(5)})`;

    // the next mode, wiped in by the laser across what is in view
    const left = look[0] - 0.5 / look[2], right = look[0] + 0.5 / look[2];
    let edge = -1;
    shots.forEach((x, i) => {
      const k = wiped(u, i);
      x.style.visibility = k > 0 ? 'visible' : 'hidden';
      const at = rtl > 0 ? mix(Math.min(1, right), Math.max(0, left), k) : mix(Math.max(0, left), Math.min(1, right), k);
      x.style.clipPath = k >= 1 ? 'none' : rtl > 0 ? `inset(0 0 0 ${(at * 100).toFixed(3)}%)` : `inset(0 ${((1 - at) * 100).toFixed(3)}% 0 0)`;
      if (k > 0 && k < 1) edge = (at - left) * look[2] * W;
    });
    beam.style.opacity = edge >= 0 ? '1' : '0';
    if (edge >= 0) beam.style.transform = `translateX(${edge.toFixed(1)}px)`;

    // dusk: the paper's ground gives way to the green the computer stands on
    night.style.opacity = String(ease(range(u, 2.82, 3.12)));
    dots.style.transform = `translate3d(0,${(-((u * H * 0.12) % 28)).toFixed(1)}px,0)`;
    specks.style.transform = `translate3d(0,${(-((u * H * 0.22) % 240)).toFixed(1)}px,0)`;

    for (const [x, at] of caps) {
      const c = caption(u, at);
      x.style.opacity = c.shown.toFixed(3);
      x.style.transform = `translateY(${c.y.toFixed(1)}px)`;
      x.style.visibility = c.shown > 0.01 ? 'visible' : 'hidden';
    }
    // in front of the screen, much nearer than it: each goes by, large and half out of view, as the next mode comes in
    floats.forEach((x, i) => {
      const k = range(u, T.first + i * T.each - 0.12, T.first + i * T.each + 0.5);
      x.style.visibility = k > 0 && k < 1 ? 'visible' : 'hidden';
      if (k <= 0 || k >= 1) return;
      const side = i % 2 ? -1 : 1, tall = zone - BAR;
      x.style.transform = `translate(${(W / 2 + side * rtl * Math.min(W * 0.5, 330)).toFixed(1)}px,${mix(tall + 170, -170, k).toFixed(1)}px) rotate(${(side * mix(16, -12, k)).toFixed(1)}deg)`;
    });
  };
  const ask = () => {
    if (!raf) raf = requestAnimationFrame(draw);
  };
  const size = () => {
    W = sc.clientWidth;
    H = sc.clientHeight;
    el.style.setProperty('--zone', `${Math.round(zoneOf(H) * H)}px`);
    last = -1;
    draw();
  };
  const ro = new ResizeObserver(size);
  ro.observe(sc);
  size();
  sc.addEventListener('scroll', ask, { passive: true });
  return () => {
    ro.disconnect();
    sc.removeEventListener('scroll', ask);
    cancelAnimationFrame(raf);
  };
}

/** How far each column moves as the wall passes, in screens: the middle one the other way. */
const PACE = [-0.34, 0.12, -0.6];

/** Move the wall's columns with the scroll of `sc`; returns what stops it. */
export function runWall(el: HTMLElement, sc: HTMLElement): () => void {
  const cols = [...el.querySelectorAll<HTMLElement>('.ld-col')];
  let raf = 0;
  const draw = () => {
    raf = 0;
    const H = sc.clientHeight, at = (sc.scrollTop + H - el.offsetTop) / (H + el.offsetHeight);
    if (at < -0.02 || at > 1.02) return;
    cols.forEach((c, i) => (c.style.transform = `translate3d(0,${((at - 0.5) * PACE[i] * H * 2).toFixed(1)}px,0)`));
  };
  const ask = () => {
    if (!raf) raf = requestAnimationFrame(draw);
  };
  draw();
  sc.addEventListener('scroll', ask, { passive: true });
  return () => {
    sc.removeEventListener('scroll', ask);
    cancelAnimationFrame(raf);
  };
}

/** How far the page is scrolled when the top bar comes over the green (px). */
export const nightFrom = (scroller: HTMLElement) => scroller.querySelector<HTMLElement>('.ld-still-tour')?.offsetTop ?? 2.97 * scroller.clientHeight;
