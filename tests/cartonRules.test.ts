// A carton's automatic proportions after pacxio (PACXIO_PORT_PLAN.md §3.2): the rules at pacxio's values, and the
// pieces a carton cuts measured against them at two sizes and in two boards.
import { describe, expect, it } from 'vitest';
import { MATERIALS, matOf } from '../src/model/materials';
import { cartonDesign } from '../src/templates/structures/carton';
import { backAndFront, endGeom, glueSeam, hangerId, tearBand, topLidId, trayRing } from '../src/model/cartons';
import { setTrayHanger, setTrayTear } from '../src/model/ops';
import { validate } from '../src/model/validate';
import { checkDesign } from '../src/model/check';
import { panelLabel } from '../src/model/names';
import { dustDepth, euroSlot, HANGER, overlapFlap, perfRuns, slottedFlap, slottedSlot, snapMajor, snapMinor, TEAR, tuckLength, tuckRadius } from '../src/model/cartonRules';
import { linePolyline, lineContours } from '../src/model/lines';
import { prepareExport } from '../src/export/prepare';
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

describe('a tear strip (after pacxio: two perforations around the body, a pull tab on the front)', () => {
  it("a perforation: 3 mm cuts and 2 mm bridges, a bridge in from each end, whole cuts only (pacxio's _perf)", () => {
    expect(perfRuns(0, 20)).toEqual([[2, 5], [7, 10], [12, 15]]);
    expect(perfRuns(0, 6)).toEqual([]);
    expect(perfRuns(0, 7)).toEqual([[2, 5]]);
  });
  for (const id of ['card-0.5', 'corr-1.6'])
    it(`${id}: every wall perforated twice at the band, the front from a pull tab 12 in from its left, the glue flap too`, () => {
      const d = cartonDesign(mat(id), 'tuck', 'snap', 80, 55, 100);
      const t = Object.values(d.trays)[0];
      const plain = JSON.stringify(prepareExport(d, 'nominal'));
      setTrayTear(d, t.id, {});
      expect(t.tear).toEqual({ w: TEAR.w });
      const band = tearBand(d, t)!;
      const ring = trayRing(d, t);
      const h = d.panels[ring[0].wall].h;
      // centred half way up, 8 apart
      expect(band.hi - band.lo).toBeCloseTo(TEAR.w);
      expect((band.lo + band.hi) / 2).toBeCloseTo(h / 2);
      const { front } = backAndFront(d, t);
      for (const r of ring) {
        const W = d.panels[r.wall];
        const lines = W.lines!.filter((l) => l.id.startsWith('tear:'));
        const perfs = lines.filter((l) => l.type === 'perf');
        expect(perfs.map((l) => l.pts[0].y).sort()).toEqual([band.lo, band.hi].sort());
        for (const l of perfs) expect(l.dash).toEqual([TEAR.cut, TEAR.bridge]);
        if (r.wall === front!.wall) {
          // the front's left end, seen from outside, is its own x = 0 here (the base's left)
          const tab = lines.find((l) => l.id === 'tear:tab')!;
          expect(tab.type).toBe('cut');
          expect(tab.pts.map((q) => q.x)).toEqual([TEAR.tab, TEAR.tab]);
          // half a circle, bowing to the left
          const arc = linePolyline(tab);
          expect(Math.min(...arc.map((q) => q.x))).toBeCloseTo(TEAR.tab - TEAR.w / 2, 1);
          for (const l of perfs) expect(l.pts[0].x).toBeCloseTo(TEAR.tab + TEAR.bridge);
        } else {
          expect(lines.some((l) => l.id === 'tear:tab')).toBe(false);
          // a bridge either side of each crease
          for (const l of perfs) expect(l.pts[0].x).toBeCloseTo(TEAR.bridge);
        }
        // the cut file's dashes: whole 3 mm cuts
        for (const c of lineContours(d, W, (q) => q).filter((x) => x.ref?.detailId !== 'tear:tab')) {
          const s = c.contour.segs;
          const len = Math.hypot(s[s.length - 1].b.x - s[0].a.x, s[s.length - 1].b.y - s[0].a.y);
          expect(len).toBeCloseTo(TEAR.cut);
        }
      }
      // on card the glue flap is perforated where it lies under the strip (corrugated's seam is tabs in slots: no flap)
      const seam = glueSeam(d, t);
      expect(!!seam).toBe(id === 'card-0.5');
      if (seam) {
        const ys = [...new Set(seam.geom!.lines!.map((l) => l.a.y))].sort();
        expect(ys).toEqual([band.lo, band.hi].sort());
        for (const l of seam.geom!.lines!) expect(Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y)).toBeCloseTo(TEAR.cut);
      }
      expect(validate(d).map((i) => i.key)).toEqual([]);
      expect(JSON.stringify(prepareExport(d, 'nominal'))).not.toBe(plain);
      // narrower and lower, then off: the student's own lines stay
      d.panels[front!.wall].lines!.push({ id: 'mine', type: 'crease', pts: [{ x: 5, y: 5 }, { x: 20, y: 5 }] });
      setTrayTear(d, t.id, { w: 6, y: 30 });
      expect(tearBand(d, t)).toEqual({ lo: 27, hi: 33 });
      setTrayTear(d, t.id, { on: false });
      expect(t.tear).toBeUndefined();
      for (const r of ring) expect((d.panels[r.wall].lines ?? []).filter((l) => l.id.startsWith('tear:'))).toEqual([]);
      expect(d.panels[front!.wall].lines!.map((l) => l.id)).toEqual(['mine']);
      if (seam) expect(seam.geom!.lines ?? []).toEqual([]);
    });
  it("kept 5 mm clear of the glue flap's tapered ends; none on walls too short for it", () => {
    const d = cartonDesign(mat('card-0.5'), 'tuck', 'snap', 80, 55, 100);
    const t = Object.values(d.trays)[0];
    setTrayTear(d, t.id, { y: 2 });
    // the card's flap is pacxio's carton glue flap: 15 deep, cut back 5 along the crease at each end
    expect(tearBand(d, t)!.lo).toBeCloseTo(10);
    setTrayTear(d, t.id, { y: 1000 });
    const h = d.panels[trayRing(d, t)[0].wall].h;
    expect(tearBand(d, t)!.hi).toBeCloseTo(h - 10);
    const low = cartonDesign(mat('card-0.5'), 'tuck', 'snap', 80, 55, 24);
    const lt = Object.values(low.trays)[0];
    setTrayTear(low, lt.id, {});
    expect(tearBand(low, lt)).toBeNull();
    for (const r of trayRing(low, lt)) expect(low.panels[r.wall].lines ?? []).toEqual([]);
    expect(validate(low).map((i) => i.key)).toEqual([]);
  });
  it('a saved file: a good tear strip, hang tab and dash kept; bad ones dropped, the tray kept', () => {
    const d = cartonDesign(mat('card-0.5'), 'tuck', 'snap', 80, 55, 100);
    const t = Object.values(d.trays)[0];
    setTrayTear(d, t.id, { y: 40 });
    setTrayHanger(d, t.id, { hole: 'round' });
    const good = JSON.parse(JSON.stringify(d));
    checkDesign(good);
    expect(good.trays[t.id].tear).toEqual({ w: TEAR.w, y: 40 });
    expect(good.trays[t.id].hanger).toEqual({ h: HANGER.h, hole: 'round' });
    const wall = trayRing(d, t)[1].wall;
    expect(good.panels[wall].lines![0].dash).toEqual([TEAR.cut, TEAR.bridge]);
    const bad = JSON.parse(JSON.stringify(d));
    bad.trays[t.id].tear = { w: 'wide' };
    bad.trays[t.id].hanger = { h: 35, hole: 'square' };
    bad.panels[wall].lines[0].dash = [3, -1];
    checkDesign(bad);
    expect(bad.trays[t.id]).toBeDefined();
    expect(bad.trays[t.id].tear).toBeUndefined();
    expect(bad.trays[t.id].hanger).toBeUndefined();
    expect(bad.panels[wall].lines![0].dash).toBeUndefined();
    expect(bad.panels[wall].lines![0].type).toBe('perf');
  });
});
