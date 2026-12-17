// S3 (SHAPES_STUDIO_PLAN.md): each starter is a group of ordinary shapes, and it makes the way it is meant to, with
// nothing that would refuse the Make or leave a problem to look at.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel } from '../src/sculpt/kernel';
import { createWaffleDesign } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { reassemble } from '../src/model/reassemble';
import { validate } from '../src/model/validate';
import { BREAKS } from '../src/easy/afterEdit';
import { waffleParts } from '../src/waffle/pieces';
import { addStarter, STARTER_MAKES, STARTERS } from '../src/sculpt/starters';
import { MATERIALS } from '../src/model/materials';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.id === 'card-0.5') ?? MATERIALS.find((m) => m.kind === 'card')!;
beforeAll(async () => {
  await kernel();
});

describe('starters', () => {
  for (const id of STARTERS) {
    const as = STARTER_MAKES[id];
    it(`${id}: one group of plain shapes, made as ${as} with nothing to look at`, async () => {
      const d: Design = createWaffleDesign(as === 'fold' ? CARD : PLY);
      d.id = `starter-${id}`;
      const g = addStarter(d, id, id)!;
      expect(d.sculpt!.order).toEqual([g]);
      const kids = d.sculpt!.shapes[g].children!;
      expect(kids.length).toBeGreaterThan(1);
      for (const k of kids) expect(d.sculpt!.shapes[k].kind).not.toBe('group');
      if (as === 'waffle') {
        d.outcome = 'waffle';
        expect(waffleParts(d).problems.map((p) => p.kind)).toEqual([]);
        return;
      }
      const r = reassemble(d, shapePolyhedron((await kernel()) as never, d.sculpt!, 8), { as });
      expect(r.issues.map((i) => (i.kind === 'unfold' || i.kind === 'poly' ? `${i.kind}:${i.issue.kind}` : i.kind)).filter((k) => k !== 'unfold:split')).toEqual([]);
      expect(validate(d).filter((i) => BREAKS.has(i.key)).map((i) => i.key)).toEqual([]);
    });
  }
});
