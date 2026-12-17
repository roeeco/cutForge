// SHAPES_STUDIO_PLAN.md E6: a face keeps some area only while Σ dᵢ·Lᵢ ≤ 2·area, dᵢ = t·tan(θᵢ/2). Small curved forms
// in a thick sheet fail it; the same form in card, or bigger, passes. The face counts Make picks by itself already keep
// faces wide enough (`autoFacets`), and a tiny or a narrow face is said by its own check first, so this one is a net
// under them: of the shapes tried, a squat cone in corrugated 4 is the one it alone catches.
import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, primitiveShape } from '../src/sculpt/ops';
import { shapePolyhedron } from '../src/sculpt/polyhedron';
import { thickFaces } from '../src/model/polyhedron';
import { reassemble } from '../src/model/reassemble';
import { facetsFor } from '../src/make/run';
import { MATERIALS } from '../src/model/materials';
import type { ShapeKind } from '../src/model/types';

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

function form(mid: string, kind: ShapeKind, w: number, h = w, facets?: number) {
  const m = MATERIALS.find((x) => x.id === mid)!;
  const d = createWaffleDesign(m);
  d.id = 'thick-' + kind;
  addShape(d, primitiveShape(kind as never, { x: 0, z: 0, w, d: w }, h));
  const f = facetsFor({ as: 'fold' }, m);
  const P = shapePolyhedron(k, d.sculpt!, facets ?? f.n, f.byShape);
  return { d, P, m };
}

describe('E6: the thick-sheet check', () => {
  it('a cube in corrugated 4 keeps its faces from 8 mm up: at 6 mm its four folds take each up', () => {
    expect(thickFaces(form('corr-4', 'box', 6).P, 4)).toHaveLength(6);
    expect(thickFaces(form('corr-4', 'box', 10).P, 4)).toHaveLength(0);
  });

  it('a squat cone in corrugated 4: one face its folds use up that no other check names; in card it passes', () => {
    expect(thickFaces(form('corr-4', 'cone', 20, 10).P, 4).length).toBeGreaterThan(0);
    expect(thickFaces(form('card-0.5', 'cone', 20, 10).P, 0.5)).toHaveLength(0);
  });

  it('Fold it says it once, with how many faces no other problem names; Build from boards does not', () => {
    const { d, P } = form('corr-4', 'cone', 20, 10);
    const r = reassemble(d, P, { as: 'fold' });
    const th = r.issues.filter((i) => i.kind === 'poly' && i.issue.kind === 'thick');
    expect(th).toHaveLength(1);
    expect(th[0].kind === 'poly' && th[0].issue.n).toBe(1);
    const b = form('corr-4', 'cone', 20, 10);
    expect(reassemble(b.d, b.P, { as: 'boards' }).issues.some((i) => i.kind === 'poly' && i.issue.kind === 'thick')).toBe(false);
  });
});
