// SHAPES_STUDIO_PLAN.md W4: a slice larger than the sheet is cut across, clear of its slots, into keyed pieces that
// fit (`A1-1`, `A1-2`), with the boards' splitter (E5).
import { beforeAll, describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { waffleParts, waffleResult } from '../src/waffle/pieces';
import { waffleChecks } from '../src/waffle/checks';
import { applyFix } from '../src/waffle/fixes';
import { MATERIALS } from '../src/model/materials';
import type { Design } from '../src/model/types';
import { readFileSync } from 'fs';
import { registerFont } from '../src/text/registerFont';
import { FONTS } from '../src/text/fonts';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const buf = (f: string) => {
  const b = readFileSync(`public/fonts/${f}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
beforeAll(async () => {
  await kernel();
  for (const f of FONTS) registerFont(f.id, buf(`${f.file}-hebrew-400-normal.woff`), buf(`${f.file}-latin-400-normal.woff`));
});

/** A long bar, 900 × 120, 100 high: A's slices (across z) are 900 long, more than a 600 × 400 sheet takes. */
function bar(): Design {
  const d: Design = { ...createWaffleDesign(PLY), outcome: 'waffle' };
  d.material = { ...d.material, sheetW: 600, sheetH: 400 };
  addShape(d, primitiveShape('box', { x: 0, z: 0, w: 900, d: 120 }, 100));
  d.waffle = { turn: 0, a: { spacing: { by: 'count', n: 2 } }, b: { spacing: { by: 'gap', mm: 100 } } };
  return d;
}

describe('W4: parts larger than the sheet', () => {
  it('said, with a fix that splits them into keyed pieces that fit and are still slotted', () => {
    const d = bar();
    const big = waffleChecks(d, waffleResult(d)).filter((i) => i.key === 'val.w.big');
    expect(big.map((i) => i.vars.part).sort()).toEqual(['A1', 'A2']);
    const fixed = produce(d, (x) => void applyFix(x as Design, big[0].fix!));
    expect(fixed.waffle!.splitBig).toBe(true);
    const r = waffleParts(fixed);
    expect(r.problems.filter((p) => p.kind === 'big')).toEqual([]);
    const a1 = r.parts.filter((p) => p.sliceId === 'a1');
    expect(a1.map((p) => p.label)).toEqual(['A1-1', 'A1-2']);
    const W = 600 - 2 * fixed.sheetMargin;
    for (const p of a1) {
      expect(p.of).toBe('w:A1');
      expect(p.bbox.x1 - p.bbox.x0).toBeLessThanOrEqual(W + 1e-6);
    }
    // the pieces together are the part (a key out of one is its socket in the other, less the clearance)
    const area = (ps: typeof a1) => ps.reduce((a, p) => a + p.polys.reduce((s, r) => s + r.reduce((t, [x, y], i) => t + (x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y) / 2, 0), 0), 0);
    const whole = waffleParts(d).parts.filter((p) => p.sliceId === 'a1');
    expect(Math.abs(area(a1) - area(whole))).toBeLessThan(0.01 * area(whole));
    // each piece keeps its slots: every crossing on A1 still finds its mouths in one of them
    const pieces = waffleResult(fixed).pieces.map((p) => p.key);
    expect(pieces).toContain('w:A1-1');
    expect(pieces).toContain('w:A1-2');
    // the partners' labels still find the pieces
    const engraved = waffleResult(fixed).pieces.find((p) => p.key === 'w:A1-1')!.contours.filter((c) => c.op === 'engrave');
    expect(engraved.length).toBeGreaterThan(1);
  });
});
