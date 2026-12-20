import { describe, expect, it } from 'vitest';
import { createDesign } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { TEMPLATES } from '../src/templates/registry';
import { prepareExport } from '../src/export/prepare';
import { sheetToSvg, sheetsToSvg } from '../src/export/svg';
import { sheetsToDxf } from '../src/export/dxf';
import { pieceCopies } from '../src/model/pack';
import { dist } from '../src/geom/vec';
import type { Contour } from '../src/geom/types';
import type { P2 } from '../src/model/types';

type SegL = { a: P2; b: P2 };

function buildTemplate(id: string, matId: string, overrides: Record<string, string | number> = {}) {
  const m = MATERIALS.find((x) => x.id === matId)!;
  const tpl = TEMPLATES.find((x) => x.id === id)!;
  const d = createDesign(m);
  const params = { ...Object.fromEntries(tpl.params.map((p) => [p.key, p.default])), ...overrides };
  tpl.generate(d, params, () => {});
  return d;
}

function segOverlap(A: SegL, B: SegL): number {
  const dx = A.b.x - A.a.x, dy = A.b.y - A.a.y;
  const lA = Math.hypot(dx, dy);
  if (lA < 1e-6) return 0;
  const ux = dx / lA, uy = dy / lA;
  const dbx = B.b.x - B.a.x, dby = B.b.y - B.a.y;
  const lB = Math.hypot(dbx, dby);
  if (lB < 1e-6) return 0;
  if (Math.abs((dbx / lB) * uy - (dby / lB) * ux) > 1e-4) return 0;
  const off = Math.abs((B.a.x - A.a.x) * -uy + (B.a.y - A.a.y) * ux);
  if (off > 1e-3) return 0;
  const t0 = (B.a.x - A.a.x) * ux + (B.a.y - A.a.y) * uy;
  const t1 = (B.b.x - A.a.x) * ux + (B.b.y - A.a.y) * uy;
  const lo = Math.max(0, Math.min(t0, t1));
  const hi = Math.min(lA, Math.max(t0, t1));
  return hi - lo > 1e-3 ? hi - lo : 0;
}

function collinearOverlap(segs: SegL[]): number {
  let dup = 0;
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      dup += segOverlap(segs[i], segs[j]);
    }
  }
  return dup;
}

/** Parse DXF R12 LINE entities on the SCORE layer. */
function parseDxfScoreLines(dxf: string): SegL[] {
  const lines = dxf.split(/\r?\n/);
  const out: SegL[] = [];
  let inEntities = false;
  let i = 0;
  while (i + 1 < lines.length) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    i += 2;
    if (code === '2' && val === 'ENTITIES') { inEntities = true; continue; }
    if (inEntities && code === '0' && val === 'ENDSEC') break;
    if (!inEntities || code !== '0' || val !== 'LINE') continue;
    let layer = '';
    let x1 = NaN, y1 = NaN, x2 = NaN, y2 = NaN;
    while (i + 1 < lines.length) {
      const c = lines[i].trim();
      const v = lines[i + 1].trim();
      if (c === '0') break;
      i += 2;
      if (c === '8') layer = v;
      else if (c === '10') x1 = Number(v);
      else if (c === '20') y1 = Number(v);
      else if (c === '11') x2 = Number(v);
      else if (c === '21') y2 = Number(v);
    }
    if (layer === 'SCORE' && Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x2) && Number.isFinite(y2)) {
      out.push({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });
    }
  }
  return out;
}

/** Maximum gap between consecutive raw segments (including last-to-first) before SVG closure can hide breaks. */
function maxRawContourGap(c: Contour): number {
  const n = c.segs.length;
  if (!n) return 0;
  let maxGap = 0;
  const limit = c.closed ? n : n - 1;
  for (let i = 0; i < limit; i++) {
    const cur = c.segs[i];
    const nxt = c.segs[(i + 1) % n];
    const g = dist(cur.b, nxt.a);
    if (g > maxGap) maxGap = g;
  }
  return maxGap;
}

/** Maximum collinear overlap between any continuous score line and any outer cut line on a piece. */
function maxScoreOnOuterCut(d: ReturnType<typeof createDesign>): number {
  let worst = 0;
  for (const c of pieceCopies(d)) {
    const cutSegs = c.contours
      .filter((k) => k.role === 'outer')
      .flatMap((k) => k.contour.segs.filter((s): s is Extract<typeof s, { k: 'L' }> => s.k === 'L'));
    const scoreSegs = c.contours
      .filter((k) => k.op === 'score' && !k.contour.closed)
      .flatMap((k) => k.contour.segs.filter((s): s is Extract<typeof s, { k: 'L' }> => s.k === 'L'));
    for (const sc of scoreSegs) {
      for (const cu of cutSegs) {
        const ov = segOverlap(sc, cu);
        if (ov > worst) worst = ov;
      }
    }
  }
  return worst;
}

/** Measure total collinear overlapping length among single-line score contours on each piece. */
function duplicateScoreLength(d: ReturnType<typeof createDesign>): number {
  let dup = 0;
  for (const c of pieceCopies(d)) {
    const segs = c.contours
      .filter((k) => k.op === 'score' && !k.contour.closed && k.contour.segs.length === 1 && k.contour.segs[0].k === 'L')
      .map((k) => k.contour.segs[0] as { k: 'L'; a: P2; b: P2 });
    dup += collinearOverlap(segs);
  }
  return dup;
}

const DEFAULT_CASES: [string, string][] = [
  ['carton', 'card-0.5'],
  ['carton', 'corr-1.6'],
  ['sleeve', 'card-0.5'],
  ['box', 'card-0.5'],
  ['box', 'ply-3'],
  ['tray', 'corr-4'],
  ['mailer', 'card-0.5'],
  ['mailer', 'corr-1.6'],
  ['pillow', 'card-0.5'],
  ['ringBox', 'card-0.5'],
  ['folderBox', 'card-0.5'],
  ['envelope', 'card-0.5'],
];

describe('dieline joins (§8)', () => {
  it('carton has zero duplicate score length and no exposed shoulder scores on card-0.5 and corr-1.6', () => {
    for (const matId of ['card-0.5', 'corr-1.6']) {
      const d = buildTemplate('carton', matId);
      expect(duplicateScoreLength(d)).toBeCloseTo(0, 6);
      expect(maxScoreOnOuterCut(d)).toBeLessThanOrEqual(0.02);
      const prep = prepareExport(d, 'compensated');
      expect(prep.errors).toEqual([]);
    }
  });

  it('pillow, folderBox, and envelope pass compensated kerf export on card-0.5', () => {
    for (const id of ['pillow', 'folderBox', 'envelope']) {
      const d = buildTemplate(id, 'card-0.5');
      expect(duplicateScoreLength(d)).toBeCloseTo(0, 6);
      const prep = prepareExport(d, 'compensated');
      expect(prep.errors, `${id} errors`).toEqual([]);
    }
  });

  it('all 12 §8 template/material defaults have continuous raw outer contours, zero duplicate scores, no exposed cut-edge scores, and zero compensated errors', () => {
    for (const [id, matId] of DEFAULT_CASES) {
      const d = buildTemplate(id, matId);
      for (const copy of pieceCopies(d)) {
        for (const k of copy.contours.filter((x) => x.role === 'outer')) {
          expect(maxRawContourGap(k.contour), `${id}/${matId} raw gap`).toBeLessThanOrEqual(0.001);
        }
      }
      expect(duplicateScoreLength(d), `${id}/${matId} dup`).toBeCloseTo(0, 6);
      expect(maxScoreOnOuterCut(d), `${id}/${matId} score-on-cut`).toBeLessThanOrEqual(0.02);
      const prep = prepareExport(d, 'compensated');
      expect(prep.errors, `${id}/${matId} errors`).toEqual([]);
      for (const sheet of prep.sheets) {
        for (const k of sheet.contours.filter((x) => x.role === 'outer')) {
          expect(maxRawContourGap(k.contour), `${id}/${matId} prepared raw gap`).toBeLessThanOrEqual(0.001);
        }
      }
    }
  });

  it('carton has zero duplicate scores in serialized SVG and parsed DXF SCORE LINE entities, including quantity 2 and rotated packing', () => {
    for (const matId of ['card-0.5', 'corr-1.6']) {
      const d = buildTemplate('carton', matId);
      d.allowRotate = true;
      for (const k of Object.keys(d.pieces)) d.pieces[k].quantity = 2;
      expect(duplicateScoreLength(d)).toBeCloseTo(0, 6);
      const prep = prepareExport(d, 'compensated');
      expect(prep.errors).toEqual([]);
      const svg = prep.sheets.length === 1 ? sheetToSvg(prep.sheets[0]) : sheetsToSvg(prep.sheets);
      const dxf = sheetsToDxf(prep.sheets);
      const scoreBlocks = [...svg.matchAll(/<g id="SCORE[^"]*"[^>]*>([\s\S]*?)<\/g>/g)];
      expect(scoreBlocks.length).toBeGreaterThan(0);
      const scorePaths = scoreBlocks.flatMap((blk) =>
        [...blk[1].matchAll(/d="M\s*([-\d.]+)\s+([-\d.]+)\s+L\s*([-\d.]+)\s+([-\d.]+)"/g)].map((m) => ({
          a: { x: Number(m[1]), y: Number(m[2]) },
          b: { x: Number(m[3]), y: Number(m[4]) },
        })),
      );
      expect(scorePaths.length).toBeGreaterThan(0);
      expect(collinearOverlap(scorePaths)).toBeCloseTo(0, 3);

      const dxfLines = parseDxfScoreLines(dxf);
      expect(dxfLines.length).toBe(scorePaths.length);
      expect(collinearOverlap(dxfLines)).toBeCloseTo(0, 3);
      expect(dxf).not.toContain('NaN');
    }
  });

  it('carton end variants (tuck, open, reverseTuck, seal, rsc / snap, crash, open, seal) and non-default sizes stay clean', () => {
    const combos: Record<string, string | number>[] = [
      { top: 'tuck', bottom: 'snap', width: 110, depth: 65, height: 130 },
      { top: 'open', bottom: 'open', width: 90, depth: 50, height: 120 },
      { top: 'reverseTuck', bottom: 'crash', width: 100, depth: 60, height: 110 },
      { top: 'seal', bottom: 'seal', width: 120, depth: 70, height: 95 },
      { top: 'rsc', bottom: 'rsc', width: 110, depth: 65, height: 130 },
    ];
    for (const matId of ['card-0.5', 'corr-1.6']) {
      for (const opts of combos) {
        const label = `${matId} top=${opts.top} bottom=${opts.bottom}`;
        const d = buildTemplate('carton', matId, opts);
        expect(duplicateScoreLength(d), `${label} dup`).toBeCloseTo(0, 6);
        expect(maxScoreOnOuterCut(d), `${label} score-on-cut`).toBeLessThanOrEqual(0.02);
        const prep = prepareExport(d, 'compensated');
        expect(prep.errors, `${label} comp`).toEqual([]);
      }
    }
  });

  it('§8.4 corner fixtures preserve pillow bridge and box/tray/mailer thickness-staggered scores', () => {
    // Pillow pack on card-0.5: short red bridge segment between arc scores stays intact after compensated export
    const pillow = buildTemplate('pillow', 'card-0.5');
    const pillowPrep = prepareExport(pillow, 'compensated');
    expect(pillowPrep.errors).toEqual([]);
    const pillowOuter = pillowPrep.sheets[0].contours.find((k) => k.role === 'outer')!;
    expect(maxRawContourGap(pillowOuter.contour)).toBeLessThanOrEqual(0.001);
    const shortBridges = pillowOuter.contour.segs.filter((s) => s.k === 'L' && dist(s.a, s.b) > 0.2 && dist(s.a, s.b) < 2.0);
    expect(shortBridges.length).toBeGreaterThanOrEqual(2);

    // Box (card-0.5), tray (corr-4), mailer (card-0.5 & corr-1.6): distinct staggered scores, closed perimeters
    for (const [id, matId] of [['box', 'card-0.5'], ['tray', 'corr-4'], ['mailer', 'card-0.5'], ['mailer', 'corr-1.6']] as const) {
      const d = buildTemplate(id, matId);
      expect(duplicateScoreLength(d), `${id}/${matId} dup`).toBeCloseTo(0, 6);
      const copies = pieceCopies(d);
      for (const copy of copies) {
        const scores = copy.contours.filter((k) => k.op === 'score' && !k.contour.closed);
        expect(scores.length, `${id}/${matId} scores`).toBeGreaterThan(0);
        for (const k of copy.contours.filter((x) => x.role === 'outer')) {
          expect(maxRawContourGap(k.contour), `${id}/${matId} gap`).toBeLessThanOrEqual(0.001);
        }
      }
    }
  });
});
