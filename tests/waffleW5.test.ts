// SHAPES_STUDIO_PLAN.md W5: the steps follow what the slide check found, glue what was split and the rim first, and
// name each slice's partners; the printed plan gives each piece its step and every page the fit and the order.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, kernelNow } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { waffleParts } from '../src/waffle/pieces';
import { deriveWaffle } from '../src/waffle/derive';
import { assemblySteps, stepLine } from '../src/waffle/steps';
import { setBase, setSliceAngles } from '../src/waffle/ops';
import { outcomeHooks } from '../src/model/pieces';
import { MATERIALS } from '../src/model/materials';
import { translate, type MsgKey } from '../src/i18n';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
beforeAll(async () => {
  await kernel();
});
const model = (d: Design) => deriveWaffle(kernelNow()!, d)!;
const steps = (d: Design) => assemblySteps(model(d), waffleParts(d));
function box(w = 120): Design {
  const d: Design = { ...createWaffleDesign(PLY), outcome: 'waffle' };
  addShape(d, primitiveShape('box', { x: 0, z: 0, w, d: 120 }, 80));
  d.waffle = { turn: 0, a: { spacing: { by: 'count', n: 2 }, slices: [{ id: 'a1', at: -30 }, { id: 'a2', at: 30 }] }, b: { spacing: { by: 'count', n: 2 } } };
  return d;
}
const t = (k: MsgKey, v?: Record<string, string | number>) => translate('en', k, v);

describe('W5: the order', () => {
  it('upright: A stands, B slides down over the A slices it crosses', () => {
    const s = steps(box());
    expect(s.map((x) => x.kind)).toEqual(['a', 'a', 'b', 'b']);
    expect(stepLine(s[0], false, t as never)).toBe('Stand A1 in place: its slots take B1–B2');
    expect(stepLine(s[2], false, t as never)).toBe('Slide B1 down over A1–A2');
  });
  it('A tilted, no plate: B stands first and each A goes up into it from below', () => {
    const d = box();
    setSliceAngles(d, model(d), 'a', 'a1', { tilt: 15 });
    expect(waffleParts(d).order).toBe('aUp');
    const s = steps(d);
    expect(s.map((x) => x.kind)).toEqual(['b', 'b', 'a', 'a']);
    expect(stepLine(s[0], false, t as never)).toBe('Stand B1 in place');
    expect(stepLine(s[2], false, t as never)).toBe('Push A1 up into B1–B2 from below');
  });
  it('A tilted on a plate: both stand in it, so B must come down, and is said to jam', () => {
    const d = box();
    setSliceAngles(d, model(d), 'a', 'a1', { tilt: 15 });
    setBase(d, model(d), { margin: 10 });
    expect(waffleParts(d).order).toBe('bDown');
    expect(waffleParts(d).problems.some((p) => p.kind === 'jam')).toBe(true);
  });
  it('the rim after the plate, and a split slice glued before it goes in', () => {
    const d = box(900);
    d.material = { ...d.material, sheetW: 600, sheetH: 400 };
    d.waffle!.splitBig = true;
    setBase(d, model(d), { margin: 12, rim: 8 });
    const s = steps(d);
    expect(s.slice(0, 3).map((x) => x.kind)).toEqual(['plate', 'rim', 'glue']);
    expect(stepLine(s[2], true, t as never)).toBe('Glue A1-1, A1-2 together at their keys: that is A1');
    expect(s[3]).toMatchObject({ kind: 'a', label: 'A1' });
  });
});

describe('W5: the printed plan', () => {
  it('each piece its step, every page the fit and the order', () => {
    const d = box();
    const spec = outcomeHooks(d)!.spec!(d, (k, v) => t(k as never, v))!;
    expect(spec.line('w:A2')).toBe('Step 2 of 4: Stand A2 in place: its slots take B1–B2');
    expect(spec.line('w:B1')).toBe('Step 3 of 4: Slide B1 down over A1–A2');
    expect(spec.note).toBe('Slots 3.1 mm: a 3 mm sheet and 0.1 mm clearance · Order: A1–A2 → B1–B2');
  });
});
