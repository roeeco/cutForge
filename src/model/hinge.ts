// Hinge angle: one number from 0° to 360° for how a grown panel turns about
// its parent edge, replacing the separate Up/Down choice in the interface.
//
// Measured from the parent's material face (its top, for a panel on the
// floor), through the inside: 90° stands the new panel upright on top, 180°
// continues flat outward, 270° hangs straight down, 0°/360° fold it onto or
// under the parent. The model keeps storing the fold angle (0–180) and the
// face it rises from (`dir`), so existing projects need no migration:
// Up a = a, Down a = 360 − a.
import type { Connection, ConnectionKind, Design } from './types';
import type { GrowDir } from './frame';
import { edgeLength, growFrame, toWorld } from './frame';
import { connectionsFor, matOf, slantCut, tOf } from './materials';
import { hingedFrame } from './pinJoint';
import { defaultOffset, hasSideWalls, seatingOf } from './ops';
import type { EdgeArg } from './edges';

const EPS = 1e-6;

export function norm360(h: number): number {
  const r = ((h % 360) + 360) % 360;
  return Math.abs(r - 360) < EPS ? 0 : r;
}

export function hingeOf(angle: number, dir: GrowDir): number {
  return norm360(dir === 'up' ? angle : 360 - angle);
}

export function fromHinge(h: number): { angle: number; dir: GrowDir } {
  const x = norm360(h);
  return x <= 180 + EPS ? { angle: x, dir: 'up' } : { angle: 360 - x, dir: 'down' };
}

/** Upright on either face of the parent: square laser-cut joints fit. */
export function isSquare(h: number): boolean {
  const x = norm360(h);
  return Math.abs(x - 90) < EPS || Math.abs(x - 270) < EPS;
}

/** Leaning over the parent (top side 0–90°, under side 270–360°) rather than out past its edge. */
export function leansInward(h: number): boolean {
  const x = norm360(h);
  return (x > EPS && x < 90 - EPS) || (x > 270 + EPS && x < 360 - EPS);
}

/** Smallest angle to the parent face a panel can turn to before it lies on the parent. */
export const MIN_HINGE = 10;

export type HingeZone = 'ok' | 'support' | 'bad';
export type HingeReason = 'onPanel' | 'flat' | 'floor' | 'outward' | 'needsWalls' | 'pinEnd';
export type HingeCheck = {
  zone: HingeZone;
  /** (Set too where a board is joined well at its edge but, as `lean`, side walls would have to hold it.) */
  reason?: HingeReason;
  /** Connections that work at this angle (empty when nothing does). */
  kinds: ConnectionKind[];
  /** Growing is not possible until this is fixed. */
  blocking: boolean;
  /** Side walls next to this edge would fix it (or hold it better). */
  sideWalls: boolean;
};

/**
 * Can a panel turned to hinge angle `h` on this edge be built? Used to colour
 * the dial, to explain, and to offer side walls where they help.
 *
 * Only physically impossible angles are errors (red, blocking): lying on the
 * parent and going through the floor. Everything else can be built; amber
 * angles get a note (and side walls where they would hold the panel), and the
 * export check still flags a leaning panel that nothing holds.
 */
export function checkHinge(d: Design, parentId: string, edge: EdgeArg, h: number, height: number, joint?: Connection): HingeCheck {
  const x = norm360(h);
  if (joint?.kind === 'pins') return checkPins(d, joint, x);
  const m = matOf(d, parentId);
  const parent = d.panels[parentId];
  if (x < MIN_HINGE - EPS || x > 360 - MIN_HINGE + EPS) return { zone: 'bad', reason: 'onPanel', kinds: [], blocking: true, sideWalls: false };
  const { angle, dir } = fromHinge(x);
  if (parent && belowFloor(d, parentId, edge, angle, dir, height)) return { zone: 'bad', reason: 'floor', kinds: [], blocking: true, sideWalls: false };
  const kinds = connectionsFor(m, isSquare(x) ? 90 : angle);
  const note = (reason: HingeReason, sideWalls = false): HingeCheck => ({ zone: 'support', reason, kinds, blocking: false, sideWalls });
  if (Math.abs(x - 180) < 0.5) return note('flat');
  if (isSquare(x) || m.kind !== 'plywood') return { zone: 'ok', kinds, blocking: false, sideWalls: false };
  // side walls standing over the parent can hold a plywood board that leans in, in slanted slots (`lean`)
  const byWalls = leansInward(x) && !hasSideWalls(d, parentId, edge, dir);
  // plywood off 90° joins as a corner of that angle does (the owner, 25 December 2026): fingers, or tabs and slots
  if (slantCut(angle)) return { zone: 'ok', kinds, blocking: false, sideWalls: byWalls, ...(byWalls ? { reason: 'needsWalls' as const } : {}) };
  if (!leansInward(x)) return note('outward');
  return byWalls ? note('needsWalls', true) : { zone: 'ok', kinds, blocking: false, sideWalls: false };
}

/** A board hinged on pins opens from shut, square on its parent, to flat beyond it. */
function checkPins(d: Design, c: Connection, x: number): HingeCheck {
  const kinds = connectionsFor(matOf(d, c.b.panelId), 90);
  const no = (reason: HingeReason): HingeCheck => ({ zone: 'bad', reason, kinds, blocking: true, sideWalls: false });
  const angle = c.dir === 'up' ? x : norm360(360 - x);
  if (angle < 90 - EPS || angle > 180 + EPS) return no('pinEnd');
  const B = d.panels[c.b.panelId], f = hingedFrame(d, { ...c, angle });
  if (f && B && Math.min(...[0, B.w].flatMap((a) => [0, B.h].flatMap((b) => [0, tOf(d, B.id)].map((z) => toWorld(f, a, b, z)[1])))) < -0.05) return no('floor');
  return { zone: 'ok', kinds, blocking: false, sideWalls: false };
}

/** Would the new panel dip below the floor (world y = 0)? */
function belowFloor(d: Design, parentId: string, edge: EdgeArg, angle: number, dir: GrowDir, height: number): boolean {
  const parent = d.panels[parentId];
  const m = matOf(d, parentId), t = m.thickness;
  const kind = connectionsFor(m, Math.abs(angle - 90) < EPS ? 90 : angle)[0];
  const f = growFrame(parent, edge, angle, dir, t, seatingOf(kind, angle), defaultOffset(d, kind, parentId, angle));
  const w = edgeLength(parent, edge);
  let lo = Infinity;
  for (const [px, py] of [[0, 0], [w, 0], [w, height], [0, height]])
    for (const z of [0, t]) lo = Math.min(lo, toWorld(f, px, py, z)[1]);
  // (cut square, the ends of slanted fingers and tabs stand proud of the parent's far face, by less than a thickness)
  const proud = Math.abs(angle - 90) >= EPS && (kind === 'finger' || kind === 'tabslot') ? t : 0;
  return lo < -proud - 0.05;
}

/**
 * Snap a dragged hinge angle: 5° steps (1° with `fine`), pulled onto the
 * nearest multiple of 45° within 3°.
 */
export function snapHinge(raw: number, fine = false): number {
  const x = norm360(raw);
  const m45 = Math.round(x / 45) * 45;
  if (!fine && Math.abs(x - m45) <= 3) return norm360(m45);
  const step = fine ? 1 : 5;
  return norm360(Math.round(x / step) * step);
}

/**
 * Turn a panel on its hinge from `from` toward `to` (degrees, counted on past 0 and 360), as a real one turns: it stops
 * where it meets the parent or the floor and does not pass through to the far side. A panel already where it cannot be
 * goes straight to `to`, if that is a place it can.
 */
export function turnHinge(from: number, to: number, zoneAt: (h: number) => HingeZone): { at: number; stopped: boolean } {
  const bad = (h: number) => zoneAt(norm360(h)) === 'bad';
  if (bad(from)) return bad(to) ? { at: from, stopped: true } : { at: to, stopped: false };
  const way = Math.sign(to - from);
  let at = from;
  while (way) {
    const next = way > 0 ? Math.min(to, Math.floor(at + EPS) + 1) : Math.max(to, Math.ceil(at - EPS) - 1);
    if (bad(next)) return { at, stopped: true };
    at = next;
    if (Math.abs(at - to) < EPS) break;
  }
  return { at: to, stopped: false };
}

export type HingeRun = { a0: number; a1: number; zone: HingeZone };

/** The whole turn, 0–360°, as runs of what can be built, each end found to half a degree. */
export function hingeRuns(zoneAt: (h: number) => HingeZone): HingeRun[] {
  const STEP = 5;
  const runs: HingeRun[] = [];
  const add = (a0: number, a1: number, zone: HingeZone) => {
    const last = runs[runs.length - 1];
    if (last?.zone === zone) last.a1 = a1;
    else if (a1 > a0) runs.push({ a0, a1, zone });
  };
  for (let a = 0; a < 360; a += STEP) {
    // (a zone one angle wide, like flat at 180°, is passed over)
    const z0 = zoneAt(a + 0.6), z1 = zoneAt(a + STEP - 0.6);
    if (z0 === z1) {
      add(a, a + STEP, z0);
      continue;
    }
    let lo = a + 0.6, hi = a + STEP - 0.6;
    while (hi - lo > 0.5) {
      const mid = (lo + hi) / 2;
      if (zoneAt(mid) === z0) lo = mid;
      else hi = mid;
    }
    const at = Math.round(lo + hi) / 2;
    add(a, at, z0);
    add(at, a + STEP, z1);
  }
  return runs;
}
