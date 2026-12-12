// The fin lantern (PLYWOOD_PRESETS_PLAN.md §4, PLYWOOD_ENGINE_PLAN.md 7c), plywood only, for an LED candle (never a
// flame: the card and the cut note say so). The mechanism read in the published Candle Holder and written fresh over
// free boards (no path, text or artwork copied, §8): two level rings, one near the foot and one near the top, and fins
// standing round them, each crossing both rings in half-slots at an angle their slots do not share (7a, `crossAny`).
// Each fin runs from inside the rings' hole out to their outer edge along its own line and is slotted from its outer
// end; each ring is slotted from its hole: the fins slide out from the middle into both rings at once. A twist turns
// every fin off the radial line, so the fins cross the rings below 90°.
import type { Design, P2, V3 } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { ParamDef, Params, TemplateDef } from '../types';
import { addFreePanel, connectSeams, solve } from '../../model/ops';
import { plywoodOnly } from './boards';
import { cleanAll } from './box';
import { nameAll, sheetLimits } from './shaped';

type Role = (name: string, id: string) => void;

/** A lantern's proportions (mm): the rings' width, how far each ring stands from the fins' ends, how far a fin reaches in past the rings' hole, and the circle's points. */
export const LANTERN = { ring: 15, inset: 12, reach: 12, segs: 96 };

/** The rings' outer and hole radii for these words. */
export const lanternRadii = (p: Params) => {
  const R = Number(p.diameter) / 2;
  return { R, Ri: R - LANTERN.ring };
};

/** Where a fin's line passes the centre (its offset, mm) at a twist: through the ring's middle at that angle. */
const offsetOf = (R: number, Ri: number, twist: number) => ((R + Ri) / 2) * Math.sin((twist * Math.PI) / 180);

/** Do the fins fit these words: each fin's line through the hole with room for the fin past it, and the fins apart at the hole? */
export function lanternFits(p: Params, t: number): boolean {
  const { R, Ri } = lanternRadii(p);
  const n = Math.round(Number(p.fins)), e = offsetOf(R, Ri, Number(p.twist));
  // the line through the hole, a fin's reach and the board past it inside the hole
  if (e > Ri - LANTERN.reach - t || Ri < 25) return false;
  // the fins' inner ends apart round the hole (their thickness and a web between neighbours)
  const inner = Math.hypot(e, Math.sqrt(Ri * Ri - e * e) - LANTERN.reach);
  return (2 * Math.PI * inner) / n > 3 * t;
}

const circle = (r: number, c: number, n = LANTERN.segs): P2[] => Array.from({ length: n }, (_, i) => ({ x: c + r * Math.cos((2 * Math.PI * i) / n), y: c + r * Math.sin((2 * Math.PI * i) / n) }));

function generateLantern(d: Design, p: Params, role: Role) {
  const t = d.material.thickness;
  const H = Number(p.height), n = Math.round(Number(p.fins)), tw = Number(p.twist);
  const { R, Ri } = lanternRadii(p);
  if (!lanternFits(p, t)) return;
  // the rings: level, centred on the origin, near the foot and near the top of the fins
  const ring = (y: number) =>
    addFreePanel(d, { frame: { o: [-R, y, R], u: [1, 0, 0], v: [0, 0, -1] }, side: 1, outer: circle(R, R), holes: [circle(Ri, R)] });
  const low = ring(LANTERN.inset), high = ring(H - LANTERN.inset - t);
  // the fins: each along a line `e` off the centre, from a reach inside the hole out to the outer circle
  const e = offsetOf(R, Ri, tw);
  const s1 = Math.sqrt(R * R - e * e), s0 = Math.sqrt(Ri * Ri - e * e) - LANTERN.reach;
  const fins: (string | null)[] = [];
  for (let i = 0; i < n; i++) {
    const th = (2 * Math.PI * i) / n, a = th + (tw * Math.PI) / 180;
    // the line's direction (turned by the twist from the radial one), the foot of the centre on it
    const u: V3 = [Math.cos(a), 0, -Math.sin(a)];
    const nrm: V3 = [Math.sin(a), 0, Math.cos(a)];
    const foot: V3 = [-nrm[0] * e, 0, -nrm[2] * e];
    const o: V3 = [foot[0] + u[0] * s0 - (nrm[0] * t) / 2, 0, foot[2] + u[2] * s0 - (nrm[2] * t) / 2];
    fins.push(addFreePanel(d, { frame: { o, u, v: [0, 1, 0] }, side: 1, outer: [{ x: 0, y: 0 }, { x: s1 - s0, y: 0 }, { x: s1 - s0, y: H }, { x: 0, y: H }] }));
  }
  solve(d);
  for (const id of fins) if (id) connectSeams(d, id);
  solve(d);
  const named: Record<string, string> = {};
  if (low) named['ring-low'] = low;
  if (high) named['ring-high'] = high;
  fins.forEach((id, i) => id && (named[`fin-${i + 1}`] = id));
  nameAll(d, role, named);
}

const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });

export const finLantern: TemplateDef = {
  id: 'finLantern',
  version: 1,
  name: 'sen.finLantern',
  description: 'sen.finLantern.desc',
  word: 'sen.finLantern',
  status: 'beta',
  materials: ['plywood'],
  canMake: plywoodOnly,
  fallback: () => 'box',
  params: [
    num('diameter', 'sen.lanternDiameter', 90, 260, 130),
    num('height', 'sen.height', 80, 260, 150),
    { key: 'fins', label: 'sen.lanternFins', type: 'int', min: 5, max: 12, default: 8 },
    {
      key: 'twist', label: 'sen.lanternTwist', type: 'choice', default: 0, addon: { off: 0 },
      options: [0, 15, 30].map((v) => ({ value: v, label: `sen.lanternTwist.${v}` as MsgKey })),
      allowed: (v, p, m) => Number(v) === 0 || (lanternFits({ ...p, twist: v }, m.thickness) && cleanAll(finLantern, m, { ...p, twist: v })),
      why: () => 'sen.why.lanternTwist',
    },
  ],
  generate: generateLantern,
  sentence: { main: 'sen.s.finLantern' },
};
finLantern.limits = sheetLimits(finLantern, { diameter: 90, height: 80 });
finLantern.accepts = (m, p) => (!lanternFits(p, m.thickness) ? 'sen.why.lanternFins' : cleanAll(finLantern, m, p) ? null : 'sen.why.engineSize');
