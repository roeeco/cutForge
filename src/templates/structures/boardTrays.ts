// Trays of boards with parts of their own inside (milestone 178, BOXES_PLYWOOD_PLAN.md §3.2), plywood only.
// Constructions read in boxes.py (a behaviour reference only: THIRD_PARTY.md) and written fresh over the box kit
// (boards.ts) and free boards (`addFreePanel`, `connectSeams`).
//   a divider tray    a box whose dividers are loose: each drops into notches in the front and back walls' tops and
//                     lifts out by hand (dividertray);
//   a scoop organiser a box of spaces side by side, a ramp in each so small parts slide out under a finger
//                     (smallpartstray2).
import type { Design, P2 } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { ParamDef, Params, TemplateDef } from '../types';
import { addFreePanel, addWallInsert, connectSeams, setCustomHeight, setPanelSize, setWallCorner, solve } from '../../model/ops';
import { MIN_COMPARTMENT } from '../../model/dividers';
import { minWeb } from '../../model/materials';
import { setBoxSize } from '../../model/boxSize';
import { boardBoxRect, plywoodOnly } from './boards';
import { cleanAll, cleanWith, mainTray } from './box';
import { nameAll, reseam, sheetLimits, wallsOf } from './shaped';
import { insideOf } from './boardBoxes';

type Role = (name: string, id: string) => void;
const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });
const int = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'int', min, max, default: dflt });
const rect = (w: number, h: number): P2[] => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

/** Inside or outside, for a box of boards. */
const sizeAsWord = (def: () => TemplateDef): ParamDef => ({
  key: 'sizeAs', label: 'sen.sizeAs', type: 'choice', default: 'inside',
  options: [{ value: 'inside', label: 'sen.sizeAs.inside' }, { value: 'outside', label: 'sen.sizeAs.outside' }],
  allowed: (v, p, m) => cleanWith(def(), m, p, 'sizeAs', v),
  why: () => 'sen.why.engine',
});

/** A box of boards at the words' sizes, inside or outside: its tray, or null. */
function sizedBox(d: Design, p: Params): string | null {
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height);
  const as = p.sizeAs === 'outside' ? 'outside' : 'inside';
  if (!boardBoxRect(d, W, D, H)) return null;
  const tr = mainTray(d)!;
  if (as === 'inside') d.sizeAs = 'inside';
  setBoxSize(d, tr, { w: W, d: D, h: H }, as);
  solve(d);
  return tr;
}

/** How many spaces of at least `MIN_COMPARTMENT` (and `least`) fit across `L` with boards `t` thick between them. */
const spacesIn = (L: number, t: number, least = MIN_COMPARTMENT) => Math.max(1, Math.floor((L + t) / (Math.max(least, MIN_COMPARTMENT) + t) + 1e-9));

const plywood: Pick<TemplateDef, 'materials' | 'canMake' | 'fallback' | 'status' | 'version'> = {
  version: 1,
  status: 'beta',
  materials: ['plywood'],
  canMake: plywoodOnly,
  fallback: () => 'box',
};

// --- the divider tray ---

/** How far a loose divider's ears reach past the side walls' outer faces (so the notch is inside the divider). */
const ear = (t: number) => Math.max(2, t / 2);

function generateDividerTray(d: Design, p: Params, role: Role) {
  const tr = sizedBox(d, p);
  if (!tr) return;
  const ins = insideOf(d);
  if (!ins) return;
  const t = d.material.thickness, g = d.material.clearance;
  const H = d.trays[tr].height;
  const n = Math.round(Number(p.dividers));
  const across = ins.xR - ins.xL, sp = (across - n * t) / (n + 1);
  // each divider front to back between the front and the back, through notches in their tops: its ears reach past
  // their outer faces, its foot a clearance above the base, so it rests on the notches and lifts out
  const e = ear(t), z0 = ins.zF + t + e, L = ins.zF - ins.zB + 2 * (t + e);
  const y0 = ins.floor + g;
  const ids: string[] = [];
  for (let k = 1; k <= n; k++) {
    const x = ins.xL + k * sp + (k - 1) * t;
    const id = addFreePanel(d, { frame: { o: [x, y0, z0], u: [0, 0, -1], v: [0, 1, 0] }, side: 1, outer: rect(L, H - y0) });
    if (id) ids.push(id);
  }
  solve(d);
  for (const id of ids) connectSeams(d, id);
  solve(d);
  nameAll(d, role, Object.fromEntries(ids.map((x, i) => [`divider-${i + 1}`, x])));
}

export const dividerTray: TemplateDef = {
  ...plywood,
  id: 'dividerTray',
  name: 'sen.dividerTray',
  description: 'sen.dividerTray.desc',
  word: 'sen.dividerTray',
  params: [
    num('width', 'sen.width', 50, 300, 160),
    num('depth', 'sen.depth', 50, 300, 110),
    num('height', 'sen.height', 30, 150, 45),
    sizeAsWord(() => dividerTray),
    int('dividers', 'sen.dividerCount', 1, 10, 2),
  ],
  generate: generateDividerTray,
  sentence: { main: 'sen.s.dividerTray' },
};
dividerTray.limits = (m, p) => ({
  ...sheetLimits(dividerTray, { width: 50, depth: 50, height: 30 })(m, p),
  dividers: { max: Math.max(1, Math.min(10, spacesIn(Number(p.width) - (p.sizeAs === 'outside' ? 2 * m.thickness : 0), m.thickness) - 1)), why: 'sen.why.spaceSmall' as MsgKey },
});
dividerTray.accepts = (m, p) => (cleanAll(dividerTray, m, p) ? null : 'sen.why.engineSize');

// --- the scoop organiser ---

/** The slant of each space's ramp (degrees from level), or steeper when the tray is shallow front to back. */
const SCOOP_SLANT = 35;

function generateScoopOrganiser(d: Design, p: Params, role: Role) {
  const tr = sizedBox(d, p);
  if (!tr) return;
  const ins = insideOf(d);
  if (!ins) return;
  const t = d.material.thickness;
  const n = Math.round(Number(p.spaces));
  const w = wallsOf(d);
  const H = d.trays[tr].height;
  const web = Math.max(minWeb(d.material), t);
  const W = ins.xR - ins.xL, run = ins.zF - ins.zB, sw = (W - (n - 1) * t) / n;
  // the owner (12 December 2026): two rows, the back one behind a divider with a finger dip in each space; the front
  // open, its wall low and the sides falling to it in the front row. A design saved before has one row, its front closed
  const rows = Math.round(Number(p.rows ?? 1)) === 2 ? 2 : 1;
  const open = (p.front ?? 'closed') === 'open';
  // the row line: the divider's front face, the back row a little deeper than the front
  const zr = rows === 2 ? ins.zB + run * 0.55 : ins.zB;
  const wallTop = (id?: string) => (id ? d.panels[id].frame.o[1] + d.panels[id].h : H);

  if (open && w.e0) {
    const P = d.panels[w.e0];
    // the front wall a lip, its top less than half the walls' height above the base (a web over its joints' slots)
    const lip = Math.max(Math.ceil(t + web + 8), Math.round(0.4 * P.h));
    const drop = P.h - lip;
    setCustomHeight(d, w.e0, true);
    setPanelSize(d, w.e0, undefined, lip);
    // the sides fall from full height at the row line (or a third of the way back, in one row) to the front's top
    const back = rows === 2 ? zr - t - web : ins.zF - run / 3;
    for (const e of ['e1', 'e3'] as const) {
      const S = w[e] && d.panels[w[e]];
      if (!S) continue;
      // e1 runs from the front, e3 to it; the share of its length from the front to where the fall starts
      const f = Math.max(0, Math.min(1, (ins.zF + t - back) / S.w));
      setWallCorner(d, S.id, e === 'e1' ? 'tl' : 'tr', { dx: 0, dy: -drop });
      // a point on its top where the fall starts, pushed up back to full height (the top runs tr to tl)
      const at = e === 'e1' ? 1 - f : f;
      addWallInsert(d, S.id, 'e2', at, drop * f);
    }
    reseam(d, d.trays[tr].cornerKind);
  }
  const top = wallTop(w.e0);
  // a partition's outline (back from the front, up from the base): open, it falls as the sides do
  const hFull = H - ins.floor - web, hFront = top - ins.floor - web;
  const fall = rows === 2 ? ins.zF - zr + t + web : run / 3;
  const part: P2[] = open ? [{ x: 0, y: 0 }, { x: run, y: 0 }, { x: run, y: hFull }, { x: fall, y: hFull }, { x: 0, y: hFront }] : rect(run, hFull);
  const ids: (string | null)[] = [], names: string[] = [];
  for (let i = 1; i < n; i++) {
    const x = ins.xL + i * sw + (i - 1) * t;
    ids.push(addFreePanel(d, { frame: { o: [x, ins.floor, ins.zF], u: [0, 0, -1], v: [0, 1, 0] }, side: 1, outer: part }));
    names.push(`partition-${i}`);
  }
  if (rows === 2) {
    // the row divider across, its back face at the row line, as tall as the partitions there; a finger dip from its
    // top in the middle of each space
    const h = hFull, dip = Math.min(18, 0.45 * h), dw = Math.min(30, 0.6 * sw);
    const out: P2[] = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: h }];
    for (let i = n - 1; i >= 0; i--) {
      const c = i * (sw + t) + sw / 2;
      out.push({ x: c + dw / 2, y: h }, { x: c + dw / 2 - dip * 0.25, y: h - dip }, { x: c - dw / 2 + dip * 0.25, y: h - dip }, { x: c - dw / 2, y: h });
    }
    out.push({ x: 0, y: h });
    ids.push(addFreePanel(d, { frame: { o: [ins.xL, ins.floor, zr], u: [1, 0, 0], v: [0, 1, 0] }, side: 1, outer: out }));
    names.push('row');
  }
  // a ramp in each space of the front row, from the front wall's top to the base, between the partitions (or the
  // side walls)
  const rise = top - ins.floor, runF = rows === 2 ? ins.zF - zr - t : run;
  const a = Math.max((SCOOP_SLANT * Math.PI) / 180, Math.atan(rise / (runF * 0.6)));
  // its top face meets the front wall's inside at the wall's top (boxes.py audit, 6 December 2026: its underside
  // started there, so its top stood t·cos a proud of the wall), its underside still down to the base
  const drop = t / Math.cos(a);
  const len = (rise - drop) / Math.sin(a);
  for (let i = 0; i < n; i++) {
    const x = ins.xL + i * (sw + t);
    ids.push(addFreePanel(d, { frame: { o: [x, top - drop, ins.zF], u: [1, 0, 0], v: [0, -Math.sin(a), -Math.cos(a)] }, side: 1, outer: rect(sw, len) }));
    names.push(`ramp-${i + 1}`);
  }
  solve(d);
  for (const id of ids) if (id) connectSeams(d, id);
  solve(d);
  const first: Record<string, string> = {};
  ids.forEach((id, i) => id && (first[names[i]] = id));
  nameAll(d, role, first);
}

export const scoopOrganiser: TemplateDef = {
  ...plywood,
  id: 'scoopOrganiser',
  name: 'sen.scoopOrganiser',
  description: 'sen.scoopOrganiser.desc',
  word: 'sen.scoopOrganiser',
  params: [
    num('width', 'sen.width', 80, 300, 200),
    num('depth', 'sen.depth', 60, 200, 150),
    num('height', 'sen.height', 25, 100, 40),
    sizeAsWord(() => scoopOrganiser),
    int('spaces', 'sen.nx', 2, 8, 3),
    // the owner (12 December 2026): the card's picture, two rows and an open front
    {
      key: 'rows', label: 'sen.rows', type: 'choice', default: 2,
      options: [{ value: 1, label: 'sen.scoopRows.1' }, { value: 2, label: 'sen.scoopRows.2' }],
      allowed: (v, p, m) => Number(v) === 1 || cleanWith(scoopOrganiser, m, p, 'rows', v),
      why: () => 'sen.why.engineSize',
    },
    {
      key: 'front', label: 'sen.scoopFront', type: 'choice', default: 'open',
      options: [{ value: 'open', label: 'sen.scoopFront.open' }, { value: 'closed', label: 'sen.scoopFront.closed' }],
      allowed: (v, p, m) => v === 'closed' || cleanWith(scoopOrganiser, m, p, 'front', v),
      why: () => 'sen.why.engineSize',
    },
  ],
  generate: generateScoopOrganiser,
  sentence: { main: 'sen.s.scoopOrganiser' },
};
scoopOrganiser.limits = (m, p) => ({
  ...sheetLimits(scoopOrganiser, { width: 80, depth: 60, height: 25 })(m, p),
  // every space at least 25 mm across, for a finger
  spaces: { max: Math.max(2, Math.min(8, spacesIn(Number(p.width) - 2 * m.thickness, m.thickness, 25))), why: 'sen.why.spaceSmall' as MsgKey },
});
scoopOrganiser.accepts = (m, p) => (cleanAll(scoopOrganiser, m, p) ? null : 'sen.why.engineSize');
