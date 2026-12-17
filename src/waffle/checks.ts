// The waffle's checks (WAFFLE_MODE.md §6.4): each names the part and, where one
// exists, offers a fix. Problems are warnings: the file is always made.
import type { Design } from '../model/types';
import type { Issue } from '../model/validate';
import { kernelNow } from '../sculpt/kernel';
import { LETTER, type Fam } from './derive';
import type { Problem } from './finish';
import type { Finished } from './finish';

export type WaffleFix =
  | { kind: 'addSlice'; fam: Fam; at: number }
  | { kind: 'nudge'; fam: Fam; sliceId: string; problem: 'split' | 'thin' | 'narrow' }
  | { kind: 'groupHole'; id: string }
  | { kind: 'splitBig' };
export type WaffleIssue = Issue & { fix?: WaffleFix };

const other = (f: Fam): Fam => (f === 'a' ? 'b' : 'a');

/** A part's place along its slice → the other family's position through it (B's normal is A's direction; A's is −B's). */
export const throughAt = (fam: Fam, x: number) => (fam === 'a' ? x : -x);

export function problemIssue(p: Problem): WaffleIssue {
  switch (p.kind) {
    case 'unheld':
      return { key: 'val.w.unheld', vars: { part: p.part }, target: { kind: 'slice', family: p.fam, id: p.sliceId }, fix: { kind: 'addSlice', fam: other(p.fam), at: throughAt(p.fam, p.at) } };
    case 'split':
      return { key: 'val.w.split', vars: { part: p.part }, target: { kind: 'slice', family: p.fam, id: p.sliceId }, fix: { kind: 'nudge', fam: p.fam, sliceId: p.sliceId, problem: 'split' } };
    case 'thin':
      return { key: 'val.w.thin', vars: { part: p.part }, target: { kind: 'slice', family: p.fam, id: p.sliceId }, fix: { kind: 'nudge', fam: p.fam, sliceId: p.sliceId, problem: 'thin' } };
    case 'close':
      return { key: 'val.w.close', vars: { a: p.a, b: p.b }, target: { kind: 'slice', family: p.fam, id: p.ids[1] } };
    case 'big':
      return { key: 'val.w.big', vars: { part: p.part }, target: { kind: 'slice', family: p.fam, id: p.sliceId }, fix: { kind: 'splitBig' } };
    case 'flat':
      return { key: 'val.w.flat', vars: { a: p.a, b: p.b, deg: p.deg }, target: { kind: 'slice', family: p.fam, id: p.sliceId } };
    case 'clash':
      return { key: 'val.w.clash', vars: { a: p.a, b: p.b }, target: { kind: 'slice', family: p.fam, id: p.sliceId } };
    case 'adrift':
      return { key: 'val.w.adrift', vars: { parts: p.parts }, target: { kind: 'slice', family: p.fam, id: p.sliceId }, fix: { kind: 'addSlice', fam: other(p.fam), at: throughAt(p.fam, p.at) } };
    case 'jam':
      return { key: 'val.w.jam', vars: { part: p.part, a: p.a, b: p.b }, target: { kind: 'slice', family: p.fam, id: p.sliceId } };
    case 'blocked':
      return { key: 'val.w.blocked', vars: { part: p.part, other: p.other }, target: { kind: 'slice', family: p.fam, id: p.sliceId } };
    case 'narrow':
      return { key: 'val.w.narrow', vars: { part: p.part, mm: p.mm }, target: { kind: 'slice', family: p.fam, id: p.sliceId }, fix: { kind: 'nudge', fam: p.fam, sliceId: p.sliceId, problem: 'narrow' } };
    case 'missed':
      return { key: 'val.w.missed', vars: { shape: p.shape }, target: { kind: 'none', id: '' }, fix: { kind: 'addSlice', fam: 'a', at: p.at } };
  }
}

/** Top-level holes: they cut nothing. */
export function lonelyHoles(d: Design): string[] {
  const sc = d.sculpt;
  return sc ? sc.order.filter((id) => sc.shapes[id]?.hole) : [];
}

export function waffleChecks(d: Design, r: Finished | null): WaffleIssue[] {
  const out: WaffleIssue[] = [];
  for (const id of lonelyHoles(d)) out.push({ key: 'sculpt.holeAlone', vars: {}, target: { kind: 'shape', id }, fix: { kind: 'groupHole', id } });
  if (!kernelNow() || !r) return out;
  if (!r.parts.length) out.push({ key: 'val.w.empty', vars: {}, target: { kind: 'none', id: '' } });
  for (const p of r.problems) out.push(problemIssue(p));
  return out;
}

export { LETTER };
