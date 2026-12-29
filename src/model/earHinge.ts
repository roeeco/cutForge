// Ear hinges (the owner, 29 December 2026, after Cuttle's hinge box by bwente; a behaviour reference only:
// THIRD_PARTY.md, no path or drawing of it is used). A plywood box's lid is one board with a square pin cut on each of
// its two back corners; each side wall rises into a round ear at its back end, with a hole the pin turns in. Nothing is
// bought and nothing is glued on: the lid is held between the two side walls when the second one goes on.
//
// The hinge line runs over the back wall's middle, half a board above the walls' tops, so the closed lid lies flat on
// the walls. In numbers (all starting values for a test cut):
//   the pin    `pin` across and a board thick, so its corners turn in a circle of √(pin² + t²);
//   the hole   that circle and a play (PIN_PLAY);
//   the ear    wood round the hole, at least 2.5 mm (as a knuckle's, `pinSizes`);
//   the back wall lower than the others by what the pin's corners, which run the lid's whole back edge between the
//              ears, swing below its closed face, and a play: the reference has none there, and scrapes 0.6 mm;
//   the lid    notched beside each pin, clear of the ear all the way round.
// There is no stop: the lid turns past upright until it lies back.
import type { ConnGeom, Design, P2, Panel, PinLid, V3 } from './types';
import { chestFrame, type ChestFrame } from './chestHinge';
import { toLocal } from './frame';
import { matOf, tOf } from './materials';
import { trayRing } from './cartons';
import { v3cross, v3dot, v3mul } from '../geom/v3';
import { PIN_PLAY, SWING, type PinLayout } from './pinHinge';

/** The pin's width a board starts with (mm): square in its board, never under 3 mm. */
export const earPin = (t: number) => Math.max(3, t);

export type EarSizes = {
  /** The hole's diameter, the ear's radius, how much lower the back wall stands. */
  hole: number;
  R: number;
  dip: number;
};
export function earSizes(t: number, pin = earPin(t)): EarSizes {
  const round = Math.hypot(pin, t);
  const hole = round + PIN_PLAY;
  return { hole, R: hole / 2 + Math.max(2.5, 0.8 * t), dip: round / 2 - t / 2 + PIN_PLAY };
}

/** The least box an ear hinge takes, outside (mm): a lid between two notches, and a joint's room under the ears. */
export function earRoom(t: number, pin = earPin(t)): { width: number; depth: number; height: number } {
  const z = earSizes(t, pin);
  return { width: Math.ceil(2 * (t + SWING) + 20), depth: Math.ceil(2 * z.R + 2 * t + 10), height: Math.ceil(z.R + 3 * t + 6) };
}

type EarBox = { F: ChestFrame; t: number; z: EarSizes; /** How far the walls run past the back wall's outer face; how far the lid stands out past the walls. */ reach: number; over: number; /** The front wall's outer face, the width over the side walls. */ front: number; width: number };

/** The box an ear-hinged lid closes: four straight walls of plywood with level tops, and room for the hinge. */
function earBox(d: Design, trayId: string, pin?: number): EarBox | 'shape' | 'room' {
  const box = d.trays?.[trayId];
  const F = box && !box.lidOf ? chestFrame(d, trayId) : null;
  if (!box || !F || matOf(d, box.baseId).kind !== 'plywood') return 'shape';
  const ring = trayRing(d, box).map((r) => d.panels[r.wall]);
  const top = (w: Panel) => v3dot([w.frame.o[0] - F.o[0], w.frame.o[1] - F.o[1], w.frame.o[2] - F.o[2]], F.up) + w.h * v3dot(w.frame.v, F.up);
  if (ring.some((w) => Math.abs(top(w)) > 0.05 || (w.sketch.kind === 'wall' && (Object.keys(w.sketch.corners ?? {}).length || w.sketch.inserts?.length)) || Math.abs(tOf(d, w.id) - F.t) > 1e-6)) return 'shape';
  const t = F.t;
  const z = earSizes(t, pin);
  const front = F.band(F.box.front, 'fwd')[1], width = F.band(F.box.right, 'dir')[1];
  const room = earRoom(t, pin);
  if (width < room.width || front < room.depth || box.height < room.height) return 'room';
  // the lid: flush with the base where the walls stand in on tabs, a board past the walls where they run past each other
  const B = d.panels[box.baseId];
  const inset = Math.max(0, (B.w - width) / 2);
  const reach = box.slotCorners ?? 0;
  const over = reach > 0 ? Math.min(reach, Math.max(t, inset)) : inset;
  return { F, t, z, reach, over, front, width };
}

/** Why this box cannot have an ear hinge (null when it can). */
export function earWhy(d: Design, trayId: string, pin?: number): 'shape' | 'room' | null {
  const b = earBox(d, trayId, pin);
  return typeof b === 'string' ? b : null;
}

/** Where an ear-hinged lid is on its box as it now is, and its hinge line. */
export function earLayout(d: Design, h: Pick<PinLid, 'tray' | 'pin' | 'play'>): PinLayout | null {
  const b = earBox(d, h.tray, h.pin);
  if (typeof b === 'string') return null;
  const { F, t, z, over, front, width } = b;
  const W = width + 2 * over, D = front + over;
  // across the lid from its back edge (the back wall's outer face): the pin, the notch the ear stands in
  const c = t / 2, p0 = c - h.pin / 2, p1 = c + h.pin / 2, n1 = c + z.R + SWING;
  // along it: the pin runs from the lid's side through the ear to the lid's body, a play inside the side wall's face
  const n = over + t + h.play;
  const y = (a: number) => D - a;
  // (flush with the walls below it, its corners are square as theirs)
  const r = over > 0 ? Math.min(d.trays[h.tray].cornerRadius ?? 0, Math.min(W, D) / 4) : 0;
  const pts: P2[] = [
    ...(r > 0 ? round(r, r, r, 180, 270) : [{ x: 0, y: 0 }]),
    ...(r > 0 ? round(W - r, r, r, 270, 360) : [{ x: W, y: 0 }]),
    { x: W, y: y(n1) }, { x: W - n, y: y(n1) }, { x: W - n, y: y(p1) }, { x: W, y: y(p1) }, { x: W, y: y(p0) },
    { x: 0, y: y(p0) }, { x: 0, y: y(p1) }, { x: n, y: y(p1) }, { x: n, y: y(n1) }, { x: 0, y: y(n1) },
  ];
  const u = [...F.dir] as V3, v = v3mul(F.fwd, -1);
  const side = (v3dot(v3cross(u, v), F.up) >= 0 ? 1 : -1) as 1 | -1;
  return { lid: { frame: { o: F.at(-over, D, 0), u, v, side }, pts }, axis: { o: F.at(0, c, c), dir: u }, knuckles: [], hole: z.hole };
}

/** How far a box's ear-hinged lid stands out past its walls (mm); 0 without one. */
export function boxLidOverhang(d: Design, trayId: string): number {
  const h = d.order.map((id) => d.panels[id]?.pinLid).find((x) => x?.tray === trayId && x.style === 'ears');
  const b = h && earBox(d, trayId, h.pin);
  return b && typeof b !== 'string' ? b.over : 0;
}

function round(cx: number, cy: number, r: number, a0: number, a1: number): P2[] {
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 10));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
}
const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const HAIR = 0.02;

/**
 * Put every ear hinge on its box's walls (`solve`, after the joints are worked out), on each wall's own joint with the
 * base: the ears and their holes on the side walls, the back wall lowered under the lid's back edge. Where the walls
 * meet edge to edge, the side wall has the corner under its ear and the back wall gives way there.
 */
export function applyEarHinges(d: Design, parentOf: (id: string) => { geom?: ConnGeom } | null) {
  for (const id of d.order) {
    const h = d.panels[id]?.pinLid;
    if (h?.style !== 'ears') continue;
    const b = earBox(d, h.tray, h.pin);
    if (typeof b === 'string') continue;
    const { F, t, z, reach } = b;
    const c = t / 2;
    const add = (P: Panel, poly: P2[]) => parentOf(P.id)?.geom?.adds.push({ panelId: P.id, poly, flat: true });
    const cut = (P: Panel, poly: P2[]) => {
      const g = parentOf(P.id)?.geom;
      if (g) g.cuts = [...(g.cuts ?? []), { panelId: P.id, poly }];
    };
    const onBack = (P: Panel, pts: P2[]) => {
      const [a0, a1] = F.band(P, 'fwd');
      return pts.map((q) => toLocal(P.frame, F.at(q.x, (a0 + a1) / 2, q.y)));
    };
    const back = F.box.back;
    for (const k of ['left', 'right'] as const) {
      const S = F.box[k];
      const [s0, s1] = F.band(S, 'dir');
      const onSide = (pts: P2[]) => pts.map((q) => toLocal(S.frame, F.at((s0 + s1) / 2, q.x, q.y)));
      if (reach > 0) {
        // the wall runs on under the ear: its round top, straight down onto the wall
        add(S, onSide([{ x: c + z.R, y: -HAIR }, ...round(c, c, z.R, 0, 180), { x: Math.max(c - z.R, -reach), y: -HAIR }]));
      } else {
        const own = Math.max(z.R - c, t);
        add(S, onSide(round(c, c, z.R, 0, 350)));
        add(S, onSide(rect(0, -own, t, HAIR)));
        add(S, onSide(rect(c, -HAIR, c + z.R, c)));
        cut(back, onBack(back, rect(k === 'left' ? s0 - 1 : s0 - HAIR, -own - 0.01, k === 'left' ? s1 + HAIR : s1 + 1, 1)));
      }
      parentOf(S.id)?.geom?.holes.push({ panelId: S.id, poly: onSide(round(c, c, z.hole / 2, 0, 350)) });
    }
    cut(back, onBack(back, rect(-reach - 1, -z.dip, b.width + reach + 1, 1)));
  }
}
