// The assembly steps (WAFFLE_MODE.md §6.7, SHAPES_STUDIO_PLAN.md W5): the plate (and its rim), each slice cut in
// keyed pieces glued first, then one family standing one slice at a time, then the other slid onto it: B down over
// A as usual, or, where turned A slices let only that, A up into B from below (`Finished.order`).
import type { WaffleModel } from './derive';
import type { Finished } from './finish';

export type Step =
  | { kind: 'plate' }
  | { kind: 'rim' }
  /** A slice cut in keyed pieces (W4): glued at its keys before it goes in. */
  | { kind: 'glue'; fam: 'a' | 'b'; sliceId: string; label: string; pieces: string }
  /** A slice standing in place; `cross`: the slices its slots take. */
  | { kind: 'a'; sliceId: string; label: string; cross: string; up?: boolean }
  /** B slid down over `over`; `stand`: B stands first and A comes up into it. */
  | { kind: 'b'; sliceId: string; label: string; over: string; stand?: boolean };

/** "A1–A4" for consecutive labels, else "A1, A3". */
export function labelRange(labels: string[]): string {
  if (!labels.length) return '';
  const nums = labels.map((l) => Number(l.slice(1))).sort((a, b) => a - b);
  const p = labels[0][0];
  const run = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  return run && nums.length > 1 ? `${p}${nums[0]}–${p}${nums[nums.length - 1]}` : nums.map((n) => `${p}${n}`).join(', ');
}

export function assemblySteps(m: WaffleModel, f: Finished): Step[] {
  const out: Step[] = [];
  if (f.plate) out.push({ kind: 'plate' });
  if (f.plate?.rim) out.push({ kind: 'rim' });
  const has = (fam: 'a' | 'b', id: string) => f.parts.some((p) => p.fam === fam && p.sliceId === id);
  const label = (fam: 'a' | 'b', id: string) => m.slices.find((x) => x.fam === fam && x.id === id)?.label ?? '';
  const partners = (fam: 'a' | 'b', id: string) =>
    labelRange([...new Set(f.crossings.filter((c) => (fam === 'a' ? c.a : c.b) === id && c.aParts.length && c.bParts.length).map((c) => (fam === 'a' ? label('b', c.b) : label('a', c.a))))].filter(Boolean));
  // a slice in keyed pieces is glued whole first
  const glued = (fam: 'a' | 'b', id: string) => {
    const pieces = f.parts.filter((p) => p.fam === fam && p.sliceId === id && p.of);
    if (pieces.length) out.push({ kind: 'glue', fam, sliceId: id, label: label(fam, id), pieces: pieces.map((p) => p.label).join(', ') });
  };
  const up = f.order === 'aUp';
  const A = m.slices.filter((s) => s.fam === 'a' && has('a', s.id)), B = m.slices.filter((s) => s.fam === 'b' && has('b', s.id));
  if (!up) {
    for (const s of A) (glued('a', s.id), out.push({ kind: 'a', sliceId: s.id, label: s.label, cross: partners('a', s.id) }));
    for (const s of B) (glued('b', s.id), out.push({ kind: 'b', sliceId: s.id, label: s.label, over: partners('b', s.id) }));
  } else {
    for (const s of B) (glued('b', s.id), out.push({ kind: 'b', sliceId: s.id, label: s.label, over: partners('b', s.id), stand: true }));
    for (const s of A) (glued('a', s.id), out.push({ kind: 'a', sliceId: s.id, label: s.label, cross: partners('a', s.id), up: true }));
  }
  return out;
}

type T = (k: never, v?: Record<string, string | number>) => string;
/** A step in words (the steps bar and the spec sheet). */
export function stepLine(s: Step, plate: boolean, tr: T): string {
  const t = tr as unknown as (k: string, v?: Record<string, string | number>) => string;
  switch (s.kind) {
    case 'plate':
      return t('steps.plate');
    case 'rim':
      return t('steps.rim');
    case 'glue':
      return t('steps.glue', { part: s.label, pieces: s.pieces });
    case 'a':
      if (s.up) return t('steps.aUp', { part: s.label, over: s.cross });
      return s.cross ? t(plate ? 'steps.aPlateCross' : 'steps.aCross', { part: s.label, cross: s.cross }) : t(plate ? 'steps.aPlate' : 'steps.a', { part: s.label });
    case 'b':
      if (s.stand) return t(plate ? 'steps.aPlate' : 'steps.a', { part: s.label });
      return s.over ? t('steps.b', { part: s.label, over: s.over }) : t('steps.bAlone', { part: s.label });
  }
}
