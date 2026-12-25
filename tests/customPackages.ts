// The packages *Optimise* is for (OPTIMISE_PLAN.md): designs started from blank, not presets. Each is made with the
// operations a student's clicks make: a base drawn, its walls raised together or one by one, dividers, lids, windows,
// text, boards grown on walls, other outlines. `keep` says what the optimised dieline must still have.
import { MATERIALS } from '../src/model/materials';
import { setBoxSize } from '../src/model/boxSize';
import { setBoxLid } from '../src/easy/lid';
import { addDetail, addDividerLine, addPolygonPanel, addRootPanel, addText, addTray, autoConnect, createDesign, growPanel, setConnection, setWallCorner, solve } from '../src/model/ops';
import type { Design, MaterialProfile, P2 } from '../src/model/types';

export type Keep = { compartments?: number; lid?: 'hinged' | 'liftoff'; cuts?: number; texts?: number; boxes?: number; extraBoards?: number };
export type CustomPackage = { name: string; kind: string; material: MaterialProfile; inside: [number, number, number]; design: Design; keep: Keep };

type Size = [number, number, number];
type Box = { d: Design; t: string; base: string; walls: string[]; size: Size };

const CARD = MATERIALS[0], CORR16 = MATERIALS[1], CORR4 = MATERIALS[2];
/** Shallow, cube-like and tall, each for one board. */
export const SIZES: Record<string, Size[]> = {
  [CARD.id]: [[120, 80, 30], [90, 90, 90], [70, 45, 130]],
  [CORR16.id]: [[160, 110, 45], [120, 100, 100], [90, 70, 150]],
  [CORR4.id]: [[200, 140, 60], [140, 140, 120]],
};

function tray(m: MaterialProfile, [w, dd, h]: Size, d = createDesign(m), x = 0): Box {
  const base = addRootPanel(d, x, 0, w, dd);
  const t = addTray(d, base, h)!;
  setBoxSize(d, t, { w, d: dd, h }, 'inside');
  solve(d);
  return { d, t, base, walls: d.trays[t] ? Object.values(d.connections).filter((c) => c.grown && c.a.panelId === base).map((c) => c.b.panelId) : [], size: [w, dd, h] };
}
const done = (d: Design) => (solve(d), autoConnect(d), solve(d), d);
/** Dividers from front to back (`across`: the numbers of them), and from side to side (`along`). */
function dividers(b: Box, across: number, along = 0) {
  const P = b.d.panels[b.base], h = b.size[2] * 0.85;
  for (let i = 1; i <= across; i++) addDividerLine(b.d, b.base, { x: (P.w * i) / (across + 1), y: 0 }, { x: (P.w * i) / (across + 1), y: P.h }, h);
  for (let i = 1; i <= along; i++) addDividerLine(b.d, b.base, { x: 0, y: (P.h * i) / (along + 1) }, { x: P.w, y: (P.h * i) / (along + 1) }, h);
  solve(b.d);
}
const onWall = (b: Box, i: number) => ({ id: b.walls[i], p: b.d.panels[b.walls[i]] });
function windowIn(b: Box, i: number) {
  const { id, p } = onWall(b, i);
  addDetail(b.d, id, 'rect', 'cut', p.w / 2, p.h / 2, p.w * 0.4, p.h * 0.4);
}
function wordOn(b: Box, i: number) {
  const { id, p } = onWall(b, i);
  addText(b.d, id, p.w / 2, p.h / 2, 'CutForge', 'engrave', 'rubik', Math.min(8, p.h / 4));
}
function outline(m: MaterialProfile, pts: P2[], h: number): Design {
  const d = createDesign(m);
  addTray(d, addPolygonPanel(d, 0, 0, pts)!, h);
  return done(d);
}
const ngon = (n: number, r: number): P2[] => Array.from({ length: n }, (_, i) => ({ x: r + r * Math.cos((2 * Math.PI * (i + 0.5)) / n), y: r + r * Math.sin((2 * Math.PI * (i + 0.5)) / n) }));

/** Every kind of package, made at one size on one board. */
const KINDS: Record<string, (m: MaterialProfile, s: Size) => { design: Design; keep: Keep }> = {
  open: (m, s) => ({ design: done(tray(m, s).d), keep: {} }),
  // the walls raised one at a time, as a student who clicks each edge does
  wallByWall: (m, [w, dd, h]) => {
    const d = createDesign(m), base = addRootPanel(d, 0, 0, w, dd);
    for (const e of [0, 1, 2, 3]) growPanel(d, base, e, { height: h, angle: 90, dir: 'up', kind: 'fold' });
    return { design: done(d), keep: {} };
  },
  // each wall its own height, one by one (the owner's test, 24 December 2026): the front and the left high, the others low
  unevenWalls: (m, [w, dd, h]) => {
    const d = createDesign(m), base = addRootPanel(d, 0, 0, w, dd);
    for (const [e, k] of [[2, 0.5], [3, 1], [0, 1], [1, 0.5]] as const) growPanel(d, base, e, { height: h * k, angle: 90, dir: 'up', kind: 'fold' });
    return { design: done(d), keep: {} };
  },
  // the same with the high walls' tops sloping down to the low ones
  slopedWalls: (m, [w, dd, h]) => {
    const d = createDesign(m), base = addRootPanel(d, 0, 0, w, dd);
    const at = Object.fromEntries(([[2, 0.5], [3, 1], [0, 1], [1, 0.5]] as const).map(([e, k]) => [e, growPanel(d, base, e, { height: h * k, angle: 90, dir: 'up', kind: 'fold' })!.panelId]));
    const low = d.panels[at[1]].h, down = d.panels[at[0]].h - low;
    // the front falls towards the right wall, the left one towards the back
    setWallCorner(d, at[0], 'tr', { dx: 0, dy: -down });
    setWallCorner(d, at[3], 'tl', { dx: 0, dy: -down });
    return { design: done(d), keep: {} };
  },
  hingedLid: (m, s) => {
    const b = tray(m, s);
    setBoxLid(b.d, b.t, 'hinged');
    return { design: done(b.d), keep: { lid: 'hinged' } };
  },
  liftOffLid: (m, s) => {
    const b = tray(m, s);
    setBoxLid(b.d, b.t, 'liftoff');
    return { design: done(b.d), keep: { lid: 'liftoff' } };
  },
  oneDivider: (m, s) => {
    const b = tray(m, s);
    dividers(b, 1);
    return { design: done(b.d), keep: { compartments: 2 } };
  },
  twoDividers: (m, s) => {
    const b = tray(m, s);
    dividers(b, 2);
    return { design: done(b.d), keep: { compartments: 3 } };
  },
  crossedDividers: (m, s) => {
    const b = tray(m, s);
    dividers(b, 1, 1);
    return { design: done(b.d), keep: { compartments: 4 } };
  },
  windowAndWord: (m, s) => {
    const b = tray(m, s);
    windowIn(b, 0);
    wordOn(b, 1);
    return { design: done(b.d), keep: { cuts: 1, texts: 1 } };
  },
  // a window in the bottom, which a bottom made of flaps cannot simply carry
  windowInBottom: (m, s) => {
    const b = tray(m, s), P = b.d.panels[b.base];
    addDetail(b.d, b.base, 'circle', 'cut', P.w / 2, P.h / 2, Math.min(P.w, P.h) * 0.4, 0);
    return { design: done(b.d), keep: { cuts: 1 } };
  },
  // a header standing up off the back wall, with a hole to hang it by
  header: (m, s) => {
    const b = tray(m, s);
    const g = growPanel(b.d, b.walls[2], 'e2', { height: 35, angle: 180, dir: 'up', kind: 'fold' });
    if (g) addDetail(b.d, g.panelId, 'circle', 'cut', b.d.panels[g.panelId].w / 2, 20, 8, 0);
    return { design: done(b.d), keep: { extraBoards: 1, cuts: 1 } };
  },
  twoBoxes: (m, s) => {
    const b = tray(m, s);
    tray(m, s, b.d, s[0] + 40);
    return { design: done(b.d), keep: { boxes: 2 } };
  },
  // everything at once: what a finished student project looks like
  full: (m, s) => {
    const b = tray(m, s);
    dividers(b, 1);
    windowIn(b, 1);
    wordOn(b, 0);
    setBoxLid(b.d, b.t, 'hinged');
    return { design: done(b.d), keep: { compartments: 2, cuts: 1, texts: 1, lid: 'hinged' } };
  },
  lShaped: (m, [w, dd, h]) => ({ design: outline(m, [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: dd / 2 }, { x: w / 2, y: dd / 2 }, { x: w / 2, y: dd }, { x: 0, y: dd }], h), keep: {} }),
  hexagon: (m, [w, , h]) => ({ design: outline(m, ngon(6, w / 2), h), keep: {} }),
  trapezoid: (m, [w, dd, h]) => ({ design: outline(m, [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w * 0.8, y: dd }, { x: w * 0.2, y: dd }], h), keep: {} }),
  // a corner the student chose to lock: Optimise keeps that choice
  chosenLock: (m, s) => {
    const b = tray(m, s);
    done(b.d);
    const c = Object.values(b.d.connections).find((x) => x.kind === 'glue');
    if (c) setConnection(b.d, c.id, { kind: m.kind === 'card' ? 'lock' : 'tabslot' });
    return { design: (solve(b.d), b.d), keep: {} };
  },
};

export function customPackages(m: MaterialProfile): CustomPackage[] {
  return Object.entries(KINDS).flatMap(([kind, make]) =>
    SIZES[m.id].map((s) => ({ name: `${kind} ${s.join('×')} ${m.id}`, kind, material: m, inside: s, ...make(m, s) })));
}
export const CUSTOM_MATERIALS = [CARD, CORR16, CORR4];
