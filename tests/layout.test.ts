// Nested without asking (NESTING_PLAN.md N3): one layout for the cut plan, the counts and the file; moves by hand stay.
import { refitArcs } from '../src/geom/arcfit';
import { beforeEach, describe, expect, it } from 'vitest';
import { CARD_500 as CARD, CORR_600 as CORR } from './testMaterials';
import { addRootPanel, addTray, createDesign, growPanel, setPanelSize, solve } from '../src/model/ops';
import { settle } from '../src/model/derived';
import { keepLayout, layoutNow, layoutOf, layJob, lightJob, meanwhile, nestJob, placeByHand, rotateCopy, shownLayout } from '../src/model/layout';
import { tooNear } from '../src/model/nest';
import { pack, pieceCopies, placementXform, sheetCount } from '../src/model/pack';
import { validate } from '../src/model/validate';
import { yieldReport } from '../src/model/split';
import { sheetUse } from '../src/easy/sheet';
import { prepareExport } from '../src/export/prepare';
import { flattenContour, applyX } from '../src/geom/vec';
import { gapBetween } from './nestGeom';
import type { Design, MaterialProfile } from '../src/model/types';

function trays(q: number, m: MaterialProfile = CARD): Design {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, 60, 60);
  addTray(d, b, 50);
  d.pieces[b].quantity = q;
  return settle(d, solve);
}
const edit = (d: Design, fn: (x: Design) => void) => settle(d, (x) => (fn(x), solve(x)));
const at = (p: { sheet: number; x: number; y: number; rot: number }) => [p.sheet, p.x, p.y, p.rot];

describe('the layout of a design', () => {
  let d: Design;
  beforeEach(() => void (d = trays(4)));

  it('is nested without asking, and the counts and the file have the same one', () => {
    const boxes = sheetCount(pack(d)), l = layoutOf(d), n = sheetCount(l.placements);
    expect(n).toBeLessThan(boxes);
    expect(sheetUse(d).sheets).toBe(n);
    expect(yieldReport(d).sheets).toBe(n);
    const sheets = prepareExport(d).sheets;
    expect(sheets).toHaveLength(n);
    // each piece is cut where the plan has it
    for (const c of l.copies) {
      const p = l.placements[c.key], xf = placementXform(p, c.h, c.w);
      // (round corners are cut as true arcs)
      const want = flattenContour(refitArcs(c.contours.find((t) => t.role === 'outer')!.contour), 0.1).map((q) => applyX(xf, q));
      const cut = sheets[p.sheet].contours.find((t) => t.role === 'outer' && t.ref?.pieceKey === c.key)!;
      const got = flattenContour(cut.contour, 0.1);
      expect(got).toHaveLength(want.length);
      got.forEach((q, i) => expect(Math.hypot(q.x - want[i].x, q.y - want[i].y)).toBeLessThan(1e-6));
    }
    // nothing was saved in the design
    expect(d.placements).toEqual({});
  });

  it('is found again after an edit that changes no outline, and by the worker’s lighter job', () => {
    const l = layoutOf(d);
    const named = edit(d, (x) => void (x.panels[x.order[0]].name = 'Base'));
    expect(layoutNow(named)?.placements).toBe(l.placements);
    const j = JSON.parse(JSON.stringify(lightJob(nestJob(d))));
    expect(layJob(j)).toEqual(l.placements);
    expect(layoutNow(edit(d, (x) => void (x.sheetSpacing = 6)))).toBeNull();
  });

  it('one piece alone lies as it is drawn; rows are left alone where nesting gains nothing', () => {
    const one = trays(1);
    expect(Object.values(layoutOf(one).placements).map((p) => p.rot)).toEqual([0]);
    const r = createDesign(CARD);
    r.pieces[addRootPanel(r, 0, 0, 100, 40)].quantity = 4;
    solve(r);
    expect(layoutOf(r).placements).toEqual(pack(r));
  });

  it('sheets are filled one after another: six trays are five and one, not three and three', () => {
    const six = trays(6), on = (pl: ReturnType<typeof pack>) => Object.values(pl).filter((p) => p.sheet === 1).length;
    expect(on(pack(six))).toBe(3);
    expect(sheetCount(layoutOf(six).placements)).toBe(2);
    expect(on(layoutOf(six).placements)).toBe(1);
  });

  it('a piece moved by hand stays; the others stay too, but for those it was put on, which make way', () => {
    const l = layoutOf(d), keys = l.copies.map((c) => c.key);
    // the last piece put on the first
    const first = keys.find((k) => l.placements[k].sheet === 0)!, moved = [...keys].reverse().find((k) => k !== first)!;
    const to = { ...l.placements[first], x: l.placements[first].x + 4 };
    const x = edit(d, (y) => placeByHand(y, l, moved, to));
    const hand = Object.values(x.placements).filter((p) => p.manual && !p.nested);
    expect(hand).toHaveLength(1);
    const now = layoutOf(x);
    expect(at(now.placements[moved])).toEqual(at(to));
    const stayed = keys.filter((k) => k !== moved && x.placements[k]);
    expect(stayed.length).toBeGreaterThanOrEqual(1);
    expect(x.placements[first]).toBeUndefined();
    for (const k of stayed) expect(at(now.placements[k])).toEqual(at(l.placements[k]));
    for (const k of keys) expect(tooNear(x, now.copies, now.placements, k)).toEqual([]);
    expect(validate(x).filter((i) => i.key === 'val.piecesOverlap')).toEqual([]);
    // while it is dragged nothing else moves
    const drag = edit(d, (y) => placeByHand(y, l, moved, to, false));
    for (const k of keys) if (k !== moved) expect(at(layoutOf(drag).placements[k])).toEqual(at(l.placements[k]));
    // two pieces put on each other by hand are reported, as before
    const both = edit(x, (y) => placeByHand(y, layoutOf(x), first, { ...to, x: to.x + 4 }));
    expect(validate(both).some((i) => i.key === 'val.piecesOverlap')).toBe(true);
  });

  it('after a move by hand an edit lays only what it changed again; repacking gives the nested layout back', () => {
    const two = edit(d, (x) => {
      const b = addRootPanel(x, 0, 0, 40, 30);
      x.pieces[b].quantity = 3;
    });
    const l = layoutOf(two), small = two.order[two.order.length - 1];
    const keys = l.copies.map((c) => c.key), tray0 = keys.find((k) => !k.startsWith(small))!;
    const x = edit(two, (y) => placeByHand(y, l, tray0, { ...l.placements[tray0], sheet: 3 }));
    const before = layoutOf(x);
    const y = edit(x, (z) => setPanelSize(z, small, 46, undefined));
    const after = layoutOf(y);
    for (const k of keys) if (!k.startsWith(small)) expect(at(after.placements[k])).toEqual(at(before.placements[k]));
    for (const k of keys) expect(tooNear(y, after.copies, after.placements, k)).toEqual([]);
    const again = edit(x, (z) => void (z.placements = {}));
    expect(layoutOf(again).placements).toEqual(l.placements);
  });

  it('a piece turned by hand keeps its corner, and the grain still says no', () => {
    const l = layoutOf(d), k = l.copies[0].key;
    const x = edit(d, (y) => void rotateCopy(y, k, l));
    expect(x.placements[k].nested).toBeUndefined();
    expect(x.placements[k].rot % 180).not.toBe(l.placements[k].rot % 180);
    expect(rotateCopy(structuredClone(trays(2, CORR)), layoutOf(trays(2, CORR)).copies[0].key)).toBe(false);
  });

  it('until a new layout is ready, the pieces that did not change are shown where they were, none on another', () => {
    const two = edit(d, (x) => void (x.pieces[addRootPanel(x, 0, 0, 40, 30)].quantity = 3));
    const l = layoutOf(two), small = two.order[two.order.length - 1];
    shownLayout(two, l);
    const y = edit(two, (z) => void (z.pieces[small].quantity = 5));
    const m = meanwhile(y);
    expect(m.ready).toBe(false);
    for (const c of l.copies) expect(at(m.placements[c.key])).toEqual(at(l.placements[c.key]));
    const polys = m.copies.map((c) => ({ s: m.placements[c.key].sheet, r: c.contours.filter((t) => t.role === 'outer').map((t) => flattenContour(t.contour, 0.1).map((q) => applyX(placementXform(m.placements[c.key], c.h, c.w), q))) }));
    for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) if (polys[i].s === polys[j].s) expect(gapBetween(polys[i].r, polys[j].r)).toBeGreaterThan(0);
  });

  it('a layout nested by an older version stays, unless the file mirrors its pieces', () => {
    const l = layoutOf(d);
    const old = edit(d, (x) => {
      x.placements = keepLayout(x, l);
      for (const p of Object.values(x.placements)) delete p.nested!.o;
    });
    for (const k of Object.keys(l.placements)) expect(at(layoutOf(old).placements[k])).toEqual(at(l.placements[k]));
    const k = createDesign(CORR);
    const b = addRootPanel(k, 0, 0, 140, 60);
    k.connections[growPanel(k, b, 1, { height: 40, angle: 90, dir: 'up', kind: 'fold' })!.connectionId].radius = 14;
    growPanel(k, b, 2, { height: 110, angle: 90, dir: 'up', kind: 'fold', span: [0, 45] });
    k.pieces[b].quantity = 4;
    solve(k);
    const c0 = pieceCopies(k);
    expect(c0[0].mirror).toBe(true);
    k.placements = keepLayout(k, layoutOf(k));
    expect(nestJob(k).free).toBe(0);
    for (const p of Object.values(k.placements)) delete p.nested!.o;
    expect(nestJob(k).free).toBe(4);
  });
});
