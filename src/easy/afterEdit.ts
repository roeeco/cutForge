// After an edit is made (a field set, a drag let go, a button pressed), what it did to the box is checked against the
// design before it (the owner's ask: limit what breaks the net or the assembly; fortify the repair). Two answers:
//   - what the edit broke that is put right the way the student would, as part of the same edit (`MENDS`): a glue
//     flap narrowed to the room it has, a divider made just lower than a flap that comes in as the box closes;
//   - what the edit broke that takes the box apart or its net (`BREAKS`): the edit is not made, unless the student
//     says to make it anyway.
// What it made of anything else (a shape near an edge, a piece too big for the sheet) is left to the check, as before.
// And an edit that puts the last wall on a board walled all around makes it the box *Add walls all around* would have
// made (src/model/adoptBox.ts), unless that brings a problem of its own.
// During a drag nothing is checked: the limits a tool keeps while it is used are its own (a divider drawn under the
// flaps, an outline point that would make it cross itself refused, a shape kept off the joints in Quick build).
import { produce } from 'immer';
import type { Design } from '../model/types';
import { validate, type Issue } from '../model/validate';
import { blocking, fixIssue, issueSig } from './fix';
import { adoptBox, newlyWalled } from '../model/adoptBox';

/** Problems that take apart how the box goes together or lies flat. An edit that makes one is not made unasked. */
export const BREAKS = new Set([
  // a joint whose boards no longer meet, boards running into each other, an outline crossing itself
  'val.broken',
  'val.collide',
  'val.selfCross',
  // the net's pieces on each other; a board that lost the edge it stood on, or most of a joint's edge
  'val.netOverlap',
  'val.orphan',
  'val.littleContact',
  // a line cutting a board in two; a flap closing the box with no room past a divider; two closing flaps in one place
  'val.lineSplits',
  'val.flapHitsDividerEnd',
  'val.dustCollide',
  // crossing dividers leaning both ways: they cannot be slid together
  'val.crossLocked',
]);

/** Problems an edit makes that are put right as it is made, as the student would: their fix changes nothing else. */
export const MENDS = new Set(['val.flapCovers', 'val.flapPast', 'val.flapsCollide', 'val.flapHitsDivider', 'val.flapHitsDividerEnd']);

/**
 * `boxed`: the boxes (tray ids) the edit's walls made. `cut`: the folds the edit had the app cut so the net fits its
 * sheet (`Connection.autoCut`, milestone 69): the walls they held are pieces of their own now, and the student is told
 * (the walkthrough of 6 December 2026: a box made taller split its net in silence).
 */
export type EditCheck = { design: Design; mended: Issue[]; broke: Issue[]; boxed: string[]; cut: string[] };

/** The folds of `after` cut to fit the sheet that were not in `before`. */
export function newlyCut(before: Design, after: Design): string[] {
  return Object.values(after.connections)
    .filter((c) => c.split && c.autoCut && !c.cut && !(before.connections[c.id]?.split && before.connections[c.id]?.autoCut))
    .map((c) => c.id);
}

/** The blocking problems of a design the store holds (frozen: each is checked once). */
const seen = new WeakMap<Design, Issue[]>();
export function problemsOf(d: Design): Issue[] {
  let v = seen.get(d);
  if (!v) {
    v = d.order.length ? validate(d).filter(blocking) : [];
    if (Object.isFrozen(d)) seen.set(d, v);
  }
  return v;
}

/**
 * What an edit (`before` to `after`) broke: those it mends, done, in `design` (as `after` when none); and those that
 * break the box, which it would not make. Problems `before` already had are not the edit's.
 */
export function checkEdit(before: Design, after: Design): EditCheck {
  const had = new Set(problemsOf(before).map(issueSig));
  const fresh = (d: Design) => problemsOf(d).filter((i) => !had.has(issueSig(i)));
  let cur = after;
  let now = fresh(cur);
  const mended: Issue[] = [];
  const tried = new Set<string>();
  for (let n = 0; n < 12; n++) {
    const i = now.find((x) => MENDS.has(x.key) && !tried.has(issueSig(x)));
    if (!i) break;
    tried.add(issueSig(i));
    let ok = false;
    const next = produce(cur, (d) => void (ok = fixIssue(d as Design, i)));
    if (!ok || next === cur) continue;
    cur = next;
    mended.push(i);
    now = fresh(cur);
  }
  const broke = now.filter((i) => BREAKS.has(i.key));
  let boxed: string[] = [];
  const rings = broke.length ? [] : newlyWalled(before, cur);
  if (rings.length) {
    let ids: string[] = [];
    const next = produce(cur, (d) => void (ids = rings.map((r) => adoptBox(d as Design, r))));
    const was = new Set(now.map(issueSig));
    if (!fresh(next).some((i) => !was.has(issueSig(i)))) {
      cur = next;
      boxed = ids;
    }
  }
  return { design: cur, mended, broke, boxed, cut: broke.length ? [] : newlyCut(before, cur) };
}
