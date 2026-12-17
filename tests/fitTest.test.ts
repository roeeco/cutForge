// SHAPES_STUDIO_PLAN.md E7: the fit test sheet, from the design's own joints at its clearance and a step either side.
import { describe, expect, it } from 'vitest';
import { coupon, fitClearances, fitKinds, fitTestSheet } from '../src/export/fitTest';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, growPanel, setMaterial, solve } from '../src/model/ops';
import { sheetToSvg } from '../src/export/svg';
import { flattenContour, polygonArea } from '../src/geom/vec';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CORR = MATERIALS.find((m) => m.id === 'corr-4')!;

describe('E7: the fit test', () => {
  it('tries the clearance, a step tighter and a step looser', () => {
    expect(fitClearances(PLY)).toEqual([0, 0.1, 0.2]);
    expect(fitClearances({ ...PLY, clearance: 0.25 })).toEqual([0.15, 0.25, 0.35]);
  });

  it("shows the joints the design uses, else its material's", () => {
    const d = createDesign();
    setMaterial(d, PLY);
    expect(fitKinds(d)).toEqual(['finger', 'tabslot']);
    const b = addRootPanel(d, 0, 0, 100, 60);
    growPanel(d, b, 'e0', { height: 40, angle: 90, dir: 'up', kind: 'tabslot' });
    solve(d);
    expect(fitKinds(d)).toEqual(['tabslot']);
    setMaterial(d, CORR);
    expect(fitKinds({ connections: {}, material: CORR })).toEqual(['tabslot']);
  });

  it("each coupon is two boards, cut by the engine's own joint: looser fingers leave more gap", () => {
    for (const kind of ['finger', 'tabslot'] as const) {
      const tight = coupon(PLY, kind, 0), loose = coupon(PLY, kind, 0.2);
      expect(tight, kind).toHaveLength(2);
      expect(loose, kind).toHaveLength(2);
      // the boards' area less their slots and gaps: a looser fit takes more away
      const area = (ps: typeof tight) => ps.reduce((s, p) => s + p.contours.reduce((a, c) => a + (c.role === 'outer' ? 1 : c.role === 'hole' ? -1 : 0) * Math.abs(polygonArea(flattenContour(c.contour, 0.05))), 0), 0);
      expect(area(loose), kind).toBeLessThan(area(tight));
    }
  });

  it('lays a row per joint and a labelled pair per clearance, and writes an SVG', () => {
    const d = createDesign();
    setMaterial(d, PLY);
    const seen: string[] = [];
    const s = fitTestSheet(d, (k, c) => (seen.push(`${k} ${c}`), `${k} ${c}`));
    expect(seen).toEqual(['finger 0', 'finger 0.1', 'finger 0.2', 'tabslot 0', 'tabslot 0.1', 'tabslot 0.2']);
    expect(s.contours.filter((c) => c.role === 'outer')).toHaveLength(12);
    expect(s.w).toBeGreaterThan(100);
    expect(s.w).toBeLessThan(PLY.sheetW);
    expect(s.h).toBeLessThan(PLY.sheetH);
    expect(sheetToSvg(s)).toContain('<svg');
  });
});
