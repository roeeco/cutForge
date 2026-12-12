// The flip-top box (PLYWOOD_ENGINE_PLAN.md 6e), plywood only: a box on the integrated hinge (chestHinge.ts) parted
// along a line falling to the front (6b), its lid's front reaching down with a tongue into the box's front; inside, a
// level plate half way up with one hole of a chosen size, as the pen holder's plate holds what stands in it.
import type { MsgKey } from '../../i18n';
import type { ParamDef, Params, TemplateDef } from '../types';
import { addChestLid, addDetail, connectSeams, solve } from '../../model/ops';
import { plywoodOnly } from './boards';
import { insideOf, levelPlate, sizedBox } from './boardBoxes';
import { builtFor, cleanAll, splitHolds } from './box';
import { nameAll, sheetLimits } from './shaped';

type Role = (name: string, id: string) => void;
type D = Parameters<TemplateDef['generate']>[0];
const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });

function generateFlipTop(d: D, p: Params, role: Role) {
  const tr = sizedBox(d, { ...p, sizeAs: 'outside' });
  if (!tr) return;
  // the lid first (it is made over the box and then put on it: a plate already inside would be joined to its walls)
  const lt = addChestLid(d, tr);
  if (lt && d.trays[lt]?.chest) {
    d.trays[lt].chest!.split = Number(p.splitDrop);
    solve(d);
  }
  const ins = insideOf(d);
  if (!ins) return;
  const t = d.material.thickness;
  // the plate half way up the inside, its hole in the middle
  const H = d.trays[tr].height;
  const plate = levelPlate(d, ins.floor + (H - t - ins.floor) / 2);
  solve(d);
  if (plate) {
    connectSeams(d, plate);
    const P = d.panels[plate];
    const hole = Number(p.hole);
    if (hole + 2 * Math.max(3, t) <= Math.min(P.w, P.h)) addDetail(d, plate, 'circle', 'cut', P.w / 2, P.h / 2, hole, hole);
  }
  solve(d);
  nameAll(d, role, plate ? { plate } : {});
}

export const flipTop: TemplateDef = {
  id: 'flipTop',
  version: 1,
  status: 'beta',
  name: 'sen.flipTop',
  description: 'sen.flipTop.desc',
  word: 'sen.flipTop',
  materials: ['plywood'],
  canMake: plywoodOnly,
  fallback: () => 'box',
  params: [
    num('width', 'sen.width', 70, 250, 100),
    num('depth', 'sen.depth', 70, 250, 80),
    num('height', 'sen.height', 70, 250, 110),
    { key: 'hole', label: 'sen.flipHole', type: 'choice', default: 30, options: [20, 30, 40, 50].map((v) => ({ value: v, label: `sen.flipHole.${v}` as MsgKey })), allowed: (v, p, m) => cleanAll(flipTop, m, { ...p, hole: v }), why: () => 'sen.why.flipHole' },
    { key: 'splitDrop', label: 'sen.splitDrop', type: 'choice', default: 20, options: [10, 20, 30].map((v) => ({ value: v, label: `sen.splitDrop.${v}` as MsgKey })), allowed: (v, p, m) => cleanAll(flipTop, m, { ...p, splitDrop: v }) && splitHolds(builtFor(flipTop, m, { ...p, splitDrop: v })), why: () => 'sen.why.splitDrop' },
  ],
  generate: generateFlipTop,
  sentence: { main: 'sen.s.flipTop' },
};
flipTop.limits = sheetLimits(flipTop, { width: 70, depth: 70, height: 70 });
// (its lid must part along the sloped line: a box too low or shallow for it is refused, not built level)
flipTop.accepts = (m, p) => (!splitHolds(builtFor(flipTop, m, p)) ? 'sen.why.splitDrop' : cleanAll(flipTop, m, p) ? null : 'sen.why.engineSize');
