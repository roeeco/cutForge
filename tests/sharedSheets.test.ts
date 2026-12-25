// OPTIMISE_PLAN.md O0: 688 × 488 sheets, and several designs on shared sheets by their true shape.
import { ARC_TOL } from '../src/geom/fillet';
import { describe, expect, it } from 'vitest';
import { batchExport } from '../src/export/batch';
import { projectBatches } from '../src/export/project';
import type { TaggedContour } from '../src/geom/types';
import { flattenContour, pointInPolygon, segDistPoint } from '../src/geom/vec';
import { ALL_PROFILES } from '../src/model/boards';
import { MATERIALS } from '../src/model/materials';
import { nest } from '../src/model/nest';
import { addPolygonPanel, addRootPanel, addTray, createDesign, growPanel, setConnection, solve } from '../src/model/ops';
import { pack, pieceCopies, sheetCount, type PieceCopy } from '../src/model/pack';
import type { Design, MaterialProfile, P2 } from '../src/model/types';
import { defaults, generate, templateById } from '../src/templates/registry';
import { makes } from '../src/templates/types';
import { CUSTOM_MATERIALS, customPackages } from './customPackages';
import { loadFonts } from './fuzz/gen';

loadFonts();

const [CARD, CORR16] = MATERIALS;

function tray(m: MaterialProfile, w: number, h: number, wall: number): Design {
  const d = createDesign(m);
  addTray(d, addRootPanel(d, 0, 0, w, h), wall);
  solve(d);
  return d;
}

/** An L of board with a wall bent up off one leg: its right angle is on one side only, so mirrored it is another shape. */
function kissedL(): Design {
  const d = createDesign(CORR16);
  const id = addPolygonPanel(d, 0, 0, [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 160 }, { x: 0, y: 160 }])!;
  const g = growPanel(d, id, 'e0', { height: 40, angle: 90, dir: 'up', kind: 'fold' })!;
  setConnection(d, g.connectionId, { radius: 12, bend: { pattern: 'kiss' } });
  solve(d);
  return d;
}

/** Presets, as a second check: packages of the app's own beside the ones made from blank. */
const mixed = (m: MaterialProfile, ids: string[]) => ids.map((id) => templateById(id)!).filter((t) => makes(t, m)).map((t) => generate(t, m, defaults(t)));
const MIX = ['box', 'carton', 'organiser', 'drawer', 'mailer', 'magazineFile', 'insert', 'gridInsert', 'ringBox', 'folderBox', 'stand', 'sleeve', 'envelope', 'cardHolder'];

const items = (ds: Design[]) => ds.map((design, i) => ({ design, id: `s${i}`, label: i % 2 ? 'Dan' : 'נועה כהן' }));
function sheetsOf(ds: Design[]) {
  const r = batchExport(items(ds));
  if ('error' in r) throw new Error(r.error);
  return r.sheets;
}
/** The sheets the bounding-box packer takes, as the downloads did before. */
function boxSheets(ds: Design[]): number {
  const s = createDesign(ds[0].material);
  const copies = ds.flatMap((d, i) => pieceCopies(d).map((c): PieceCopy => ({ ...c, mat: s.material.id, key: `${i}:${c.key}`, pieceKey: `${i}:${c.pieceKey}` })));
  return sheetCount(pack(s, copies));
}
const flat = (t: TaggedContour) => flattenContour(t.contour, 0.1);
const segGap = (a: P2, b: P2, c: P2, e: P2) => Math.min(segDistPoint(a, c, e), segDistPoint(b, c, e), segDistPoint(c, a, b), segDistPoint(e, a, b));

const span = (pts: P2[], k: 'x' | 'y') => [Math.min(...pts.map((q) => q[k])), Math.max(...pts.map((q) => q[k]))];
/** Boxes further apart than the gap: nothing more to measure. */
const far = (a: P2[], b: P2[], gap: number) => (['x', 'y'] as const).some((k) => span(a, k)[0] > span(b, k)[1] + gap || span(b, k)[0] > span(a, k)[1] + gap);

/** Pieces apart and inside the margin, and every name wholly on its own piece's board. */
function checkSheets(ds: Design[], name: string) {
  const { sheetMargin: m, sheetSpacing: gap } = ds[0];
  let names = 0;
  for (const s of sheetsOf(ds)) {
    const outers = s.contours.filter((c) => c.role === 'outer').map((c) => ({ key: c.ref!.pieceKey!, pts: flat(c) }));
    for (const { pts } of outers)
      for (const q of pts) {
        expect(Math.min(q.x - m, q.y - m, s.w - m - q.x, s.h - m - q.y), name).toBeGreaterThanOrEqual(-ARC_TOL); // (a round corner is cut as a true arc, laid out in chords)
      }
    for (let i = 0; i < outers.length; i++)
      for (let j = i + 1; j < outers.length; j++) {
        const [A, B] = [outers[i], outers[j]];
        if (A.key === B.key || far(A.pts, B.pts, gap)) continue;
        expect(pointInPolygon(A.pts[0], B.pts) || pointInPolygon(B.pts[0], A.pts), `${name}: ${A.key} in ${B.key}`).toBe(false);
        let g = Infinity;
        for (let a = 0; a < A.pts.length; a++) for (let b = 0; b < B.pts.length; b++) g = Math.min(g, segGap(A.pts[a], A.pts[(a + 1) % A.pts.length], B.pts[b], B.pts[(b + 1) % B.pts.length]));
        expect(g, `${name}: ${A.key} / ${B.key}`).toBeGreaterThanOrEqual(gap - 0.11);
      }
    for (const g of s.contours.filter((c) => c.op === 'guide')) {
      const own = outers.filter((o) => o.key === g.ref!.pieceKey);
      const holes = s.contours.filter((c) => c.role === 'hole' && c.op === 'cut' && c.ref?.pieceKey === g.ref!.pieceKey).map(flat);
      for (const q of flat(g)) {
        expect(own.some((o) => pointInPolygon(q, o.pts)), `${name}: a name off its board`).toBe(true);
        expect(holes.some((h) => pointInPolygon(q, h)), `${name}: a name in a hole`).toBe(false);
      }
      names++;
    }
  }
  expect(names, name).toBeGreaterThan(0);
}

describe('the laser’s sheet (owner, 24 December 2026)', () => {
  it('card and corrugated of every grade start on 688 × 488, plywood on the school’s 600 × 400', () => {
    for (const m of ALL_PROFILES) expect([m.sheetW, m.sheetH], m.id).toEqual(m.kind === 'plywood' ? [600, 400] : [688, 488]);
  });
});

describe('several designs on shared sheets', () => {
  it('twelve tall crosses take three sheets, not the six their boxes take', () => {
    const ds = Array.from({ length: 12 }, () => tray(CORR16, 73.2, 73.2, 101.6));
    expect(boxSheets(ds)).toBe(6);
    expect(sheetsOf(ds)).toHaveLength(3);
  });

  for (const m of CUSTOM_MATERIALS)
    it(`packages made from blank, a class of them on ${m.id}: never more sheets than before, apart and inside the margin, each name on its board`, { timeout: 60_000 }, () => {
      const packs = customPackages(m), all = packs.map((p) => p.design);
      const kinds = new Set(packs.map((p) => p.kind)).size, n = all.length / kinds;
      // every kind once, each at another size
      const ds = Array.from({ length: kinds }, (_, i) => all[i * n + (i % n)]);
      expect(sheetsOf(ds).length).toBeLessThanOrEqual(boxSheets(ds));
      checkSheets(ds, m.id);
    });

  it('presets of many kinds: never more sheets than before, apart and inside the margin, each name on its board', { timeout: 60_000 }, () => {
    for (const m of [CARD, CORR16]) {
      const ds = mixed(m, MIX);
      expect(ds.length, m.id).toBeGreaterThan(5);
      expect(sheetsOf(ds).length, m.id).toBeLessThanOrEqual(boxSheets(ds));
      checkSheets(ds, m.id);
    }
  });

  it('a kiss-scored piece is fitted clear both ways up, so it never lies on its neighbour', { timeout: 60_000 }, () => {
    const ds = Array.from({ length: 7 }, () => kissedL());
    const s = createDesign({ ...CORR16, sheetW: 600, sheetH: 400 });
    const copies = ds.flatMap((d, i) => pieceCopies(d).map((c): PieceCopy => ({ ...c, key: `${i}:${c.key}`, pieceKey: `${i}:${c.pieceKey}` })));
    // they do fit into each other here: the test would say nothing of a layout by boxes
    expect(sheetCount(nest(s, copies))).toBeLessThan(sheetCount(pack(s, copies)));
    checkSheets(ds, 'kissed L');
  });

  it('the project download shares sheets the same way', () => {
    const ds = Array.from({ length: 12 }, () => tray(CORR16, 73.2, 73.2, 101.6));
    const [b] = projectBatches(ds);
    expect('error' in b.result ? 0 : b.result.sheets.length).toBe(3);
  });
});
