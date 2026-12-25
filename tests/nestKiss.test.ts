// A piece with kiss-scored bends is cut mirrored in its box (milestone 66), while the cut plan draws it as designed: a
// design nested by true shape must keep its pieces apart both ways.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addPolygonPanel, createDesign, growPanel, setConnection, solve } from '../src/model/ops';
import { nestHolds, pack, pieceCopies, placementXform, sheetCount } from '../src/model/pack';
import { nest } from '../src/model/nest';
import { validate } from '../src/model/validate';
import { canFix, fixIssue } from '../src/easy/fix';
import { issueWhere } from '../src/easy/fixPreview';
import { prepareExport } from '../src/export/prepare';
import { applyX, flattenContour, segDistPoint } from '../src/geom/vec';
import type { Design, P2 } from '../src/model/types';

const L = [[0, 0], [200, 0], [200, 50], [50, 50], [50, 160], [0, 160]].map(([x, y]) => ({ x, y }));

/** Seven L-shaped boards, each with a wall on a rounded bend. */
function design(pattern: 'kiss' | 'perf'): Design {
  // the sheet the counts below were measured on (688 × 488 is the default since 24 December 2026)
  const d = createDesign({ ...MATERIALS[1], sheetW: 600, sheetH: 400 });
  const b = addPolygonPanel(d, 0, 0, L)!;
  growPanel(d, b, 'e0', { height: 40, angle: 90, dir: 'up', kind: 'fold' });
  const c = Object.values(d.connections)[0];
  setConnection(d, c.id, { radius: 12, bend: { pattern } });
  d.pieces[b].quantity = 7;
  solve(d);
  return d;
}

type Shape = { key: string; sheet: string; poly: P2[] };

/** The outer outlines in the cut file. */
const inFile = (d: Design): Shape[] =>
  prepareExport(d).sheets.flatMap((s) => s.contours.filter((c) => c.role === 'outer').map((c) => ({ key: c.ref!.pieceKey!, sheet: `${s.mat ?? ''}#${s.index}`, poly: flattenContour(c.contour, 0.1) })));

/** The outer outlines the cut plan draws. */
const onPlan = (d: Design): Shape[] => {
  const copies = pieceCopies(d), pl = pack(d, copies);
  return copies.flatMap((c) => {
    const p = pl[c.key], xf = placementXform(p, c.h, c.w);
    return c.contours.filter((t) => t.role === 'outer').map((t) => ({ key: c.key, sheet: `${p.mat ?? ''}#${p.sheet}`, poly: flattenContour(t.contour, 0.1).map((q) => applyX(xf, q)) }));
  });
};

const inside = (q: P2, poly: P2[]) => {
  let n = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) n = !n;
  }
  return n;
};
const crosses = (a: P2, b: P2, c: P2, e: P2) => {
  const side = (o: P2, p: P2, q: P2) => Math.sign((p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x));
  return side(c, e, a) * side(c, e, b) < 0 && side(a, b, c) * side(a, b, e) < 0;
};
function gap(A: P2[], B: P2[]): number {
  if (inside(A[0], B) || inside(B[0], A)) return 0;
  let g = Infinity;
  for (let i = 0; i < A.length; i++)
    for (let j = 0; j < B.length; j++) {
      const [a, b, c, e] = [A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length]];
      if (crosses(a, b, c, e)) return 0;
      g = Math.min(g, segDistPoint(a, c, e), segDistPoint(b, c, e), segDistPoint(c, a, b), segDistPoint(e, a, b));
    }
  return g;
}
/** Pairs of pieces on one sheet that are closer than the design's spacing. */
function tooClose(d: Design, shapes: Shape[]): string[] {
  const out: string[] = [];
  shapes.forEach((a, i) =>
    shapes.slice(i + 1).forEach((b) => {
      if (a.sheet !== b.sheet || a.key === b.key) return;
      const g = gap(a.poly, b.poly);
      if (g < d.sheetSpacing - 0.01) out.push(`${a.key} / ${b.key}: ${g.toFixed(2)}`);
    }),
  );
  return out;
}

describe('nesting pieces with kiss-scored bends', { timeout: 60_000 }, () => {
  it('keeps the spacing in the cut file and on the cut plan', () => {
    const d = design('kiss');
    expect(pieceCopies(d)).toHaveLength(7);
    d.placements = nest(d);
    // and still saves board: the boxes alone take four sheets
    expect(sheetCount(pack({ ...d, placements: {} }))).toBe(4);
    expect(sheetCount(d.placements)).toBe(2);
    expect(inFile(d)).toHaveLength(7);
    expect(tooClose(d, inFile(d))).toEqual([]);
    expect(tooClose(d, onPlan(d))).toEqual([]);
    expect(validate(d).filter((i) => i.key.startsWith('val.piecesOverlap') || i.key === 'val.offSheet')).toEqual([]);
  });

  it('nests round a kiss-scored piece the student moved, both ways', () => {
    const d = design('kiss');
    const key = pieceCopies(d)[0].key;
    d.placements = { [key]: { sheet: 0, x: 60.3, y: 40.7, rot: 0, manual: true } };
    d.placements = nest(d);
    expect(d.placements[key]).toEqual({ sheet: 0, x: 60.3, y: 40.7, rot: 0, manual: true });
    expect(tooClose(d, inFile(d))).toEqual([]);
    expect(tooClose(d, onPlan(d))).toEqual([]);
  });

  it('pieces moved by hand that clash only in the cut file are said to, and Fix parts them', () => {
    const d = design('kiss');
    const [k0, k1] = pieceCopies(d).map((c) => c.key);
    d.pieces[pieceCopies(d)[0].pieceKey].quantity = 2;
    // the second one, turned, nested in the first one's corner as drawn: mirrored, their arms cross
    const at = (x: number) => ({ [k0]: { sheet: 0, x: 6, y: 190, rot: 0 as const, manual: true }, [k1]: { sheet: 0, x, y: 190, rot: 180 as const, manual: true } });
    d.placements = at(64.5);
    expect(tooClose(d, onPlan(d))).toEqual([]);
    expect(tooClose(d, inFile(d))).toHaveLength(1);
    const found = validate(d).filter((i) => i.key.startsWith('val.piecesOverlap'));
    expect(found.map((i) => i.key)).toEqual(['val.piecesOverlapCut']);
    expect(canFix(found[0])).toBe(true);
    expect(issueWhere(found[0])).toBe('sheet');
    // the same two without kiss scores are cut as drawn: nothing to say
    const plain = design('perf');
    const keys = pieceCopies(plain).map((c) => c.key);
    plain.pieces[pieceCopies(plain)[0].pieceKey].quantity = 2;
    plain.placements = { [keys[0]]: d.placements[k0], [keys[1]]: d.placements[k1] };
    expect(validate(plain).filter((i) => i.key.startsWith('val.piecesOverlap'))).toEqual([]);
    // drawn over each other too: said once, as before
    d.placements = at(20);
    expect(validate(d).filter((i) => i.key.startsWith('val.piecesOverlap')).map((i) => i.key)).toEqual(['val.piecesOverlap']);
    d.placements = at(64.5);
    expect(fixIssue(d, found[0])).toBe(true);
    expect(tooClose(d, inFile(d))).toEqual([]);
  });

  it('a layout nested before the bends were kiss-scored (or saved before this was kept) is not used for them', () => {
    const d = design('kiss');
    d.placements = nest(d);
    // as saved by an earlier version: nested by the drawn shape, with the size alone
    const plain = design('perf');
    const ids = pieceCopies(plain).map((c) => c.key), keys = pieceCopies(d).map((c) => c.key);
    const old = nest(plain);
    const { w, h } = pieceCopies(d)[0];
    d.placements = Object.fromEntries(keys.map((k, i) => [k, { ...old[ids[i]], nested: { w, h } }]));
    expect(tooClose(d, inFile(d))).toEqual([]);
    expect(tooClose(d, onPlan(d))).toEqual([]);
  });

  it('a layout nested with kiss-scored bends still holds once they are not: it was clear both ways up', () => {
    const d = design('kiss');
    d.placements = nest(d);
    for (const c of pieceCopies(d)) expect(nestHolds({ ...d.placements[c.key], manual: true }, c)).toBe(true);
    const plain = design('perf');
    const old = Object.values(d.placements);
    plain.placements = Object.fromEntries(pieceCopies(plain).map((c, i) => [c.key, { ...old[i], manual: true }]));
    expect(tooClose(plain, inFile(plain))).toEqual([]);
  });

  it('a piece without kiss scores is nested as before: by its drawn shape alone', () => {
    const d = design('perf');
    expect(pieceCopies(d).some((c) => c.mirror)).toBe(false);
    const pl = nest(d);
    d.placements = pl;
    expect(tooClose(d, inFile(d))).toEqual([]);
  });
});
