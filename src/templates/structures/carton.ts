// The sentence's folding structures (milestone 96, SENTENCE_BUILDER_PLAN.md
// S3): *a carton* (a tube whose ends close: a tuck or four flaps on top; a
// tuck, a snap-lock or four flaps underneath) and *a sleeve* (the tube with
// both ends open). Card and thin corrugated only; on a board that does not
// fold, a carton becomes a box with a lid that lifts off.
import { CRASH_LOCK_OFFERED } from '../../model/cartons';
import type { Design, MaterialProfile, TrayBottom, TrayTop } from '../../model/types';
import { SIZE_MAX, SIZE_MIN, SPACES_MAX, type Limit, type ParamDef, type Params, type TemplateDef } from '../types';
import { addRootPanel, addTray, addWallInsert, autoConnect, createDesign, growPanel, setClosure, solve } from '../../model/ops';
import { closingFlaps } from '../../model/foldChecks';
import { trayRing } from '../../model/cartons';
import { topLidId } from '../../model/cartons';
import { HANGER, sleeveNotch, TEAR } from '../../model/cartonRules';
import { boxSize, setBoxSize, type SizeAs } from '../../model/boxSize';
import { holeRecipe } from '../../easy/recipes';
import { cleanAll, cleanWith, frontWall, mainTray, nameRoles } from './box';
import { sheetLimit } from '../../sentence/resolve';
import { foldsAsCarton } from '../../model/materials';
import { cartonEnds } from './cartonEnds';

export { cartonEnds };

/** A carton (milestone 68): an open base, its walls one strip glued at one corner, its ends closed. The golden designs are made with this. */
export function cartonDesign(m: MaterialProfile, top: TrayTop, bottom: TrayBottom, w = 80, d0 = 55, h = 100): Design {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, w, d0);
  addTray(d, base, h, { base: 'open', top, bottom });
  autoConnect(d);
  return d;
}

/**
 * A carton end this board makes (C2): shipping flaps on corrugated only; every other end on board thin enough to tuck.
 * The crash-lock bottom on card that folds and on any corrugated (pacxio's `crashlock_rsc`), while it is offered.
 */
const endOk = (v: string | number, m: MaterialProfile) => (v === 'open' ? true : v === 'rsc' || v === 'overlap' || v === 'full' ? m.kind === 'corrugated' : v === 'crash' ? CRASH_LOCK_OFFERED && (m.kind === 'corrugated' || (m.kind === 'card' && foldsAsCarton(m, 0))) : v === 'gable' ? (m.kind === 'card' && foldsAsCarton(m, 0)) || (m.kind === 'corrugated' && folds(m, 4)) : folds(m, 2));

/** Folds: card, and corrugated thin enough to tuck. */
// (milestone 116: card up to 1 mm; greyboard is card, and does not fold into a carton)
const folds = (m: MaterialProfile, most: number) => foldsAsCarton(m, most);

function sizeParams(h: number): ParamDef[] {
  return [
    { key: 'width', label: 'sen.width', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: 80, affects: ['walls'] },
    { key: 'depth', label: 'sen.depth', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: 55, affects: ['walls'] },
    { key: 'height', label: 'sen.height', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: h, affects: ['walls'] },
    {
      key: 'sizeAs', label: 'sen.sizeAs', type: 'choice', default: 'inside',
      options: [{ value: 'inside', label: 'sen.sizeAs.inside' }, { value: 'outside', label: 'sen.sizeAs.outside' }, { value: 'crease', label: 'sen.sizeAs.crease' }],
      allowed: (v, p, m) => cleanWith(defOf(p), m, p, 'sizeAs', v),
      why: () => 'sen.why.engine',
    },
  ];
}

const window: ParamDef = {
  key: 'window', label: 'sen.window', type: 'choice', default: 'none', addon: { off: 'none' },
  options: [{ value: 'none', label: 'sen.window.none' }, { value: 'circle', label: 'sen.window.circle' }, { value: 'rect', label: 'sen.window.rect' }],
  allowed: (v, p, m) => v === 'none' || (Number(p.height) >= 30 && cleanWith(defOf(p), m, p, 'window', v)),
  why: () => 'sen.why.window',
  affects: ['walls'],
};
const defOf = (p: Params): TemplateDef => ('top' in p ? carton : sleeve);

/**
 * After pacxio's sleeve (`styles/sleeve.py`, its `pull`): a half-round thumb notch in the middle of the front's top edge,
 * or the front's and the back's (`sleeveNotch`), to push out what the sleeve holds.
 */
const pull: ParamDef = {
  key: 'pull', label: 'sen.pull', type: 'choice', default: 'none', addon: { off: 'none' },
  options: [{ value: 'none', label: 'sen.pull.none' }, { value: 'front', label: 'sen.pull.front' }, { value: 'both', label: 'sen.pull.both' }],
  allowed: (v, p, m) => v === 'none' || cleanWith(sleeve, m, p, 'pull', v),
  why: () => 'sen.why.engine',
  affects: ['walls'],
};

/** The sizes' ends: as large as one sheet takes, found by building (as the box's). */
function sizeLimits(def: TemplateDef) {
  return (m: MaterialProfile, p: Params): Record<string, Limit> => {
    const out: Record<string, Limit> = {};
    for (const key of ['width', 'depth', 'height'] as const)
      Object.defineProperty(out, key, {
        enumerable: true,
        get: () => {
          const ck = JSON.stringify([def.id, m, { ...p, [key]: null }, key]);
          // a gable top (C4) needs some depth: its roofs' glue flaps would overlap the peaks in the flat on a shallow box (more
          // on corrugated, whose flaps are wider)
          const lo = key === 'depth' && p.top === 'gable' ? gableMinDepth(m) : 20;
          return sheetLimit(ck, lo, Math.min(m.sheetW, m.sheetH) - 10, (x) => cleanWith(def, m, { ...p, [key]: x }, key, x), lo, 'sen.why.sheet', lo > 20 ? lo : undefined);
        },
      });
    return out;
  };
}

/** The shallowest box a gable top is offered on (mm, inside), on card. */
export const GABLE_MIN_DEPTH = 50;
/**
 * On this board (FEFCO 0217, the owner's list: corrugated too): card's 50 mm; corrugated's glue flaps are wider and
 * overlap the peaks until 64 + 4t (found by building, `tests/c4.test.ts`).
 */
export const gableMinDepth = (m: Pick<MaterialProfile, 'kind' | 'thickness'>) => (m.kind === 'corrugated' ? Math.ceil(64 + 4 * m.thickness) : GABLE_MIN_DEPTH);

/**
 * A gable top (milestone C4): the side walls peaked to a ridge half the
 * depth above their tops (45° roofs), a roof folded off the front and the back
 * walls' tops, glued to the peaks and stopping just short of the ridge (the
 * two would collide where they meet), each with a handle slot near it.
 */
function gableTop(d: Design, tray: string) {
  const t = d.trays[tray];
  const ring = trayRing(d, t);
  const o = boxSize(d, tray, 'outside');
  if (!o) return;
  const run = o.d / 2, th = d.material.thickness;
  for (const r of ring.filter((x) => x.edge === 'e1' || x.edge === 'e3')) addWallInsert(d, r.wall, 'e2', 0.5, run);
  autoConnect(d);
  const S = Math.hypot(run, run) - 3 * th - 1;
  for (const r of ring.filter((x) => x.edge === 'e0' || x.edge === 'e2')) {
    const g = growPanel(d, r.wall, 'e2', { height: S, angle: 135, dir: 'up', kind: 'fold' });
    const P = g && d.panels[g.panelId];
    if (P) holeRecipe(d, P.id, 'roundrect', P.w / 2, P.h - 12, Math.min(40, P.w * 0.4), 10);
  }
  autoConnect(d);
}

function generateTube(d: Design, p: Params, ends: { top?: TrayTop; bottom?: TrayBottom; topWall?: 'front' }, role: (name: string, id: string) => void, hanger: 'euro' | 'round' | null = null) {
  const as = (p.sizeAs as SizeAs) ?? 'inside';
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height);
  const base = addRootPanel(d, -W / 2, D / 2, W, D);
  addTray(d, base, H, { base: 'open', ...ends });
  autoConnect(d);
  const tray = mainTray(d)!;
  if (as !== 'outside') d.sizeAs = as;
  setBoxSize(d, tray, { w: W, d: D, h: H }, as);
  const t = d.trays[tray];
  // a tuck top turned front to back (L5): its lid off the front, or its header on the front
  if (ends.topWall && t.top === 'tuck') t.topWall = ends.topWall;
  // a hanger carton (after pacxio): a header on the back, the tuck top off the front
  if (hanger && t.top === 'tuck') {
    t.hanger = { h: HANGER.h, hole: hanger, ...(p.hangFold === 'folded' ? { folded: true } : {}) };
    autoConnect(d);
  }
  // a tear strip (after pacxio): two perforations around the body, a pull tab on the front
  if (p.tear === 'strip') {
    t.tear = { w: TEAR.w };
    autoConnect(d);
  }
  const top = t.top === 'tuck' ? topLidId(t) : null;
  if (top && d.panels[top] && (p.thumb === 'notch' || p.dust === 'without')) setClosure(d, top, { style: 'tuck', ...(p.thumb === 'notch' ? { thumb: true } : {}), ...(p.dust === 'without' ? { dust: false } : {}) });
  if (p.top === 'gable') gableTop(d, tray);
  const front = frontWall(d, tray);
  const fw = front ? d.panels[front] : null;
  if (fw && p.window && p.window !== 'none') {
    // in the middle of what the front shows once closed: under the lid's tuck that comes down behind it (a window over
    // the tuck shows the flap, not what the box holds)
    solve(d);
    const tuck = closingFlaps(d).filter((f) => f.panel === fw.id && f.kind !== 'end');
    const clear = Math.min(fw.h, ...tuck.map((f) => Math.min(...f.poly.map((q) => q.y))));
    const s = Math.min(fw.w * 0.45, fw.h * 0.3, clear * 0.6);
    holeRecipe(d, fw.id, p.window === 'circle' ? 'circle' : 'rect', fw.w / 2, Math.min(fw.h, clear) / 2, s, s);
  }
  // a sleeve's thumb notch (after pacxio): a circle on the top edge's middle, cut into the outline as a half-round
  if (p.pull === 'front' || p.pull === 'both') {
    const ring = trayRing(d, d.trays[tray]);
    const walls = [front, p.pull === 'both' ? ring.find((r) => r.edge === 'e2')?.wall : null];
    for (const id of walls) {
      const P = id ? d.panels[id] : null;
      const r = P ? sleeveNotch(P.w, P.h) : null;
      if (P && r) holeRecipe(d, P.id, 'circle', P.w / 2, P.h, 2 * r, 2 * r);
    }
  }
  nameRoles(d, role);
}

export const carton: TemplateDef = {
  id: 'carton',
  version: 1,
  name: 'sen.carton',
  description: 'sen.carton.desc',
  word: 'sen.carton',
  status: 'stable',
  materials: ['card', 'corrugated'],
  // milestone C2: 4 mm corrugated makes a carton with shipping (RSC) flaps only; tucks, snap-locks and four-flap ends stay on thinner board
  canMake: (m) => folds(m, 4),
  fallback: () => 'box',
  fallbackWords: { lid: 'liftoff' },
  params: [
    ...sizeParams(100),
    {
      key: 'top', label: 'sen.top', type: 'choice', default: 'tuck',
      options: [{ value: 'tuck', label: 'sen.top.tuck' }, { value: 'seal', label: 'sen.top.seal' }, { value: 'rsc', label: 'sen.top.rsc' }, { value: 'overlap', label: 'sen.top.overlap' }, { value: 'full', label: 'sen.top.full' }, { value: 'fullLong', label: 'sen.top.fullLong' }, { value: 'reduced', label: 'sen.top.reduced' }, { value: 'sideTuck', label: 'sen.top.sideTuck' }, { value: 'gable', label: 'sen.top.gable' }, { value: 'open', label: 'sen.top.open' }],
      allowed: (v, p, m) => (v !== 'open' || p.bottom !== 'open') && endOk(v, m) && cleanWith(carton, m, p, 'top', v),
      why: () => 'sen.why.engine',
      affects: ['lid'],
    },
    {
      key: 'bottom', label: 'sen.bottom', type: 'choice', default: 'snap',
      options: [{ value: 'snap', label: 'sen.bottom.snap' }, { value: 'tuck', label: 'sen.bottom.tuck' }, { value: 'seal', label: 'sen.bottom.seal' }, { value: 'rsc', label: 'sen.bottom.rsc' }, { value: 'overlap', label: 'sen.bottom.overlap' }, { value: 'full', label: 'sen.bottom.full' }, { value: 'fullLong', label: 'sen.bottom.fullLong' }, { value: 'reduced', label: 'sen.bottom.reduced' }, { value: 'sideTuck', label: 'sen.bottom.sideTuck' }, { value: 'crash', label: 'sen.bottom.crash' }, { value: 'open', label: 'sen.bottom.open' }],
      // L5: an open bottom (ECMA's 01) under a top that closes; open at both ends is a sleeve
      allowed: (v, p, m) => (v !== 'open' || p.top !== 'open') && endOk(v, m) && cleanWith(carton, m, p, 'bottom', v),
      why: () => 'sen.why.engine',
      affects: ['base'],
    },
    {
      // milestone C2: a straight tuck end (both tucks off the back wall), said as a clause; absent, a reverse tuck
      key: 'tuckFrom', label: 'sen.tuckFrom', type: 'choice', default: 'opposite', addon: { off: 'opposite' },
      options: [{ value: 'opposite', label: 'sen.tuckFrom.opposite' }, { value: 'same', label: 'sen.tuckFrom.same' }],
      when: (p) => p.top === 'tuck' && p.bottom === 'tuck',
      allowed: (v, p, m) => v === 'opposite' || cleanWith(carton, m, p, 'tuckFrom', v),
      why: () => 'sen.why.engine',
      affects: ['base'],
    },
    {
      // L5: the bottom's tuck or snap-lock tongue off the back (ECMA's wall 01), where the straight tuck's word does not say it
      key: 'bottomFrom', label: 'sen.bottomFrom', type: 'choice', default: 'front', addon: { off: 'front' },
      options: [{ value: 'front', label: 'sen.bottomFrom.front' }, { value: 'back', label: 'sen.bottomFrom.back' }],
      // (L6: and which of the bottom's flaps is outside, ECMA's 10 and 11)
      when: (p) => p.bottom === 'snap' || (p.bottom === 'tuck' && p.top !== 'tuck') || p.bottom === 'fullLong' || p.bottom === 'reduced' || p.bottom === 'sideTuck',
      allowed: (v, p, m) => v === 'front' || cleanWith(carton, m, p, 'bottomFrom', v),
      why: () => 'sen.why.engine',
      clause: (_v, p) => (p.bottom === 'snap' ? 'sen.add.bottomFrom.snap' : p.bottom === 'fullLong' || p.bottom === 'reduced' ? 'sen.add.bottomFrom.flaps' : p.bottom === 'sideTuck' ? 'sen.add.bottomFrom.lid' : 'sen.add.bottomFrom'),
      affects: ['base'],
    },
    {
      key: 'thumb', label: 'sen.thumb', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.thumb.none' }, { value: 'notch', label: 'sen.thumb.notch' }],
      when: (p) => p.top === 'tuck',
      allowed: (v, p, m) => v === 'none' || cleanWith(carton, m, p, 'thumb', v),
      why: () => 'sen.why.engine',
      affects: ['lid'],
    },
    {
      // after pacxio's hanger cartons (PACXIO_PORT_PLAN.md §3.3.2): a tab standing up off the back with a hang hole; the
      // tuck top then folds off the front
      key: 'hanger', label: 'sen.hanger', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.hanger.none' }, { value: 'euro', label: 'sen.hanger.euro' }, { value: 'round', label: 'sen.hanger.round' }],
      when: (p) => p.top === 'tuck',
      allowed: (v, p, m) => v === 'none' || cleanWith(carton, m, p, 'hanger', v),
      why: () => 'sen.why.engine',
      // where it stands is said by the top's own clause when the top is turned
      clause: (_v, p) => (p.topFrom === 'front' ? 'sen.add.hanger.only' : 'sen.add.hanger'),
      affects: ['lid'],
    },
    {
      // the owner's list (FEFCO 0242, after pacxio's `hang_mid`): the hang tab doubled, a second plate off its top
      // folded flat down behind it, the hole through both
      key: 'hangFold', label: 'sen.hangFold', type: 'choice', default: 'single', addon: { off: 'single' },
      options: [{ value: 'single', label: 'sen.hangFold.single' }, { value: 'folded', label: 'sen.hangFold.folded' }],
      when: (p) => p.top === 'tuck' && (p.hanger === 'euro' || p.hanger === 'round'),
      allowed: (v, p, m) => v === 'single' || cleanWith(carton, m, p, 'hangFold', v),
      why: () => 'sen.why.engine',
      affects: ['lid'],
    },
    {
      // L5: the tuck top turned front to back (ECMA's wall 03): its lid off the front, or under a hang tab the tab on
      // the front and the lid off the back
      key: 'topFrom', label: 'sen.topFrom', type: 'choice', default: 'back', addon: { off: 'back' },
      options: [{ value: 'back', label: 'sen.topFrom.back' }, { value: 'front', label: 'sen.topFrom.front' }],
      // (L6: and which of the top's flaps is outside, ECMA's 10 and 11: the back's unless turned)
      when: (p) => p.top === 'tuck' || p.top === 'fullLong' || p.top === 'reduced' || p.top === 'sideTuck',
      allowed: (v, p, m) => v === 'back' || cleanWith(carton, m, p, 'topFrom', v),
      why: () => 'sen.why.engine',
      clause: (_v, p) => (p.top === 'fullLong' || p.top === 'reduced' ? 'sen.add.topFrom.flaps' : p.top === 'sideTuck' ? 'sen.add.topFrom' : p.hanger === 'euro' || p.hanger === 'round' ? 'sen.add.topFrom.hanger' : 'sen.add.topFrom'),
      affects: ['lid'],
    },
    {
      // after pacxio's tear strip (PACXIO_PORT_PLAN.md §3.3.2): two perforations around the body and a pull tab on the
      // front, to tear it open; only where the walls are tall enough for it
      key: 'tear', label: 'sen.tear', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.tear.none' }, { value: 'strip', label: 'sen.tear.strip' }],
      allowed: (v, p, m) => v === 'none' || cleanWith(carton, m, p, 'tear', v),
      why: () => 'sen.why.engine',
      affects: ['walls'],
    },
    {
      key: 'dust', label: 'sen.dust', type: 'choice', default: 'with', addon: { off: 'with' },
      options: [{ value: 'with', label: 'sen.dust.with' }, { value: 'without', label: 'sen.dust.without' }],
      when: (p) => p.top === 'tuck',
      allowed: (v, p, m) => v === 'with' || cleanWith(carton, m, p, 'dust', v),
      why: () => 'sen.why.engine',
      affects: ['walls'],
    },
    window,
  ],
  generate: (d, p, role) => {
    const { hanger, ...ends } = cartonEnds(p);
    return generateTube(d, p, ends, role, hanger);
  },
  sentence: { main: 'sen.s.carton' },
};
carton.limits = sizeLimits(carton);
carton.accepts = (m, p) => (cleanAll(carton, m, p) ? null : 'sen.why.engineSize');

export const sleeve: TemplateDef = {
  id: 'sleeve',
  version: 1,
  name: 'sen.sleeve',
  description: 'sen.sleeve.desc',
  word: 'sen.sleeve',
  status: 'stable',
  materials: ['card', 'corrugated'],
  canMake: (m) => folds(m, 4),
  fallback: () => 'box',
  params: [...sizeParams(60), pull, window],
  generate: (d, p, role) => generateTube(d, p, {}, role),
  sentence: { main: 'sen.s.sleeve' },
};
sleeve.limits = sizeLimits(sleeve);
sleeve.accepts = (m, p) => (cleanAll(sleeve, m, p) ? null : 'sen.why.engineSize');
