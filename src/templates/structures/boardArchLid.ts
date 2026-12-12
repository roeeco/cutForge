// The arched lid box (PLYWOOD_ENGINE_PLAN.md 5d), plywood only. One strip of living hinge is the box's back, its top
// and a flap down its front: it starts at the floor behind the box, bends over the back's top corner (held there, as
// along its back and top, by the side plates' tabs in slots in its boards) and over the front's, the hinge, and hangs
// down the front as a flap whose end is free. Under the top the box is the two side plates, a front wall and a base.
// The flap opens by bending its corner; shut, a peg through a slot in the flap and one in the front wall holds it: the
// peg's head stays outside, so it comes out by hand. Built on the flex-door's strip (`addFlexStrip`, milestone 175),
// an open path of three legs.
import type { Design, P2, V3 } from '../../model/types';
import type { MsgKey } from '../../i18n';
import type { ParamDef, Params, TemplateDef } from '../types';
import { addDetail, addFreePanel, connectSeams, solve } from '../../model/ops';
import { toLocal } from '../../model/frame';
import { minWeb } from '../../model/materials';
import { addFlexStrip, pathLength, type FlexPath, type FlexPlane } from '../../model/tambour';
import { plywoodOnly } from './boards';
import { cleanAll } from './box';
import { flexMinRadius } from './boardFlex';
import { nameAll, sheetLimits } from './shaped';

type Role = (name: string, id: string) => void;
const num = (key: string, label: MsgKey, min: number, max: number, dflt: number): ParamDef => ({ key, label, type: 'number', unit: 'mm', min, max, default: dflt });

/** Where an arched lid box's parts are (the plates' plane: s from the front's outer face back, y up), or why it cannot be made. */
export type ArchLayout = {
  W: number;
  D: number;
  H: number;
  R: number;
  t: number;
  /** The strip's outer face's path: up the back, over the top, down the front to the flap's end. */
  path: FlexPath;
  /** The plates' inset from the strip's edges; the play between the flap and the front wall, and round the hinge. */
  inset: number;
  gap: number;
  /** The front wall's top; where the flap ends; the peg's height, its width and its slots' play. */
  front: number;
  flapEnd: number;
  pegY: number;
  peg: { w: number; head: number; ear: number; reach: number; play: number };
};

export function archLayout(W: number, D: number, H: number, R: number, t: number, clearance: number): ArchLayout | { why: MsgKey } {
  const inset = Math.max(3, t) + 1;
  const gap = Math.max(0.5, clearance);
  const play = Math.max(0.2, clearance);
  // the front wall stops where the hinge's bend starts, the play below it
  const front = H - R - gap;
  // the flap reaches about half way down the front
  const flapEnd = Math.max(0, H - R - Math.max(25, 0.5 * (H - R)));
  const peg = { w: Math.max(10, 3 * t), head: Math.max(8, 2 * t), ear: Math.max(3, t), reach: 4, play };
  const pegY = flapEnd + Math.max(8, 2 * t) + t / 2;
  if (R - t < 2 || D < 2 * R + 20 || W < 2 * inset + 2 * t + peg.w + 2 * peg.ear + 20) return { why: 'sen.why.archRoom' };
  // the peg's slot in the front wall below its top by a web, and in the flap above its end by one
  if (pegY + t / 2 + play + 2 * t > front || front < 20) return { why: 'sen.why.archRoom' };
  // k 0: the slit corners develop at their inner radius, as the flex-door's
  const path: FlexPath = { pts: [{ x: D, y: 0 }, { x: D, y: H }, { x: 0, y: H }, { x: 0, y: flapEnd }], Ro: R, t, k: 0, turn: 1 };
  return { W, D, H, R, t, path, inset, gap, front, flapEnd, pegY, peg };
}

/** An arc's points about (cx, cy), radius r, from angle a0 to a1 (radians), every 7.5° or less. */
const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number): P2[] => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / ((7.5 * Math.PI) / 180)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
};

/**
 * A side plate's outline (s, y): the strip's inside along the back and the top, its back corner round the band's
 * inner face; its front edge behind the front wall, its front corner the play inside the hinge's band.
 */
export function archPlate(L: ArchLayout): P2[] {
  const { D, H, R, t, gap } = L;
  const sF = 2 * t + gap, ri = R - t, rf = R - t - gap;
  // the front corner's arc meets the front edge where it is sF from the front
  const a0 = Math.PI - Math.acos(Math.min(1, Math.max(-1, (R - sF) / rf)));
  return [
    { x: sF, y: 0 },
    { x: D - t, y: 0 },
    ...arcPts(D - R, H - R, ri, 0, Math.PI / 2),
    { x: R, y: H - t },
    ...arcPts(R, H - R, rf, Math.PI / 2, a0),
  ];
}

/** The plates' plane: s from the front's outer face (z = D/2) back, y up; the strip's width across x. */
const archFrame = (D: number): FlexPlane => ({ O: [0, 0, D / 2] as V3, S: [0, 0, -1] as V3, Y: [0, 1, 0] as V3 });

function generateArchLid(d: Design, p: Params, role: Role) {
  const W = Number(p.width), D = Number(p.depth), H = Number(p.height), R = Number(p.radius);
  const t = d.material.thickness;
  const L = archLayout(W, D, H, R, t, d.material.clearance);
  if ('why' in L) return;
  // the strip: back, top and flap, held at its back
  const wall = addFlexStrip(d, archFrame(D), L.path, W, 0, pathLength(L.path), 0);
  if (!wall) return;
  const X0 = W / 2 - L.inset, sF = 2 * t + L.gap;
  // the side plates, each `inset` in from the strip's edge, their material inwards
  const outline = archPlate(L);
  const plates: string[] = [];
  for (const sgn of [1, -1] as const) {
    const id = addFreePanel(d, { frame: { o: [sgn * X0, 0, D / 2], u: [0, 0, -1], v: [0, 1, 0] }, side: sgn > 0 ? -1 : 1, outer: outline });
    if (id) plates.push(id);
  }
  // the front wall across the plates' front edges and a web past them (their tabs' slots closed), the play behind the
  // flap; the base between the plates a web up (the slots of its tabs closed below)
  const web = Math.max(minWeb(d.material), t);
  const Xf = X0 + Math.min(L.inset - 0.5, web);
  const front = addFreePanel(d, { frame: { o: [-Xf, 0, D / 2 - t - L.gap], u: [1, 0, 0], v: [0, 1, 0] }, side: -1, outer: [{ x: 0, y: 0 }, { x: 2 * Xf, y: 0 }, { x: 2 * Xf, y: L.front }, { x: 0, y: L.front }] });
  const base = addFreePanel(d, { frame: { o: [-X0 + t, web, D / 2 - sF], u: [1, 0, 0], v: [0, 0, -1] }, side: 1, outer: [{ x: 0, y: 0 }, { x: 2 * (X0 - t), y: 0 }, { x: 2 * (X0 - t), y: D - t - sF }, { x: 0, y: D - t - sF }] });
  solve(d);
  // the catch: a slot in the flap and one in the front wall, level, the peg's width and the board's thickness and play
  const flap = wall[wall.length - 1];
  const sw = L.peg.w + 2 * L.peg.play, sh = t + 2 * L.peg.play;
  const slot = (id: string | null, z: number) => {
    const B = id ? d.panels[id] : undefined;
    if (!B) return;
    const at = toLocal(B.frame, [0, L.pegY, z]);
    addDetail(d, B.id, 'rect', 'cut', at.x, at.y, sw, sh);
  };
  slot(flap.id, D / 2 - t / 2);
  slot(front, D / 2 - L.gap - (3 * t) / 2);
  // the peg: level through both slots, a head outside the flap wider than its slot, a little past the wall inside
  const { w: pw, head, ear, reach } = L.peg;
  const stem = 0.5 + t + L.gap + t + reach;
  const peg = addFreePanel(d, {
    frame: { o: [-pw / 2, L.pegY - t / 2, D / 2 + 0.5 + head], u: [1, 0, 0], v: [0, 0, -1] },
    side: 1,
    outer: [{ x: -ear, y: 0 }, { x: pw + ear, y: 0 }, { x: pw + ear, y: head }, { x: pw, y: head }, { x: pw, y: head + stem }, { x: 0, y: head + stem }, { x: 0, y: head }, { x: -ear, y: head }],
  });
  solve(d);
  for (const id of [...plates, front, base, ...wall.map((b) => b.id)]) if (id) connectSeams(d, id);
  solve(d);
  const first: Record<string, string> = {};
  plates.forEach((id, i) => (first[`plate-${i + 1}`] = id));
  if (front) first.front = front;
  if (base) first.base = base;
  wall.forEach((b, i) => (first[`wall-${i + 1}`] = b.id));
  if (peg) first.peg = peg;
  nameAll(d, role, first);
}

export const archLid: TemplateDef = {
  id: 'archLid',
  version: 1,
  status: 'beta',
  name: 'sen.archLid',
  description: 'sen.archLid.desc',
  word: 'sen.archLid',
  materials: ['plywood'],
  canMake: plywoodOnly,
  fallback: () => 'box',
  params: [
    num('width', 'sen.width', 80, 300, 160),
    num('depth', 'sen.depth', 60, 250, 110),
    num('height', 'sen.height', 50, 250, 90),
    num('radius', 'sen.rollRadius', 15, 80, 25),
  ],
  generate: generateArchLid,
  sentence: { main: 'sen.s.archLid' },
};
archLid.limits = (m, p) => {
  const out = sheetLimits(archLid, { width: 80, depth: 60, height: 50 })(m, p);
  Object.defineProperty(out, 'radius', {
    enumerable: true,
    get: () => {
      const hi = Math.max(15, Math.floor(Math.min((Number(p.depth) - 20) / 2, Number(p.height) - 40)));
      return { min: Math.min(hi, flexMinRadius(m, Number(p.width))), max: hi, why: 'sen.why.rollRadius' as MsgKey };
    },
  });
  return out;
};
archLid.accepts = (m, p) => {
  const W = Number(p.width), R = Number(p.radius);
  if (flexMinRadius(m, W) > 80) return 'sen.why.flexThick';
  if (R < flexMinRadius(m, W) - 1e-6) return 'sen.why.rollRadius';
  const L = archLayout(W, Number(p.depth), Number(p.height), R, m.thickness, m.clearance);
  if ('why' in L) return L.why;
  return cleanAll(archLid, m, p) ? null : 'sen.why.engineSize';
};
