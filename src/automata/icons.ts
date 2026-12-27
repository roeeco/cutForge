// The automata mode's icons: one 24 grid and one line width. In a part's picture `t` is the part itself (sand), `d` its
// axle (a teal dot) and `g` what it works with (grey).
const TAU = Math.PI * 2;
const at = (r: number, a: number, x = 12, y = 12) => `${(x + r * Math.cos(a)).toFixed(2)} ${(y + r * Math.sin(a)).toFixed(2)}`;
const around = (n: number, f: (a: number) => string) => 'M' + Array.from({ length: n }, (_, i) => f((i * TAU) / n)).join('L') + 'Z';
const cog = (x: number, y: number, n: number, ro: number, ri: number) =>
  around(n, (q) => {
    const a = q - Math.PI / 2, s = TAU / n;
    return [at(ri, a - s * 0.32, x, y), at(ro, a - s * 0.16, x, y), at(ro, a + s * 0.16, x, y), at(ri, a + s * 0.32, x, y)].join('L');
  });
const bar = (x1: number, y1: number, x2: number, y2: number, r: number) => {
  const a = Math.atan2(y2 - y1, x2 - x1), q = Math.PI / 2;
  return `M${at(r, a + q, x1, y1)}A${r} ${r} 0 0 1 ${at(r, a - q, x1, y1)}L${at(r, a - q, x2, y2)}A${r} ${r} 0 0 1 ${at(r, a + q, x2, y2)}Z`;
};
const c = (x: number, y: number, r: number, k = '') => `<circle class="${k}" cx="${x}" cy="${y}" r="${r}"/>`;
const p = (d: string, k = '') => `<path class="${k}" d="${d}"/>`;
const dot = (x: number, y: number) => c(x, y, 1.5, 'd');

const cross = around(4, (q) => {
  const a = q - Math.PI / 4, w = 0.13;
  return `${at(9.6, a - w)}L${at(4.6, a - w * 2)}A1.3 1.3 0 0 0 ${at(4.6, a + w * 2)}L${at(9.6, a + w)}A7 7 0 0 0 ${at(9.6, a + TAU / 4 - w)}`;
});

const PART: Record<string, string> = {
  gear: p(cog(12, 12, 10, 9.6, 7.4), 't') + dot(12, 12),
  pulley: c(12, 12, 9, 't') + c(12, 12, 6) + dot(12, 12),
  crank: c(12, 12, 9, 't') + dot(12, 12) + c(12, 6.6, 1.7),
  cam: p('M12 2.8C16 2.8 18.5 8 18.5 13.6A6.5 6.5 0 0 1 5.5 13.6C5.5 8 8 2.8 12 2.8Z', 't') + dot(12, 13.6),
  ratchet: p(around(9, (a) => `${at(9.6, a)}L${at(6.6, a + 0.12)}`), 't') + dot(12, 12),
  geneva: p(cross, 't') + dot(12, 12),
  hand: p(bar(7, 17, 16, 7, 2.9), 't') + dot(7, 17) + c(16, 7, 4.6, 't') + c(16, 7, 1.6),
  motor: p('M3 7.5h13a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H3z', 't') + p('M18 12h3.5M6.5 7.5v9') + dot(12, 12),
  mesh: p(cog(7.6, 12, 8, 6, 4.4), 't') + p(cog(17, 12, 8, 5.6, 4), 't') + dot(7.6, 12) + dot(17, 12),
  belt: c(6.5, 14, 3, 'g') + c(18, 9, 2.2, 'g') + p('M5 9.9 17.3 5.3A3.9 3.9 0 0 1 19.6 12.7L8.4 18.2A4.6 4.6 0 0 1 5 9.9Z') + dot(6.5, 14) + dot(18, 9),
  rod: p(bar(5.5, 17, 18.5, 7, 3), 't') + c(5.5, 17, 1.1) + c(18.5, 7, 1.1),
  bar: p(bar(4.5, 16.5, 19.5, 7.5, 3), 't') + dot(4.5, 16.5) + c(12, 12, 1.1) + c(19.5, 7.5, 1.1),
  lever: p(bar(4.5, 9, 19.5, 15, 2.5), 't') + dot(12, 12) + p('M9.5 20.5 12 16l2.5 4.5z', 'g'),
  swing: p(bar(6, 19, 17.5, 5.5, 2.9), 't') + p('M11 13.2 15.8 7.5') + dot(6, 19),
  slider: p(bar(12, 4.5, 12, 19.5, 2.7), 't') + p('M12 9v7') + p('M19 9.5 20.7 7l1.7 2.5M20.7 7v10M19 14.5l1.7 2.5 1.7-2.5', 'g'),
  follower: c(12, 18.6, 3.6, 'g') + p('M10 3h4v8.5a2 2 0 0 1-4 0z', 't') + dot(12, 6),
  yoke: p('M10 2.5h4v8h6v7H4v-7h6z', 't') + p('M7 14h10') + dot(12, 14),
  rack: p('M8 2.5h5v2.2l2.6 1v2.2l-2.6 1v1.8l2.6 1v2.2l-2.6 1v1.8l2.6 1v2.2l-2.6 1v.6H8z', 't') + p('M20.5 6a7 7 0 0 0 0 12', 'g'),
  figure: p('M3 12.5c2.5-5 8-6.5 12.5-2.6L20.5 6c-.8 3.6-.8 9 0 12.6l-5-3.9c-4.5 4-10 2.8-12.5-2.2Z', 't') + dot(7.8, 11.6),
  own: p('M6 18.5C1.500 14 4 5 10 5.500s6 4 10.500 3.500 1 8.500-3.500 9.500-8 2.500-11 0Z', 't') + c(10, 12, 2.6) + dot(10, 12),
  // the rail's own two
  wheels: p(cog(9.5, 10, 8, 7.3, 5.4), 't') + dot(9.5, 10) + c(18, 17.5, 3.6, 't') + dot(18, 17.5),
  ready: p('M12 13C9 6 4 5 2.5 6c.5 5 4 7.5 9.5 7ZM12 13c3-7 8-8 9.5-7-.5 5-4 7.5-9.5 7Z', 't') + p('M12 13v8M8.5 21h7'),
};
PART.gdrive = PART.geneva;

const SIGN: Record<string, string> = {
  down: 'm6 9 6 6 6-6', next: 'm9 6 6 6-6 6', check: 'm5 12.5 4.5 4.5L19 7.5',
  undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  dots: 'M5 12h.01M12 12h.01M19 12h.01', layers: 'm12 4 8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  minus: 'M6 12h12', plus: 'M6 12h12M12 6v12', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', opts: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5', bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  link: 'M9.5 14.5l5-5M8 11l-2.5 2.5a3.5 3.5 0 0 0 5 5L13 16M11 8l2.5-2.5a3.5 3.5 0 0 1 5 5L16 13',
  help: 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5h.01', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  snap: 'M6 4v8a6 6 0 0 0 12 0V4M6 8h4M14 8h4M10 4v8a2 2 0 0 0 4 0V4M6 4h4M14 4h4', path: 'M4 17c3-12 6-12 8-5s5 7 8-5M4 17h.01M20 7h.01',
  open: 'M4 19V5h5l2 3h9v11zM4 11h16', save: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14', pan: 'M7 12.5V6.500a1.500 1.500 0 0 1 3 0V11M10 10.500V4.800a1.500 1.500 0 0 1 3 0v5.700M13 10.500V6a1.500 1.500 0 0 1 3 0v5M16 11V8.200a1.500 1.500 0 0 1 3 0v6.300c0 3.600-2.600 6-6 6-2.800 0-4.400-1.200-5.800-3.600l-2.800-4a1.500 1.500 0 0 1 2.600-1.500L8 13', draw: 'M4 20l1-4L16 5l3 3L8 19zM13.5 7.5l3 3',
};

/** A part's picture. */
export const ico = (k: string) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PART[k]}</svg>`;
/** A plain sign, for a button. */
export const ui = (k: string) => `<svg class="i i-${k}" viewBox="0 0 24 24" aria-hidden="true"><path d="${SIGN[k]}"/></svg>`;
