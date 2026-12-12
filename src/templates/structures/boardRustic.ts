// Rustic plywood presets (PLYWOOD_PRESETS_PLAN.md §3.1, §3.4, §4; P2 and P3), plywood only. Mechanisms read in the
// published designs the plan surveys and written fresh over free boards (`addFreePanel`, `connectSeams`): no path,
// text or artwork is copied (§8).
//   a slotted box   four walls running past each other at the corners, crossing in half-lap slots, a base held
//                   between them on tabs (slotbox); with hand slots in its ends, a planter crate; with wave tops
//                   between the corners, a wavy planter
//   a basket        two end boards whose sides slope out, slats along each slope, a base between the ends, and a
//                   bar across between posts rising from the ends' middles, a hand hole through it (basket)
import type { Design, P2, V3 } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { ParamDef, Params, TemplateDef } from '../types';
import { addDetail, addFreePanel, connectSeams, solve } from '../../model/ops';
import { minWeb } from '../../model/materials';
import { plywoodOnly } from './boards';
import { cleanAll } from './box';
import { nameAll, sheetLimits } from './shaped';

type Role = (name: string, id: string) => void;
const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });
const int = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'int', min, max, default: dflt });
const choice = (key: string, label: MsgKey, values: string[], dflt: string): ParamDef => ({
  key, label, type: 'choice', default: dflt, addon: { off: dflt },
  options: values.map((v) => ({ value: v, label: `${label}.${v}` as MsgKey })),
});
const rect = (w: number, h: number): P2[] => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
/** The web a cut keeps from a board's edge: the material's least, never under its thickness. */
const webOf = (d: Design) => Math.max(minWeb(d.material), d.material.thickness);

const plywood: Pick<TemplateDef, 'materials' | 'canMake' | 'fallback' | 'status' | 'version'> = {
  version: 1,
  status: 'beta',
  materials: ['plywood'],
  canMake: plywoodOnly,
  fallback: () => 'box',
};

/** Join every board to the boards it meets, then name them. */
function finish(d: Design, ids: (string | null)[], names: string[], role: Role) {
  solve(d);
  for (const id of ids) if (id) connectSeams(d, id);
  solve(d);
  const first: Record<string, string> = {};
  ids.forEach((id, i) => id && (first[names[i]] = id));
  nameAll(d, role, first);
}

// --- the slotted box ---

/** How far the walls run past each other at the corners for these words: at least a web and the board's thickness. */
export const slotReach = (t: number, reach: number) => Math.max(reach, t + 4);

/**
 * A wall's top between its corners as a wave (the wavy planter): `n` humps whose crests reach the wall's height and
 * whose troughs are `depth` lower, sampled every few millimetres; the run from x0 to x1, the rest of the top straight.
 */
function waveTop(L: number, H: number, x0: number, x1: number, depth: number): P2[] {
  const run = x1 - x0;
  const n = Math.max(1, Math.round(run / 60));
  const steps = Math.max(8, Math.ceil(run / 4));
  const out: P2[] = [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: H }, { x: x1, y: H }];
  for (let i = steps - 1; i > 0; i--) {
    const s = i / steps;
    out.push({ x: x0 + s * run, y: H - (depth * (1 - Math.cos(2 * Math.PI * n * s))) / 2 });
  }
  out.push({ x: x0, y: H }, { x: 0, y: H });
  return out;
}

function generateSlotBox(d: Design, p: Params, role: Role) {
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height);
  const t = d.material.thickness, web = webOf(d);
  const o = slotReach(t, Number(p.reach ?? 10));
  const wave = p.edge === 'wave' ? Math.min(Number(p.wave ?? 15), H / 3) : 0;
  const ids: (string | null)[] = [];
  const names: string[] = [];
  // the base, between the walls on the floor (outside sizes W × D: the walls' outer faces)
  ids.push(addFreePanel(d, { frame: { o: [-W / 2 + t, 0, D / 2 - t], u: [1, 0, 0], v: [0, 0, -1] }, side: 1, outer: rect(W - 2 * t, D - 2 * t) }));
  names.push('base');
  // the front and the back, along the width, their ends running past the side walls by `o`
  const long = W + 2 * o;
  const outline = (L: number, span: number) => (wave ? waveTop(L, H, o + t + web, o + span - t - web, wave) : rect(L, H));
  for (const [z, n] of [[D / 2 - t, 'front'], [-D / 2, 'back']] as const) {
    ids.push(addFreePanel(d, { frame: { o: [-W / 2 - o, 0, z], u: [1, 0, 0], v: [0, 1, 0] }, side: 1, outer: outline(long, W) }));
    names.push(n);
  }
  // the ends, along the depth, the same
  const side = D + 2 * o;
  for (const [x, n] of [[-W / 2, 'left'], [W / 2 - t, 'right']] as const) {
    const id = addFreePanel(d, { frame: { o: [x, 0, D / 2 + o], u: [0, 0, -1], v: [0, 1, 0] }, side: 1, outer: outline(side, D) });
    ids.push(id);
    names.push(n);
    // the planter crate's hand slots: a rounded slot near the top of each end, a web or more under the top
    if (id && p.handles === 'slots') {
      const hw = Math.min(90, D * 0.55), hh = Math.min(22, H * 0.25);
      const cy = H - wave - web - hh / 2 - Math.max(6, t);
      if (cy - hh / 2 > web) addDetail(d, id, 'roundrect', 'cut', side / 2, cy, hw, hh);
    }
  }
  finish(d, ids, names, role);
}

/** Can a slotted box be had at these sizes on this board (the half-laps leave a web above and below)? */
const slotFits = (m: { thickness: number }, p: Params) => Number(p.height) >= 4 * m.thickness + 12 && Number(p.width) >= 40 && Number(p.depth) >= 40;

export const slotBox: TemplateDef = {
  ...plywood,
  id: 'slotBox',
  name: 'sen.slotBox',
  description: 'sen.slotBox.desc',
  word: 'sen.slotBox',
  params: [
    num('width', 'sen.width', 60, 400, 200),
    num('depth', 'sen.depth', 60, 300, 140),
    num('height', 'sen.height', 30, 200, 90),
    num('reach', 'sen.slotReach', 6, 30, 12),
    choice('handles', 'sen.slotHandles', ['none', 'slots'], 'none'),
    choice('edge', 'sen.slotEdge', ['straight', 'wave'], 'straight'),
    { ...num('wave', 'sen.slotWave', 5, 40, 15), when: (p) => p.edge === 'wave' },
  ],
  generate: generateSlotBox,
  sentence: { main: 'sen.s.slotBox' },
};
slotBox.limits = sheetLimits(slotBox, { width: 60, depth: 60, height: 30 });
slotBox.accepts = (m, p) => (slotFits(m, p) && cleanAll(slotBox, m, p) ? null : 'sen.why.engineSize');

// --- the basket ---

function generateBasket(d: Design, p: Params, role: Role) {
  const L = Number(p.length), wt = Number(p.topWidth), wb = Math.min(Number(p.bottomWidth), wt), h = Number(p.height);
  const n = Math.max(1, Math.round(Number(p.slats)));
  const t = d.material.thickness, web = webOf(d);
  const hh = Math.max(Number(p.handle), h + 50);
  const pw = Math.max(30, 4 * t + 12), bh = Math.max(36, 2 * web + 24);
  const ids: (string | null)[] = [];
  const names: string[] = [];
  // the ends: a trapezoid (bottom wb, top wt, across the depth z from +wt/2), a post up its middle to the handle
  const a = (wt - wb) / 2, c = wt / 2;
  const end: P2[] = [{ x: a, y: 0 }, { x: wt - a, y: 0 }, { x: wt, y: h }, { x: c + pw / 2, y: h }, { x: c + pw / 2, y: hh }, { x: c - pw / 2, y: hh }, { x: c - pw / 2, y: h }, { x: 0, y: h }];
  for (const [x, nm] of [[-L / 2, 'end-left'], [L / 2 - t, 'end-right']] as const) {
    ids.push(addFreePanel(d, { frame: { o: [x, 0, wt / 2], u: [0, 0, -1], v: [0, 1, 0] }, side: 1, outer: end }));
    names.push(nm);
  }
  // the base, between the ends on the floor
  ids.push(addFreePanel(d, { frame: { o: [-L / 2 + t, 0, wb / 2], u: [1, 0, 0], v: [0, 0, -1] }, side: 1, outer: rect(L - 2 * t, wb) }));
  names.push('base');
  // the slats along each slope, the whole length, on the ends' sloping edges (their inner faces on the edge)
  const S = Math.hypot(h, a), gap = Math.max(6, t + 3);
  const sw = (S - (n - 1) * gap) / n;
  const vy = h / S, vz = a / S;
  for (const side of [1, -1] as const) {
    for (let i = 0; i < n; i++) {
      const s = i * (sw + gap);
      const y = vy * s, z = side * (wb / 2 + vz * s);
      const frame = side === 1 ? { o: [-L / 2, y, z] as V3, u: [1, 0, 0] as V3, v: [0, vy, vz] as V3 } : { o: [L / 2, y, z] as V3, u: [-1, 0, 0] as V3, v: [0, vy, -vz] as V3 };
      ids.push(addFreePanel(d, { frame, side: 1, outer: rect(L, sw) }));
      names.push(`slat-${side === 1 ? 'front' : 'back'}-${i + 1}`);
    }
  }
  // the handle bar between the posts, standing across the middle, a hand hole through it
  const bar = addFreePanel(d, { frame: { o: [-L / 2 + t, hh - bh, -t / 2], u: [1, 0, 0], v: [0, 1, 0] }, side: 1, outer: rect(L - 2 * t, bh) });
  ids.push(bar);
  names.push('handle');
  if (bar) addDetail(d, bar, 'roundrect', 'cut', (L - 2 * t) / 2, bh / 2, Math.min(110, (L - 2 * t) * 0.45), Math.max(14, bh - 2 * web));
  finish(d, ids, names, role);
}

export const basket: TemplateDef = {
  ...plywood,
  id: 'basket',
  name: 'sen.basket',
  description: 'sen.basket.desc',
  word: 'sen.basket',
  params: [
    num('length', 'sen.length', 120, 400, 260),
    num('topWidth', 'sen.topWidth', 80, 300, 170),
    num('bottomWidth', 'sen.bottomWidth', 60, 300, 120),
    num('height', 'sen.height', 50, 200, 90),
    int('slats', 'sen.basketSlats', 1, 5, 3),
    num('handle', 'sen.basketHandle', 100, 350, 190),
  ],
  generate: generateBasket,
  sentence: { main: 'sen.s.basket' },
};
basket.limits = sheetLimits(basket, { length: 120, topWidth: 80, height: 50 });
basket.accepts = (m, p) => (Number(p.bottomWidth) <= Number(p.topWidth) && cleanAll(basket, m, p) ? null : 'sen.why.engineSize');
