// Boards that stand at a slant (milestone 166, BOXES_PRESETS_PLAN.md §3): boards of their own held by tabs in angled
// slots, for plywood and 4 mm corrugated only (`boardStock`). Constructions read in boxes.py (a behaviour reference
// only) and written fresh over free boards, as the dice tower's baffles are (milestone 157).
//   a desk sign       a plate leaning back on two triangular feet slotted onto its back (desksign);
//   a slanted shelf   two sides with shelves tilted back between them, a lip at each shelf's front (displayshelf,
//                     cardholder).
import type { Design, MaterialProfile, P2, V3 } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { ParamDef, Params, TemplateDef } from '../types';
import { addFreePanel, connectSeams, solve } from '../../model/ops';
import { boardStock } from './boards';
import { cleanAll, cleanWith } from './box';
import { sheetLimits } from './shaped';

type Role = (name: string, id: string) => void;
const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });
const int = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'int', min, max, default: dflt });
const rad = (deg: number) => (deg * Math.PI) / 180;

const boards: Pick<TemplateDef, 'materials' | 'canMake' | 'fallback' | 'status' | 'version'> = {
  version: 1,
  status: 'beta',
  materials: ['plywood', 'corrugated'],
  canMake: boardStock,
  fallback: () => 'stand',
};

/** Join every board to the boards it meets, then name them. */
function joinAll(d: Design, ids: (string | null)[], role: Role, names: string[]) {
  solve(d);
  for (const id of ids) if (id) connectSeams(d, id);
  solve(d);
  ids.forEach((id, i) => id && role(names[i] ?? `part-${i + 1}`, id));
}

// --- the desk sign ---

function generateDeskSign(d: Design, p: Params, role: Role) {
  const W = Number(p.width), H = Number(p.height), a = rad(90 - Number(p.lean));
  const t = d.material.thickness;
  // the plate: its foot on the floor at the front (z = 0), leaning back at `lean` from upright, its back face the one
  // the feet stand on; v runs up the plate and back
  const v: V3 = [0, Math.sin(a), -Math.cos(a)];
  const plate = addFreePanel(d, { frame: { o: [-W / 2, 0, 0], u: [1, 0, 0], v }, side: 1, outer: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }] });
  // the feet: triangles standing front to back behind the plate, a quarter in from each end. The plate lies on the
  // front side of its plane (along u × v), so its back face is the plane itself: each foot's edge from the floor at
  // the front up to `reach` along the plate lies in it, and its floor edge runs on behind, past that edge's top
  const reach = H * 0.8;
  const top = reach * Math.sin(a), back = reach * Math.cos(a);
  const foot: P2[] = [{ x: 0, y: 0 }, { x: back + top * 0.35, y: 0 }, { x: back, y: top }];
  const feet = [-1, 1].map((s) => addFreePanel(d, { frame: { o: [s * (W / 4) - t / 2, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, side: 1, outer: foot }));
  joinAll(d, [plate, ...feet], role, ['plate', 'foot-1', 'foot-2']);
}

export const deskSign: TemplateDef = {
  ...boards,
  id: 'deskSign',
  name: 'sen.deskSign',
  description: 'sen.deskSign.desc',
  word: 'sen.deskSign',
  params: [
    num('width', 'sen.width', 80, 300, 200),
    num('height', 'sen.height', 40, 150, 70),
    { key: 'lean', label: 'sen.leanBack', type: 'choice', options: ([15, 20, 30] as const).map((x) => ({ value: x, label: `sen.lean${x}` as MsgKey })), default: 20 },
  ],
  generate: generateDeskSign,
  sentence: { main: 'sen.s.deskSign' },
};
deskSign.limits = sheetLimits(deskSign, { width: 80, height: 40 });
deskSign.accepts = (m, p) => (cleanAll(deskSign, m, p) ? null : 'sen.why.engineSize');

// --- the slanted shelf ---

/**
 * A word on the slanted shelf from milestone 172, offered on plywood only, off at its first value (an add-on). `room`
 * says why a value has no room (null when it has).
 */
function plyWord(key: string, label: MsgKey, values: readonly (string | number)[], room: (v: string | number, p: Params, m: MaterialProfile) => MsgKey | null, dflt: string | number = values[0]): ParamDef {
  return {
    key, label, type: 'choice', default: dflt, addon: { off: values[0] },
    options: values.map((v) => ({ value: v, label: `${label}.${v}` as MsgKey })),
    // (the owner, 12 December 2026: on 4 mm board too, where it builds clean)
    allowed: (v, p, m) => v === values[0] || (boardStock(m) && !room(v, p, m) && cleanWith(slantedShelf, m, p, key, v)),
    why: (v, p, m) => (!boardStock(m) ? 'sen.why.plyOnly' : room(v, p, m) ?? 'sen.why.engine'),
  };
}

/** A tier's lip heights on offer (mm above its top face). */
const LIPS = [10, 20, 30] as const;

/**
 * The lip at each tier's front (`dflt` mm, or none). Stacked, it needs room under the tier above; stepped, the tier
 * above stands behind it.
 */
const lipWord = (def: () => TemplateDef, dflt: number): ParamDef => ({
  ...plyWord('lip', 'sen.lip', ['none', ...LIPS], (v, p, m) => (lipRoom(v, p, m, def().id === 'tierRiser') ? null : 'sen.why.lipRoom'), dflt),
  allowed: (v, p, m) => v === 'none' || (boardStock(m) && lipRoom(v, p, m, def().id === 'tierRiser') && cleanWith(def(), m, p, 'lip', v)),
});

/** Room for a lip: stepped (where the steps find room, with the lip), always; stacked, under the tier above. */
const lipRoom = (v: string | number, p: Params, m: MaterialProfile, base: boolean) =>
  v === 'none' || tierStep({ ...p, lip: v }, m.thickness, base) > 0 || Number(v) + 25 <= (Number(p.height) - 30) / Math.max(1, Number(p.tiers));

/** The tiers stepping back (the owner, 12 December 2026) or stacked over each other (as before). */
const staggerWord = (def: () => TemplateDef): ParamDef => ({
  key: 'stagger', label: 'sen.stagger', type: 'choice', default: 'steps',
  options: [{ value: 'steps', label: 'sen.stagger.steps' }, { value: 'stack', label: 'sen.stagger.stack' }],
  allowed: (v, p, m) => cleanWith(def(), m, p, 'stagger', v),
  why: () => 'sen.why.engine',
});

/**
 * The owner (12 December 2026): each tier a step back from the one below it, so all stand open to the front, a
 * stadium. How far back each steps (mm), or 0 for tiers stacked over each other (as before).
 */
export function tierStep(p: Params, t: number, base = false): number {
  const n = Math.round(Number(p.tiers));
  if ((p.stagger ?? 'stack') !== 'steps' || n < 2) return 0;
  const D = Number(p.depth), H = Number(p.height), web = Math.max(3 * t, 6), back = p.back === 'back' ? t : 0;
  const tan = Math.tan(rad(Number(p.tilt))), lip = p.lip && p.lip !== 'none' ? Number(p.lip) : 0;
  const run = D - 2 * web - back;
  const lowest = lowestTier(t, base);
  // the top tier keeps two fifths of the run; less of a step where the tiers would come too close: each tier's back
  // climbs a step's slope under the next one's front, which must clear the next lip's skirt below it, and a
  // tier's dividers
  const spaces = Math.max(1, Math.round(Number(p.spaces ?? 1)));
  // (square to the tiers, as the skirt and the dividers stand)
  const need = Math.max(Math.max(3, t) + 1, spaces > 1 ? Math.max(lip, 20) : 0) + 2;
  const cos = Math.cos(rad(Number(p.tilt)));
  const most = (run * 0.6) / (n - 1);
  for (let i = 0; i <= 40; i++) {
    const step = most * (1 - i / 40);
    const highest = H - web - (run - (n - 1) * step) * tan - t;
    const gap = ((highest - lowest) / (n - 1) - step * tan) * cos - t;
    // (a step too small to show reads as the stack of before, and is built as it)
    if (gap >= need) return step >= Math.max(15, 2 * t) ? step : 0;
  }
  return 0;
}

/** The lowest tier's front: on a base, a web above the base's top. */
const lowestTier = (t: number, base: boolean) => (base ? Math.max(3 * t, 6) + 2 * t + Math.max(3, t) + 1 : 15);

function generateSlantedShelf(d: Design, p: Params, role: Role) {
  stepTiers(d, p, role, false);
}

/** The slanted shelf's tiers (and a riser's, on a base: `base`). */
function stepTiers(d: Design, p: Params, role: Role, base: boolean) {
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height), t = d.material.thickness;
  const n = Math.round(Number(p.tiers)), tilt = rad(Number(p.tilt));
  // milestone 172 (DisplayShelf's words, plywood): a lip at each tier's front, spaces across each tier, a back, sides
  // cut back along the tiers; a design saved before has none of them
  const lip = p.lip && p.lip !== 'none' ? Number(p.lip) : 0;
  const spaces = Math.max(1, Math.round(Number(p.spaces ?? 1)));
  const back = p.back === 'back', sloped = p.slope === 'sloped';
  const ids: (string | null)[] = [], names: string[] = [];
  // the tiers: tilted back, each its front a web in from the sides' front edge, the lowest a little above the floor,
  // the highest a web below their tops; each run as far back as the sides reach, less a web (and the back's board)
  const web = Math.max(3 * t, 6);
  const run0 = D - 2 * web - (back ? t : 0);
  // stepped: tier k's front k steps back, and its run that much shorter
  const step = tierStep(p, t, base);
  const runOf = (k: number) => run0 - k * step;
  const lenOf = (k: number) => runOf(k) / Math.cos(tilt), dropOf = (k: number) => runOf(k) * Math.tan(tilt);
  // on a base, the lowest tier a web above the base's top
  const lowest = lowestTier(t, base), highest = H - web - dropOf(n - 1) - t;
  const fronts: number[] = [];
  for (let k = 0; k < n; k++) fronts.push(n === 1 ? lowest : lowest + ((highest - lowest) * k) / (n - 1));
  // the sides, front to back, their inner faces W apart; sloped, their front cut back from just above the top tier's
  // lip along the tiers' slant (stepped: along the tiers' fronts, a web above each lip)
  let side: P2[] = [{ x: 0, y: 0 }, { x: D, y: 0 }, { x: D, y: H }, { x: 0, y: H }];
  if (sloped && step > 0) {
    const need = (k: number) => fronts[k] + t + Math.max(lip, 10) + web;
    const slope = (need(n - 1) - need(0)) / ((n - 1) * step);
    const y0 = Math.max(base ? 3 * t + 10 : 10, need(0) - web * slope);
    const xs = Math.min(D - web, (H - y0) / slope);
    if (y0 < H - 5 && xs > 5) side = [{ x: 0, y: 0 }, { x: D, y: 0 }, { x: D, y: H }, { x: xs, y: H }, { x: 0, y: y0 }];
  } else if (sloped) {
    const yf = fronts[n - 1] + t + Math.max(lip, 10) + web;
    const xs = Math.min(D - web, (H - yf) / Math.tan(Math.max(tilt, rad(10))));
    if (yf < H - 5 && xs > 5) side = [{ x: 0, y: 0 }, { x: D, y: 0 }, { x: D, y: H }, { x: xs, y: H }, { x: 0, y: yf }];
  }
  ids.push(addFreePanel(d, { frame: { o: [-W / 2 - t, 0, D / 2], u: [0, 0, -1], v: [0, 1, 0] }, side: 1, outer: side }));
  ids.push(addFreePanel(d, { frame: { o: [W / 2, 0, D / 2], u: [0, 0, -1], v: [0, 1, 0] }, side: 1, outer: side }));
  names.push('side-1', 'side-2');
  // v runs from a tier's front edge back and up; n, its upper face's normal, up and forward
  const v: V3 = [0, Math.sin(tilt), -Math.cos(tilt)];
  const nUp: V3 = [0, Math.cos(tilt), Math.sin(tilt)];
  const sw = (W - (spaces - 1) * t) / spaces;
  for (let k = 0; k < n; k++) {
    const len = lenOf(k);
    const o: V3 = [-W / 2, fronts[k], D / 2 - web - k * step];
    ids.push(addFreePanel(d, { frame: { o, u: [1, 0, 0], v }, side: 1, outer: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: len }, { x: 0, y: len }] }));
    names.push(`tier-${k + 1}`);
    if (lip) {
      // standing square to the tier at its front, over its front end, as tall as the tier and the lip, and a skirt
      // below the tier so the tier's slots in it have board round them
      const sk = Math.max(3, t) + 1;
      const lo: V3 = [o[0], o[1] - nUp[1] * sk, o[2] - nUp[2] * sk];
      ids.push(addFreePanel(d, { frame: { o: lo, u: [1, 0, 0], v: nUp }, side: 1, outer: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: sk + t + lip }, { x: 0, y: sk + t + lip }] }));
      names.push(`lip-${k + 1}`);
    }
    // dividers standing square on the tier, front to back, as tall as the lip (or 20 mm)
    const dh = Math.max(lip, 20);
    // stepped: only along the part the next tier leaves open, short of its lip (or its front)
    const open = k < n - 1 && step > 0 ? (fronts[k + 1] - fronts[k]) * Math.sin(tilt) + step * Math.cos(tilt) - (lip ? t + 1 : 1) : len;
    const dl = Math.min(len, open);
    for (let i = 1; i < spaces; i++) {
      const x = -W / 2 + i * sw + (i - 1) * t;
      const base: V3 = [x, o[1] + nUp[1] * t, o[2] + nUp[2] * t];
      ids.push(addFreePanel(d, { frame: { o: base, u: v, v: nUp }, side: 1, outer: [{ x: 0, y: 0 }, { x: dl, y: 0 }, { x: dl, y: dh }, { x: 0, y: dh }] }));
      names.push(`divider-${k + 1}-${i}`);
    }
  }
  if (back) {
    // between the sides, the tiers' back ends against its front face, a web in from the sides' back edges
    ids.push(addFreePanel(d, { frame: { o: [-W / 2, 0, -D / 2 + web], u: [1, 0, 0], v: [0, 1, 0] }, side: -1, outer: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }] }));
    names.push('back');
  }
  if (base) {
    // level between the sides, a skirt above the floor so its slots in the sides have board round them, from a web
    // in from their front to the back's front face (or a web in from their back)
    const sk = Math.max(3, t) + 1, z0 = D / 2 - web, z1 = -D / 2 + web + (back ? t : 0);
    ids.push(addFreePanel(d, { frame: { o: [-W / 2, sk, z0], u: [1, 0, 0], v: [0, 0, -1] }, side: 1, outer: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: z0 - z1 }, { x: 0, y: z0 - z1 }] }));
    names.push('base');
  }
  joinAll(d, ids, role, names);
}

export const slantedShelf: TemplateDef = {
  ...boards,
  id: 'slantedShelf',
  name: 'sen.slantedShelf',
  description: 'sen.slantedShelf.desc',
  word: 'sen.slantedShelf',
  params: [
    num('width', 'sen.width', 60, 300, 200),
    num('depth', 'sen.depth', 60, 250, 160),
    // milestone 171: tall enough that its tiers read as a shelf, not a box
    num('height', 'sen.height', 120, 300, 200),
    int('tiers', 'sen.tiers', 2, 5, 4),
    { key: 'tilt', label: 'sen.tilt', type: 'choice', options: ([10, 15, 20, 25, 30, 35] as const).map((x) => ({ value: x, label: `sen.tilt${x}` as MsgKey })), default: 15 },
    // milestone 172 (BOXES_PLYWOOD_PLAN.md §2.3, boxes.py's DisplayShelf), plywood only
    lipWord(() => slantedShelf, 20),
    plyWord('spaces', 'sen.tierSpaces', [1, 2, 3, 4], (v, p) => ((Number(p.width) - (Number(v) - 1) * 8) / Number(v) < 30 ? 'sen.why.spaceSmall' : null)),
    plyWord('back', 'sen.back', ['none', 'back'], () => null, 'back'),
    plyWord('slope', 'sen.slopeSides', ['none', 'sloped'], () => null, 'sloped'),
    staggerWord(() => slantedShelf),
  ],
  generate: generateSlantedShelf,
  sentence: { main: 'sen.s.slantedShelf' },
};
slantedShelf.limits = sheetLimits(slantedShelf, { width: 60, depth: 60, height: 120 });
slantedShelf.accepts = (m, p) => (cleanAll(slantedShelf, m, p) ? null : 'sen.why.engineSize');

// --- the tiered riser (the owner, 12 December 2026: the Showcase card's picture) ---

/** A stepped display riser: a base, sloped sides, a back and tiers stepping back with a lip at each front. */
export const tierRiser: TemplateDef = {
  ...boards,
  id: 'tierRiser',
  name: 'sen.tierRiser',
  description: 'sen.tierRiser.desc',
  word: 'sen.tierRiser',
  params: [
    num('width', 'sen.width', 80, 300, 180),
    num('depth', 'sen.depth', 80, 250, 140),
    num('height', 'sen.height', 60, 250, 120),
    int('tiers', 'sen.tiers', 2, 6, 4),
    { key: 'tilt', label: 'sen.tilt', type: 'choice', options: ([15, 20, 25, 30, 35] as const).map((x) => ({ value: x, label: `sen.tilt${x}` as MsgKey })), default: 15, allowed: (v, p, m) => cleanWith(tierRiser, m, p, 'tilt', v), why: () => 'sen.why.engineSize' },
    lipWord(() => tierRiser, 10),
    plyWord('spaces', 'sen.tierSpaces', [1, 2, 3, 4], (v, p) => ((Number(p.width) - (Number(v) - 1) * 8) / Number(v) < 30 ? 'sen.why.spaceSmall' : null)),
    plyWord('back', 'sen.back', ['none', 'back'], () => null, 'back'),
    plyWord('slope', 'sen.slopeSides', ['none', 'sloped'], () => null, 'sloped'),
    { ...staggerWord(() => tierRiser), allowed: (v, p, m) => v === 'steps' && cleanWith(tierRiser, m, p, 'stagger', v) },
  ],
  generate: (d, p, role) => stepTiers(d, p, role, true),
  sentence: { main: 'sen.s.tierRiser' },
};
tierRiser.limits = sheetLimits(tierRiser, { width: 80, depth: 80, height: 60 });
tierRiser.accepts = (m, p) => (cleanAll(tierRiser, m, p) ? null : 'sen.why.engineSize');
