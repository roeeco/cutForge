// An insert (milestone 156, DIELINE_GENERATOR_ANALYSIS.md §3.1; FEFCO 09's liners and pads): one strip of card or
// corrugated folded along parallel creases, built with the strip builder (model/builders.ts). Its profile is a word:
// a U liner (a floor with two legs), a Z profile, an angle guard, an accordion pad, or (after pacxio's insert_card) a
// platform on two legs with locating holes.
import type { Design, MaterialProfile } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { Limit, ParamDef, Params, TemplateDef } from '../types';
import { addStrip, addWrap } from '../../model/builders';
import { foldsAsCarton } from '../../model/materials';
import { INSERT, insertHoles } from '../../model/cartonRules';
import { holeRecipe } from '../../easy/recipes';
import { solve } from '../../model/ops';

const folds = (m: MaterialProfile) => foldsAsCarton(m, 4);
const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });

function generateInsert(d: Design, p: Params, role: (name: string, id: string) => void) {
  const L = Number(p.length), W = Number(p.width), H = Number(p.height);
  let ids: string[] | null = null;
  if (p.profile === 'u') ids = addWrap(d, { length: L, root: 1, sections: [{ depth: H, bend: 0 }, { depth: W, bend: 90 }, { depth: H, bend: 90 }] })?.sections ?? null;
  else if (p.profile === 'platform') {
    // after pacxio's insert_card: the U the other way up, its legs folded down to stand on, the platform lifted onto them
    ids = addWrap(d, { length: L, root: 1, sections: [{ depth: H, bend: 0 }, { depth: W, bend: -90 }, { depth: H, bend: -90 }] })?.sections ?? null;
    const top = ids ? d.panels[ids[1]] : null;
    if (top) {
      top.frame.o = [top.frame.o[0], top.frame.o[1] + H, top.frame.o[2]];
      solve(d);
      if (p.holes === 'round' || p.holes === 'rect') {
        const g = insertHoles(top.w, top.h, Number(p.cols), Number(p.rows));
        const hw = Number(p.holeW), hh = p.holes === 'rect' ? Number(p.holeH) : hw;
        for (const q of g.at) holeRecipe(d, top.id, p.holes === 'round' ? 'circle' : 'rect', q.x, q.y, hw, hh);
      }
    }
  }
  else if (p.profile === 'z') ids = addWrap(d, { length: L, root: 1, sections: [{ depth: H, bend: 0 }, { depth: W, bend: 90 }, { depth: H, bend: -90 }] })?.sections ?? null;
  else if (p.profile === 'l') ids = addStrip(d, { widths: [W, H], length: L, bends: [90] });
  else {
    // an accordion: panels as deep as the height, folded back and forth at 60° (a pad that springs)
    const n = Math.max(2, Math.round(Number(p.panels)));
    ids = addStrip(d, { widths: Array.from({ length: n }, () => H), length: L, bends: Array.from({ length: n - 1 }, (_, i) => (i % 2 ? -60 : 60)) });
  }
  (ids ?? []).forEach((id, i) => role(`panel-${i + 1}`, id));
}

export const insert: TemplateDef = {
  id: 'insert',
  version: 1,
  name: 'sen.insert',
  description: 'sen.insert.desc',
  word: 'sen.insert',
  status: 'stable',
  materials: ['card', 'corrugated'],
  canMake: folds,
  fallback: () => 'box',
  params: [
    {
      key: 'profile', label: 'sen.profile', type: 'choice', default: 'u',
      options: [{ value: 'u', label: 'sen.profile.u' }, { value: 'z', label: 'sen.profile.z' }, { value: 'l', label: 'sen.profile.l' }, { value: 'accordion', label: 'sen.profile.accordion' }, { value: 'platform', label: 'sen.profile.platform' }],
    },
    num('length', 'sen.length', 20, 300, 120),
    num('width', 'sen.width', 10, 300, 60),
    num('height', 'sen.height', 10, 200, 30),
    { key: 'panels', label: 'sen.panels', type: 'int', min: 3, max: 9, default: 5, when: (p) => p.profile === 'accordion' },
    // a platform's locating holes (pacxio's insert_card): round or rectangular, in columns and rows, kept 3 from the
    // creases and from one another
    {
      key: 'holes', label: 'sen.holes', type: 'choice', default: 'none', addon: { off: 'none' },
      options: [{ value: 'none', label: 'sen.holes.none' }, { value: 'round', label: 'sen.holes.round' }, { value: 'rect', label: 'sen.holes.rect' }],
      when: (p) => p.profile === 'platform',
      clause: (v) => (v === 'rect' ? 'sen.add.holes.rect' : 'sen.add.holes.round'),
    },
    { key: 'cols', label: 'sen.cols', type: 'int', min: 1, max: 8, default: 2, when: (p) => p.profile === 'platform' && p.holes !== 'none' },
    { key: 'rows', label: 'sen.rows', type: 'int', min: 1, max: 8, default: 1, when: (p) => p.profile === 'platform' && p.holes !== 'none' },
    { ...num('holeW', 'sen.holeW', INSERT.holeMin, 280, 30), when: (p) => p.profile === 'platform' && p.holes !== 'none' },
    { ...num('holeH', 'sen.holeH', INSERT.holeMin, 280, 20), when: (p) => p.profile === 'platform' && p.holes === 'rect' },
  ],
  generate: generateInsert,
  sentence: { main: 'sen.s.insert' },
};
/**
 * pacxio's limits on a platform: at least 30 each way, legs 5 to half its smaller side; its holes no larger than fit
 * 3 from the creases and from one another.
 */
insert.limits = (_m, p): Record<string, Limit> => {
  if (p.profile !== 'platform') return {};
  const L = Number(p.length), W = Number(p.width), g = insertHoles(L, W, Number(p.cols), Number(p.rows));
  const round = p.holes === 'round';
  return {
    length: { min: INSERT.platformMin },
    width: { min: INSERT.platformMin },
    height: { max: Math.max(INSERT.legMin, Math.min(L, W) / 2), why: 'sen.why.platformLegs' },
    // as many as leave room for the smallest hole
    cols: { max: Math.min(8, Math.max(1, Math.floor(L / (INSERT.holeMin + INSERT.margin) - 1))), why: 'sen.why.holesFit' },
    rows: { max: Math.min(8, Math.max(1, Math.floor(W / (INSERT.holeMin + INSERT.margin) - 1))), why: 'sen.why.holesFit' },
    holeW: { max: Math.max(INSERT.holeMin, round ? Math.min(g.maxW, g.maxH) : g.maxW), why: 'sen.why.holesFit' },
    holeH: { max: Math.max(INSERT.holeMin, g.maxH), why: 'sen.why.holesFit' },
  };
};
