// A0 item 1 (mech_and_optimise plan): feature references resolve on demand, from the board's own coordinates.
import { describe, expect, it } from 'vitest';
import { addDetail, addPlacedOutline, addRootPanel, createDesign, rotatePanel, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { boardCentre, coaxial, resolveFeature } from '../src/model/featureRefs';
import { v3cross } from '../src/geom/v3';
import { updateDetail } from '../src/model/ops';
import type { V3 } from '../src/model/types';

const near = (a: V3, b: V3) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9));

describe('feature references', () => {
  it('a hole resolves to its centre and diameter on either face, with right-handed axes out of that face', () => {
    const d = createDesign(MATERIALS[3]);
    const base = addRootPanel(d, 0, 0, 100, 60);
    const h = addDetail(d, base, 'circle', 'cut', 30, 20, 5, 5)!;
    for (const face of [1, -1] as const) {
      const f = resolveFeature(d, { panel: base, face, kind: 'hole', detail: h, instance: 0 })!;
      expect(f.diameter).toBe(5);
      expect(f.local).toEqual({ x: 30, y: 20 });
      near(v3cross(f.x, f.y), f.n);
      expect(f.n[1]).toBe(face);
      expect(f.origin[1]).toBeCloseTo(face === 1 ? 3 : 0, 9);
    }
  });
  it('an array instance resolves to its own copy; a missing one, a deleted hole or an engraved circle does not resolve', () => {
    const d = createDesign(MATERIALS[3]);
    const base = addRootPanel(d, 0, 0, 100, 60);
    const h = addDetail(d, base, 'circle', 'cut', 10, 10, 4, 4)!;
    d.panels[base].details[0].array = { nx: 3, ny: 1, dx: 20, dy: 0 };
    expect(resolveFeature(d, { panel: base, face: 1, kind: 'hole', detail: h, instance: 2 })!.local).toEqual({ x: 50, y: 10 });
    expect(resolveFeature(d, { panel: base, face: 1, kind: 'hole', detail: h, instance: 3 })).toBeNull();
    updateDetail(d, h, { op: 'engrave' });
    expect(resolveFeature(d, { panel: base, face: 1, kind: 'hole', detail: h, instance: 0 })).toBeNull();
    d.panels[base].details = [];
    expect(resolveFeature(d, { panel: base, face: 1, kind: 'hole', detail: h, instance: 0 })).toBeNull();
    expect(resolveFeature(d, { panel: 'gone', face: 1, kind: 'point', at: { x: 1, y: 1 } })).toBeNull();
  });
  it('a point follows its board when the board turns; a wheel lying on it is coaxial at its centre', () => {
    const d = createDesign(MATERIALS[0]);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const disc = addPlacedOutline(d, base, 1, { kind: 'round', x: 36, y: 16, w: 48, h: 48, round: { shape: 'circle' } })!;
    expect(boardCentre(d, disc)).toEqual({ x: 24, y: 24 });
    for (const deg of [0, 61]) {
      if (deg) rotatePanel(d, base, deg), solve(d);
      const a = resolveFeature(d, { panel: base, face: 1, kind: 'point', at: { x: 60, y: 40 } })!;
      const b = resolveFeature(d, { panel: disc, face: -1, kind: 'point', at: { x: 24, y: 24 } })!;
      expect(coaxial(a, b)).toBe(true);
      expect(coaxial(a, resolveFeature(d, { panel: disc, face: -1, kind: 'point', at: { x: 20, y: 24 } })!)).toBe(false);
    }
  });
});
