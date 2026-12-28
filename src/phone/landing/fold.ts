// The landing page's box (src/phone/landing/Landing.tsx): the app's own hinged-lid tray, 160 × 110 × 50 mm in 1.6 mm
// corrugated, as its net in millimetres. Closed at the top of the page, it opens flat as the page is scrolled, and the
// flat net lies exactly over the same net in the app's own picture (public/landing/net-*.webp, netAt.json). Drawn with
// CSS 3D, each board a hinged element inside the one it hangs from, so the phone's own compositor turns it. Pure
// numbers here; `tests/landingFold.test.ts` checks them.

export type P = [number, number];
/** A board of the net. `fold` is the line it turns on: the side of the board, where that line is, and what it hangs from. */
export type Board = {
  id: string;
  /** Its box in the net: x, y, width, height. */
  at: [number, number, number, number];
  /** Its outline inside that box, when it is not the whole of it. */
  outline?: P[];
  fold?: { from: string; side: 'left' | 'right' | 'top' | 'bottom'; closed: number; /** when it opens: part of the whole, 0–1 */ when: [number, number] };
  /** Its edges show the board's thickness (the flaps' do not: they are tucked away or lie flat). */
  thick?: boolean;
};

/** The net's box: x, y, width, height (mm). */
export const NET: [number, number, number, number] = [5, 5, 396.96, 357];
export const THICK = 3;

const X0 = 123.5, X1 = 283.5, Y0 = 198, Y1 = 310;
export const BOARDS: Board[] = [
  { id: 'base', at: [X0, Y0, X1 - X0, Y1 - Y0], thick: true },
  { id: 'front', at: [X0, Y1, 160, 52], fold: { from: 'base', side: 'bottom', closed: 90, when: [0.42, 0.8] }, thick: true },
  { id: 'back', at: [X0, 146, 160, 52], fold: { from: 'base', side: 'top', closed: 90, when: [0.5, 0.95] }, thick: true },
  { id: 'left', at: [70.3, 198.5, 53.2, 111], fold: { from: 'base', side: 'left', closed: 90, when: [0.46, 0.88] }, thick: true },
  { id: 'right', at: [X1, 198.5, 53.2, 111], fold: { from: 'base', side: 'right', closed: 90, when: [0.46, 0.88] }, thick: true },
  { id: 'lid', at: [122, 35.6, 163, 110.4], fold: { from: 'back', side: 'top', closed: 90, when: [0.04, 0.5] }, thick: true },
  { id: 'tuck', at: [124, 5, 159, 30.6], outline: [[0, 30.6], [0, 9], [1.5, 6.5], [5, 5.6], [67, 5.6], [67, 2], [69, 0], [90, 0], [92, 2], [92, 5.6], [154, 5.6], [157.5, 6.5], [159, 9], [159, 30.6]], fold: { from: 'lid', side: 'top', closed: 90, when: [0, 0.3] } },
  // the flaps under the lid go down past level, so they stay clear of it
  { id: 'earL', at: [5, 198.5, 65.3, 111], outline: [[65.3, 0], [0, 18.8], [0, 99.9], [65.3, 109.1]], fold: { from: 'left', side: 'left', closed: 93, when: [0.26, 0.62] } },
  { id: 'earR', at: [336.7, 198.5, 65.3, 111], outline: [[0, 0], [65.3, 18.8], [65.3, 99.9], [0, 109.1]], fold: { from: 'right', side: 'right', closed: 93, when: [0.26, 0.62] } },
  { id: 'glueFL', at: [108.5, 312.5, 15, 49.5], outline: [[15, 0], [2.7, 1.1], [0, 4], [0, 33.3], [0.9, 35.4], [15, 49.5]], fold: { from: 'front', side: 'left', closed: 91, when: [0.62, 0.92] } },
  { id: 'glueFR', at: [283.5, 312.5, 15, 49.5], outline: [[0, 0], [12.3, 1.1], [15, 4], [15, 33.3], [14.1, 35.4], [0, 49.5]], fold: { from: 'front', side: 'right', closed: 91, when: [0.62, 0.92] } },
  { id: 'glueB', at: [108.5, 145.6, 15, 49.5], outline: [[15, 0], [0.9, 14.1], [0, 16.2], [0, 45.4], [2.7, 48.4], [15, 49.5]], fold: { from: 'back', side: 'left', closed: 91, when: [0.7, 1] } },
  { id: 'glueR', at: [287.2, 183.8, 47.4, 14.7], outline: [[0, 14.7], [1.1, 2.7], [4, 0], [43.3, 0], [46.3, 2.7], [47.4, 14.7]], fold: { from: 'right', side: 'top', closed: 91, when: [0.64, 0.94] } },
];

/** The cut line and the fold lines, as the app's own SVG has them (its *Download for laser*, in the net's millimetres). */
export const CUT =
  'M111.22 313.57A3 3 0 0 0 108.48 316.56L108.48 345.76A3 3 0 0 0 109.36 347.88L123.48 362L283.48 362L297.6 347.88A3 3 0 0 0 298.48 345.76L298.48 316.56A3 3 0 0 0 295.74 313.57L283.48 312.5L283.48 310.4L336.68 310.4L336.68 307.6L401.96 298.43L401.96 217.29L336.68 199.8L336.68 198.8L334.58 198.8L333.51 186.54A3 3 0 0 0 330.52 183.8L291.24 183.8A3 3 0 0 0 288.25 186.54L287.18 198.8L285.08 198.8L285.08 35.6L282.98 35.6L282.98 15.6A5 5 0 0 0 277.98 10.6L215.98 10.6L215.98 7A2 2 0 0 0 213.98 5L192.98 5A2 2 0 0 0 190.98 7L190.98 10.6L128.98 10.6A5 5 0 0 0 123.98 15.6L123.98 35.6L121.88 35.6L121.88 145.6L123.48 145.6L109.36 159.72A3 3 0 0 0 108.48 161.84L108.48 191.04A3 3 0 0 0 111.22 194.03L123.48 195.1L123.48 197.2L70.28 197.2L70.28 199.8L5 217.29L5 298.43L70.28 307.6L70.28 310.4L123.48 310.4L123.48 312.5Z';
export const SCORE =
  'M123.98 35.6L282.98 35.6M121.88 146.4L285.08 146.4M124.28 195.1L124.28 145.6M285.08 198L123.48 198M287.18 199.6L334.58 199.6M122.68 197.2L122.68 310.4M284.28 310.4L284.28 198.8M70.28 199.8L70.28 307.6M336.68 307.6L336.68 199.8M123.48 309.6L283.48 309.6M124.28 362L124.28 312.5M282.68 312.5L282.68 362';

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** How far `v` is from `a` to `b`, 0–1. */
export const range = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
/** Eased at both ends. */
export const ease = (t: number) => t * t * (3 - 2 * t);

type M3 = [number, number, number, number, number, number, number, number, number];
const mul = (a: M3, b: M3): M3 => {
  const o = [] as unknown as M3;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
};
const rad = (d: number) => (d * Math.PI) / 180;
const rotX = (d: number): M3 => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (d: number): M3 => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (d: number): M3 => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c, -s, 0, s, c, 0, 0, 0, 1]; };

/** Which way each side turns to come up toward the viewer (CSS axes: y down, z to the viewer). */
const TURN = { bottom: ['X', 1], top: ['X', -1], left: ['Y', 1], right: ['Y', -1] } as const;

/** The light, from the upper left and in front (toward the viewer). */
const LIGHT = (() => { const v = [-0.3, -0.55, 0.78], n = Math.hypot(...v); return v.map((x) => x / n); })();
/** How dark a face is that points along `n` (0 lit in full, about 0.5 turned away). */
const dark = (x: number, y: number, z: number) => 0.52 * (1 - clamp(x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2], 0, 0.85) / 0.85);

export type Turned = { id: string; /** its own turn, a CSS transform */ css: string; angle: number; /** how dark its inside and outside are */ inner: number; outer: number };
export type View = { rx: number; rz: number };

/** The view of the box: from its front corner closed, straight down on it flat. */
export const viewAt = (p: number): View => {
  const t = ease(range(p, 0.3, 1));
  return { rx: mix(60, 0, t), rz: mix(-34, 0, t) };
};

/** Every board as it stands at `p`: 0 closed, 1 flat. */
export function foldAt(p: number, v: View = viewAt(p)): Turned[] {
  const world = new Map<string, M3>();
  return BOARDS.map((b) => {
    const parent = b.fold ? world.get(b.fold.from)! : mul(rotX(v.rx), rotZ(v.rz));
    let m = parent, css = 'none', angle = 0;
    if (b.fold) {
      const [axis, sign] = TURN[b.fold.side];
      angle = b.fold.closed * (1 - ease(range(p, ...b.fold.when)));
      m = mul(parent, axis === 'X' ? rotX(sign * angle) : rotY(sign * angle));
      css = `rotate${axis}(${(sign * angle).toFixed(2)}deg)`;
    }
    world.set(b.id, m);
    return { id: b.id, css, angle, inner: dark(m[2], m[5], m[8]), outer: dark(-m[2], -m[5], -m[8]) };
  });
}
