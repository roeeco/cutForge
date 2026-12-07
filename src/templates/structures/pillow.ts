// The pillow pack (STANDARD_LIBRARY_PLAN.md L13; *Structural Package Designs*, pp. 305–306, after `pillow(p)` in the
// owner's dielinegenerator, src/geometry/nonrectangular.ts at 6c70ed4): two boards, front and back, folded together
// along one long side, the other long side closed by a glue strip or by a tongue through a slit, and an arc crease at
// both ends of both boards with a lens flap beyond it (`arcFold.ts`, L12); the back's two may carry a thumb notch.
//
// Sizes are the closed pack's: across, long and thick. `blankFor` turns across and thick into the blank's width and the
// creases' depth (half the thickness); long is the length between the creases' ends, so the room at the middle is long
// less twice the depth. Solved flat, the back folded shut onto the front, as the pack is glued and shipped; the bow is
// a pose of the 3D view (`views/bowMesh.ts`). Card only: a curved crease cracks corrugated's liner, and plywood does not
// take one.
import type { Design, MaterialProfile } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { Limit, ParamDef, Params, TemplateDef } from '../types';
import { addEdgeFlap, addLine, addRootPanel, growPanel, setEdgeFlap, solve } from '../../model/ops';
import { findEdge, segDir, segInward, segLength } from '../../model/edges';
import { lensCrease } from '../../model/edgeFeatures';
import { blankFor, closedSize, sagLimit } from '../../model/arcFold';
import { foldsAsCarton } from '../../model/materials';
import { autoFlap } from '../../model/seams';
import { cleanAll, cleanWith } from './box';
import { sheetLimit } from '../../sentence/resolve';

const cardOnly = (m: MaterialProfile) => m.kind === 'card' && foldsAsCarton(m, 0);

/** The thickest a pack `across` wide can be and still close: where the crease is as deep as `sagLimit` allows (0.489·across). */
export const thickMax = (across: number) => (2 * across) / closedSize(1 / ((Math.SQRT2 - 1) / 2), 1).across;

/**
 * The pack's parts from its sizes: the blank's width, the creases' depth, the tongue's width (under half the length,
 * as dielinegenerator's limit) and the thumb notch's radius (dielinegenerator's: a third of the depth, at most a tenth
 * of the width). Null when it cannot close (too thick for its width, or the creases deeper than a third of the length).
 */
export function pillowParts(p: Params): { width: number; sag: number; long: number; tongue: number; notch: number } | null {
  const across = Number(p.across), long = Number(p.length), thick = Number(p.thick);
  const b = blankFor(across, thick);
  if (!b || b.sag > long / 3 + 1e-9 || b.sag > sagLimit(b.width) + 1e-9) return null;
  return { width: b.width, sag: b.sag, long, tongue: Math.min(0.4 * long, 50), notch: Math.min(b.sag / 3, b.width / 10) };
}

function generatePillow(d: Design, p: Params, role: (name: string, id: string) => void) {
  const k = pillowParts(p);
  if (!k) return;
  const { width: W, sag, long: L } = k;
  // the front lies on the floor, its long edges e0 (the closing side) and e2 (the fold); the back folded shut onto it
  const front = addRootPanel(d, -L / 2, W / 2, L, W);
  role('front', front);
  const g = growPanel(d, front, 'e2', { height: W, angle: 0, dir: 'up', kind: 'fold' });
  if (!g) return;
  const back = g.panelId;
  role('back', back);
  // the ends: a lens flap beyond an arc crease on both short edges of both boards (the back's with a thumb notch)
  for (const id of [front, back])
    for (const e of ['e1', 'e3']) {
      const edge = findEdge(d.panels[id], e);
      if (!edge) continue;
      addEdgeFlap(d, id, e, { shape: 'lens', len: sag });
      setEdgeFlap(d, id, e, { sag, ...(id === back && p.thumb === 'notch' ? { notch: k.notch } : {}) });
      addLine(d, id, lensCrease(edge, sag), 'crease');
    }
  // the closing side: a glue strip off the front's free edge, folded in under the back's edge; or a tongue there
  // (no glue), its tip up through a slit in the back as far in from the back's edge as the tongue is long
  const strip = autoFlap(d.material);
  if (p.close === 'tongue') {
    const inset = (L - k.tongue) / 2;
    addEdgeFlap(d, front, 'e0', { shape: 'tuck', len: strip });
    setEdgeFlap(d, front, 'e0', { inset: [inset, inset], taper: [0, 0], r: Math.min(4, strip / 2), angle: 179, dir: 'in' });
    const be = findEdge(d.panels[back], 'e2');
    if (be) {
      const dir = segDir(be), inw = segInward(be), Lb = segLength(be);
      const at = (x: number, o: number) => ({ x: be.a.x + dir.x * x + inw.x * o, y: be.a.y + dir.y * x + inw.y * o });
      const c = d.material.clearance + 1;
      addLine(d, back, [at(inset - c, strip), at(Lb - inset + c, strip)], 'cut');
    }
  } else {
    addEdgeFlap(d, front, 'e0', { shape: 'glue', len: strip });
    setEdgeFlap(d, front, 'e0', { angle: 179, dir: 'in' });
  }
  solve(d);
}

const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });

export const pillow: TemplateDef = {
  id: 'pillow',
  version: 1,
  name: 'sen.pillow',
  description: 'sen.pillow.desc',
  word: 'sen.pillow',
  status: 'beta',
  materials: ['card'],
  canMake: cardOnly,
  fallback: () => 'carton',
  params: [
    num('across', 'sen.across', 30, 250, 70),
    num('length', 'sen.length', 40, 350, 150),
    num('thick', 'sen.thick', 6, 120, 24),
    {
      key: 'close', label: 'sen.close', type: 'choice', default: 'glue',
      options: [{ value: 'glue', label: 'sen.close.glue' }, { value: 'tongue', label: 'sen.close.tongue' }],
      allowed: (v, p, m) => v === 'glue' || cleanWith(pillow, m, p, 'close', v),
      why: () => 'sen.why.engine',
    },
    {
      key: 'thumb', label: 'sen.thumb', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.thumb.none' }, { value: 'notch', label: 'sen.thumb.notch' }],
      allowed: (v, p, m) => v === 'none' || cleanWith(pillow, m, p, 'thumb', v),
      why: () => 'sen.why.engine',
    },
  ],
  generate: generatePillow,
  sentence: { main: 'sen.s.pillow' },
};

/**
 * Its limits: across and long by what cuts clean on one sheet; thick by what still closes (0.489 of across, and the
 * creases no deeper than a third of the length), each with its reason.
 */
pillow.limits = (m, p) => {
  const out: Record<string, Limit> = {};
  for (const key of ['across', 'length'])
    Object.defineProperty(out, key, {
      enumerable: true,
      get: () => {
        const own = pillow.params.find((x) => x.key === key) as Extract<ParamDef, { max: number }>;
        const ck = JSON.stringify(['pillow', m, { ...p, [key]: null }, key]);
        return sheetLimit(ck, own.min, own.max, (x) => cleanWith(pillow, m, { ...p, [key]: x }, key, x), own.min, 'sen.why.sheet');
      },
    });
  const across = Number(p.across), long = Number(p.length);
  const byAcross = Math.floor(thickMax(across) * 10) / 10, byLong = Math.floor(((2 * long) / 3) * 10) / 10;
  out.thick = { max: Math.max(6, Math.min(byAcross, byLong)), why: (byAcross <= byLong ? 'sen.why.pillowThick' : 'sen.why.pillowLong') as MsgKey };
  return out;
};
pillow.accepts = (m, p) => (!pillowParts(p) ? 'sen.why.pillowThick' : cleanAll(pillow, m, p) ? null : 'sen.why.engineSize');
