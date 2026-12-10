// Milestone 67 (PACKAGING_PLAN.md §7): lids that seal their box get a closure.
import { describe, expect, it } from 'vitest';
import { panelShape } from '../src/views/three-geom';
import { addEdgeFlap, addRootPanel, addTray, autoConnect, createDesign, growPanel, setClosure, setEdgeFlap, setPanelSize, solve } from '../src/model/ops';
import { panelExtras } from '../src/model/geometry';
import { MATERIALS } from '../src/model/materials';
import { boxOf, closureId, closureOf, sealOf, lipLength } from '../src/model/closures';
import { findOpenSeams } from '../src/model/seams';
import { buildPieces, netOverlaps } from '../src/model/pieces';
import { validate } from '../src/model/validate';
import { prepareExport } from '../src/export/prepare';
import { sheetsToSvg } from '../src/export/svg';
import type { Design } from '../src/model/types';
import { idempotence, roundTrip } from './harness';

const [CARD, CORR16, , PLY] = MATERIALS;

/** A tray and a lid folded off its back wall's top, `depth` deep (null: to the front wall's inside face). */
function lidded(m: typeof CARD, depth: number | null = null) {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, 120, 80);
  addTray(d, base, 50);
  autoConnect(d);
  const back = Object.values(d.connections).find((c) => c.grown && c.a.panelId === base && c.a.edge === 'e2')!.b.panelId;
  const kind = m.kind === 'plywood' ? 'fold' : 'fold';
  const g = growPanel(d, back, 'e2', { height: 60, angle: 90, dir: 'up', kind })!;
  solve(d);
  // where the front wall's inside face is, along the lid
  const probe = sealOf(d, g.panelId) ?? sealOfAt(d, g.panelId);
  setPanelSize(d, g.panelId, undefined, depth ?? probe!.yIn);
  autoConnect(d);
  return { d, base, back, lid: g.panelId };
}
/** The seal a lid would have at the front wall's inside face (for sizing it). */
function sealOfAt(d: Design, lid: string) {
  const L = d.panels[lid];
  for (const h of [40, 60, 70, 76, 78, 80]) {
    L.h = h;
    const s = sealOf(d, lid);
    if (s) return s;
  }
  return null;
}
const issues = (d: Design) => validate(d).filter((i) => i.key !== 'val.split');

describe('closures', () => {
  it('a card lid that reaches the front wall seals the box: a tuck lip, dust flaps on both side walls, no other joints with them', () => {
    const { d, lid } = lidded(CARD);
    const s = sealOf(d, lid)!;
    expect(s).toBeTruthy();
    expect(s.sides).toHaveLength(2);
    const c = d.connections[closureId(lid)];
    expect(c.kind).toBe('closure');
    expect(closureOf(d, lid).style).toBe('tuck');
    const g = c.geom!;
    // the lip on the lid, the dust flaps on the two side walls, each folded in 3D
    expect(g.adds.filter((a) => a.panelId === lid)).toHaveLength(1);
    expect(g.adds.filter((a) => s.sides.some((x) => x.panelId === a.panelId))).toHaveLength(2);
    expect(g.flaps3d).toHaveLength(3);
    // no joint the editor would have made between the lid and the walls it covers
    for (const w of [s.front, ...s.sides.map((x) => x.panelId)]) {
      expect(Object.values(d.connections).filter((x) => x.kind !== 'closure' && ((x.a.panelId === lid && x.b.panelId === w) || (x.b.panelId === lid && x.a.panelId === w)))).toEqual([]);
      expect(findOpenSeams(d).filter((x) => [x.a.panelId, x.b.panelId].includes(lid) && [x.a.panelId, x.b.panelId].includes(w))).toEqual([]);
    }
    expect(issues(d)).toEqual([]);
    expect(netOverlaps(d)).toEqual([]);
    expect(buildPieces(d)).toHaveLength(1);
    expect(() => sheetsToSvg(prepareExport(d).sheets)).not.toThrow();
  });

  it('pulled short it no longer seals and its closure goes; pushed back, it returns with its settings', () => {
    const { d, lid } = lidded(CARD);
    setClosure(d, lid, { style: 'tuckLock', thumb: true, lip: 15 });
    const full = d.panels[lid].h;
    setPanelSize(d, lid, undefined, full - 30);
    autoConnect(d);
    expect(d.connections[closureId(lid)]).toBeUndefined();
    setPanelSize(d, lid, undefined, full);
    autoConnect(d);
    expect(d.connections[closureId(lid)]).toBeTruthy();
    expect(closureOf(d, lid)).toEqual({ style: 'tuckLock', thumb: true, lip: 15 });
    // slit locks at the ends of the lip's fold, a thumb notch in the front wall
    const g = d.connections[closureId(lid)].geom!;
    expect(g.lines).toHaveLength(2);
    expect(g.cuts?.some((x) => x.panelId === sealOf(d, lid)!.front)).toBe(true);
    expect(issues(d)).toEqual([]);
  });

  it('corrugated: a tab lock, its tongue through a slot in the front wall where the lip ends', () => {
    const { d, lid } = lidded(CORR16);
    expect(closureOf(d, lid).style).toBe('tab');
    const g = d.connections[closureId(lid)].geom!;
    const s = sealOf(d, lid)!;
    expect(g.holes.filter((h) => h.panelId === s.front)).toHaveLength(1);
    expect(g.adds.filter((a) => a.panelId === lid)).toHaveLength(2);
    expect(issues(d)).toEqual([]);
  });

  it('a lid that rests or is glued: no flaps on the walls; the lid joined only by its closure', () => {
    for (const style of ['rest', 'glued'] as const) {
      const { d, lid } = lidded(CARD);
      setClosure(d, lid, { style });
      const g = d.connections[closureId(lid)].geom!;
      const s = sealOf(d, lid)!;
      expect(g.adds.filter((a) => s.sides.some((x) => x.panelId === a.panelId))).toEqual([]);
      expect(g.adds.filter((a) => a.panelId === lid)).toHaveLength(style === 'glued' ? 1 : 0);
      // a card lid that only rests is said, as advice: nothing holds it shut (DIELINE_DNA_PLAN.md D4 item 4)
      expect(issues(d).map((i) => i.key)).toEqual(style === 'rest' ? ['val.lidLoose'] : []);
    }
  });

  it('a plywood lid on a living hinge rests on its walls', () => {
    const { d, lid } = lidded(PLY);
    expect(closureOf(d, lid).style).toBe('rest');
    expect(d.connections[closureId(lid)]).toBeTruthy();
    expect(issues(d).filter((i) => i.key.startsWith('val.notJoined') || i.key === 'val.overlap')).toEqual([]);
  });

  it('the lip is 30% of the lid’s depth, 12 to 22 mm, unless set; designs with closures are stable and reopen', () => {
    expect(lipLength({ style: 'tuck' }, 30)).toBe(12);
    expect(lipLength({ style: 'tuck' }, 60)).toBe(18);
    // pacxio's tuck: 0.2·depth + 6, 10–25, at most half the front wall (PACXIO_PORT_PLAN.md §3.2)
    expect(lipLength({ style: 'tuck' }, 100)).toBe(25);
    expect(lipLength({ style: 'tuck' }, 100, 30)).toBe(15);
    expect(lipLength({ style: 'tuck' }, 30, 14)).toBe(10);
    expect(lipLength({ style: 'tuck', lip: 9 }, 100)).toBe(9);
    const { d, lid } = lidded(CARD);
    setClosure(d, lid, { thumb: true });
    expect(idempotence(d)).toBeNull();
    expect(roundTrip(d)).toBeNull();
  });

  it('a plain flap on a free edge: a scored, tapered lip in the net; none on plywood; removed again', () => {
    const d = createDesign(CARD);
    const p = addRootPanel(d, 0, 0, 80, 50);
    expect(addEdgeFlap(d, p, 'e2', 15)).toBeTruthy();
    const ex = panelExtras(d, d.panels[p]);
    expect(ex.adds).toHaveLength(1);
    expect(ex.scores).toHaveLength(1);
    expect(Math.max(...ex.adds[0].map((q) => q.y))).toBeCloseTo(65, 6);
    expect(buildPieces(d)[0].contours.filter((c) => c.op === 'score')).toHaveLength(1);
    // the stage's slab has it too, flat in the board's plane as on the cut plan (it was missing from 3D)
    expect(Math.max(...panelShape(d, d.panels[p]).rings.flat().map((q) => q.y))).toBeCloseTo(65, 6);
    setEdgeFlap(d, p, 'e2', null);
    expect(panelExtras(d, d.panels[p]).adds).toEqual([]);
    const w = createDesign(PLY);
    expect(addEdgeFlap(w, addRootPanel(w, 0, 0, 80, 50), 'e2')).toBeNull();
  });
});

// DIELINE_DNA_PLAN.md D4 (ONE_FRAME_PLAN.md U3): a box with no tray closes as a tray does.
describe('closures anywhere (D4)', () => {
  /** Four card walls grown one by one off a base (no tray), and a lid grown off the back wall's top to the front. */
  function handBuilt(m: typeof CARD) {
    const d = createDesign(m);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const walls = ['e0', 'e1', 'e2', 'e3'].map((e) => growPanel(d, base, e, { height: 50, angle: 90, dir: 'up', kind: 'fold' })!.panelId);
    autoConnect(d);
    solve(d);
    const back = walls[2];
    const g = growPanel(d, back, 'e2', { height: 60, angle: 90, dir: 'up', kind: 'fold' })!;
    solve(d);
    const probe = sealOfAt(d, g.panelId);
    setPanelSize(d, g.panelId, undefined, probe!.yIn);
    autoConnect(d);
    return { d, base, walls, back, lid: g.panelId };
  }

  it('one answer to what a box is: a tray’s walls, else the base a wall stands on and the boards grown off it', () => {
    const t = lidded(CARD);
    expect(boxOf(t.d, t.back)!.tray).toBeTruthy();
    const h = handBuilt(CARD);
    const b = boxOf(h.d, h.back)!;
    expect(b.tray).toBeNull();
    expect([...b.walls].sort()).toEqual([h.base, h.walls[0], h.walls[1], h.walls[3]].sort());
    // a board grown off the lid, or a base: no box of their own
    expect(boxOf(h.d, h.lid)).toBeNull();
    expect(boxOf(h.d, h.base)).toBeNull();
    const lone = createDesign(CARD);
    expect(boxOf(lone, addRootPanel(lone, 0, 0, 50, 50))).toBeNull();
  });

  it('card walls grown one by one, no tray: the lid seals with a tuck and two dust flaps, one piece, clean', () => {
    const { d, walls, lid } = handBuilt(CARD);
    expect(d.trays ?? {}).toEqual({});
    const s = sealOf(d, lid)!;
    expect(s).toBeTruthy();
    expect(s.front).toBe(walls[0]);
    expect(s.sides.map((x) => x.panelId).sort()).toEqual([walls[1], walls[3]].sort());
    expect(closureOf(d, lid).style).toBe('tuck');
    const g = d.connections[closureId(lid)].geom!;
    expect(g.adds.filter((a) => a.panelId === lid)).toHaveLength(1);
    expect(g.adds.filter((a) => s.sides.some((x) => x.panelId === a.panelId))).toHaveLength(2);
    expect(g.flaps3d).toHaveLength(3);
    expect(issues(d)).toEqual([]);
    expect(netOverlaps(d)).toEqual([]);
    expect(buildPieces(d)).toHaveLength(1);
    expect(() => sheetsToSvg(prepareExport(d).sheets)).not.toThrow();
    expect(idempotence(d)).toBeNull();
    expect(roundTrip(d)).toBeNull();
  });

  it('the lip on a side of the lid (D4 item 2): it goes down inside that wall, one dust flap on the far wall, clean; back again as it was', () => {
    for (const make of [() => lidded(CARD), () => handBuilt(CARD)]) {
      const { d, lid } = make();
      const s0 = sealOf(d, lid)!;
      const before = JSON.stringify(d.connections[closureId(lid)].geom);
      const L = d.panels[lid];
      for (const on of ['e1', 'e3'] as const) {
        setClosure(d, lid, { lipOn: on });
        const s = sealOf(d, lid)!;
        const side = s0.sides.find((x) => x.under === on)!;
        expect(s.lipOn).toBe(on);
        expect(s.front).toBe(side.panelId);
        expect(s.sides.map((x) => x.panelId)).toEqual([s0.front]);
        const c = d.connections[closureId(lid)];
        expect(c.a.edge).toBe(on);
        expect(c.b.panelId).toBe(side.panelId);
        expect([...c.covers!].sort()).toEqual([s0.front, ...s0.sides.map((x) => x.panelId)].sort());
        const g = c.geom!;
        // the lip past the lid's side, along it
        const lip = g.adds.filter((a) => a.panelId === lid);
        expect(lip).toHaveLength(1);
        const xs = lip[0].poly.map((q) => q.x), ys = lip[0].poly.map((q) => q.y);
        if (on === 'e1') expect(Math.min(...xs)).toBeCloseTo(L.w, 3);
        else expect(Math.max(...xs)).toBeCloseTo(0, 3);
        expect(Math.min(...ys)).toBeGreaterThan(0);
        expect(Math.max(...ys)).toBeLessThan(L.h);
        // one dust flap, on the far wall; none on the other side, which the lid rests on
        expect(g.adds.filter((a) => a.panelId === s0.front)).toHaveLength(1);
        expect(g.adds.filter((a) => a.panelId !== lid && a.panelId !== s0.front)).toHaveLength(0);
        expect(g.flaps3d).toHaveLength(2);
        expect(issues(d)).toEqual([]);
        expect(netOverlaps(d)).toEqual([]);
        expect(buildPieces(d)).toHaveLength(1);
        expect(() => sheetsToSvg(prepareExport(d).sheets)).not.toThrow();
        expect(idempotence(d)).toBeNull();
        expect(roundTrip(d)).toBeNull();
      }
      setClosure(d, lid, { lipOn: 'e2' });
      expect(d.connections[closureId(lid)].a.edge).toBe('e2');
      expect(JSON.stringify(d.connections[closureId(lid)].geom)).toBe(before);
    }
  });

  it('pulled short it stops sealing, as over a tray; a board standing elsewhere is no wall of the box', () => {
    const { d, lid } = handBuilt(CARD);
    const full = d.panels[lid].h;
    setPanelSize(d, lid, undefined, full - 30);
    autoConnect(d);
    expect(d.connections[closureId(lid)]).toBeUndefined();
    setPanelSize(d, lid, undefined, full);
    autoConnect(d);
    expect(d.connections[closureId(lid)]).toBeTruthy();
    // a second base with its own wall, beside the box: not joined, so never its front
    const other = addRootPanel(d, 300, 0, 50, 50);
    growPanel(d, other, 'e0', { height: 50, angle: 90, dir: 'up', kind: 'fold' });
    solve(d);
    expect(boxOf(d, sealOf(d, lid)!.wall)!.walls).not.toContain(other);
  });
});
