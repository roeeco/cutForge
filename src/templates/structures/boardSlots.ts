// Slotted boards (milestone 165, BOXES_PRESETS_PLAN.md §3): boards of their own, none grown off another, held by
// half-slots where they cross and by tabs in slots where one stands on another's face; no box, no base. For plywood
// and 4 mm corrugated only (`boardStock`). Constructions read in boxes.py (a behaviour reference only) and written
// fresh over the free boards of the shape modeller (`addFreePanel`, `connectSeams`).
//   a laptop stand  two wedges crossing in an X, the laptop on their sloped tops against a lip (laptopstand);
//   a grid insert   boards crossing in half-slots, a grid of spaces with no box, to drop into one (trayinsert);
//   a shelf         two sides, level shelves between them and a back (storageshelf, wallrack);
//   a bottle rack   a front and a back with a row of round holes, for necks and bodies, held apart by two rails
//                   (bottlestack, winerack).
import type { Design, MaterialProfile, P2, V3 } from '../../model/types';
import polygonClipping from 'polygon-clipping';
import type { MsgKey } from '../../i18n';
import type { ParamDef, Params, TemplateDef } from '../types';
import { SPACES_MAX } from '../types';
import { addDetail, addFreePanel, connectSeams, solve } from '../../model/ops';
import { MIN_COMPARTMENT } from '../../model/dividers';
import { minWeb } from '../../model/materials';
import { boardStock } from './boards';
import { addStack, stackLeast } from '../../model/stack';
import { cleanAll, cleanWith } from './box';
import { sheetLimits } from './shaped';

type Role = (name: string, id: string) => void;
const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });
const int = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'int', min, max, default: dflt });

/** A board standing upright on the floor, `o` its first corner, running along `u` (level), its outline in (along, up). */
function upright(d: Design, o: V3, u: V3, outer: P2[]): string | null {
  return addFreePanel(d, { frame: { o, u, v: [0, 1, 0] }, side: 1, outer });
}

/** A board lying level at height `y` (its underside), its corner at (x, z), `w` along x and `dz` along z. */
function level(d: Design, x: number, y: number, z: number, w: number, dz: number): string | null {
  return addFreePanel(d, { frame: { o: [x, y, z + dz], u: [1, 0, 0], v: [0, 0, -1] }, side: 1, outer: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: dz }, { x: 0, y: dz }] });
}

const rect = (w: number, h: number): P2[] => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

/** Join every board to the boards it meets (half-slots, tabs in slots), then name them in order. */
function joinAll(d: Design, ids: (string | null)[], role: Role, names: string[]) {
  solve(d);
  for (const id of ids) if (id) connectSeams(d, id);
  solve(d);
  ids.forEach((id, i) => id && role(names[i] ?? `part-${i + 1}`, id));
}

const boards: Pick<TemplateDef, 'materials' | 'canMake' | 'fallback' | 'status' | 'version'> = {
  version: 1,
  status: 'beta',
  materials: ['plywood', 'corrugated'],
  canMake: boardStock,
  fallback: () => 'box',
};

// --- the laptop stand ---

/** The wedge of a laptop stand: its length along the floor, and its height at the back and at the front. */
function wedge(depth: number, angle: number, lip: number) {
  const a = (angle * Math.PI) / 180;
  // under the laptop's diagonal: the two wedges cross under its middle, each along a diagonal of its footprint
  const run = Math.SQRT2 * depth * Math.cos(a);
  const low = 12, rise = depth * Math.sin(a);
  return { run, low, rise, lip };
}

/**
 * The owner (12 December 2026, the card's picture): two X-shaped side plates standing apart, the laptop on their
 * sloped top ends; a rail across those ends at the front (rising past the slope as a lip the laptop rests against)
 * and one at the back. The rails stand square to the slope, so they drop onto the plates in half-slots at an angle
 * (`crossAny`). Plate outline: (s back from the front foot, y up), with the slope's line and the rails' places.
 */
export function laptopX(depth: number, angle: number, t: number) {
  const a = (angle * Math.PI) / 180;
  const span = 0.75 * depth * Math.cos(a);
  const aw = Math.max(28, 6 * t + 10, depth / 6), m = aw;
  const sF = m, sB = m + span, Lf = sB + m;
  const yF = Math.max(50, 0.4 * depth), yB = yF + span * Math.tan(a);
  const surface = (s: number) => yF + (s - sF) * Math.tan(a);
  // an arm: a band `aw` wide along the line from p to q, run past both ends
  const arm = (p: P2, q: P2): [number, number][] => {
    const L = Math.hypot(q.x - p.x, q.y - p.y), ux = (q.x - p.x) / L, uy = (q.y - p.y) / L, nx = -uy * (aw / 2), ny = ux * (aw / 2);
    const P0 = { x: p.x - ux * aw, y: p.y - uy * aw }, Q0 = { x: q.x + ux * aw, y: q.y + uy * aw };
    return [[P0.x + nx, P0.y + ny], [Q0.x + nx, Q0.y + ny], [Q0.x - nx, Q0.y - ny], [P0.x - nx, P0.y - ny]];
  };
  const A = arm({ x: aw * 0.6, y: 0 }, { x: sB, y: yB }), B = arm({ x: Lf - aw * 0.6, y: 0 }, { x: sF, y: yF });
  // inside the footprint, above the floor, under the slope's line
  const clip: [number, number][] = [[0, 0], [Lf, 0], [Lf, surface(Lf)], [0, surface(0)]];
  const res = polygonClipping.intersection(polygonClipping.union([A], [B]), [clip]);
  const ring = res[0]?.[0] ?? [];
  const outline: P2[] = ring.slice(0, -1).map(([x, y]) => ({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }));
  return { outline, sF, sB, Lf, yF, yB, a, aw, surface, ok: res.length === 1 && res[0].length === 1 };
}

function generateLaptopX(d: Design, p: Params, role: Role) {
  const t = d.material.thickness;
  const W = Number(p.width ?? 220), lip = Number(p.lip);
  const X = laptopX(Number(p.depth), Number(p.angle), t);
  if (!X.ok) return;
  // the plates: front (s = 0) at z = Lf / 2, running back; their inner faces W apart
  const ids: (string | null)[] = [];
  for (const sx of [-1, 1]) ids.push(addFreePanel(d, { frame: { o: [sx < 0 ? -W / 2 - t : W / 2, 0, X.Lf / 2], u: [0, 0, -1], v: [0, 1, 0] }, side: 1, outer: X.outline }));
  // the rails: square to the slope, past the plates by a web each side; their foot inside the arm, the front one up
  // past the slope by the lip, the back one a little short of it
  const over = Math.max(12, 3 * t), Wr = W + 2 * t + 2 * over;
  const up: V3 = [0, Math.cos(X.a), Math.sin(X.a)];
  const rail = (s: number, below: number, above: number) => {
    const z = X.Lf / 2 - s, y = X.surface(s);
    const o: V3 = [-Wr / 2, y - below * up[1], z - below * up[2]];
    return addFreePanel(d, { frame: { o, u: [1, 0, 0], v: up }, side: 1, outer: rect(Wr, below + above) });
  };
  const below = Math.min(X.aw * 0.6, 20);
  ids.push(rail(X.sF, below, lip), rail(X.sB, below, 0));
  joinAll(d, ids, role, ['side-1', 'side-2', 'rail-front', 'rail-back']);
}

function generateLaptopStand(d: Design, p: Params, role: Role) {
  // (the X on plywood and 4 mm board only: its rails cross the plates at a slant)
  if ((p.form ?? 'wedges') === 'x' && boardStock(d.material)) return generateLaptopX(d, p, role);
  const { run, low, rise, lip } = wedge(Number(p.depth), Number(p.angle), Number(p.lip));
  const nub = Math.max(10, 3 * d.material.thickness);
  // along the wedge: the front's lip, then the sloped top up to the back
  const at = (x: number) => low + (rise * x) / run;
  const outer: P2[] = [{ x: 0, y: 0 }, { x: run, y: 0 }, { x: run, y: at(run) }, { x: nub, y: at(nub) }, { x: nub, y: at(nub) + lip }, { x: 0, y: at(nub) + lip }];
  const ids = [-45, 45].map((deg) => {
    const r = (deg * Math.PI) / 180;
    const u: V3 = [Math.sin(r), 0, -Math.cos(r)];
    // from the front (z +) to the back (z -), the two crossing at the origin
    return upright(d, [(-u[0] * run) / 2, 0, (-u[2] * run) / 2], u, outer);
  });
  joinAll(d, ids, role, ['wedge-1', 'wedge-2']);
}

export const laptopStand: TemplateDef = {
  ...boards,
  id: 'laptopStand',
  name: 'sen.laptopStand',
  description: 'sen.laptopStand.desc',
  word: 'sen.laptopStand',
  params: [
    num('depth', 'sen.laptopDepth', 150, 350, 240),
    { key: 'angle', label: 'tpl.angle', type: 'choice', options: ([10, 15, 20, 25] as const).map((a) => ({ value: a, label: `sen.tilt${a}` as MsgKey })), default: 15 },
    num('lip', 'sen.lipHeight', 6, 30, 12),
    // the owner (12 December 2026): X-shaped side plates joined by two rails, the card's picture; the crossed wedges
    // of before a word away
    {
      key: 'form', label: 'sen.laptopForm', type: 'choice', default: 'x',
      options: [{ value: 'x', label: 'sen.laptopForm.x' }, { value: 'wedges', label: 'sen.laptopForm.wedges' }],
      allowed: (v, p, m) => v === 'wedges' || (boardStock(m) && cleanWith(laptopStand, m, p, 'form', v)),
      why: (_v, _p, m) => (boardStock(m) ? 'sen.why.engineSize' : 'sen.why.plyOnly'),
    },
    { key: 'width', label: 'sen.laptopWidth', type: 'number', unit: 'mm', min: 120, max: 300, default: 220, when: (p, m) => (p.form ?? 'wedges') === 'x' && boardStock(m) },
  ],
  generate: generateLaptopStand,
  sentence: { main: 'sen.s.laptopStand' },
};
laptopStand.limits = sheetLimits(laptopStand, { depth: 150 });
laptopStand.accepts = (m, p) => (cleanAll(laptopStand, m, p) ? null : 'sen.why.engineSize');

// --- the grid insert ---
// PACXIO_PORT_PLAN.md §3.7: pacxio's divider (a card divider kit) is this grid on folding card and corrugated: two
// sets of strips with half-height slots, one set slotted from the top, the other from the bottom. Offered here on card
// and on corrugated of any thickness as well as on plywood; its slots are the board's thickness and the material's
// clearance wide (the clearance calibrated on the cutter; pacxio's 0.3 is a die-cutting start value).

/** Plywood and 4 mm board, as the other slotted boards; and card and thin corrugated, as pacxio's divider. */
const gridStock = (m: MaterialProfile) => boardStock(m) || m.kind === 'card' || m.kind === 'corrugated';

/** How many spaces of at least `MIN_COMPARTMENT` fit across `L` with boards `t` thick between them. */
const mostSpaces = (L: number, t: number) => Math.max(1, Math.min(SPACES_MAX, Math.floor((L + t) / (MIN_COMPARTMENT + t) + 1e-9)));

function generateGridInsert(d: Design, p: Params, role: Role) {
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height), t = d.material.thickness;
  const nx = Math.round(Number(p.nx)), ny = Math.round(Number(p.ny));
  const ids: (string | null)[] = [], names: string[] = [];
  // boards running front to back, between the spaces across; and boards running across, between the rows
  const cw = (W - (nx - 1) * t) / nx, cd = (D - (ny - 1) * t) / ny;
  for (let i = 1; i < nx; i++) {
    const x = -W / 2 + i * cw + (i - 1) * t;
    ids.push(upright(d, [x, 0, D / 2], [0, 0, -1], rect(D, H)));
    names.push(`across-${i}`);
  }
  for (let j = 1; j < ny; j++) {
    // its board runs forward from its face (+z): the face a space and a board behind the last one's
    const z = D / 2 - j * (cd + t);
    ids.push(upright(d, [-W / 2, 0, z], [1, 0, 0], rect(W, H)));
    names.push(`row-${j}`);
  }
  joinAll(d, ids, role, names);
}

export const gridInsert: TemplateDef = {
  ...boards,
  materials: ['plywood', 'corrugated', 'card'],
  canMake: gridStock,
  id: 'gridInsert',
  name: 'sen.gridInsert',
  description: 'sen.gridInsert.desc',
  word: 'sen.gridInsert',
  params: [
    num('width', 'sen.width', 40, 300, 150),
    num('depth', 'sen.depth', 40, 300, 100),
    num('height', 'sen.height', 15, 150, 40),
    int('nx', 'sen.nx', 2, SPACES_MAX, 3),
    int('ny', 'sen.ny', 2, SPACES_MAX, 2),
  ],
  generate: generateGridInsert,
  sentence: { main: 'sen.s.gridInsert' },
};
gridInsert.limits = (m: MaterialProfile, p: Params) => ({
  nx: { max: mostSpaces(Number(p.width), m.thickness), why: 'sen.why.spaceSmall' as MsgKey },
  ny: { max: mostSpaces(Number(p.depth), m.thickness), why: 'sen.why.spaceSmall' as MsgKey },
});
gridInsert.accepts = (m, p) => (cleanAll(gridInsert, m, p) ? null : 'sen.why.engineSize');

// --- the shelf ---

function generateShelf(d: Design, p: Params, role: Role) {
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height), t = d.material.thickness;
  const n = Math.round(Number(p.shelves));
  const ids: (string | null)[] = [], names: string[] = [];
  // the sides, standing front to back, their inner faces W apart
  ids.push(upright(d, [-W / 2 - t, 0, D / 2], [0, 0, -1], rect(D, H)), upright(d, [W / 2, 0, D / 2], [0, 0, -1], rect(D, H)));
  names.push('side-1', 'side-2');
  // the back, between the sides, set in from their back edges (and the top shelf down from their tops) by a web, so
  // the slots that hold it are not at an edge
  const web = Math.max(minWeb(d.material), t);
  ids.push(upright(d, [-W / 2, 0, -D / 2 + web], [1, 0, 0], rect(W, H)));
  names.push('back');
  // the shelves, evenly from a little above the floor to the top, between the sides and in front of the back
  const bottom = Math.max(10, 3 * t), top = H - t - web;
  // milestone 172 (StorageRack): a rack keeps its lowest and highest shelves and has a pair of rails at each level
  // between, one on each side, for trays and boxes with floors of their own to slide in on
  const rails = p.rails === 'rails' && n >= 3;
  const rw = Math.max(10, Math.min(Number(p.rail) || 30, W / 3));
  for (let k = 0; k < n; k++) {
    const y = bottom + ((top - bottom) * k) / (n - 1);
    const z = -D / 2 + web + t, dz = D - web - t;
    if (rails && k > 0 && k < n - 1) {
      ids.push(level(d, -W / 2, y, z, rw, dz), level(d, W / 2 - rw, y, z, rw, dz));
      names.push(`rail-${k}-1`, `rail-${k}-2`);
      continue;
    }
    ids.push(level(d, -W / 2, y, z, W, dz));
    names.push(`shelf-${k + 1}`);
  }
  // milestone 177: a rack that stacks has feet under its sides and back and tongues on their tops (their ends free)
  if (rails && p.stack === 'feet') addStack(d, ids.slice(0, 3), 0);
  joinAll(d, ids, role, names);
}

export const shelf: TemplateDef = {
  ...boards,
  id: 'shelf',
  name: 'sen.shelf',
  description: 'sen.shelf.desc',
  word: 'sen.shelf',
  params: [
    num('width', 'sen.width', 60, 300, 200),
    num('depth', 'sen.depth', 40, 250, 100),
    // milestone 171: never lower than a shelf with room to put something on it (picked from a 45 mm box, it was a stack of boards)
    num('height', 'sen.height', 120, 300, 200),
    int('shelves', 'sen.shelves', 2, 5, 3),
    // milestone 172 (BOXES_PLYWOOD_PLAN.md §2, boxes.py's StorageRack): rails between the lowest and highest shelves, on plywood
    {
      key: 'rails', label: 'sen.rails', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.rails.none' }, { value: 'rails', label: 'sen.rails.rails' }],
      allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && Number(p.shelves) >= 3 && cleanAll(shelf, m, { ...p, rails: v })),
      why: (_v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : Number(p.shelves) < 3 ? 'sen.why.railsLevels' : 'sen.why.engine'),
    },
    { key: 'rail', label: 'sen.rail', type: 'number', unit: 'mm', min: 10, max: 60, default: 30, when: (p) => p.rails === 'rails' },
    // milestone 177 (StorageRack's stackable edges): feet under the rack's sides and back and tongues on their tops,
    // so racks stack; on a rack, on plywood
    {
      key: 'stack', label: 'sen.stack', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.stack.none' }, { value: 'feet', label: 'sen.stack.feet' }],
      allowed: (v, p, m) => v === 'none' || (m.kind === 'plywood' && p.rails === 'rails' && Number(p.shelves) >= 3 && Math.min(Number(p.width), Number(p.depth)) >= stackLeast(m) && cleanAll(shelf, m, { ...p, stack: v })),
      why: (_v, p, m) => (m.kind !== 'plywood' ? 'sen.why.plyOnly' : p.rails !== 'rails' || Number(p.shelves) < 3 ? 'sen.why.stackRack' : Math.min(Number(p.width), Number(p.depth)) < stackLeast(m) ? 'sen.why.stackRoom' : 'sen.why.engine'),
    },
  ],
  generate: generateShelf,
  sentence: { main: 'sen.s.shelf' },
};
shelf.limits = sheetLimits(shelf, { width: 60, depth: 40, height: 120 });
shelf.accepts = (m, p) => (cleanAll(shelf, m, p) ? null : 'sen.why.engineSize');

// --- the bottle rack ---

/** The holes a bottle rack's boards have room for across `W`: bodies `body` across, with a web between and round them. */
const bottlesIn = (W: number, body: number, web: number) => Math.max(0, Math.floor((W - web) / (body + web)));

function generateBottleRack(d: Design, p: Params, role: Role) {
  const n = Math.round(Number(p.bottles)), body = Number(p.body), neck = Math.max(20, Math.round(body * 0.42));
  const t = d.material.thickness, web = Math.max(8, 3 * t);
  const W = n * body + (n + 1) * web, H = body + 2 * web + 20, D = Number(p.depth);
  const ids: (string | null)[] = [], names: string[] = [];
  // the front holds the necks, the back the bodies, the holes at one height so a bottle lies level
  // each board's material towards the inside: the front from D/2 − t to D/2, the back from −D/2 to −D/2 + t
  const front = upright(d, [-W / 2, 0, D / 2 - t], [1, 0, 0], rect(W, H));
  const back = upright(d, [-W / 2, 0, -D / 2], [1, 0, 0], rect(W, H));
  ids.push(front, back);
  names.push('front', 'back');
  const cy = 20 + web + body / 2;
  for (let i = 0; i < n; i++) {
    const cx = web + body / 2 + i * (body + web);
    if (front) addDetail(d, front, 'circle', 'cut', cx, cy, neck, neck);
    if (back) addDetail(d, back, 'circle', 'cut', cx, cy, body, body);
  }
  // two rails under the holes, between the boards, holding them apart
  const rail = Math.min(40, 20 + web - 2);
  for (const [k, x] of [[1, -W / 2 + web], [2, W / 2 - web - rail]] as const) {
    ids.push(level(d, x, 20 + web / 2 - t, -D / 2 + t, rail, D - 2 * t));
    names.push(`rail-${k}`);
  }
  joinAll(d, ids, role, names);
}

export const bottleRack: TemplateDef = {
  ...boards,
  id: 'bottleRack',
  name: 'sen.bottleRack',
  description: 'sen.bottleRack.desc',
  word: 'sen.bottleRack',
  params: [
    int('bottles', 'sen.bottles', 1, 6, 3),
    num('body', 'sen.bottleBody', 50, 100, 78),
    num('depth', 'sen.depth', 100, 300, 180),
  ],
  generate: generateBottleRack,
  sentence: { main: 'sen.s.bottleRack' },
};
// as many bottles as one sheet's width holds
bottleRack.limits = (m: MaterialProfile, p: Params) => {
  const web = Math.max(8, 3 * m.thickness);
  return { bottles: { max: Math.max(1, Math.min(6, bottlesIn(Math.min(m.sheetW, m.sheetH) - 10, Number(p.body), web))), why: 'sen.why.sheet' as MsgKey } };
};
bottleRack.accepts = (m, p) => (cleanAll(bottleRack, m, p) ? null : 'sen.why.engineSize');
