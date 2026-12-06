// Card / tile stand: a base with side walls and leaning supports.
// Plywood and corrugated of 3 mm or more (milestone 163): supports lean at the
// chosen angle, held by angled slots in the side walls. Card and thinner
// corrugated: folded side walls, supports glued with flaps to the base and the
// side walls. Card and corrugated have a folded front lip.
import type { TemplateDef } from './types';
import { addRootPanel, addSideWalls, connectSeam, connectSeams, edgeConnection, growPanel, setConnection } from '../model/ops';
import { flapWidth } from '../model/jointDefaults';
import { autoFlap } from '../model/seams';
import { findOpenSeams } from '../model/seams';
import { holdsLean } from '../model/materials';

export const SUPPORT_HEIGHT = 50;

/** Distance along the base between supports: card thickness + room + support thickness, across the lean. */
export function standLayout(t: number, cardT: number, angle: number, slots: number) {
  const s = Math.sin((angle * Math.PI) / 180);
  const step = (cardT + 3 + t) / s;
  const offsets = Array.from({ length: slots }, (_, k) => 6 + (k + 1) * step);
  const reach = offsets[offsets.length - 1] + SUPPORT_HEIGHT * Math.cos((angle * Math.PI) / 180) + t / s;
  return { offsets, reach };
}

export const stand: TemplateDef = {
  id: 'stand',
  version: 1,
  name: 'tpl.stand',
  description: 'tpl.stand.desc',
  // milestone 98: *a card stand* in the welcome screen's sentence (SENTENCE_BUILDER_PLAN.md §3.2)
  word: 'sen.stand',
  status: 'stable',
  sentence: { main: 'sen.s.stand' },
  materials: ['plywood', 'corrugated', 'card'],
  params: [
    { key: 'cardWidth', label: 'tpl.cardWidth', type: 'number', unit: 'mm', min: 20, max: 300, default: 90 },
    { key: 'cardThickness', label: 'tpl.cardThickness', type: 'number', unit: 'mm', min: 0.2, max: 20, default: 2 },
    { key: 'angle', label: 'tpl.angle', type: 'choice', options: ([15, 30, 45, 60] as const).map((a) => ({ value: a, label: `tpl.angle${a}` as const })), default: 60 },
    { key: 'slots', label: 'tpl.slots', type: 'int', min: 1, max: 8, default: 3 },
    { key: 'baseDepth', label: 'tpl.baseDepth', type: 'number', unit: 'mm', min: 30, max: 380, default: 120 },
  ],
  generate(d, p, role) {
    const t = d.material.thickness;
    const ply = d.material.kind === 'plywood';
    // a board that holds a leaning board in angled slots (milestone 163)
    const rigid = holdsLean(d.material);
    const angle = Number(p.angle);
    const W = Number(p.cardWidth) + 4 + 2 * t, D = Number(p.baseDepth);
    const base = addRootPanel(d, -W / 2, D / 2, W, D);
    role('base', base);
    const { offsets } = standLayout(t, Number(p.cardThickness), angle, Math.round(Number(p.slots)));
    // the glue flaps of supports side by side lie in the room between them, no wider (the fold check's
    // val.flapsCollide, PACXIO_PORT_PLAN.md §3 step 4: at 10 mm they lay on each other, 5.5 mm apart)
    const room = Number(p.cardThickness) + 3;
    const flap = Math.min(d.joints?.[d.material.kind]?.flap ?? autoFlap(d.material), offsets.length > 1 ? room : Infinity);
    if (rigid) addSideWalls(d, base, 0, angle, SUPPORT_HEIGHT);
    else {
      // tall enough for the supports' flaps too: under 45° a support's flap folds up off it (folded down, into the
      // sharp corner at the wall's foot, it would poke out under the wall), and its top corner rises past the
      // support's top by the flap's depth times (cos − sin) of the lean (the fold check's val.flapPast)
      const a = (angle * Math.PI) / 180;
      const h = Math.ceil(t + SUPPORT_HEIGHT * Math.sin(a) + Math.max(5, flap * (Math.cos(a) - Math.sin(a)) + 1 + t));
      for (const e of [1, 3]) growPanel(d, base, e, { height: h, angle: 90, dir: 'up', kind: 'fold' });
    }
    for (const e of [1, 3]) {
      const c = edgeConnection(d, base, e);
      if (c) role(`side${e}`, c.b.panelId);
    }
    offsets.forEach((off, k) => {
      const r = growPanel(d, base, 0, { height: SUPPORT_HEIGHT, angle, dir: 'up', kind: rigid ? 'lean' : 'glue', offset: off });
      if (!r) return;
      role(`support${k + 1}`, r.panelId);
      if (!rigid) for (const s of findOpenSeams(d, r.panelId)) connectSeam(d, s, 'glue');
      if (!rigid && offsets.length > 1) {
        for (const c of Object.values(d.connections))
          if (c.kind === 'glue' && (c.a.panelId === r.panelId || c.b.panelId === r.panelId) && flapWidth(d, c) > room) setConnection(d, c.id, { flap: room });
      }
    });
    // a low front lip stops the first card sliding off
    const lip = growPanel(d, base, 0, { height: ply ? 10 + t : 10, angle: 90, dir: 'up', kind: ply ? 'finger' : 'fold' });
    if (lip) {
      role('lip', lip.panelId);
      connectSeams(d, lip.panelId, ply ? undefined : 'glue');
    }
  },
  // milestone 94: as many slots as the base's depth holds
  limits(m, p) {
    const t = m.thickness;
    let n = 1;
    while (n < 8 && standLayout(t, Number(p.cardThickness), Number(p.angle), n + 1).reach <= Number(p.baseDepth) - t) n++;
    // and the base at least as deep as its slots need (the base comes after the slots in the sentence, so it follows them)
    const need = standLayout(t, Number(p.cardThickness), Number(p.angle), Math.max(1, Math.round(Number(p.slots)))).reach + t;
    return { slots: { max: n, why: 'sen.why.standDepth' }, baseDepth: { min: Math.ceil(need * 10) / 10 } };
  },
  check(d, p) {
    const { reach } = standLayout(d.material.thickness, Number(p.cardThickness), Number(p.angle), Math.round(Number(p.slots)));
    return reach > Number(p.baseDepth) - d.material.thickness ? [{ key: 'val.standDepth', vars: {}, panel: 't:base' }] : [];
  },
};
