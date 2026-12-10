// A folded strip (STANDARD_LIBRARY_PLAN.md L7): one board folded along parallel creases, its profile a row of a table.
// FEFCO's 01 (sheets and wraps) and most of its 09 (liners, pads, dividers, guards) are each one strip: a length along
// the creases and a list of panel widths across them, with the bend at each crease. pacxio writes them that way
// (pacxio-dev/pacxio at 378fcc1, src/pacxio/engine/fefco.py `SHEETS`, `INSERTS` and `_sheet`, MIT; the rows copied as
// data, the builder CutForge's own): the widths are small expressions in the inside sizes of the box the strip goes
// in, L, W and H, and v, a narrow strip min(0.5·H, 30) (pacxio's `V_RATIO`, `V_CAP_MM`, also its lip). `along` is the
// size the creases run along. A bend of 180 folds flat onto the panel before (a double layer).
//
// Not a sentence structure (no word): the library reaches it, by code. A row that does not fold clean on the boards
// the library lists it on is left out of the library, and counted (`stripCodes`, tests/foldedStrip.test.ts).
import type { Design, MaterialProfile } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { Limit, ParamDef, Params, TemplateDef } from '../types';
import { SIZE_MAX } from '../types';
import { addStrip } from '../../model/builders';
import { foldsAsCarton, minWeb } from '../../model/materials';
import { holeRecipe } from '../../easy/recipes';
import { solve } from '../../model/ops';
import { cleanAll } from './box';
import { STRIPS, stripUses, stripValue } from './stripTable';

export * from './stripTable';

/**
 * The holes in a panel (pacxio's `holes`): `count` circles in a row along it, centred across it, the board between two
 * holes and at each end at least the material's web and a thickness.
 */
function stripHoles(d: Design, id: string, count: number) {
  const P = d.panels[id];
  if (!P) return;
  const pitch = P.w / count, dia = Math.min(0.6 * P.h, 0.7 * pitch, pitch - 2 * (minWeb(d.material) + d.material.thickness));
  if (dia < 5) return;
  for (let i = 0; i < count; i++) holeRecipe(d, P.id, 'circle', pitch * (i + 0.5), P.h / 2, dia, dia);
}

function generateStrip(d: Design, p: Params, role: (name: string, id: string) => void) {
  const row = STRIPS[String(p.code)] ?? STRIPS['0113'];
  const L = Number(p.length), W = Number(p.width), H = Number(p.height);
  const len = { L, W, H }[row.along];
  const widths = row.panels.map((x) => stripValue(x, L, W, H));
  if (row.ring) widths[widths.length - 1] -= d.material.thickness + 1;
  const ids = addStrip(d, { widths, length: len, bends: row.folds ?? widths.slice(1).map(() => 90) });
  if (!ids) return;
  if (row.holes) {
    stripHoles(d, ids[row.holes.panel], row.holes.count);
    solve(d);
  }
  // the first panel is the strip's base (a shape drawn on it is kept when the words change), the rest in order
  ids.forEach((id, i) => role(i === 0 ? 'base' : `panel-${i + 1}`, id));
}

const uses = (key: 'L' | 'W' | 'H') => (p: Params) => stripUses(STRIPS[String(p.code)] ?? STRIPS['0113']).has(key);
const size = (key: string, letter: 'L' | 'W' | 'H', label: MsgKey, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min: 5, max: SIZE_MAX, default: dflt, when: uses(letter), affects: ['walls'] });

export const foldedStrip: TemplateDef = {
  id: 'foldedStrip',
  version: 1,
  name: 'strip.name',
  description: 'strip.desc',
  status: 'stable',
  materials: ['card', 'corrugated'],
  canMake: (m: MaterialProfile) => foldsAsCarton(m, 4),
  fallback: () => 'box',
  params: [
    {
      key: 'code', label: 'strip.code', type: 'choice', default: '0113',
      options: Object.keys(STRIPS).map((c) => ({ value: c, label: `strip.code.${c}` as MsgKey })),
    },
    size('length', 'L', 'sen.length', 160),
    size('width', 'W', 'sen.width', 100),
    size('height', 'H', 'sen.height', 50),
  ],
  generate: generateStrip,
};
foldedStrip.limits = (): Record<string, Limit> => ({});
foldedStrip.accepts = (m, p) => (cleanAll(foldedStrip, m, p) ? null : 'sen.why.engineSize');
