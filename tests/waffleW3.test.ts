// SHAPES_STUDIO_PLAN.md W3: checks a class can trust. Parts that hold each other but not the rest; slices turned so
// their parts cannot slide together either way; a neck that may snap; a shape no slice goes through.
import { beforeAll, describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { kernel, kernelNow } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { waffleParts, waffleResult } from '../src/waffle/pieces';
import { waffleChecks } from '../src/waffle/checks';
import { applyFix } from '../src/waffle/fixes';
import { deriveWaffle } from '../src/waffle/derive';
import { setBase, setSliceAngles } from '../src/waffle/ops';
import { MATERIALS } from '../src/model/materials';
import type { Design, WaffleSpec } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
beforeAll(async () => {
  await kernel();
});
const model = (d: Design) => deriveWaffle(kernelNow()!, d)!;
const kinds = (d: Design) => waffleParts(d).problems.map((p) => p.kind);
function design(spec: Partial<WaffleSpec>, ...boxes: [number, number, number, number, number][]): Design {
  const d: Design = { ...createWaffleDesign(PLY), outcome: 'waffle' };
  for (const [x, z, w, dd, h] of boxes) addShape(d, primitiveShape('box', { x, z, w, d: dd }, h));
  d.waffle = { turn: 0, a: { spacing: { by: 'count', n: 2 } }, b: { spacing: { by: 'count', n: 2 } }, ...spec };
  return d;
}

describe('W3: held by nothing', () => {
  it('two boxes apart: each a group of its own; a plate holds both', () => {
    const d = design(
      { a: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'a1', at: -15 }, { id: 'a2', at: 15 }] }, b: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'b1', at: -100 }, { id: 'b2', at: 100 }] } },
      [-100, 0, 60, 60, 50],
      [100, 0, 60, 60, 50],
    );
    const p = waffleParts(d).problems.filter((x) => x.kind === 'adrift');
    expect(p).toHaveLength(1);
    expect(p[0].kind === 'adrift' && p[0].parts.split(', ').length).toBe(3);
    setBase(d, model(d), { margin: 10 });
    expect(kinds(d)).not.toContain('adrift');
  });
});

describe('W3: sliding together', () => {
  const box = () => design({ a: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'a1', at: -30 }, { id: 'a2', at: 30 }] }, b: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'b1', at: -30 }, { id: 'b2', at: 30 }] } }, [0, 0, 120, 120, 80]);
  it('upright slices slide together', () => {
    expect(kinds(box())).toEqual([]);
  });
  it('one A tilted: B cannot slide down onto both, but the A parts go up into B, so nothing is said', () => {
    const d = box();
    setSliceAngles(d, model(d), 'a', 'a1', { tilt: 15 });
    expect(kinds(d)).not.toContain('jam');
  });
  it('an A and a B tilted: neither order works, so each B part says which slots disagree', () => {
    const d = box();
    setSliceAngles(d, model(d), 'a', 'a1', { tilt: 15 });
    setSliceAngles(d, model(d), 'b', 'b1', { tilt: 15 });
    const jams = waffleParts(d).problems.filter((p) => p.kind === 'jam');
    expect(jams.length).toBeGreaterThan(0);
    for (const j of jams) expect(j.kind === 'jam' && [j.a, j.b].sort()).toEqual(['A1', 'A2']);
    // said in words, naming the part and both slices
    const issue = waffleChecks(d, waffleResult(d)).find((i) => i.key === 'val.w.jam')!;
    expect(issue.vars).toMatchObject({ a: 'A1', b: 'A2' });
  });
});

describe('W3: coverage', () => {
  it('a small shape between the slices is left out, and the fix puts a slice through it', () => {
    const d = design({ a: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'a1', at: -30 }, { id: 'a2', at: 30 }] }, b: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'b1', at: -30 }, { id: 'b2', at: 30 }] } }, [0, 0, 120, 120, 80]);
    const knob = addShape(d, primitiveShape('cylinder', { x: 4, z: 6, w: 16, d: 16, y: 80 }, 20));
    const missed = waffleParts(d).problems.filter((p) => p.kind === 'missed');
    expect(missed.map((p) => p.kind === 'missed' && p.shape)).toEqual([knob]);
    const issue = waffleChecks(d, waffleResult(d)).find((i) => i.key === 'val.w.missed')!;
    expect(issue.fix).toBeDefined();
    const fixed = produce(d, (x) => void applyFix(x as Design, issue.fix!));
    expect(kinds(fixed)).not.toContain('missed');
  });
  it('every shape of a plain box is in, and a shape hidden inside another is not asked for', () => {
    const d = design({}, [0, 0, 120, 120, 80]);
    addShape(d, primitiveShape('cylinder', { x: 4, z: 6, w: 16, d: 16 }, 20));
    expect(kinds(d)).not.toContain('missed');
  });
});
