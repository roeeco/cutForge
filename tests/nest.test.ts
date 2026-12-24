// Nesting by true shape (milestone 69, PACKAGING_PLAN.md §9.2).
import { beforeAll, describe, expect, it } from 'vitest';
import * as G from './goldenDesigns';
import { MATERIALS } from '../src/model/materials';
import { pack, pieceCopies, placementXform, sheetCount, type PieceCopy } from '../src/model/pack';
import { nest } from '../src/model/nest';
import { keepLayout, layoutOf, placeByHand } from '../src/model/layout';
import { addRootPanel, addTray, createDesign, growPanel, solve } from '../src/model/ops';
import { prepareExport } from '../src/export/prepare';
import { batchExport } from '../src/export/batch';
import type { TaggedContour } from '../src/geom/types';
import { loadFonts } from './fuzz/gen';
import { gapBetween, inside } from './nestGeom';
import { applyX, contourBBox, flattenContour } from '../src/geom/vec';
import { validate } from '../src/model/validate';
import type { Design, P2, SheetPlacement } from '../src/model/types';

// the sheets these counts were measured on (card 500 × 300, corrugated 600 × 400): on 688 × 488, the default since
// 24 December 2026, most of these designs lie on one sheet either way
const CARD = { ...MATERIALS[0], sheetW: 500, sheetH: 300 };
const CORR = { ...MATERIALS.find((m) => m.kind === 'corrugated')!, sheetW: 600, sheetH: 400 };
function onMeasuredSheets(d: Design): Design {
  const m = d.material.kind === 'card' ? CARD : CORR;
  if (d.material.kind !== 'plywood') Object.assign(d.material, { sheetW: m.sheetW, sheetH: m.sheetH });
  solve(d);
  return d;
}

function tray(m: (typeof MATERIALS)[number], w: number, h: number, ht: number, q: number): Design {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, w, h);
  // corrugated trays keep the tab-and-slot corners they were measured with (1.6 mm board glues its corners by default
  // since 26 November; its wider net is a different design, not a change in the nester)
  addTray(d, b, ht, m.kind === 'corrugated' ? { cornerKind: 'tabslot' } : undefined);
  d.pieces[b].quantity = q;
  solve(d);
  return d;
}

function withCopies(d: Design, q: number): Design {
  const x = structuredClone(d);
  for (const k of Object.keys(x.pieces)) x.pieces[k].quantity = q;
  solve(x);
  return x;
}

/** Twenty designs: the golden ones as a class would cut them (four of each), and card and corrugated trays. */
function designs(): [string, Design][] {
  const set: [string, Design][] = [
    ['ply box', withCopies(G.plyBox(), 4)],
    ['card tray', withCopies(G.cardTray(), 4)],
    ['ply lean-to', withCopies(G.plyLean(), 4)],
    ['corrugated dividers', withCopies(G.corrDividers(), 4)],
    ['ply hexagon', withCopies(G.v6PlyHexThrough(), 4)],
    ['corrugated fold-over', withCopies(G.v6CorrFoldover(), 4)],
    ['card gable', withCopies(G.v6CardGable(), 4)],
    ['band lid box', withCopies(G.bandLidBox(CARD), 2)],
    ['rounded tray', withCopies(G.roundedTray(CARD, 15), 4)],
    ['round box', withCopies(G.roundBoxDesign(CARD, 'circle', 80, 80), 4)],
    ['closed box', withCopies(G.closedBox(CARD), 2)],
    ['carton', withCopies(G.cartonDesign(CARD, 'tuck', 'snap'), 2)],
    ['lock tray', withCopies(G.lockTray(), 4)],
    ['square card tray x4', tray(CARD, 60, 60, 50, 4)],
    ['square card tray x8', tray(CARD, 60, 60, 50, 8)],
    ['square card tray x12', tray(CARD, 60, 60, 50, 12)],
    ['card tray x8', tray(CARD, 80, 60, 40, 8)],
    ['long card tray x8', tray(CARD, 100, 50, 30, 8)],
    ['corrugated tray x8', tray(CORR, 80, 60, 40, 8)],
    ['deep corrugated tray x8', tray(CORR, 60, 50, 50, 8)],
  ];
  return set.map(([name, d]) => [name, onMeasuredSheets(d)]);
}

function placedPolys(d: Design, copies: PieceCopy[], pl: Record<string, SheetPlacement>) {
  return copies.map((c) => {
    const p = pl[c.key];
    const xf = placementXform(p, c.h, c.w);
    const polys = c.contours.filter((t) => t.role === 'outer').map((t) => flattenContour(t.contour, 0.1).map((q) => applyX(xf, q)));
    return { c, p, polys };
  });
}

describe('nesting', () => {
  const set = designs();

  it('on twenty designs: never more sheets than the bounding-box packer, fewer on a quarter of them', { timeout: 60_000 }, () => {
    let fewer = 0;
    const rows: string[] = [];
    for (const [name, d] of set) {
      const copies = pieceCopies(d);
      const a = sheetCount(pack({ ...d, placements: {} }, copies)), b = sheetCount(nest(d, copies));
      expect(b, name).toBeLessThanOrEqual(a);
      if (b < a) fewer++;
      rows.push(`${name}: ${a} → ${b}`);
    }
    expect(fewer, rows.join('\n')).toBeGreaterThanOrEqual(5);
  });

  it('pieces keep the spacing between them, stay inside the margin, and turn only as the grain allows', { timeout: 60_000 }, () => {
    for (const [name, d] of set) {
      const copies = pieceCopies(d);
      const pl = nest(d, copies);
      const placed = placedPolys(d, copies, pl);
      const turn = d.material.grain === 'none' || !!d.allowRotate;
      const W = d.material.sheetW - 2 * d.sheetMargin, H = d.material.sheetH - 2 * d.sheetMargin;
      // a piece too big for any sheet (reported by the check) sits at the margin
      const fits = (c: PieceCopy) => (c.w <= W && c.h <= H) || (turn && c.h <= W && c.w <= H);
      for (const x of placed.filter((y) => fits(y.c))) {
        if (!turn) expect([0, 180], name).toContain(x.p.rot);
        for (const poly of x.polys)
          for (const q of poly) {
            expect(q.x, name).toBeGreaterThanOrEqual(d.sheetMargin - 1e-6);
            expect(q.y, name).toBeGreaterThanOrEqual(d.sheetMargin - 1e-6);
            expect(q.x, name).toBeLessThanOrEqual(d.material.sheetW - d.sheetMargin + 1e-6);
            expect(q.y, name).toBeLessThanOrEqual(d.material.sheetH - d.sheetMargin + 1e-6);
          }
      }
      for (let i = 0; i < placed.length; i++)
        for (let j = i + 1; j < placed.length; j++) {
          if (placed[i].p.sheet !== placed[j].p.sheet || (placed[i].p.mat ?? '') !== (placed[j].p.mat ?? '')) continue;
          expect(gapBetween(placed[i].polys, placed[j].polys), `${name}: ${placed[i].c.key} / ${placed[j].c.key}`).toBeGreaterThanOrEqual(d.sheetSpacing - 0.01);
        }
    }
  });

  it('a nested layout is kept, checks clean, and a piece that changes size goes back to the packer', () => {
    const d = tray(CARD, 60, 60, 50, 4);
    d.placements = keepLayout(d, layoutOf(d));
    solve(d);
    expect(sheetCount(pack(d))).toBe(1);
    expect(validate(d).filter((i) => i.key === 'val.piecesOverlap' || i.key === 'val.offSheet')).toEqual([]);
    const tid = Object.keys(d.trays)[0];
    d.trays[tid].height = 30;
    solve(d);
    const copies = pieceCopies(d);
    const pl = pack(d, copies);
    for (const c of copies) expect(pl[c.key].nested).toBeUndefined();
    expect(validate(d).filter((i) => i.key === 'val.piecesOverlap' || i.key === 'val.offSheet')).toEqual([]);
  });
});

// ---------------------------------------------------------------- NESTING_PLAN.md N1

/** A corrugated L whose fold is kiss-scored: the file cuts it mirrored. */
function kissL(m: (typeof MATERIALS)[number], q: number): Design {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, 140, 60);
  const g = growPanel(d, b, 1, { height: 40, angle: 90, dir: 'up', kind: 'fold' })!;
  growPanel(d, b, 2, { height: 110, angle: 90, dir: 'up', kind: 'fold', span: [0, 45] });
  d.connections[g.connectionId].radius = 14;
  d.pieces[b].quantity = q;
  solve(d);
  return d;
}

/** Each piece's outlines on each sheet of a cut file. */
function cutPieces(sheets: { contours: TaggedContour[] }[]) {
  return sheets.map((s) => {
    const by = new Map<string, P2[][]>();
    for (const c of s.contours) if (c.role === 'outer' && c.op === 'cut') by.set(c.ref!.pieceKey!, [...(by.get(c.ref!.pieceKey!) ?? []), flattenContour(c.contour, 0.1)]);
    return [...by];
  });
}
function closest(sheets: { contours: TaggedContour[] }[]): number {
  let g = Infinity;
  for (const pieces of cutPieces(sheets)) for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) g = Math.min(g, gapBetween(pieces[i][1], pieces[j][1]));
  return g;
}

describe('nesting: the spacing, mirrored pieces, class batches', () => {
  beforeAll(loadFonts);

  it('leaves the spacing asked for between square pieces, on every sheet size', () => {
    for (const m of MATERIALS)
      for (const [w, h] of [[m.sheetW, m.sheetH], [688, 488], [1000, 700]])
        for (const gap of [1, 3, 5.3]) {
          const d = createDesign({ ...m, sheetW: w, sheetH: h });
          d.sheetSpacing = gap;
          const a = addRootPanel(d, 0, 0, 60.4, 60.4);
          d.pieces[a].quantity = 4;
          solve(d);
          const copies = pieceCopies(d), placed = placedPolys(d, copies, nest(d, copies));
          for (const p of placed) {
            const g = Math.min(...placed.filter((q) => q !== p).map((q) => gapBetween(p.polys, q.polys)));
            expect(g, `${m.id} ${w}×${h}, ${gap} mm`).toBeGreaterThanOrEqual(gap - 1e-6);
            expect(g, `${m.id} ${w}×${h}, ${gap} mm`).toBeLessThan(gap + 0.05);
          }
        }
  });

  it('pieces the file cuts mirrored lie clear of each other in the plan and in the file', () => {
    for (const m of MATERIALS.filter((x) => x.kind === 'corrugated')) {
      const d = kissL(m, 8);
      expect(pieceCopies(d).every((c) => c.mirror), m.id).toBe(true);
      d.placements = keepLayout(d, layoutOf(d));
      const copies = pieceCopies(d), placed = placedPolys(d, copies, pack(d, copies));
      for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) if (placed[i].p.sheet === placed[j].p.sheet) expect(gapBetween(placed[i].polys, placed[j].polys)).toBeGreaterThanOrEqual(d.sheetSpacing - 0.01);
      expect(closest(prepareExport(d).sheets), m.id).toBeGreaterThanOrEqual(d.sheetSpacing - 0.01);
      expect(validate(d).filter((i) => i.key === 'val.piecesOverlap')).toEqual([]);
    }
  });

  it('a layout whose mirrored pieces run into each other only in the file is reported', () => {
    const d = kissL(CORR, 2);
    const [a, b] = pieceCopies(d);
    // the second turned half round above the first: their tall ends side by side as drawn, on each other as cut
    d.placements = { [a.key]: { sheet: 0, x: 100, y: 20, rot: 0, manual: true }, [b.key]: { sheet: 0, x: 58, y: 85, rot: 180, manual: true } };
    const copies = pieceCopies(d), [p, q] = placedPolys(d, copies, pack(d, copies));
    expect(gapBetween(p.polys, q.polys)).toBeGreaterThan(0);
    expect(closest(prepareExport(d).sheets)).toBe(0);
    expect(validate(d).some((i) => i.key === 'val.piecesOverlapCut')).toBe(true);
  });

  it('a piece as large as its sheet, or a hair larger, is laid down', () => {
    for (const over of [0, 5e-9, 5e-7, 5e-4]) {
      const d = createDesign({ ...CARD, sheetW: 300, sheetH: 200 });
      addRootPanel(d, 0, 0, 290 + over, 190);
      solve(d);
      const [p] = Object.values(nest(d));
      expect(p.sheet).toBe(0);
      expect(p.x).toBeCloseTo(5, 3);
    }
  });

  it('a nested place is given up when the outline changes, though the size does not', () => {
    const d = createDesign(CARD);
    const b = addRootPanel(d, 0, 0, 120, 60);
    growPanel(d, b, 2, { height: 50, angle: 90, dir: 'up', kind: 'fold', span: [0, 40] });
    d.pieces[b].quantity = 4;
    solve(d);
    d.placements = keepLayout(d, layoutOf(d));
    const was = pieceCopies(d)[0];
    expect(pack(d)[was.key].nested).toBeDefined();
    // the same box, the flap at its other end: the contours alone say so
    const moved = { ...was, contours: was.contours.map((c) => ({ ...c, contour: { ...c.contour, segs: c.contour.segs.map((s) => ({ ...s, a: { x: was.w - s.a.x, y: s.a.y }, b: { x: was.w - s.b.x, y: s.b.y } })) } })) } as PieceCopy;
    expect(pack(d, [moved])[was.key].nested).toBeUndefined();
    // a layout saved before the outline was kept holds by the size alone
    for (const p of Object.values(d.placements)) delete p.nested!.o;
    expect(pack(d, [moved])[was.key].nested).toBeDefined();
  });

  it('a class batch nests: fewer sheets than boxes, pieces clear of each other, every name on its own piece', { timeout: 60_000 }, () => {
    const items = Array.from({ length: 4 }, (_, i) => ({ id: `s${i}`, label: `Student ${i}`, design: tray(CARD, 60, 60, 50, 1) }));
    for (const mode of ['nominal', 'compensated'] as const) {
      const r = batchExport(items, mode);
      if ('error' in r) throw new Error(r.error);
      const copies = items.flatMap((it, i) => pieceCopies(it.design).map((c) => ({ ...c, key: `${i}:${c.key}`, pieceKey: `${i}:${c.pieceKey}` })));
      expect(r.sheets.length).toBeLessThan(sheetCount(pack(createDesign(CARD), copies)));
      expect(closest(r.sheets)).toBeGreaterThanOrEqual(3 - CARD.kerf - 0.01);
      expect(cutPieces(r.sheets).flat()).toHaveLength(items.length);
    }
    // an L's middle is off it: its owner's name goes where the piece is
    const r = batchExport(Array.from({ length: 4 }, (_, i) => ({ id: `k${i}`, label: 'Noa Cohen', design: kissL(CORR, 2) })));
    if ('error' in r) throw new Error(r.error);
    expect(closest(r.sheets)).toBeGreaterThanOrEqual(3 - 0.01);
    for (const s of r.sheets) {
      const outs = new Map(cutPieces([s])[0]);
      const names = s.contours.filter((c) => c.op === 'guide');
      expect(names.length).toBeGreaterThan(0);
      for (const n of names) {
        const b = contourBBox(n.contour);
        for (const q of [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]) expect(outs.get(n.ref!.pieceKey!)!.some((o) => inside(q, o))).toBe(true);
      }
    }
  });
});
