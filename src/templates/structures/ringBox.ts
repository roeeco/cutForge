// The hexagonal ring box (STANDARD_LIBRARY_PLAN.md L11; *Structural Package Designs*, p. 299, after `ring(p)` in the
// owner's dielinegenerator, src/geometry/nonrectangular.ts at 6c70ed4): a hexagonal base, three walls folded up off it
// in a row (the middle one and its two neighbours), the lid hinged on the middle wall's top, and a belt of the other
// three walls standing on the base's far edges, glued to the base and to the row's ends.
//
// As built here, not as there: the belt's two outer walls carry the glue flaps at the corners (the row's walls end
// clean), and the lid is not glued down. It is cut a board and a clearance smaller than the base all round, so it drops
// in between the walls, and three tuck flaps on its far edges (dielinegenerator's flanges, on the three edges away from
// the hinge) fold down inside the belt and hold it shut. It rests on the walls with no joint: a resting closure
// (`restClosure`) says so.
//
// Sizes are the base's: the hexagon's side and the walls' height; the tuck flaps' depth is at most a third of the side
// and half the height (dielinegenerator's limit).
import type { Design, MaterialProfile } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { Limit, ParamDef, Params, TemplateDef } from '../types';
import { addEdgeFlap, addPlacedPanel, addPolygonPanel, autoConnect, growPanel, pairKey, regularPolygon, setEdgeFlap, solve } from '../../model/ops';
import { findEdge } from '../../model/edges';
import { restClosure } from '../../model/closures';
import { foldsAsCarton } from '../../model/materials';
import { cleanAll, cleanWith } from './box';
import { sheetLimit } from '../../sentence/resolve';

/** Card and corrugated that fold as a carton. */
const folds = (m: MaterialProfile) => foldsAsCarton(m, 4);

const R3 = Math.sqrt(3);

/**
 * The smallest side a board makes: on corrugated the glue flaps under the row's outer walls would otherwise lie over the
 * base's slanting edges in the flat net (found by building every side from 20 mm up, `tests/ringBox.test.ts`).
 */
export const sideMin = (m: Pick<MaterialProfile, 'kind' | 'thickness'>) => (m.kind === 'card' ? 20 : Math.ceil(25 + 2 * m.thickness));

/** The deepest the lid's tuck flaps can be for this side and height: under a third of the side and half the height. */
export const lipMax = (side: number, height: number) => Math.floor(Math.min(side / 3, height / 2) * 10) / 10 - 0.1;

function generateRing(d: Design, p: Params, role: (name: string, id: string) => void) {
  const s = Number(p.side), h = Number(p.height), lip = Math.min(Number(p.lip), lipMax(s, Number(p.height)));
  const m = d.material, t = m.thickness;
  const a = (R3 * s) / 2;
  // the belt's outer walls are shorter by the corner's mitre, so their ends meet the row's walls' faces
  const Ls = s - (2 * t) / R3;
  // the lid is inset by a board and a clearance on every side but its hinge
  const g = t + m.clearance;
  const base = addPolygonPanel(d, 0, 0, regularPolygon(6, s));
  if (!base) return;
  role('base', base);
  const grow = (from: string, edge: string, height: number, angle: number) => growPanel(d, from, edge, { height, angle, dir: 'up', kind: 'fold' })?.panelId ?? null;
  // the row: the back wall and its two neighbours, folded up off the base
  const back = grow(base, 'e0', h, 90);
  if (!back) return;
  role('back', back);
  const left = grow(back, 'e1', Ls, 120), right = grow(back, 'e3', Ls, 120);
  if (!left || !right) return;
  role('wall1', left);
  role('wall5', right);
  // the lid, hinged on the back wall's top: the hexagon inset by g, its far corners where the walls' inner faces turn
  const H = 2 * a - g, off = s / 2 - (2 * g) / R3;
  const lid = growPanel(d, back, 'e2', {
    height: H, angle: 90, dir: 'up', kind: 'fold',
    sketch: {
      kind: 'wall',
      corners: { bl: { dx: (2 * g) / R3, dy: 0 }, br: { dx: (-2 * g) / R3, dy: 0 }, tl: { dx: g / R3, dy: 0 }, tr: { dx: -g / R3, dy: 0 } },
      inserts: [{ id: 'i1', edge: 'e1', t: a / H, off }, { id: 'i3', edge: 'e3', t: 1 - a / H, off }],
    },
  })?.panelId;
  if (!lid) return;
  role('lid', lid);
  // the belt: the front wall standing on the base's far edge, its material inward, and its two neighbours
  const far = findEdge(d.panels[base], 'e3');
  if (!far) return;
  const front = addPlacedPanel(d, { host: base, face: 1, x: far.a.x, y: far.a.y, rot: 180, pose: 'standing', side: -1 }, s, h);
  if (!front) return;
  role('front', front);
  const w2 = grow(front, 'e1', Ls, 120), w4 = grow(front, 'e3', Ls, 120);
  if (!w2 || !w4) return;
  role('wall2', w2);
  role('wall4', w4);
  const covered = [left, w2, front, w4, right];
  // the lid only rests on the walls: no seam with any of them (placing the front wall would glue its top to the lid)
  d.noAutoSeams = covered.map((w) => pairKey(lid, w));
  for (const c of Object.values(d.connections)) if (!c.grown && [c.a.panelId, c.b.panelId].includes(lid)) delete d.connections[c.id];
  // the lid's tuck flaps on its three far edges, folded square down inside the belt
  for (const e of ['i1', 'e2', 'e3']) {
    addEdgeFlap(d, lid, e, { shape: 'tuck', len: lip });
    setEdgeFlap(d, lid, e, { angle: 90, dir: 'in' });
  }
  solve(d);
  autoConnect(d);
  // the belt's outer walls carry the corners' glue flaps
  for (const c of Object.values(d.connections))
    if (!c.grown && (c.a.panelId === left || c.a.panelId === right) && (c.b.panelId === w2 || c.b.panelId === w4)) [c.a, c.b] = [c.b, c.a];
  const rest = restClosure(lid, front, covered);
  d.connections[rest.id] = rest;
  solve(d);
}

const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });

export const ringBox: TemplateDef = {
  id: 'ringBox',
  version: 1,
  name: 'sen.ringBox',
  description: 'sen.ringBox.desc',
  word: 'sen.ringBox',
  status: 'beta',
  materials: ['card', 'corrugated'],
  canMake: folds,
  fallback: () => 'box',
  params: [num('side', 'sen.side', 20, 120, 40), num('height', 'sen.height', 15, 120, 30), num('lip', 'sen.ringLip', 4, 30, 10)],
  generate: generateRing,
  sentence: { main: 'sen.s.ringBox' },
};

/** Its limits: side and height by what cuts clean on one sheet; the tuck flaps by the side and the height. */
ringBox.limits = (m, p) => {
  const out: Record<string, Limit> = {};
  for (const key of ['side', 'height'])
    Object.defineProperty(out, key, {
      enumerable: true,
      get: () => {
        const own = ringBox.params.find((x) => x.key === key) as Extract<ParamDef, { max: number }>;
        const ck = JSON.stringify(['ringBox', m, { ...p, [key]: null }, key]);
        // (the side from the least this board makes)
        const lo = key === 'side' ? Math.max(own.min, sideMin(m)) : own.min;
        return sheetLimit(ck, lo, own.max, (x) => cleanWith(ringBox, m, { ...p, [key]: x }, key, x), lo, 'sen.why.sheet', key === 'side' ? lo : undefined);
      },
    });
  out.lip = { max: Math.max(4, lipMax(Number(p.side), Number(p.height))), why: 'sen.why.ringLip' };
  return out;
};
ringBox.accepts = (m, p) =>
  Number(p.lip) > lipMax(Number(p.side), Number(p.height)) ? 'sen.why.ringLip' : Number(p.side) < sideMin(m) ? 'sen.why.ringSide' : cleanAll(ringBox, m, p) ? null : 'sen.why.engineSize';
