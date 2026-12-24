/**
 * Smart duplicate (the owner, 22 December 2026): duplicate a shape, move, turn or resize the copy without letting go of
 * it, and duplicating again repeats that step, as many times as asked. The step is read from the two shapes, the one
 * copied and the copy as it is now, so every way of changing the copy counts (a drag, a field, the arrow keys), and an
 * undone change is no longer part of it.
 *
 * A step is taken in the shape's own frame (new = copy · source⁻¹ · copy), as if each copy did to the next what was done
 * to it: a turn with a move goes round a ring, and a smaller copy standing on the last carries a still smaller one.
 */
import type { Design, Quat, Sculpt, Shape3, V3 } from '../model/types';
import { duplicateShapes } from './ops';
import { scaleShape, shapeSize } from './scale';
import { qConj, qMul, qNorm, qRot } from './xform';

/** Where a shape was when it was copied: its middle (in its list's frame), its turn and its size along its own axes. */
type Stand = { mid: V3; q: Quat; size: V3 };
/** The last duplicate: the copies' ids, each with the place of the shape it was made from. */
export type CopyStep = { to: string[]; from: Stand[] };

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, b: V3): V3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

function standOf(sc: Sculpt, id: string): Stand | null {
  const s: Shape3 | undefined = sc.shapes[id];
  if (!s) return null;
  const box = shapeSize(sc, id);
  // an empty shape (or the kernel not loaded): its own point and the numbers it has
  const c: V3 = box ? [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2] : [0, 0, 0];
  const own = s.size ? mul(s.size, (s.stretch as V3 | undefined) ?? [1, 1, 1]) : null;
  return { mid: add(s.at, qRot(s.q, c)), q: [...s.q] as Quat, size: own ?? (box ? sub(box.max, box.min) : [1, 1, 1]) };
}

/** Remember that `to` were copied from `from` (in the same order), so the next duplicate can repeat what is done to them. */
export function copyStep(sc: Sculpt, from: string[], to: string[]): CopyStep | null {
  const at = from.map((id) => standOf(sc, id));
  return from.length === to.length && at.every((x): x is Stand => !!x) ? { to: [...to], from: at } : null;
}

type Move = { id: string; f: V3; q: Quat; mid: V3; now: Stand };

/** What the step would do to each copy, or null when the copies have not been changed (or one is gone). */
export function stepOf(sc: Sculpt, step: CopyStep): Move[] | null {
  let changed = false;
  const out: Move[] = [];
  for (let i = 0; i < step.to.length; i++) {
    const a = step.from[i], b = standOf(sc, step.to[i]);
    if (!b) return null;
    const f = [0, 1, 2].map((k) => (a.size[k] > 1e-6 && Math.abs(b.size[k] / a.size[k] - 1) > 1e-5 ? b.size[k] / a.size[k] : 1)) as V3;
    const turn = qNorm(qMul(qConj(a.q), b.q));
    const t = qRot(qConj(a.q), sub(b.mid, a.mid));
    if (Math.hypot(...t) > 1e-4 || Math.hypot(turn[0], turn[1], turn[2]) > 1e-5 || f.some((x) => x !== 1)) changed = true;
    out.push({ id: step.to[i], f, q: qNorm(qMul(b.q, turn)), mid: add(b.mid, qRot(b.q, mul(f, t))), now: b });
  }
  return changed ? out : null;
}

/** One more copy of each, the step repeated; the new copies' ids, or none when there is no step yet. */
export function repeatStep(d: Design, step: CopyStep, smartGroup = false): string[] {
  const moves = d.sculpt && stepOf(d.sculpt, step);
  if (!moves) return [];
  const out = duplicateShapes(d, step.to, [0, 0, 0]);
  out.forEach((id, i) => {
    const s = d.sculpt!.shapes[id], m = moves[i];
    // sized about its middle, which stays where it is
    if (m.f.some((x) => x !== 1)) scaleShape(d, id, m.f, qRot(qConj(s.q), sub(m.now.mid, s.at)), { smartGroup });
    const c = qRot(qConj(s.q), sub(m.now.mid, s.at));
    const at = sub(m.mid, qRot(m.q, c)).map(r6) as V3;
    // set at its own height, not on the shape the last copy stood on
    if (s.on && !out.includes(s.on) && Math.abs(at[1] - s.at[1]) > 1e-6) delete s.on;
    s.at = at;
    s.q = m.q;
  });
  return out;
}
