// The automata workspace: a pegboard on which gears, cams, levers and figures are placed, run and cut. It draws into
// its own element with plain DOM code (it came as a page of its own), and AutomataApp.tsx puts it in the app.
// `tx` gives each text in the language chosen (words.ts); `kept` is the undo history of the last visit; `onDraw` opens
// the app's sketcher on a part of one's own.
import { ico, ui } from './icons';

export function mountAutomata(root, AU, { tx, kept, onLang, onDraw, download, recent }) {
root.innerHTML = `<header>
  <div>
    <a id="brand" href="#" aria-label="${tx('חזרה ל־CutForge')}"></a><h1 class="sr-only">${tx('לוח אוטומטות')}</h1>
    <details class="au-menu" id="file"><summary><b id="dname"></b>${ui('down')}</summary><div>
      <button data-ex="blank">${ui('plus')}${tx('עיצוב חדש')}</button>
      <button id="open">${ui('open')}${tx('פתיחת קובץ עיצוב')}</button>
      <button id="save">${ui('save')}${tx('שמירת קובץ עיצוב')}</button>
      <input type="file" id="openf" accept=".json,application/json" hidden><hr>
      <label class="wide">${tx('שם העיצוב')}<input id="name" maxlength="60" autocomplete="off"></label>
      <small id="recent-h" hidden>${tx('האוטומטות שלכם')}</small><div id="recent"></div>
      <small>${tx('עיצובים לדוגמה')}</small><div id="examples"></div>
    </div></details>
    <label class="quick" title="${tx('עובי החומר')}"><i></i><span>${tx('חומר')}</span><input id="qthick" type="number" min="1" max="12" step=".05" inputmode="decimal"><u>${tx('מ״מ')}</u></label>
    <label class="quick" title="${tx('קרף (רוחב קו החיתוך)')}"><span>${tx('קרף')}</span><input id="qkerf" type="number" min="0" max=".6" step=".01" inputmode="decimal"><u>${tx('מ״מ')}</u></label>
  </div>
  <div class="au-steps" role="group" aria-label="${tx('שלבים')}"><button data-page="build"><i>1</i>${tx('בנייה')}</button><button data-page="cut"><i>2</i>${tx('חיתוך')}</button></div>
  <div>
    <button id="status"></button>
    <button id="undo" class="ic" aria-label="${tx('ביטול')}" title="${tx('ביטול (Ctrl+Z)')}">${ui('undo')}</button>
    <button id="redo" class="ic" aria-label="${tx('ביצוע מחדש')}" title="${tx('ביצוע מחדש (Ctrl+Shift+Z)')}">${ui('redo')}</button>
    <button id="cut" class="go">${tx('הורדה ללייזר')}</button>
    <details class="au-menu end" id="more"><summary class="ic" aria-label="${tx('עוד')}" title="${tx('עוד')}">${ui('dots')}</summary><div>
      <button id="guide-btn">${ui('help')}${tx('מדריך קצר')}</button>
      <button id="langs">${ui('globe')}<span id="lang"></span></button>
    </div></details>
  </div>
</header>
<main>
  <section id="stage" aria-label="${tx('משטח עבודה')}">
    <svg id="ws" tabindex="0" aria-label="${tx('לוח חורים. גררו חלקים כדי להזיז; החיצים מזיזים את החלק הנבחר.')}"></svg>
    <div id="coach" role="status" hidden></div>
    <div id="hole" role="group" aria-label="${tx('חור במוט')}" hidden></div>
    <div id="plan" role="group" aria-label="${tx('חיבור גלגלי שיניים')}" hidden></div>
    <div id="first" role="group" aria-label="${tx('האוטומטה הראשונה שלכם')}" hidden><h2>${tx('האוטומטה הראשונה שלכם')}</h2><p>${tx('שתי דקות, על לוח תרגול: שני גלגלים, ידית, פיקה ודג ששוחה. העיצוב שלכם מחכה כמו שהוא.')}</p><div><button data-no>${tx('לא עכשיו')}</button><button class="go" data-yes>${tx('הראו לי')}</button></div></div>
    <div id="bar">
      <button id="play" aria-label="${tx('הפעלה או עצירה')}" title="${tx('הפעלה או עצירה')}"></button>
      <input id="turn" type="range" min="0" max="720" step="1" value="0" dir="ltr" aria-label="${tx('סיבוב ידני')}" title="${tx('סיבוב ידני')}">
      <select id="speed" aria-label="${tx('מהירות')}" title="${tx('מהירות')}"><option value=".25">¼×</option><option value=".5">½×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select>
    </div>
  </section>
  <nav id="rail" aria-label="${tx('ספריית חלקים')}"></nav>
  <section id="lib" hidden></section>
  <details class="au-menu up corner" id="list"><summary>${ui('layers')}${tx('חלקים')} <em></em></summary><div></div></details>
  <div class="corner" id="view">
    <label class="look" title="${tx('הצמדה לחורים')}"><input id="snap" type="checkbox" checked>${ui('snap')}<span>${tx('הצמדה')}</span></label>
    <label class="look" title="${tx('הצגת מסלולים')}"><input id="trace" type="checkbox">${ui('path')}<span>${tx('מסלולים')}</span></label>
    <button id="zo" class="ic" aria-label="${tx('הקטנה')}" title="${tx('הקטנה')}">${ui('minus')}</button><button id="zf" class="ic" aria-label="${tx('התאמה לתצוגה')}" title="${tx('התאמה לתצוגה')}">${ui('fit')}</button><button id="zi" class="ic" aria-label="${tx('הגדלה')}" title="${tx('הגדלה')}">${ui('plus')}</button>
  </div>
  <div id="sheets" hidden></div>
  <aside id="insp" aria-label="${tx('הגדרות')}"></aside>
  <div id="issues" hidden></div>
  <p id="hint" role="status" hidden></p>
</main>
<input type="file" id="svgf" accept=".svg,image/svg+xml" hidden>
<dialog id="help" autofocus tabindex="-1" aria-label="${tx('מדריך קצר')}"></dialog>`;
const life = new AbortController(); // what listens on the window stops when the mode is left
const addEventListener = (type, fn, o) => window.addEventListener(type, fn, { ...(typeof o === 'object' ? o : { capture: !!o }), signal: life.signal });
const $ = id => root.querySelector('#' + id), ws = $('ws');
const { rad, deg, clamp, at, compile, pose, face, faceD, title, SPEC, ROT, FIG, BAR, LINK } = AU;
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const fill = (el, h) => { // new content, with the scroll and the focus where they were
  const on = document.activeElement, id = el.contains(on) && on.id, y = el.scrollTop; el.innerHTML = h; el.scrollTop = y; if (id) $(id)?.focus({ preventScroll: true });
};
// Wood for the parts, soft colours for the figures. Designs keep the colours they were saved with; CALM is what each is drawn in.
const COL = { gear: '#e3bb82', pulley: '#d5a468', crank: '#cf9a5c', cam: '#c68a4d', hand: '#39424f', motor: '#7b8492', lever: '#f0dab4', bar: '#e9cc9c', joint: '#ffffff', swing: '#f0dab4', slider: '#f0dab4', follower: '#f0dab4', yoke: '#f0dab4', rack: '#f0dab4', own: '#d9ae74', rod: '#f7ebd3', geneva: '#dcae70', gdrive: '#c9955a', ratchet: '#dcae70', belt: '#b5614f', mesh: '#ffffff', figure: '#ffffff' };
const CALM = { '#e2a75f': '#e3bb82', '#ffcf3f': '#f2c95a', '#ff7a3d': '#ee8455', '#e5372c': '#d9604f', '#e85aa0': '#d97fa8', '#3d7de0': '#5b8fd0', '#22a79b': '#79bdb2', '#2b2d36': '#39424f' };
const SWATCH = ['#e3bb82', '#f2c95a', '#ee8455', '#d9604f', '#d97fa8', '#5b8fd0', '#79bdb2', '#ffffff', '#39424f'];
const FN = { fish: tx('דג'), bird: tx('ציפור'), wing: tx('כנף'), whale: tx('לווייתן'), boat: tx('סירה'), butterfly: tx('פרפר'), dancer: tx('דמות רוקדת'), heart: tx('לב'), cloud: tx('ענן'), moon: tx('ירח'), sun: tx('שמש'), star: tx('כוכב'), flower: tx('פרח'), disc: tx('עיגול'), panel: tx('ריבוע') };
const KEY = 'cutforge.automata.v1', still = matchMedia('(prefers-reduced-motion:reduce)').matches;

let D, M, sel = new Set(), turns = {}, active = null, playing = false, tool = null, page = 'build', view = { x: 0, y: 0, s: 1 }, els = {}, hist = [], hi = -1, frame = {};
const by = id => D.parts.find(p => p.id === id), one = () => sel.size === 1 ? by([...sel][0]) : null;

/* ---------- drawing ---------- */
const calm = c => CALM[c] || c, colour = p => calm(p.col || (p.type === 'figure' && FIG[p.shape] ? FIG[p.shape].col : COL[p.type]));
const edge = p => `color-mix(in srgb,${colour(p)},#3b2412 ${p.type === 'hand' ? 0 : 46}%)`;
const txt = (l, h) => AU.lettering(l.text, l.x, l.y, l.a, h).map(q => 'M' + q.map(v => v[0].toFixed(2) + ' ' + v[1].toFixed(2)).join('L')).join('');
/* Every part shows the edge of its plywood and a shadow that grows with its height. On the board they are drawn a height at a
   time (all shadows, then all edges, then the faces), so that parts on one layer never shade each other. */
const PLY = ['#9a6f3d', '#d9b27a', '#a07444'], THICK = 1.5; let beds = null;
const height = p => p.type === 'motor' ? 0 : p.type === 'figure' ? (p.host && M.by[p.host] ? height(M.by[p.host]) : 0) + 1 : p.type === 'bar' ? p.layer + (M.deck[p.id] || 0) * .3 : p.a ? (M.by[p.a]?.layer || 1) + (p.type === 'rod' ? .6 : 0) : p.layer;
function relief(p, d, z, fr, inline) {
  const c = colour(p), pale = p.type === 'figure' || p.type === 'hand', mv = `<g class="mv"${fr}>`, wrap = (cls, x, y, h) => `<g class="${cls}" data-low="${p.id}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})">${mv}${h}</g></g>`, soft = .8 + z * .5;
  const sh = z ? wrap('sh', .3 + z * .45, THICK + z * .75, `<path d="${d}" fill-rule="evenodd" stroke-width="${soft}"/><path d="${d}" fill-rule="evenodd" stroke-width="${soft * 2.4}"/>`) : '';
  const ed = PLY.map((q, i) => [q, THICK * (i + 1) / PLY.length]).reverse().map(([q, y]) => wrap('ed', 0, y, `<path d="${d}" fill-rule="evenodd" fill="color-mix(in srgb,${pale ? `${c},${q} ${p.type === 'hand' ? 12 : 55}%` : `${q},${c} 25%`})"/>`)).join('');
  if (!beds || inline) return sh + ed; beds.sh += sh; beds.ed += ed; return '';
}
function partMarkup(p) {
  const b = D.board, c = colour(p), dark = edge(p), dot = (x, y) => `<circle class="ax" cx="${x}" cy="${y}" r="${b.axle / 2}"/>`;
  if (p.type === 'joint') return ''; // drawn as a pin in its bar
  if (p.type === 'belt') { const g = M.belts[p.id]; return g ? `<g class="part" data-id="${p.id}"><path d="${g.d}" fill="none" stroke="transparent" stroke-width="8" pointer-events="stroke"/><path class="face" d="${g.d}" fill="none" stroke="${c}" stroke-width="1.8" pointer-events="none"/><path class="run" d="${g.d}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width=".8" stroke-dasharray="3 9" pointer-events="none"/></g>` : ''; }
  if (p.type === 'mesh') { // seen when it is wrong, or when one of its gears is selected
    const a = M.by[p.a], q = M.by[p.b], A = M.pos[a.id], B = M.pos[q.id], ok = M.meshes.some(([x, y]) => x === a && y === q || x === q && y === a), t = a.teeth / (a.teeth + q.teeth), x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t;
    return `<g class="part tie${ok ? '' : ' wrong'}" data-id="${p.id}" data-of="${p.a} ${p.b}">${ok ? '' : `<path class="gapline" d="M${A}L${B}"/>`}<circle class="face" cx="${x}" cy="${y}" r="3.6"/><path class="mark" d="${ok ? `M${x - 1.7} ${y}l1.2 1.3 2.2 -2.6` : `M${x} ${y - 1.8}v2.2m0 1.2v.2`}"/></g>`;
  }
  if (p.type === 'gdrive' || p.type === 'ratchet') {
    const B = AU.bodies(D, p, M), f = p.type === 'ratchet' ? B[2][2].holes[0].c : null;
    const extra = p.type === 'gdrive' ? ['', dot(0, 0) + dot(0, -AU.genevaGeo(p, b).a)] : ['', dot(0, 0), dot(f[0], 0) + dot(p.arm, 0), dot(f[0], 0)];
    return `<g class="part" data-id="${p.id}">${B.map(([, fr, F, sh], i) => { const d = faceD(F); return `${relief(p, d, p.layer + i * .3, ` data-f="${fr}"`, i)}<g class="mv" data-f="${fr}"><path class="face" d="${d}" fill="${sh ? `color-mix(in srgb,${c},${sh > 1 ? '#d9604f 60%' : '#fff 40%'})` : c}" fill-rule="evenodd" stroke="${dark}" stroke-width=".6"/>${extra[i] || ''}</g>`; }).join('')}</g>`;
  }
  if (p.type === 'motor') return `<g class="part" data-id="${p.id}"><g class="mv"><rect class="face" x="${Math.min(-9, p.off - 26)}" y="${-p.gap / 2 - 5}" width="${Math.max(p.off, 0) + 35}" height="${p.gap + 10}" rx="4" fill="${c}" stroke="${dark}" stroke-width=".6"/><circle r="${p.boss / 2}" fill="#dfe2e7"/>${dot(0, 0)}${[-1, 1].map(s => `<circle cx="${p.off}" cy="${s * p.gap / 2}" r="${p.screw / 2}" fill="#dfe2e7"/>`).join('')}</g></g>`;
  const f = face(D, p, M), d = faceD(f);
  let x = `<path class="face" d="${d}" fill="${c}" fill-rule="evenodd" stroke="${dark}" stroke-width=".6"/>`;
  if (p.type === 'pulley') x += `<circle r="${p.d / 2}" fill="none" stroke="${dark}" stroke-width=".5"/>`;
  if (D.cut.labels && f.label && p.type !== 'figure') x += `<path class="nm" d="${txt({ text: p.name, x: f.label[0], y: f.label[1], a: f.label[2] }, 3)}" stroke="${p.type === 'hand' ? '#fff' : '#3b2a18'}"/>`;
  if (ROT[p.type]) x += dot(0, 0);
  if (ROT[p.type] && M.used.has(p.id)) { const q = AU.pinLocal(p, 'p', M.th0[p.id]); x += dot(q[0], q[1]); }
  if (p.type === 'lever' || p.type === 'swing') x += dot(0, 0);
  if (p.type === 'bar') for (let i = 0; i < p.hs.length; i++) { const k = M.tied[p.id + 'h' + i]; if (i === p.ax || k) x += `<circle class="ax${i === p.ax ? '' : ' pin'}" cx="${AU.pinLocal(p, 'h' + i)[0]}" cy="0" r="${b.axle / 2}"/>`; }
  if (p.type === 'hand') x += `<circle class="knob${M.driveOf(p.id) === active || !M.roots.includes(active) ? '' : ' idle'}" data-knob="${p.id}" cx="0" cy="${-p.arm}" r="${b.axle / 2 + 5}"/>`;
  if (p.type === 'rod') x += dot(0, 0) + dot(M.rod[p.id].L, 0);
  let fixed = '';
  if (BAR[p.type]) { const q = M.pos[p.id], v = AU.dirV(p), G = p.guide * b.pitch; fixed = dot(q[0], q[1]) + dot(q[0] + v[0] * G, q[1] + v[1] * G); }
  return `<g class="part${p.type === 'hand' && !p.layer ? ' behind' : ''}" data-id="${p.id}">${relief(p, d, height(p), '', 0)}<g class="mv">${x}</g>${fixed}</g>`;
}
const order = p => (p.type === 'motor' ? -1 : p.type === 'figure' ? 100 : LINK[p.type] ? (p.type === 'mesh' ? 99 : (M.by[p.a]?.layer || 1) * 10 + (p.type === 'rod' ? 6 : 5)) : p.layer * 10 + (p.type === 'bar' ? [1, 6, 7, 8][M.deck[p.id] || 0] : 0) + ({ hand: 4, crank: 3, gdrive: 3, cam: 2, yoke: 5, swing: 5 }[p.type] || 0));
const chooseActive = () => { if (!M.roots.includes(active)) active = M.roots[0] || null; };
let holes = [];
function draw() {
  chooseActive();
  const sorted = D.parts.map((p, i) => [order(p), i, p]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
  const stories = []; let was = null; for (const p of sorted) { const z = p.type === 'figure' ? 'f' : p.type === 'mesh' ? 'm' : height(p); if (z !== was) stories.push([]); was = z; stories.at(-1).push(p); }
  const F = AU.boardFace(D, M), bd = AU.shapeD(F.outer), dots = F.holes.map(({ c: [x, y, r] }) => AU.shapeD({ c: [x, y, Math.min(r, 1.1)] })).join(''); holes = F.holes;
  ws.innerHTML = `<g id="w"><g class="under" transform="translate(0 2)"><path d="${bd}" stroke-width="2"/><path d="${bd}" stroke-width="6"/><path d="${bd}" stroke-width="11"/></g>${PLY.map((q, i) => `<path d="${bd}" fill="${q}" transform="translate(0 ${2 * (i + 1) / PLY.length})"/>`).reverse().join('')}<path class="board" d="${bd}"/><path class="dots" d="${dots}"/><g id="near"></g><g id="tr"></g><g>${stories.map(L => { beds = { sh: '', ed: '' }; const f = L.map(partMarkup).join(''), h = beds.sh + beds.ed + f; beds = null; return h; }).join('')}</g><g id="ov"></g></g>`;
  els = {}; for (const g of ws.querySelectorAll('.part')) els[g.dataset.id] = { g, of: (g.dataset.of || '').split(' '), mv: [...g.querySelectorAll('.mv')], run: g.querySelector('.run') }; for (const g of ws.querySelectorAll('[data-low]')) { const L = els[g.dataset.low].mv, v = g.firstChild; if (!L.includes(v)) L.push(v); }
  $('tr').innerHTML = $('trace').checked ? Object.values(M.trace).map(t => `<path class="trace" d="M${t.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L')}"/>`).join('') : '';
  look(); place(); glow();
}
function glow() { // the holes next to the selected part are a shade darker
  const n = $('near'), p = one(); if (!n) return; const f = p && !LINK[p.type] && p.type !== 'figure' && M.pos[p.id];
  n.innerHTML = f ? holes.map(({ c: [x, y, r] }) => { const k = 1.2 - Math.hypot(x - f[0], y - f[1]) / 45; return k > .05 ? `<circle cx="${x}" cy="${y}" r="${Math.min(r, 1.1)}" opacity="${(Math.min(1, k) * .45).toFixed(2)}"/>` : ''; }).join('') : '';
}
const look = () => $('w') && $('w').setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.s})`);
function place() { // put every part where it is at the current turn
  chooseActive();
  frame = pose(M, turns);
  for (const id in els) {
    const e = els[id];
    for (const g of e.mv) { const f = frame[g.dataset.f ? id + '~' + g.dataset.f : id]; if (f) g.setAttribute('transform', `translate(${f.x.toFixed(3)} ${f.y.toFixed(3)}) rotate(${deg(f.a).toFixed(3)})`); }
    if (e.run) { const p = M.by[id], a = M.by[p.a]; e.run.setAttribute('stroke-dashoffset', ((frame[a.id].a - M.th0[a.id]) * a.d / 2 % 1200).toFixed(2)); }
  }
  overlay();
  const h = $('head'); if (h && h._f) h._f();
}
/* handles: [x, y, kind, class] in board mm */
function handles(p) {
  const f = frame[p.id], b = D.board, o = []; if (!f) return o;
  const R = AU.outerR(p, b), spin = r => { const a = f.a - (M.th0[p.id] || 0) + rad(p.rot) + AU.UP; return [f.x + r * Math.cos(a), f.y + r * Math.sin(a)]; };
  if (p.type === 'gear' || p.type === 'pulley' || p.type === 'crank') o.push([f.x + R * .7071, f.y + R * .7071, 'size']);
  if (p.type === 'gear' && p.pin || p.type === 'pulley' && p.pin || p.type === 'crank') o.push([...spin(p.pin), 'pin', 'r']);
  if (p.type === 'crank' || p.type === 'pulley') o.push([...spin(R + 9), 'rot', 'r']);
  if (p.type === 'own') { o.push([f.x + R * .7071, f.y + R * .7071, 'size'], [...spin(R + 9), 'rot', 'r']); if (p.pin) o.push([...spin(p.pin), 'pin', 'r']); }
  if (p.type === 'cam') { const top = p.base + p.lift, a = f.a + AU.UP; o.push([f.x + top * Math.cos(a), f.y + top * Math.sin(a), 'lift'], [f.x - p.base * Math.cos(a), f.y - p.base * Math.sin(a), 'base'], [f.x + (top + 11) * Math.cos(a), f.y + (top + 11) * Math.sin(a), 'rot', 'r']); }
  if (p.type === 'lever') { o.push([...at(f, [p.a, 0]), 'arma']); const e = AU.pinLocal(p, 'b'); if (p.b) o.push([...at(f, e), 'armb']); }
  if (p.type === 'bar') p.hs.forEach((_, i) => o.push([...at(f, AU.pinLocal(p, 'h' + i)), 'h' + i, 'hole ' + AU.holeKind(D, p, i)]));
  if (p.type === 'ratchet') { o.push([f.x + R * .7071, f.y + R * .7071, 'size']); const g = frame[p.id + '~arm']; o.push([...at(g, [p.arm, 0]), 'arm']); }
  if (p.type === 'swing') { o.push([...at(f, [face(D, p, M).len, 0]), 'head']); if (p.b) o.push([...at(f, [-p.b, 0]), 'armb']); }
  if (BAR[p.type]) o.push([...at(f, [0, -face(D, p, M).len]), 'head']);
  if (p.type === 'figure') { const w = p.w / 2, h = w * p.stretch / 100; o.push([...at(f, [w, h]), 'fig'], [...at(f, [0, -h - 9]), 'rot', 'r']); }
  return o;
}
function overlay() {
  const ov = $('ov'); if (!ov) return; const k = 1 / view.s, coarse = matchMedia('(pointer:coarse)').matches ? 11 : 6.5; let h = '';
  for (const id in els) { const e = els[id]; e.g.classList.toggle('sel', sel.has(id)); if (e.of[0]) e.g.classList.toggle('lit', e.of.some(q => sel.has(q))); }
  const p = one();
  if (drag && drag.spots) for (const [x, y] of drag.spots) { const q = pegAt(x, y); h += `<circle class="spot" cx="${q[0]}" cy="${q[1]}" r="${Math.max(3.4, 6 * k)}" stroke-width="${2 * k}"/>`; }
  if (drag && drag.aims) for (const t of drag.aims) h += `<circle class="spot${drag.join === t ? ' on' : ''}" cx="${t.x}" cy="${t.y}" r="${Math.max(4, 7 * k)}" stroke-width="${2 * k}"/>`;
  if (tool) for (const t of targets()) h += `<g class="target" data-t="${t.id}" data-pin="${t.pin}"><circle cx="${t.x}" cy="${t.y}" r="${Math.max(t.r, 9 * k)}" stroke-width="${2 * k}"/>${tool.type === 'rod' || tool.type === 'joint' ? '' : `<text x="${t.x}" y="${t.y}" font-size="${13 * k}" text-anchor="middle" dominant-baseline="central">${by(t.id).name}</text>`}</g>`;
  else if (p && !playing && !plan) for (const [x, y, kind, c] of handles(p)) h += `<circle class="hd ${c || ''}" data-h="${kind}" cx="${x}" cy="${y}" r="${coarse * k}" stroke-width="${2 * k}"/>`;
  if (!tool && !sel.size && !playing && !plan) h += `<g data-h="board" style="cursor:nwse-resize"><circle class="hd" cx="${D.board.w}" cy="${D.board.h}" r="${coarse * k}" stroke-width="${2 * k}"/></g>`;
  const go = coach && COACH[coach.i] && COACH[coach.i].at && !drag ? COACH[coach.i].at() : null;
  if (go) h += `<circle class="goal" cx="${go[0]}" cy="${go[1]}" r="${Math.max(9, 16 * k)}" stroke-width="${4 * k}"/><circle class="goal in" cx="${go[0]}" cy="${go[1]}" r="${4 * k}"/>`;
  if (tool && tool.from) { const a = targets(true).find(t => t.id === tool.from.id && t.pin === tool.from.pin); if (a) h += `<path id="guide" data-m="M${a.x} ${a.y}L" d="M${a.x} ${a.y}" stroke-width="${3 * k}" stroke-dasharray="${8 * k} ${6 * k}"/>`; }
  ov.innerHTML = h;
}
function fit() { // the board in the room that the rail, the card and the player leave
  const r = ws.getBoundingClientRect(), b = D.board, rtl = document.documentElement.dir === 'rtl', rail = ($('lib').hidden || !roomy() && !coach ? $('rail').offsetWidth + 14 : $('rail').offsetWidth + $('lib').offsetWidth + 22) + 24, card = $('insp').offsetWidth + 38, L = rtl ? card : rail, head = $('coach').hidden ? 26 : $('coach').offsetHeight + 30, foot = $('bar').offsetHeight + 40, W = r.width - rail - card, H = r.height - head - foot;
  view.s = Math.max(.1, Math.min(W / b.w, H / b.h)); view.x = L + (W - b.w * view.s) / 2; view.y = head + (H - b.h * view.s) / 2; root.style.setProperty('--mid', L + W / 2 + 'px'); root.style.setProperty('--room', Math.max(280, W) + 'px'); look(); if (M) overlay();
}
function zoom(f, cx, cy) { const r = ws.getBoundingClientRect(); cx ??= r.width / 2; cy ??= r.height / 2; const s = clamp(view.s * f, .3, 30); f = s / view.s; view = { s, x: cx - (cx - view.x) * f, y: cy - (cy - view.y) * f }; look(); overlay(); }
const mm = e => { const r = ws.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.s, (e.clientY - r.top - view.y) / view.s]; };

/* ---------- state ---------- */
function refresh(panel = true) { M = compile(D); draw(); status(); if (panel) inspector(); else info(); guide(); }
// With automatic layers on, every finished change is followed by a tidy-up: linked parts share a layer and the stacks stay low.
function arrange(want) {
  if (!D.board.auto) return; const mine = new Set(sel), L = AU.autoLevels(D, want), moved = L.changed.filter(id => !mine.has(id)).map(id => by(id));
  if (L.changed.length || L.behind.length) refresh();
  if (L.apart.length && !want) { const [a, b] = L.apart[0].map(by); if (a.layer !== b.layer) return hint(tx('{0} ו־{1} לא יכולים להיות באותה שכבה, כי חלקים שמחוברים אליהם יושבים על אותו ציר. הזיזו אחד מהם לחור אחר.', a.name, b.name), 6000); }
  if (moved.length) hint(tx('השכבות סודרו מחדש: {0}{1}', moved.slice(0, 3).map(p => tx('{0} בשכבה {1}', p.name, p.layer)).join(', '), moved.length > 3 ? tx(' ועוד {0}', moved.length - 3) : ''), 3500);
}
function commit(want, keepLayers) {
  AU.settle(D); if (!keepLayers) arrange(want);
  const s = JSON.stringify(D); if (hist[hi] === s) return; hist.splice(hi + 1); hist.push(s); if (hist.length > 120) hist.shift(); hi = hist.length - 1; keep();
}
function keep() { try { localStorage.setItem(KEY, coach && coach.back || JSON.stringify(D)); } // on the practice board, their own design is what stays saved
  catch { }
  $('undo').disabled = hi < 1; $('redo').disabled = hi >= hist.length - 1; if (coach) return; const now = hist[hi]; if (listed === '') listed = now; if (now === listed) return; listed = now; clearTimeout(keepT); due = true; keepT = setTimeout(flush, 800);
}
/* The list of designs made here: the design with a small picture of the board, a moment after each change. */
let listed = null, keepT, due = false;
function flush() {
  clearTimeout(keepT); if (!due) return; due = false; const d = JSON.parse(hist[hi]), w = $('w')?.cloneNode(true); if (!w || !d.parts.length) return;
  for (const n of w.querySelectorAll('#ov,#near,#tr,.dots,.under')) n.remove(); w.removeAttribute('transform'); const W = d.board.w + 6, H = d.board.h + 10, k = 320 / Math.max(W, H);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(W * k)}" height="${Math.round(H * k)}" viewBox="-3 -3 ${W} ${H}"><style>.board{fill:#fbf3e4}.sh path{fill:#3b2412;fill-opacity:.1}.ed path{stroke:none}.ax{fill:#fff;stroke:#8b7355;stroke-width:.6}.nm{display:none}.knob{fill:#d9604f}</style>${new XMLSerializer().serializeToString(w)}</svg>`;
  const pic = new Image(); pic.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
  pic.decode().then(() => { const c = document.createElement('canvas'); c.width = pic.width; c.height = pic.height; c.getContext('2d').drawImage(pic, 0, 0); return c.toDataURL('image/webp', .85); }).catch(() => null).then(p => recent.put(d, p)).catch(() => { });
}
function step(n) { endPlan(false); if (hi + n < 0 || hi + n >= hist.length) return; flush(); hi += n; D = JSON.parse(hist[hi]); for (const id of [...sel]) if (!by(id)) sel.delete(id); tool = null; hint(); refresh(); keep(); }
function load(d, clean) { // clean: nothing of one's own in it yet, or it is already on the list
  endPlan(false); flush(); D = AU.normalise(d); D.id ||= crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2); listed = clean ? '' : null; sel.clear(); tool = null; turns = {}; active = null; hint(); refresh(); commit(null, true); fit(); }
/* ---------- the guide: an illustrated page, and a first automaton built step by step ---------- */
let coach = null;
const has = f => D.parts.find(f), pegAt = (x, y) => { const g = AU.grid(D.board), P = D.board.pitch; [x, y] = gridClamp(Math.round(x), Math.round(y)); return [g.ox + x * P, g.oy + y * P]; };
const COACH = [
  { add: 'gear', t: tx('גררו גלגל שיניים אל העיגול שמסומן על הלוח.'), ok: () => has(p => p.type === 'gear'), at: () => pegAt(11, 15) },
  { add: 'gear', t: tx('גררו גלגל שני אל הסימון. השיניים ישתלבו לבד.'), ok: () => M.meshes.length, at: () => { const g = has(p => p.type === 'gear'); return pegAt(g.gx + (g.teeth + 24) / 2 / D.board.k, g.gy); } },
  { add: 'hand', t: tx('הניחו ידית סיבוב על הגלגל הראשון. היא תסובב את שניהם.'), ok: () => M.drive && M.meshes.some(([a]) => M.ratio[a.id]), at: () => { const g = has(p => p.type === 'gear'); return pegAt(g.gx, g.gy); } },
  { add: 'cam', t: tx('הניחו פיקה על הגלגל השני. היא הופכת סיבוב לעלייה וירידה.'), ok: () => has(p => p.type === 'cam' && M.ratio[p.id]), at: () => { const g = D.parts.filter(p => p.type === 'gear' && !(M.drive && M.key[p.id] === M.key[M.drive.id])).pop() || has(p => p.type === 'gear'); return pegAt(g.gx, g.gy); } },
  { add: 'follower', t: tx('הניחו עוקב פיקה מעל הפיקה. הוא יישען עליה.'), ok: () => Object.keys(M.cam).length, at: () => { const c = has(p => p.type === 'cam'); return pegAt(c.gx, c.gy - 5); } },
  { add: 'figure', t: tx('גררו דמות אל ראש העוקב. היא תתחבר אליו.'), ok: () => has(p => p.type === 'figure' && p.host && M.by[p.host] && M.by[p.host].type !== 'gear'), at: () => { const f = has(p => p.type === 'follower'); return f && frame[f.id] && at(frame[f.id], [0, 9 - face(D, f, M).len]); } },
  { el: 'play', t: tx('לחצו על ההפעלה כדי לראות את זה זז. אפשר גם לגרור את הכפתור האדום של הידית.'), ok: () => coach.played },
  { el: 'cut', t: tx('מוכן! לחצו על ״הורדה ללייזר״ כדי לקבל את קובצי החיתוך.'), ok: () => coach.cut }
];
function guide() {
  const c = $('coach'); for (const n of root.querySelectorAll('.pulse')) n.classList.remove('pulse');
  c.hidden = !coach; if (!coach) return; $('first').hidden = true;
  let i = 0; while (i < COACH.length && COACH[i].ok()) i++; const s = COACH[i], back = coach.back, fresh = coach.seen !== i; coach.i = i;
  c.innerHTML = `<b>${s ? tx('שלב {0} מתוך {1}', i + 1, COACH.length) : tx('סיימתם אוטומטה ראשונה')}</b><span>${s ? s.t : tx('נסו עכשיו להחליף דמות, לשנות את צורת הפיקה או להוסיף גלגלות וגומייה.')}</span>${s ? `<button id="coachx">${tx('יציאה')}</button>` : `${back ? `<button id="coachb">${tx('חזרה אל {0}', esc(JSON.parse(back).name))}</button>` : ''}<button id="coachx" class="go">${tx('להמשיך עם זו')}</button>`}`;
  const end = restore => { coach = null; guide(); if (restore && back) { go('build'); load(JSON.parse(back)); } else { keep(); fit(); } };
  $('coachx').onclick = () => end(!!s); if ($('coachb')) $('coachb').onclick = () => end(true); // left half way: their own design comes back
  if (s && s.add && fresh && page === 'build' && !root.classList.contains('dragging')) { coach.seen = i; if (shelf !== groupOf(s.add)) openShelf(groupOf(s.add)); } // the shelf with the part to take
  if (s) { const g = s.add && groupOf(s.add), n = s.el ? $(s.el) : shelf === g ? $('lib').querySelector(`[data-add=${s.add}]`) : $('rail').querySelector(`[data-g=${g}]`); if (n) n.classList.add('pulse'); }
}
function startCoach() { const back = coach ? coach.back : D.parts.length ? JSON.stringify(D) : null; $('help').close(); pause(); go('build'); coach = { i: 0, back }; load(AU.EXAMPLES.blank[1]()); guide(); fit(); }
function picture(board, box, fn, turn = .5) { // a still of real parts, drawn by the same code as the workspace
  const d0 = D, m0 = M, d = AU.normalise({ board: { w: 200, h: 140, ...board }, cut: { labels: false } }); fn((t, o) => { const p = AU.make(d, t, o); d.parts.push(p); return p; });
  D = d; M = compile(d); const f = pose(M, turn), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = d.parts.map((p, i) => [order(p), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => partMarkup(x[2])).join('');
  for (const g of s.querySelectorAll('.part')) { for (const v of g.querySelectorAll('.mv')) { const q = f[g.dataset.id + (v.dataset.f ? '~' + v.dataset.f : '')]; if (q) v.setAttribute('transform', `translate(${q.x} ${q.y}) rotate(${deg(q.a)})`); } g.removeAttribute('data-id'); }
  D = d0; M = m0; return s.outerHTML;
}
const WHAT = { bar: tx('מוט פשוט עם חורים. כל חור יושב על ציר, מחובר לחלק אחר או חופשי. משלושה מוטות בונים מנגנון של ארבעה מוטות.'), mesh: tx('בוחרים שני גלגלי שיניים, ומקבלים הצעה לשינוי הקטן ביותר שיגרום להם להשתלב.'), ratchet: tx('מסתובב רק לכיוון אחד, שן אחרי שן, כשהזרוע שלו מתנדנדת.'), geneva: tx('מתקדם בצעדים: זז, עוצר, זז. מתאים לקרוסלה או לתמונה מתחלפת.'), yoke: tx('עולה ויורד בתנועה חלקה. הפין של גלגל הארכובה מחליק בתוך החריץ שלו.'), swing: tx('מתנדנד לאט לכיוון אחד ומהר בחזרה. מתאים לניקור או לדפיקה בפטיש.'), rack: tx('מקל עם שיניים. כשהוא עולה ויורד, גלגל השיניים שלידו מסתובב הלוך ושוב.'), gear: tx('מעביר סיבוב לגלגל שלידו והופך את הכיוון. גלגל קטן שמסובב גדול מאט.'), pulley: tx('מעבירה סיבוב למרחק בעזרת גומייה.'), crank: tx('דיסקה עם פין. מחברים אליה מוט כדי לדחוף ולמשוך.'), cam: tx('דיסקה לא עגולה שמרימה ומורידה עוקב. אפשר לצייר את התנועה.'), hand: tx('מסובבים ביד.'), motor: tx('מסובב לבד. מדדו את המנוע שלכם והזינו את המידות.'), lever: tx('מתנדנד על ציר, כמו נדנדה או כנף.'), slider: tx('נע ישר הלוך ושוב כשמוט דוחף אותו.'), follower: tx('נשען על פיקה, ועולה ויורד איתה.'), figure: tx('הקישוט שרואים. מתחברת לכל חלק שמניחים אותה עליו.'), belt: tx('מחברת שתי גלגלות. בהצלבה הכיוון מתהפך.'), rod: tx('מחבר פין של גלגל ארכובה אל מנוף או אל מוט מחליק.') };
function helpDialog() {
  const h = $('help');
  if (!h.firstChild) {
    const cards = [
      [tx('גוררים חלקים ללוח'), tx('בחרו קבוצה בפס הצדדי וגררו חלק אל הלוח. כשגוררים גלגל שיניים, נקודות לבנות מסמנות איפה הוא ישתלב. לחצו על חלק כדי לשנות אותו.'), picture({}, '28 28 142 84', A => { A('gear', { gx: 6, gy: 6, teeth: 24 }); A('gear', { gx: 12, gy: 6, teeth: 24, style: 'holes', n: 6 }); })],
      [tx('מוסיפים ידית או מנוע'), tx('הניחו ידית סיבוב על אחד הגלגלים. חלקים על אותו ציר מסתובבים יחד, כל אחד בשכבה שלו.'), picture({}, '28 28 142 84', A => { A('gear', { gx: 6, gy: 6, teeth: 24 }); A('gear', { gx: 12, gy: 6, teeth: 24, style: 'holes', n: 6 }); A('hand', { gx: 6, gy: 6, layer: 2, arm: 28, rot: -30 }); })],
      [tx('הופכים סיבוב לתנועה'), tx('פיקה מרימה עוקב, והעוקב מרים דמות. ב״מנגנונים״ יש תנועות שלמות: כנפיים, ניקור, סיבוב בצעדים ועוד.'), picture({ h: 200 }, '0 24 206 122', A => { A('cam', { gx: 9, gy: 12, base: 10, lift: 14 }); const f = A('follower', { gx: 9, gy: 7, guide: 2, head: 6 }); A('figure', { shape: 'whale', w: 52, host: f.id, lx: 0, ly: -58 }); })],
      [tx('מחברים בין חלקים'), tx('לחצו על ״גומייה״ ואז על שתי גלגלות, או על ״חיבור שיניים״ ואז על שני גלגלים. אם צריך לשנות משהו כדי שישתלבו, תקבלו הצעה.'), picture({ w: 260 }, '6 8 232 137', A => { const a = A('pulley', { gx: 4, gy: 4, d: 26 }), b = A('pulley', { gx: 14, gy: 3, d: 44, style: 'holes', n: 6 }); A('belt', { a: a.id, b: b.id }); const k = A('crank', { gx: 5, gy: 11, d: 40, pin: 13 }), l = A('lever', { gx: 17, gy: 10, a: 26, b: 26, rot: 80 }); A('rod', { a: k.id, pa: 'p', b: l.id, pb: 'a' }); })],
      [tx('מציירים חלק משלכם'), tx('לחצו על ״ציור״ וציירו צורה. חור הציר כבר נמצא בשרטוט, וגוררים אותו למקום שסביבו החלק יסתובב. עוקב שנשען על החלק יעלה וירד לפי הצורה.'), '<svg viewBox="0 0 142 84" aria-hidden="true"><path d="M38 62C22 44 34 16 60 18s22 14 40 12 22 26 4 34-50 14-66-2z" fill="#d9ae74" stroke="#93713f" stroke-width="1.5"/><g fill="none" stroke="var(--accent)" stroke-width="1.6"><path d="M48 44h20M58 34v20"/><circle cx="58" cy="44" r="6" fill="#fff"/><path d="M58 44h.01" stroke-width="3" stroke-linecap="round"/></g></svg>'],
      [tx('בודקים וחותכים'), tx('הפעילו, או סובבו את הכפתור האדום ביד. אם משהו לא יעבוד במציאות, למעלה יופיע מה לתקן. קבעו את עובי החומר ואת הקרף, ואז: ״הורדה ללייזר״.'), `<svg viewBox="0 0 142 84" aria-hidden="true"><rect x="10" y="8" width="122" height="68" rx="3" fill="#fff"/><g fill="none" stroke="#d9604f" stroke-width="1">${[0, 1, 2, 3, 4].map(i => `<rect x="${18 + i * 11}" y="15" width="8.5" height="17"/>`).join('')}<circle cx="103" cy="32" r="17"/><circle cx="103" cy="32" r="2.5"/><circle cx="26" cy="54" r="8"/><circle cx="26" cy="54" r="2"/><circle cx="46" cy="54" r="8"/><circle cx="46" cy="54" r="2"/><path d="M62 66h62l-20-12h-22z"/></g></svg>`]
    ];
    h.innerHTML = `<div class="top"><h2>${tx('מדריך קצר')}</h2><button data-close>${tx('סגירה')}</button></div><p>${tx('שישה צעדים מלוח ריק ועד קובץ ללייזר. הכי קל ללמוד תוך כדי בנייה:')}</p><div class="row"><button class="go" data-coach>${tx('בואו נבנה אוטומטה ראשונה יחד')}</button></div>
    <ol class="cards">${cards.map(([t, x, s]) => `<li>${s}<h3>${t}</h3><p>${x}</p></li>`).join('')}</ol>
    <h3>${tx('מה עושה כל חלק')}</h3><ul class="what">${Object.keys(WHAT).map(k => `<li>${ico(k)}<div><b>${SPEC[k].label}</b><p>${WHAT[k]}</p></div></li>`).join('')}</ul>
    <h3>${tx('קיצורים')}</h3><ul class="keys">${[[tx('רווח'), tx('הפעלה ועצירה')], ['Ctrl+Z', tx('ביטול')], ['Ctrl+D', tx('שכפול')], ['Delete', tx('מחיקה')], [tx('חיצים'), tx('הזזה בחור אחד')], [tx('Shift + לחיצה'), tx('בחירת כמה חלקים')], [tx('Alt + גרירה'), tx('הוצאת חלק אחד מהציר')], [tx('גלגלת העכבר'), tx('הגדלה והקטנה')], [tx('גרירת הרקע'), tx('הזזת התצוגה')]].map(([k, x]) => `<li><kbd>${k}</kbd>${x}</li>`).join('')}</ul>`;
  }
  if (!h.open) h.showModal(); h.scrollTop = 0;
}
$('help').addEventListener('click', e => { if (e.target === $('help') || e.target.closest('[data-close]')) $('help').close(); else if (e.target.closest('[data-coach]')) startCoach(); });
$('guide-btn').onclick = () => { $('more').open = false; helpDialog(); };
let hintT; const hint = (t, ms, act, fn) => { clearTimeout(hintT); $('hint').hidden = !t; $('hint').textContent = t || ''; if (t && act) { const n = document.createElement('button'); n.textContent = act; n.onclick = () => { hint(); fn(); }; $('hint').append(n); } if (ms) hintT = setTimeout(() => hint(), ms); };
function status() {
  const bad = M.iss.filter(i => i.lvl === 'err').length, note = M.iss.length - bad, s = $('status'); s.className = bad ? 'bad' : ''; s.innerHTML = (bad ? (bad === 1 ? tx('דבר אחד לתיקון') : tx('{0} דברים לתיקון', bad)) : note ? (note === 1 ? tx('הערה אחת') : tx('{0} הערות', note)) : tx('מוכן לחיתוך')) + (bad || note ? '' : ui('check')); s.setAttribute('aria-expanded', !$('issues').hidden);
  $('issues').innerHTML = M.iss.length ? M.iss.map((x, i) => `<div><button data-i="${i}">${esc(x.msg)}</button>${x.fix ? `<button class="go" data-fix="${i}">${tx('לחבר')}</button>` : ''}</div>`).join('') : `<button>${tx('הכול מתאים ומסתובב חופשי.')}</button>`;
  $('name').value = D.name; $('dname').textContent = D.name; for (const [n, v] of [['qthick', D.board.thick], ['qkerf', D.cut.kerf]]) if (document.activeElement !== $(n)) $(n).value = v; $('list').querySelector('em').textContent = D.parts.filter(p => p.type !== 'mesh' && p.type !== 'joint').length; if ($('list').open) partList();
}
function select(...ids) { holeMenu(); sel = new Set(ids); if (ids.length === 1) setActive(M.driveOf(ids[0])); overlay(); glow(); inspector(); if ($('list').open) partList(); }
function remove() { if (!sel.size) return; D.parts = D.parts.filter(p => !sel.has(p.id) && !(p.type === 'figure' && sel.has(p.host) && p.host)); AU.prune(D); sel.clear(); refresh(); commit(); }
function duplicate() {
  for (const p of D.parts) if (p.type === 'geneva' && (sel.has(p.id) || sel.has(p.drv))) sel.add(p.id).add(p.drv);
  const src = [...sel].map(by).filter(p => p && !LINK[p.type]), map = {}, out = [], g = AU.grid(D.board);
  for (const p of src) { const { id, name, ...rest } = JSON.parse(JSON.stringify(p)), n = AU.make(D, p.type, rest); map[id] = n.id; if (n.gx != null) { n.gx = Math.min(n.gx + 3, g.cols - 1); n.gy = Math.min(n.gy + 3, g.rows - 1); } else { n.lx += 12; n.ly += 12; } D.parts.push(n); out.push(n); }
  for (const id of sel) { const p = by(id); if (p && LINK[p.type] && map[p.a] && map[p.b]) { const { id: _, name, ...rest } = p; const n = AU.make(D, p.type, { ...rest, a: map[p.a], b: map[p.b] }); D.parts.push(n); out.push(n); } }
  for (const l of D.parts.filter(l => l.type === 'joint' && map[l.a] && map[l.b])) D.parts.push(AU.make(D, 'joint', { a: map[l.a], pa: l.pa, b: map[l.b], pb: l.pb }));
  for (const n of out) if (n.drv) n.drv = map[n.drv];
  for (const n of out) if (n.host && map[n.host]) { n.host = map[n.host]; n.lx -= 12; n.ly -= 12; }
  if (out.length) { sel = new Set(out.map(p => p.id)); refresh(); commit(); }
}

/* ---------- linking with rods and bands ---------- */
function targets(all) {
  const o = [];
  for (const p of D.parts) {
    if (tool.type !== 'rod' && tool.type !== 'joint') { if (p.type === (tool.type === 'mesh' ? 'gear' : 'pulley') && (all || p.id !== tool.from?.id)) { const x = M.pos[p.id][0], y = M.pos[p.id][1], n = o.filter(t => t.x0 === x && t.y === y).length, r = Math.min(15 / view.s, tool.type === 'mesh' ? 99 : p.d / 2); o.push({ id: p.id, pin: 'p', x0: x, x: x + n * r * 2.3, y, r }); } }
    else if (all || p.id !== tool.from?.id) for (const pin of AU.pinsOf(p)) { const [x, y] = at(frame[p.type === 'ratchet' ? p.id + '~arm' : p.id], AU.pinLocal(p, pin, M.th0[p.id])); o.push({ id: p.id, pin, x, y, r: 5 }); }
  }
  return o;
}
/* The hand: every drag moves the view, over parts too. */
let grab = false;
function setGrab(on) {
  if (on === grab) return; if (on) { if (tool) stopTool(); endPlan(false); } grab = on; ws.classList.toggle('grab', on); library(); if (coach) guide(); hint(on ? tx('גררו כדי להזיז את התצוגה. H או Esc מחזירים לבחירה.') : '', 3000);
}
function startTool(type) {
  setGrab(false);
  tool = { type }; sel.clear(); inspector(); library(); const n = new Set(targets().map(t => t.id)).size;
  if (n < 2) { tool = null; library(); overlay(); return hint(type === 'mesh' ? tx('צריך שני גלגלי שיניים כדי לחבר ביניהם. גררו עוד אחד ללוח.') : type === 'belt' ? tx('גומייה צריכה שתי גלגלות. הוסיפו קודם גלגלות.') : tx('מוט חיבור צריך שני פינים. הוסיפו גלגל ארכובה, ואז מנוף או מוט מחליק.'), 4500); }
  pause(); hint(type === 'mesh' ? tx('לחצו על הגלגל הראשון') : type === 'belt' ? tx('לחצו על הגלגלת הראשונה') : tx('לחצו על הפין הראשון')); overlay();
}
function stopTool() { tool = null; hint(); library(); overlay(); }
function link(id, pin) {
  if (!tool.from) { tool.from = { id, pin }; hint(tool.type === 'mesh' ? tx('עכשיו לחצו על הגלגל שישתלב איתו. לא חשוב אם הוא במקום המדויק') : tool.type === 'belt' ? tx('עכשיו לחצו על הגלגלת השנייה') : tx('עכשיו לחצו על הפין שאליו מחברים')); return overlay(); }
  if (tool.from.id === id) return;
  const { from, type } = tool, a = by(from.id), b = by(id);
  if (type === 'joint') { stopTool(); AU.setHole(D, a, +from.pin.slice(1), 'joined', { id, pin }, frame); sel = new Set([a.id]); refresh(); return commit(); }
  if (type === 'rod' && (a.type === 'bar' || b.type === 'bar')) { // between bars a rod is one more bar
    const n = AU.make(D, 'bar', { hs: [0, 40], ax: -1, gx: 0, gy: 0 }); D.parts.push(n); stopTool(); const seen = { ...frame, [n.id]: { ...AU.spotOf(M, frame, a.id, from.pin), a: 0 } }; [seen[n.id].x, seen[n.id].y] = AU.spotOf(M, frame, a.id, from.pin);
    AU.setHole(D, n, 0, 'joined', { id: a.id, pin: from.pin }, seen); M = compile(D); seen[n.id] = pose(M, turns)[n.id]; AU.setHole(D, n, 1, 'joined', { id, pin }, seen); sel = new Set([n.id]); refresh(); return commit();
  }
  if (type === 'mesh') { stopTool(); return openPlan(a.id, b.id); }
  if (!D.board.auto && a.layer !== b.layer) { // bring the second part to the first one's layer when its axle is free there
    const free = (p, l) => !D.parts.some(q => q !== p && q.layer === l && q.gx === p.gx && q.gy === p.gy), held = p => D.parts.some(q => LINK[q.type] && (q.a === p.id || q.b === p.id));
    if (free(b, a.layer) && !held(b)) b.layer = a.layer; else if (free(a, b.layer) && !held(a)) a.layer = b.layer;
  }
  const n = AU.make(D, type, type === 'rod' ? { a: a.id, pa: from.pin, b: b.id, pb: pin } : { a: a.id, b: b.id });
  D.parts.push(n); stopTool(); sel = new Set([n.id]); arrange();
  const lv = type === 'rod' && [b, a].find(p => p.type === 'lever' && !D.parts.some(q => q !== n && q.type === 'rod' && (q.a === p.id || q.b === p.id))), stuck = () => compile(D).iss.some(i => i.lvl === 'err' && i.ids.includes(lv.id));
  if (lv && stuck()) { const r0 = lv.rot; let fixed = false; for (let i = 1; i <= 12 && !fixed; i++) for (const s of [1, -1]) { lv.rot = (r0 + s * i * 15 + 360) % 360; if (!stuck()) { fixed = true; break; } } if (fixed) hint(tx('סובבנו את המנוף כדי שהמוט יוכל להשלים סיבוב מלא.'), 3500); else lv.rot = r0; }
  refresh(); commit();
}

/* ---------- connecting gears: try the smallest change on the board, say what it is, let the person choose ---------- */
let plan = null;
function openPlan(a, b) {
  endPlan(false); pause(); const base = JSON.stringify(D); if (D.board.auto && by(a).layer !== by(b).layer) { AU.autoLevels(D, [[a, b]]); refresh(false); }
  const P = AU.meshPlans(D, a, b), A = by(a), B = by(b);
  if (!P.length) { const ok = M.meshes.some(([x, y]) => x.id === a && y.id === b || x.id === b && y.id === a); if (ok && !D.parts.some(l => l.type === 'mesh' && [a, b].includes(l.a) && [a, b].includes(l.b))) { addAt('mesh', { a, b }); refresh(); commit(); } if (!ok) D = JSON.parse(base), refresh(); return hint(ok ? tx('{0} ו־{1} משתלבים.', A.name, B.name) : tx('אין דרך לחבר אותם בגודל הלוח הזה. נסו לקרב אותם.'), 4000); }
  plan = { base, P, i: 0, a: A.name, b: B.name, ids: [a, b] }; showPlan();
}
function showPlan() {
  const { P, i, a, b } = plan, p = P[i], c = $('plan'); D = JSON.parse(JSON.stringify(p.d)); sel = new Set(p.changed); refresh(false);
  const v = Math.abs(p.speed), sp = Math.abs(v - 1) < .005 ? tx('באותה מהירות כמו {0}', a) : v > 1 ? tx('מהר פי {0} מ־{1}', v.toFixed(2), a) : tx('לאט פי {0} מ־{1}', (1 / v).toFixed(2), a);
  c.innerHTML = `<h2>${tx('כדי ש־{0} ו־{1} ישתלבו צריך שינוי קטן', a, b)}</h2><p>${tx('בחרו מה לשנות. התוצאה מוצגת על הלוח.')}</p>
  <div role="radiogroup" aria-label="${tx('אפשרויות חיבור')}">${P.map((q, j) => `<button role="radio" aria-checked="${j === i}" data-j="${j}"><b>${esc(q.text)}</b>${q.note ? `<span>${tx('וגם {0}', esc(q.note))}</span>` : ''}${j === 0 && P.length > 1 ? tx('<span class="near">הכי קרוב למה שתכננתם</span>') : ''}</button>`).join('')}</div>
  <p>${tx('{0} יסתובב {1}, {2}.', b, sp, p.speed > 0 ? tx('באותו כיוון') : tx('בכיוון ההפוך'))}</p>${p.left.length ? `<p class="bad">${tx('שימו לב, יישאר לתקן: {0}{1}', esc(p.left[0]), p.left.length > 1 ? tx(' ועוד {0}.', p.left.length - 1) : '')}</p>` : ''}
  <div class="row"><button class="go" data-ok>${tx('לבצע את השינוי')}</button><button data-no>${tx('ביטול##cancel')}</button></div>`;
  c.hidden = false; const m = plan.ids.map(id => M.pos[id][1]), y = (m[0] + m[1]) / 2 * view.s + view.y; c.className = y > $('stage').clientHeight * .45 ? 'high' : '';
}
function endPlan(ok) { if (!plan) return; const q = plan; plan = null; $('plan').hidden = true; if (!ok) { D = JSON.parse(q.base); sel.clear(); } refresh(); if (ok) { commit(); hint(tx('הגלגלים מחוברים. ״ביטול״ למעלה מחזיר למצב הקודם.'), 3000); } }
$('plan').addEventListener('click', e => { const n = e.target.closest('button'); if (!n || !plan) return; if (n.dataset.j) { plan.i = +n.dataset.j; showPlan(); $('plan').querySelector('[aria-checked=true]').focus(); } else endPlan('ok' in n.dataset); });
addEventListener('pointerdown', e => { if (plan && !$('plan').contains(e.target) && !$('stage').contains(e.target)) endPlan(false); }, true);

/* ---------- pointer work ---------- */
const ptr = new Map(); let drag = null, pinch = null;
const gridClamp = (x, y) => { const g = AU.grid(D.board); return [clamp(x, 0, g.cols - 1), clamp(y, 0, g.rows - 1)]; };
function toGrid(x, y, p, skip) { // board mm to peg position, snapping to pegs or to an exact gear mesh
  const g = M.g, P = D.board.pitch; let gx = (x - g.ox) / P, gy = (y - g.oy) / P;
  if (p && p.type === 'bar' && p.ax < 0) { const pegs = $('snap').checked && [...skip].map(by).some(q => q.gx != null && !(q.type === 'bar' && q.ax < 0)), n = v => pegs ? Math.round(v) : v; return [drag.gx + n(gx - drag.gx), drag.gy + n(gy - drag.gy)]; } // on no axle: anywhere, unless something that moves with it is
  if ($('snap').checked) { // a peg where the gear meshes pulls a little harder than the others
    let best = null; for (const s of drag && drag.spots || []) { const e = Math.hypot(s[0] - gx, s[1] - gy); if (e < 1.35 && (!best || e < best.e)) best = { e, s }; }
    return best ? [best.s[0], best.s[1]] : gridClamp(Math.round(gx), Math.round(gy));
  }
  if (p && p.type === 'gear') { let best = null; for (const q of D.parts) if (q.type === 'gear' && q.layer === p.layer && !skip.has(q.id)) { const S = (p.teeth + q.teeth) / 2 / D.board.k, dx = gx - q.gx, dy = gy - q.gy, L = Math.hypot(dx, dy), e = Math.abs(L - S); if (L && e < .5 && (!best || e < best.e)) best = { e, x: q.gx + dx / L * S, y: q.gy + dy / L * S }; } if (best) return gridClamp(best.x, best.y); }
  return gridClamp(Math.round(gx * 20) / 20, Math.round(gy * 20) / 20);
}
function beginMove(p, e, fresh) {
  const [x, y] = mm(e);
  if (p.type === 'figure') { const f = frame[p.id] || { x, y, a: 0 }; drag = { kind: 'fig', p, dx: fresh ? 0 : f.x - x, dy: fresh ? 0 : f.y - y, a: f.a, fresh }; return; }
  if (LINK[p.type]) { drag = { kind: 'none' }; return; }
  const ids = new Set(sel.has(p.id) ? sel : [p.id]);
  if (!e.altKey && !fresh && ROT[p.type]) for (const id of [...ids]) { const a = by(id); if (a && ROT[a.type]) for (const q of D.parts) if (ROT[q.type] && q.gx === a.gx && q.gy === a.gy) ids.add(q.id); }
  const mates = id => { ids.add(id); const a = by(id); if (!e.altKey) for (const q of D.parts) if (ROT[q.type] && q.gx === a.gx && q.gy === a.gy) ids.add(q.id); };
  if (!e.altKey) for (const id of [...ids]) { const S = AU.linkedTo(D, id); if (S.size > 1) for (const i of S) { ids.add(i); const a = by(i); if (a.type !== 'bar' || a.ax >= 0) for (const q of D.parts) if (ROT[q.type] && q.gx === a.gx && q.gy === a.gy) ids.add(q.id); } } // a linkage moves as a whole, with what turns it
  for (const id of [...ids]) { const a = by(id); if (a && a.type === 'geneva') mates(a.drv); } // the pair moves together; dragging the driver alone resizes both
  drag = { kind: 'move', p, ids, start: [...ids].map(by).filter(q => q && q.gx != null).map(q => [q, q.gx, q.gy]), dx: fresh ? 0 : M.pos[p.id][0] - x, dy: fresh ? 0 : M.pos[p.id][1] - y, gx: p.gx, gy: p.gy, fresh };
  if ('off' in p) drag.from = { id: M.from[p.id] };
  const g = p.type === 'gear' ? p : [...ids].map(by).filter(q => q.type === 'gear').length === 1 ? [...ids].map(by).find(q => q.type === 'gear') : null; if (g) drag.spots = AU.meshSpots(D, g, ids, D.board.auto);
}
function within(e) { // the gaps between a gear's spokes still belong to the gear
  const [x, y] = mm(e); let best = null; for (const p of D.parts) if (AU.DISC[p.type] && p.type !== 'hand' && Math.hypot(M.pos[p.id][0] - x, M.pos[p.id][1] - y) < AU.outerR(p, D.board) * .92 && (!best || p.layer > best.layer)) best = p; return best && best.id;
}
function under(e, skip) { for (const n of document.elementsFromPoint(e.clientX, e.clientY)) { const g = n.closest && n.closest('.part'); if (g && ws.contains(g)) { const p = by(g.dataset.id); if (p && p.id !== skip && !['figure', 'belt', 'motor', 'mesh'].includes(p.type)) return p; } } return null; }
function movePtr(e) {
  const [x, y] = mm(e), k = drag;
  if (k.kind === 'pan') { view.x = k.vx + e.clientX - k.x; view.y = k.vy + e.clientY - k.y; look(); return; }
  if (k.kind === 'move') {
    const [gx, gy] = toGrid(x + k.dx, y + k.dy, k.p, k.ids); if (gx === k.p.gx && gy === k.p.gy && !k.first) return; k.first = false;
    const G = AU.grid(D.board); let ax = gx - k.gx, ay = gy - k.gy;
    for (const [, sx, sy] of k.start) { ax = clamp(ax, -sx, G.cols - 1 - sx); ay = clamp(ay, -sy, G.rows - 1 - sy); }
    for (const [q, sx, sy] of k.start) { q.gx = Math.round((sx + ax) * 1e4) / 1e4; q.gy = Math.round((sy + ay) * 1e4) / 1e4; }
    if (k.p.type !== 'motor' && !k.block && (k.fresh || D.parts.some(q => !k.ids.has(q.id) && ROT[q.type] && ROT[k.p.type] && q.layer === k.p.layer && q.gx === k.p.gx && q.gy === k.p.gy))) { k.p.layer = AU.autoLayer(D, k.p); if (k.p.type === 'gear') k.spots = AU.meshSpots(D, k.p, k.ids, D.board.auto); }
    k.moved = true; refresh(false); return;
  }
  if (k.kind === 'fig') { const p = k.p; p.host = null; p.lx = x + k.dx; p.ly = y + k.dy; p.rot = deg(k.a); k.moved = true; refresh(false); return; }
  if (k.kind === 'knob') { const c = M.pos[k.p.id], a = Math.atan2(y - c[1], x - c[0]); let d = a - k.a; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); k.a = a; if (!M.jam) { const q = M.driveOf(k.p.id); setActive(q); turns[q] = (turns[q] || 0) + d / (M.ratio[k.p.id] || 1); syncTurn(); place(); } return; }
  if (k.kind === 'handle' && k.p?.type === 'bar') { if (!k.moved && Math.hypot(e.clientX - k.x, e.clientY - k.y) < 4) return; pullBar(k, x, y, e); return; }
  if (k.kind === 'handle') { resize(k.p, k.h, x, y, e); k.moved = true; refresh(false); fields(); }
}
const near = (v, s) => Math.round(v / s) * s;
function pullBar(k, x, y, e) { // a hole is dragged: it catches on a hole or a pin nearby, or on a peg if it holds an axle
  const p = k.p, i = +k.h.slice(1), kind = AU.holeKind(D, p, i), V = k.seen ||= { ...frame }; if (!k.moved) { holeMenu(); k.aims = kind === 'free' ? pins(p.id) : []; }
  k.moved = true; k.join = k.aims.map(t => [Math.hypot(t.x - x, t.y - y), t]).filter(q => q[0] < Math.min(9, 16 / view.s)).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
  const g = M.g, P = D.board.pitch, X = k.join ? [k.join.x, k.join.y] : kind === 'axle' ? gridClamp(Math.round((x - g.ox) / P), Math.round((y - g.oy) / P)).map((v, j) => (j ? g.oy : g.ox) + v * P) : [x, y];
  AU.pullHole(D, V, p, i, X, k.join || kind === 'axle' ? 2 : !$('snap').checked || e.altKey ? 1 : 0); AU.settle(D, V); refresh(false); k.seen = { ...frame }; fields();
}
const pins = skip => D.parts.filter(p => p.id !== skip && (els[p.id] || p.type === 'bar')).flatMap(p => AU.pinsOf(p).map(pin => { const [x, y] = AU.spotOf(M, frame, p.id, pin); return { id: p.id, pin, x, y, r: 5 }; }));
function resize(p, h, x, y, e) {
  const b = D.board;
  if (h === 'board') { const P = $('snap').checked ? b.pitch : 1; b.w = clamp(near(x, P), 60, 2000); b.h = clamp(near(y, P), 60, 2000); return; }
  const f = frame[p.id], dx = x - f.x, dy = y - f.y, r = Math.hypot(dx, dy), R = AU.RANGE[p.type], fine = !$('snap').checked || e.altKey, turn = M.ratio[p.id] ? f.a - M.th0[p.id] : 0;
  const lim = (k, v) => p[k] = clamp(v, ...R[k]), ang = a => { const q = near(deg(a), fine ? 1 : 15); return ((q % 360) + 360) % 360; };
  if (h === 'size') { if (p.type === 'gear') { const z = 2 * (r / AU.modul(b) - 1); lim('teeth', fine ? Math.round(z) : near(z, b.k)); if (p.teeth < 12) p.teeth = 12; } else if (p.type === 'own') lim('scale', near(r / p.r * 100, fine ? 1 : 5)); else if (p.type === 'pulley') lim('d', near(2 * (r - p.lip), 1)); else if (p.type === 'ratchet') { lim('d', near(2 * r, 1)); p.arm = Math.max(p.arm, Math.ceil(p.d / 2 + AU.looseR(b) + 2 * AU.pinR(b) + 6)); } else { lim('d', near(2 * r, 1)); p.pin = Math.min(p.pin, Math.max(5, Math.floor(p.d / 2 - AU.pinR(b) - 2))); } }
  if (h === 'pin') { p.pin = clamp(near(r, 1), Math.ceil(AU.looseR(b) + AU.pinR(b) + 1), 200); if (p.type === 'crank' && p.pin + AU.pinR(b) + 2 > p.d / 2) p.d = Math.ceil(2 * (p.pin + AU.pinR(b) + 2)); }
  if (h === 'lift') lim('lift', near(r - p.base, 1)); if (h === 'base') lim('base', near(r, 1));
  if (h === 'rot') p.rot = p.type === 'figure' ? ang(Math.atan2(dy, dx) - AU.UP - (f.a - rad(p.rot))) : ang(Math.atan2(dy, dx) - AU.UP - turn);
  if (h === 'arm') { lim('arm', near(r, 1)); if (!M.into[p.id]) p.rot = ang(Math.atan2(dy, dx)); }
  if (h === 'head' && p.type === 'swing') { const c = M.crank[p.id]; lim('head', near(r - (c ? c.D + c.a : 42) - AU.pinR(b), 1)); return; }
  if (h === 'armb' && p.type === 'swing') { lim('b', near(r, 1)); return; }
  if (h === 'arma') { lim('a', near(r, fine ? 1 : 2)); if (!M.order.some(o => o.t === p)) p.rot = ang(Math.atan2(dy, dx)); }
  if (h === 'armb') { lim('b', near(r, fine ? 1 : 2)); p.bend = clamp(ang(Math.atan2(dy, dx) - f.a), 20, 340); }
  if (h === 'head') { const v = AU.dirV(p); lim('head', near((x - M.pos[p.id][0]) * v[0] + (y - M.pos[p.id][1]) * v[1] - (f.q - M.range[p.id][0]) - p.guide * b.pitch, 1)); }
  if (h === 'fig') lim('w', near(2 * Math.abs(dx * Math.cos(f.a) + dy * Math.sin(f.a)), 1));
}
ws.addEventListener('pointerdown', e => {
  if (e.button > 2) return; ws.style.outline = 'none'; ws.focus({ preventScroll: true }); ptr.set(e.pointerId, e); ws.setPointerCapture(e.pointerId);
  if (ptr.size === 2) { const [a, b] = [...ptr.values()]; if (drag && drag.moved) commit(); drag = null; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }; return; }
  if (plan || grab || e.button) { drag = { kind: 'pan', x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, only: grab || e.button > 0 }; return; } // the hand, and the other mouse buttons, only move the view
  const t = e.target, on = (t.closest('.part') || { dataset: {} }).dataset.id || (t.closest('[data-h],[data-knob]') ? null : within(e)), tg = t.closest('.target'); if (tg) return link(tg.dataset.t, tg.dataset.pin);
  const h = t.closest('[data-h]'), kn = t.closest('[data-knob]'), g = by(on);
  if (tool && tool.type !== 'rod' && tool.type !== 'joint' && g) { const c = targets().find(q => q.id === g.id); if (c) return link(c.id, c.pin); }
  if (h && !tool) { drag = { kind: 'handle', h: h.dataset.h, p: one(), x: e.clientX, y: e.clientY }; return; }
  if (kn && !tool) { const p = by(kn.dataset.knob), c = M.pos[p.id], [x, y] = mm(e); pause(); drag = { kind: 'knob', p, a: Math.atan2(y - c[1], x - c[0]) }; if (M.jam) hint(tx('המנגנון נעול. הפתרון ברשימת התיקונים.'), 3500); return; }
  if (g && !tool && e.button === 0) {
    const p = g;
    if (e.shiftKey) { sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); overlay(); inspector(); drag = { kind: 'none' }; return; }
    if (!sel.has(p.id)) select(p.id); drag = { kind: 'wait', p, x: e.clientX, y: e.clientY, e }; return;
  }
  drag = { kind: 'pan', x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, empty: true };
});
ws.addEventListener('pointermove', e => {
  const gl = $('guide'); if (gl) gl.setAttribute('d', gl.dataset.m + mm(e).join(' '));
  if (!ptr.has(e.pointerId)) return; const old = ptr.get(e.pointerId); ptr.set(e.pointerId, e);
  if (pinch && ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), r = ws.getBoundingClientRect(); view.x += (e.clientX - old.clientX) / 2; view.y += (e.clientY - old.clientY) / 2; zoom(d / pinch.d, (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top); pinch.d = d; return; }
  if (!drag) return;
  if (drag.kind === 'wait') { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return; pause(); beginMove(drag.p, drag.e); }
  movePtr(e);
});
function up(e) {
  if (!ptr.delete(e.pointerId)) return; if (pinch) { if (!ptr.size) pinch = null; return; }
  const k = drag; drag = null; if (!k) return; if (k.kind === 'knob' && coach) { coach.played = 1; guide(); }
  if (k.kind === 'pan' && !k.only && Math.hypot(e.clientX - k.x, e.clientY - k.y) < 4) { if (tool) stopTool(); else if (sel.size) select(); }
  drop(k, e);
}
const meshedBefore = () => hist[hi] ? compile(JSON.parse(hist[hi]), true).meshes.map(([a, b]) => [a.id, b.id]) : [];
function reconnect(id, pairs) { // a gear that changed size no longer meets the gear it was working with
  const q = pairs.find(x => x.includes(id) && x.every(by) && !M.meshes.some(([a, b]) => x.includes(a.id) && x.includes(b.id))); if (!q) return; const o = q.find(x => x !== id);
  hint(tx('{0} ו־{1} כבר לא משתלבים', by(id).name, by(o).name), 8000, tx('לחבר אותם'), () => openPlan(id, o));
}
function drop(k, e) {
  if (k.kind === 'fig' && k.moved) { const p = k.p, h = under(e, p.id); if (h) { const f = frame[h.id], dx = p.lx - f.x, dy = p.ly - f.y, c = Math.cos(f.a), s = Math.sin(f.a); p.host = h.id; p.lx = dx * c + dy * s; p.ly = -dx * s + dy * c; if (ROT[h.type] && Math.hypot(p.lx, p.ly) < 7) p.lx = p.ly = 0; p.rot -= deg(f.a); hint(tx('מחובר אל {0} ויזוז יחד איתו.', title(h)), 2600); } }
  let want = null;
  if (k.kind === 'move' && k.moved && D.board.auto) { // let go on a white dot, or beside a crank or cam: the layers follow
    const g = (k.spots || []).length && [...k.ids].map(by).find(q => q && q.type === 'gear' && k.spots.some(([x, y]) => x === q.gx && y === q.gy)); if (g) want = [[g.id, k.spots.find(([x, y]) => x === g.gx && y === g.gy)[2]]];
    M = compile(D); for (const p of D.parts) if ((BAR[p.type] && p.type !== 'slider' || p.type === 'swing') && !p.off && !M.crank[p.id] && !M.cam[p.id] && !M.rack[p.id]) { const was = p.layer; p.layer = AU.autoLayer(D, p); const t = compile(D); if (!t.crank[p.id] && !t.cam[p.id] && !t.rack[p.id]) p.layer = was; }
  }
  if (k.kind === 'handle' && k.p?.type === 'bar') { if (!k.moved) return holeMenu(k.p, +k.h.slice(1)); if (k.join) { AU.setHole(D, k.p, +k.h.slice(1), 'joined', k.join, frame); hint(tx('מחובר אל {0} ויזוז יחד איתו.', title(by(k.join.id))), 2600); } }
  const was = k.kind === 'handle' && k.moved && k.p?.type === 'gear' ? meshedBefore() : null;
  if (k.moved) { refresh(); commit(want); if (was) reconnect(k.p.id, was); }
  if (k.kind === 'move' && k.moved && k.from) { const p = k.p, f = M.from[p.id]; if (f && f !== k.from.id) hint(tx('{0} מונע עכשיו על ידי {1}', p.name, by(f).name), 6000, tx('לנתק'), () => { const q = by(p.id); if (!q) return; q.off = true; refresh(); commit(); }); }
  if (k.kind === 'move' && k.moved) { // two gears that almost touch were probably meant to mesh, whatever layer they ended up on
    const Mo = AU.modul(D.board); let near = null; for (const id of k.ids) { const g = by(id); if (g && g.type === 'gear') for (const q of D.parts) if (q.type === 'gear' && !k.ids.has(q.id)) { const e = Math.abs(Math.hypot(M.pos[q.id][0] - M.pos[id][0], M.pos[q.id][1] - M.pos[id][1]) - Mo * (g.teeth + q.teeth) / 2); if (e > .1 * Mo && e < 1.9 * Mo && (!near || e < near.e)) near = { e, ids: [q.id, id] }; } }
    if (near) hint(tx('{0} ו־{1} עוד לא משתלבים', by(near.ids[0]).name, by(near.ids[1]).name), 7000, tx('לחבר אותם'), () => openPlan(...near.ids)); }
}
ws.addEventListener('contextmenu', e => e.preventDefault()); ws.addEventListener('pointerup', up); ws.addEventListener('pointercancel', up);
ws.addEventListener('wheel', e => { e.preventDefault(); const r = ws.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });

/* ---------- the holes of a bar: on an axle, joined, or free ---------- */
const HOLE = { axle: [tx('על ציר'), tx('החור יושב על יתד בלוח, והמוט מסתובב סביבו')], joined: [tx('מחובר'), tx('החור מחובר בפין לחור של חלק אחר')], free: [tx('חופשי'), tx('החור לא מחובר לכלום')] };
const holeSeg = (p, i, id) => { const now = AU.holeKind(D, p, i); return `<div class="au-seg" role="group" aria-label="${tx('חור {0}', i + 1)}">${Object.entries(HOLE).map(([k, [t, w]]) => `<button id="${id}-${i}-${k}" data-hole="${i}" data-kind="${k}" aria-pressed="${now === k}" title="${w}"><i class="${k}"></i>${t}</button>`).join('')}</div>`; };
function holeMenu(p, i) { // beside the hole that was clicked
  const el = $('hole'); if (!p) { el.hidden = true; return; } const [x, y] = AU.spotOf(M, frame, p.id, 'h' + i), W = $('stage').clientWidth;
  el.innerHTML = `<div class="top"><b>${tx('חור {0}', i + 1)}</b>${p.hs.length > 2 ? `<button class="ic" data-drop="${i}" aria-label="${tx('להוריד את החור')}" title="${tx('להוריד את החור')}">${ui('bin')}</button>` : ''}</div>${holeSeg(p, i, 'hm')}`; el.hidden = false;
  const w = el.offsetWidth / 2 + 8, sy = y * view.s + view.y; el.style.left = clamp(x * view.s + view.x, w, W - w) + 'px'; el.style.top = (sy > el.offsetHeight + 90 ? sy - el.offsetHeight - 18 : sy + 18) + 'px';
}
function holeClick(e) {
  const n = e.target.closest('[data-kind],[data-drop],[data-more]'), p = one(); if (!n || !p) return false; holeMenu(); const d = n.dataset; pause();
  if ('more' in d) { if (AU.addHole(D, p) < 0) return hint(tx('עד שמונה חורים במוט אחד.'), 3000), true; }
  else if (d.drop) AU.dropHole(D, p, +d.drop, frame);
  else if (d.kind === 'joined') { if (AU.holeKind(D, p, +d.hole) === 'joined') return true; tool = { type: 'joint', from: { id: p.id, pin: 'h' + d.hole } }; if (!targets().length) { tool = null; hint(tx('אין עוד חור או פין לחבר אליו. הוסיפו קודם עוד מוט או גלגל ארכובה.'), 4500); return true; } hint(tx('עכשיו לחצו על החור או על הפין שאליו מחברים')); overlay(); return true; }
  else AU.setHole(D, p, +d.hole, d.kind, null, frame);
  refresh(); commit(); return true;
}
$('hole').addEventListener('click', holeClick);
addEventListener('pointerdown', e => { if (!$('hole').contains(e.target)) holeMenu(); }, true);

/* ---------- the rail, and the shelf of parts beside it ---------- */
const GROUPS = {
  wheels: [tx('גלגלים'), 'wheels', ['gear', 'pulley', 'crank', 'cam', 'ratchet', 'geneva']], drive: [tx('הנעה'), 'hand', ['hand', 'motor']], links: [tx('חיבורים'), 'rod', ['mesh', 'belt', 'rod']],
  arms: [tx('זרועות'), 'bar', ['bar', 'lever', 'swing', 'slider', 'follower', 'yoke', 'rack']], figures: [tx('דמויות'), 'figure', ['figure', ...Object.keys(FIG)]], ready: [tx('מנגנונים'), 'ready', [...new Set(['four', 'level', 'piston', ...Object.keys(AU.BLOCKS)])]]
};
const groupOf = t => Object.keys(GROUPS).find(k => GROUPS[k][2].includes(t));
const roomy = () => root.clientWidth >= 1140; // there the shelf stays open beside the board; elsewhere it lies over it until something is taken
let shelf = 'wheels'; const thumbs = {};
function thumb(t) { // a whole mechanism, drawn by the real thing
  if (thumbs[t]) return thumbs[t]; const [l, u, q, w] = AU.BLOCKS[t][2];
  return thumbs[t] = picture({ w: 340, h: 340 }, `${100 + l * 10} ${170 + u * 10} ${(q - l) * 10} ${Math.min(w - u, 20) * 10}`, A => AU.BLOCKS[t][1](A, 9, 16), 0);
}
const figPic = k => `<svg viewBox="0 0 100 100" aria-hidden="true"><path fill="${calm(FIG[k].col)}" d="${AU.shapeD(AU.figureShape({ shape: k, w: 94, stretch: 100 }).outer)}" transform="translate(50 50)"/></svg>`;
function library() {
  $('rail').innerHTML = Object.entries(GROUPS).map(([k, [t, i]]) => `<button id="g-${k}" data-g="${k}" aria-expanded="${shelf === k}" aria-controls="lib" title="${t}">${ico(i)}<span>${t}</span></button>`).join('') + `<hr><button id="draw" title="${tx('ציור חלק משלכם, עם חור לציר')}">${ui('draw')}<span>${tx('ציור')}</span></button><button id="pan" aria-pressed="${grab}" title="${tx('הזזת התצוגה (H)')}">${ui('pan')}<span>${tx('יד')}</span></button>`;
  const el = $('lib'); el.hidden = !shelf; if (!shelf) return; const [t, , L] = GROUPS[shelf]; el.className = shelf; el.setAttribute('aria-label', t);
  fill(el, `<h2>${t}</h2><div class="tiles">${shelf === 'figures' ? L.slice(1).map(k => `<button id="t-${k}" data-add="figure" data-shape="${k}">${figPic(k)}${FN[k]}</button>`).join('') + `<button id="t-svg" data-svg>${ui('open')}${tx('קובץ SVG')}</button>`
    : L.map(k => `<button id="t-${k}" data-add="${k}" title="${WHAT[k] || ''}" aria-pressed="${!!tool && tool.type === k}">${AU.BLOCKS[k] ? thumb(k) : ico(k)}${AU.BLOCKS[k] ? AU.BLOCKS[k][0] : SPEC[k].label}</button>`).join('')}</div>${shelf === 'figures' ? `<p>${tx('הניחו דמות על חלק זז, והיא תזוז איתו.')}</p>` : ''}`);
}
function openShelf(g) { const was = !shelf; shelf = g; library(); if (roomy()) { try { localStorage.setItem(KEY + '-shelf', g || '-'); } catch { } } if ((roomy() || coach) && was !== !g) fit(); }
const taken = () => { if (shelf && !roomy()) openShelf(null); };
$('rail').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'draw') return sketch(); if (b.id === 'pan') return setGrab(!grab); setGrab(false); openShelf(shelf === b.dataset.g ? null : b.dataset.g); if (coach) guide(); });
function addAt(type, over) { if (type === 'geneva') { const v = AU.make(D, 'gdrive', { gx: 0, gy: 0 }); D.parts.push(v); over = { ...over, gx: 6, gy: 0, drv: v.id }; } const p = AU.make(D, type, over); D.parts.push(p); return p; }
function addReady(id, e) { // a whole mechanism; the board grows if it is too small for it
  const [l, u, q, w] = AU.BLOCKS[id][2], b = D.board; let g = AU.grid(b), big = false;
  const nw = (q - l) * b.pitch + 2 * b.margin, nh = (w - u) * b.pitch + 2 * b.margin; if (b.w < nw) { b.w = nw; big = true; } if (b.h < nh) { b.h = nh; big = true; } if (big) g = AU.grid(b);
  let spot = null; const box = D.parts.filter(p => p.gx != null).map(p => [p.gx, p.gy, AU.outerR(p, b) / b.pitch + .3]);
  if (!e) for (let y = -u; y <= g.rows - 1 - w && !spot; y++) for (let x = -l; x <= g.cols - 1 - q; x++) if (box.every(([a, c, r]) => a + r < x + l || a - r > x + q || c + r < y + u || c - r > y + w)) { spot = [x, y]; break; }
  const crowded = !e && !spot && box.length, had = D.parts.some(p => p.type === 'hand' || p.type === 'motor'); spot ||= [Math.round(clamp((g.cols - 1) / 2 - (l + q) / 2, -l, g.cols - 1 - q)), Math.round(clamp((g.rows - 1) / 2 - (u + w) / 2, -u, g.rows - 1 - w))];
  const L = AU.addBlock(D, id, ...spot); sel = new Set(L.map(p => p.id)); if (id === 'loop') $('trace').checked = true; if (big) { refresh(false); fit(); }
  L.note = () => hint(crowded ? tx('אין מספיק מקום פנוי. גררו את המנגנון למקום אחר או הגדילו את הלוח.') : had ? tx('חברו את {0} למנגנון שלכם בעזרת ״חיבור שיניים״.', L.input.name) : big ? tx('הלוח הוגדל כדי שהמנגנון ייכנס.') : '', 6000); return L;
}
function quickAdd(type, over = {}) { // tap or Enter: put it on the nearest free peg to the middle
  if (AU.BLOCKS[type]) { const L = addReady(type); refresh(); commit(); L.note(); return; }
  const g = AU.grid(D.board), cx = (g.cols - 1) >> 1, cy = (g.rows - 1) >> 1;
  if (type === 'figure') { const s = one(), ok = s && !['figure', 'belt', 'motor', 'mesh'].includes(s.type), p = addAt(type, { ...over, ...(ok ? { host: s.id } : { lx: D.board.w / 2, ly: D.board.h / 2 }) }); sel = new Set([p.id]); refresh(); commit(); return p; }
  const p = addAt(type, over), n0 = compile({ ...D, parts: D.parts.filter(q => q !== p) }).iss.filter(i => i.lvl === 'err').length; let best = null;
  const spots = []; for (let y = 0; y < g.rows; y++) for (let x = 0; x < g.cols; x++) spots.push([Math.hypot(x - cx, y - cy), x, y]); spots.sort((a, b) => a[0] - b[0]);
  const rr = AU.outerR(p, D.board) / D.board.pitch;
  for (const [, x, y] of spots.slice(0, 900)) { if (x < rr - .5 || y < rr - .5 || x > g.cols - .5 - rr || y > g.rows - .5 - rr) continue; if (D.parts.some(q => q !== p && q.gx != null && Math.hypot(q.gx - x, q.gy - y) < rr + AU.outerR(q, D.board) / D.board.pitch + .4)) continue; { const v = p.drv && by(p.drv); if (v) { if (x < 7) continue; v.gx = x - 6; v.gy = y; } } p.gx = x; p.gy = y; p.layer = type === 'motor' ? 0 : AU.autoLayer(D, p); best = 1; if (compile(D).iss.filter(i => i.lvl === 'err').length <= n0) break; }
  if (!best) { p.gx = cx; p.gy = cy; if (p.drv) { by(p.drv).gx = cx - 6; by(p.drv).gy = cy; } if (type !== 'motor') p.layer = AU.autoLayer(D, p); }
  sel = new Set([p.id]); refresh(); commit(); return p;
}
$('lib').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-add]'); if (!b || e.button) return; setGrab(false); const type = b.dataset.add, shape = b.dataset.shape, sx = e.clientX, sy = e.clientY; let k = null;
  const over = v => { const r = $('stage').getBoundingClientRect(); return v.clientX > r.left && v.clientX < r.right && v.clientY > r.top && v.clientY < r.bottom && ![$('rail'), $('insp'), $('lib')].some(n => { const q = n.getBoundingClientRect(); return !n.hidden && !(n.id === 'lib' && k && !roomy()) && v.clientX > q.left && v.clientX < q.right && v.clientY > q.top && v.clientY < q.bottom; }); };
  const mv = v => {
    if (LINK[type]) { if (!tool && Math.hypot(v.clientX - sx, v.clientY - sy) > 6) { startTool(type); b.dataset.done = 1; } return; }
    if (!k && Math.hypot(v.clientX - sx, v.clientY - sy) > 6 && over(v)) { pause(); root.classList.add('dragging'); if (tool) stopTool(); if (AU.BLOCKS[type]) { const L = addReady(type, v); refresh(false); beginMove(L.input, v, true); k = drag; k.block = L; } else { const p = addAt(type, type === 'figure' ? { shape, lx: 0, ly: 0 } : {}); sel = new Set([p.id]); refresh(false); beginMove(p, v, true); k = drag; } k.first = true; drag = null; }
    if (k) { v.preventDefault(); drag = k; movePtr(v); drag = null; b.dataset.done = 1; }
  };
  const end = v => {
    stop.abort(); root.classList.remove('dragging');
    if (k) { if (v.type === 'pointerup' && over(v)) { k.moved = true; drop(k, v); if (k.block) k.block.note(); taken(); } else { D.parts = D.parts.filter(p => p !== k.p && !(k.block && k.block.includes(p))); AU.prune(D); sel.clear(); refresh(); } }
    else if (tool && over(v)) { const t = document.elementsFromPoint(v.clientX, v.clientY).find(n => n.classList.contains('target')); if (t) link(t.dataset.t, t.dataset.pin); }
    setTimeout(() => delete b.dataset.done);
  };
  const stop = new AbortController(), on = (t, f) => window.addEventListener(t, f, { passive: false, signal: stop.signal }); life.signal.addEventListener('abort', () => stop.abort(), { once: true });
  on('pointermove', mv); on('pointerup', end); on('pointercancel', end);
});
$('lib').addEventListener('click', e => {
  if (e.target.closest('[data-svg]')) { into = null; return $('svgf').click(); }
  const b = e.target.closest('[data-add]'); if (!b || b.dataset.done) return; const t = b.dataset.add;
  if (LINK[t]) { if (tool && tool.type === t) stopTool(); else startTool(t); } else { if (tool) stopTool(); quickAdd(t, b.dataset.shape ? { shape: b.dataset.shape } : {}); } taken();
});

/* ---------- a part of one's own, drawn in the app's sketcher ---------- */
function sketch(p) { // p: a drawn part to open again
  if (tool) stopTool(); setGrab(false); endPlan(false); pause(); const id = p && p.id; taken();
  onDraw(p ? { sk: p.sk, scale: p.scale } : null, AU.looseR(D.board), ({ out, sk }) => {
    const q = id && by(id); if (q) { AU.drawn(q, out, sk); q.scale = 100; sel = new Set([id]); refresh(); commit(); } else quickAdd('own', AU.drawn({}, out, sk));
  });
}

/* ---------- the card: what is selected, or the board ---------- */
const N = (k, label, unit, a, b, s = 1) => ({ k, label, unit, a, b, s }), O = (k, label, opts) => ({ k, label, opts }), T = (k, label) => ({ k, label, tick: 1 });
const mmU = tx('מ״מ'), DIR = O('dir', tx('כיוון התנועה'), { 0: ['↑', tx('למעלה')], 90: ['→', tx('ימינה')], 180: ['↓', tx('למטה')], 270: ['←', tx('שמאלה')] }), TURN = O('dir', tx('כיוון הסיבוב'), { 1: ['↻', tx('עם השעון')], '-1': ['↺', tx('נגד השעון')] });
const START = N('rot', tx('זווית התחלה'), '°', 0, 359), WIDE = (a, b) => N('width', tx('רוחב'), mmU, a, b), PEGS = N('guide', tx('מרחק בין היתדות'), tx('חורים'), 1, 12), HEAD = N('head', tx('אורך הראש'), mmU, 5, 150), TAIL = N('tail', tx('אורך הזנב'), mmU, 8, 120), FREE = T('free', tx('מסתובב חופשי על הציר')), PIN = b => N('pin', tx('פין למוט, מהמרכז <i>0 = בלי</i>'), mmU, 0, b);
const STYLE = { solid: tx('מלא'), spokes: tx('חישורים'), holes: tx('עיגולים') }, SHAPE = { eccentric: tx('חלקה'), egg: tx('ביצה'), lobes: tx('גלים'), heart: tx('קצב אחיד'), dwell: tx('עם המתנה'), snail: tx('נפילה'), custom: tx('ציור חופשי') };
const styled = p => [{ pics: 'style', of: STYLE, label: tx('חיתוכים בפנים') }, ...(p.style !== 'solid' ? [N('n', tx('כמה'), '', 3, 10)] : [])];
const FIELDS = { // what is always in view, then what is seldom needed
  gear: p => [[N('teeth', tx('מספר שיניים'), '', 12, 120, $('snap').checked ? D.board.k : 1), ...styled(p), PIN(100), ...(p.pin ? [N('rot', tx('זווית הפין בהתחלה'), '°', 0, 359)] : [])], [FREE]],
  pulley: p => [[N('d', tx('קוטר החריץ'), mmU, 12, 160), ...styled(p), PIN(80)], [N('lip', tx('גובה השפה'), mmU, 2, 10, .5), FREE]],
  crank: () => [[N('d', tx('קוטר'), mmU, 16, 140), N('pin', tx('מרחק הפין מהמרכז'), mmU, 5, 70), START], [T('extra', tx('להוסיף חורי פין נוספים'))]],
  cam: p => [[{ pics: 'shape', of: SHAPE, label: tx('סוג התנועה') }, ...(p.shape === 'lobes' ? [N('n', tx('מספר גלים'), '', 2, 8)] : []), N('base', tx('רדיוס הבסיס'), mmU, 8, 60), N('lift', tx('גובה ההרמה'), mmU, 2, 60)], [START, T('flip', tx('היפוך'))]],
  own: () => [[N('scale', tx('גודל'), '%', 20, 300), PIN(100), START], [FREE]],
  hand: () => [[N('arm', tx('אורך הזרוע'), mmU, 15, 80), N('rpm', tx('מהירות בהדמיה'), tx('סל״ד'), 1, 120), TURN], []],
  motor: () => [[N('rpm', tx('מהירות'), tx('סל״ד'), 1, 200), TURN, N('rot', tx('סיבוב'), '°', 0, 359)], [N('boss', tx('חור לציר המנוע'), mmU, 2, 30, .1), N('screw', tx('חורי ברגים'), mmU, 0, 10, .1), N('gap', tx('מרחק בין הברגים'), mmU, 4, 60, .1), N('off', tx('מהברגים אל הציר'), mmU, -40, 40, .1)]],
  bar: () => [[], [WIDE(8, 30), FREE]],
  lever: () => [[N('a', tx('זרוע ראשונה'), mmU, 12, 150), N('b', tx('זרוע שנייה <i>0 = בלי</i>'), mmU, 0, 150), N('bend', tx('זווית בין הזרועות'), '°', 20, 340), N('rot', tx('זווית במנוחה'), '°', 0, 359)], [WIDE(8, 30)]],
  slider: () => [[DIR, HEAD, TAIL], [PEGS, WIDE(8, 30)]],
  follower: p => [[DIR, O('foot', tx('כף רגל'), { round: [tx('עגולה')], flat: [tx('שטוחה')] }), ...(p.foot === 'flat' ? [N('footw', tx('רוחב כף הרגל'), mmU, 10, 80)] : []), HEAD], [PEGS, WIDE(8, 30), T('off', tx('לנתק מהפיקה'))]],
  geneva: () => [[N('n', tx('חריצים (צעדים לסיבוב)'), '', 4, 8)], []],
  gdrive: () => [[START], []],
  ratchet: () => [[N('teeth', tx('מספר שיניים'), '', 8, 40), N('d', tx('קוטר'), mmU, 36, 140), N('arm', tx('אורך הזרוע'), mmU, 24, 140), T('flip', tx('להסתובב לכיוון השני'))], [N('rot', tx('זווית הזרוע במנוחה'), '°', 0, 359)]],
  yoke: () => [[DIR, HEAD], [PEGS, WIDE(8, 30), T('off', tx('לנתק מגלגל הארכובה'))]],
  rack: () => [[DIR, HEAD, TAIL], [PEGS, WIDE(8, 30)]],
  swing: p => [[N('head', tx('אורך מעבר לחריץ'), mmU, 6, 150), N('b', tx('זרוע אחורית <i>0 = בלי</i>'), mmU, 0, 150), ...(M.crank[p.id] ? [] : [N('rot', tx('זווית'), '°', 0, 359)])], [WIDE(10, 30), T('off', tx('לנתק מגלגל הארכובה'))]],
  mesh: () => [[], []],
  rod: p => [[T('auto', tx('התאמת אורך אוטומטית')), ...(p.auto ? [] : [N('len', tx('אורך'), mmU, 10, 300, .5)]), N('ext', tx('המשך מעבר לפין השני'), mmU, 0, 150)], [WIDE(7, 24)]],
  belt: () => [[T('crossed', tx('להצליב (הופך את כיוון הסיבוב)'))], []],
  figure: () => [[N('w', tx('רוחב'), mmU, 8, 240), N('stretch', tx('גובה'), '%', 20, 300), N('rot', tx('סיבוב'), '°', 0, 359), T('flip', tx('היפוך'))], []]
};
const BOARD_IN = [N('w', tx('רוחב'), mmU, 60, 900), N('h', tx('גובה'), mmU, 60, 900), O('holes', tx('אילו חורים לחתוך'), { all: [tx('את כולם')], used: [tx('רק מה שבשימוש')] }), T('feet', tx('להוסיף שתי רגליים')), T('back', tx('להוסיף לוח אחורי'))];
const BOARD_MORE = [N('pitch', tx('מרווח בין חורים'), mmU, 8, 25, .5), N('margin', tx('מהקצה לחור הראשון'), mmU, 5, 40), N('radius', tx('עיגול פינות'), mmU, 0, 40)];
const SHIM = N('shim', tx('קוטר הדסקיות <i>רחבות = יציב יותר</i>'), mmU, 8, 40);
const AXLES = [{ ...O('k', tx('גודל השיניים'), { 4: [tx('גדולות')], 5: [tx('בינוניות')], 6: [tx('עדינות')], 8: [tx('עדינות מאוד')] }), select: 1 }, N('axle', tx('עובי הציר'), mmU, 2, 10, .1), O('axleShape', tx('צורת הציר'), { round: [tx('מוט עגול')], square: [tx('מוט מרובע')] }), SHIM, T('auto', tx('סידור שכבות אוטומטי'))];
const FITS = [N('fit', tx('מרווח לסיבוב חופשי'), mmU, 0, 1, .05), N('press', tx('תיקון לחורים הדוקים'), mmU, -.5, .5, .05), N('backlash', tx('מרווח בין השיניים'), mmU, 0, 1, .05)];
const MAT = { [tx('דיקט 3 מ״מ')]: [3, .15], [tx('דיקט 4 מ״מ')]: [4, .18], [tx('דיקט 6 מ״מ')]: [6, .22], [tx('MDF 3 מ״מ')]: [3, .16], [tx('פרספקס 3 מ״מ')]: [3, .18], [tx('פרספקס 5 מ״מ')]: [5, .22] };
const matBlock = () => { const c = Object.keys(MAT).find(k => MAT[k][0] === D.board.thick && MAT[k][1] === D.cut.kerf); return `<div class="f wide"><label for="mat">${tx('חומר')}</label><select id="mat" data-mat>${c ? '' : `<option>${tx('מידות שלי')}</option>`}${Object.keys(MAT).map(k => `<option ${k === c ? 'selected' : ''}>${k}</option>`).join('')}</select></div>${field(D.board, N('thick', tx('עובי החומר'), mmU, 1, 12, .05), 'b')}${field(D.cut, N('kerf', tx('קרף (רוחב קו החיתוך)'), mmU, 0, .6, .01), 'c')}`; };
const minis = {};
function mini(over) { // the choice itself, small
  const key = JSON.stringify(over); if (minis[key]) return minis[key];
  const d = AU.normalise({ board: { w: 200, h: 200 } }), p = AU.make(d, over.type, { ...over, gx: 9, gy: 9 }); d.parts.push(p); const f = face(d, p, compile(d, true)), b = AU.bounds(f.outer), w = Math.max(b[2] - b[0], b[3] - b[1]) * 1.08;
  return minis[key] = `<svg viewBox="${(b[0] + b[2] - w) / 2} ${(b[1] + b[3] - w) / 2} ${w} ${w}" aria-hidden="true"><path d="${faceD(f)}" fill="${COL[over.type]}" stroke="${edge(p)}" stroke-width="${w / 60}" fill-rule="evenodd"/></svg>`;
}
const field = (o, f, w) => {
  if (f.pics) return `<div class="lab">${f.label}</div><div class="pics" role="group" aria-label="${f.label}">${Object.entries(f.of).map(([v, t]) => `<button id="${w}-${f.pics}-${v}" data-w="${w}" data-set="${f.pics}" data-v="${v}" aria-pressed="${o[f.pics] === v}">${mini(o.type === 'cam' ? { type: 'cam', shape: v, base: 12, lift: 12, n: 3 } : { type: o.type, teeth: 20, d: 40, style: v, n: 5 })}${t}</button>`).join('')}</div>`;
  const v = o[f.k], id = `${w}-${f.k}`;
  if (f.tick) return `<label class="c"><span>${f.label}</span><input type="checkbox" id="${id}" data-w="${w}" data-k="${f.k}" ${v ? 'checked' : ''}></label>`;
  if (f.select) return `<div class="f wide"><label for="${id}">${f.label}</label><select id="${id}" data-w="${w}" data-k="${f.k}">${Object.entries(f.opts).map(([a, [b]]) => `<option value="${a}" ${String(v) === a ? 'selected' : ''}>${b}</option>`).join('')}</select></div>`;
  if (f.opts) return `<div class="f wide${Object.values(f.opts).map(q => q[0]).join('').length > 12 ? ' tall' : ''}"><span>${f.label}</span><div class="au-seg" role="group" aria-label="${f.label}">${Object.entries(f.opts).map(([a, [b, t]]) => `<button id="${id}-${a}" data-w="${w}" data-set="${f.k}" data-v="${a}" aria-pressed="${String(v) === a}"${t ? ` aria-label="${t}" title="${t}"` : ''}>${b}</button>`).join('')}</div></div>`;
  const n = Math.round(v * 1000) / 1000;
  return `<div class="f"><label for="${id}">${f.label}</label><span class="num-in"><input type="number" id="${id}" data-w="${w}" data-k="${f.k}" step="${f.s === 1 || f.s === D.board.k ? 1 : f.s}" value="${n}" inputmode="decimal">${f.unit ? `<u>${f.unit}</u>` : ''}</span><input type="range" id="${id}-r" data-w="${w}" data-k="${f.k}" min="${f.a}" max="${f.b}" step="${f.s}" value="${n}" aria-label="${f.label.replace(/<.*/, '')}"></div>`;
};
const open = { shop: 1 }, fold = (k, t, h) => h ? `<details class="fold" data-fold="${k}" ${open[k] ? 'open' : ''}><summary id="f-${k}">${t}${ui('down')}</summary><div>${h}</div></details>` : '';
const JOIN = { gear: ['mesh', tx('לחבר לגלגל שיניים אחר')], pulley: ['belt', tx('לחבר בגומייה')], crank: ['rod', tx('לחבר במוט')], slider: ['rod', tx('לחבר במוט')], lever: ['rod', tx('לחבר במוט')], ratchet: ['rod', tx('לחבר במוט')], rack: ['rod', tx('לחבר במוט')] };
const act = (d, i, t) => `<button class="ic" id="do-${d}" data-do="${d}" aria-label="${t}" title="${t}">${ui(i)}</button>`;
function inspector() {
  if (page === 'cut') return cutCard();
  const p = one(), el = $('insp'), all = (o, L, w) => L.map(f => field(o, f, w)).join(''), key = sel.size ? [...sel].join() : 'board'; let h = '';
  if (sel.size > 1) h = `<div class="top"><h2>${tx('{0} חלקים נבחרו', [...sel].filter(id => by(id)?.type !== 'joint').length)}</h2>${act('dup', 'copy', tx('שכפול'))}${act('del', 'bin', tx('מחיקה'))}</div><p>${tx('גררו אחד מהם וכולם יזוזו יחד.')}</p>`;
  else if (p) {
    const [main, rest] = FIELDS[p.type](p), join = JOIN[p.type];
    h = `<div class="top"><h2>${title(p)}</h2>${p.type === 'mesh' ? '' : act('dup', 'copy', tx('שכפול'))}${act('del', 'bin', p.type === 'mesh' ? tx('ביטול החיבור') : tx('מחיקה'))}</div><div id="info"></div>`;
    if (p.type === 'own' && p.sk) h += `<button class="full" id="do-edit" data-do="edit">${ui('draw')}${tx('לערוך את הציור ואת חור הציר')}</button>`;
    if (p.type === 'figure') h += `<div class="figs">${Object.keys(FIG).map(k => `<button id="fig-${k}" data-fig="${k}" aria-label="${FN[k]}" title="${FN[k]}" aria-pressed="${p.shape === k}">${figPic(k)}</button>`).join('')}</div><button class="full" id="do-svg" data-do="svg">${ui('open')}${tx('צורה משלי מקובץ SVG')}</button>`;
    if (join) h += `<button class="full" id="do-join" data-do="join">${ui('link')}${join[1]}</button>`;
    if (p.type === 'bar') h += `<div class="lab">${tx('חורים##bar')}</div><div class="holes">${p.hs.map((v, i) => `<div>${holeSeg(p, i, 'hc')}${i ? `<span class="num-in"><input type="number" id="hd-${i}" data-at="${i}" min="8" max="400" step=".5" value="${Math.round((v - p.hs[0]) * 10) / 10}" inputmode="decimal" aria-label="${tx('מרחק חור {0} מהחור הראשון', i + 1)}" title="${tx('מרחק חור {0} מהחור הראשון', i + 1)}"><u>${mmU}</u></span>` : ''}</div>`).join('')}</div><button class="full" id="do-hole" data-more>${ui('plus')}${tx('להוסיף חור')}</button>`;
    h += all(p, main, 'p');
    if (p.type === 'cam' && p.shape === 'custom') h += `<div class="lab">${tx('ציור התנועה')}</div><p>${tx('גררו את הנקודות: למעלה מרים את העוקב.')}</p><svg class="plot" id="camed" viewBox="0 0 260 110"></svg>`;
    if (BAR[p.type] || p.type === 'lever' || p.type === 'swing' || p.type === 'bar' && p.ax >= 0 && !M.turns[p.id]) h += `<div class="lab">${tx('התנועה במחזור אחד')}</div><svg class="plot" id="motion" viewBox="0 0 260 84"></svg>`;
    if (p.layer || p.type === 'hand') h += `<div class="lab" title="${tx('שכבה 1 היא הקרובה ללוח. גלגלים, גומיות ומוטות נפגשים רק באותה שכבה.')}">${tx('שכבה')}</div><div class="au-seg"><button id="ly-auto" data-layer="auto" aria-pressed="${D.board.auto}" title="${tx('חלקים מחוברים עוברים לבד לאותה שכבה. בחירה במספר מכבה את הסידור האוטומטי.')}">${tx('אוטומטי')}</button>${p.type === 'hand' ? `<button id="ly-0" data-layer="0" aria-pressed="${!p.layer}" title="${tx('מאחורי הלוח, כשמוט חולף מעל הציר מלפנים')}">${tx('מאחור')}</button>` : ''}${Array.from({ length: AU.LAYERS }, (_, i) => `<button id="ly-${i + 1}" data-layer="${i + 1}" aria-pressed="${p.layer === i + 1}">${i + 1}</button>`).join('')}</div>`;
    const mates = ROT[p.type] && !p.free ? D.parts.filter(q => q !== p && M.key[q.id] === M.key[p.id]) : [];
    if (mates.length) h += `<div class="lab">${tx('על אותו ציר')}</div><div class="row">${mates.map(q => `<button data-sel="${q.id}">${title(q)}</button>`).join('')}</div><p>${tx('הם מסתובבים וזזים יחד. כדי להוציא אחד מהם, גררו אותו עם מקש Alt.')}</p>`;
    if (p.type !== 'mesh') h += `<div class="lab">${tx('צבע בהדמיה')}</div><div class="sw">${SWATCH.map((c, i) => `<button id="sw-${i}" data-col="${c}" style="background:${c}" aria-label="${tx('צבע {0}', c)}" aria-pressed="${colour(p) === c}"></button>`).join('')}</div>`;
    h += fold('part', tx('עוד הגדרות'), all(p, rest, 'p'));
  } else h = `<h2>${tx('לוח וחומר')}</h2>${matBlock()}<div class="lab">${tx('לוח')}</div>${all(D.board, BOARD_IN, 'b')}${fold('board', tx('חורים ופינות'), all(D.board, BOARD_MORE, 'b'))}${fold('axles', tx('שיניים וצירים'), all(D.board, AXLES, 'b'))}${fold('fits', tx('התאמות'), all(D.board, FITS, 'b') + `<button class="full" id="do-test" data-do="test">${tx('דוגמית לבדיקת קרף')}</button>`)}`;
  if (el.dataset.of !== key) { el.dataset.of = key; el.scrollTop = 0; } fill(el, h); info(); plots();
}
function info() {
  const p = one(), i = $('info'); if (!i || !p) return; const r = M.ratio[p.id], b = D.board; let t = [];
  const rt = M.by[M.root[p.id]]; if (rt && !M.isDrive(rt.id)) t.push(rt.type === 'geneva' ? tx('זז בצעדים: {0} עצירות בכל סיבוב של {1}', rt.n, title(rt)) : rt.type === 'rack' ? tx('מסתובב הלוך ושוב') : tx('מתקדם {0} בכל תנופה', M.rat[rt.id].s === 1 ? tx('שן אחת') : M.rat[rt.id].s + tx(' שיניים')));
  else if (r) { const rpm = Math.abs(r * rt.rpm); t.push(tx('{0} סל״ד, {1}', rpm.toFixed(rpm < 10 ? 1 : 0), r > 0 ? tx('עם כיוון השעון') : tx('נגד כיוון השעון'))); }
  if (p.type === 'gear') t.push(tx('{0} מ״מ מקצה לקצה', (p.teeth * AU.modul(b) + 2 * AU.modul(b)).toFixed(1)));
  if (p.type === 'geneva') t.push(tx('גררו אותו כדי להזיז את הזוג. גררו את המניע לבד כדי לשנות את הגודל.'));
  if (p.type === 'gdrive') t.push(tx('הניחו עליו ידית, גלגל שיניים או גלגלת. גרירה שלו משנה את הגודל של שני החלקים.'));
  if (p.type === 'ratchet' && !M.into[p.id]) t.push(tx('חברו מוט מהזרוע שלו אל גלגל ארכובה.'));
  if (p.type === 'yoke' || p.type === 'swing') t.push(p.off ? tx('מנותק מגלגל הארכובה.') : M.crank[p.id] ? tx('מונע על ידי {0}', title(M.crank[p.id].c)) : tx('קרבו אותו לגלגל ארכובה באותה שכבה והוא יתחבר לבד.'));
  if (p.type === 'rack') t.push(M.rack[p.id] ? tx('משתלב עם {0}', title(M.rack[p.id].c)) : tx('הניחו גלגל שיניים לידו באותה שכבה.'));
  if (p.type === 'mesh') { const a = by(p.a), q = by(p.b); t.push(tx('{0} עם {1}', title(a), title(q)), tx('יחס {0} ל־{1} שיניים', a.teeth, q.teeth)); }
  if (p.type === 'belt' && M.belts[p.id]) t.push(tx('אורך המסלול {0} מ״מ. קנו גומייה שאורכה כ־{1} מ״מ כשהיא שטוחה.', M.belts[p.id].len.toFixed(0), (M.belts[p.id].len / 2 / 1.25).toFixed(0)));
  if (p.type === 'rod' && M.rod[p.id]) t.push(tx('{0} מ״מ בין הפינים', M.rod[p.id].L.toFixed(1)));
  if (p.type === 'bar') t.push(tx('גררו חור כדי להאריך או לחבר. לחצו עליו כדי לבחור: על ציר, מחובר או חופשי.'));
  if (p.type === 'hand' && !p.layer) t.push(tx('הידית מאחורי הלוח, כי מלפנים מוט חולף מעל הציר.'));
  if (p.type === 'figure') t.push(p.host && by(p.host) ? tx('החיבור: {0}', title(by(p.host))) : tx('קבועה על הלוח. גררו אותה על חלק זז כדי שתזוז איתו.'));
  if (M.series[p.id] && !(p.type === 'bar' && p.ax < 0)) { const s = M.series[p.id], q = Math.max(...s) - Math.min(...s); t.push(p.type === 'bar' && q > 350 ? tx('עושה סיבוב שלם') : p.type === 'lever' || p.type === 'swing' || p.type === 'bar' ? tx('מתנדנד {0}°', q.toFixed(0)) : tx('נע {0} מ״מ', q.toFixed(1))); }
  const bad = M.iss.filter(x => x.ids.includes(p.id));
  i.innerHTML = t.map(x => `<p>${esc(x)}</p>`).join('') + (bad.length ? `<div class="bad">${bad.map(x => `<p>${esc(x.msg)}</p>`).join('')}</div>` : ''); plots();
}
function plots() {
  const p = one(), m = $('motion'), c = $('camed');
  if (m && p) { const s = M.series[p.id]; if (!s) m.innerHTML = tx('<text x="130" y="47" text-anchor="middle" fill="currentColor" font-size="14">עוד לא זז</text>'); else { const a = Math.min(...s), z = Math.max(...s), Y = v => 74 - (z - a < .01 ? .5 : (v - a) / (z - a)) * 64; m.innerHTML = `<path d="M${s.map((v, i) => `${(i / (s.length - 1) * 260).toFixed(1)} ${Y(v).toFixed(1)}`).join('L')}"/><circle id="head" r="6"/>`; const h = $('head'); h._f = () => { const t = (turns[M.driveOf(p.id)] || 0) / M.per[p.id], u = t - Math.floor(t), i = Math.round(u * (s.length - 1)); h.setAttribute('cx', u * 260); h.setAttribute('cy', Y(s[i])); }; h._f(); } }
  if (c && p && p.pts) { let d = ''; for (let i = 0; i <= 120; i++) d += (i ? 'L' : 'M') + (i / 120 * 260).toFixed(1) + ' ' + (100 - (AU.camR(p, i / 120) - p.base) / p.lift * 90).toFixed(1); c.innerHTML = `<path d="${d}"/>` + p.pts.map((v, i) => `<circle class="k" cx="${(i + .02) / 12 * 260 + 8 * (i === 0)}" cy="${100 - v * 90}" r="8" data-pt="${i}"/>`).join(''); }
}
function fields() { // copy live values back into the inputs while a handle is dragged
  for (const n of $('insp').querySelectorAll('[data-at]')) { const p = one(); if (p && p.hs) n.value = Math.round((p.hs[n.dataset.at] - p.hs[0]) * 10) / 10; }
  for (const n of $('insp').querySelectorAll('[data-k]')) if (n.type === 'number' || n.type === 'range') { const o = n.dataset.w === 'b' ? D.board : n.dataset.w === 'c' ? D.cut : one(); if (o) n.value = Math.round(o[n.dataset.k] * 1000) / 1000; }
}
function setField(n, final) {
  const w = n.dataset.w, k = n.dataset.k, o = w === 'b' ? D.board : w === 'c' ? D.cut : one(); if (!o) return;
  let v = n.type === 'checkbox' ? n.checked : typeof o[k] === 'number' ? parseFloat(n.value) : n.value; if (typeof o[k] === 'number' && !isFinite(v)) { if (final) n.value = o[k]; return; }
  const R = w === 'p' ? (AU.RANGE[o.type] || {})[k] : AU.LIM[k]; if (typeof v === 'number') { if (R) { const c = clamp(v, ...R); if (c !== v && !final) return; v = c; } if (k === 'teeth' || k === 'n' || k === 'guide') v = Math.round(v); if (k === 'rot') v = ((v % 360) + 360) % 360; if (final && n.type === 'number') n.value = v; }
  if (k === 'k') for (const p of D.parts) if (p.type === 'gear') p.teeth = Math.max(12, Math.round(p.teeth * v / D.board.k)); // keep every gear the same size
  if (k === 'auto' && w === 'p' && !v) o.len = Math.round(M.rod[o.id].L * 10) / 10;
  o[k] = v;
  const pair = n.closest('.f'); if (pair) for (const q of pair.querySelectorAll('[data-k]')) if (q !== n && q.type !== 'checkbox') q.value = v;
  const whole = n.tagName === 'SELECT' || n.type === 'checkbox' || k === 'pin' && w === 'p' || w !== 'p' && (k === 'thick' || k === 'kerf') || page === 'cut';
  refresh(false); if ((k === 'w' || k === 'h') && w === 'b') fit(); if (final) { const was = k === 'teeth' ? meshedBefore() : null; commit(); if (was) reconnect(o.id, was); if (whole) calmly(inspector); }
}
// Rebuilding a panel between a press and its click would swallow the click, so wait for the release; and after a Tab, for the focus to move on.
let pressed = false; addEventListener('pointerdown', () => pressed = true, true); addEventListener('click', () => pressed = false, true); for (const x of ['pointerup', 'pointercancel']) addEventListener(x, () => setTimeout(() => pressed = false), true);
const calmly = fn => { const go = () => life.signal.aborted || fn(); pressed ? addEventListener('pointerup', () => setTimeout(go, 30), { once: true }) : setTimeout(go); };
$('insp').addEventListener('input', e => { const n = e.target; if (n.dataset.k && n.tagName !== 'SELECT' && n.type !== 'checkbox') setField(n, false); else if (n.id === 'meas') { measured = n.value; kerfBtn(); } });
$('insp').addEventListener('change', e => {
  const n = e.target; if (n.dataset.k) setField(n, true);
  else if (n.dataset.at) { const p = one(), i = +n.dataset.at, v = parseFloat(n.value); if (p && isFinite(v)) { p.hs[i] = p.hs[0] + clamp(v, p.hs[i - 1] - p.hs[0] + 8, i < p.hs.length - 1 ? p.hs[i + 1] - p.hs[0] - 8 : 400); refresh(); commit(); } n.value = p.hs[i] - p.hs[0]; }
  else if ('mat' in n.dataset && MAT[n.value]) { [D.board.thick, D.cut.kerf] = MAT[n.value]; refresh(); commit(); }
  else if (n.id === 'colset' && n.value) { [D.cut.cut, D.cut.engrave] = n.value.split(','); commit(); cutCard(); }
});
root.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.fold; if (k) open[k] = e.target.open; }, true);
$('insp').addEventListener('click', e => {
  if (holeClick(e)) return;
  const n = e.target.closest('button'); if (!n) return; const d = n.dataset, p = one();
  if (d.do === 'join') { const pins = AU.pinsOf(p), t = JOIN[p.type][0]; startTool(t); if (tool && (t !== 'rod' || pins.length === 1)) link(p.id, t === 'rod' ? pins[0] : 'p'); }
  else if (d.do === 'del') remove(); else if (d.do === 'dup') duplicate(); else if (d.do === 'edit') sketch(p); else if (d.do === 'svg') { into = p.id; $('svgf').click(); } else if (d.do === 'test') { open.kerf = 1; go('cut'); $('f-kerf').scrollIntoView({ block: 'start' }); }
  else if (d.set) { const o = d.w === 'b' ? D.board : p; o[d.set] = typeof o[d.set] === 'number' ? +d.v : d.v; refresh(); commit(); }
  else if (d.layer === 'auto') { D.board.auto = !D.board.auto; refresh(); commit(); }
  else if (d.layer) { if (p.layer === +d.layer) return; const was = D.board.auto; D.board.auto = false; p.layer = +d.layer; refresh(); commit(); if (was) hint(tx('הסידור האוטומטי של השכבות כבוי.'), 6000, tx('להפעיל שוב'), () => { D.board.auto = true; refresh(); commit(); }); } else if (d.sel) select(d.sel); else if (d.col) { p.col = d.col; refresh(); commit(); } else if (d.fig) { p.shape = d.fig; delete p.col; refresh(); commit(); }
  else cutClick(n);
});
let into = null; // the figure a chosen SVG file is for; none: a new one
$('svgf').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) importSVG(await f.text()); };
$('insp').addEventListener('pointerdown', e => {
  const k = e.target.dataset.pt; if (k == null) return; const c = $('camed'), p = one(); c.setPointerCapture(e.pointerId);
  const mv = v => { const r = c.getBoundingClientRect(); p.pts[k] = clamp((100 - (v.clientY - r.top) / r.height * 110) / 90, 0, 1); refresh(false); };
  c.addEventListener('pointermove', mv); c.addEventListener('pointerup', () => { c.removeEventListener('pointermove', mv); commit(); }, { once: true });
});
function importSVG(text) { // only the outline points are taken; nothing from the file is put in the page
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), src = doc.documentElement, polys = [];
  if (src.nodeName.toLowerCase() === 'svg') {
    const live = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); live.style.cssText = 'position:absolute;width:0;height:0'; document.body.append(live);
    const ATTR = { path: ['d'], rect: ['x', 'y', 'width', 'height', 'rx', 'ry'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'], polygon: ['points'], polyline: ['points'] };
    const walk = (n, into) => { for (const c of n.children) { const t = c.nodeName.toLowerCase(); if (t !== 'g' && t !== 'svg' && t !== 'a' && !ATTR[t]) continue; const q = document.createElementNS(live.namespaceURI, ATTR[t] ? t : 'g'); for (const a of ['transform', ...(ATTR[t] || [])]) if (c.hasAttribute(a)) q.setAttribute(a, c.getAttribute(a)); into.append(q); if (!ATTR[t]) walk(c, q); } }; walk(src, live);
    for (const n of live.querySelectorAll('path,rect,circle,ellipse,polygon,polyline')) {
      try { const M0 = n.getCTM(), subs = n.nodeName === 'path' ? (n.getAttribute('d').match(/[Mm][^Mm]*/g) || []) : [null]; let pre = '';
        for (const s of subs) { let q = n, from = 0; if (s) { q = document.createElementNS(live.namespaceURI, 'path'); live.append(q); q.setAttribute('d', pre + s); const full = q.getTotalLength(); if (pre) { q.setAttribute('d', pre); from = q.getTotalLength(); q.setAttribute('d', pre + s); } pre += s; if (full - from < .001) { q.remove(); continue; } }
          const L = q.getTotalLength(), len = L - from, k = clamp(Math.round(len / 1.2), 40, 700), pts = []; for (let i = 0; i < k; i++) { const u = q.getPointAtLength(from + len * (i + .001) / k); pts.push([M0.a * u.x + M0.c * u.y + M0.e, M0.b * u.x + M0.d * u.y + M0.f]); } if (Math.abs(AU.area(pts)) > .01) polys.push(pts); if (s) q.remove(); } } catch { }
    }
    live.remove();
  }
  if (!polys.length) return hint(tx('לא נמצאה צורה סגורה בקובץ. המירו קודם טקסט וקווים לנתיבים.'), 5000);
  polys.sort((a, b) => Math.abs(AU.area(b)) - Math.abs(AU.area(a))); const o = polys[0], q = AU.bounds({ p: o }), k = 96 / Math.max(q[2] - q[0], q[3] - q[1]), T = p => p.map(([x, y]) => [Math.round((50 + (x - (q[0] + q[2]) / 2) * k) * 100) / 100, Math.round((50 + (y - (q[1] + q[3]) / 2) * k) * 100) / 100]);
  const inn = polys.slice(1).filter(h => h.every(v => AU.inside(o, v[0], v[1]))), p = by(into), custom = { p: T(o), holes: inn.map(h => ({ p: T(h) })) }; if (p) { p.shape = 'import'; p.custom = custom; refresh(); commit(); } else quickAdd('figure', { shape: 'import', custom });
  const left = polys.length - 1 - inn.length; if (left) hint(tx('נלקח קו המתאר הגדול ביותר. צורות נפרדות שלא נכללו: {0}.', left), 4500);
}

/* ---------- the Cut step: the sheets where the board was, and what the laser needs in the card ---------- */
const save = (filename, data, type) => { download(filename, data, type); return tx('הקובץ נשמר.'); };
function showText(name, data) { $('out').innerHTML = `<h3>${esc(name)}</h3><p>${tx('העתיקו את התוכן לקובץ טקסט חדש בשם הזה.')}</p><textarea id="outt" dir="auto" readonly></textarea><button class="full" id="outc">${tx('העתקה')}</button>`; $('outt').value = data; $('outc').onclick = () => navigator.clipboard.writeText(data).then(() => { $('outc').textContent = tx('הועתק'); }, () => { $('outt').select(); }); $('out').scrollIntoView(); }
const slug = () => (D.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'automata').toLowerCase();
let cutData, measured = '';
function buildList() { const { list, bom } = cutData, b = D.board; return '\ufeff' + [tx('{0}: רשימת בנייה', D.name), tx('חומר {0} מ״מ, קרף {1} מ״מ, ציר {2} {3} מ״מ', b.thick, D.cut.kerf, b.axleShape === 'round' ? tx('עגול') : tx('מרובע'), b.axle), '', tx('חלקים'), ...list.map(p => `${String(p.qty).padStart(4)} × ${p.name}`), '', tx('מוטות עץ לחיתוך'), ...bom.axles.map(a => tx('   1 × {0} מ״מ, {1}: {2}', a.len.toFixed(1), a.kind, a.name)), ...Object.entries(bom.pins.reduce((o, q) => (o[q.len.toFixed(1)] = (o[q.len.toFixed(1)] || 0) + 1, o), {})).map(([l, n]) => tx('{0} × {1} מ״מ, פין למוט חיבור', String(n).padStart(4), l)), ...bom.small.map(x => tx('   1 × {0} מ״מ, {1}', x.len.toFixed(1), x.name)), ...(bom.handles ? [tx('{0} × {1} מ״מ, אחיזה לידית', String(bom.handles).padStart(4), bom.knobLen.toFixed(1))] : []), tx('סך הכול {0} מ״מ', Math.ceil(bom.total)), '', tx('גומיות'), ...(bom.bands.length ? bom.bands.map(x => tx('   {0}: מסלול {1} מ״מ, קנו גומייה של כ־{2} מ״מ כשהיא שטוחה', x.name, x.len.toFixed(0), (x.len / 2 / 1.25).toFixed(0))) : [tx('   אין')]), '', tx('איך מרכיבים'), tx('כל ציר מורכב מהלוח והחוצה, לפי הסדר הזה:'), ...bom.axles.map(a => `   ${a.name}: ${a.steps}`), '', tx('הדסקיות העגולות חופשיות על הציר. הטבעות המשושות מודבקות אליו. במקום שחלק אחר עובר קרוב יש דסקית צרה, אז אל תחליפו ביניהן.'), ...(bom.pins.length ? [tx('פין של מוט חיבור: מדביקים אותו בחלק שנושא אותו, מלבישים את המוט, ומדביקים טבעת צרה בקצה. המוט נשאר חופשי.')] : []), ...(D.parts.some(p => p.type === 'geneva') ? [tx('מניע ז׳נבה: דסקית הנעילה בגובה הגלגל, ומעליה זרוע הפין. הפין פונה כלפי הלוח ונכנס לחריץ.')] : []), ...(D.parts.some(p => p.type === 'ratchet') ? [tx('מחגר: הזרוע מתחת לגלגל וחופשית על הציר. מותחים גומייה קטנה על כל לשונית כדי שתישען על השיניים.')] : []), tx('מדביקים לציר את החלקים שמסתובבים. מנופים, מוטות מחליקים ודסקיות נשארים חופשיים.'), ...(bom.pads ? [tx('מדביקים כל דמות זזה על שתי ערימות קטנות של דסקיות צרות, כדי שלא תיתקע בטבעות שמאחוריה.')] : []), tx('במצב ההתחלה כל השמות החרוטים עומדים ישר.'), ''].join('\n'); }
function cutCard() {
  const { list, bom } = AU.pieces(D, M), n = AU.nest(D, list), c = D.cut, el = $('insp'), all = (o, L, w) => L.map(f => field(o, f, w)).join(''); cutData = { list, bom, n };
  const errs = M.iss.filter(i => i.lvl === 'err').length, area = n.sheets.length, total = list.reduce((s, p) => s + p.qty, 0);
  fill($('sheets'), n.sheets.map((s, i) => `<figure><figcaption><span>${tx('גיליון {0} מתוך {1},', i + 1, area)} <bdi dir="ltr">${c.sw} × ${c.sh}</bdi> ${tx('מ״מ, {0} חלקים', s.put.length)}</span><button id="cp-${i}" data-copy="${i}">${tx('העתקת SVG')}</button><button id="sv-${i}" data-save="${i}">${tx('שמירת SVG')}</button></figcaption>${AU.sheetSVG(D, list, s, true)}</figure>`).join(''));
  if (el.dataset.of !== 'cut') { el.dataset.of = 'cut'; el.scrollTop = 0; }
  fill(el, `<h2>${tx('{0} חלקים {1}', total, area === 1 ? tx('על גיליון אחד') : tx('על {0} גיליונות', area))}</h2>
  ${errs ? `<p class="bad">${errs === 1 ? tx('יש דבר אחד לתקן לפני שזה יעבוד. הרשימה נפתחת למעלה.') : tx('יש {0} דברים לתקן לפני שזה יעבוד. הרשימה נפתחת למעלה.', errs)}</p>` : ''}${n.tooBig.length ? `<p class="bad">${tx('גדול מדי לגיליון הזה: {0}.', n.tooBig.map(esc).join(', '))}</p>` : ''}${bom.tight.length ? `<p class="bad">${tx('אין מקום לדסקית מאחורי {0}: חלק זז עובר קרוב מדי לציר. הזיזו אותו בחור אחד.', bom.tight.map(esc).join(', '))}</p>` : ''}<div id="out"></div>
  ${matBlock()}
  ${fold('kerf', tx('מדידת הקרף האמיתי שלכם'), `<p>${tx('הערכים המוכנים הם רק נקודת התחלה. חתכו את הדוגמית מאותו חומר, הצמידו את עשרת המלבנים בשורה ומדדו את אורך השורה בקליבר.')}</p><button class="full" id="do-kt" data-test>${tx('שמירת הדוגמית')}</button>
  <div class="f"><label for="meas">${tx('אורך השורה')}</label><span class="num-in"><input type="number" id="meas" step="0.01" min="94" max="100" placeholder="98.50" value="${measured}" inputmode="decimal"><u>${mmU}</u></span></div><button class="full" id="do-uk" data-usekerf disabled>${tx('הקלידו מידה')}</button>
  <p>${tx('קווי המתאר גדלים והחורים קטנים בחצי קרף ({0} מ״מ), כך שהחלקים יוצאים במידה המדויקת.', (c.kerf / 2).toFixed(3))}</p>`)}
  <div class="lab">${tx('משטח הלייזר')}</div>${all(c, [N('sw', tx('רוחב הגיליון'), mmU, 100, 1300, 10), N('sh', tx('גובה הגיליון'), mmU, 100, 900, 10)], 'c')}
  ${fold('lines', tx('צבעי הקווים'), `<div class="f wide"><label for="colset">${tx('צבעים')}</label><select id="colset"><option value="">${tx('אחר')}</option><option value="#ff0000,#0000ff">${tx('חיתוך אדום, חריטה כחולה')}</option><option value="#000000,#0000ff">${tx('חיתוך שחור, חריטה כחולה')}</option><option value="#ff0000,#000000">${tx('חיתוך אדום, חריטה שחורה')}</option><option value="#0000ff,#ff0000">${tx('חיתוך כחול, חריטה אדומה')}</option></select></div><p>${tx('התאימו לצבעים שתוכנת הלייזר שלכם מצפה להם. בקובץ, החיתוכים הפנימיים באים לפני קווי המתאר.')}</p>${all(c, [T('labels', tx('לחרוט שמות על החלקים')), N('gap', tx('רווח בין חלקים'), mmU, 0, 10, .5)], 'c')}`)}
  ${fold('fit', tx('התאמות ודסקיות'), `<p>${tx('החריצים הממוספרים מראים מה העובי האמיתי של החומר, והחורים מראים איזו התאמה הכי הדוקה לציר. המספרים הם עשיריות מילימטר.')}</p>${all(D.board, [FITS[1], FITS[0], SHIM], 'b')}<p>${tx('דסקית רחבה מחזיקה את החלק ישר יותר. במקום צפוף נחתכת לבד דסקית צרה.')}</p>`)}
  ${fold('shop', tx('רשימת קניות'), `<ul><li>${tx('מוט עץ {0} בעובי {1} מ״מ', D.board.axleShape === 'round' ? tx('עגול') : tx('מרובע'), D.board.axle)}<b>${tx('{0} מ״מ', Math.ceil(bom.total))}</b></li>${bom.bands.map(x => `<li>${tx('גומייה {0}, כשהיא שטוחה', esc(x.name))}<b>${tx('כ־{0} מ״מ', (x.len / 2 / 1.25).toFixed(0))}</b></li>`).join('')}</ul>`)}
  ${fold('pieces', tx('חלקים'), `<ul>${list.map(p => `<li>${esc(p.name)}<b>${p.qty}</b></li>`).join('')}</ul>`)}
  <button class="full" id="do-list" data-list>${tx('שמירת רשימת הבנייה')}</button>`);
  const cs = $('colset'); cs.value = `${c.cut},${c.engrave}`; if (cs.selectedIndex < 0) cs.value = ''; kerfBtn();
}
const kerfBtn = () => { const v = parseFloat($('meas').value), k = AU.kerfFrom(v), b = $('do-uk'), ok = isFinite(k) && k >= 0 && k <= .6; b.disabled = !ok; b.textContent = ok ? tx('להשתמש בקרף {0} מ״מ', k) : isFinite(v) ? tx('המידה צריכה להיות בין 94 ל־100') : tx('הקלידו מידה'); b.dataset.usekerf = k; };
const sheetSVG = i => AU.sheetSVG(D, cutData.list, cutData.n.sheets[i]), saveSheet = i => save(tx('{0}-גיליון-{1}.svg', slug(), i + 1), sheetSVG(i), 'image/svg+xml');
function cutClick(n) {
  const d = n.dataset, say = t => hint(t, 3000);
  if (d.save) say(saveSheet(+d.save));
  else if (d.copy) navigator.clipboard.writeText(sheetSVG(+d.copy)).then(() => { n.textContent = tx('הועתק'); }, () => showText(`sheet-${+d.copy + 1}.svg`, sheetSVG(+d.copy)));
  else if ('test' in d) say(save('kerf-test.svg', AU.testSVG(D), 'image/svg+xml'));
  else if ('list' in d) say(save(tx('{0}-רשימת-בנייה.txt', slug()), buildList(), 'text/plain'));
  else if (d.usekerf && !n.disabled) { D.cut.kerf = +d.usekerf; refresh(); commit(); say(tx('הקרף נקבע ל־{0} מ״מ.', D.cut.kerf)); }
}
$('sheets').addEventListener('click', e => { const n = e.target.closest('button'); if (n) cutClick(n); });
function go(to) { // Build or Cut
  if (to !== page) { if (tool) stopTool(); endPlan(false); pause(); page = to; root.dataset.page = to; $('sheets').hidden = to !== 'cut'; $('issues').hidden = true; if (to === 'cut') { sel.clear(); taken(); overlay(); glow(); if (coach) coach.cut = coach.played = 1; } inspector(); if (to === 'build') fit(); guide(); }
  for (const b of root.querySelectorAll('.au-steps button')) b.setAttribute('aria-pressed', b.dataset.page === page);
}
root.querySelector('.au-steps').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.page); };
$('cut').onclick = () => { if (page !== 'cut') return go('cut'); const N = cutData.n.sheets.length; for (let i = 0; i < N; i++) saveSheet(i); hint(N === 1 ? tx('הקובץ נשמר.') : tx('{0} קבצים נשמרו, אחד לכל גיליון.', N), 3000); };

/* ---------- bars and keys ---------- */
const icon = () => { $('play').innerHTML = playing ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3h3.500v14H5zM11.500 3H15v14h-3.500z"/></svg>' : '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3v14l11-7z"/></svg>'; };
const pause = () => { if (playing) { playing = false; icon(); overlay(); } };
function toggle() { if (page === 'cut') return; if (!playing && (M.jam || !M.drive)) { hint(M.jam ? tx('המנגנון נעול. הפתרון ברשימת התיקונים.') : tx('הוסיפו ידית סיבוב או מנוע כדי שזה יזוז.'), 3500); $('issues').hidden = false; return; } playing = !playing; if (playing && M.roots.filter(id => M.by[id].type === 'hand').length > 1) hint(tx('{0} מסתובבת. לחצו על ידית אחרת כדי לסובב אותה במקומה.', M.by[active].name), 5000); if (playing && coach) { coach.played = 1; guide(); } if (playing) { last = 0; requestAnimationFrame(tick); } icon(); overlay(); }
let last = 0;
function tick(t) { if (!playing) return; const dt = last ? Math.min(.05, (t - last) / 1000) : 0; last = t; if (M.drive && !M.jam) { for (const id of M.roots) if (id === active || M.by[id].type === 'motor') turns[id] = (turns[id] || 0) + dt * M.by[id].rpm / 60 * AU.TAU * $('speed').value; syncTurn(); place(); } requestAnimationFrame(tick); }
const syncTurn = () => { const v = ((deg(turns[active] || 0) % 720) + 720) % 720; $('turn').value = v; $('turn').style.setProperty('--p', v / 7.2 + '%'); };
function setActive(id) { if (!id || id === active || !M.roots.includes(id)) return; active = id; syncTurn(); for (const n of ws.querySelectorAll('.knob')) n.classList.toggle('idle', M.driveOf(n.dataset.knob) !== active); }
$('play').onclick = toggle; $('turn').oninput = e => { pause(); if (!M.jam) { const c = Math.floor(deg(turns[active] || 0) / 720) * 720; turns[active] = rad(c + +e.target.value); syncTurn(); place(); } };
$('trace').onchange = draw; $('snap').onchange = () => { inspector(); hint($('snap').checked ? tx('החלקים נצמדים לחורי הלוח.') : tx('אפשר להניח חלקים בכל מקום, והם יקבלו חור משלהם. גלגלי שיניים עדיין נצמדים זה לזה.'), 3500); };
$('status').onclick = () => { $('issues').hidden = !$('issues').hidden; status(); };
$('issues').onclick = e => { const fx = e.target.closest('[data-fix]'); $('issues').hidden = true; if (fx) { go('build'); return openPlan(...M.iss[fx.dataset.fix].fix); } const n = e.target.closest('[data-i]'); if (n) { const ids = M.iss[n.dataset.i].ids.filter(by); if (ids.length) { go('build'); select(ids[0]); } } };
$('zi').onclick = () => zoom(1.25); $('zo').onclick = () => zoom(.8); $('zf').onclick = fit; $('undo').onclick = () => step(-1); $('redo').onclick = () => step(1);
const quick = (n, o, k) => { n.addEventListener('input', () => { const v = parseFloat(n.value); if (isFinite(v) && v >= AU.LIM[k][0] && v <= AU.LIM[k][1]) { D[o][k] = v; refresh(!one()); } }); n.addEventListener('change', () => { n.value = D[o][k]; commit(); }); };
quick($('qthick'), 'board', 'thick'); quick($('qkerf'), 'cut', 'kerf');
$('name').onchange = e => { D.name = e.target.value.slice(0, 60) || tx('האוטומטה שלי'); status(); commit(); };
$('examples').innerHTML = Object.entries(AU.EXAMPLES).filter(([k]) => k !== 'blank').map(([k, v]) => `<button data-ex="${k}">${v[0]}</button>`).join('');
$('file').addEventListener('toggle', async () => { // the newest designs made here, but the open one
  if (!$('file').open) return; let L = []; try { L = (await recent.list()).filter(a => a.id !== D.id).slice(0, 6); } catch { } if (life.signal.aborted) return;
  $('recent-h').hidden = !L.length; $('recent').innerHTML = L.map(a => `<button data-recent="${esc(a.id)}">${a.picture ? `<img src="${esc(a.picture)}" alt="">` : ''}<span dir="auto">${esc(a.name)}</span></button>`).join('');
  $('recent').onclick = e => { const n = e.target.closest('[data-recent]'), a = n && L.find(a => a.id === n.dataset.recent); if (a) { go('build'); load(a.design, true); $('file').open = false; } };
});
$('file').addEventListener('click', e => { const k = e.target.closest('[data-ex]')?.dataset.ex; if (k) { go('build'); load(AU.EXAMPLES[k][1](), true); $('file').open = false; hint(tx('נפתח. ״ביטול״ יחזיר את העיצוב הקודם.'), 3000); } });
$('save').onclick = () => { $('file').open = false; hint(save(slug() + '.json', JSON.stringify(D), 'application/json'), 3000); };
$('open').onclick = () => $('openf').click(); $('langs').onclick = onLang;
$('openf').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('file').open = false; try { const x = JSON.parse(await f.text()); if (!x || !Array.isArray(x.parts)) throw 0; delete x.id; go('build'); load(x); } catch { hint(tx('זה לא קובץ עיצוב של לוח אוטומטות.'), 4000); } };
function partList() { $('list').querySelector('div').innerHTML = D.parts.filter(p => p.type !== 'mesh' && p.type !== 'joint').map(p => `<button data-sel="${p.id}" aria-pressed="${sel.has(p.id)}">${ico(p.type)}${SPEC[p.type].label}<small>${p.name}</small></button>`).join('') || `<p>${tx('הלוח ריק. גררו אליו חלק.')}</p>`; }
$('list').addEventListener('toggle', () => $('list').open && partList());
$('list').addEventListener('click', e => { const b = e.target.closest('[data-sel]'); if (b) { if (tool) stopTool(); endPlan(false); select(b.dataset.sel); $('list').open = false; } });
const menus = () => root.querySelectorAll('.au-menu[open]');
addEventListener('pointerdown', e => { for (const m of menus()) if (!m.contains(e.target)) m.open = false; if (!$('issues').hidden && !$('issues').contains(e.target) && !$('status').contains(e.target)) { $('issues').hidden = true; status(); } if (shelf && !roomy() && ws.contains(e.target) && !tool) openShelf(null); }, true);
addEventListener('keydown', e => {
  if (root.inert || $('help').open) return; if (plan) { if (e.key === 'Escape') endPlan(false); return; } const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'range', c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (c && k === 'z' && !typing) { e.preventDefault(); return step(e.shiftKey ? 1 : -1); } if (c && k === 'y' && !typing) { e.preventDefault(); return step(1); }
  if (typing) return; if (k === 'escape') { if (menus().length) { for (const m of menus()) m.open = false; return; } if (!$('issues').hidden) { $('issues').hidden = true; return status(); } if (page === 'cut') return go('build'); if (grab) setGrab(false); else if (tool) stopTool(); else if (sel.size) select(); else taken(); return; }
  if (c && k === 'd') { e.preventDefault(); return duplicate(); } if (c && k === 'a') { e.preventDefault(); return select(...D.parts.map(p => p.id)); }
  if (c) return; if (k === 'h' && page === 'build') { e.preventDefault(); return setGrab(!grab); } if (k === 'delete' || k === 'backspace') { e.preventDefault(); return remove(); }
  if (k === ' ' && !/^(BUTTON|SUMMARY)$/.test(e.target.tagName) && e.target.type !== 'checkbox') { e.preventDefault(); return toggle(); }
  const a = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
  if (a && sel.size && e.target.type !== 'range') { e.preventDefault(); const ids = new Set(sel); for (const id of sel) { const p = by(id); if (p && ROT[p.type]) for (const q of D.parts) if (ROT[q.type] && q.gx === p.gx && q.gy === p.gy) ids.add(q.id); if (p && p.type === 'geneva') ids.add(p.drv); const S = AU.linkedTo(D, id); if (S.size > 1) for (const i of S) { ids.add(i); const a = by(i); if (a.type !== 'bar' || a.ax >= 0) for (const q of D.parts) if (ROT[q.type] && q.gx === a.gx && q.gy === a.gy) ids.add(q.id); } } const L = [...ids].map(by), g = AU.grid(D.board); if (L.some(p => p.gx != null && (p.gx + a[0] < 0 || p.gy + a[1] < 0 || p.gx + a[0] > g.cols - 1 || p.gy + a[1] > g.rows - 1))) return; for (const p of L) { if (p.gx != null) { p.gx += a[0]; p.gy += a[1]; } else if (p.type === 'figure' && !ids.has(p.host)) { p.lx += a[0] * 2; p.ly += a[1] * 2; } } refresh(); commit(); }
});
const ro = new ResizeObserver(() => { if (D) fit(); }); ro.observe($('stage'));

ws.addEventListener('blur', () => ws.style.outline = ''); // the ring is for arriving by keyboard

/* ---------- start ---------- */
let first, seen; try { first = JSON.parse(localStorage.getItem(KEY)); } catch { } try { seen = localStorage.getItem(KEY + '-guide'); const g = localStorage.getItem(KEY + '-shelf'); if (g) shelf = GROUPS[g] ? g : null; } catch { }
if (!roomy()) shelf = null;
library();
if (kept) { hist = kept.hist; hi = kept.hi; D = AU.normalise(JSON.parse(hist[hi])); listed = hist[hi]; refresh(); keep(); fit(); } else load(first && Array.isArray(first.parts) ? first : AU.EXAMPLES.toys[1](), true);
icon(); go(kept && kept.page || 'build');
const met = () => { $('first').hidden = true; try { localStorage.setItem(KEY + '-guide', '1'); } catch { } };
$('first').hidden = !!seen; $('first').onclick = e => { const b = e.target.closest('button'); if (!b) return; met(); if ('yes' in b.dataset) startCoach(); };
if (!still && !M.jam && M.drive && page === 'build') toggle();

/* ---------- leaving ---------- */
return () => { flush(); if (coach && coach.back) { hist.push(coach.back); hi = hist.length - 1; } playing = false; clearTimeout(hintT); life.abort(); ro.disconnect(); delete root.dataset.page; root.replaceChildren(); return { hist, hi, page }; };
}
