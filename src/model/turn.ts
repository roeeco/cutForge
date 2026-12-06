// Turning a board placed on another board (or on the floor) about all three axes (the owner, 5 December 2026: "rotate
// added boards and dividers in all axes (gizmo needs an update as well)"). Besides its turn about its host's normal
// (`place.rot`), a placed board has two more:
// - `roll`: about the axis in its host's plane across its line, one end lifting while the board pivots on the other
//   (+: its right end, x = w, rises; −: its left end rises): a board stood on one corner, a flat board lifted on one
//   side, a ramp;
// - `tilt`: about its own line, after the roll: a standing board leans (+: toward its material side, −: away), pivoting
//   on its bottom line; a flat board lifts its back (+) or its front (−), pivoting on the other edge.
// Neither one sinks the board into its host: each pivots on the edge or end that stays down.
import type { Frame, PanelPlace, V3 } from './types';
import { matDir } from './frame';
import { v3add, v3clean, v3cross, v3dot, v3mul, v3norm, v3sub } from '../geom/v3';

/** The furthest a board may be turned off its host either way (degrees): at 90 it would lie in another plane. */
export const TURN_MAX = 85;

/** Rotate x about the unit axis a by th radians (Rodrigues). */
function rotAbout(x: V3, a: V3, th: number): V3 {
  const c = Math.cos(th), s = Math.sin(th);
  return v3add(v3add(v3mul(x, c), v3mul(v3cross(a, x), s)), v3mul(a, v3dot(a, x) * (1 - c)));
}

/** Turn a frame by `th` about the unit axis a through the point P. */
function turnAbout(f: Frame, a: V3, th: number, P: V3): Frame {
  return { ...f, o: v3add(P, rotAbout(v3sub(f.o, P), a, th)), u: rotAbout(f.u, a, th), v: rotAbout(f.v, a, th) };
}

/** Is a place turned off its host (rolled or tilted)? */
export const isTurned = (pl: PanelPlace | undefined): boolean => !!pl && (!!pl.roll || !!pl.tilt);

/**
 * A placed board's frame (as laid on its host, `f`) rolled and tilted off it. `out`: the direction out of the host's
 * face. The board's size picks the pivot of a turn the other way (−): without it the board pivots at its origin.
 */
export function turnedFrame(f: Frame, out: V3, pose: PanelPlace['pose'], place: PanelPlace, size?: { w: number; h: number }): Frame {
  const roll = place.roll ?? 0, tilt = place.tilt ?? 0;
  if (!roll && !tilt) return f;
  const rad = (deg: number) => (Math.max(-TURN_MAX, Math.min(TURN_MAX, deg)) * Math.PI) / 180;
  let g = f;
  // the direction out of the host's face, turned with the board
  let up = out;
  if (roll) {
    // u ↦ u cos + out sin: about (u × out), through the end that stays down
    const a = v3norm(v3cross(g.u, out));
    const P = roll < 0 && size ? v3add(g.o, v3mul(g.u, size.w)) : g.o;
    up = rotAbout(up, a, rad(roll));
    g = turnAbout(g, a, rad(roll), P);
  }
  if (tilt) {
    // v ↦ v cos + k sin: a standing board leans toward its material side, a flat one lifts away from its host
    const k = pose === 'standing' ? matDir(g) : up;
    const a = v3norm(v3cross(g.v, k));
    const P = pose === 'flat' && tilt < 0 && size ? v3add(g.o, v3mul(g.v, size.h)) : g.o;
    g = turnAbout(g, a, rad(tilt), P);
  }
  const clean = (x: V3): V3 => v3clean(x.map((c) => Math.round(c * 1e12) / 1e12) as V3);
  return { ...g, o: clean(g.o), u: clean(g.u), v: clean(g.v) };
}

