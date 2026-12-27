// The automata pegboard's geometry, movement, checks, nesting and SVG export. No DOM in here, so the unit tests run it.
// Units are mm; y points down; positive angles turn clockwise on screen. `tx` gives each text in the language chosen.
export function createEngine(tx) {
  const TAU = Math.PI * 2, UP = -Math.PI / 2;
  const { sin, cos, tan, acos, asin, atan2, sqrt, abs, max, min, round, floor, ceil, hypot } = Math;
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const clamp = (v, a, b) => max(a, min(b, v));
  const mod1 = v => v - floor(v);
  const pol = (r, a) => [r * cos(a), r * sin(a)];
  const f2 = v => String(round(v * 1000) / 1000);

  /* ---------- what a design is made of ---------- */
  const SPEC = {
    gear: { label: tx('גלגל שיניים'), pre: 'G', def: { teeth: 24, style: 'spokes', n: 5, pin: 0, rot: 0, free: false } },
    pulley: { label: tx('גלגלת'), pre: 'P', def: { d: 30, lip: 3, style: 'solid', n: 4, pin: 0, rot: 0, free: false } },
    crank: { label: tx('גלגל ארכובה'), pre: 'K', def: { d: 36, pin: 12, extra: false, rot: 0 } },
    cam: { label: tx('פיקה'), pre: 'C', def: { shape: 'eccentric', base: 12, lift: 12, n: 3, flip: false, rot: 0, pts: [1, .85, .55, .25, .05, 0, 0, 0, .05, .25, .55, .85] } },
    own: { label: tx('חלק מצויר'), pre: 'Q', def: { scale: 100, pin: 0, rot: 0, free: false } }, // drawn in the sketcher: see drawn()
    hand: { label: tx('ידית סיבוב'), pre: 'H', def: { arm: 30, rpm: 20, dir: 1, rot: 0 } },
    motor: { label: tx('מנוע'), pre: 'M', def: { rpm: 30, dir: 1, boss: 7, screw: 3, gap: 17.5, off: 11, rot: 0 } },
    lever: { label: tx('מנוף'), pre: 'L', def: { a: 40, b: 40, bend: 180, width: 12, rot: 0 } },
    bar: { label: tx('מוט'), pre: 'E', def: { width: 12, rot: 0, free: false } }, // hs: where its holes are along it, ax: which one sits on an axle (-1: none)
    slider: { label: tx('מוט מחליק'), pre: 'S', def: { dir: 0, guide: 3, tail: 20, head: 15, width: 12 } },
    follower: { label: tx('עוקב פיקה'), pre: 'F', def: { dir: 0, guide: 4, head: 20, width: 12, foot: 'round', footw: 26, off: false } },
    figure: { label: tx('דמות'), pre: 'X', def: { shape: 'fish', w: 45, stretch: 100, flip: false, rot: 0, lx: 0, ly: 0 } },
    geneva: { label: tx('גלגל ז׳נבה'), pre: 'N', def: { n: 6, rot: 0 } },
    gdrive: { label: tx('מניע ז׳נבה'), pre: 'D', def: { rot: 0 } },
    ratchet: { label: tx('גלגל מחגר'), pre: 'A', def: { teeth: 16, d: 56, arm: 44, flip: false, rot: 0 } },
    yoke: { label: tx('עול מחליק'), pre: 'Y', def: { dir: 0, guide: 3, head: 15, width: 12, off: false } },
    swing: { label: tx('מנוף מחורץ'), pre: 'V', def: { b: 0, head: 25, width: 14, rot: 270, off: false } },
    rack: { label: tx('פס שיניים'), pre: 'T', def: { dir: 0, guide: 4, tail: 24, head: 15, width: 12 } },
    mesh: { label: tx('חיבור שיניים'), pre: 'J', def: {} },
    joint: { label: tx('חיבור חורים'), pre: 'O', def: {} }, // a hole of a bar on a hole or a pin of another part
    rod: { label: tx('מוט חיבור'), pre: 'R', def: { auto: true, len: 60, ext: 0, width: 10 } },
    belt: { label: tx('גומייה'), pre: 'B', def: { crossed: false } }
  };
  const OPT = {
    style: ['solid', 'spokes', 'holes'],
    shape: ['eccentric', 'egg', 'lobes', 'heart', 'dwell', 'snail', 'custom'],
    foot: ['round', 'flat']
  };
  const ROT = { gear: 1, pulley: 1, crank: 1, cam: 1, own: 1, hand: 1, motor: 1, geneva: 1, gdrive: 1, ratchet: 1 };
  const DISC = { gear: 1, pulley: 1, crank: 1, cam: 1, own: 1, hand: 1, geneva: 1, gdrive: 1, ratchet: 1 };
  const BAR = { slider: 1, follower: 1, yoke: 1, rack: 1 }; // straight bars riding on two pegs
  const LINK = { rod: 1, belt: 1, mesh: 1, joint: 1 };
  const HS = [0, 30, 60], SHEETS = ['mid', 'up', 'over', 'more']; // the holes of a new bar; the sheets of one layer that bars lie in
  const refOf = p => max(0, p.ax), holeAt = (p, i) => p.hs[i] - p.hs[refOf(p)], holeNo = k => +k.slice(1);
  const LAYERS = 6; // a layer is only as thick as it needs to be, see stacks()

  const BOARD = { w: 320, h: 240, margin: 10, pitch: 10, k: 4, thick: 3, axle: 4, axleShape: 'round', fit: .3, press: 0, backlash: .2, radius: 8, holes: 'all', back: false, feet: true, shim: 16, auto: true };
  const CUT = { kerf: .15, sw: 600, sh: 400, gap: 2, cut: '#ff0000', engrave: '#0000ff', labels: true };
  const LIM = { w: [60, 2000], h: [60, 2000], margin: [5, 60], pitch: [6, 40], k: [4, 8], thick: [1, 12], axle: [2, 12], fit: [0, 1], press: [-.5, .5], backlash: [0, 1], radius: [0, 40], kerf: [0, .6], sw: [80, 3000], sh: [80, 3000], gap: [0, 20], shim: [8, 40] };
  const RANGE = { // per type: [min, max]
    gear: { teeth: [12, 120], n: [3, 10], pin: [0, 200] }, pulley: { d: [12, 200], lip: [2, 10], n: [3, 10], pin: [0, 100] },
    crank: { d: [16, 160], pin: [5, 75] }, cam: { base: [8, 80], lift: [2, 80], n: [2, 8] },
    own: { scale: [20, 400], pin: [0, 200] }, hand: { arm: [15, 100], rpm: [1, 240] }, motor: { rpm: [1, 400], boss: [2, 30], screw: [0, 10], gap: [4, 80], off: [-60, 60] },
    bar: { width: [8, 40] }, joint: {}, lever: { a: [12, 250], b: [0, 250], bend: [20, 340], width: [8, 40] }, slider: { dir: [0, 270], guide: [1, 12], tail: [8, 200], head: [5, 250], width: [8, 40] },
    follower: { dir: [0, 270], guide: [1, 12], head: [5, 250], width: [8, 40], footw: [10, 100] },
    geneva: { n: [4, 8] }, gdrive: {}, ratchet: { teeth: [8, 40], d: [36, 160], arm: [24, 160] },
    yoke: { dir: [0, 270], guide: [1, 12], head: [5, 250], width: [8, 40] }, rack: { dir: [0, 270], guide: [1, 12], tail: [8, 200], head: [5, 250], width: [8, 40] }, swing: { b: [0, 200], head: [6, 250], width: [10, 40] }, mesh: {},
    figure: { w: [8, 400], stretch: [20, 400] }, rod: { len: [10, 500], ext: [0, 250], width: [7, 30] }, belt: {}
  };

  const FIG = {
    fish: { d: 'M4 50 C16 26 42 20 64 36 L70 40 L94 20 C88 38 88 62 94 80 L70 60 L64 64 C42 80 16 74 4 50 Z', eye: [20, 45, 2.6], col: '#ff7a3d' },
    bird: { d: 'M4 62 L26 52 C34 36 48 26 62 30 C66 16 84 14 90 26 L99 32 L89 36 C88 56 72 74 48 72 C34 72 22 66 4 62 Z', eye: [81, 27, 2.3], col: '#ffffff' },
    wing: { d: 'M10 70 C14 36 44 12 92 8 C84 18 82 24 74 28 C78 30 74 36 66 40 C68 44 62 50 54 52 C52 62 34 76 10 70 Z', col: '#ffffff' },
    whale: { d: 'M4 52 C6 30 30 22 52 30 C66 36 72 48 82 44 C78 36 74 30 80 22 C86 24 88 30 90 30 C92 24 96 22 99 22 C100 34 94 42 90 48 C88 70 66 82 42 80 C18 80 4 70 4 52 Z', eye: [20, 50, 2.4], col: '#3d7de0' },
    boat: { d: 'M6 58 L45 58 L45 8 C68 20 80 36 82 50 L52 50 L52 58 L96 58 C90 76 82 84 72 86 L28 86 C16 82 10 72 6 58 Z', col: '#e5372c' },
    butterfly: { d: 'M50 30 C40 4 6 6 8 30 C8 46 22 52 34 52 C18 56 14 76 26 86 C38 92 48 76 50 64 C52 76 62 92 74 86 C86 76 82 56 66 52 C78 52 92 46 92 30 C94 6 60 4 50 30 Z', col: '#e85aa0' },
    dancer: { d: 'M50 4 C62 4 64 22 56 28 L58 32 L90 26 L92 34 L62 44 L64 62 L76 94 L66 96 L50 68 L34 96 L24 94 L36 62 L38 44 L8 34 L10 26 L42 32 L44 28 C36 22 38 4 50 4 Z', col: '#e5372c' },
    heart: { d: 'M50 90 C10 60 0 40 8 22 C16 6 40 8 50 28 C60 8 84 6 92 22 C100 40 90 60 50 90 Z', col: '#e5372c' },
    cloud: { d: 'M20 74 C4 74 0 54 16 48 C14 30 36 22 46 34 C54 16 82 22 80 44 C98 44 100 72 82 74 Z', col: '#ffffff' },
    moon: { d: 'M62 6 C30 8 12 30 14 54 C16 80 40 96 66 92 C50 84 40 70 40 50 C40 30 48 16 62 6 Z', col: '#ffcf3f' },
    sun: { fn: i => { const o = []; for (let j = 0; j < 24; j++) { const p = pol(j % 2 ? 31 : 48, UP + j * TAU / 24); o.push([50 + p[0], 50 + p[1]]); } return o; }, col: '#ffcf3f' },
    star: { fn: i => { const o = []; for (let j = 0; j < 10; j++) { const p = pol(j % 2 ? 21 : 48, UP + j * TAU / 10); o.push([50 + p[0], 50 + p[1]]); } return o; }, col: '#ffcf3f' },
    flower: { fn: i => { const o = []; for (let j = 0; j < 144; j++) { const a = j * TAU / 144, p = pol(36 + 11 * cos(6 * a), a + UP); o.push([50 + p[0], 50 + p[1]]); } return o; }, eye: [50, 50, 9], col: '#e85aa0' },
    disc: { fn: i => circlePts(50, 50, 48, 72), col: '#ffcf3f' },
    panel: { fn: i => [[2, 2], [98, 2], [98, 98], [2, 98]], col: '#ffffff' }
  };

  /* ---------- polygons ---------- */
  function circlePts(x, y, r, n) { const o = []; for (let i = 0; i < n; i++) { const p = pol(r, i * TAU / n); o.push([x + p[0], y + p[1]]); } return o; }
  function flatten(d) { // M L C Q Z, absolute
    const t = d.match(/[MLCQZ]|-?[\d.]+/g), o = []; let i = 0, c = '', x = 0, y = 0;
    const n = () => +t[i++];
    while (i < t.length) {
      if (/[A-Z]/.test(t[i])) c = t[i++];
      if (c === 'Z') break;
      if (c === 'M' || c === 'L') { x = n(); y = n(); o.push([x, y]); }
      else {
        const p = [[x, y]]; for (let k = c === 'C' ? 3 : 2; k--;) p.push([n(), n()]);
        for (let s = 1; s <= 14; s++) { let q = p; const u = s / 14; while (q.length > 1) q = q.slice(1).map((b, j) => [q[j][0] + (b[0] - q[j][0]) * u, q[j][1] + (b[1] - q[j][1]) * u]); o.push(q[0]); }
        [x, y] = p[p.length - 1];
      }
    }
    return o;
  }
  const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
  function inside(p, x, y) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }
  function segDist(p, x, y) { let m = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, ay] = p[j], dx = p[i][0] - ax, dy = p[i][1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1); m = min(m, hypot(ax + t * dx - x, ay + t * dy - y)); } return m; }
  function offsetPoly(pts, d) { // grow (d>0) or shrink a closed polygon by a small distance
    const p = pts.filter((q, i) => { const r = pts[(i + 1) % pts.length]; return hypot(q[0] - r[0], q[1] - r[1]) > 1e-4; });
    if (!d || p.length < 3) return p;
    const s = area(p) > 0 ? 1 : -1, n = p.length;
    return p.map((q, i) => {
      const a = p[(i + n - 1) % n], b = p[(i + 1) % n];
      let ux = q[0] - a[0], uy = q[1] - a[1], vx = b[0] - q[0], vy = b[1] - q[1];
      const lu = hypot(ux, uy), lv = hypot(vx, vy); ux /= lu; uy /= lu; vx /= lv; vy /= lv;
      let nx = uy + vy, ny = -ux - vx; const l = hypot(nx, ny) || 1; nx /= l; ny /= l;
      const c = max(.35, nx * uy - ny * ux);
      return [q[0] + s * nx * d / c, q[1] + s * ny * d / c];
    });
  }
  const shift = (s, x, y) => s.c ? { c: [s.c[0] + x, s.c[1] + y, s.c[2]] } : { p: s.p.map(q => [q[0] + x, q[1] + y]) };
  const grow = (s, d) => s.c ? { c: [s.c[0], s.c[1], max(.05, s.c[2] + d)] } : { p: offsetPoly(s.p, d) };
  const shapeD = s => s.c ? `M${f2(s.c[0] - s.c[2])} ${f2(s.c[1])}a${f2(s.c[2])} ${f2(s.c[2])} 0 1 0 ${f2(2 * s.c[2])} 0a${f2(s.c[2])} ${f2(s.c[2])} 0 1 0 ${f2(-2 * s.c[2])} 0Z` : 'M' + s.p.map(q => f2(q[0]) + ' ' + f2(q[1])).join('L') + 'Z';
  const faceD = f => shapeD(f.outer) + f.holes.map(shapeD).join('');
  function bounds(s) { if (s.c) return [s.c[0] - s.c[2], s.c[1] - s.c[2], s.c[0] + s.c[2], s.c[1] + s.c[2]]; let b = [1e9, 1e9, -1e9, -1e9]; for (const [x, y] of s.p) b = [min(b[0], x), min(b[1], y), max(b[2], x), max(b[3], y)]; return b; }
  function arc(x, y, r, a0, a1, n = max(3, ceil(abs(a1 - a0) / .12))) { const o = []; for (let i = 0; i <= n; i++) { const p = pol(r, a0 + (a1 - a0) * i / n); o.push([x + p[0], y + p[1]]); } return o; }
  function rrect(x, y, w, h, r) { r = min(r, w / 2, h / 2); if (r < .05) return { p: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }; return { p: [...arc(x + w - r, y + r, r, UP, 0), ...arc(x + w - r, y + h - r, r, 0, -UP), ...arc(x + r, y + h - r, r, -UP, Math.PI), ...arc(x + r, y + r, r, Math.PI, Math.PI * 1.5)] }; }

  /* ---------- single-stroke lettering for engraved part names, on a 4 x 6 grid ---------- */
  const GL = {
    0: '00 40 46 06 00 46', 1: '11 20 26|16 36', 2: '00 40 43 03 06 46', 3: '00 40 46 06|13 43', 4: '00 03 43|40 46', 5: '40 00 03 43 46 06', 6: '40 00 06 46 43 03', 7: '00 40 16', 8: '00 40 46 06 00|03 43', 9: '43 03 00 40 46 06',
    A: '06 20 46|14 34', E: '40 00 06 46|03 33', D: '00 20 42 44 26 06 00', N: '06 00 46 40', T: '00 40|20 26', V: '00 26 40', Y: '00 23 40|23 26',
    B: '00 30 42 33 03|33 44 36 06 00', C: '41 30 10 01 05 16 36 45', F: '40 00 06|03 33', G: '41 30 10 01 05 16 36 45 43 23', H: '00 06|40 46|03 43', K: '00 06|40 03 46', L: '00 06 46', M: '06 00 23 40 46', P: '06 00 30 41 42 33 03', Q: '30 10 01 05 16 36 45 41 30|34 46', R: '06 00 30 41 42 33 03|23 46', S: '41 30 10 01 12 32 44 45 36 16 05', X: '00 46|40 06'
  };
  function lettering(text, x, y, a, h) { // centred at x,y; returns polylines
    const s = h / 6, w = text.length * 5.4 - 1.4, out = [];
    [...text].forEach((ch, i) => { for (const st of (GL[ch] || '').split('|')) { const l = st.split(' ').filter(Boolean).map(q => { const u = (+q[0] + i * 5.4 - w / 2) * s, v = (+q[1] - 3) * s; return [x + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a)]; }); if (l.length > 1) out.push(l); } });
    return out;
  }

  /* ---------- sizes ---------- */
  function grid(b) { const c = max(1, floor((b.w - 2 * b.margin) / b.pitch + 1e-6) + 1), r = max(1, floor((b.h - 2 * b.margin) / b.pitch + 1e-6) + 1); return { cols: c, rows: r, ox: (b.w - (c - 1) * b.pitch) / 2, oy: (b.h - (r - 1) * b.pitch) / 2 }; }
  const modul = b => b.pitch / b.k;
  const looseR = b => (b.axleShape === 'square' ? b.axle * Math.SQRT2 : b.axle) / 2 + b.fit / 2;
  const hubR = b => looseR(b) + max(3, b.thick * .9);
  const looseHole = b => ({ c: [0, 0, looseR(b)] });
  const tightHole = b => { const a = (b.axle + b.press) / 2; return b.axleShape === 'square' ? { p: [[-a, -a], [a, -a], [a, a], [-a, a]] } : { c: [0, 0, a] }; };
  const pinT = b => (b.axle + b.press) / 2; // a pin is glued into the part that carries it, and turns freely in the rod
  const shimR = b => max(looseR(b) + 1.5, min(hubR(b), b.pitch / 2 - .1)), wideR = b => max(shimR(b), b.shim / 2);
  const pinR = b => b.axle / 2 + b.fit / 2;
  function outerR(p, b) {
    switch (p.type) {
      case 'gear': return modul(b) * (p.teeth / 2 + 1);
      case 'pulley': return p.d / 2 + p.lip;
      case 'crank': return p.d / 2;
      case 'cam': return p.base + p.lift;
      case 'own': return p.r * p.scale / 100;
      case 'hand': return p.arm + b.axle / 2 + 3.5;
      case 'motor': return p.boss / 2;
      case 'geneva': return genevaGeo(p, b).R;
      case 'gdrive': return genevaGeo(p, b).a + pinR(b) + 3;
      case 'ratchet': return p.d / 2;
    }
    return 0;
  }

  /* Geneva pair: every size follows from the distance between the two axles and the number of slots. */
  function genevaGeo(p, b) {
    const n = p.n || 6, D = (p.cd || 6) * b.pitch, a = D * sin(Math.PI / n), R = D * cos(Math.PI / n), w = pinR(b) + b.fit / 2;
    return { n, D, a, R, w, lock: a - w - max(3, b.thick), deep: D - a - w, notch: D - R - .6, half: Math.PI / 2 - Math.PI / n };
  }
  const genevaTurn = (g, psi) => { // how far the wheel has turned when its driver has turned by psi from facing it
    const t = round(psi / TAU), x = clamp(psi - TAU * t, -g.half, g.half); return -(atan2(g.a * sin(x), g.D - g.a * cos(x)) + TAU / g.n * t);
  };
  const ratGeo = (p, b) => { const R = p.d / 2, step = TAU / p.teeth, h = min(5, R * step * .55), ri = R - h, q = R + looseR(b) + 2.5; return { R, step, h, ri, q, tip: atan2(13, q) }; };

  /* ---------- outlines ---------- */
  const PA = rad(25), inv = a => tan(a) - a;
  const gearCache = new Map();
  function gearPts(z, m, backlash) {
    const key = z + '|' + m + '|' + backlash; if (gearCache.has(key)) return gearCache.get(key);
    const r = m * z / 2, ra = r + m, rf = r - 1.22 * m, rb = r * cos(PA), r0 = max(rb, rf);
    const hp = Math.PI / (2 * z) - backlash / (4 * r);
    const half = q => hp + inv(PA) - inv(acos(min(1, rb / q)));
    const N = 7, fl = []; for (let i = 0; i <= N; i++) { const q = r0 + (ra - r0) * i / N; fl.push([q, half(q)]); }
    const pts = [], step = TAU / z;
    for (let i = 0; i < z; i++) {
      const c = i * step;
      if (rf < r0) pts.push(pol(rf, c - half(r0)));
      for (const [q, h] of fl) pts.push(pol(q, c - h));
      pts.push(pol(ra, c));
      for (let j = N; j >= 0; j--) pts.push(pol(fl[j][0], c + fl[j][1]));
      if (rf < r0) pts.push(pol(rf, c + half(r0)));
      pts.push(pol(rf, c + step / 2));
    }
    if (gearCache.size > 300) gearCache.clear();
    gearCache.set(key, pts); return pts;
  }
  function camR(p, t) { // t in turns, 0 = top of the cam as drawn at rot 0
    t = mod1(t);
    const c = (1 + cos(TAU * t)) / 2, sm = x => x * x * (3 - 2 * x);
    switch (p.shape) {
      case 'eccentric': { const e = p.lift / 2, R = p.base + e, a = TAU * t; return e * cos(a) + sqrt(R * R - (e * sin(a)) ** 2); }
      case 'egg': return p.base + p.lift * c * c;
      case 'lobes': return p.base + p.lift * (1 + cos(TAU * t * p.n)) / 2;
      case 'heart': return p.base + p.lift * abs(1 - 2 * t);
      case 'dwell': { const u = abs(1 - 2 * t); return p.base + p.lift * (u > .72 ? 1 : u < .28 ? 0 : sm((u - .28) / .44)); }
      case 'snail': return p.base + p.lift * min(t / .985, (1 - t) / .015);
      case 'custom': { const q = p.pts, n = q.length, x = t * n, i = floor(x), u = x - i, g = k => q[(k + n) % n], a = g(i - 1), b = g(i), d = g(i + 1), e = g(i + 2); return p.base + p.lift * clamp(.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u ** 3), 0, 1); }
    }
    return p.base;
  }
  function camPts(p) { const o = [], n = 240, s = p.flip ? -1 : 1; for (let i = 0; i < n; i++) o.push(pol(camR(p, i / n), UP + s * TAU * i / n)); return o; }

  /* A drawn part: `out` is its outline and holes in mm round its axle, `sk` the sketch they came from (to open it again),
     `r` and `low` how far the outline is from the axle at most and at least. What rests on it is moved like by a cam. */
  function drawn(p, out, sk) {
    p.out = out; p.sk = sk; p.r = max(...out.p.map(q => hypot(q[0], q[1]))); p.low = inside(out.p, 0, 0) ? segDist(out.p, 0, 0) : 0; return p;
  }
  const sized = (p, a) => a.map(([x, y]) => [x * p.scale / 100, y * p.scale / 100]);
  const lowR = p => p.type === 'cam' ? p.base : p.low * p.scale / 100;
  function rimPts(p, b) { // what a follower rests on, close enough together that it does not dip between two points
    if (p.type === 'cam') return camPts(p);
    const s = sized(p, p.out.p), o = [], step = max(1, outerR(p, b) / 40);
    s.forEach((q, i) => { const r = s[(i + 1) % s.length], n = ceil(hypot(r[0] - q[0], r[1] - q[1]) / step); for (let k = 0; k < n; k++) o.push([q[0] + (r[0] - q[0]) * k / n, q[1] + (r[1] - q[1]) * k / n]); }); return o;
  }

  function windows(ri, ro, style, n, avoid, b) {
    let w = [];
    if (style === 'solid' || ro - ri < 5) return w;
    if (style === 'holes') { const q = (ri + ro) / 2, r = min((ro - ri) / 2, sin(Math.PI / n) * q - 1.5); if (r > 1.5) for (let i = 0; i < n; i++) w.push({ c: [...pol(q, UP + (i + .5) * TAU / n), r] }); }
    else {
      const sw = max(4, b.thick * 1.4), ho = asin(min(1, sw / 2 / ro)), hi = asin(min(1, sw / 2 / ri)), st = TAU / n;
      if (st - 2 * hi < .1) return w;
      for (let i = 0; i < n; i++) { const a = UP + i * st; w.push({ p: [...arc(0, 0, ro, a + ho, a + st - ho), ...arc(0, 0, ri, a + st - hi, a + hi)] }); }
    }
    return avoid ? w.filter(s => s.c ? hypot(s.c[0] - avoid[0], s.c[1] - avoid[1]) > s.c[2] + avoid[2] : !inside(s.p, avoid[0], avoid[1]) && segDist(s.p, avoid[0], avoid[1]) > avoid[2]) : w;
  }

  const poly = p => p.custom && p.shape === 'import' ? p.custom : null;
  function figureShape(p) {
    const src = poly(p) || (() => { const f = FIG[p.shape] || FIG.star; return { p: f.fn ? f.fn() : flatten(f.d), holes: f.eye ? [{ c: f.eye }] : [], box: 100 }; })();
    const k = p.w / 100, kx = k * (p.flip ? -1 : 1), ky = k * p.stretch / 100;
    const T = ([x, y]) => [(x - 50) * kx, (y - 50) * ky];
    return { outer: { p: src.p.map(T) }, holes: src.holes.map(h => h.c ? (p.stretch === 100 ? { c: [...T(h.c), h.c[2] * k] } : { p: circlePts(h.c[0], h.c[1], h.c[2], 28).map(T) }) : { p: h.p.map(T) }) };
  }

  const pinsOf = p => p.type === 'bar' ? p.hs.map((_, i) => 'h' + i) : p.type === 'crank' || p.type === 'slider' || p.type === 'rack' ? ['p'] : p.type === 'ratchet' ? ['a'] : p.type === 'swing' ? (p.b > 0 ? ['b'] : []) : (p.type === 'gear' || p.type === 'pulley' || p.type === 'own') && p.pin > 0 ? ['p'] : p.type === 'lever' ? (p.b > 0 ? ['a', 'b'] : ['a']) : [];
  function pinLocal(p, pin, th0 = 0) {
    if (p.type === 'bar') return [holeAt(p, holeNo(pin)), 0];
    if (p.type === 'lever') return pin === 'b' ? pol(p.b, rad(p.bend)) : [p.a, 0];
    if (p.type === 'slider' || p.type === 'rack') return [0, 0];
    if (p.type === 'ratchet') return [p.arm, 0];
    if (p.type === 'swing') return [-p.b, 0];
    return pol(p.pin, p.type === 'gear' ? rad(p.rot) + UP - th0 : UP);
  }

  const stadium = (x0, x1, w) => [...arc(x1, 0, w, UP, -UP), ...arc(x0, 0, w, -UP, 1.5 * Math.PI)];
  const slotX = (x0, x1, w) => ({ p: stadium(x0, x1, w) });
  /* Parts made of several pieces at different heights: [name, frame, face, colour shift] from the back. */
  function bodies(d, p, m) {
    const b = d.board;
    if (p.type === 'gdrive') {
      const g = genevaGeo(p, b), pts = [], N = 160, F = g.R + .6, w = pinR(b) + 3;
      for (let i = 0; i < N; i++) { const x = TAU * i / N, s = g.D * sin(x), q = F * F - s * s; let r = g.lock; if (cos(x) > 0 && q > 0) r = min(r, g.D * cos(x) - sqrt(q)); pts.push(pol(max(1, r), x + UP)); }
      const hub = max(hubR(b), 6);
      return [[tx('דיסקת נעילה'), '', { outer: { p: pts }, holes: [tightHole(b)], label: [0, (hub + g.lock) / 2, 0] }, 0], [tx('זרוע הפין'), '', { outer: { p: [...arc(0, 0, hub, 0, Math.PI), ...arc(0, -g.a, w, Math.PI, TAU)] }, holes: [tightHole(b), { c: [0, -g.a, pinT(b)] }] }, 1]];
    }
    if (p.type === 'ratchet') {
      const g = ratGeo(p, b), k = p.flip ? -1 : 1, fl = q => k > 0 ? q : q.map(([x, y]) => [x, -y]).reverse(), wh = [], ph = pinR(b), w = max(6, ph + 3.2);
      for (let i = 0; i < p.teeth; i++) { const a = i * g.step; wh.push(pol(g.ri, a), pol(g.R, a)); for (let j = 1; j < 5; j++) wh.push(pol(g.R - g.h * j / 5, a + g.step * j / 5)); }
      const t = g.tip, pawl = fl([...arc(g.q, 0, w - 2, -Math.PI * .85, .1), pol(g.ri + min(g.h, 4) + .1, t - .03), pol(g.ri + .3, t - .015), ...arc(g.q, 0, w - 2, Math.PI * .8, Math.PI)]);
      const pf = { outer: { p: pawl }, holes: [{ c: [g.q, 0, ph] }] }, wi = windows(hubR(b) + .5, g.ri - 6, 'holes', 6, null, b);
      return [[tx('זרוע'), 'arm', { outer: { p: stadium(0, p.arm, w) }, holes: [looseHole(b), { c: [p.arm, 0, pinT(b)] }, { c: [g.q, 0, pinT(b)] }], label: [(g.q + p.arm) / 2, 0, 0] }, 1], [tx('גלגל'), '', { outer: { p: fl(wh) }, holes: [tightHole(b), ...wi], label: [0, -(wi.length ? g.ri - 3 : (g.ri + hubR(b)) / 2), 0] }, 0], [tx('לשונית דוחפת'), 'arm', pf, 2], [tx('לשונית עוצרת'), 'hold', pf, 2]];
    }
    return null;
  }
  /* The outline that is both drawn on screen and cut from the sheet. */
  function face(d, p, m) {
    const b = d.board, hub = hubR(b), ph = pinR(b), th0 = m.th0[p.id] || 0;
    const hole = p.free ? looseHole(b) : tightHole(b);
    const pin = pinsOf(p).length && ROT[p.type] ? pinLocal(p, 'p', th0) : null;
    const up = (r) => { const a = UP - th0, q = pol(r, a); return [q[0], q[1], -th0]; };
    switch (p.type) {
      case 'gear': case 'pulley': {
        const gear = p.type === 'gear', M = modul(b), ro = gear ? M * (p.teeth / 2 - 1.22) : p.d / 2;
        const rim = max(6, gear ? M * 1.6 : 4.5), solid = ro - rim - wideR(b) > 8 ? wideR(b) : hub, wi = windows(solid + .5, ro - rim, p.style, p.n, pin && [...pin, ph + 2.5], b);
        const holes = [hole, ...wi]; if (pin) holes.push({ c: [...pin, pinT(b)] });
        return { outer: gear ? { p: gearPts(p.teeth, M, b.backlash) } : { c: [0, 0, p.d / 2 + p.lip] }, holes, label: up(wi.length ? ro - rim / 2 : (hub + ro) / 2) };
      }
      case 'crank': { const holes = [hole, { c: [...pin, pinT(b)] }]; if (p.extra) for (let r = hub + ph + 1, i = 1; r + ph + 2.5 < p.d / 2 && i < 8; r += 2 * ph + 2.2, i++) holes.push({ c: [...pol(r, UP + i * TAU / 8), ph] }); return { outer: { c: [0, 0, p.d / 2] }, holes, label: [0, (hub + p.d / 2) / 2, 0] }; }
      case 'cam': { const a = -Math.PI / 2; return { outer: { p: camPts(p) }, holes: [hole], label: [...pol((hub + p.base + p.lift * .5) / 2 + 1, a), 0] }; }
      case 'own': {
        const outer = { p: sized(p, p.out.p) }, cut = p.out.holes.map(h => ({ p: sized(p, h) })), holes = [hole, ...cut]; if (pin) holes.push({ c: [...pin, pinT(b)] });
        const ok = ([x, y]) => inside(outer.p, x, y) && [outer, ...cut].every(s => segDist(s.p, x, y) > 3) && !cut.some(s => inside(s.p, x, y)) && (!pin || hypot(x - pin[0], y - pin[1]) > 6 + ph), at = [0, 1, 2].flatMap(i => [Math.PI / 2, 0, Math.PI, UP].map(a => pol(hub + 4 + i * 5, a))).find(ok);
        return { outer, holes, label: at && [...at, 0] };
      }
      case 'hand': { const w = b.axle / 2 + 3.5; return { outer: { p: [...arc(0, 0, hub + 1, 0, Math.PI), ...arc(0, -p.arm, w, Math.PI, TAU)] }, holes: [hole, { c: [0, -p.arm, pinR(b)] }], label: [0, -p.arm / 2, 0] }; }
      case 'bar': {
        const w = p.width / 2, x = p.hs.map((_, i) => holeAt(p, i)), z = x.length - 1; let far = 0; for (let i = 1; i <= z; i++) if (x[i] - x[i - 1] > x[far + 1] - x[far]) far = i - 1;
        return { outer: { p: stadium(x[0], x[z], w) }, holes: x.map((v, i) => i === p.ax ? shift(m.turns && m.turns[p.id] ? tightHole(b) : looseHole(b), v, 0) : { c: [v, 0, m.grip && m.grip[p.id + 'h' + i] ? pinT(b) : ph] }), label: [(x[far] + x[far + 1]) / 2, 0, 0] };
      }
      case 'lever': {
        const w = p.width / 2, B = rad(p.bend), holes = [looseHole(b), { c: [p.a, 0, pinT(b)] }];
        let pts;
        if (p.b > 0) {
          holes.push({ c: [...pinLocal(p, 'b'), pinT(b)] });
          if (abs(p.bend - 180) < .5) pts = [...arc(p.a, 0, w, UP, -UP), ...arc(-p.b, 0, w, -UP, 1.5 * Math.PI)];
          else { // two arms meeting at the pivot: a rounded outer corner and a mitred inner one
            const small = p.bend < 180, h = (small ? B : TAU - B) / 2, q = w / sin(h), inner = pol(q, small ? B / 2 : B / 2 + Math.PI), e = pinLocal(p, 'b');
            pts = small ? [...arc(e[0], e[1], w, B - Math.PI / 2 + Math.PI, B - Math.PI / 2), inner, ...arc(p.a, 0, w, Math.PI / 2, -Math.PI / 2), ...arc(0, 0, w, -Math.PI / 2, B + Math.PI / 2 - TAU)]
              : [...arc(p.a, 0, w, -Math.PI / 2, Math.PI / 2), ...arc(0, 0, w, Math.PI / 2, B - Math.PI / 2), ...arc(e[0], e[1], w, B - Math.PI / 2, B + Math.PI / 2), inner];
          }
        } else pts = [...arc(p.a, 0, w, UP, -UP), ...arc(0, 0, max(w, hub), -UP, 1.5 * Math.PI)];
        return { outer: { p: pts }, holes, label: [p.a * .5, 0, 0] };
      }
      case 'slider': case 'follower': case 'yoke': case 'rack': {
        const G = p.guide * b.pitch, w = p.width / 2, r = m.range[p.id], L = G + p.head - r[0], lr = looseR(b), sl = [];
        const slot = (a, z) => sl.push({ p: [...arc(0, -a, lr, 0, Math.PI), ...arc(0, -z, lr, Math.PI, TAU)] });
        const lo = [-r[1] - 1, -r[0] + 1], hi = [G - r[1] - 1, G - r[0] + 1];
        if (lo[1] + 2 * lr + 3 > hi[0]) slot(lo[0], hi[1]); else { slot(...lo); slot(...hi); }
        let o; const top = [[w, -L + 3], [w - 3, -L], [-w + 3, -L], [-w, -L + 3]];
        if (p.type === 'slider') { o = [...arc(0, 0, w, Math.PI, 0), ...top]; sl.push({ c: [0, 0, pinT(b)] }); }
        else if (p.type === 'yoke') { const c = m.crank[p.id] || { l: 0, a: 12 }, h = ph + 3.5; sl.push(slotX(c.l - c.a, c.l + c.a, ph)); o = [...arc(min(c.l - c.a, -w + h), 0, h, -UP, 1.5 * Math.PI), [-w, -h], ...top.slice().reverse(), [w, -h], ...arc(max(c.l + c.a, w - h), 0, h, UP, -UP)]; }
        else if (p.type === 'rack') { // straight teeth down one side, lined up with the gear it meets
          const k = m.rack[p.id] || { off: 10, side: 1, ph: 0, z: [12, 40] }, M = modul(b), pt = Math.PI * M, q = pt / 4 - b.backlash / 4, T = tan(PA), wr = k.off - 1.22 * M, wt = k.off + M; let i0 = ceil((k.z[0] - k.ph) / pt), i1 = floor((k.z[1] - k.ph) / pt); const teeth = [], z0 = k.ph + i0 * pt - pt / 2, z1 = k.ph + i1 * pt + pt / 2;
          for (let i = i1; i >= i0; i--) { const c = k.ph + i * pt; teeth.push([wr, -(c + q + 1.22 * M * T)], [wt, -(c + q - M * T)], [wt, -(c - q + M * T)], [wr, -(c - q - 1.22 * M * T)]); }
          const t1 = max(L, z1 + 3), low = z0 < 2 ? min(z0 - 1, -w) : null, right = [[w, -t1 + 3], [w, -z1 - max(0, wr - w)], [wr, -z1], ...teeth, [wr, -z0]];
          o = low != null ? [[-w, -low], [-w, -t1 + 3], [-w + 3, -t1], [w - 3, -t1], ...right, [wr, -low]] : [...arc(0, 0, w, 0, Math.PI), [-w, -t1 + 3], [-w + 3, -t1], [w - 3, -t1], ...right, [w, -z0 + max(0, wr - w)]];
          o = o.map(([x, y]) => [x * k.side, y]); sl.push({ c: [0, 0, pinT(b)] });
        }
        else if (p.foot === 'flat') { const F = max(p.footw / 2, w); o = [[-F, 0], [F, 0], [F, -4], [w, -4 - min(8, F - w)], ...top, [-w, -4 - min(8, F - w)], [-F, -4]]; }
        else o = [...arc(0, -w, w, Math.PI, 0), ...top];
        return { outer: { p: o }, holes: sl, label: [0, -(hi[1] + lr + L) / 2, UP], len: L };
      }
      case 'geneva': {
        const g = genevaGeo(p, b), pts = [], st = TAU / g.n, B = g.lock + .35, hw = asin(min(1, g.w / g.R));
        for (let k = 0; k < g.n; k++) { const c = k * st, u = pol(1, c), v = [-u[1], u[0]], mouth = sqrt(max(0, g.R * g.R - g.w * g.w)); pts.push([mouth * u[0] - g.w * v[0], mouth * u[1] - g.w * v[1]], ...arc(g.deep + g.w > 0 ? (g.deep + g.w) * u[0] : 0, (g.deep + g.w) * u[1], g.w, c - Math.PI / 2, c - Math.PI * 1.5, 10), [mouth * u[0] + g.w * v[0], mouth * u[1] + g.w * v[1]]);
          for (let i = 1; i < 24; i++) { const x = hw + (st - 2 * hw) * i / 24, e = x - st / 2, q = B * B - (g.D * sin(e)) ** 2, r = q > 0 ? min(g.R, g.D * cos(e) - sqrt(q)) : g.R; pts.push(pol(r, c + x)); } }
        return { outer: { p: pts }, holes: [hole], label: [...pol((hub + g.D - g.lock) / 2, st / 2), st / 2 - UP] };
      }
      case 'gdrive': return bodies(d, p, m)[1][2];
      case 'ratchet': return bodies(d, p, m)[1][2];
      case 'swing': { const c = m.crank[p.id], D = c ? c.D : 30, a = c ? c.a : 12, w = p.width / 2, e = D + a + ph + p.head, holes = [looseHole(b), slotX(D - a, D + a, ph)]; if (p.b > 0) holes.push({ c: [-p.b, 0, pinT(b)] }); return { outer: { p: stadium(-p.b, e - w, w) }, holes, label: [(D + a + ph + e) / 2, 0, 0], len: e }; }
      case 'rod': { const L = m.rod[p.id] ? m.rod[p.id].L : p.len, w = p.width / 2; return { outer: { p: [...arc(L + p.ext, 0, w, UP, -UP), ...arc(0, 0, w, -UP, 1.5 * Math.PI)] }, holes: [{ c: [0, 0, ph] }, { c: [L, 0, ph] }], label: [L / 2, 0, 0] }; }
      case 'figure': return figureShape(p);
    }
    return null;
  }

  function beltGeo(a, ra, b, rb, crossed) {
    const C = hypot(b[0] - a[0], b[1] - a[1]), t = atan2(b[1] - a[1], b[0] - a[0]), q = crossed ? ra + rb : ra - rb;
    if (C <= abs(q) + .01) return null;
    const B = acos(q / C), P = (c, r, x) => { const v = pol(r, x); return f2(c[0] + v[0]) + ' ' + f2(c[1] + v[1]); }, s = crossed ? Math.PI : 0;
    const A = (r, large, sweep) => `A${f2(r)} ${f2(r)} 0 ${large ? 1 : 0} ${sweep} `;
    const d = `M${P(a, ra, t + B)}L${P(b, rb, t + B + s)}` + A(rb, crossed || B > Math.PI / 2, crossed ? 1 : 0) + `${P(b, rb, t - B + s)}L${P(a, ra, t - B)}` + A(ra, crossed || B < Math.PI / 2, 0) + P(a, ra, t + B) + 'Z';
    const vv = (c, r, x) => { const v = pol(r, x); return [c[0] + v[0], c[1] + v[1]]; }, segs = [[vv(a, ra, t + B), vv(b, rb, t + B + s)], [vv(a, ra, t - B), vv(b, rb, t - B + s)]];
    return { d, segs, len: 2 * C * sin(B) + (crossed ? (ra + rb) * (TAU - 2 * B) : ra * (TAU - 2 * B) + rb * 2 * B) };
  }

  /* ---------- kinematics ---------- */
  const title = p => SPEC[p.type].label + ' ' + p.name;
  const at = (f, [x, y]) => [f.x + x * cos(f.a) - y * sin(f.a), f.y + x * sin(f.a) + y * cos(f.a)];
  const dirV = p => [sin(rad(p.dir)), -cos(rad(p.dir))];

  /* Turning is passed along in families. The first family follows the drive itself; a Geneva wheel, a
     ratchet or a gear on a rack starts a family of its own, whose angle is worked out from its source. */
  const REACH = { follower: 12.5, yoke: 8.5, swing: 8.5 }; // pegs: how near a crank or cam must be to take hold
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  function compile(d, still) { // still: places and checks only, without running the motion
    const b = d.board, g = grid(b), M = modul(b), by = {}, pos = {}, th0 = {}, ratio = {}, iss = [], key = {};
    const m = { d, b, g, M, by, pos, th0, ratio, iss, key, range: {}, series: {}, per: {}, rod: {}, cam: {}, crank: {}, rack: {}, gen: {}, rat: {}, root: {}, from: {}, into: {}, bar: {}, from2: {}, grip: {}, deck: {}, sweep: {}, nodes: [], order: [], trace: {}, meshes: [], used: new Set(), jam: false };
    const say = (lvl, msg, ...ids) => { const i = { lvl, msg, ids }; iss.push(i); return i; };
    const lock = (msg, ...ids) => { if (!m.jam) { m.jam = true; say('err', tx('המנגנון נעול: ') + msg, ...ids); } };
    for (const p of d.parts) by[p.id] = p;
    for (const p of d.parts) if (p.type === 'geneva' && by[p.drv]) { const q = by[p.drv]; p.cd = q.cd = max(1, hypot(q.gx - p.gx, q.gy - p.gy)); q.n = p.n; q.layer = p.layer; m.gen[p.id] = q; }
    for (const p of d.parts) if (p.gx != null) pos[p.id] = [g.ox + p.gx * b.pitch, g.oy + p.gy * b.pitch];
    const rot = d.parts.filter(p => ROT[p.type]), gears = d.parts.filter(p => p.type === 'gear');
    for (const p of rot) { key[p.id] = p.free ? 'f' + p.id : round(pos[p.id][0] * 20) + ',' + round(pos[p.id][1] * 20); th0[p.id] = p.type === 'gear' ? 0 : rad(p.rot); }

    // which gears mesh, and which nearly do
    const links = d.parts.filter(p => p.type === 'mesh' && by[p.a] && by[p.b]), linkOf = (p, q) => links.find(l => l.a === p.id && l.b === q.id || l.a === q.id && l.b === p.id), done = new Set();
    for (let i = 0; i < gears.length; i++) for (let j = i + 1; j < gears.length; j++) {
      const p = gears[i], q = gears[j]; if (p.layer !== q.layer) continue;
      const D = hypot(pos[q.id][0] - pos[p.id][0], pos[q.id][1] - pos[p.id][1]), S = M * (p.teeth + q.teeth) / 2, e = D - S, l = linkOf(p, q); let x;
      if (abs(e) <= .1 * M) { m.meshes.push([p, q]); if (l) done.add(l); }
      else if (e > 0 && e < 1.9 * M) x = say('err', tx('{0} ו{1} רחוקים מדי ב־{2} מ״מ, והשיניים לא משתלבות.', title(p), title(q), e.toFixed(1)), p.id, q.id);
      else if (e < 0 && D > 1) x = say('err', tx('יש חפיפה בין {0} לבין {1}. הזיזו אחד מהם או העבירו אותו לשכבה אחרת.', title(p), title(q)), p.id, q.id);
      if (x) { x.fix = [p.id, q.id]; if (l) done.add(l); }
    }
    for (const l of links) if (!done.has(l)) say('err', tx('{0} ו{1} אמורים להשתלב, אבל השיניים לא נפגשות.', title(by[l.a]), title(by[l.b])), l.a, l.b, l.id).fix = [l.a, l.b];
    // line up the teeth of meshing gears
    const seen = {};
    for (const s of gears) {
      if (seen[s.id]) continue; seen[s.id] = 1; const Q = [s];
      while (Q.length) {
        const p = Q.shift();
        for (const [x, y] of m.meshes) {
          const q = x === p ? y : y === p ? x : null; if (!q) continue;
          const f = atan2(pos[q.id][1] - pos[p.id][1], pos[q.id][0] - pos[p.id][0]), u = (f - th0[p.id]) * p.teeth / TAU, want = f + Math.PI - TAU / q.teeth * (.5 - u);
          if (!seen[q.id]) { seen[q.id] = 1; th0[q.id] = want % (TAU / q.teeth); Q.push(q); }
          else { const e = mod1((want - th0[q.id]) * q.teeth / TAU + .5) - .5; if (abs(e) > .05 && p.id < q.id) say('err', tx('השיניים של {0} ושל {1} לא מסתדרות בתוך מעגל סגור של גלגלים.', title(p), title(q)), p.id, q.id); }
        }
      }
    }
    // bands
    const edges = m.meshes.map(([p, q]) => [key[p.id], key[q.id], -p.teeth / q.teeth, p.id, q.id]);
    m.belts = {};
    for (const l of d.parts) if (l.type === 'belt') {
      const p = by[l.a], q = by[l.b]; if (!p || !q) continue;
      const geo = beltGeo(pos[p.id], p.d / 2, pos[q.id], q.d / 2, l.crossed);
      if (!geo) { say('err', tx('אין מקום ל{0}: הגלגלות קרובות מדי זו לזו.', title(l)), l.id, p.id, q.id); continue; }
      m.belts[l.id] = geo;
      if (p.layer !== q.layer) say('err', tx('{0} מחברת גלגלות בשכבות שונות, ולכן תיפול. העבירו את שתיהן לאותה שכבה.', title(l)), l.id, p.id, q.id);
      edges.push([key[p.id], key[q.id], (l.crossed ? -1 : 1) * p.d / q.d, p.id, q.id]);
    }

    // pegs: [part, x, y, fixed]
    const mount = m.mount = [];
    for (const p of d.parts) if (pos[p.id] && !(p.type === 'bar' && p.ax < 0)) { mount.push([p, ...pos[p.id], !!BAR[p.type]]); if (BAR[p.type]) { const v = dirV(p); mount.push([p, pos[p.id][0] + v[0] * p.guide * b.pitch, pos[p.id][1] + v[1] * p.guide * b.pitch, true]); } }

    // followers find their cam; yokes and slotted levers find their crank; racks find their gear
    const pinned = d.parts.filter(p => ROT[p.type] && p.type !== 'ratchet' && pinsOf(p).length), across = (p, q) => { const v = dirV(p), x = pos[q.id][0] - pos[p.id][0], y = pos[q.id][1] - pos[p.id][1]; return { t: x * v[0] + y * v[1], l: -x * v[1] + y * v[0] }; };
    for (const p of d.parts) {
      if (p.off) continue; // taken off by hand: stays loose even next to a crank or a cam
      if (p.type === 'follower') {
        let best = null; for (const c of d.parts) if ((c.type === 'cam' || c.type === 'own') && c.layer === p.layer) { const { t, l } = across(p, c); if (t < 0 && -t < REACH.follower * b.pitch && abs(l) < lowR(c) + p.width / 2 && (!best || -t < best.t)) best = { c, t: -t }; }
        if (best) { m.cam[p.id] = { c: best.c, v: dirV(p), pts: rimPts(best.c, b) }; m.from[p.id] = best.c.id; } else say('warn', tx('{0}: אין פיקה מתחתיו בשכבה {1}.', title(p), p.layer), p.id);
      }
      if (p.type === 'yoke') {
        let best = null; for (const c of pinned) if (c.layer === p.layer) { const { t, l } = across(p, c); if (t < 0 && -t < REACH.yoke * b.pitch && abs(l) < 1.6 * b.pitch && (!best || -t < -best.t)) best = { c, t, l, a: c.pin }; }
        if (best) { m.crank[p.id] = best; m.from[p.id] = best.c.id; } else say('warn', tx('{0}: אין גלגל ארכובה מתחתיו בשכבה {1}.', title(p), p.layer), p.id);
      }
      if (p.type === 'swing') {
        let best = null; for (const c of pinned) if (c.layer === p.layer) { const D = hypot(pos[c.id][0] - pos[p.id][0], pos[c.id][1] - pos[p.id][1]); if (D > 1 && D < REACH.swing * b.pitch && (!best || D < best.D)) best = { c, D, a: c.pin }; }
        if (best) { m.crank[p.id] = best; m.from[p.id] = best.c.id; if (best.D - best.a - pinR(b) < looseR(b) + 3) say('err', tx('{0} קרוב מדי אל {1}. הרחיקו אותם או קרבו את הפין למרכז.', title(p), title(best.c)), p.id, best.c.id); } else say('warn', tx('{0}: אין גלגל ארכובה בשכבה {1} שיניע אותו.', title(p), p.layer), p.id);
      }
      if (p.type === 'rack') {
        let best = null; for (const c of gears) if (c.layer === p.layer) { const f = rackFit(d, p, c); if (f && f.t > -p.tail - 3 * b.pitch && f.t < (p.guide + 6) * b.pitch && (!best || abs(f.t) < abs(best.t))) best = { ...f, c }; }
        if (best) m.rack[p.id] = best; else say('warn', tx('{0}: אין לידו גלגל שיניים בשכבה {1}. הניחו גלגל צמוד לפס.', title(p), p.layer), p.id);
      }
      if (p.type === 'geneva' && m.gen[p.id]) {
        const G = genevaGeo(p, b), need = max((looseR(b) + 3.6) / (1 - cos(Math.PI / G.n)), (hubR(b) - .5) / (1 - sin(Math.PI / G.n)), (hubR(b) + 3 + G.w + max(3, b.thick)) / sin(Math.PI / G.n));
        if (G.D < need - .5) say('err', tx('{0} ו{1} קרובים מדי. הרחיקו אותם ל־{2} חורים לפחות, או בחרו פחות חריצים.', title(p), title(m.gen[p.id]), ceil(need / b.pitch)), p.id, p.drv);
      }
      if (p.type === 'ratchet') { const G = ratGeo(p, b); if (p.arm < G.q + 2 * pinR(b) + 3) say('err', tx('הזרוע של {0} קצרה מדי. האריכו ל־{1} מ״מ לפחות.', title(p), ceil(G.q + 2 * pinR(b) + 3)), p.id); }
    }

    // a bar on an axle that something turns goes round with it
    const turns = m.turns = {}, spun = m.spun = p => ROT[p.type] || turns[p.id];
    { const on = new Set(d.parts.filter(p => p.type === 'hand' || p.type === 'motor' || p.type === 'ratchet').map(p => key[p.id])), at = p => round(pos[p.id][0] * 20) + ',' + round(pos[p.id][1] * 20); for (const id in m.rack) on.add(key[m.rack[id].c.id]);
      for (let go = true; go;) { go = false; for (const [x, y] of [...edges, ...Object.keys(m.gen).map(id => [key[id], key[m.gen[id].id]])]) if (on.has(x) !== on.has(y)) { on.add(x).add(y); go = true; } }
      for (const p of d.parts) if (p.type === 'bar' && p.ax >= 0 && !p.free && (still && still.turns ? still.turns[p.id] : on.has(at(p)))) { turns[p.id] = 1; key[p.id] = at(p); th0[p.id] = rad(p.rot); rot.push(p); } }

    // rods: work outwards from whatever moves by itself
    const known = {}; for (const p of d.parts) if (spun(p) && p.type !== 'ratchet' || m.crank[p.id]) known[p.id] = 1;
    const home = m.home = p => {
      if (p.type === 'lever' || p.type === 'ratchet' || p.type === 'bar') return { x: pos[p.id][0], y: pos[p.id][1], a: rad(p.rot) };
      if (p.type === 'swing') { const c = m.crank[p.id]; return { x: pos[p.id][0], y: pos[p.id][1], a: c ? atan2(pos[c.c.id][1] - pos[p.id][1], pos[c.c.id][0] - pos[p.id][0]) : rad(p.rot) }; }
      const v = dirV(p); return { x: pos[p.id][0] - v[0] * p.tail, y: pos[p.id][1] - v[1] * p.tail, a: rad(p.dir) };
    };
    const mean = (p, pin) => ROT[p.type] && p.type !== 'ratchet' ? pos[p.id] : at(home(p), pinLocal(p, pin));
    let todo = d.parts.filter(p => p.type === 'rod' && by[p.a] && by[p.b]);
    for (const r of todo) { const p = by[r.a], q = by[r.b]; m.rod[r.id] = { L: r.len }; if (r.auto) { const u = mean(p, r.pa), w = mean(q, r.pb); m.rod[r.id].L = max(5, hypot(u[0] - w[0], u[1] - w[1])); } if (p.layer !== q.layer) say('err', tx('{0} מחבר חלקים בשכבות שונות. העבירו את שניהם לאותה שכבה.', title(r)), r.id, p.id, q.id); }
    const onPin = {}, claim = (k, p) => { if (onPin[k]) say('err', tx('{0} ו{1} יושבים על אותו פין ויתנגשו. חברו אחד מהם לפין אחר.', title(onPin[k]), title(p)), p.id, onPin[k].id); else onPin[k] = p; };
    for (const r of todo) { claim(r.a + r.pa, r); claim(r.b + r.pb, r); }
    for (const id in m.crank) { claim(m.crank[id].c.id + 'p', by[id]); m.used.add(m.crank[id].c.id); }
    const rods = () => { let any = false; for (let go = true; go;) {
      go = false;
      todo = todo.filter(r => {
        const A = known[r.a], B = known[r.b]; if (!A && !B) return true;
        if (A && B) { say('err', tx('{0} מחבר שני חלקים שכבר זזים בעצמם, ולכן המנגנון יינעל.', title(r)), r.id); return false; }
        const [s, sp, t, tp] = A ? [r.a, r.pa, r.b, r.pb] : [r.b, r.pb, r.a, r.pa], T = by[t], S0 = mean(by[s], sp), H = home(T); let side;
        if (T.type === 'lever' || T.type === 'ratchet') { const e = at(H, pinLocal(T, tp)); side = ((S0[0] - H.x) * (e[1] - H.y) - (S0[1] - H.y) * (e[0] - H.x)) >= 0 ? 1 : -1; }
        else { const v = dirV(T); side = -T.tail - ((S0[0] - pos[t][0]) * v[0] + (S0[1] - pos[t][1]) * v[1]) >= 0 ? 1 : -1; }
        const o = { r, s, sp, t: T, tp, side, L: m.rod[r.id].L };
        if (T.type === 'lever' && spun(by[s])) { // two equal bars and a rod as long as the way between their axles: they stay parallel
          const g = [pos[t][0] - pos[s][0], pos[t][1] - pos[s][1]], l = hypot(...pinLocal(by[s], sp, th0[s])), k = hypot(...pinLocal(T, tp));
          if (abs(l - k) < .3 && abs(o.L - hypot(...g)) < .3) { o.par = true; say('warn', tx('{0} ו{1} באותו אורך. כשהם בקו אחד עם המוט הם עלולים להתהפך, אז סובבו בעדינות או קצרו אחד מהם.', title(by[s]), title(T)), s, t); }
        } m.order.push(o); m.into[t] = o; m.from[t] = s; m.from[r.id] = s; m.used.add(s); known[t] = 1; go = any = true; return false;
      });
    } return any; };
    linkages(rods, known, onPin, say, spun);
    for (const r of todo) say('warn', tx('{0}: אין חיבור למשהו שמסתובב.', title(r)), r.id);
    for (const p of rot) if (p.type !== 'ratchet' && pinsOf(p).length) {
      const top = max(...rot.filter(q => key[q.id] === key[p.id]).map(q => q.layer || 0));
      if (m.used.has(p.id) && top > p.layer) say('err', tx('{0}: חייב להיות החלק העליון על הציר, אחרת המוט ייתקע בציר.', title(p)), p.id);
      if (p.pin + pinR(b) + 1.5 > (p.type === 'gear' ? M * (p.teeth / 2 - 1.22) : p.d / 2)) say('err', tx('הפין של {0} קרוב מדי לקצה.', title(p)), p.id);
      if (p.pin - pinR(b) - 1 < looseR(b)) say('err', tx('הפין של {0} קרוב מדי לציר.', title(p)), p.id);
    }
    for (const p of d.parts) if (p.type === 'figure') { if (p.host && !by[p.host]) p.host = null; if (p.host) m.from[p.id] = p.host; }

    // spread the turning from every drive, then through steppers and racks
    const isDrive = m.isDrive = id => !!by[id] && (by[id].type === 'hand' || by[id].type === 'motor'), drives = rot.filter(p => isDrive(p.id)).sort((p, q) => (q.type === 'motor') - (p.type === 'motor')), kr = {}; m.roots = [];
    if (!drives.length && d.parts.length) say('warn', tx('עדיין אין מה שיסובב את המנגנון. הוסיפו ידית סיבוב או מנוע.'));
    const start = (k, root, r) => {
      kr[k] = { root, r }; const Q = [k];
      while (Q.length) { const a = Q.shift(); for (const [x, y, f, i, j] of edges) for (const [s, t, w] of [[x, y, f], [y, x, 1 / f]]) if (s === a) { const v = kr[a].r * w; if (!kr[t]) { kr[t] = { root: kr[a].root, r: v }; Q.push(t); } else if (kr[t].root !== kr[a].root || abs(kr[t].r - v) > 1e-6 * max(1, abs(v))) lock(tx('{0} ו{1} אמורים להסתובב בשתי מהירויות שונות בבת אחת.', title(by[i]), title(by[j])), i, j); } }
    };
    // each separate train turns by itself; a hand crank on a train that already has a drive is simply carried along
    for (const p of drives) { const k = key[p.id]; if (!kr[k]) { start(k, p.id, p.dir); m.roots.push(p.id); } else if (p.type === 'motor' && abs(kr[k].r * by[kr[k].root].rpm - p.dir * p.rpm) > 1e-3) lock(tx('{0} ו{1} מחוברים זה לזה אבל מסתובבים במהירויות או בכיוונים שונים.', title(p), title(by[kr[k].root])), p.id, kr[k].root); }
    m.drive = by[m.roots[0]] || null;
    const live = m.live = (id, n = 0) => { const p = by[id]; if (!p || n > 60) return false; if (spun(p)) return !!kr[key[id]]; return live(m.from[id], n + 1) || !!m.from2[id] && live(m.from2[id], n + 1); };
    const period = m.period = (id, n = 0) => {
      const p = by[id]; if (!p || n > 40) return TAU; if (!spun(p)) {
        const L = [m.from[id], m.from2[id]].filter(i => i && live(i)); if (L.length < 2) return period(L[0] || m.from[id], n + 1);
        const u = period(L[0], n + 1), w = period(L[1], n + 1); for (let i = 1; i <= 24; i++) if (abs(i * u / w - round(i * u / w)) < 1e-6) return i * u; return 24 * u; // led from two sides
      }
      const k = kr[key[id]]; if (!k) return TAU; if (isDrive(k.root)) return TAU / abs(k.r);
      const q = by[k.root]; let j = 1; const whole = (r, lim) => { for (let i = 1; i <= lim; i++) if (abs(i * r - round(i * r)) < 1e-6) return i; return 1; };
      if (q.type === 'geneva') return q.n * period(q.drv, n + 1) * whole(k.r, 12);
      if (q.type === 'ratchet') { const s = m.rat[q.id] ? m.rat[q.id].s : 0; return s ? q.teeth / gcd(q.teeth, s) * m.rat[q.id].T * whole(k.r, 12) : m.rat[q.id] ? m.rat[q.id].T : TAU; }
      return period(q.id, n + 1);
    };
    const sync = () => { for (const p of rot) { const k = kr[key[p.id]]; ratio[p.id] = k ? k.r : 0; m.root[p.id] = k ? k.root : null; } };
    const own = (p, what) => { const k = key[p.id]; if (kr[k]) { lock(tx('{0} כבר מסתובב ממקור אחר, ולכן {1} לא יכול להזיז אותו.', title(p), what), p.id); return false; } return true; };
    const tried = new Set(); sync();
    for (let go = true; go;) {
      go = false;
      for (const p of d.parts) {
        if (tried.has(p.id)) continue;
        if (p.type === 'geneva' && m.gen[p.id] && live(p.drv)) {
          tried.add(p.id); go = true; if (!own(p, title(m.gen[p.id]))) continue;
          const dv = m.gen[p.id], bt = atan2(pos[dv.id][1] - pos[p.id][1], pos[dv.id][0] - pos[p.id][0]), G = genevaGeo(p, b);
          m.gen[p.id] = { id: dv.id, geo: G, off: UP - (bt + Math.PI) }; start(key[p.id], p.id, 1); sync();
          th0[p.id] = bt + genevaTurn(G, th0[dv.id] + turn(m, dv.id, 0) + m.gen[p.id].off);
        } else if (p.type === 'rack' && m.rack[p.id] && m.into[p.id] && live(p.id)) {
          tried.add(p.id); go = true; const k = m.rack[p.id], c = k.c; if (!own(c, title(p))) continue;
          k.sg = k.side; k.q0 = pose(m, 0)[p.id].q; start(key[c.id], p.id, k.sg / (M * c.teeth / 2)); sync();
        } else if (p.type === 'ratchet' && m.into[p.id] && live(m.from[p.id])) {
          tried.add(p.id); go = true; if (!own(p, tx('המחגר'))) continue;
          const T = period(m.from[p.id]), n = 360, A = [], G = ratGeo(p, b), k = p.flip ? -1 : 1; let bad = false;
          for (let i = 0; i < n; i++) { const f = pose(m, T * i / n)[p.id + '~arm']; if (f.bad) bad = true; A.push(k * atan2(sin(f.a - rad(p.rot)), cos(f.a - rad(p.rot)))); }
          let hi = 0, lo = 0; for (let i = 0; i < n; i++) { if (A[i] > A[hi]) hi = i; if (A[i] < A[lo]) lo = i; }
          const s = bad ? 0 : floor((A[hi] - A[lo] - .02) / G.step), R = m.rat[p.id] = { T, k, s, step: G.step, max: A[hi], lo: T * lo / n, up: T * ((hi - lo + n) % n) / n };
          if (!s && !bad) say('err', tx('התנופה של {0} קטנה מדי ולא מגיעה לשן הבאה. הרחיקו את הפין ממרכז גלגל הארכובה, קצרו את הזרוע או הוסיפו שיניים.', title(p)), p.id);
          R.zero = ratValue(R, 0, A[0]); start(key[p.id], p.id, 1); sync();
          R.rest = rad(p.rot) + k * (A[hi] + G.tip); // where a tooth face stands once the wheel has stopped
          const st = k * G.step; th0[p.id] = R.rest - ratValue(R, R.lo + R.up + 1e-9, A[hi]) + R.zero;
          const want = rad(p.rot) + Math.PI, a = R.rest - k * G.tip; R.hold = a + st * round((want - a) / st);
        }
      }
    }
    for (const p of d.parts) if (p.type === 'ratchet') { const R = m.rat[p.id], a = R ? R.hold : rad(p.rot) + Math.PI, q = pol(ratGeo(p, b).q, a); mount.push([p, pos[p.id][0] + q[0], pos[p.id][1] + q[1], true]); }
    // rack teeth line up with the gear at rest
    for (const id in m.rack) { const k = m.rack[id], c = k.c, r = M * c.teeth / 2, n = k.x.map(v => v * k.side), v = dirV(by[id]), f = atan2(-n[1], -n[0]), pt = Math.PI * M, s = k.side, q = m.into[id] ? pose(m, 0)[id].q : -by[id].tail, fr = mod1((f - th0[c.id]) * c.teeth / TAU); k.ph = k.t - q - s * fr * pt + pt / 2; k.z = [k.t - q - 2.2 * M, k.t - q + 2.2 * M]; }
    for (const p of rot) if (drives.length && !ratio[p.id] && p.type !== 'gdrive') say('warn', tx('{0}: אין חיבור למשהו שמסתובב.', title(p)), p.id);
    for (const p of d.parts) if (p.type === 'rack' && m.rack[p.id] && !m.into[p.id]) say('warn', ratio[m.rack[p.id].c.id] ? tx('{0} ייפול מהגלגל כשהוא ימשיך להסתובב. חברו את הפס במוט חיבור לגלגל ארכובה, והפס יניע את הגלגל.', title(p)) : tx('{0}: חברו אותו במוט חיבור לגלגל ארכובה כדי שיזוז.', title(p)), p.id);

    // same axle, same layer; discs that hit; pegs that pass through a lower disc
    for (const [p, x, y, peg] of mount) if (x < g.ox - .5 || y < g.oy - .5 || x > b.w - g.ox + .5 || y > b.h - g.oy + .5) { if (!iss.some(i => i.off === p.id)) say('err', tx('{0}: היתד יוצא מגבולות הלוח.', title(p)), p.id).off = p.id; }
    const pair = (p, q) => p.drv === q.id || q.drv === p.id || m.meshes.some(([x, y]) => x === p && y === q || x === q && y === p);
    const discs = d.parts.filter(p => DISC[p.type] && (p.layer || p.type !== 'hand')); // (a crank behind the board meets nothing)
    for (const p of rot) if (turns[p.id]) for (const q of rot) if (!turns[q.id] && key[q.id] === key[p.id] && q.layer === p.layer) say('err', tx('{0} ו{1} נמצאים באותו מקום על אותו ציר. העבירו אחד מהם לשכבה אחרת.', title(p), title(q)), p.id, q.id);
    for (let i = 0; i < discs.length; i++) for (let j = i + 1; j < discs.length; j++) {
      const p = discs[i], q = discs[j]; if (p.layer !== q.layer || pair(p, q)) continue;
      const D = hypot(pos[p.id][0] - pos[q.id][0], pos[p.id][1] - pos[q.id][1]);
      if (D < 1) say('err', tx('{0} ו{1} נמצאים באותו מקום על אותו ציר. העבירו אחד מהם לשכבה אחרת.', title(p), title(q)), p.id, q.id);
      else if (!(p.type === 'gear' && q.type === 'gear') && D < outerR(p, b) + outerR(q, b) - .2) say('err', tx('יש התנגשות בין {0} לבין {1}. הזיזו אחד מהם או העבירו אותו לשכבה אחרת.', title(p), title(q)), p.id, q.id);
    }
    const hit = new Set();
    for (const [p, x, y, peg] of mount) if (p.type !== 'motor') for (const q of discs) {
      if (q === p || hit.has(p.id + q.id)) continue;
      const D = hypot(pos[q.id][0] - x, pos[q.id][1] - y);
      if (D < 1 && spun(p)) continue;
      const bar = !DISC[p.type] || peg;
      if ((q.layer < p.layer || bar && q.layer === p.layer) && D < outerR(q, b) + (q.layer < p.layer ? looseR(b) + 1.4 : b.axle / 2 + .3)) { hit.add(p.id + q.id); say('err', tx('היתד של {0} נתקע ב{1}. הזיזו אחד מהם.', title(p), title(q)), p.id, q.id); }
    }

    const far = (sg, x, y) => min(...sg.map(([p, q]) => { const dx = q[0] - p[0], dy = q[1] - p[1], t = clamp(((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return hypot(p[0] + t * dx - x, p[1] + t * dy - y); }));
    for (const l of d.parts) if (l.type === 'belt' && m.belts[l.id]) {
      const L = by[l.a].layer, sg = m.belts[l.id].segs, bad = new Set();
      for (const [p, x, y, peg] of mount) if (p.id !== l.a && p.id !== l.b && (p.layer > L || p.layer === L && (peg || !DISC[p.type])) && far(sg, x, y) < looseR(b) + 2.6 && hypot(x - pos[l.a][0], y - pos[l.a][1]) > 1 && hypot(x - pos[l.b][0], y - pos[l.b][1]) > 1) bad.add(p);
      for (const p of discs) if (p.id !== l.a && p.id !== l.b && p.layer === L && far(sg, ...pos[p.id]) < outerR(p, b) + 1.3) bad.add(p);
      for (const p of bad) say('err', tx('{0} נתקעת ב{1}. הזיזו אחד מהם או העבירו את הגומייה והגלגלות שלה לשכבה אחרת.', title(l), title(p)), l.id, p.id);
    }

    // the handle of a crank sticks out through every layer in front of it
    for (const h of d.parts) if (h.type === 'hand' && h.layer) {
      const [hx, hy] = pos[h.id], k = hubR(b) + 2.3, bad = new Set();
      for (const [q, x, y] of mount) if (q !== h && q.layer > h.layer) {
        const D = hypot(x - hx, y - hy), R = DISC[q.type] ? outerR(q, b) : looseR(b) + 1.4;
        if (D < 1) { if (spun(q)) say('err', tx('{0} חייבת להיות החלק העליון על הציר. העבירו אותה לשכבה גבוהה יותר.', title(h)), h.id, q.id); } else if (D - R < h.arm + k && D + R > h.arm - k) bad.add(q);
      }
      for (const l of d.parts) if (l.type === 'belt' && m.belts[l.id] && by[l.a].layer > h.layer && far(m.belts[l.id].segs, hx, hy) < h.arm + k) bad.add(l);
      for (const q of bad) say('err', tx('הידית של {0} נתקעת ב{1} כשהיא מסתובבת. העבירו אותה לשכבה גבוהה יותר או קצרו את הזרוע.', title(h), title(q)), h.id, q.id);
    }

    // run every moving part through its full cycle: travel, traces, jams
    for (const p of d.parts) if (BAR[p.type]) { const q = p.tail != null ? -p.tail : m.crank[p.id] ? m.crank[p.id].t : -p.guide * b.pitch * .5 - 10; m.range[p.id] = [q, q]; }
    const groups = {}, stuck = new Set(), apart = new Set(), tip = p => { const f = p.hs.map((_, i) => i).filter(i => i !== p.ax && !m.tied[p.id + 'h' + i]); return holeAt(p, f.length ? f.reduce((x, y) => abs(holeAt(p, y)) > abs(holeAt(p, x)) ? y : x) : p.hs.length - 1); };
    for (const p of d.parts) if (!LINK[p.type] || p.type === 'rod') if (live(p.id)) { const T = m.per[p.id] = period(p.id); (groups[T.toFixed(5)] ||= { T, L: [] }).L.push(p); }
    m.driveOf = id => { for (let i = 0; id && i < 60; i++) { const p = by[id]; if (!p) return null; if (spun(p)) { const q = m.root[id]; if (!q) return null; if (isDrive(q)) return q; id = m.gen[q] ? m.gen[q].id : m.from[q]; } else id = m.from2[id] && !live(m.from[id]) ? m.from2[id] : m.from[id]; } return null; }; // which crank or motor moves this part
    if (!m.jam && !still) for (const w in groups) {
      const { T, L } = groups[w], fast = min(...L.map(p => { let q = p, i = 0; while (q && !spun(q) && i++ < 40) q = by[m.from[q.id]]; while (q && !isDrive(m.root[q.id]) && i++ < 40) q = m.root[q.id] ? by[m.from[m.root[q.id]] || (m.gen[m.root[q.id]] || {}).id] : null; return q ? TAU / abs(ratio[q.id] || 1) : T; })), N = clamp(round(180 * T / fast), 180, 1080);
      for (let i = 0; i <= N; i++) {
        const o = pose(m, T * i / N); for (const id of parted(m, o)) if (live(id)) apart.add(id);
        for (const p of L) {
          const f = o[p.type === 'ratchet' ? p.id + '~arm' : p.id]; if (!f) continue;
          if (f.bad) stuck.add(p.id);
          if (BAR[p.type] || p.type === 'lever' || p.type === 'swing' || p.type === 'bar' && !spun(p)) {
            const h = p.type === 'swing' ? home(p).a : rad(p.rot || 0), v = f.q != null ? f.q : deg(atan2(sin(f.a - h), cos(f.a - h))); (m.series[p.id] ||= []).push(v);
            if (f.q != null) m.range[p.id] = i ? [min(m.range[p.id][0], v), max(m.range[p.id][1], v)] : [v, v];
          }
          if (p.type === 'figure' || p.type === 'rod' && p.ext > 0 || p.type === 'lever' || p.type === 'swing' || p.type === 'slider' || p.type === 'yoke' || p.type === 'bar' && !spun(p)) (m.trace[p.id] ||= []).push(p.type === 'bar' ? at(f, [tip(p), 0]) : p.type === 'lever' ? at(f, [p.a, 0]) : p.type === 'rod' ? at(f, [m.rod[p.id].L + p.ext, 0]) : p.type === 'swing' ? at(f, [m.crank[p.id].D + m.crank[p.id].a + p.head, 0]) : [f.x, f.y]);
        }
      }
    }
    for (const id in m.rack) { const k = m.rack[id], r = m.range[id]; k.z = [k.t - r[1] - 2.2 * M, k.t - r[0] + 2.2 * M]; }
    if (m.nodes.length) {
      const o = pose(m, 0), rest = new Set(d.parts.filter(p => p.type === 'bar' && o[p.id].bad).map(p => p.id)), tight = new Set([...parted(m, o), ...apart]);
      for (const id of tight) if (!rest.has(id) && !stuck.has(id)) say('err', tx('{0} נעול: יותר מדי חורים שלו כבר קבועים במקום. שחררו אחד מהם, או חברו מוט נוסף ביניהם.', title(by[id])), id).jam = 1;
      for (const id of rest) { stuck.delete(id); say('err', tx('{0} לא מגיע לחור שאליו הוא מחובר. האריכו אותו או קרבו את הצירים.', title(by[id])), id).jam = 1; }
      const bars = [...stuck].filter(id => by[id].type === 'bar'); for (const id of bars) stuck.delete(id);
      if (bars.length) say('err', tx('{0} נתקע באמצע הסיבוב. קצרו את המוט שמסתובב, או האריכו אחד מהאחרים.', title(by[bars[0]])), ...bars).jam = 1;
    }
    for (const id of stuck) if (by[id].type !== 'rod') say('err', tx('{0} לא מצליח להשלים סיבוב מלא. קרבו את הפין למרכז, או האריכו את הזרוע או את המוט.', title(by[id])), id);
    for (const p of d.parts) if (BAR[p.type]) {
      const r = m.range[p.id], need = looseR(b) + 2 + (p.type === 'follower' ? (p.foot === 'flat' ? 5 : 3) : p.type === 'yoke' ? pinR(b) + 3.5 : pinR(b) + 1);
      if (-r[1] - 1 < need) say('err', tx('{0} נתקע ביתד המוביל התחתון. הרחיקו אותו{1}.', title(p), p.tail != null ? tx(' או האריכו את הזנב') : ''), p.id);
      if (p.width < 2 * looseR(b) + 4) say('err', tx('{0} צר מדי בשביל החריץ. הרחיבו ל־{1} מ״מ לפחות.', title(p), ceil(2 * looseR(b) + 4)), p.id);
      const s = m.series[p.id], c = m.cam[p.id];
      if (s && c && isDrive(m.root[c.c.id])) { let up = 0; for (let i = 1; i < s.length; i++) up = max(up, s[i] - s[i - 1]); if (up > 1.6 * outerR(c.c, b) * TAU / (s.length - 1) + .3) say('err', tx('{0} תלולה מדי ו{1} לא יצליח לטפס עליה. הפכו את הפיקה, שנו את כיוון הסיבוב או הקטינו את ההרמה.', title(c.c), title(p)), c.c.id, p.id); }
    }
    for (const p of d.parts) if ((p.type === 'lever' || p.type === 'swing' || p.type === 'bar') && p.width < 2 * looseR(b) + 4) say('err', tx('{0} צר מדי בשביל הציר שלו. הרחיבו ל־{1} מ״מ לפחות.', title(p), ceil(2 * looseR(b) + 4)), p.id);
    for (const p of d.parts) if (p.type === 'cam' && p.base < hubR(b)) say('err', tx('הבסיס של {0} קטן מדי בשביל הציר.', title(p)), p.id);
    for (const p of d.parts) if (p.type === 'own') {
      const F = [p.out.p, ...p.out.holes].map(q => sized(p, q)), clear = (x, y, r) => inside(F[0], x, y) && !F.slice(1).some(h => inside(h, x, y)) && F.every(h => segDist(h, x, y) >= r);
      if (!clear(0, 0, looseR(b) + 1.5)) say('err', tx('חור הציר של {0} קרוב מדי לקצה. הזיזו אותו בציור או הגדילו את החלק.', title(p)), p.id);
      if (p.pin && (!clear(...pinLocal(p, 'p'), pinT(b) + 1.5) || p.pin < looseR(b) + pinT(b) + 1)) say('err', tx('הפין של {0} לא יושב על החלק. שנו את המרחק שלו מהמרכז.', title(p)), p.id);
    }
    if (b.pitch < 2 * looseR(b) + 1.5) say('err', tx('החורים בלוח גדולים מדי למרווח הזה. בחרו ציר דק יותר או מרווח גדול יותר.'));
    decks(m, still && still.sweep, iss.some(i => i.jam) ? () => {} : say);
    iss.sort((x, y) => (x.lvl === 'err' ? 0 : 1) - (y.lvl === 'err' ? 0 : 1));
    return m;

    /* Bars. A joint is a point shared by a bar and other parts. What moves by itself is known; from there a bar with two
       known points is placed by them, and two parts that each have one known point meet where their two circles cross.
       What is left over is held still, or hangs, so that it can always be drawn. */
    function linkages(rods, known, onPin, say, spun) {
      const up = {}, find = k => up[k] === k || up[k] == null ? k : up[k] = find(up[k]), tied = m.tied = {}, bars = d.parts.filter(p => p.type === 'bar');
      for (const l of d.parts) if (l.type === 'joint' && by[l.a] && by[l.b]) { const x = l.a + '/' + l.pa, y = l.b + '/' + l.pb; up[x] ??= x; up[y] ??= y; up[find(x)] = find(y); }
      const sets = {}; for (const k in up) (sets[find(k)] ||= []).push(k.split('/')); m.nodes = Object.values(sets).map(L => L.map(([id, pin]) => ({ id, pin })));
      for (const n of m.nodes) for (const q of n) { tied[q.id + q.pin] = n; if (onPin[q.id + q.pin]) say('err', tx('{0} ו{1} יושבים על אותו פין ויתנגשו. חברו אחד מהם לפין אחר.', title(onPin[q.id + q.pin]), title(by[n.find(o => o.id !== q.id && by[o.id].type === 'bar')?.id || q.id])), q.id); if (spun(by[q.id])) m.used.add(q.id); }
      const ground = p => ({ x: pos[p.id][0], y: pos[p.id][1] }), seen = q => n => n.find(o => o.id !== q && known[o.id]);
      const held = p => p.hs.map((_, i) => { if (i === p.ax) return { i, at: ground(p) }; const n = tied[p.id + 'h' + i], o = n && seen(p.id)(n); return o ? { i, ...o } : null; }).filter(Boolean);
      const view = still && still.at, lies = p => view && view[p.id] || home(p), rest = o => { const f = view || pose(m, 0), q = by[o.id]; return o.at ? [o.at.x, o.at.y] : at(f[q.type === 'ratchet' ? o.id + '~arm' : o.id], pinLocal(q, o.pin, th0[o.id])); };
      const place = (p, how, ...src) => { m.bar[p.id] = how; known[p.id] = 1; const L = [...new Set(src.filter(o => !o.at).map(o => o.id))]; if (L[0]) m.from[p.id] = L[0]; if (L[1]) m.from2[p.id] = L[1]; for (const id of L) if (spun(by[id])) m.used.add(id); };
      const step = () => {
        for (const p of bars) if (!known[p.id]) { const H = held(p); if (H.length > 1) { place(p, { aim: [H[0], H.at(-1)] }, H[0], H.at(-1)); return true; } }
        for (const p of bars) if (!known[p.id]) {
          const [h] = held(p); if (!h) continue;
          for (let j = 0; j < p.hs.length; j++) for (const q of j === h.i ? [] : tied[p.id + 'h' + j] || []) {
            const t = by[q.id]; if (t === p || known[q.id]) continue; const L = abs(p.hs[j] - p.hs[h.i]), P = rest(h);
            if (t.type === 'bar') {
              const [g] = held(t), k = holeNo(q.pin); if (!g || g.i === k) continue; const Q = rest(g), J = at(lies(t.ax >= 0 || p.ax < 0 ? t : p), pinLocal(t.ax >= 0 || p.ax < 0 ? t : p, t.ax >= 0 || p.ax < 0 ? q.pin : 'h' + j)), r = abs(t.hs[k] - t.hs[g.i]);
              const side = (Q[0] - P[0]) * (J[1] - P[1]) - (Q[1] - P[1]) * (J[0] - P[0]) >= 0 ? 1 : -1; let par = false; // equal bars over an equal way stay parallel: h leads, g stands
              for (const [u, w, ru, rw] of [[h, g, L, r], [g, h, r, L]]) if (w.at && !u.at && spun(by[u.id])) { const C = pos[u.id]; if (abs(hypot(P[0] - Q[0] + 0, P[1] - Q[1]) - 0) > 0 && abs(ru - hypot(C[0] - w.at.x, C[1] - w.at.y)) < .3 && abs(rw - hypot(...pinLocal(by[u.id], u.pin, th0[u.id]))) < .3) { par = { c: C, u, w }; say('warn', tx('{0} ו{1} באותו אורך. כשהם בקו אחד עם המוט הם עלולים להתהפך, אז סובבו בעדינות או קצרו אחד מהם.', title(by[u.id]), title(w === g ? t : p)), u.id, w === g ? t.id : p.id); } }
              place(p, { i: h.i, j, P: h, Q: g, r: L, s: r, side, par }, h, g); place(t, { i: g.i, j: k, P: g, Q: h, r, s: L, side: -side, par }, g, h); return true;
            }
            if (h.at || !pinsOf(t).includes(q.pin) || t.type === 'swing') continue;
            const H = view && view[t.type === 'ratchet' ? t.id + '~arm' : t.id] || home(t); let side; if (t.tail == null) { const e = at(H, pinLocal(t, q.pin)); side = (P[0] - H.x) * (e[1] - H.y) - (P[1] - H.y) * (e[0] - H.x) >= 0 ? 1 : -1; } else { const v = dirV(t); side = -t.tail - ((P[0] - pos[t.id][0]) * v[0] + (P[1] - pos[t.id][1]) * v[1]) >= 0 ? 1 : -1; }
            m.into[t.id] = { s: h.id, sp: h.pin, t, tp: q.pin, side, L }; m.from[t.id] = h.id; known[t.id] = 1; return true;
          }
        }
        return false;
      };
      for (const p of d.parts) if (turns[p.id]) known[p.id] = 1;
      while (rods() || step());
      const left = bars.filter(p => !known[p.id]), moved = { ...known }, group = {}; // what nothing places: say so once for each set of bars
      for (const p of left) { if (group[p.id]) continue; const Q = [p], G = []; group[p.id] = 1; let led = false; while (Q.length) { const q = Q.pop(); G.push(q); for (let i = 0; i < q.hs.length; i++) for (const o of tied[q.id + 'h' + i] || []) { if (moved[o.id]) led = true; else if (by[o.id].type === 'bar' && !group[o.id]) { group[o.id] = 1; Q.push(by[o.id]); } } }
        say('warn', led ? tx('{0} רפוי ולא יודע לאן לזוז. שימו עוד חור שלו על ציר, או חברו אותו למוט נוסף.', title(G.find(q => q.ax < 0) || G[0])) : tx('{0}: אין חיבור למשהו שמסתובב.', G.map(title).join(', ')), ...G.map(q => q.id)); }
      for (let n = 0; n < 200; n++) {
        if (step()) continue; const f = bars.filter(p => !known[p.id]); if (!f.length) break;
        const g = f.find(p => p.ax >= 0), t = !g && m.nodes.flat().map(o => by[o.id]).find(q => q.type !== 'bar' && !known[q.id] && m.nodes.some(N => N.some(o => o.id === q.id) && N.some(o => f.includes(by[o.id])))), h = f.find(p => held(p).length);
        if (g) place(g, null); else if (t) known[t.id] = 1; else if (h) { const [o] = held(h); place(h, { hang: o }, o); } else place(f[0], null);
      }
      for (const n of m.nodes) { const L = n.filter(o => by[o.id].type === 'bar'); if (L.length === n.length) { const o = L[0]; m.grip[o.id + o.pin] = 1; } }
    }
  }
  function parted(m, o) { // bars that are pulled off a joint or off their axle in this pose
    const out = new Set(); for (const n of m.nodes) { let F = null; for (const q of n) { const p = m.by[q.id], f = o[p.type === 'ratchet' ? q.id + '~arm' : q.id], P = at(f, pinLocal(p, q.pin, m.th0[q.id])); if (!F) F = P; else if (hypot(F[0] - P[0], F[1] - P[1]) > .4) out.add((n.find(o => m.bar[o.id] && m.bar[o.id].aim) || (p.type === 'bar' ? q : n.find(o => m.by[o.id].type === 'bar'))).id); } } for (const id in m.bar) { const p = m.by[id]; if (p.ax >= 0 && hypot(o[id].x - m.pos[id][0], o[id].y - m.pos[id][1]) > .4) out.add(id); } return out;
  }
  /* Bars that are joined lie one over the other, in the sheets of their one layer. The lowest order in which nothing
     touches while it runs is taken. sweep: where each bar goes, from a run of the whole design. */
  function decks(m, sweep, say) {
    const { d, b, by, pos } = m, bars = d.parts.filter(p => p.type === 'bar'); if (!bars.length) return;
    if (!sweep) {
      sweep = m.sweep; const N = 36, F = m.jam ? [pose(m, 0)] : null, all = {};
      for (const p of bars) { const T = m.jam || !m.live(p.id) ? 0 : m.period(p.id), k = T.toFixed(4), L = F || (all[k] ||= T ? Array.from({ length: N }, (_, i) => pose(m, T * i / N)) : [pose(m, 0)]); sweep[p.id] = { k, S: L.map(o => [at(o[p.id], [holeAt(p, 0), 0]), at(o[p.id], [holeAt(p, p.hs.length - 1), 0])]) }; }
    } else m.sweep = sweep;
    const toSeg = ([p, q], x, y) => { const dx = q[0] - p[0], dy = q[1] - p[1], t = clamp(((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return hypot(p[0] + t * dx - x, p[1] + t * dy - y); };
    const cross = ([a, c], [e, f]) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, c, e) * o(a, c, f) < 0 && o(e, f, a) * o(e, f, c) < 0; };
    const near = (p, x, y) => min(...sweep[p.id].S.map(s => toSeg(s, x, y))), meet = (p, q) => { const A = sweep[p.id], B = sweep[q.id], w = (p.width + q.width) / 2 + .5, n = A.k === B.k; return A.S.some((s, i) => (n ? [B.S[i]] : B.S).some(t => cross(s, t) || min(toSeg(s, ...t[0]), toSeg(s, ...t[1]), toSeg(t, ...s[0]), toSeg(t, ...s[1])) < w)); };
    for (const l of new Set(bars.map(p => p.layer))) {
      const L = bars.filter(p => p.layer === l), low = {}, not = {}, over = [], why = [], hit = (p, q) => say('err', tx('{0} נתקע ב{1} כשהוא זז. הזיזו אחד מהם או העבירו אותו לשכבה אחרת.', title(p), title(q)), p.id, q.id);
      for (const p of L) {
        low[p.id] = 0; const R = p.width / 2 + looseR(b) + 1.4;
        for (let i = 0; i < p.hs.length; i++) for (const o of m.tied[p.id + 'h' + i] || []) if (by[o.id].type !== 'bar') { if (by[o.id].layer !== l) say('err', tx('{0} מחבר חלקים בשכבות שונות. העבירו את שניהם לאותה שכבה.', title(p)), p.id, o.id); low[p.id] = max(low[p.id], by[o.id].type === 'swing' ? 2 : 1); }
        const told = new Set(); for (const [q, x, y, peg] of m.mount) {
          if (q === p || q.type === 'motor' || !q.layer || told.has(q.id) || q.layer < l || p.ax >= 0 && hypot(pos[p.id][0] - x, pos[p.id][1] - y) < 1) continue;
          if (q.type === 'bar' && q.layer === l) { if (near(p, x, y) < R) over.push([p, q]); continue; }
          const D = near(p, x, y); if (q.layer > l ? D < R : (peg || !DISC[q.type]) && D < R) { if (q.layer === l && low[p.id] < 3 && !peg && !DISC[q.type]) low[p.id] = max(low[p.id], 2); else { told.add(q.id); hit(p, q); } }
          else if (q.layer === l && DISC[q.type] && D < outerR(q, b) + p.width / 2) low[p.id] = max(low[p.id], q.type === 'pulley' || q.type === 'gdrive' ? 2 : 1);
        }
      }
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (L[i].ax >= 0 && L[j].ax >= 0 && hypot(pos[L[i].id][0] - pos[L[j].id][0], pos[L[i].id][1] - pos[L[j].id][1]) < 1 || m.nodes.some(n => n.some(o => o.id === L[i].id) && n.some(o => o.id === L[j].id)) || meet(L[i], L[j])) (not[L[i].id] ||= []).push(L[j].id), (not[L[j].id] ||= []).push(L[i].id);
      // over: p passes above the axle of q; one step up when the axle ends flush in q, two when a ring holds q
      const J = m.nodes.filter(n => n.some(o => by[o.id].layer === l)).map(n => ({ ids: n.map(o => o.id), at: L.filter(p => !n.some(o => o.id === p.id)).filter(p => { const o = n.find(o => by[o.id].type === 'bar'), i = holeNo(o.pin), q = by[o.id], u = i / 1, x = (q.hs[u] - q.hs[0]) / (q.hs.at(-1) - q.hs[0] || 1), S = sweep[q.id], A = sweep[p.id]; return A.S.some((s, k) => (A.k === S.k ? [S.S[k]] : S.S).some(t => toSeg(s, t[0][0] + (t[1][0] - t[0][0]) * x, t[0][1] + (t[1][1] - t[0][1]) * x) < p.width / 2 + shimR(b))); }).map(p => p.id) }));
      const top = {}; let best = null, cost = 1e9, tries = 20000; const D = {}, order = L.slice().sort((p, q) => low[q.id] - low[p.id] || (not[q.id] || []).length - (not[p.id] || []).length);
      const fine = () => over.every(([p, q]) => D[p.id] >= D[q.id] + (m.spun(q) && m.used.has(q.id) ? 1 : 2)) && J.every(j => { const h = j.ids.map(i => D[i] ?? 0), lo = min(...h), hi = max(...h); return j.at.every(i => D[i] < lo || D[i] > hi + 1); });
      const go = (k, c) => { if (c >= cost || tries-- < 0) return; if (k === order.length) { if (fine()) { best = { ...D }; cost = c; } return; } const p = order[k]; for (let v = low[p.id]; v < SHEETS.length; v++) { if ((not[p.id] || []).some(i => D[i] === v)) continue; D[p.id] = v; go(k + 1, c + v); delete D[p.id]; } };
      go(0, 0);
      if (!best) { // no order works: joined bars still lie apart, and the first pair that touches is named
        best = {}; for (const p of order) { let v = low[p.id]; while (v < SHEETS.length - 1 && (not[p.id] || []).some(i => best[i] === v)) v++; best[p.id] = v; }
        const c = over[0] || (J.find(j => j.at.length) ? [by[J.find(j => j.at.length).at[0]], by[J.find(j => j.at.length).ids[0]]] : [L[0], by[(not[L[0].id] || [])[0]] || L[0]]); hit(...c);
      }
      Object.assign(m.deck, best);
    }
    for (const n of m.nodes) { const B = n.filter(o => by[o.id].type === 'bar'); if (B.length === n.length) { for (const o of B) delete m.grip[o.id + o.pin]; const o = B.reduce((x, y) => m.deck[y.id] < m.deck[x.id] ? y : x); m.grip[o.id + o.pin] = 1; } } // the pin is glued into the lowest one
  }
  function ratValue(R, th, arm) { // the wheel only moves while the pawl pushes; it waits while the arm swings back
    if (!R.s) return 0; const x = (th - R.lo) / R.T, c = floor(x), u = (x - c) * R.T, need = R.s * R.step;
    return R.k * (c * need + (u >= R.up ? need : clamp(arm - (R.max - need), 0, need)));
  }
  /* turn(m, id, th): how far part id has turned from rest when the drive has turned by th */
  const turn = (m, id, th) => { const o = pose(m, th); return o[id] ? o[id].a - (m.th0[id] || 0) : 0; };

  function pose(m, th) { // where every part is when the first drive has turned by th
    const o = {}, val = {}, { by, pos, ratio, th0 } = m, parts = m.d.parts, busy = {};
    const value = root => { // angle (or travel) of a family since rest
      if (m.isDrive(root)) return typeof th === 'number' ? th : th[root] || 0; if (val[root] != null) return val[root]; if (busy[root]) return 0; busy[root] = 1; const p = by[root]; let v = 0;
      if (p.type === 'geneva') { const g = m.gen[root], dv = g.id, a0 = th0[dv] + g.off; v = genevaTurn(g.geo, a0 + ratio[dv] * value(m.root[dv])) - genevaTurn(g.geo, a0); }
      else if (p.type === 'rack') v = get(root).q - m.rack[root].q0;
      else if (p.type === 'ratchet') { const R = m.rat[root], a = get(root + '~arm').a - rad(p.rot); v = ratValue(R, th, R.k * atan2(sin(a), cos(a))) - R.zero; }
      busy[root] = 0; return val[root] = v;
    };
    const pin = (id, k) => at(get(by[id].type === 'ratchet' ? id + '~arm' : id), pinLocal(by[id], k, th0[id]));
    const get = id => o[id] ||= make(id);
    const make = id => {
      const arm = id.endsWith('~arm'), pid = arm ? id.slice(0, -4) : id, p = by[pid], O = pos[pid];
      if (m.spun(p) && !arm) return { x: O[0], y: O[1], a: th0[pid] + (m.root[pid] ? ratio[pid] * value(m.root[pid]) : 0) };
      if (p.type === 'bar') {
        const k = m.bar[pid], h = m.home(p); if (!k) return h; const pt = r => r.at ? [r.at.x, r.at.y] : pin(r.id, r.pin), sick = r => !r.at && !!get(by[r.id].type === 'ratchet' ? r.id + '~arm' : r.id).bad;
        const lay = (i, P, a, bad) => ({ x: P[0] - holeAt(p, i) * cos(a), y: P[1] - holeAt(p, i) * sin(a), a, bad }); // hole i on the point P
        if (k.hang) return lay(k.hang.i, pt(k.hang), h.a, sick(k.hang));
        if (k.aim) { const [u, w] = k.aim, P = pt(u), Q = pt(w); return lay(u.i, P, atan2(Q[1] - P[1], Q[0] - P[0]) + (p.hs[w.i] < p.hs[u.i] ? Math.PI : 0), sick(u) || sick(w)); }
        const P = pt(k.P), Q = pt(k.Q), flip = p.hs[k.j] < p.hs[k.i] ? Math.PI : 0;
        if (k.par) { const { c, u, w } = k.par, U = pt(u), J = [w.at.x + U[0] - c[0], w.at.y + U[1] - c[1]]; return lay(k.i, P, atan2(J[1] - P[1], J[0] - P[0]) + flip); }
        const D = hypot(Q[0] - P[0], Q[1] - P[1]) || 1e-6; let c = (k.r * k.r + D * D - k.s * k.s) / (2 * k.r * D), bad = sick(k.P) || sick(k.Q); if (abs(c) > 1) { bad ||= abs(c) > 1 + 1e-6; c = clamp(c, -1, 1); }
        return lay(k.i, P, atan2(Q[1] - P[1], Q[0] - P[0]) + k.side * acos(c) + flip, bad);
      }
      if (p.type === 'follower') {
        const v = dirV(p), c = m.cam[pid]; let q = m.range[pid] ? m.range[pid][0] : -20;
        if (c) {
          const a = get(c.c.id).a, C = cos(a), S = sin(a), dx = pos[c.c.id][0] - O[0], dy = pos[c.c.id][1] - O[1], w = p.foot === 'flat' ? max(p.footw, p.width) / 2 : p.width / 2;
          q = -1e9;
          for (const [x, y] of c.pts) { const X = dx + x * C - y * S, Y = dy + x * S + y * C, l = X * v[1] - Y * v[0]; if (l > w || l < -w) continue; const t = X * v[0] + Y * v[1] + (p.foot === 'flat' ? 0 : sqrt(w * w - l * l) - w); if (t > q) q = t; }
        }
        return { x: O[0] + v[0] * q, y: O[1] + v[1] * q, a: rad(p.dir), q };
      }
      if (p.type === 'yoke') { const v = dirV(p), c = m.crank[pid], P = c ? pin(c.c.id, 'p') : null, q = P ? (P[0] - O[0]) * v[0] + (P[1] - O[1]) * v[1] : m.range[pid] ? m.range[pid][0] : -30; return { x: O[0] + v[0] * q, y: O[1] + v[1] * q, a: rad(p.dir), q }; }
      if (p.type === 'swing') { const c = m.crank[pid]; if (!c) return m.home(p); const P = pin(c.c.id, 'p'); return { x: O[0], y: O[1], a: atan2(P[1] - O[1], P[0] - O[0]) }; }
      if (p.type === 'lever' || p.type === 'slider' || p.type === 'rack' || arm) {
        const k = m.into[pid], h = m.home(p); if (!k) { if (p.tail != null) h.q = -p.tail; return h; }
        const P = pin(k.s, k.sp); let bad = !!get(by[k.s].type === 'ratchet' ? k.s + '~arm' : k.s).bad;
        if (p.tail != null) {
          const v = dirV(p), dx = P[0] - O[0], dy = P[1] - O[1], t = dx * v[0] + dy * v[1], l = dx * v[1] - dy * v[0], z = k.L * k.L - l * l; if (z < 0) bad = true;
          const q = t + k.side * sqrt(max(0, z)); return { x: O[0] + v[0] * q, y: O[1] + v[1] * q, a: rad(p.dir), q, bad };
        }
        if (k.par) { const e = pinLocal(p, k.tp), S = pos[k.s]; return { x: O[0], y: O[1], a: atan2(P[1] - S[1], P[0] - S[0]) - atan2(e[1], e[0]) }; }
        const e = pinLocal(p, k.tp), R = hypot(...e), D = hypot(P[0] - O[0], P[1] - O[1]) || 1e-6; let c = (R * R + D * D - k.L * k.L) / (2 * R * D); if (abs(c) > 1) { bad = true; c = clamp(c, -1, 1); }
        return { x: O[0], y: O[1], a: atan2(P[1] - O[1], P[0] - O[0]) + k.side * acos(c) - atan2(e[1], e[0]), bad };
      }
      if (p.type === 'rod') { const A = pin(p.a, p.pa), B = pin(p.b, p.pb); return { x: A[0], y: A[1], a: atan2(B[1] - A[1], B[0] - A[0]) }; }
      if (p.type === 'figure') { const h = p.host && by[p.host] ? get(p.host) : null; if (h) { const [x, y] = at(h, [p.lx, p.ly]); return { x, y, a: h.a + rad(p.rot) }; } return { x: p.lx, y: p.ly, a: rad(p.rot) }; }
    };
    for (const p of parts) if (p.type !== 'belt' && p.type !== 'mesh' && p.type !== 'joint') { get(p.id); if (p.type === 'ratchet') { get(p.id + '~arm'); o[p.id + '~hold'] = { x: pos[p.id][0], y: pos[p.id][1], a: m.rat[p.id] ? m.rat[p.id].hold : rad(p.rot) + Math.PI }; } }
    return o;
  }

  /* ---------- pieces to cut ---------- */
  function boardFace(d, m) {
    const b = d.board, g = m.g, r = looseR(b), pts = [], extra = [];
    const on = (x, y) => abs(mod1((x - g.ox) / b.pitch + .5) - .5) * b.pitch < .02 && abs(mod1((y - g.oy) / b.pitch + .5) - .5) * b.pitch < .02;
    const motors = d.parts.filter(p => p.type === 'motor'), cut = [];
    for (const p of motors) { const [x, y] = m.pos[p.id], a = rad(p.rot); cut.push([x, y, max(p.boss / 2, r)]); if (p.screw > 0) for (const s of [-1, 1]) { const q = at({ x, y, a }, [p.off, s * p.gap / 2]); cut.push([...q, p.screw / 2]); } }
    const add = (x, y) => { if (cut.every(c => hypot(c[0] - x, c[1] - y) > .02) && extra.every(c => hypot(c[0] - x, c[1] - y) > .02)) extra.push([x, y, r]); };
    for (const [p, x, y] of m.mount) if (p.type !== 'motor' && (b.holes === 'used' || !on(x, y))) add(x, y);
    const all = [...cut, ...extra];
    if (b.holes === 'all') for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) { const x = g.ox + i * b.pitch, y = g.oy + j * b.pitch; if (all.every(c => hypot(c[0] - x, c[1] - y) > c[2] + r + 1)) pts.push([x, y, r]); }
    return { outer: rrect(0, 0, b.w, b.h, b.radius), holes: [...all, ...pts].map(c => ({ c })) };
  }
  /* What sits on every peg, sheet by sheet. A layer always has a gap and a middle sheet. It gets a lower sheet for
     pulleys, for a ratchet arm and to clear pins and figures of the layer behind, an upper sheet for rods, and one
     more when a rod is carried by a slotted lever that already lies in the upper sheet. */
  const upper = p => p.type === 'yoke' || p.type === 'swing';
  function stacks(d, m) {
    const by = m.by, z = {}, n = max(0, ...d.parts.map(p => p.layer || 0)), rods = d.parts.filter(p => p.type === 'rod' && by[p.a] && by[p.b]), rl = r => max(by[r.a].layer, by[r.b].layer), pinned = l => rods.some(r => by[r.a].layer === l || by[r.b].layer === l) || d.parts.some(p => p.layer === l && m.crank[p.id]) || m.nodes.some(n => n.some(o => by[o.id].layer === l)), deep = l => max(0, ...d.parts.map(p => p.type === 'bar' && p.layer === l ? m.deck[p.id] || 0 : 0)), figs = d.parts.filter(p => p.type === 'figure' && by[p.host]), hl = f => by[f.host].type === 'rod' ? rl(by[f.host]) : by[f.host].layer; let at = 0;
    for (let l = 1; l <= n; l++) {
      const P = d.parts.filter(p => p.layer === l), thick = P.some(p => p.type === 'pulley'), rat = P.some(p => p.type === 'ratchet'), q = z[l] = { gap: at++ };
      if (thick || rat || l > 1 && (pinned(l - 1) || figs.some(f => hl(f) === l - 1))) q.low = at++; q.mid = at++;
      if (thick || pinned(l) || P.some(p => upper(p) || p.type === 'gdrive') || deep(l) > 0) q.up = at++;
      if (rods.some(r => rl(r) === l && (upper(by[r.a]) || upper(by[r.b]))) || deep(l) > 1) q.over = at++; if (deep(l) > 2) q.more = at++; q.end = at - 1;
    }
    const base = p => p.type === 'bar' ? z[p.layer][SHEETS[m.deck[p.id] || 0]] : p.type === 'rod' ? rodZ(p) : upper(p) ? z[p.layer].up : p.type === 'pulley' || p.type === 'gdrive' ? z[p.layer].up : z[p.layer].mid, rodZ = r => z[rl(r)].over ?? z[rl(r)].up;
    const has = (p, hold, s) => p.type === 'bar' ? s === SHEETS[m.deck[p.id] || 0] : p.type === 'pulley' ? s !== 'gap' && s !== 'over' && s !== 'more' : p.type === 'gdrive' ? s === 'mid' || s === 'up' : p.type === 'ratchet' && !hold ? s === 'low' || s === 'mid' : upper(p) ? s === 'up' : s === 'mid';
    const P = {}; for (const [p, x, y, fix] of m.mount) { const g = P[round(x * 20) + ',' + round(y * 20)] ||= { x, y, parts: [], hold: false }; g.parts.push(p); if (fix) { g.loose = true; if (p.type === 'ratchet') g.hold = true; } }
    const pegs = [];
    for (const k in P) {
      const g = P[k], L = g.parts, top = max(0, ...L.map(p => p.layer || 0)); if (!top) continue;
      g.col = []; for (let l = 1; l <= top; l++) for (const s of ['gap', 'low', 'mid', 'up', 'over', 'more']) if (z[l][s] != null) g.col.push({ z: z[l][s], l, s, p: L.find(p => p.layer === l && has(p, g.hold, s)) || null });
      while (g.col.length && !g.col.at(-1).p) g.col.pop(); // nothing above the last part but its ring
      const last = L.filter(p => p.layer === top).reduce((x, y) => (m.deck[y.id] || 0) > (m.deck[x.id] || 0) ? y : x); g.motor = L.some(p => p.type === 'motor'); g.axle = !g.loose && L.some(p => ROT[p.type] || p.type === 'lever' || p.type === 'swing' || p.type === 'bar'); g.open = last.type !== 'ratchet' && !!m.spun(last) && m.used.has(last.id); g.hand = L.find(p => p.type === 'hand' && !p.layer); pegs.push(g);
    }
    const pins = []; for (const r of rods) for (const [id, pin] of [[r.a, r.pa], [r.b, r.pb]]) { const h = by[id]; pins.push({ id, pin, from: h.type === 'ratchet' ? z[h.layer].low : base(h), to: rodZ(r) }); }
    for (const n of m.nodes) { const L = n.map(o => [base(by[o.id]), o]).sort((x, y) => x[0] - y[0]); if (L.length > 1) pins.push({ ...L[0][1], from: L[0][0], to: L.at(-1)[0], mid: L.length - 2 }); }
    for (const id in m.crank) { const c = m.crank[id].c; pins.push({ id: c.id, pin: 'p', from: z[c.layer].mid, to: z[by[id].layer].up }); }
    return { z, pegs, pins, rodZ, base, top: at, figs: figs.map(f => { const h = base(by[f.host]), to = z[hl(f)].end + 2; return { f, z: to, pad: to - h - 1 }; }) };
  }
  const shimCount = S => S.pegs.reduce((n, g) => n + g.col.reduce((k, c) => k + !c.p, 0), 0) + S.figs.reduce((n, f) => n + 2 * f.pad, 0) + S.pins.reduce((n, q) => n + q.to - q.from - 1 - (q.mid || 0), 0);
  /* room(): how far a peg is from everything that ever passes by in one sheet */
  function room(d, m, S) {
    const b = d.board, Z = S.z, obs = {}, put = (z, o) => (obs[z] ||= []).push(o), frames = {}, N = 48;
    const moves = id => { const T = m.jam ? 0 : m.per[id] || 0, k = T.toFixed(4); return frames[k] ||= T ? Array.from({ length: N }, (_, i) => pose(m, T * i / N)) : [pose(m, 0)]; };
    const path = (id, own, f) => ({ F: moves(own).map(o => o[id]).filter(Boolean), o: f.p, c: f.c });
    for (const p of d.parts) {
      const q = Z[p.layer]; if (!q && p.layer != null) continue;
      if (p.type === 'ratchet') { const B = bodies(d, p, m); put(q.low, path(p.id + '~arm', p.id, B[0][2].outer)); put(q.mid, path(p.id + '~arm', p.id, B[2][2].outer)); put(q.mid, path(p.id + '~hold', p.id, B[3][2].outer)); }
      if (DISC[p.type]) for (const s of p.type === 'pulley' ? ['low', 'mid', 'up'] : p.type === 'gdrive' ? ['mid', 'up'] : ['mid']) put(q[s], { x: m.pos[p.id][0], y: m.pos[p.id][1], r: outerR(p, b) });
      else if (p.layer && p.type !== 'motor' || p.type === 'rod' && m.by[p.a] && m.by[p.b]) put(S.base(p), path(p.id, p.id, face(d, p, m).outer));
      else if (p.type === 'belt' && m.belts[p.id]) put(Z[m.by[p.a].layer].mid, { sg: m.belts[p.id].segs });
    }
    for (const { f, z } of S.figs) put(z, path(f.id, f.id, face(d, f, m).outer));
    for (const q of S.pins) { const h = m.by[q.id], c = pinLocal(h, q.pin, m.th0[h.id]); put(q.to + 1, { F: moves(h.id).map(o => o[h.type === 'ratchet' ? h.id + '~arm' : h.id]).filter(Boolean), c: [...c, shimR(b)] }); }
    return (x, y, z) => {
      let best = 99;
      for (const o of obs[z] || []) {
        if (o.r != null) best = min(best, hypot(o.x - x, o.y - y) - o.r);
        else if (o.sg) for (const s of o.sg) best = min(best, segDist(s, x, y) - 1.2);
        else for (const f of o.F) { const C = cos(f.a), I = sin(f.a), dx = x - f.x, dy = y - f.y, u = dx * C + dy * I, v = -dx * I + dy * C; best = min(best, o.c ? hypot(u - o.c[0], v - o.c[1]) - o.c[2] : inside(o.o, u, v) ? 0 : segDist(o.o, u, v)); }
      }
      return best - .5;
    };
  }
  function pieces(d, m) {
    const b = d.board, T = b.thick, out = [], bom = { axles: [], bands: [], handles: 0, small: [] };
    const add = (name, f, qty = 1, text) => out.push({ name, outer: f.outer, holes: f.holes, qty, text, label: f.label });
    add(b.back ? tx('לוח קדמי ולוח אחורי') : tx('לוח'), boardFace(d, m), b.back ? 2 : 1);
    if (b.feet) { const H = clamp(b.h * .14, 26, 45), W = clamp(b.h * .45, 70, 180), s = T / 2, dep = H * .55, gap = 7 * T, xs = b.back ? [-gap / 2, gap / 2] : [0], p = [[-W / 2, H], [-W / 2, H - 8]]; const tw = max(14, (b.back ? gap : 0) + 14 + T); p.push([-tw / 2, 0]); for (const x of xs) p.push([x - s, 0], [x - s, dep], [x + s, dep], [x + s, 0]); p.push([tw / 2, 0], [W / 2, H - 8], [W / 2, H]); add(tx('רגל'), { outer: { p }, holes: [] }, 2); }
    for (const p of d.parts) {
      if (p.type === 'belt') { const g = m.belts[p.id]; if (g) bom.bands.push({ name: p.name, len: g.len }); continue; }
      if (p.type === 'motor' || p.type === 'mesh' || p.type === 'joint') continue;
      const multi = bodies(d, p, m); if (multi) { multi.forEach(([n, , f], i) => add(`${title(p)}, ${n}`, f, 1, f.label ? p.name : null)); if (p.type === 'gdrive') bom.small.push({ name: tx('פין ל{0}', title(p)), len: 2 * T }); else bom.small.push({ name: tx('ציר ללשונית של {0}', title(p)), len: 2 * T }); continue; }
      const f = face(d, p, m); if (!f) continue;
      if (p.type === 'pulley') { add(tx('{0}, דפנות', title(p)), f, 2, p.name); add(tx('{0}, ליבה', title(p)), { outer: { c: [0, 0, p.d / 2] }, holes: f.holes.filter((h, i) => i === 0 || true) }, 1); }
      else add(title(p), f, 1, p.type === 'figure' ? null : p.name);
      if (p.type === 'hand') bom.handles++;
    }
    const S = stacks(d, m), Z = S.z, ROOM = room(d, m, S), U = [], behind = 1 + (b.back ? 8 : 1), nr = shimR(b), wr = wideR(b), tr = looseR(b) + 1.2;
    for (const g of S.pegs) {
      for (const c of g.col) if (!c.p) U.push(c.u = { z: c.z, x: g.x, y: g.y, on: g.parts[0] });
      if (g.axle && !g.motor) U.push(g.back = { z: -1, x: g.x, y: g.y, ring: !g.hand }); if (!g.open) U.push(g.end = { z: g.col.at(-1).z + 1, x: g.x, y: g.y, ring: true });
    }
    // as wide as the setting where nothing passes by, narrow elsewhere
    for (const u of U) { const free = u.z < 0 ? 99 : ROOM(u.x, u.y, u.z), near = U.filter(v => v !== u && v.z === u.z); u.free = free; u.r = free >= nr ? nr : tr; if (wr > nr && free >= wr && near.every(v => hypot(v.x - u.x, v.y - u.y) > wr + (v.r || nr) + .2)) u.r = wr; }
    bom.tight = [...new Set(U.filter(u => u.free < tr).map(u => u.on || 0).filter(Boolean))].map(p => title(p));
    const size = u => u.r === wr && wr > nr ? tx('רחבה') : u.r === nr ? tx('צרה') : tx('צרה מאוד');
    for (const g of S.pegs) {
      const L = g.parts, bits = g.hand ? [tx('מאחורי הלוח: {0}', g.hand.name)] : []; let n = 0, was = ''; const flush = () => { if (n) bits.push(tx('{0} × דסקית {1}', n, was)); n = 0; };
      for (const c of g.col) if (c.u) { const q = size(c.u); if (q !== was) flush(); was = q; n++; } else { flush(); const t = c.p.type === 'pulley' ? tx('{0} (דופן, ליבה, דופן)', c.p.name) : c.p.type === 'gdrive' ? tx('{0} (דיסקת נעילה, זרוע)', c.p.name) : c.p.type === 'ratchet' ? (g.hold ? tx('לשונית עוצרת') : tx('{0} (זרוע, גלגל)', c.p.name)) : c.p.name; if (bits.at(-1) !== t) bits.push(t); }
      flush(); if (g.end) bits.push(tx('טבעת {0}', size(g.end)));
      bom.axles.push({ name: L.map(p => p.name).filter((v, i, a) => a.indexOf(v) === i).join(' + '), len: T * ((g.axle && !g.motor ? behind + (g.hand ? b.back ? 2 : 1 : 0) : 1) + g.col.length + (g.open ? 0 : 1)), kind: g.motor ? tx('על המנוע') : g.axle ? tx('ציר') : tx('יתד מוביל'), steps: bits.join(', ') });
    }
    const shims = {}, rings = {}, put = (o, r, n) => { if (n) o[r] = (o[r] || 0) + n; };
    for (const u of U) put(u.ring ? rings : shims, u.r, 1);
    bom.pins = S.pins.map(q => ({ len: T * (q.to - q.from + 2) })); put(rings, nr, S.pins.length); for (const q of S.pins) put(shims, nr, q.to - q.from - 1 - (q.mid || 0)); // a ring in front holds the rod on its pin
    bom.pads = S.figs.reduce((n, f) => n + 2 * f.pad, 0); put(shims, nr, bom.pads); // figures stand off on two small stacks
    const mm = r => (2 * r).toFixed(1).replace('.0', '') + tx(' מ״מ'), hex = r => ({ p: Array.from({ length: 6 }, (_, i) => pol(r, i * TAU / 6)) });
    for (const q of [wr, nr, tr]) if (shims[q]) { add(tx('דסקית {0}, {1}', size({ r: q }), mm(q)), { outer: { c: [0, 0, q] }, holes: [looseHole(b)] }, shims[q]); shims[q] = 0; }
    for (const q of [wr, nr, tr]) if (rings[q]) { add(tx('טבעת עצירה {0} (משושה, בהדבקה)', size({ r: q })), { outer: hex(q), holes: [tightHole(b)] }, rings[q]); rings[q] = 0; }
    if (bom.handles) add(tx('כפתור לידית'), { outer: { c: [0, 0, hubR(b) + 1.5] }, holes: [looseHole(b)] }, bom.handles * 3);
    bom.knobLen = T * 6; bom.height = T * (S.top + 1);
    bom.total = bom.axles.reduce((s, a) => s + a.len, 0) + bom.pins.reduce((s, a) => s + a.len, 0) + bom.handles * bom.knobLen + bom.small.reduce((s, a) => s + a.len, 0);
    bom.units = U; return { list: out, bom };
  }

  /* ---------- nesting: skyline, lowest then leftmost ---------- */
  function nest(d, list) {
    const c = d.cut, K = c.kerf / 2, gap = c.gap + c.kerf, edge = max(3, c.gap), W = c.sw - 2 * edge, H = c.sh - 2 * edge, items = [], sheets = [], tooBig = [];
    list.forEach((p, i) => { const q = bounds(p.outer), w = q[2] - q[0] + gap, h = q[3] - q[1] + gap; for (let n = 0; n < p.qty; n++) items.push({ i, p, q, w, h }); });
    items.sort((x, y) => max(y.w, y.h) - max(x.w, x.h) || x.i - y.i);
    const fit = (s, w, h) => { let best = null; for (let i = 0; i < s.sky.length; i++) { const x = s.sky[i][0]; if (x + w > W + gap + .001) break; let y = 0, j = i; while (j < s.sky.length && s.sky[j][0] < x + w - .001) y = max(y, s.sky[j++][1]); if (y + h <= H + gap + .001 && (!best || y + h < best.y + best.h || y + h === best.y + best.h && x < best.x)) best = { x, y, w, h }; } return best; };
    const put = (s, r) => { const e = r.x + r.w, n = []; let after = 0; for (let i = 0; i < s.sky.length; i++) { const [x, y] = s.sky[i], nx = i + 1 < s.sky.length ? s.sky[i + 1][0] : W + gap; if (x < e && nx > e - .0001) after = y; if (x < r.x || x >= e) n.push([x, y]); } n.push([r.x, r.y + r.h]); if (e < W + gap - .001 && !n.some(q => abs(q[0] - e) < .001)) n.push([e, after]); s.sky = n.sort((a, b) => a[0] - b[0]); };
    for (const it of items) {
      let done = false;
      for (let k = 0; k <= sheets.length && !done; k++) {
        const s = sheets[k] || { sky: [[0, 0]], put: [] }, a = fit(s, it.w, it.h), t = fit(s, it.h, it.w), r = a && (!t || a.y + a.h <= t.y + t.h) ? a : t;
        if (r) { if (!sheets[k]) sheets.push(s); put(s, r); s.put.push({ i: it.i, turn: r !== a, x: r.x + edge, y: r.y + edge, w: r.w - gap, h: r.h - gap }); done = true; }
        else if (k === sheets.length) { tooBig.push(it.p.name); break; }
      }
    }
    return { sheets, tooBig: [...new Set(tooBig)], K };
  }
  function sheetSVG(d, list, sheet, screen) {
    const c = d.cut, K = c.kerf / 2, inn = [], out = [], eng = [];
    for (const u of sheet.put) {
      const p = list[u.i], q = bounds(p.outer), cx = (q[0] + q[2]) / 2, cy = (q[1] + q[3]) / 2, X = u.x + u.w / 2, Y = u.y + u.h / 2;
      const mv = ([x, y]) => u.turn ? [X - (y - cy), Y + (x - cx)] : [X + x - cx, Y + y - cy];
      const T = s => s.c ? { c: [...mv(s.c), s.c[2]] } : { p: s.p.map(mv) };
      out.push(shapeD(T(grow(p.outer, K)))); for (const h of p.holes) inn.push(shapeD(T(grow(h, -K))));
      if (c.labels && p.text && p.label) for (const l of lettering(p.text, p.label[0], p.label[1], p.label[2], 3)) eng.push('M' + l.map(mv).map(v => f2(v[0]) + ' ' + f2(v[1])).join('L'));
    }
    const g = (id, col, a) => a.length ? `<g id="${id}" fill="none" stroke="${col}" stroke-width="${screen ? .5 : .1}">${a.map(x => `<path d="${x}"/>`).join('\n')}</g>\n` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" ${screen ? '' : `width="${c.sw}mm" height="${c.sh}mm" `}viewBox="0 0 ${c.sw} ${c.sh}">\n` + g('engrave', c.engrave, eng) + g('cut-inside', c.cut, inn) + g('cut-outline', c.cut, out) + '</svg>\n';
  }

  /* ---------- kerf and fit test piece ----------
     Ten 10 mm blocks cut with NO compensation: push them together, measure the row,
     kerf = (100 - measured) / 10. Below them, a gauge that IS compensated: slots around
     the sheet thickness and press-fit holes around the axle size. */
  const STEPS = [-.2, -.1, 0, .1, .2];
  function testSVG(d) {
    const b = d.board, c = d.cut, K = c.kerf / 2, cut = [], eng = [], col = (a, k, id) => `<g id="${id}" fill="none" stroke="${k}" stroke-width=".1">${a.map(x => `<path d="${x}"/>`).join('')}</g>\n`;
    for (let i = 0; i < 10; i++) cut.push(shapeD(rrect(4 + i * 13, 4, 10, 20, 0)));
    const y = 30, w = 126, h = 38, p = [[4, y]];
    STEPS.forEach((e, i) => { const x = 18 + i * 25, s = (b.thick + e) / 2; p.push([x - s, y], [x - s, y + 12], [x + s, y + 12], [x + s, y]); });
    p.push([4 + w, y], [4 + w, y + h], [4, y + h]);
    const inner = STEPS.map((e, i) => shift(grow(tightHole({ ...b, press: e }), -K), 18 + i * 25, y + 24));
    STEPS.forEach((e, i) => { const x = 18 + i * 25, s = round(abs(e) * 10); for (const l of lettering(String(s), x + 1.5, y + 33, 0, 3.2)) eng.push('M' + l.map(v => f2(v[0]) + ' ' + f2(v[1])).join('L')); if (s) { eng.push(`M${x - 3.4} ${y + 33}h2.4`); if (e > 0) eng.push(`M${x - 2.2} ${y + 31.8}v2.4`); } });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="136mm" height="72mm" viewBox="0 0 136 72">\n` + col(eng, c.engrave, 'engrave') + col(inner.map(shapeD), c.cut, 'cut-inside') + col([...cut, shapeD(grow({ p }, K))], c.cut, 'cut-outline') + '</svg>\n';
  }
  const kerfFrom = measured => round((100 - measured) / 10 * 1000) / 1000;

  /* ---------- making and placing parts ---------- */
  let seq = 0;
  function make(d, type, over = {}) { const s = SPEC[type]; let n = 1; const names = new Set(d.parts.map(p => p.name)); while (names.has(s.pre + n)) n++; const p = { id: type[0] + (++seq) + Math.random().toString(36).slice(2, 6), type, name: s.pre + n, ...JSON.parse(JSON.stringify(s.def)) }; if (!LINK[type] && type !== 'figure') { p.gx = 0; p.gy = 0; p.layer = type === 'motor' ? 0 : 1; } if (type === 'bar') { p.hs = [...HS]; p.ax = 0; } return Object.assign(p, over); }
  function sites(p) { const o = [[p.gx, p.gy]]; if (BAR[p.type]) { const v = dirV(p); o.push([p.gx + round(v[0]) * p.guide, p.gy + round(v[1]) * p.guide]); } return o; }
  function rackFit(d, p, q) { // can this gear sit against this rack? gives the distance from the guide line to the pitch line
    const b = d.board, v = dirV(p), x = (q.gx - p.gx) * b.pitch, y = (q.gy - p.gy) * b.pitch, l = -x * v[1] + y * v[0], off = abs(l) - modul(b) * q.teeth / 2;
    return off >= looseR(b) + 2 + 1.22 * modul(b) - .05 && off <= 2.6 * b.pitch ? { off, side: l > 0 ? 1 : -1, t: x * v[0] + y * v[1], x: [-v[1], v[0]] } : null;
  }
  function autoLayer(d, p) { // lowest layer that works here; a layer where it meshes or meets a cam wins
    const b = d.board, P = b.pitch, M = modul(b), R = outerR(p, b); let first = 0;
    const disc = q => DISC[q.type] || q.type === 'bar' && q.ax >= 0 && !q.free, stack = disc(p) ? d.parts.filter(q => q !== p && disc(q) && hypot(q.gx - p.gx, q.gy - p.gy) < .05).map(q => q.layer) : [];
    if (!p.off && (p.type === 'yoke' || p.type === 'swing')) { let best = null; for (const q of d.parts) if (q.type === 'crank') { const D = hypot(q.gx - p.gx, q.gy - p.gy); if (D < REACH[p.type] && (!best || D < best.D)) best = { D, l: q.layer }; } if (best) return best.l; }
    if (p.type === 'rack') { for (const q of d.parts) if (q.type === 'gear' && rackFit(d, p, q)) return q.layer; }
    if (p.type === 'follower') for (const q of d.parts) if (q.type === 'cam' || q.type === 'own') { const v = dirV(p), x = (q.gx - p.gx) * P, y = (q.gy - p.gy) * P; if (x * v[0] + y * v[1] < 0 && abs(x * v[1] - y * v[0]) < lowR(q)) return q.layer; }
    for (let l = 1; l <= LAYERS; l++) {
      if (stack.includes(l) || stack.length && p.type !== 'gear' && p.type !== 'pulley' && l < max(...stack)) continue;
      let ok = true, mesh = false;
      for (const q of d.parts) {
        if (q === p || !q.layer || q.drv === p.id || p.drv === q.id) continue;
        for (const [ax, ay] of sites(p)) for (const [bx, by] of sites(q)) {
          const D = hypot(ax - bx, ay - by) * P; if (D < .5 && disc(p) && disc(q)) continue;
          const Q = outerR(q, b);
          if (p.type === 'gear' && q.type === 'gear' && q.layer === l && abs(D - M * (p.teeth + q.teeth) / 2) < .1 * M) { mesh = true; continue; }
          if (q.layer === l && D < R + Q + b.axle / 2) ok = false;
          if (q.layer < l && Q && D < Q + b.axle / 2 + .3) ok = false;
          if (q.layer > l && R && D < R + b.axle / 2 + .3) ok = false;
        }
      }
      if (ok && mesh) return l; if (ok && !first) first = l;
    }
    return first || (stack.length ? min(LAYERS, max(...stack) + 1) : 1);
  }

  /* ---------- files ---------- */
  const num = (v, d, r) => { v = +v; if (!isFinite(v)) v = d; return r ? clamp(v, r[0], r[1]) : v; };
  const col = (v, d) => /^#[0-9a-f]{6}$/i.test(v) ? v : d;
  function graph(x) { // a drawn part's sketch, as the sketcher keeps it; null when it cannot be opened again
    if (!x || typeof x !== 'object' || !x.pts || !x.segs || !Array.isArray(x.order) || x.order.length > 3000) return null;
    const ok = v => typeof v === 'string' && /^\w[\w.:~-]{0,60}$/.test(v) && v !== '__proto__', v2 = v => ({ x: num(v?.x, 0), y: num(v?.y, 0) }), g = { pts: {}, segs: {}, order: [] };
    for (const [k, p] of Object.entries(x.pts)) if (ok(k) && p && typeof p === 'object') { g.pts[k] = v2(p); for (const f of ['r', 'ch', 'axle']) if (p[f] > 0) g.pts[k][f] = num(p[f], 0, [0, 1e3]); for (const f of ['smooth', 'lock']) if (p[f]) g.pts[k][f] = true; }
    for (const k of x.order) {
      const s = ok(k) && !g.segs[k] && x.segs[k]; if (!s || !Object.hasOwn(g.pts, s.a) || !Object.hasOwn(g.pts, s.b)) return null;
      const n = s.k === 'line' ? { k: 'line' } : s.k === 'arc' ? { k: 'arc', bulge: num(s.bulge, 0) } : s.k === 'bez' ? { k: 'bez', ha: v2(s.ha), hb: v2(s.hb) } : null; if (!n) return null;
      g.segs[k] = { a: s.a, b: s.b, ...(s.cons ? { cons: true } : {}), ...n }; g.order.push(k);
    }
    return g.pts.axle ? g : null;
  }
  function normalise(x) { // makes any loaded file safe: known fields only, numbers in range
    x = x && typeof x === 'object' ? x : {};
    const d = { v: 1, name: String(x.name || tx('האוטומטה שלי')).slice(0, 60), board: {}, cut: {}, parts: [] }; if (typeof x.id === 'string' && /^[a-z0-9-]{4,40}$/i.test(x.id)) d.id = x.id;
    for (const [k, v] of Object.entries(BOARD)) { const y = (x.board || {})[k]; d.board[k] = typeof v === 'number' ? num(y ?? v, v, LIM[k]) : typeof v === 'boolean' ? y == null ? v : !!y : k === 'holes' ? (y === 'used' ? y : 'all') : (y === 'square' ? y : 'round'); }
    d.board.k = [4, 5, 6, 8].includes(d.board.k) ? d.board.k : 4;
    for (const [k, v] of Object.entries(CUT)) { const y = (x.cut || {})[k]; d.cut[k] = typeof v === 'number' ? num(y ?? v, v, LIM[k]) : typeof v === 'boolean' ? y == null ? v : !!y : col(y, v); }
    const id = v => /^[a-z0-9]{1,20}$/i.test(v) ? String(v) : null, ids = new Set(), pt = a => Array.isArray(a) && a.length >= 2 ? [num(a[0], 0), num(a[1], 0)] : null;
    const pts = a => (Array.isArray(a) ? a : []).slice(0, 6000).map(pt).filter(Boolean);
    for (const q of (Array.isArray(x.parts) ? x.parts : []).slice(0, 600)) {
      if (!q || !Object.hasOwn(SPEC, q.type) || !id(q.id) || ids.has(q.id)) continue;
      const o = q.type === 'own' && q.out ? { p: pts(q.out.p), holes: (Array.isArray(q.out.holes) ? q.out.holes : []).slice(0, 200).map(pts).filter(h => h.length > 2) } : null;
      if (q.type === 'own' && !(o && o.p.length > 2 && abs(area(o.p)) > 1)) continue; ids.add(q.id);
      const s = SPEC[q.type], p = { id: q.id, type: q.type, name: /^[A-Z]\d{1,3}$/.test(q.name) ? q.name : s.pre + (d.parts.length + 1) };
      for (const [k, v] of Object.entries(s.def)) { const y = q[k], r = RANGE[q.type][k]; if (k === 'pts') p.pts = Array.isArray(y) && y.length === 12 ? y.map(n => num(n, 0, [0, 1])) : [...v]; else if (typeof v === 'number') p[k] = num(y ?? v, v, r); else if (typeof v === 'boolean') p[k] = y == null ? v : !!y; else if (q.type === 'figure') p[k] = Object.hasOwn(FIG, y) || y === 'import' ? y : v; else p[k] = OPT[k].includes(y) ? y : v; }
      if ('teeth' in p) p.teeth = round(p.teeth); if ('n' in p) p.n = round(p.n); if ('guide' in p) { p.guide = round(p.guide); p.dir = round(p.dir / 90) * 90; } if ('dir' in p && ROT[p.type]) p.dir = p.dir < 0 ? -1 : 1;
      if (o) drawn(p, o, graph(q.sk));
      if (LINK[q.type]) { p.a = id(q.a); p.b = id(q.b); if (q.type === 'rod') { p.pa = q.pa === 'a' || q.pa === 'b' ? q.pa : 'p'; p.pb = q.pb === 'a' || q.pb === 'b' ? q.pb : 'p'; } if (q.type === 'joint') { const pn = v => /^(a|b|p|h[0-7])$/.test(v) ? v : 'p'; p.pa = pn(q.pa); p.pb = pn(q.pb); } }
      else if (q.type === 'figure') { p.host = id(q.host); if (p.shape === 'import') { const c = q.custom || {}, o = pts(c.p); if (o.length > 2) p.custom = { p: o, holes: (Array.isArray(c.holes) ? c.holes : []).slice(0, 200).map(h => ({ p: pts(h && h.p) })).filter(h => h.p.length > 2) }; else p.shape = 'star'; } }
      else { p.gx = num(q.gx, 0, [-200, 400]); p.gy = num(q.gy, 0, [-200, 400]); p.layer = q.type === 'motor' ? 0 : round(num(q.layer, 1, [q.type === 'hand' ? 0 : 1, LAYERS])); }
      if (q.type === 'bar') { p.hs = (Array.isArray(q.hs) ? q.hs : HS).slice(0, 8).map(v => num(v, 0, [-500, 500])).sort((x, y) => x - y).filter((v, i, a) => !i || v - a[i - 1] > 1); if (p.hs.length < 2) p.hs = [...HS]; p.ax = round(num(q.ax, 0, [-1, p.hs.length - 1])); }
      if (q.type === 'geneva') p.drv = id(q.drv); if (q.type === 'geneva' || q.type === 'gdrive') p.cd = num(q.cd, 6, [1, 60]); if (q.type === 'gdrive') p.n = num(q.n, 6, [4, 8]); if (col(q.col, '')) p.col = q.col; d.parts.push(p);
    }
    return prune(d);
  }
  function prune(d) { // drop links whose ends are gone
    const by = Object.fromEntries(d.parts.map(p => [p.id, p])), dr = new Set(d.parts.filter(p => p.type === 'geneva' && by[p.drv]?.type === 'gdrive').map(p => p.drv));
    d.parts = d.parts.filter(p => p.type === 'geneva' ? by[p.drv]?.type === 'gdrive' : p.type === 'gdrive' ? dr.has(p.id) : true); for (const id in by) if (!d.parts.includes(by[id])) delete by[id];
    d.parts = d.parts.filter(p => p.type === 'mesh' ? by[p.a]?.type === 'gear' && by[p.b]?.type === 'gear' && p.a !== p.b : p.type === 'belt' ? by[p.a]?.type === 'pulley' && by[p.b]?.type === 'pulley' && p.a !== p.b : p.type === 'rod' ? by[p.a] && by[p.b] && p.a !== p.b && by[p.a].type !== 'bar' && by[p.b].type !== 'bar' && pinsOf(by[p.a]).includes(p.pa) && pinsOf(by[p.b]).includes(p.pb) : p.type === 'joint' ? by[p.a] && by[p.b] && p.a !== p.b && (by[p.a].type === 'bar' || by[p.b].type === 'bar') && pinsOf(by[p.a]).includes(p.pa) && pinsOf(by[p.b]).includes(p.pb) : true);
    return d;
  }

  /* ---------- automatic layers ----------
     Parts that work together form a group and share a layer. The groups are then stacked so that nothing collides,
     no stray connections appear and as few spacers as possible are needed. */
  /* A rod sweeps over the end of the axle that drives it, so nothing can stand in front there: the crank goes behind the board. */
  function handsBehind(d) {
    const m = compile(d, true), moved = [];
    for (const h of d.parts) if (h.type === 'hand') {
      const swept = d.parts.some(p => p !== h && m.used.has(p.id) && m.key[p.id] === m.key[h.id]);
      if (swept && h.layer) { h.layer = 0; moved.push(h.id); } else if (!swept && !h.layer) { h.layer = 1; h.layer = autoLayer(d, h); moved.push(h.id); }
    }
    return moved;
  }
  function autoLevels(d0, want) {
    want = want || [];
    const out = { changed: [], apart: [], behind: handsBehind(d0) }, lay = p => p.layer > 0; if (d0.parts.filter(lay).length < 1) return out;
    const d = JSON.parse(JSON.stringify(d0)), m0 = compile(d, true), by = m0.by, errs = m => m.iss.reduce((n, i) => n + (i.lvl === 'err'), 0), start = errs(m0), up = {}, pegs = {}, find = i => up[i] === i ? i : up[i] = find(up[i]);
    for (const p of d.parts) if (lay(p)) { up[p.id] = p.id; pegs[p.id] = []; } for (const [p, x, y] of m0.mount) if (pegs[p.id]) pegs[p.id].push([x, y]);
    const share = (i, j) => { const X = Object.keys(up).filter(k => find(k) === i), Y = Object.keys(up).filter(k => find(k) === j); return X.some(a => Y.some(c => pegs[a].some(([x, y]) => !(by[a].type === 'bar' && by[c].type === 'bar') && pegs[c].some(([u, v]) => hypot(x - u, y - v) < 1)))); };
    const join = (a, c, say) => { if (!up[a] || !up[c]) return; const i = find(a), j = find(c); if (i === j) return; if (share(i, j)) { if (say) out.apart.push([a, c]); return; } up[j] = i; };
    for (const [a, c] of want) join(a, c, true);
    for (const id in m0.gen) join(id, m0.gen[id].id || by[id].drv);
    for (const t of ['joint', 'rod', 'belt', 'mesh']) for (const p of d.parts) if (p.type === t) join(p.a, p.b, true);
    for (const id in m0.crank) join(id, m0.crank[id].c.id, true); for (const id in m0.cam) join(id, m0.cam[id].c.id, true); for (const id in m0.rack) join(id, m0.rack[id].c.id, true);
    for (const [p, q] of m0.meshes) join(p.id, q.id);
    const roots = [...new Set(Object.keys(up).map(find))], G = roots.map(k => d.parts.filter(p => up[p.id] && find(p.id) === k)), n = G.length, now = G.map(L => L[0].layer);
    // try every two groups alone: the first behind, both together, the first in front
    const ties = m => [...m.meshes.map(([p, q]) => [p.id, q.id].sort().join()), ...[m.crank, m.cam, m.rack].flatMap(o => Object.keys(o).map(k => [k, o[k].c.id].sort().join()))], held = new Set(ties(m0));
    const test = (L, lv) => { const ids = new Set(), P = []; L.forEach((g, i) => g.forEach(p => { ids.add(p.id); P.push({ ...p, layer: lv[i] }); })); for (const p of d.parts) if (LINK[p.type] && ids.has(p.a) && ids.has(p.b)) P.push({ ...p }); const m = compile({ ...d, parts: P }, m0); return errs(m) + ties(m).filter(k => !held.has(k)).length; };
    const alone = G.map(g => test([g], [1])), f0 = pose(m0, 0), figs = d.parts.filter(p => p.type === 'figure' && up[p.host]).map(f => ({ g: roots.indexOf(find(f.host)), x: f0[f.id].x, y: f0[f.id].y, r: f.w * .42 }));
    const hides = (i, j) => figs.filter(f => f.g === i && G[j].some(p => pegs[p.id].some(([x, y]) => hypot(x - f.x, y - f.y) < f.r + (DISC[p.type] ? outerR(p, d.board) : 3)))).length * 6; // a figure would sit behind something
    const C = G.map(() => []); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const e = [[1, 2], [1, 1], [2, 1]].map(q => 1e3 * max(0, test([G[i], G[j]], q) - alone[i] - alone[j])); e[0] += hides(i, j); e[2] += hides(j, i); C[i][j] = e; C[j][i] = [e[2], e[1], e[0]]; }
    const rel = (x, y) => x < y ? 0 : x === y ? 1 : 2, tidy = L => { const u = [...new Set(L)].sort((x, y) => x - y); return L.map(x => u.indexOf(x) + 1); };
    const pairs = L => { let c = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) c += C[i][j][rel(L[i], L[j])]; return c; };
    const full = L => { G.forEach((g, i) => g.forEach(p => p.layer = L[i])); return pairs(L) + shimCount(stacks(d, m0)) + L.reduce((c, x, i) => c + (x !== now[i]) * .001, 0); };
    let best = tidy(now), cost = full(best);
    const polish = L => { let c = full(L); for (let go = true; go;) { go = false; for (let i = 0; i < n; i++) for (let l = .5; l <= LAYERS + .5; l += .5) { const t = L.slice(); t[i] = l; const u = tidy(t); if (max(...u) > LAYERS) continue; const e = full(u); if (e < c - 1e-6) { c = e; L = u; go = true; } } } if (c < cost - 1e-6) { cost = c; best = L; } }; // half steps slip a group in between two layers
    polish(best); polish(G.map(() => 1)); polish(tidy(G.map((_, i) => min(LAYERS, i + 1))));
    if (n > 1 && n < 12) { // small designs: look at every order, dropping those that already cost more
      const ord = G.map((_, i) => i).sort((x, y) => C[y].flat().reduce((a, c) => a + (c || 0), 0) - C[x].flat().reduce((a, c) => a + (c || 0), 0)), L = Array(n).fill(0), N = min(LAYERS, n); let left = 12000;
      const go = (k, c) => { if (c >= cost || left-- < 0) return; if (k === n) { if (new Set(L).size === max(...L)) { const e = full(L); if (e < cost - 1e-6) { cost = e; best = L.slice(); } } return; } for (let l = 1; l <= N; l++) { L[ord[k]] = l; let e = c; for (let j = 0; j < k; j++) e += C[ord[k]][ord[j]][rel(l, L[ord[j]])]; go(k + 1, e); } L[ord[k]] = 0; };
      go(0, 0);
    }
    G.forEach((g, i) => g.forEach(p => p.layer = best[i])); if (max(...best) > LAYERS || errs(compile(d, true)) > start + want.length) return out;
    const orig = Object.fromEntries(d0.parts.map(p => [p.id, p])); for (const p of d.parts) if (lay(p) && orig[p.id].layer !== p.layer) { orig[p.id].layer = p.layer; out.changed.push(p.id); }
    return out;
  }

  /* ---------- making two gears mesh ----------
     The user says "these two"; we look for the smallest change to their plan that makes the teeth meet. */
  function meshSpots(d, p, skip = new Set(), any = false) { // free pegs where gear p would mesh with a gear already on its layer
    const b = d.board, g = grid(b), M = modul(b), out = [];
    for (const q of d.parts) if (q.type === 'gear' && q !== p && !skip.has(q.id) && (any || q.layer === p.layer)) {
      const S = M * (p.teeth + q.teeth) / 2, n = ceil(S / b.pitch) + 1;
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const x = round(q.gx + i), y = round(q.gy + j); if (x < 0 || y < 0 || x >= g.cols || y >= g.rows || abs(hypot(x - q.gx, y - q.gy) * b.pitch - S) > .1 * M) continue; if (d.parts.every(r => r === p || r === q || skip.has(r.id) || r.type !== 'gear' || r.layer !== q.layer || hypot(r.gx - x, r.gy - y) * b.pitch > M * (p.teeth + r.teeth) / 2 - .1 * M)) out.push([x, y, q.id]); }
    }
    return out;
  }
  const HOLES = n => n === 1 ? tx('חור אחד') : n === 2 ? tx('שני חורים') : tx('{0} חורים', n);
  function moveText(dx, dy) { const t = []; if (dx) t.push(`${HOLES(abs(dx))} ${dx > 0 ? tx('ימינה') : tx('שמאלה')}`); if (dy) t.push(`${HOLES(abs(dy))} ${dy > 0 ? tx('למטה') : tx('למעלה')}`); return t.join(tx(' ו')); }
  function meshPlans(d0, ia, ib) {
    const b = d0.board, M = modul(b), g = grid(b), copy = () => JSON.parse(JSON.stringify(d0)), sig = m => new Set(m.meshes.map(([x, y]) => [x.id, y.id].sort().join())), m0 = compile(copy()), had = sig(m0), key0 = [ia, ib].sort().join();
    const bad0 = m0.iss.filter(i => !(i.fix && i.fix.slice().sort().join() === key0)), plans = [];
    const find = (d, id) => d.parts.find(p => p.id === id), stack = (d, p) => p.free ? [p] : d.parts.filter(q => ROT[q.type] && !q.free && q.gx === p.gx && q.gy === p.gy);
    const start = () => { // both gears on one layer first
      const d = copy(), a = find(d, ia), c = find(d, ib); let note = '';
      if (a.layer !== c.layer) { const free = (p, l) => !d.parts.some(q => q !== p && q.layer === l && q.gx === p.gx && q.gy === p.gy); const [mv, to] = free(c, a.layer) || !free(a, c.layer) ? [c, a.layer] : [a, c.layer]; mv.layer = to; note = tx('להעביר את {0} לשכבה {1}', mv.name, to); }
      return { d, a, c, note };
    };
    const add = (kind, cost, make) => {
      const s = start(), r = make(s); if (!r) return; const link = (x, y) => { if (!s.d.parts.some(l => l.type === 'mesh' && (l.a === x && l.b === y || l.a === y && l.b === x))) s.d.parts.push(AUmake(s.d, 'mesh', { a: x, b: y })); };
      if (r.via) { s.d.parts = s.d.parts.filter(l => !(l.type === 'mesh' && [l.a, l.b].sort().join() === key0)); link(ia, r.via.id); link(r.via.id, ib); } else link(ia, ib);
      const m = compile(s.d), now = sig(m); if (r.via ? !(now.has([ia, r.via.id].sort().join()) && now.has([ib, r.via.id].sort().join())) : !now.has(key0)) return;
      const lost = [...had].filter(k => !now.has(k)).length, more = m.iss.length - bad0.length, errs = max(0, more), a = find(s.d, ia), c = find(s.d, ib), sp = r.via ? a.teeth / c.teeth : -a.teeth / c.teeth;
      plans.push({ kind, d: s.d, text: r.text || s.note, note: r.text ? s.note : '', short: r.short, changed: r.changed, errs, left: errs ? m.iss.filter(i => !bad0.some(j => j.msg === i.msg)).map(i => i.msg) : [], speed: sp, score: (r.cost ?? cost) + errs * 200 + lost * 150 });
    };
    const A = find(d0, ia), C = find(d0, ib), dx = C.gx - A.gx, dy = C.gy - A.gy, D = hypot(dx, dy) * b.pitch, S = 2 * D / M, Si = round(S), fits = abs(S - Si) * M / 2 <= .1 * M && D > 1;
    if (A.layer === C.layer && abs(D - M * (A.teeth + C.teeth) / 2) <= .1 * M) return [];
    if (abs(D - M * (A.teeth + C.teeth) / 2) <= .1 * M) { add('layer', 1, s => ({ text: '', short: tx('לשנות שכבה'), changed: [ib] })); if (plans.length && !plans[0].errs) return plans; }
    const tooth = (p, z) => { const o = p.teeth; if (z < 12 || z > 120 || z === o) return null; p.teeth = z; return { n: o, cost: 60 * abs(Math.log(z / o)) + 4 }; };
    const settle = s => { // after a change of teeth the gear may need to shift by a hair
      if (fits) return ''; const want = M * (s.a.teeth + s.c.teeth) / 2 / b.pitch, u = want / hypot(dx, dy), x = round((A.gx + dx * u) * 1e4) / 1e4, y = round((A.gy + dy * u) * 1e4) / 1e4, off = hypot(x - C.gx, y - C.gy) * b.pitch;
      for (const q of stack(s.d, s.c)) { q.gx = x; q.gy = y; } s.note = tx('להזיז את החור של {0} ב־{1} מ״מ, והלוח ייחתך בהתאם', s.c.name, off.toFixed(1)) + (s.note ? tx(' ו') + s.note : ''); return 3; };
    if (D > 1) {
      for (const [id, other] of [[ib, A], [ia, C]]) add('teeth', 0, s => { const p = find(s.d, id), t = tooth(p, Si - other.teeth); return t && { cost: t.cost + +settle(s), text: tx('לשנות את {0} ל־{1} שיניים, במקום {2}', p.name, p.teeth, t.n), short: tx('{0}: {1} שיניים', p.name, p.teeth), changed: [id] }; });
      add('both', 0, s => { const za = round(Si * A.teeth / (A.teeth + C.teeth)), zc = Si - za; if (za === A.teeth || zc === C.teeth) return null; const t = tooth(s.a, za), q = tooth(s.c, zc); return t && q && { cost: (t.cost + q.cost) * .75 + +settle(s), text: tx('לשנות את {0} ל־{1} שיניים ואת {2} ל־{3}. יחס המהירויות כמעט לא משתנה', s.a.name, za, s.c.name, zc), short: `${s.a.name}: ${za}, ${s.c.name}: ${zc}`, changed: [ia, ib] }; });
    }
    // move to the nearest peg that fits: the second gear, or the first
    for (const [mv, st] of [[C, A], [A, C]]) {
      const want = M * (A.teeth + C.teeth) / 2, L = [], n = ceil(want / b.pitch) + 1;
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const x = round(st.gx) + i, y = round(st.gy) + j; if (x < 0 || y < 0 || x >= g.cols || y >= g.rows) continue; if (abs(hypot(x - st.gx, y - st.gy) * b.pitch - want) <= .1 * M && hypot(x - mv.gx, y - mv.gy) > .01) L.push([hypot(x - mv.gx, y - mv.gy), x, y]); }
      L.sort((p, q) => p[0] - q[0]);
      for (const [dist, x, y] of L.slice(0, 4)) add('move' + mv.id, 0, s => { const p = find(s.d, mv.id), ox = p.gx, oy = p.gy, G = stack(s.d, p); for (const q of G) { q.gx = x; q.gy = y; } const whole = Number.isInteger(ox) && Number.isInteger(oy); return { cost: 9 * dist + (G.length - 1) * 3 + (mv === A ? 3 : 0), text: tx('להזיז את {0} {1}', p.name, whole ? moveText(x - ox, y - oy) : tx('לחור הקרוב שמתאים')), short: tx('להזיז את {0}', p.name), changed: [p.id] }; });
    }
    // a small move together with a small change of teeth
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { if (!i && !j) continue; const x = round(C.gx) + i, y = round(C.gy) + j; if (x < 0 || y < 0 || x >= g.cols || y >= g.rows) continue; const q = 2 * hypot(x - A.gx, y - A.gy) * b.pitch / M, z = round(q) - A.teeth; if (abs(q - round(q)) * M / 2 > .1 * M || z === C.teeth) continue; add('mix', 0, s => { const n = s.c.teeth, t = tooth(s.c, z); if (!t) return null; const ox = s.c.gx, oy = s.c.gy; for (const p of stack(s.d, s.c)) { p.gx = x; p.gy = y; } return { cost: t.cost + 9 * hypot(x - ox, y - oy) + 8, text: tx('להזיז את {0} {1} ולשנות אותו ל־{2} שיניים, במקום {3}', s.c.name, moveText(round(x - ox), round(y - oy)) || tx('לחור הקרוב'), z, n), short: tx('להזיז ולשנות ל־{0} שיניים', z), changed: [ib] }; }); }
    // keep both as they are and slide the second one to its own hole
    if (D > 1) add('own', 0, s => { const want = M * (A.teeth + C.teeth) / 2 / b.pitch, u = want / hypot(dx, dy), x = round((A.gx + dx * u) * 1e4) / 1e4, y = round((A.gy + dy * u) * 1e4) / 1e4, off = hypot(x - C.gx, y - C.gy); if (x < 0 || y < 0 || x > g.cols - 1 || y > g.rows - 1 || off > (plans.length ? 4 : 99) || Number.isInteger(x) && Number.isInteger(y)) return null; for (const q of stack(s.d, s.c)) { q.gx = x; q.gy = y; } return { cost: 24 + 9 * off, text: tx('להזיז את {0} ב־{1} מ״מ, לחור מיוחד משלו בלוח', s.c.name, (off * b.pitch).toFixed(1)), short: tx('חור מיוחד'), changed: [ib] }; });
    // a gear in between
    if (D > M * (A.teeth + C.teeth) / 2 + M * 10) {
      const L = []; for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) { const z1 = 2 * hypot(x - A.gx, y - A.gy) * b.pitch / M - A.teeth, z2 = 2 * hypot(x - C.gx, y - C.gy) * b.pitch / M - C.teeth, z = round((z1 + z2) / 2); if (z >= 12 && z <= 80 && abs(z1 - z) <= .19 && abs(z2 - z) <= .19) L.push([z + (z % b.k ? 6 : 0), x, y, z]); }
      L.sort((p, q) => p[0] - q[0]);
      for (const [, x, y, z] of L.slice(0, 5)) add('idler', 14, s => { const v = AUmake(s.d, 'gear', { gx: x, gy: y, teeth: z, layer: s.a.layer, style: z < 20 ? 'solid' : 'spokes' }); s.d.parts.push(v); return { via: v, text: tx('להוסיף ביניהם גלגל מתווך של {0} שיניים. {1} ו{2} נשארים כמו שהם ומסתובבים לאותו כיוון', z, s.a.name, s.c.name), short: tx('גלגל מתווך, {0} שיניים', z), changed: [v.id] }; });
    }
    const best = {}; for (const p of plans.sort((x, y) => x.score - y.score)) best[p.kind.startsWith('move') ? 'move' : p.kind + (p.kind === 'teeth' ? p.changed[0] : '')] ||= p;
    return Object.values(best).sort((x, y) => x.score - y.score).slice(0, 4);
  }
  const AUmake = make;

  /* ---------- ready-made mechanisms, dropped in as a group ---------- */
  const BLOCKS = { // label, builder around a starting peg, [left, top, right, bottom] in pegs, what turns it
    wings: [tx('כנפיים מתנופפות'), (A, x, y) => {
      const a = A('gear', { gx: x, gy: y, teeth: 24, pin: 10 }), b = A('gear', { gx: x + 6, gy: y, teeth: 24, pin: 10 }), c = A('gear', { gx: x, gy: y + 5, teeth: 16, style: 'solid' });
      A('mesh', { a: a.id, b: b.id }); A('mesh', { a: a.id, b: c.id });
      const l = A('lever', { gx: x + 2, gy: y - 8, a: 20, b: 0, rot: 180 }), r = A('lever', { gx: x + 4, gy: y - 8, a: 20, b: 0, rot: 0 });
      A('rod', { a: a.id, pa: 'p', b: l.id, pb: 'a' }); A('rod', { a: b.id, pa: 'p', b: r.id, pb: 'a' });
      A('figure', { shape: 'wing', w: 62, host: l.id, lx: 26, ly: 13, rot: 180, flip: true }); A('figure', { shape: 'wing', w: 62, host: r.id, lx: 26, ly: -13 });
      return c;
    }, [-4, -12, 10, 8]],
    steps: [tx('סיבוב בצעדים'), (A, x, y) => { const v = A('gdrive', { gx: x, gy: y }), w = A('geneva', { gx: x + 6, gy: y, n: 6, drv: v.id }); A('figure', { shape: 'flower', w: 60, host: w.id }); return v; }, [-4, -6, 12, 6]],
    wave: [tx('נפנוף יד'), (A, x, y) => {
      const k = A('crank', { gx: x, gy: y, d: 44, pin: 15 }), t = A('rack', { gx: x, gy: y - 8, guide: 4, tail: 32, head: 8 }), g = A('gear', { gx: x - 3, gy: y - 7, teeth: 16, style: 'solid' });
      A('rod', { a: k.id, pa: 'p', b: t.id, pb: 'p' }); A('figure', { shape: 'dancer', w: 56, host: g.id }); return k;
    }, [-7, -15, 3, 7]],
    peck: [tx('ניקור'), (A, x, y) => { const k = A('crank', { gx: x, gy: y, d: 46, pin: 17 }), v = A('swing', { gx: x + 6, gy: y, head: 14, b: 30 }); A('figure', { shape: 'bird', w: 62, host: v.id, lx: -34, ly: -8 }); return k; }, [-5, -5, 14, 8]],
    tick: [tx('גלגל מתקתק'), (A, x, y) => { const k = A('crank', { gx: x, gy: y, d: 40, pin: 13 }), t = A('ratchet', { gx: x + 7, gy: y - 3, rot: 90, arm: 44, d: 56, teeth: 16 }); A('rod', { a: k.id, pa: 'p', b: t.id, pb: 'a' }); A('figure', { shape: 'sun', w: 44, host: t.id }); return k; }, [-3, -8, 13, 8]],
    loop: [tx('קו מתעקל'), (A, x, y) => { const k = A('crank', { gx: x, gy: y, d: 40, pin: 13 }), l = A('lever', { gx: x + 7, gy: y + 1, a: 46, b: 0, rot: 280 }), r = A('rod', { a: k.id, pa: 'p', b: l.id, pb: 'a', ext: 48 }); A('figure', { shape: 'fish', w: 46, host: r.id, lx: 126, ly: 0, rot: 0 }); return k; }, [-3, -9, 16, 7]],
    four: [tx('ארבעה מוטות'), (A, x, y) => { const k = A('bar', { gx: x, gy: y, hs: [0, 20], rot: 270 }), l = A('bar', { gx: x + 7, gy: y, hs: [0, 45], rot: 280 }), r = A('bar', { hs: [0, 78, 112], ax: -1, gx: x, gy: y - 2, rot: 340 }); A('joint', { a: k.id, pa: 'h1', b: r.id, pb: 'h0' }); A('joint', { a: l.id, pa: 'h1', b: r.id, pb: 'h1' }); A('figure', { shape: 'bird', w: 44, host: r.id, lx: 112, ly: 0, rot: 0 }); return k; }, [-3, -9, 14, 5]],
    level: [tx('מוטות מקבילים'), (A, x, y) => { const k = A('bar', { gx: x, gy: y, hs: [0, 32], rot: 300 }), l = A('bar', { gx: x + 7, gy: y, hs: [0, 32], rot: 300 }), r = A('bar', { hs: [0, 35, 70], ax: -1, gx: x + 1.6, gy: y - 2.8, rot: 0 }); A('joint', { a: k.id, pa: 'h1', b: r.id, pb: 'h0' }); A('joint', { a: l.id, pa: 'h1', b: r.id, pb: 'h2' }); A('figure', { shape: 'boat', w: 60, host: r.id, lx: 35, ly: -24, rot: 0 }); return k; }, [-4, -9, 11, 5]],
    piston: [tx('ארכובה ומחליק'), (A, x, y) => { const k = A('bar', { gx: x, gy: y, hs: [0, 20], rot: 270 }), r = A('bar', { hs: [0, 60], ax: -1, gx: x, gy: y - 2, rot: 270 }), t = A('slider', { gx: x, gy: y - 11, guide: 3, tail: 24, head: 14 }); A('joint', { a: k.id, pa: 'h1', b: r.id, pb: 'h0' }); A('joint', { a: r.id, pa: 'h1', b: t.id, pb: 'p' }); A('figure', { shape: 'whale', w: 50, host: t.id }); return k; }, [-4, -19, 4, 4]],
    bell: [tx('מנוף פינה'), (A, x, y) => { const k = A('crank', { gx: x, gy: y, d: 44, pin: 14 }), l = A('lever', { gx: x + 4, gy: y - 9, a: 38, b: 38, bend: 90, rot: 180 }), t = A('slider', { gx: x + 13, gy: y - 12, dir: 90, guide: 4, tail: 30, head: 14 }); A('rod', { a: k.id, pa: 'p', b: l.id, pb: 'a' }); A('rod', { a: l.id, pa: 'b', b: t.id, pb: 'p' }); A('figure', { shape: 'boat', w: 54, host: t.id, rot: -90 }); return k; }, [-3, -16, 23, 7]],
    bob: [tx('קפיצה חלקה'), (A, x, y) => { const k = A('crank', { gx: x, gy: y, d: 44, pin: 15 }), v = A('yoke', { gx: x, gy: y - 4, guide: 3, head: 10 }); A('figure', { shape: 'whale', w: 60, host: v.id, lx: 0, ly: -92 }); return k; }, [-4, -14, 4, 8]]
  };
  function addBlock(d, id, x, y) { // adds the block to d and gives its parts; every block gets a gear to join it by, and a hand crank when nothing turns yet
    const out = [], A = (t, o) => { const p = make(d, t, o); d.parts.push(p); out.push(p); return p; }, turned = d.parts.some(p => p.type === 'hand' || p.type === 'motor'), k = BLOCKS[id][1](A, x, y); out.input = k;
    if (k.type === 'crank') { for (const p of out) if (p.layer) p.layer = 2; out.input = A('gear', { gx: x, gy: y, teeth: 12, style: 'solid' }); if (!turned) { const g = A('gear', { gx: x, gy: y + 4, teeth: 20, style: 'solid' }); A('mesh', { a: g.id, b: out.input.id }); A('hand', { gx: x, gy: y + 4, layer: 3, arm: 24 }); } }
    else if (k.type === 'bar') { if (turned) { for (const p of out) if (p.layer) p.layer = 2; out.input = A('gear', { gx: x, gy: y, teeth: 12, style: 'solid' }); } else A('hand', { gx: x, gy: y, layer: 0 }); }
    else { if (k.type === 'gdrive') out.input = A('gear', { gx: x, gy: y, teeth: 12, style: 'solid', layer: 2 }); if (!turned) A('hand', { gx: k.gx, gy: k.gy, layer: k.type === 'gdrive' ? 3 : 2 }); }
    return out;
  }

  /* ---------- the holes of a bar ----------
     Each hole sits on an axle, is joined to another part, or is free. */
  const jointsOf = (d, p, i) => d.parts.filter(l => l.type === 'joint' && (l.a === p.id && l.pa === 'h' + i || l.b === p.id && l.pb === 'h' + i));
  const holeKind = (d, p, i) => i === p.ax ? 'axle' : jointsOf(d, p, i).length ? 'joined' : 'free';
  const pegNear = (d, x, y) => { const g = grid(d.board); return [clamp(round((x - g.ox) / d.board.pitch), 0, g.cols - 1), clamp(round((y - g.oy) / d.board.pitch), 0, g.rows - 1)]; };
  const spotOf = (m, o, id, pin) => { const p = m.by[id]; return at(o[p.type === 'ratchet' ? id + '~arm' : id], pinLocal(p, pin, m.th0[id])); };
  /* A frame holds where every part is seen now, at any turn of the crank. The functions below change a bar as it is seen
     and keep the frame up to date; settle() then works out how it all lies at rest. */
  function settle(d, at) { // every bar remembers where it rests, so that it stays on its side of the linkage
    if (!d.parts.some(p => p.type === 'bar')) return; const m = compile(d, { at }), o = pose(m, 0), k = v => round(v * 1e4) / 1e4;
    for (const p of d.parts) if (p.type === 'bar' && !m.turns[p.id] && !o[p.id].bad) { const f = o[p.id]; p.rot = k(((deg(f.a) % 360) + 360) % 360); if (p.ax < 0) { p.gx = k((f.x - m.g.ox) / d.board.pitch); p.gy = k((f.y - m.g.oy) / d.board.pitch); } }
  }
  function lay(d, V, p, f, ax) { // puts the bar down as frame f has it, held by hole ax from now on
    const g = grid(d.board), old = refOf(p); p.ax = ax; const dx = p.hs[refOf(p)] - p.hs[old], P = at(f, [dx, 0]); if (dx) for (const q of d.parts) if (q.type === 'figure' && q.host === p.id) q.lx -= dx;
    if (ax >= 0) { [p.gx, p.gy] = pegNear(d, ...P); P[0] = g.ox + p.gx * d.board.pitch; P[1] = g.oy + p.gy * d.board.pitch; } else { p.gx = (P[0] - g.ox) / d.board.pitch; p.gy = (P[1] - g.oy) / d.board.pitch; }
    V[p.id] = { x: P[0], y: P[1], a: f.a }; const m = compile(d, true), q = m.turns[p.id] && d.parts.find(q => q !== p && V[q.id] && m.key[q.id] === m.key[p.id] && (ROT[q.type] || m.turns[q.id])); // on a turning axle: less what that has turned by now
    p.rot = ((deg(f.a - (q ? V[q.id].a - m.th0[q.id] : 0)) % 360) + 360) % 360;
  }
  function pullHole(d, V, p, i, X, fine) { // hole i goes to the point X; the bar turns and stretches from the hole that holds it
    const f = V[p.id], n = p.hs.length, was = p.hs.slice(), ref = was[refOf(p)], held = was.map((_, j) => j).filter(j => j !== i && holeKind(d, p, j) !== 'free'), GAP = max(8, 2 * pinR(d.board) + 3), mid = i > 0 && i < n - 1, step = v => fine === 2 ? v : fine ? round(v * 2) / 2 : round(v);
    if (mid && holeKind(d, p, i) === 'free') { const v = (X[0] - f.x) * cos(f.a) + (X[1] - f.y) * sin(f.a) + ref; p.hs[i] = clamp(was[0] + step(v - was[0]), was[i - 1] + GAP, was[i + 1] - GAP); return; }
    const j = (held.length ? held : was.map((_, j) => j).filter(j => j !== i)).reduce((x, y) => abs(was[y] - was[i]) > abs(was[x] - was[i]) ? y : x), A = at(f, [was[j] - ref, 0]), s = i > j ? 1 : -1, between = []; for (let k = j + s; k !== i; k += s) between.push(k);
    const L0 = abs(was[i] - was[j]), L = clamp(step(hypot(X[0] - A[0], X[1] - A[1])), GAP * (between.length + 1), 400); p.hs[i] = was[j] + s * L;
    between.forEach((k, z) => { const v = abs(was[k] - was[j]) * (holeKind(d, p, k) === 'free' ? L / L0 : 1); p.hs[k] = was[j] + s * clamp(v, GAP * (z + 1), L - GAP * (between.length - z)); });
    for (let k = i + s; k >= 0 && k < n; k += s) p.hs[k] = was[k] + p.hs[i] - was[i];
    const a = atan2(X[1] - A[1], X[0] - A[0]) + (s < 0 ? Math.PI : 0), dl = p.hs[refOf(p)] - was[j]; lay(d, V, p, { x: A[0] + dl * cos(a), y: A[1] + dl * sin(a), a }, p.ax);
  }
  function setHole(d, p, i, kind, to, seen) { // to: { id, pin } of the part it is joined to
    const g = grid(d.board), b = d.board, V = { ...(seen || pose(compile(d, true), 0)) }, q = to && d.parts.find(x => x.id === to.id), m = compile(d, true), other = () => p.hs.some((_, j) => j !== i && holeKind(d, p, j) !== 'free');
    const put = P => { if (other()) pullHole(d, V, p, i, P, 2); else { const f = V[p.id], z = holeAt(p, i); lay(d, V, p, { x: P[0] - z * cos(f.a), y: P[1] - z * sin(f.a), a: f.a }, p.ax); } };
    let peg = null; if (kind === 'joined' && q && q.type === 'bar' && 'h' + q.ax === to.pin) { kind = 'axle'; peg = [q.gx, q.gy]; } // on somebody's axle: it goes on that axle too
    if (kind !== 'joined') d.parts = d.parts.filter(l => !jointsOf(d, p, i).includes(l));
    if (kind === 'free' && i === p.ax) lay(d, V, p, V[p.id], -1);
    if (kind === 'axle' && (i !== p.ax || peg)) { if (p.ax >= 0) lay(d, V, p, V[p.id], -1); peg ||= pegNear(d, ...at(V[p.id], [holeAt(p, i), 0])); put([g.ox + peg[0] * b.pitch, g.oy + peg[1] * b.pitch]); lay(d, V, p, V[p.id], i); }
    if (kind === 'joined' && q) { if (i === p.ax) lay(d, V, p, V[p.id], -1); put(spotOf(m, V, to.id, to.pin)); d.parts.push(make(d, 'joint', { a: p.id, pa: 'h' + i, b: to.id, pb: to.pin })); }
    settle(d, V);
  }
  function shiftJoints(d, p, fn) { for (const l of d.parts) if (l.type === 'joint') { if (l.a === p.id) l.pa = 'h' + fn(holeNo(l.pa)); if (l.b === p.id) l.pb = 'h' + fn(holeNo(l.pb)); } }
  function addHole(d, p) { // in the middle of the longest stretch, or past the end when it is too short
    if (p.hs.length > 7) return -1; let k = 0; for (let i = 1; i < p.hs.length - 1; i++) if (p.hs[i + 1] - p.hs[i] > p.hs[k + 1] - p.hs[k]) k = i;
    if (p.hs[k + 1] - p.hs[k] < 2 * max(8, 2 * pinR(d.board) + 3)) { p.hs.push(p.hs.at(-1) + 20); return p.hs.length - 1; }
    p.hs.splice(k + 1, 0, round((p.hs[k] + p.hs[k + 1]) / 2)); shiftJoints(d, p, i => i > k ? i + 1 : i); if (p.ax > k) p.ax++; return k + 1;
  }
  function dropHole(d, p, i, seen) {
    if (p.hs.length < 3) return false; setHole(d, p, i, 'free', null, seen); if (p.ax < 0 && !i) { const c = rad(p.rot), dx = p.hs[1] - p.hs[0]; p.gx += dx * cos(c) / d.board.pitch; p.gy += dx * sin(c) / d.board.pitch; for (const q of d.parts) if (q.type === 'figure' && q.host === p.id) q.lx -= dx; }
    p.hs.splice(i, 1); shiftJoints(d, p, j => j > i ? j - 1 : j); if (p.ax > i) p.ax--; return true;
  }
  function linkedTo(d, id) { // everything that is joined to this part, bar by bar
    const S = new Set([id]); for (let go = true; go;) { go = false; for (const l of d.parts) if (l.type === 'joint' && S.has(l.a) !== S.has(l.b)) { S.add(l.a).add(l.b); go = true; } } return S;
  }

  /* ---------- examples ---------- */
  function build(name, board, fn) { const d = { v: 1, name, board: { ...BOARD, ...board }, cut: { ...CUT }, parts: [] }; fn((t, o) => { const p = make(d, t, o); d.parts.push(p); return p; }); const o = normalise(d); autoLevels(o); return o; }
  const EXAMPLES = {
    harbour: [tx('נמל קטן'), () => build(tx('נמל קטן'), {}, A => {
      A('gear', { gx: 5, gy: 17, teeth: 16, style: 'solid' }); A('hand', { gx: 5, gy: 17, layer: 3, arm: 32 });
      A('gear', { gx: 11, gy: 17, teeth: 32, n: 6 }); A('cam', { gx: 11, gy: 17, layer: 2, shape: 'lobes', n: 3, base: 16, lift: 9 });
      const f = A('follower', { gx: 11, gy: 11, layer: 2, guide: 4, head: 14, footw: 26 });
      A('figure', { shape: 'boat', w: 66, host: f.id, lx: 0, ly: -118 });
      A('gear', { gx: 18, gy: 17, teeth: 24, n: 5 }); const p = A('pulley', { gx: 18, gy: 17, layer: 2, d: 20 }), q = A('pulley', { gx: 25, gy: 5, layer: 2, d: 40, style: 'holes', n: 6 });
      A('belt', { a: p.id, b: q.id }); A('figure', { shape: 'sun', w: 62, host: q.id });
      const k = A('crank', { gx: 18, gy: 17, layer: 3, d: 38, pin: 12, rot: 90 }), l = A('lever', { gx: 26, gy: 14, layer: 3, a: 30, b: 24, bend: 180, rot: 90 });
      A('rod', { a: k.id, pa: 'p', b: l.id, pb: 'a' }); A('figure', { shape: 'whale', w: 62, host: l.id, lx: -27, ly: 0, rot: -90 });
    })],
    wave: [tx('דגים שוחים'), () => build(tx('דגים שוחים'), { w: 300, h: 220 }, A => {
      for (let i = 0; i < 6; i++) { const s = i % 2 ? -1 : 1, gx = 4 + i * 4; A('gear', { gx, gy: 16, teeth: 16, style: 'solid' }); A('cam', { gx, gy: 16, layer: 2, base: 9, lift: 10, rot: s * i * 60 }); const f = A('follower', { gx, gy: 12, layer: 2, guide: 4, head: 10 }); A('figure', { shape: 'fish', w: 38, host: f.id, lx: 0, ly: -88, col: ['#ff7a3d', '#ffcf3f', '#e85aa0', '#3d7de0', '#22b0a0', '#e5372c'][i] }); }
      A('hand', { gx: 4, gy: 16, layer: 3, arm: 28 });
    })],
    bands: [tx('שמיים מסתובבים'), () => build(tx('שמיים מסתובבים'), { w: 300, h: 240 }, A => {
      const a = A('pulley', { gx: 5, gy: 16, d: 60, style: 'spokes', n: 5 }), a2 = A('pulley', { gx: 5, gy: 16, layer: 2, d: 30 }); A('hand', { gx: 5, gy: 16, layer: 3 });
      const b = A('pulley', { gx: 15, gy: 17, d: 20 }), b2 = A('pulley', { gx: 15, gy: 17, layer: 2, d: 20 }), c = A('pulley', { gx: 7, gy: 5, layer: 2, d: 44, style: 'holes', n: 6, col: '#3d7de0' }), e = A('pulley', { gx: 22, gy: 7, layer: 2, d: 50, style: 'holes', n: 6, col: '#22a79b' });
      A('belt', { a: a.id, b: b.id }); A('belt', { a: a2.id, b: c.id }); A('belt', { a: b2.id, b: e.id, crossed: true });
      A('figure', { shape: 'moon', w: 56, host: c.id }); A('figure', { shape: 'star', w: 68, host: e.id }); A('figure', { shape: 'flower', w: 34, host: b2.id });
    })],
    piston: [tx('ציפור מנקרת'), () => build(tx('ציפור מנקרת'), { w: 260, h: 220 }, A => {
      A('hand', { gx: 5, gy: 15, layer: 2, arm: 28 }); A('gear', { gx: 5, gy: 15, teeth: 12, style: 'solid' });
      A('gear', { gx: 11, gy: 15, teeth: 36, n: 6 }); const k = A('crank', { gx: 11, gy: 15, layer: 2, d: 44, pin: 14, extra: true });
      const s = A('slider', { gx: 11, gy: 8, layer: 2, guide: 3, tail: 30, head: 16 }), l = A('lever', { gx: 18, gy: 8, layer: 2, a: 30, b: 34, rot: 200, bend: 180 });
      A('gear', { gx: 17, gy: 15, teeth: 12, style: 'solid' }); const k2 = A('crank', { gx: 17, gy: 15, layer: 2, d: 32, pin: 8 });
      A('rod', { a: k.id, pa: 'p', b: s.id, pb: 'p' }); A('rod', { a: k2.id, pa: 'p', b: l.id, pb: 'a' });
      A('figure', { shape: 'cloud', w: 60, host: s.id, lx: 0, ly: -88 }); A('figure', { shape: 'bird', w: 70, host: l.id, lx: -34, ly: 0, rot: 160 });
    })],
    toys: [tx('קופסת מנגנונים'), () => build(tx('קופסת מנגנונים'), { w: 440, h: 280 }, A => {
      const up = (n, f) => { const L = []; const k = f((t, o) => { const p = A(t, o); L.push(p); return p; }); for (const p of L) if (p.layer) p.layer = n; return k; };
      const w = up(2, B => BLOCKS.wings[1](B, 6, 14)), v = up(3, B => BLOCKS.steps[1](B, 22, 18)), k = up(3, B => BLOCKS.wave[1](B, 39, 22));
      const p = (at, layer, d) => A('pulley', { gx: at.gx, gy: at.gy, layer, d }); A('belt', { a: p(v, 1, 24).id, b: p(w, 1, 24).id }); A('belt', { a: p(v, 2, 20).id, b: p(k, 2, 20).id }); A('hand', { gx: v.gx, gy: v.gy, layer: 4, arm: 26 });
    })],
    blank: [tx('עיצוב חדש'), () => build(tx('האוטומטה שלי'), { w: 300, h: 200 }, () => { })]
  };

  return { SPEC, OPT, ROT, DISC, LAYERS, LIM, RANGE, FIG, EXAMPLES, TAU, UP, rad, deg, clamp, pol, at, grid, modul, looseR, hubR, pinR, outerR, gearPts, camR, inside, segDist, area, bounds, shapeD, faceD, drawn, lettering, face, boardFace, pinsOf, pinLocal, title, dirV, compile, pose, stacks, shimCount, room, shimR, wideR, autoLevels, pieces, nest, sheetSVG, testSVG, kerfFrom, make, autoLayer, rackFit, bodies, turn, meshPlans, meshSpots, BLOCKS, addBlock, BAR, LINK, genevaGeo, normalise, prune, figureShape, holeKind, settle, pullHole, setHole, addHole, dropHole, linkedTo, spotOf };
}
