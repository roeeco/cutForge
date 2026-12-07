// The folder box with end walls (STANDARD_LIBRARY_PLAN.md L9, the owner's list: FEFCO 0443, 0444; after pacxio's
// `corners: strip` recipes, pacxio-dev/pacxio at 378fcc1, engine/fefco.py, MIT): one strip of base, back wall and lid,
// the front wall on the base's other edge, two full end walls hinged on the back wall's ends, wings on the front wall's
// ends and the base's that fold inside the end walls, and a lid with dust ears and a tuck. 0443 hinges the lid on the
// back wall and tucks it inside the front; 0444 hinges it on the front and tucks it inside the back. No glue.
//
// As built here, not as there: every wing folds in one plane just inside the end walls (pacxio sandwiches the front's
// wing between layers), so they share it out: the base's wings take the lower half and stop short of the front's, the
// front's take a strip at the front, the lid's dust ears the upper half. For that the base, the front wall and the lid
// are a board and a clearance narrower each side than the back wall, between the end walls; the lid closes between
// them, level with their tops, not over them.
//
// Sizes are the outside's: the back wall's width, the depth, the height.
import type { Design, MaterialProfile } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { ParamDef, Params, TemplateDef } from '../types';
import { addEdgeFlap, addRootPanel, growPanel, setClosure, setEdgeFlap, solve } from '../../model/ops';
import { foldsAsCarton } from '../../model/materials';
import { cleanAll } from './box';
import { sheetLimits } from './shaped';

const folds = (m: MaterialProfile) => foldsAsCarton(m, 4);

/** How far the front wall's wings reach back: a quarter of the depth, at most 30 mm. */
export const frontWing = (depth: number) => Math.min(depth / 4, 30);

function generateFolder(d: Design, p: Params, role: (name: string, id: string) => void) {
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height);
  const onFront = p.hinge === 'front';
  const t = d.material.thickness, c = d.material.clearance, g = t + c;
  const fw = frontWing(D);
  // the base, between the end walls
  const base = addRootPanel(d, -W / 2 + g, D / 2, W - 2 * g, D);
  role('base', base);
  const corners = (s: number) => ({ kind: 'wall' as const, corners: { bl: { dx: s, dy: 0 }, br: { dx: -s, dy: 0 }, tl: { dx: s, dy: 0 }, tr: { dx: -s, dy: 0 } } });
  const grow = (from: string, edge: string, height: number, sketch?: ReturnType<typeof corners>) =>
    growPanel(d, from, edge, { height, angle: 90, dir: 'up', kind: 'fold', ...(sketch ? { sketch } : {}) })?.panelId ?? null;
  // the back wall, the full width (out past the base's ends by a board and a clearance), and the front wall
  const back = grow(base, 'e2', H, corners(-g)), front = grow(base, 'e0', H);
  if (!back || !front) return;
  role('back', back);
  role('front', front);
  // the end walls, hinged on the back wall's ends, as far as the front wall's outer face
  const ends = ['e1', 'e3'].map((e) => grow(back, e, D - t));
  if (ends.some((x) => !x)) return;
  role('end-1', ends[0]!);
  role('end-2', ends[1]!);
  // the lid, from the back wall's top (narrowed to go between the end walls) or the front's, to just short of the
  // other wall's inner face, where its tuck goes down
  const lid = onFront ? grow(front, 'e2', D - 2 * t - c) : grow(back, 'e2', D - 2 * t - c, corners(g));
  if (!lid) return;
  role('lid', lid);
  const flap = (id: string, e: string, len: number, inset: [number, number]) => {
    addEdgeFlap(d, id, e, { shape: 'dust', len });
    setEdgeFlap(d, id, e, { angle: 90, dir: 'in', inset });
  };
  // (a grown board's e1 runs from its hinge out, its e3 back to it; the root's e1 from the front to the back)
  const lidIn = fw + c;
  flap(lid, 'e1', Math.min(H / 2 - c, 25), onFront ? [lidIn, 0] : [0, lidIn]);
  flap(lid, 'e3', Math.min(H / 2 - c, 25), onFront ? [0, lidIn] : [lidIn, 0]);
  flap(front, 'e1', fw, [g, 0]);
  flap(front, 'e3', fw, [0, g]);
  flap(base, 'e1', H / 2 - c, [fw + c, g]);
  flap(base, 'e3', H / 2 - c, [g, fw + c]);
  solve(d);
  // the lid closes with a tuck down inside the other wall (its closure, as a carton's lid); the end walls reach the
  // front only to stand against it, so they rest there with no lip
  setClosure(d, lid, { style: 'tuck' });
  for (const e of ends) setClosure(d, e!, { style: 'rest' });
}

const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });

export const folderBox: TemplateDef = {
  id: 'folderBox',
  version: 1,
  name: 'sen.folderBox',
  description: 'sen.folderBox.desc',
  word: 'sen.folderBox',
  status: 'beta',
  materials: ['card', 'corrugated'],
  canMake: folds,
  fallback: () => 'box',
  fallbackWords: { lid: 'hinged' },
  params: [
    num('width', 'sen.width', 60, 400, 160),
    num('depth', 'sen.depth', 40, 300, 50),
    num('height', 'sen.height', 30, 400, 100),
    {
      key: 'hinge', label: 'sen.hinge', type: 'choice', default: 'back',
      options: [{ value: 'back', label: 'sen.hinge.back' }, { value: 'front', label: 'sen.hinge.front' }],
    },
  ],
  generate: generateFolder,
  sentence: { main: 'sen.s.folderBox' },
};
folderBox.limits = sheetLimits(folderBox, { width: 60, depth: 40, height: 30 });
folderBox.accepts = (m, p) => (cleanAll(folderBox, m, p) ? null : 'sen.why.engineSize');
