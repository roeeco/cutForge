// A carton's automatic proportions after pacxio (PACXIO_PORT_PLAN.md §3.2): the rules at pacxio's values, and the
// pieces a carton cuts measured against them at two sizes and in two boards.
import { describe, expect, it } from 'vitest';
import { MATERIALS, matOf } from '../src/model/materials';
import { cartonDesign } from '../src/templates/structures/carton';
import { backAndFront, endGeom, hangerId, topLidId } from '../src/model/cartons';
import { setTrayHanger } from '../src/model/ops';
import { validate } from '../src/model/validate';
import { panelLabel } from '../src/model/names';
import { dustDepth, euroSlot, HANGER, overlapFlap, slottedFlap, slottedSlot, snapMajor, snapMinor, tuckLength, tuckRadius } from '../src/model/cartonRules';
import { matDir } from '../src/model/frame';
import { v3dot, v3sub } from '../src/geom/v3';
import type { Design, TrayBottom } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;

describe("pacxio's rules", () => {
  it('a tuck: 0.2·depth + 6, 10–25 mm, at most half the height', () => {
    expect(tuckLength(50)).toBeCloseTo(16);
    expect(tuckLength(100)).toBe(25);
    expect(tuckLength(100, 30)).toBe(15);
    expect(tuckLength(10)).toBe(10);
    // never as tall as a low wall
    expect(tuckLength(30, 9)).toBe(8);
  });
  it("a tuck's corners: 5, or half a short tuck", () => {
    expect(tuckRadius(16)).toBe(5);
    expect(tuckRadius(8)).toBe(4);
  });
  it('a dust flap: 0.4 of the width, no deeper than the box, clear of the other side', () => {
    expect(dustDepth(80, 55)).toBeCloseTo(32);
    expect(dustDepth(150, 60)).toBe(60);
    expect(dustDepth(40, 50)).toBeCloseTo(16);
    // never under 8 mm
    expect(dustDepth(20, 50)).toBe(8);
  });
  it('a slotted container (FEFCO 0201): flaps half the smaller side + t/2 − 1, slots max(3, 2t)', () => {
    expect(slottedFlap(200, 4)).toBe(101);
    expect(slottedFlap(60, 1.6)).toBeCloseTo(29.8);
    expect(slottedSlot(1.6)).toBe(3.2);
    expect(slottedSlot(0.5)).toBe(3);
    expect(slottedSlot(4)).toBe(8);
  });
  it('an overlap slotted container (FEFCO 0202): flaps (the smaller side + 20) / 2 + t/2, the overlap at most half the side', () => {
    expect(overlapFlap(200, 4)).toBe(112);
    expect(overlapFlap(30, 1.6)).toBeCloseTo(23.3);
  });
  it('a snap-lock bottom (1-2-3): big flaps 0.75 of the depth, notch 0.45 × 0.3, tongue 0.42 × 0.32, sides half the depth', () => {
    const s = snapMajor(80, 55, 0.5);
    expect(s.major).toBeCloseTo(41.25);
    expect(s.notchW).toBeCloseTo(36);
    expect(s.notchD).toBeCloseTo(12.375);
    expect(s.tongueW).toBeCloseTo(33.6);
    expect(s.tongueLen).toBeCloseTo(13.2);
    expect(s.tongueR).toBe(3);
    expect(s.relief).toBe(0.75);
    // a narrow box: the tongue at least 1 narrower than the notch
    expect(snapMajor(25, 40, 0.5).tongueW).toBeCloseTo(0.45 * 25 - 1);
    const m = snapMinor(55, 80);
    expect(m.minor).toBeCloseTo(27.5);
    expect(m.slant).toBeCloseTo(24.75);
    expect(m.barb).toBe(3);
    // clear of the other side's on a narrow box
    expect(snapMinor(55, 40).minor).toBe(19);
  });
});

/** How far each piece of a carton's bottom end reaches out from its wall's edge. */
function bottom(d: Design, sort = true) {
  const t = Object.values(d.trays)[0];
  const { back, front } = backAndFront(d, t);
  const B = d.panels[back!.wall], F = d.panels[front!.wall];
  const thick = matOf(d, B.id).thickness;
  const width = F.w, depth = Math.abs(v3dot(v3sub(B.frame.o, F.frame.o), matDir(F.frame))) - thick;
  const c = Object.values(d.connections).find((x) => x.id.endsWith(':bottom'))!;
  const g = endGeom(d, c)!;
  const reach = g.adds.map((a) => Math.max(...a.poly.map((p) => p.y)) - Math.min(...a.poly.map((p) => p.y)) - 0.01);
  if (sort) reach.sort((a, b) => a - b);
  return { width, depth, height: F.h, reach, on: g.adds.map((a) => (a.panelId === B.id ? 'back' : a.panelId === F.id ? 'front' : 'side')) };
}

describe("a carton's bottom, as cut", () => {
  for (const id of ['card-0.5', 'corr-1.6'])
    for (const [w, dp, h] of [[80, 55, 100], [150, 60, 80]] as const)
      it(`${id}, ${w} × ${dp} × ${h}: dust flaps and the tuck to pacxio's rules`, () => {
        const { width, depth, height, reach } = bottom(cartonDesign(mat(id), 'tuck', 'tuck' as TrayBottom, w, dp, h));
        // two dust flaps off the sides, and the tuck flap reaching across the depth with its lip
        expect(reach).toHaveLength(3);
        expect(reach[0]).toBeCloseTo(dustDepth(width, depth), 1);
        expect(reach[1]).toBeCloseTo(dustDepth(width, depth), 1);
        expect(reach[2]).toBeCloseTo(depth + tuckLength(depth, height), 1);
      });
});

describe("a snap-lock bottom, as cut", () => {
  for (const id of ['card-0.5', 'corr-1.6'])
    for (const [w, dp, h] of [[80, 55, 100], [150, 60, 80]] as const)
      it(`${id}, ${w} × ${dp} × ${h}: big flaps and side flaps to pacxio's rules`, () => {
        const { width, depth, reach, on } = bottom(cartonDesign(mat(id), 'tuck', 'snap' as TrayBottom, w, dp, h), false);
        const big = snapMajor(width, depth, 0).major, side = snapMinor(depth, width).minor;
        expect(on.slice().sort()).toEqual(['back', 'front', 'side', 'side']);
        on.forEach((o, i) => expect(reach[i]).toBeCloseTo(o === 'side' ? side : big, 1));
      });
});

describe('slotted boxes after pacxio (FEFCO 0202, 0200)', () => {
  for (const [w, dp, h] of [[300, 200, 200], [160, 120, 90]] as const)
    it(`an overlap box, ${w} × ${dp} × ${h}: four bottom flaps the same depth, the outer pair overlapping by 20`, () => {
      const { width, depth, reach } = bottom(cartonDesign(mat('corr-4'), 'overlap', 'overlap', w, dp, h));
      expect(reach).toHaveLength(4);
      const smaller = Math.min(width, depth);
      for (const r of reach) expect(r).toBeCloseTo(overlapFlap(smaller, 4), 1);
      expect(2 * reach[0] - smaller).toBeCloseTo(20 + 4, 1);
    });
  it('an open-top shipping box: slotted flaps on the bottom, nothing on the top', () => {
    const d = cartonDesign(mat('corr-4'), undefined as unknown as 'rsc', 'rsc', 300, 200, 200);
    const ends = Object.values(d.connections).filter((c) => c.id.startsWith('end:')).map((c) => c.id.split(':').pop());
    expect(ends).toEqual(['bottom']);
  });
});

describe('a hanger carton (after pacxio: a hang tab on the back, the top tuck off the front)', () => {
  it('a euro slot: a 32 × 6 capsule with a rise of 3 in the middle of its top, 9 tall', () => {
    const pts = euroSlot();
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    expect(Math.min(...xs)).toBeCloseTo(-16);
    expect(Math.max(...xs)).toBeCloseTo(16);
    expect(Math.min(...ys)).toBeCloseTo(-4.5);
    expect(Math.max(...ys)).toBeCloseTo(4.5);
  });
  for (const id of ['card-0.5', 'corr-1.6'])
    it(`${id}: the tab stands on the back with its slot 10 below its top, the lid folds off the front, nothing blocking`, () => {
      const d = cartonDesign(mat(id), 'tuck', 'tuckBack', 80, 55, 100);
      const t = Object.values(d.trays)[0];
      setTrayHanger(d, t.id, { hole: 'euro' });
      const { back, front } = backAndFront(d, t);
      const H = d.panels[hangerId(t)];
      // clear of the side walls' tops: in by their thickness and 0.5 at each end
      expect(H.w).toBeCloseTo(d.panels[back!.wall].w - 2 * (mat(id).thickness + 0.5));
      expect(H.h).toBe(HANGER.h);
      expect(d.connections[`${hangerId(t)}/c`].a.panelId).toBe(back!.wall);
      expect(d.connections[`${topLidId(t)}/c`].a.panelId).toBe(front!.wall);
      expect(panelLabel(d, H.id, (k: string) => k)).toBe('part.hangTab');
      const hole = H.details.find((x) => x.id === `${H.id}-hole`)!;
      expect(hole.shape).toBe('polygon');
      expect(hole.cy + hole.h / 2).toBeCloseTo(H.h - HANGER.top);
      expect(validate(d).map((i) => i.key)).toEqual([]);
      // a round hole, a taller tab, then none: the tab goes and the lid folds off the back again
      setTrayHanger(d, t.id, { hole: 'round', h: 50 });
      expect(d.panels[hangerId(t)].h).toBe(50);
      expect(d.panels[hangerId(t)].details.find((x) => x.id === `${H.id}-hole`)!.shape).toBe('circle');
      setTrayHanger(d, t.id, { hole: 'off' });
      expect(d.panels[hangerId(t)]).toBeUndefined();
      expect(d.connections[`${topLidId(t)}/c`].a.panelId).toBe(back!.wall);
    });
  it('a tab too narrow for a euro slot takes a round hole', () => {
    const d = cartonDesign(mat('card-0.5'), 'tuck', 'tuck', 22, 40, 80);
    const t = Object.values(d.trays)[0];
    setTrayHanger(d, t.id, { hole: 'euro' });
    expect(d.panels[hangerId(t)].details.find((x) => x.id.endsWith('-hole'))!.shape).toBe('circle');
  });
});
