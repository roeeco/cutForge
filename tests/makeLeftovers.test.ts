import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { kernel, type Kernel } from '../src/sculpt/kernel';
import { addShape, createWaffleDesign, groupShapes, primitiveShape } from '../src/sculpt/ops';
import { autoFacets, shapePolyhedron } from '../src/sculpt/polyhedron';
import { offsetPolyForInside, reassemble } from '../src/model/reassemble';
import { coverage, holeOnly, uncoveredOf, COVER_MIN } from '../src/make/coverage';
import { MATERIALS } from '../src/model/materials';
import { polyBounds } from '../src/model/polyhedron';
import { buildPieces } from '../src/model/pieces';
import { pieceCopies } from '../src/model/pack';
import { annotationContours, annotations, glueAreaPolys, hatchPolygon } from '../src/export/annotate';
import { registerFont } from '../src/text/registerFont';
import { FONTS } from '../src/text/fonts';
import { toWorld } from '../src/model/frame';
import { panelEdges } from '../src/model/edges';
import { tOf } from '../src/model/materials';
import type { Design, Shape3 } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CORR4 = MATERIALS.find((m) => m.id === 'corr-4')!;
const CARD = MATERIALS.find((m) => m.kind === 'card')!;

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
  for (const f of FONTS) {
    const h = readFileSync(`public/fonts/${f.file}-hebrew-400-normal.woff`);
    const l = readFileSync(`public/fonts/${f.file}-latin-400-normal.woff`);
    registerFont(f.id, h.buffer.slice(h.byteOffset, h.byteOffset + h.byteLength), l.buffer.slice(l.byteOffset, l.byteOffset + l.byteLength));
  }
});

type S = Omit<Shape3, 'id' | 'name'>;
const P = (kind: Parameters<typeof primitiveShape>[0], w: number, h: number, d: number, at: [number, number, number] = [0, 0, 0], extra: Partial<S> = {}): S => ({
  ...primitiveShape(kind, { x: at[0], z: at[2], y: at[1], w, d }, h),
  ...extra,
});

function outerBounds(d: Design) {
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    const t = tOf(d, id);
    for (const e of panelEdges(p)) {
      for (const z of [0, t * p.frame.side]) {
        const w = toWorld(p.frame, e.a.x, e.a.y, z);
        for (let i = 0; i < 3; i++) {
          min[i] = Math.min(min[i], w[i]);
          max[i] = Math.max(max[i], w[i]);
        }
      }
    }
  }
  return { size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as [number, number, number] };
}

describe('Small shapes / Make leftovers', () => {
  it('E2 follow-up: torus inner-ring walls are built as boards on ply-3 and corr-4 (>= 99% coverage)', () => {
    for (const mat of [PLY, CORR4]) {
      const d = createWaffleDesign(mat);
      d.id = `torus-${mat.id}`;
      addShape(d, P('torus', 120, 20, 120));
      const poly = shapePolyhedron(k, d.sculpt!, (s) => autoFacets(s, 'boards', mat) ?? 8);
      reassemble(d, poly, { as: 'boards' });
      const c = coverage(d, poly, d.make ?? {});
      expect(c.pct).toBeGreaterThanOrEqual(COVER_MIN);
      expect(uncoveredOf(poly, c)).toBeNull();
    }

    // Real hole walls stay skipped
    const d = createWaffleDesign(PLY);
    const ids = [addShape(d, P('box', 120, 70, 80)), addShape(d, P('cylinder', 30, 70, 30, [0, 0, 0], { hole: true }))];
    groupShapes(d, ids);
    const poly = shapePolyhedron(k, d.sculpt!, 8);
    reassemble(d, poly, { as: 'boards' });
    expect(Object.keys(poly.faces).filter(holeOnly).length).toBeGreaterThan(0);
    expect(coverage(d, poly, d.make ?? {}).faces.some((f) => holeOnly(f.key))).toBe(false);
  }, 15_000);

  it('Leftover 127: sizeAs "inside" offsets Make-from-boards outward for closed and open-top boxes', () => {
    // Closed 100 x 60 (H) x 80 box on ply-3 -> outer 106 x 66 x 86
    const dClosed = createWaffleDesign(PLY);
    dClosed.sizeAs = 'inside';
    addShape(dClosed, P('box', 100, 60, 80));
    const polyClosed = shapePolyhedron(k, dClosed.sculpt!, 8);
    const resClosed = reassemble(dClosed, polyClosed, { as: 'boards' });
    expect(resClosed.issues.filter((i) => i.kind !== 'poly')).toEqual([]);
    const bClosed = outerBounds(dClosed);
    expect(bClosed.size[0]).toBeCloseTo(106, 1);
    expect(bClosed.size[1]).toBeCloseTo(66, 1);
    expect(bClosed.size[2]).toBeCloseTo(86, 1);
    const offClosed = offsetPolyForInside(polyClosed, PLY.thickness);
    expect(coverage(dClosed, offClosed, dClosed.make ?? {}).pct).toBeGreaterThanOrEqual(COVER_MIN);

    // Open-top 100 x 60 x 80 box -> outer 106 x 63 x 86
    const dOpen = createWaffleDesign(PLY);
    dOpen.sizeAs = 'inside';
    addShape(dOpen, P('box', 100, 60, 80));
    const polyOpen = shapePolyhedron(k, dOpen.sculpt!, 8);
    const topKey = Object.keys(polyOpen.faces).find((f) => f.endsWith(':top'))!;
    reassemble(dOpen, polyOpen, { as: 'boards', open: [topKey] });
    const bOpen = outerBounds(dOpen);
    expect(bOpen.size[0]).toBeCloseTo(106, 1);
    expect(bOpen.size[1]).toBeCloseTo(63, 1);
    expect(bOpen.size[2]).toBeCloseTo(86, 1);
    const offOpen = offsetPolyForInside(polyOpen, PLY.thickness, new Set([topKey]));
    expect(polyBounds(offOpen).max[1] - polyBounds(offOpen).min[1]).toBeCloseTo(63, 1);
    expect(coverage(dOpen, offOpen, { open: [topKey] }).pct).toBeGreaterThanOrEqual(COVER_MIN);
  });

  it('Leftover 131 + §10: glueAreaPolys hatches guide layer and engraveSeams puts seam numbers on engrave', () => {
    const dCard = createWaffleDesign(CARD);
    addShape(dCard, P('box', 60, 60, 60));
    const poly = shapePolyhedron(k, dCard.sculpt!, 8);
    reassemble(dCard, poly, { as: 'fold' });
    buildPieces(dCard);
    const copy = pieceCopies(dCard)[0];
    const gluePolys = glueAreaPolys(dCard, copy);
    expect(gluePolys.length).toBeGreaterThan(0);

    const hatched = hatchPolygon(gluePolys[0], 3);
    expect(hatched.length).toBeGreaterThan(0);

    const list = annotations(dCard, copy, (id) => id);
    const defContours = annotationContours(list);
    expect(defContours.some((c) => c.op === 'engrave')).toBe(false);

    const optContours = annotationContours(list, { gluePolys, engraveSeams: true });
    expect(optContours.some((c) => c.op === 'engrave')).toBe(true);
    expect(optContours.filter((c) => c.op === 'guide' && !c.contour.closed).length).toBeGreaterThan(0);
  });
});
