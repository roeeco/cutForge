// A drawer box (milestone C2, SENTENCE_STYLES_PLAN.md; the sentence plan's
// §8): an open tray and a sleeve it slides into. The sleeve is sized from the
// tray as built (its measured outside); folded (card, corrugated), with pacxio's
// drawer's play round it (`DRAWER_SLEEVE`: 1 mm across and over, and a board more
// across where its glue flap lies inside), of plywood with its sliding fit and a back the drawer stops on.
// It has a thumb notch at each open end, by pacxio's rule; it is cut lying beside
// the tray as a tube standing on end.
import type { Design, MaterialProfile } from '../../model/types';
import { SIZE_MAX, SIZE_MIN, SPACES_MAX, type Limit, type ParamDef, type Params, type TemplateDef } from '../types';
import { addRootPanel, addTray, autoConnect, solve } from '../../model/ops';
import { boxSize, setBoxSize, type SizeAs } from '../../model/boxSize';
import { boxRecipe, holeRecipe } from '../../easy/recipes';
import { trayRing } from '../../model/cartons';
import { cleanAll, cleanWith, drawerShell, frontWall, mainTray } from './box';
export { drawerShell };
import { sheetLimit } from '../../sentence/resolve';
import { foldsAsCarton, slideFit } from '../../model/materials';
import { linedDepth } from '../../model/foldover';
import { setRollEnds } from '../../model/rollEnd';
import { DRAWER_SLEEVE, sleeveNotch } from '../../model/cartonRules';
import { ownerOf } from '../../model/seams';

const folds = (m: MaterialProfile) => foldsAsCarton(m, 4);
/** Milestone 162: plywood makes it too, its sleeve four boards fingered at the corners (boxes.py's sliding drawer). */
const makesDrawer = (m: MaterialProfile) => folds(m) || m.kind === 'plywood';


const params: ParamDef[] = [
  { key: 'width', label: 'sen.width', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: 120, affects: ['base'] },
  { key: 'depth', label: 'sen.depth', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: 80, affects: ['base'] },
  { key: 'height', label: 'sen.height', type: 'number', unit: 'mm', min: SIZE_MIN, max: SIZE_MAX, default: 40, affects: ['walls'] },
  {
    key: 'sizeAs', label: 'sen.sizeAs', type: 'choice', default: 'inside',
    options: [{ value: 'inside', label: 'sen.sizeAs.inside' }, { value: 'outside', label: 'sen.sizeAs.outside' }, { value: 'crease', label: 'sen.sizeAs.crease' }],
    allowed: (v, p, m) => cleanWith(drawer, m, p, 'sizeAs', v),
    why: () => 'sen.why.engine',
  },
  {
    key: 'finger', label: 'sen.finger', type: 'choice', default: 'none', addon: { off: 'none' },
    options: [{ value: 'none', label: 'sen.finger.none' }, { value: 'notch', label: 'sen.finger.notch' }],
    allowed: (v, p, m) => v === 'none' || cleanWith(drawer, m, p, 'finger', v),
    why: () => 'sen.why.engine',
    affects: ['walls'],
  },
  {
    // after pacxio's drawer (its tray a 0422 tray rolled in the direction it pulls): the front and the back folded over
    // at the top, their inner layer locked into the base with lugs, the sides' ears held between the layers; no glue in
    // the drawer (card and corrugated)
    key: 'double', label: 'sen.drawerEnds', type: 'choice', default: 'none', addon: { off: 'none' },
    options: [{ value: 'none', label: 'sen.drawerEnds.none' }, { value: 'ends', label: 'sen.drawerEnds.ends' }],
    when: (_p, m) => rollsEnds(m),
    // a finger notch in the front would cut through its roll (pacxio's drawer has its notch in the sleeve)
    allowed: (v, p, m) => v === 'none' || (rollsEnds(m) && p.finger !== 'notch' && cleanWith(drawer, m, p, 'double', v)),
    why: (_v, p) => (p.finger === 'notch' ? 'sen.why.rolledNotch' : 'sen.why.engine'),
    affects: ['walls'],
  },
];

/** Can a drawer of this material roll its front and back (card or corrugated)? */
const rollsEnds = (m: Pick<MaterialProfile, 'kind'>) => m.kind === 'card' || m.kind === 'corrugated';

function generateDrawer(d: Design, p: Params, role: (name: string, id: string) => void) {
  const as = (p.sizeAs as SizeAs) ?? 'inside';
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height);
  // the drawer: an open tray
  if (!boxRecipe(d, { kind: 'rect', x0: -W / 2, z0: -D / 2, x1: W / 2, z1: D / 2 }, H, 'open')) return;
  const tray = mainTray(d)!;
  if (as !== 'outside') d.sizeAs = as;
  setBoxSize(d, tray, { w: W, d: D, h: H }, as);
  // the front and the back rolled (after pacxio's drawer): the sleeve is measured from the outside, which they keep
  if (p.double === 'ends' && rollsEnds(d.material) && p.finger !== 'notch') setRollEnds(d, tray, true);
  // its liners come off the inside: the stated sizes set again (7 December 2026)
  if (as !== 'outside' && trayRing(d, d.trays[tray]).some((r) => linedDepth(d, d.panels[r.wall]) > 0)) setBoxSize(d, tray, { w: W, d: D }, as);
  const front = frontWall(d, tray);
  if (front && p.finger === 'notch') holeRecipe(d, front, 'circle', d.panels[front].w / 2, d.panels[front].h, 20, 20);
  solve(d);
  // the sleeve, from the tray as built: folded, its inside the tray's outside and pacxio's play (across and over the
  // top); of plywood, its sliding fit (`slideFit`) (twice across, once over the top)
  const o = boxSize(d, tray, 'outside')!;
  const folded = folds(d.material);
  const c = folded ? DRAWER_SLEEVE.clearance : slideFit(d.material);
  let sw = folded ? o.w + c : o.w + 2 * c, sd = o.h + c;
  const sh = o.d;
  // of plywood, a back closes the sleeve's far end (boxes.py audit, 6 December 2026: its sliding drawer's outer box is
  // open at one end only, so the drawer stops there): the sleeve is a box lying on its back, its cut base the back
  const back = !folded;
  const sb = addRootPanel(d, o.w / 2 + 40, -sd / 2, sw, sd);
  const shell = addTray(d, sb, sh, back ? {} : { base: 'open' });
  if (shell && back) d.trays[shell].sleeve = true;
  if (shell) d.trays[shell].shellOf = tray;
  autoConnect(d);
  if (shell) {
    // a glue flap lies on its receiver's inner face: a board's thickness off the clear inside that way (pacxio's
    // sleeve: its glue tab inside a side, so a board more across)
    const ring = trayRing(d, d.trays[shell]);
    for (const k of Object.values(d.connections)) {
      if (k.trayId !== shell || k.grown || k.kind !== 'glue') continue;
      const along = ring.find((r) => r.wall === ownerOf(k).receiver)?.edge;
      if (along === 'e1' || along === 'e3') sw += d.material.thickness;
      else if (along) sd += d.material.thickness;
    }
    // with a back, the fit's play longer than the drawer as well
    setBoxSize(d, shell, { w: sw, d: sd, h: back ? sh + c : sh }, 'inside');
    // a thumb notch at each open end, on the face that lies on top (pacxio's radius; none where it would be under 5)
    const fw = frontWall(d, shell);
    const P = fw ? d.panels[fw] : null;
    const r = P ? sleeveNotch(P.w, P.h, DRAWER_SLEEVE.notchMin) : null;
    if (P && r) {
      holeRecipe(d, P.id, 'circle', P.w / 2, P.h, 2 * r, 2 * r);
      if (!back) holeRecipe(d, P.id, 'circle', P.w / 2, 0, 2 * r, 2 * r);
    }
  }
  // roles: the drawer's base and walls as a box's, the sleeve's as `shell-…`
  const named = new Set<string>();
  const name = (n: string, id: string | undefined) => {
    if (!id || named.has(id) || !d.panels[id]) return;
    named.add(id);
    role(n, id);
  };
  for (const t of Object.values(d.trays ?? {})) {
    const pre = t.id === shell ? 'shell-' : '';
    name(`${pre}base`, t.baseId);
    for (const r of trayRing(d, t)) name(`${pre}wall-${r.edge}`, r.wall);
  }
  let k = 0;
  for (const id of d.order) if (!named.has(id)) name(`part-${++k}`, id);
}

export const drawer: TemplateDef = {
  id: 'drawer',
  version: 1,
  name: 'sen.drawer',
  description: 'sen.drawer.desc',
  word: 'sen.drawer',
  status: 'stable',
  materials: ['card', 'corrugated', 'plywood'],
  canMake: makesDrawer,
  fallback: () => 'box',
  fallbackWords: { lid: 'liftoff' },
  params,
  generate: generateDrawer,
  sentence: { main: 'sen.s.drawer' },
};
drawer.limits = (m: MaterialProfile, p: Params): Record<string, Limit> => {
  const out: Record<string, Limit> = {};
  for (const key of ['width', 'depth', 'height'] as const)
    Object.defineProperty(out, key, {
      enumerable: true,
      get: () => {
        const ck = JSON.stringify(['drawer', m, { ...p, [key]: null }, key]);
        const own = params.find((x) => x.key === key) as Extract<ParamDef, { max: number }>;
        // from a size a drawer is known to cut clean at (sizes go down to SIZE_MIN; see box.ts SEARCH_FROM)
        const lo = Math.max(own.min, { width: 30, depth: 30, height: 15 }[key]);
        return sheetLimit(ck, lo, own.max, (x) => cleanWith(drawer, m, { ...p, [key]: x }, key, x), own.min, 'sen.why.sheet');
      },
    });
  return out;
};
drawer.accepts = (m, p) => (cleanAll(drawer, m, p) ? null : 'sen.why.engineSize');
