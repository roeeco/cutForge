// The landing page's one timeline (Landing.tsx), in screens scrolled: the box opens flat, the laser's lines are drawn,
// the net turns out to be on a computer's screen, and the view then goes round the app's modes on that screen and comes
// back out of it. Pure numbers, `tests/landingFold.test.ts`.
import type { Lang, MsgKey } from '../../i18n';
import { clamp, ease, mix, range } from './fold';
import netAt from './netAt.json';

/** The pictures' shape: 1280 × 800 (tools/landing-shots.mjs). */
export const SCREEN = 800 / 1280;

/** Where the view looks on the screen (fractions of it) and how many times the phone's width the screen is. */
export type Look = [x: number, y: number, zoom: number];
export type Stop = { id: string; title: MsgKey; line: MsgKey; from: Look; to: Look };

/** The modes, in the order shown. The looks are the English picture's; the Hebrew one is mirrored unless `same`. */
export const STOPS: (Stop & { same?: boolean })[] = [
  { id: 'workshop', title: 'land.workshop', line: 'land.workshop.line', from: [0.2, 0.42, 2.5], to: [0.52, 0.56, 2.05] },
  { id: 'shapes', title: 'start.shapesLink', line: 'land.shapes.line', from: [0.46, 0.54, 2.9], to: [0.7, 0.42, 2.05] },
  { id: 'standards', title: 'std.title', line: 'land.standards.line', from: [0.42, 0.3, 2.5], to: [0.62, 0.66, 2.05] },
  { id: 'popup', title: 'popup.title', line: 'land.popup.line', from: [0.6, 0.42, 2.7], to: [0.44, 0.5, 2.05] },
  { id: 'automata', title: 'automata.title', line: 'land.automata.line', from: [0.4, 0.42, 2.9], to: [0.6, 0.5, 2.05] },
];

/** The times (screens scrolled) of each part. */
export const T = {
  open: [0.12, 1.7],
  cut: [1.7, 2.2],
  score: [2.1, 2.4],
  /** the app's screen comes in round the net */
  screen: [2.55, 2.8],
  /** out to the whole computer */
  out: [2.85, 3.55],
  first: 3.85,
  each: 0.95,
} as const;
export const TOUR_END = T.first + STOPS.length * T.each;
/** The whole computer again, and the way to open it there. */
export const BACK = [TOUR_END, TOUR_END + 0.65] as const;
/** The stage's length, in screens (the last is the one it is pinned on). */
export const STAGE = BACK[1] + 0.55 + 1;

export const looksOf = (s: Stop & { same?: boolean }, lang: Lang): [Look, Look] =>
  lang === 'he' ? [[1 - s.from[0], s.from[1], s.from[2]], [1 - s.to[0], s.to[1], s.to[2]]] : [s.from, s.to];

/** The net's middle on the app's screen, and the zoom that draws it `width` phone widths wide. */
export function netLook(lang: Lang, width: number): Look {
  const [x, y, w, h] = netAt[lang];
  return [x + w / 2, y + h / 2, width / w];
}

/**
 * The view at `u` screens scrolled. `net` is where the flat net lies (netLook); `whole` how wide the whole computer is,
 * in phone widths; `near` takes some of the stops' zoom off where the window is already wide (never less than filled).
 */
export function lookAt(u: number, lang: Lang, net: Look, whole = 0.86, near = 1): Look {
  const WHOLE: Look = [0.5, 0.5, whole];
  const at1 = ([x, y, z]: Look): Look => [x, y, Math.max(1.02, z * near)];
  const keys: [number, Look][] = [[T.out[0], net], [T.out[1], WHOLE], [T.first - 0.1, WHOLE]];
  STOPS.forEach((s, i) => {
    const [a, b] = looksOf(s, lang), at = T.first + i * T.each;
    keys.push([at + T.each * 0.34, at1(a)], [at + T.each, at1(b)]);
  });
  keys.push([BACK[1], WHOLE]);
  if (u <= keys[0][0]) return keys[0][1];
  const i = keys.findIndex(([at]) => at >= u);
  if (i < 0) return WHOLE;
  const [u0, a] = keys[i - 1], [u1, b] = keys[i];
  const t = ease(range(u, u0, u1));
  // (a zoom goes by steps of the same size when its logarithm does)
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), Math.exp(mix(Math.log(a[2]), Math.log(b[2]), t))];
}

/** Keep the view on the screen when the screen is larger than the window it is seen through (`wide` × `high`, in phone widths). */
export function kept([x, y, z]: Look, high: number): Look {
  const hx = Math.min(0.5, 0.5 / z), hy = Math.min(0.5, high / 2 / (z * SCREEN));
  return [clamp(x, hx, 1 - hx), clamp(y, hy, 1 - hy), z];
}

/** How far the picture of stop `i` has been wiped in at `u`, 0–1. */
export const wiped = (u: number, i: number) => ease(range(u, T.first + i * T.each - (i ? 0.02 : 0), T.first + i * T.each + 0.3));

/** A caption's place at `u`: it comes up from below as `in` passes and leaves upward at `out`. */
export function caption(u: number, [a, b]: readonly [number, number]) {
  const i = ease(range(u, a, a + 0.22)), o = ease(range(u, b - 0.18, b));
  return { shown: Math.min(i, 1 - o), y: (1 - i) * 56 - o * 56 };
}
