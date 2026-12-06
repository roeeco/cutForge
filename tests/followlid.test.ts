// A lid that follows the walls (the owner, 5 December 2026): grown off a box wall's top edge, it lies on the side walls'
// tops whatever their outline (a slope, a gable, a curve, two sides that differ) and locks at the far wall: on card a
// tab through a slot, a tuck flap, or resting; on plywood resting, or a lip finger-jointed under its far edge.
import { describe, expect, it } from 'vitest';
import * as ops from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { trayRing } from '../src/model/cartons';
import { toWorld } from '../src/model/frame';
import { closureCovers } from '../src/model/closures';
import { addFollowLid, followLocks, followNeeded, followPlan, type FollowLock } from '../src/model/followLid';
import type { Design } from '../src/model/types';

const M = (id: string) => MATERIALS.find((m) => m.id === id)!;

/** A box 120 × 85 × 40 (front at z = 0, back at z = −85), its walls by side. */
function box(mat = 'ply-3') {
  const d = ops.createDesign(M(mat));
  const b = ops.addRootPanel(d, 0, 0, 120, 85);
  const tr = ops.addTray(d, b, 40)!;
  ops.solve(d);
  const ring = trayRing(d, d.trays[tr]);
  const w = (e: string) => ring.find((x) => x.edge === e)!.wall;
  return { d, tr, front: w('e0'), right: w('e1'), back: w('e2'), left: w('e3') };
}

/** The side walls slope from 40 at the back to `front` at the front, and the front wall is that high. */
function slope(B: ReturnType<typeof box>, front = 25) {
  const dy = front - 40;
  ops.setWallCorner(B.d, B.right, 'tl', { dx: 0, dy });
  ops.setWallCorner(B.d, B.left, 'tr', { dx: 0, dy });
  ops.setWallCorner(B.d, B.front, 'tl', { dx: 0, dy });
  ops.setWallCorner(B.d, B.front, 'tr', { dx: 0, dy });
  ops.solve(B.d);
}

/** Side view across the box: s from the back wall's outer face, y up. */
const side = (p: number[]) => ({ s: p[2] + 85, y: p[1] });

/** A board's underside along its middle, from its start to its far end. */
function under(d: Design, id: string) {
  const P = d.panels[id];
  const t = d.material.thickness;
  const f = [0, t].map((z) => [0, P.h].map((y) => side(toWorld(P.frame, P.w / 2, y, z))));
  return f[0][0].y + f[0][1].y < f[1][0].y + f[1][1].y ? f[0] : f[1];
}

/** The lid's underside, board by board, as a list of points. */
const lidLine = (d: Design, boards: string[]) => boards.flatMap((b) => under(d, b));

describe('where it runs', () => {
  it('a level box needs no following lid; a sloped one does', () => {
    const B = box();
    expect(followPlan(B.d, B.back, 'e2')?.level).toBe(true);
    expect(followNeeded(B.d, B.back, 'e2')).toBe(false);
    slope(B);
    expect(followNeeded(B.d, B.back, 'e2')).toBe(true);
    // only a wall's top edge, of a box with walls beside it and across
    expect(followPlan(B.d, B.back, 'e1')).toBeNull();
    expect(followPlan(B.d, B.d.trays[B.tr].baseId, 'e2')).toBeNull();
  });

  it('the locks each material offers', () => {
    expect(followLocks('card')).toEqual(['tab', 'tuck', 'rest']);
    expect(followLocks('corrugated')).toEqual(['tab', 'tuck', 'rest']);
    expect(followLocks('plywood')).toEqual(['rest', 'lip']);
  });
});

describe('on a sloped box', () => {
  for (const mat of ['card-0.5', 'ply-3']) {
    it(`${mat}: one board lying on the side walls from the hinge to the front wall's outer face; the hinge wall raised under it`, () => {
      const B = box(mat);
      slope(B);
      const t = M(mat).thickness;
      const f = addFollowLid(B.d, B.back, 'e2', 'rest')!;
      expect(f.boards).toHaveLength(1);
      expect(f.lip).toBeNull();
      expect(B.d.panels[f.lid].followLid).toMatchObject({ tray: B.tr, lock: 'rest' });
      const [a, b] = under(B.d, f.lid);
      // starts on the side walls' top at the back wall's inner face, ends on the front wall's top at its outer face
      expect(a.s).toBeCloseTo(t, 1);
      expect(a.y).toBeCloseTo(40 - (15 * t) / 85, 1);
      expect(b.s).toBeCloseTo(85, 1);
      expect(b.y).toBeCloseTo(25, 1);
      // the back wall stands up to the lid's top: raised, its top still level
      const c = (B.d.panels[B.back].sketch as { corners?: Record<string, { dy: number }> }).corners!;
      expect(c.tl.dy).toBeGreaterThan(0);
      expect(c.tl.dy).toBeCloseTo(c.tr.dy, 6);
      expect(c.tl.dy).toBeLessThanOrEqual(t + 0.01);
      expect(B.d.panels[f.lid].followLid!.raised).toBeCloseTo(c.tl.dy, 2);
      // one piece with the back wall (a fold, a living hinge on plywood); no other joint with the walls it lies on
      const hinge = Object.values(B.d.connections).find((x) => x.grown && x.b.panelId === f.lid)!;
      expect(hinge.kind).toBe('fold');
      const cov = closureCovers(B.d);
      for (const w of [B.left, B.right, B.front]) expect(cov.has(f.lid < w ? `${f.lid}|${w}` : `${w}|${f.lid}`)).toBe(true);
      ops.autoConnect(B.d);
      const joined = Object.values(B.d.connections).filter((x) => !x.grown && x.kind !== 'closure' && (x.a.panelId === f.lid || x.b.panelId === f.lid));
      expect(joined).toEqual([]);
    });
  }
});

/** The tops a plan was made from, as a height at each place across the box. */
const topOf = (plan: NonNullable<ReturnType<typeof followPlan>>) => (s: number) => {
  const p = plan.top;
  for (let i = 1; i < p.length; i++) if (s <= p[i].s) return p[i - 1].y + ((p[i].y - p[i - 1].y) * (s - p[i - 1].s)) / (p[i].s - p[i - 1].s || 1);
  return p[p.length - 1].y;
};

/**
 * Each board lies on the tops and never in them: its underside nowhere below them, and at its ends no higher above them
 * than the board is thick and `slack` (a fold starts the next board a thickness down, so the board before it is lifted
 * that much at a bend rather than the next sinking into the walls; a chord over a curve is lifted off it too).
 */
function liesOn(d: Design, boards: string[], top: (s: number) => number, slack: number) {
  const t = d.material.thickness;
  for (const b of boards) {
    const [a, e] = under(d, b);
    for (let k = 0; k <= 1.0001; k += 0.05) expect(a.y + (e.y - a.y) * k - top(a.s + (e.s - a.s) * k), b).toBeGreaterThan(-0.05);
    for (const q of [a, e]) expect(q.y - top(q.s), b).toBeLessThan(t + slack);
  }
}

describe('outlines that are not one slope', () => {
  it('a gable: two boards meeting at the ridge', () => {
    const B = box('card-0.5');
    // both sides peak 20 mm up in their middle; the front wall as high as the back
    ops.addWallInsert(B.d, B.right, 'e2', 0.5, 20);
    ops.addWallInsert(B.d, B.left, 'e2', 0.5, 20);
    const plan = followPlan(B.d, B.back, 'e2')!;
    const f = addFollowLid(B.d, B.back, 'e2', 'rest')!;
    expect(f.boards).toHaveLength(2);
    liesOn(B.d, f.boards, topOf(plan), 0.2);
    const line = lidLine(B.d, f.boards);
    // the ridge: where the first board ends and the second starts, just over 60 mm up, half way across
    expect(line[1].s).toBeCloseTo(42.5, 0);
    expect(line[1].y - 60).toBeGreaterThan(-0.05);
    expect(line[1].y - 60).toBeLessThan(0.7);
    expect(line[2].s).toBeCloseTo(line[1].s, 0);
    expect(line[3].y).toBeCloseTo(40, 1);
  });

  it('a curved top: short boards, none below the walls, none far above them', () => {
    const B = box('card-0.5');
    for (const w of [B.right, B.left]) {
      const id = ops.addWallInsert(B.d, w, 'e2', 0.5, 25)!;
      const s = B.d.panels[w].sketch as { inserts: { id: string; curve?: string }[] };
      s.inserts.find((i) => i.id === id)!.curve = 'auto';
    }
    ops.solve(B.d);
    const plan = followPlan(B.d, B.back, 'e2')!;
    const f = addFollowLid(B.d, B.back, 'e2', 'rest')!;
    expect(f.boards.length).toBeGreaterThan(3);
    // on card: off the curve by no more than a millimetre and a half at a bend (a short run is lifted at its start)
    liesOn(B.d, f.boards, topOf(plan), 1);
    const line = lidLine(B.d, f.boards);
    expect(line[line.length - 1].y).toBeCloseTo(40, 1);
  });

  it('plywood, a gable: the boards lie on the walls and never in them; the hinge wall goes up under the first', () => {
    const B = box('ply-3');
    ops.addWallInsert(B.d, B.right, 'e2', 0.5, 20);
    ops.addWallInsert(B.d, B.left, 'e2', 0.5, 20);
    const plan = followPlan(B.d, B.back, 'e2')!;
    const f = addFollowLid(B.d, B.back, 'e2', 'rest')!;
    expect(f.boards).toHaveLength(2);
    liesOn(B.d, f.boards, topOf(plan), 0.6);
    const line = lidLine(B.d, f.boards);
    expect(line[3].y).toBeCloseTo(40, 1);
    expect(B.d.panels[f.lid].followLid!.raised).toBeGreaterThan(0);
    expect(B.d.panels[f.lid].followLid!.raised).toBeLessThanOrEqual(2 * 3 + 1);
  });

  it('plywood, a curved top: none below the walls', () => {
    const B = box('ply-3');
    for (const w of [B.right, B.left]) {
      const id = ops.addWallInsert(B.d, w, 'e2', 0.5, 25)!;
      const s = B.d.panels[w].sketch as { inserts: { id: string; curve?: string }[] };
      s.inserts.find((i) => i.id === id)!.curve = 'auto';
    }
    ops.solve(B.d);
    const plan = followPlan(B.d, B.back, 'e2')!;
    const f = addFollowLid(B.d, B.back, 'e2', 'rest')!;
    expect(f.boards.length).toBeGreaterThan(2);
    // a bend on a slope starts the next board back from the curve: it clears it by up to half as much again
    liesOn(B.d, f.boards, topOf(plan), 2);
  });

  it('sides that differ: it lies on the higher', () => {
    const B = box('card-0.5');
    ops.setWallCorner(B.d, B.right, 'tl', { dx: 0, dy: -15 });
    ops.setWallCorner(B.d, B.left, 'tr', { dx: 0, dy: -5 });
    ops.setWallCorner(B.d, B.front, 'tl', { dx: 0, dy: -15 });
    ops.setWallCorner(B.d, B.front, 'tr', { dx: 0, dy: -15 });
    ops.solve(B.d);
    const f = addFollowLid(B.d, B.back, 'e2', 'rest')!;
    const line = lidLine(B.d, f.boards);
    // the left side ends 35 high at the front: the lid ends there, over the lower right side and front
    expect(line[line.length - 1].y).toBeCloseTo(35, 0);
  });
});

describe('locks', () => {
  const lip = (d: Design, id: string) => {
    const P = d.panels[id];
    const t = d.material.thickness;
    return [0, t].flatMap((z) => [0, P.h].map((y) => side(toWorld(P.frame, P.w / 2, y, z))));
  };

  it('card, tuck flap: a flap folded straight down inside the front wall', () => {
    const B = box('card-0.5');
    slope(B);
    const f = addFollowLid(B.d, B.back, 'e2', 'tuck')!;
    expect(f.lip).toBeTruthy();
    const pts = lip(B.d, f.lip!);
    const m = M('card-0.5');
    expect(Math.max(...pts.map((p) => p.s))).toBeCloseTo(85 - m.thickness - m.clearance, 1);
    // straight down, above the floor
    expect(Math.abs(pts[0].s - pts[1].s)).toBeLessThan(0.01);
    expect(Math.min(...pts.map((p) => p.y))).toBeGreaterThan(m.thickness);
    expect(Object.values(B.d.connections).find((c) => c.grown && c.b.panelId === f.lip)!.kind).toBe('fold');
  });

  it('card, tab and slot: the flap outside the front wall, a tongue on it, a slot in the wall where it goes in', () => {
    const B = box('card-0.5');
    slope(B);
    const before = B.d.panels[B.front].details.length;
    const f = addFollowLid(B.d, B.back, 'e2', 'tab')!;
    const pts = lip(B.d, f.lip!);
    const m = M('card-0.5');
    expect(Math.min(...pts.map((p) => p.s))).toBeCloseTo(85 + m.clearance, 1);
    const L = B.d.panels[f.lip!];
    const ins = (L.sketch as { inserts?: { edge: string; off: number }[] }).inserts ?? [];
    expect(ins.filter((i) => i.edge === 'e2' && i.off > 0)).toHaveLength(2);
    const F = B.d.panels[B.front];
    expect(F.details.length).toBe(before + 1);
    const slot = F.details[F.details.length - 1];
    expect(slot.op).toBe('cut');
    // below the front wall's top (25), above the floor
    expect(slot.cy).toBeLessThan(25 - 2);
    expect(slot.cy).toBeGreaterThan(2);
  });

  it('plywood, lip inside the front: a board finger-jointed square under the lid, just inside the front wall', () => {
    const B = box('ply-3');
    slope(B);
    const f = addFollowLid(B.d, B.back, 'e2', 'lip')!;
    const c = Object.values(B.d.connections).find((x) => x.grown && x.b.panelId === f.lip)!;
    expect(c.kind).toBe('finger');
    expect(c.angle).toBeCloseTo(90, 6);
    const m = M('ply-3');
    expect(Math.max(...lip(B.d, f.lip!).map((p) => p.s))).toBeCloseTo(85 - m.thickness - m.clearance, 1);
  });

  it('a lock the material does not offer is refused, the design left as it was', () => {
    for (const [mat, lock] of [['card-0.5', 'lip'], ['ply-3', 'tab'], ['ply-3', 'tuck']] as [string, FollowLock][]) {
      const B = box(mat);
      slope(B);
      const was = JSON.stringify(B.d);
      expect(addFollowLid(B.d, B.back, 'e2', lock)).toBeNull();
      expect(JSON.stringify(B.d)).toBe(was);
    }
  });
});
