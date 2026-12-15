import { describe, expect, it } from 'vitest';
import {
  addDetail,
  addRootPanel,
  createDesign,
  growPanel,
  setPanelCellGrid,
  setPointRound,
  solve,
  updatePanelCellGrid,
} from '../src/model/ops';
import { CELL_SHAPES, defaultCellGrid, panelCellGrid } from '../src/model/cellGrid';
import { buildPieces } from '../src/model/pieces';
import { panelShape } from '../src/views/three-geom';
import { prepareExport } from '../src/export/prepare';
import { sheetToSvg } from '../src/export/svg';
import { sheetsToDxf } from '../src/export/dxf';
import { validate } from '../src/model/validate';
import { parseProject, serializeProject } from '../src/model/serialize';
import { checkDesign } from '../src/model/check';
import { flattenContour, pointInPolygon, polygonArea } from '../src/geom/vec';
import { ownOutline } from '../src/model/outline';
import { panelNotches } from '../src/model/geometry';
import { segDir, segInward } from '../src/model/edges';

function makeRectDesign(w = 100, h = 80) {
  const d = createDesign();
  const id = addRootPanel(d, 0, 0, w, h);
  solve(d);
  return { d, id };
}

describe('cellular grids', () => {
  it.each(CELL_SHAPES)('generates valid cells for shape %s and keeps the border intact', (shape) => {
    const { d, id } = makeRectDesign(100, 80);
    const border = 8;
    setPanelCellGrid(d, id, {
      ...defaultCellGrid(d, id),
      shape,
      size: 12,
      web: 3,
      border,
      clip: 'free',
      ...(shape === 'polygon' ? { sides: 5 } : {}),
      ...(shape === 'voronoi' ? { irregularity: 0.6, seed: 42 } : {}),
    });
    const res = panelCellGrid(d, d.panels[id]);
    expect(res.emptyFrame).toBe(false);
    expect(res.tooDense).toBe(false);
    expect(res.count).toBeGreaterThan(4);
    for (const poly of res.polys) {
      expect(poly.length).toBeGreaterThanOrEqual(3);
      for (const pt of poly) {
        expect(pt.x).toBeGreaterThanOrEqual(border - 0.05);
        expect(pt.x).toBeLessThanOrEqual(100 - border + 0.05);
        expect(pt.y).toBeGreaterThanOrEqual(border - 0.05);
        expect(pt.y).toBeLessThanOrEqual(80 - border + 0.05);
      }
    }
  });

  it('produces deterministic voronoi cells for the same seed and changes with seed/irregularity', () => {
    const { d, id } = makeRectDesign(100, 80);
    setPanelCellGrid(d, id, {
      op: 'cut',
      shape: 'voronoi',
      size: 14,
      web: 3,
      border: 6,
      angle: 0,
      clip: 'free',
      irregularity: 0.7,
      seed: 17,
    });
    const r1 = panelCellGrid(d, d.panels[id]).polys;
    const r2 = panelCellGrid(d, d.panels[id]).polys;
    expect(r1).toEqual(r2);

    updatePanelCellGrid(d, id, { seed: 99 });
    const r3 = panelCellGrid(d, d.panels[id]).polys;
    expect(r3).not.toEqual(r1);
  });

  it('preserves keep-outs around interior cut holes and finger-joint notches', () => {
    const { d, id } = makeRectDesign(100, 80);
    // Add an interior circular cut hole in the center
    addDetail(d, id, 'circle', 'cut', 50, 40, 20, 20);
    // Grow a finger-jointed wall on edge 0
    const wallId = growPanel(d, id, 0, { height: 40, angle: 90, dir: 'up', kind: 'finger' });
    expect(wallId).toBeTruthy();
    solve(d);

    const web = 3;
    setPanelCellGrid(d, id, {
      op: 'cut',
      shape: 'hexagon',
      size: 10,
      web,
      border: 1.5, // intentionally smaller than finger depth (3 mm) to test notch keep-out
      angle: 0,
      clip: 'free',
    });

    const p = d.panels[id];
    const res = panelCellGrid(d, p);
    expect(res.count).toBeGreaterThan(0);

    // Every cell vertex must stay outside the center hole radius (10 mm) + web/minWeb margin
    for (const poly of res.polys) {
      for (const pt of poly) {
        const distFromHoleCenter = Math.hypot(pt.x - 50, pt.y - 40);
        expect(distFromHoleCenter).toBeGreaterThanOrEqual(10 + 2 - 0.15);
      }
    }

    // Check finger notches on edge 0: no cell vertex enters a notch region
    const notches = panelNotches(d, p);
    const e0 = ownOutline(p).rings[0].find((e) => e.key === 'e0')!;
    const dir = segDir(e0);
    const ie = segInward(e0);
    for (const n of notches.e0 ?? []) {
      if (n.depth <= 0) continue;
      const box = [
        { x: e0.a.x + dir.x * n.s0, y: e0.a.y + dir.y * n.s0 },
        { x: e0.a.x + dir.x * n.s1, y: e0.a.y + dir.y * n.s1 },
        { x: e0.a.x + dir.x * n.s1 + ie.x * n.depth, y: e0.a.y + dir.y * n.s1 + ie.y * n.depth },
        { x: e0.a.x + dir.x * n.s0 + ie.x * n.depth, y: e0.a.y + dir.y * n.s0 + ie.y * n.depth },
      ];
      for (const poly of res.polys) {
        for (const pt of poly) {
          expect(pointInPolygon(pt, box)).toBe(false);
        }
      }
    }
  });

  it('works on non-rectangular panels (rounded corners, polygon sketch, and grown wall)', () => {
    const { d, id } = makeRectDesign(100, 80);
    setPointRound(d, id, 0, 15);
    setPointRound(d, id, 1, 15);
    const { panelId: wallId } = growPanel(d, id, 2, { height: 50, angle: 90, dir: 'up', kind: 'finger' })!;
    solve(d);

    setPanelCellGrid(d, id, {
      op: 'cut',
      shape: 'square',
      size: 10,
      web: 3,
      border: 6,
      angle: 0,
      clip: 'free',
    });
    const baseRes = panelCellGrid(d, d.panels[id]);
    expect(baseRes.count).toBeGreaterThan(5);
    const baseRing = ownOutline(d.panels[id]).rings[0].map((e) => e.a);
    for (const poly of baseRes.polys) {
      for (const pt of poly) expect(pointInPolygon(pt, baseRing)).toBe(true);
    }

    setPanelCellGrid(d, wallId, {
      op: 'engrave',
      shape: 'triangle',
      size: 10,
      web: 2.5,
      border: 6,
      angle: 0,
      clip: 'free',
    });
    const wallRes = panelCellGrid(d, d.panels[wallId]);
    expect(wallRes.count).toBeGreaterThan(4);
  });

  it('handles clip modes (whole vs snap vs free) properly', () => {
    const { d, id } = makeRectDesign(95, 73);
    const base: Parameters<typeof setPanelCellGrid>[2] = {
      op: 'cut',
      shape: 'hexagon',
      size: 16,
      web: 3,
      border: 5,
      angle: 17,
      clip: 'free',
    };
    setPanelCellGrid(d, id, base);
    const freeRes = panelCellGrid(d, d.panels[id]);

    updatePanelCellGrid(d, id, { clip: 'snap' });
    const snapRes = panelCellGrid(d, d.panels[id]);

    updatePanelCellGrid(d, id, { clip: 'whole' });
    const wholeRes = panelCellGrid(d, d.panels[id]);

    expect(wholeRes.count).toBeGreaterThan(0);
    expect(wholeRes.count).toBeLessThanOrEqual(snapRes.count);
    expect(snapRes.count).toBeLessThanOrEqual(freeRes.count);

    // Every cell in 'whole' mode is an intact regular hexagon (6 vertices, equal area)
    const areas = wholeRes.polys.map((poly) => Math.abs(polygonArea(poly)));
    for (let i = 0; i < wholeRes.polys.length; i++) {
      expect(wholeRes.polys[i]).toHaveLength(6);
      expect(areas[i]).toBeCloseTo(areas[0], 1);
    }
  });

  it('applies rotation angle and anchor offset', () => {
    const { d, id } = makeRectDesign(100, 80);
    setPanelCellGrid(d, id, {
      op: 'cut',
      shape: 'square',
      size: 14,
      web: 3,
      border: 8,
      angle: 0,
      clip: 'whole',
    });
    const r0 = panelCellGrid(d, d.panels[id]).polys;

    updatePanelCellGrid(d, id, { angle: 45 });
    const rRot = panelCellGrid(d, d.panels[id]).polys;
    expect(rRot).not.toEqual(r0);

    updatePanelCellGrid(d, id, { angle: 0, anchor: { x: 4, y: 3 } });
    const rShift = panelCellGrid(d, d.panels[id]).polys;
    expect(rShift).not.toEqual(r0);
  });

  it('routes cut, engrave, and score operations through pieces, 3D slab, SVG, DXF, and kerf-compensated export', () => {
    // 1. Cut mode with circles (tests exact CIRCLE in DXF and 3D holes)
    const { d: dCut, id: idCut } = makeRectDesign(100, 80);
    setPanelCellGrid(dCut, idCut, {
      op: 'cut',
      shape: 'circle',
      size: 12,
      web: 3,
      border: 8,
      angle: 0,
      clip: 'whole',
    });
    const shapeCut = panelShape(dCut, dCut.panels[idCut]);
    expect(shapeCut.holes.length).toBe(panelCellGrid(dCut, dCut.panels[idCut]).count);
    const piecesCut = buildPieces(dCut);
    expect(piecesCut[0].contours.filter((c) => c.op === 'cut' && c.role === 'hole').length).toBe(shapeCut.holes.length);

    const prepCut = prepareExport(dCut, 'compensated');
    expect(prepCut.errors).toEqual([]);
    const svgCut = sheetToSvg(prepCut.sheets[0]);
    expect(svgCut).toContain('id="CUT"');
    const dxfCut = sheetsToDxf(prepCut.sheets);
    expect(dxfCut).toContain('CIRCLE');

    // 2. Engrave mode (no 3D slab holes, grouped evenodd in SVG, ENGRAVE layer)
    const { d: dEng, id: idEng } = makeRectDesign(100, 80);
    setPanelCellGrid(dEng, idEng, {
      op: 'engrave',
      shape: 'hexagon',
      size: 12,
      web: 3,
      border: 8,
      angle: 0,
      clip: 'free',
    });
    const shapeEng = panelShape(dEng, dEng.panels[idEng]);
    expect(shapeEng.holes).toHaveLength(0);
    const prepEng = prepareExport(dEng, 'compensated');
    expect(prepEng.errors).toEqual([]);
    const svgEng = sheetToSvg(prepEng.sheets[0]);
    expect(svgEng).toContain('id="ENGRAVE"');
    expect(svgEng).toContain('fill-rule="evenodd"');
    const dxfEng = sheetsToDxf(prepEng.sheets);
    expect(dxfEng).toContain('ENGRAVE');

    // 3. Score mode (no 3D slab holes, SCORE layer)
    const { d: dSc, id: idSc } = makeRectDesign(100, 80);
    setPanelCellGrid(dSc, idSc, {
      op: 'score',
      shape: 'square',
      size: 12,
      web: 3,
      border: 8,
      angle: 0,
      clip: 'free',
    });
    const shapeSc = panelShape(dSc, dSc.panels[idSc]);
    expect(shapeSc.holes).toHaveLength(0);
    const prepSc = prepareExport(dSc, 'nominal');
    const svgSc = sheetToSvg(prepSc.sheets[0]);
    expect(svgSc).toContain('id="SCORE"');
    const dxfSc = sheetsToDxf(prepSc.sheets);
    expect(dxfSc).toContain('SCORE');
  });

  it('reports validation warnings for thin web, empty frame, and dense grids without hanging', () => {
    const { d, id } = makeRectDesign(100, 80);

    // Thin web in cut mode
    setPanelCellGrid(d, id, {
      op: 'cut',
      shape: 'hexagon',
      size: 12,
      web: 1.0,
      border: 8,
      angle: 0,
      clip: 'free',
    });
    expect(validate(d).some((x) => x.key === 'val.cellGridThin')).toBe(true);

    // Thin web in engrave mode is fine
    updatePanelCellGrid(d, id, { op: 'engrave' });
    expect(validate(d).some((x) => x.key === 'val.cellGridThin')).toBe(false);

    // Empty frame (border too large)
    updatePanelCellGrid(d, id, { op: 'cut', web: 3, border: 50 });
    expect(validate(d).some((x) => x.key === 'val.cellGridEmpty')).toBe(true);

    // Too dense cap (> 1500 cells)
    updatePanelCellGrid(d, id, { border: 2, size: 1.5, web: 0.4 });
    const cgDense = panelCellGrid(d, d.panels[id]);
    expect(cgDense.tooDense).toBe(true);
    expect(validate(d).some((x) => x.key === 'val.cellGridDense')).toBe(true);
  });

  it('round-trips through project serialization and sanitizes malformed input in checkDesign', () => {
    const { d, id } = makeRectDesign(100, 80);
    setPanelCellGrid(d, id, {
      op: 'engrave',
      shape: 'polygon',
      size: 14,
      web: 3,
      border: 6,
      angle: 15,
      clip: 'snap',
      sides: 7,
      anchor: { x: 2, y: -1 },
    });

    const json = serializeProject(d);
    const loaded = parseProject(json);
    expect(loaded.panels[id].cellGrid).toEqual(d.panels[id].cellGrid);

    const broken = JSON.parse(json);
    broken.design.panels[id].cellGrid = { op: 'bad', shape: 'hexagon', size: -5 };
    checkDesign(broken.design);
    expect(broken.design.panels[id].cellGrid).toBeUndefined();
  });

  it('also verifies circle contours are flattened cleanly in shape checks', () => {
    const { d, id } = makeRectDesign(100, 80);
    setPanelCellGrid(d, id, {
      op: 'cut',
      shape: 'circle',
      size: 10,
      web: 3,
      border: 8,
      angle: 0,
      clip: 'whole',
    });
    const cg = panelCellGrid(d, d.panels[id]);
    expect(cg.contours.length).toBeGreaterThan(0);
    for (const c of cg.contours) {
      expect(flattenContour(c, 0.05).length).toBeGreaterThanOrEqual(8);
    }
  });
});
