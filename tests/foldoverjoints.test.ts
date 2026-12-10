// The owner, 5 December 2026: "adding a double fold is an amazing feature but its current implementation ignores glue
// flaps and dividers". A wall's liner now holds its neighbours' corner flaps in a pocket behind it (the rim one flap
// thicker), gives way to its own flap at the other wall's face, and ends on the wall's own glue flap at its foot; a
// divider (any board standing on the wall's face) meets the liner: cut back to its face, its tabs through both layers
// and the pocket with slots in the liner too, a glue flap on the liner, a slit lock's slots (card, after pacxio) through both.
import { describe, expect, it } from 'vitest';
import * as ops from '../src/model/ops';
import { allFoldOvers, foldOverDims, pocketOf } from '../src/model/foldover';
import { connectionGeom } from '../src/model/seams';
import { trayWalls } from '../src/model/trays';
import { panelExtras } from '../src/model/geometry';
import { validate } from '../src/model/validate';
import { MATERIALS, tOf } from '../src/model/materials';
import { findEdge, segDir, segInward } from '../src/model/edges';
import { compartments } from '../src/easy/objects';
import type { Design, P2 } from '../src/model/types';
import { settle } from './qa/promises';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const CORR16 = MATERIALS.find((m) => m.id === 'corr-1.6')!;

/** A 160 × 110 tray 60 high, a fold-over on every wall, and a divider across it (the base's e0 + 55, 50 high). */
function lined(m = CARD, corner: 'glue' | 'tabslot' | null = null, wallKind: 'glue' | null = null) {
  const d = ops.createDesign(m);
  const base = ops.addRootPanel(d, 0, 0, 160, 110);
  const tr = ops.addTray(d, base, 60)!;
  settle(d);
  if (corner) ops.setTrayKinds(d, tr, { cornerKind: corner });
  if (wallKind) ops.setTrayKinds(d, tr, { wallKind });
  settle(d);
  const walls = trayWalls(d, tr);
  for (const w of walls) ops.addFoldOver(d, w, 'e2');
  settle(d);
  const div = ops.addDivider(d, base, 0, 55, 50)!;
  settle(d);
  return { d, base, tr, walls, div };
}

const foldOf = (d: Design, w: string) => allFoldOvers(d).find((x) => x.panelId === w)!;
const joint = (d: Design, a: string, b: string) => Object.values(d.connections).find((c) => c.a.panelId === a && c.b.panelId === b)!;
/** A divider end's cut-backs (its gaps between tabs) and its tabs' reach, from its joint with the wall. */
function endDepths(d: Design, div: string, wall: string) {
  const g = connectionGeom(d, joint(d, div, wall))!;
  const ns = g.edges.filter((e) => e.panelId === div).flatMap((e) => e.notches);
  return { back: Math.max(...ns.map((n) => n.depth)), tab: Math.min(...ns.map((n) => n.depth)), g };
}

describe('a double fold holds its neighbours’ corner glue flaps in a pocket behind the liner', () => {
  it('a card tray with glue corners: the walls the flaps fold onto get a pocket one flap thick, the rim that much wider', () => {
    const { d, walls } = lined(CARD);
    const t = tOf(d, walls[0]);
    // which walls receive a corner flap (the glue corners' receivers)
    const receives = new Set(Object.values(d.connections).filter((c) => !c.grown && c.kind === 'glue' && c.b.edge !== 'face').map((c) => c.b.panelId));
    expect(receives.size).toBeGreaterThan(0);
    for (const w of walls) {
      const p = d.panels[w];
      const dims = foldOverDims(d, p, p.foldOvers![0]);
      const pk = receives.has(w) ? t : 0;
      expect(pocketOf(d, p)).toBeCloseTo(pk, 9);
      expect(dims.rim).toBeCloseTo(2 * t + CARD.foldAllowance + pk, 9);
      // the liner lies behind the wall and the pocket
      expect(foldOf(d, w).g.liner.z0).toBeCloseTo(t + pk, 9);
    }
    // every corner flap lies in its receiver's pocket: under the liner's slab, never in it
    for (const c of Object.values(d.connections).filter((c) => !c.grown && c.kind === 'glue' && c.b.edge !== 'face')) {
      const z0 = foldOf(d, c.b.panelId).g.liner.z0;
      for (const f of c.geom!.flaps3d.filter((f) => f.panelId === c.b.panelId)) expect(f.z1).toBeLessThanOrEqual(z0 + 1e-9);
    }
    expect(validate(d).filter((i) => i.key === 'val.linerCollide')).toEqual([]);
  });

  it('a wall that folds its own flap onto a neighbour ends its liner clear of that flap (the neighbour’s slab and the flap)', () => {
    const { d } = lined(CARD);
    for (const c of Object.values(d.connections).filter((c) => !c.grown && c.kind === 'glue' && c.b.edge !== 'face')) {
      const O = d.panels[c.a.panelId], N = d.panels[c.b.panelId];
      const lr = foldOf(d, O.id).g.liner;
      const e = findEdge(O, c.a.edge)!;
      // the liner's end at that side edge: x0 where the side edge is the top edge's start (it meets e.b there), else L − x1
      const top = lr.e;
      const atStart = Math.hypot(top.a.x - e.b.x, top.a.y - e.b.y) < 1e-6 || Math.hypot(top.a.x - e.a.x, top.a.y - e.a.y) < 1e-6;
      const L = Math.hypot(top.b.x - top.a.x, top.b.y - top.a.y);
      const gap = atStart ? lr.x0 : L - lr.x1;
      expect(gap).toBeGreaterThanOrEqual(tOf(d, N.id) + tOf(d, O.id) - 1e-9);
    }
  });

  it('corrugated with tab-and-slot corners has no flaps to hold: no pocket, the rim as before', () => {
    const { d, walls } = lined(CORR16, 'tabslot');
    const t = tOf(d, walls[0]);
    for (const w of walls) {
      const p = d.panels[w];
      expect(pocketOf(d, p)).toBe(0);
      expect(foldOverDims(d, p, p.foldOvers![0]).rim).toBeCloseTo(2 * t + CORR16.foldAllowance, 9);
    }
  });
});

describe('a divider meets the liner', () => {
  it('tab and slot: cut back to the liner’s face, its tabs through both layers, each slot in the wall continued on the flat liner', () => {
    for (const [m, corner] of [[CARD, null], [CORR16, 'tabslot'], [CORR16, 'glue']] as const) {
      const { d, walls, div } = lined(m, corner);
      // the dividers asked to take tabs (card and corrugated glue them by default)
      ops.setAllJoints(d, 'divider', 'tabslot');
      settle(d);
      const t = tOf(d, walls[0]);
      for (const w of walls.filter((w) => joint(d, div, w))) {
        const fo = foldOf(d, w);
        const { back, tab, g } = endDepths(d, div, w);
        // to the liner's front face: the wall, the pocket and the liner
        expect(back).toBeCloseTo(fo.g.liner.z0 + t, 9);
        // the tabs reach the wall's outer face
        expect(tab).toBeCloseTo(0, 9);
        const slots = g.holes.filter((h) => h.panelId === w);
        expect(slots.length).toBeGreaterThan(0);
        expect(g.throughLiner?.length).toBe(slots.length);
        // the flat liner has each slot, where folding puts it (outward rim + q − t from the top edge)
        const p = d.panels[w];
        const { rim } = foldOverDims(d, p, p.foldOvers![0]);
        const e = fo.g.liner.e, dir = segDir(e), inw = segInward(e);
        const flat = (q: P2) => {
          const s = (q.x - e.a.x) * dir.x + (q.y - e.a.y) * dir.y, qi = (q.x - e.a.x) * inw.x + (q.y - e.a.y) * inw.y;
          return { x: e.a.x + dir.x * s - inw.x * (rim + qi - t), y: e.a.y + dir.y * s - inw.y * (rim + qi - t) };
        };
        for (const s of slots) {
          const want = s.poly.map(flat);
          expect(fo.g.linerHoles.some((h) => h.length === want.length && h.every((q, i) => Math.hypot(q.x - want[i].x, q.y - want[i].y) < 1e-6))).toBe(true);
        }
        // and the cut plan cuts them
        expect(panelExtras(d, p).linerHoles.length).toBeGreaterThanOrEqual(slots.length);
      }
    }
  });

  it('a glue flap lies on the liner’s face; a slit lock’s slots go through the wall and the liner', () => {
    const { d, walls, div } = lined(CARD);
    const w = walls.find((x) => joint(d, div, x))!;
    const c = joint(d, div, w);
    const t = tOf(d, w);
    const front = foldOf(d, w).g.liner.z0 + t;
    ops.setConnection(d, c.id, { kind: 'glue' });
    settle(d);
    const glue = connectionGeom(d, d.connections[c.id])!;
    expect(glue.flaps3d.length).toBe(1);
    expect(glue.flaps3d[0].panelId).toBe(w);
    expect(glue.flaps3d[0].z0).toBeCloseTo(front, 9);
    expect(endDepths(d, div, w).back).toBeCloseTo(front, 9);
    ops.setConnection(d, c.id, { kind: 'lock' });
    settle(d);
    const lock = connectionGeom(d, d.connections[c.id])!;
    // on card, slots 2t + 0.5 wide (after pacxio's tray_lock), not slits: in the wall and on through its liner
    const slots = lock.holes.filter((h) => h.panelId === w);
    expect(slots.length).toBeGreaterThan(0);
    expect(lock.lines ?? []).toEqual([]);
    expect(lock.throughLiner?.length).toBe(slots.length);
    expect(foldOf(d, w).g.linerHoles.length).toBeGreaterThanOrEqual(slots.length);
  });

  it('under a hem only its top is cut back past the liner; below it, it meets the wall', () => {
    const { d, walls, div } = lined(CARD);
    const w = walls.find((x) => joint(d, div, x))!;
    const p = d.panels[w];
    ops.updateFoldOver(d, w, p.foldOvers![0].id, { depth: 20, lock: 'glue' });
    settle(d);
    const t = tOf(d, w);
    const fo = foldOf(d, w);
    const { g } = endDepths(d, div, w);
    const depths = new Set(g.edges.filter((e) => e.panelId === div).flatMap((e) => e.notches.filter((n) => n.depth > 0).map((n) => Math.round(n.depth * 1000) / 1000)));
    // two stretches: the wall alone (t), and the wall, the pocket and the hem
    expect([...depths].sort()).toEqual([t, fo.g.liner.z0 + t].map((x) => Math.round(x * 1000) / 1000).sort());
  });

  it('compartments end at the liner’s face', () => {
    const { d, base, walls } = lined(CARD);
    const t = tOf(d, walls[0]);
    const rooms = compartments(d, base);
    expect(rooms.length).toBe(2);
    // the end walls (e1, e3) are lined behind a pocket (they receive flaps): 160 less the wall, pocket and liner each side
    const xs = rooms.flatMap((r) => [r.x0, r.x1]);
    const z = (w: string) => foldOf(d, w).g.liner.z0 + t;
    expect(Math.min(...xs)).toBeCloseTo(z(walls[3]), 6);
    expect(Math.max(...xs)).toBeCloseTo(160 - z(walls[1]), 6);
  });
});

describe('a wall glued to its base: the liner ends on the wall’s own foot flap', () => {
  it('the liner is a thickness shorter, and a lock tab passes through a slot in the foot flap and the base', () => {
    const { d, walls } = lined(CARD, null, 'glue');
    const w = walls[0];
    const p = d.panels[w];
    const t = tOf(d, w);
    expect(Object.values(d.connections).find((c) => c.grown && c.b.panelId === w)?.kind).toBe('glue');
    expect(foldOverDims(d, p, p.foldOvers![0]).liner).toBeCloseTo(p.h - 2 * t, 9);
    ops.updateFoldOver(d, w, p.foldOvers![0].id, { lock: 'tabs', depth: null });
    settle(d);
    const fo = foldOf(d, w);
    expect(fo.g.tabs.length).toBeGreaterThan(0);
    // the lock tab reaches the flap's thickness further
    expect(fo.g.tabs[0].depth).toBeCloseTo(t + t + Math.max(4, 1.5 * t), 9);
    // a slot in the foot flap (on the wall's own board, below its bottom edge), one per tab: taken from the piece, the
    // wall and its flap together, not a hole in the wall
    const e0 = findEdge(p, 'e0')!;
    const inw = segInward(e0);
    const below = (fo.g.cuts ?? []).filter((h) => h.panelId === w && h.poly.some((q) => (q.x - e0.a.x) * inw.x + (q.y - e0.a.y) * inw.y < -t / 2));
    expect(below.length).toBe(fo.g.tabs.length);
  });
});
