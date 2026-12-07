// The lid that fits a box best (the owner, 5 December 2026: "create the most ideal lid for the current state … non
// rectangular, non symmetrical and curved openings"; chosen: pick and adapt): it picks among the lids the app makes,
// adapted where the box needs it (a lid that follows sloped tops), says why, and ✓ makes it in one edit.
import { describe, expect, it } from 'vitest';
import * as ops from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { trayRing } from '../src/model/cartons';
import { applyBestLid, bestLid, hasBestLid } from '../src/easy/bestLid';
import { boxLid, setBoxLid } from '../src/easy/lid';
import type { Design } from '../src/model/types';
import { checkEdit } from '../src/easy/afterEdit';
import { validate } from '../src/model/validate';

const M = (id: string) => MATERIALS.find((m) => m.id === id)!;
const copy = (d: Design): Design => JSON.parse(JSON.stringify(d));

const OUTLINES: Record<string, (d: Design) => string | null> = {
  rectangle: (d) => ops.addRootPanel(d, 0, 0, 120, 85),
  'L-shape': (d) => ops.addPolygonPanel(d, 0, 0, [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 85 }, { x: 0, y: 85 }]),
  pentagon: (d) => ops.addPolygonPanel(d, 0, 0, [{ x: 0, y: 0 }, { x: 130, y: 0 }, { x: 110, y: 60 }, { x: 40, y: 95 }, { x: -10, y: 50 }]),
  circle: (d) => ops.addRoundPanel(d, 0, 0, 100, 100, { shape: 'circle' }),
  stadium: (d) => ops.addRoundPanel(d, 0, 0, 140, 70, { shape: 'stadium' }),
};

function boxOf(mat: string, outline: keyof typeof OUTLINES) {
  const d = ops.createDesign(M(mat));
  const b = OUTLINES[outline](d)!;
  ops.solve(d);
  const tr = ops.addTray(d, b, 40)!;
  ops.solve(d);
  return { d, tr };
}

/** A rectangular box whose side walls slope from 40 at the back to `front` at the front, the front wall that high. */
function sloped(mat: string, front = 25) {
  const { d, tr } = boxOf(mat, 'rectangle');
  const ring = trayRing(d, d.trays[tr]);
  const w = (e: string) => ring.find((x) => x.edge === e)!.wall;
  const dy = front - 40;
  ops.setWallCorner(d, w('e1'), 'tl', { dx: 0, dy });
  ops.setWallCorner(d, w('e3'), 'tr', { dx: 0, dy });
  ops.setWallCorner(d, w('e0'), 'tl', { dx: 0, dy });
  ops.setWallCorner(d, w('e0'), 'tr', { dx: 0, dy });
  ops.solve(d);
  return { d, tr, front: w('e0'), back: w('e2') };
}

/** What Best fit offers, in short: the lid's kind, its style, and how it locks. */
const offer = (d: Design, tr: string) => {
  const b = bestLid(d, tr);
  return b && [b.make, b.style ?? b.follow?.lock ?? null].filter(Boolean).join(' ');
};

describe('what it picks, level tops', () => {
  it('plywood: a flat lid on straight walls, a plug lid on a round or curved outline', () => {
    const R = boxOf('ply-3', 'rectangle');
    expect(offer(R.d, R.tr)).toBe('liftoff flat');
    for (const o of ['circle', 'stadium'] as const) {
      const B = boxOf('ply-3', o);
      expect(offer(B.d, B.tr), o).toBe('liftoff plug');
      expect(bestLid(B.d, B.tr)!.why).toBe('lid.best.why.plyPlug');
    }
  });

  it('card: a hinged lid where one closes the box, else a cap, which fits any outline', () => {
    for (const o of ['rectangle', 'L-shape'] as const) {
      const B = boxOf('card-0.5', o);
      expect(offer(B.d, B.tr), o).toBe('hinged');
    }
    for (const o of ['pentagon', 'circle', 'stadium'] as const) {
      const B = boxOf('card-0.5', o);
      expect(offer(B.d, B.tr), o).toBe('liftoff cap');
      expect(bestLid(B.d, B.tr)!.why).toBe('lid.best.why.cap');
    }
  });

  it('a carton: its tuck top', () => {
    const B = boxOf('card-0.5', 'rectangle');
    ops.setTrayEnds(B.d, B.tr, { base: 'open', top: 'seal' });
    expect(bestLid(B.d, B.tr)).toMatchObject({ make: 'hinged', why: 'lid.best.why.carton' });
    expect(applyBestLid(B.d, B.tr, bestLid(B.d, B.tr)!)).toBe(true);
    expect(boxLid(B.d, B.tr).kind).toBe('hinged');
  });

  it('every outline and material gets a lid, and ✓ makes the one offered', () => {
    for (const mat of ['card-0.5', 'corr-4', 'ply-3'])
      for (const o of Object.keys(OUTLINES) as (keyof typeof OUTLINES)[]) {
        const B = boxOf(mat, o);
        const best = bestLid(B.d, B.tr)!;
        expect(best, `${mat} ${o}`).not.toBeNull();
        const d = copy(B.d);
        expect(applyBestLid(d, B.tr, best), `${mat} ${o}`).toBe(true);
        expect(hasBestLid(d, B.tr, best), `${mat} ${o}`).toBe(true);
      }
  });
});

describe('tops that are not level', () => {
  it('card: a lid that follows them, hinged on the highest wall, locked with a tab through a slot', () => {
    const B = sloped('card-0.5');
    const best = bestLid(B.d, B.tr)!;
    expect(best).toMatchObject({ make: 'follow', follow: { wall: B.back, lock: 'tab' }, why: 'lid.best.why.follow' });
    expect(applyBestLid(B.d, B.tr, best)).toBe(true);
    const now = boxLid(B.d, B.tr);
    expect(now).toMatchObject({ kind: 'follow', lock: 'tab' });
    expect(B.d.panels[(now as { lid: string }).lid].followLid?.slot?.wall).toBe(B.front);
    // the box has it now: the next design offers the same lid, and says so
    expect(hasBestLid(B.d, B.tr, bestLid(B.d, B.tr)!)).toBe(true);
  });

  it('plywood: a lid that follows them with a lip inside the front wall', () => {
    const B = sloped('ply-3');
    expect(bestLid(B.d, B.tr)).toMatchObject({ make: 'follow', follow: { wall: B.back, lock: 'lip' } });
  });

  it('plywood: the lip stands between the side walls, so the edit is not refused', () => {
    const B = sloped('ply-3');
    const before = copy(B.d);
    expect(applyBestLid(B.d, B.tr, bestLid(B.d, B.tr)!)).toBe(true);
    const c = checkEdit(before, B.d);
    expect(c.broke).toEqual([]);
    expect(validate(B.d).filter((i) => i.key === 'val.collide')).toEqual([]);
    // a fit's clearance short of the inside between the side walls (120 less two walls of 3 mm)
    const lid = Object.values(B.d.panels).find((p) => p.followLid)!;
    const lip = B.d.panels[lid.followLid!.lip!];
    expect(lip.w).toBeLessThan(120 - 2 * 3);
    expect(lip.w).toBeGreaterThan(120 - 2 * 3 - 2);
  });

  it('sloping up to the front: hinged on the front wall, the higher one', () => {
    const B = sloped('card-0.5', 55);
    expect(bestLid(B.d, B.tr)).toMatchObject({ make: 'follow', follow: { wall: B.front } });
  });

  it('replaces the lid the box had, in one edit', () => {
    const B = sloped('card-0.5');
    setBoxLid(B.d, B.tr, 'liftoff', 'cap');
    expect(boxLid(B.d, B.tr).kind).toBe('liftoff');
    const best = bestLid(B.d, B.tr)!;
    expect(best.make).toBe('follow');
    expect(applyBestLid(B.d, B.tr, best)).toBe(true);
    expect(boxLid(B.d, B.tr).kind).toBe('follow');
    // the cap's own box is gone
    expect(Object.values(B.d.trays).filter((t) => t.lidOf)).toHaveLength(0);
  });

  it('removing a following lid takes its slot out of the front wall and lowers the hinge wall again', () => {
    const B = sloped('card-0.5');
    const corners = () => (B.d.panels[B.back].sketch as { corners?: Record<string, { dy: number }> }).corners;
    const before = corners()?.tl?.dy ?? 0;
    const details = B.d.panels[B.front].details.length;
    applyBestLid(B.d, B.tr, bestLid(B.d, B.tr)!);
    expect(corners()!.tl.dy).toBeGreaterThan(before);
    expect(B.d.panels[B.front].details.length).toBe(details + 1);
    expect(setBoxLid(B.d, B.tr, 'none').ok).toBe(true);
    expect(boxLid(B.d, B.tr).kind).toBe('none');
    expect(corners()?.tl?.dy ?? 0).toBeCloseTo(before, 6);
    expect(B.d.panels[B.front].details.length).toBe(details);
  });
});
