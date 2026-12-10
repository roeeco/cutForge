// Cut and print: printed pictures on boards, their place on the sheet, the SVG and DXF they go into, the marks.
import { describe, expect, it } from 'vitest';
import { crc32 } from 'node:zlib';
import { addRootPanel, connectSeams, createDesign, growPanel } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { addPrint, boardRings, deletePrint, findPrint, fitPrint, fitSize, netPlaces, newPrintAt, nudgePrint, printAt, printCorners, printFlip, printInPiece, printUV, reorderPrint, updatePrint } from '../src/model/prints';
import { prepareExport } from '../src/export/prepare';
import { sheetToSvg, sheetsToSvg } from '../src/export/svg';
import { sheetsToDxf } from '../src/export/dxf';
import { markContours, registrationMarks, withDpi, withMarks, MARK_ARM } from '../src/export/prints';
import { contourBBox } from '../src/geom/vec';
import type { Design, P2, Print } from '../src/model/types';

const img = { id: 'img_test', name: 'photo.png', w: 400, h: 200 };
const area = (q: P2[]) => q.reduce((a, p, i) => a + p.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * p.y, 0) / 2;

function board() {
  const d = createDesign();
  const id = addRootPanel(d, 0, 0, 100, 60);
  return { d, id };
}

function tray() {
  const d = createDesign(MATERIALS[0]);
  const base = addRootPanel(d, 0, 0, 80, 60);
  const walls = [0, 1, 2, 3].map((e) => growPanel(d, base, e, { height: 30, angle: 90, dir: 'up', kind: 'fold' })!.panelId);
  for (const w of walls) connectSeams(d, w);
  return { d, base, walls };
}

describe('a print on a board', () => {
  const pr: Print = { id: 'p', image: 'i', name: 'n', px: [400, 200], cx: 10, cy: 20, w: 40, h: 20, rot: 30 };
  it('maps the picture to the board and back, mirrored or not', () => {
    for (const flip of [false, true])
      for (const [u, v] of [[0, 0], [1, 0], [0.25, 0.75], [1, 1]]) {
        const q = printAt(pr, flip, u, v);
        const [u2, v2] = printUV(pr, flip, q);
        expect(u2).toBeCloseTo(u, 9);
        expect(v2).toBeCloseTo(v, 9);
      }
  });
  it('has its corners counter-clockwise, or clockwise when drawn mirrored', () => {
    expect(area(printCorners(pr, false))).toBeCloseTo(800, 6);
    expect(area(printCorners(pr, true))).toBeCloseTo(-800, 6);
  });
  it('fits a box or covers it, turned or not', () => {
    expect(fitSize([400, 200], 0, 100, 60, 'contain')).toEqual({ w: 100, h: 50 });
    expect(fitSize([400, 200], 0, 100, 60, 'cover')).toEqual({ w: 120, h: 60 });
    const s = fitSize([100, 100], 45, 100, 100, 'contain');
    expect(s.w).toBeCloseTo(100 / Math.SQRT2, 6);
  });
});

describe('editing prints', () => {
  it('adds a picture at the point it is dropped, as large as fits 80 % of the board', () => {
    const { d, id } = board();
    const pid = addPrint(d, id, newPrintAt(d, id, img, { x: 30, y: 25 }))!;
    const pr = findPrint(d, pid)!.print;
    expect(pr).toMatchObject({ cx: 30, cy: 25, image: 'img_test', px: [400, 200] });
    expect(pr.w).toBeCloseTo(80, 9);
    expect(pr.h).toBeCloseTo(40, 9);
    expect(pr.face).toBeUndefined();
  });
  it('fits the board, fills it, covers the whole piece, moves, orders and removes', () => {
    const { d, id } = board();
    const a = addPrint(d, id, newPrintAt(d, id, img))!;
    const b = addPrint(d, id, newPrintAt(d, id, img, undefined, 'back'))!;
    expect(findPrint(d, b)!.print.face).toBe('back');
    fitPrint(d, a, 'contain');
    expect(findPrint(d, a)!.print).toMatchObject({ cx: 50, cy: 30, w: 100, h: 50 });
    fitPrint(d, a, 'cover');
    expect(findPrint(d, a)!.print).toMatchObject({ w: 120, h: 60 });
    fitPrint(d, a, 'piece');
    expect(findPrint(d, a)!.print.w).toBeCloseTo(120, 6);
    nudgePrint(d, a, 5, -2);
    expect(findPrint(d, a)!.print.cx).toBeCloseTo(55, 9);
    expect(findPrint(d, a)!.print.cy).toBeCloseTo(28, 9);
    updatePrint(d, a, { w: 0, face: 'front', rot: 0 });
    expect(findPrint(d, a)!.print.w).toBe(0.5);
    expect('face' in findPrint(d, a)!.print).toBe(false);
    reorderPrint(d, a, 1);
    expect(d.panels[id].prints!.map((x) => x.id)).toEqual([b, a]);
    deletePrint(d, a);
    deletePrint(d, b);
    expect(d.panels[id].prints).toBeUndefined();
  });
});

describe('a print across a folded net', () => {
  it('reads the right way round on the sheet on every board (front), and mirrored on the back', () => {
    const { d, base, walls } = tray();
    for (const id of [base, ...walls]) {
      const at = netPlaces(d, id)[0];
      expect(at).toBeTruthy();
      const front: Print = { id: 'f', image: 'i', name: 'n', px: [1, 1], cx: 10, cy: 10, w: 10, h: 10, rot: 20 };
      expect(area(printInPiece(front, at.xf))).toBeGreaterThan(0);
      expect(area(printInPiece({ ...front, face: 'back' }, at.xf))).toBeLessThan(0);
      expect(printFlip(front, !!at.xf.mirror)).toBe(!!at.xf.mirror);
    }
  });
  it('covers the whole piece from any of its boards', () => {
    const { d, walls } = tray();
    const id = addPrint(d, walls[1], newPrintAt(d, walls[1], { ...img, w: 100, h: 100 }))!;
    fitPrint(d, id, 'piece');
    const at = netPlaces(d, walls[1])[0];
    const q = printInPiece(findPrint(d, id)!.print, at.xf);
    const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    // square to the piece and covering it
    expect(Math.min(...xs)).toBeLessThanOrEqual(at.copy.origin.x + 1e-6);
    expect(Math.min(...ys)).toBeLessThanOrEqual(at.copy.origin.y + 1e-6);
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(at.copy.origin.x + at.copy.w - 1e-6);
    expect(Math.max(...ys)).toBeGreaterThanOrEqual(at.copy.origin.y + at.copy.h - 1e-6);
    expect(area(q)).toBeGreaterThan(0);
  });
});

function printed(): Design {
  const { d, id } = board();
  const p = addPrint(d, id, newPrintAt(d, id, { ...img, w: 100, h: 60 }))!;
  fitPrint(d, p, 'contain');
  return d;
}

describe('a print kept to its own board (dropped on a face in 3D, 8 December 2026)', () => {
  // a wall of a folded tray net, a picture twice its size over it: kept to the wall, cut to the wall's own outline
  function kept() {
    const { d, walls } = tray();
    const w = walls[0];
    const id = addPrint(d, w, { ...newPrintAt(d, w, img), w: 200, h: 100, only: true })!;
    return { d, w, id };
  }
  it('is cut to its board on the sheet, inside its piece', () => {
    const { d, w } = kept();
    const s = prepareExport(d).sheets[0];
    expect(s.prints).toHaveLength(1);
    const within = s.prints![0].within!;
    expect(within).toHaveLength(1);
    // the board's own outline, where the board lies on the sheet: as large as the wall, smaller than the net
    const b = contourBBox(within[0]);
    const p = d.panels[w];
    expect(Math.max(b.maxX - b.minX, b.maxY - b.minY)).toBeCloseTo(Math.max(p.w, p.h), 3);
    expect(Math.min(b.maxX - b.minX, b.maxY - b.minY)).toBeCloseTo(Math.min(p.w, p.h), 3);
    const outer = contourBBox(s.contours.find((c) => c.role === 'outer')!.contour);
    expect(b.minX).toBeGreaterThanOrEqual(outer.minX - 1e-6);
    expect(b.maxX).toBeLessThanOrEqual(outer.maxX + 1e-6);
    expect((b.maxX - b.minX) * (b.maxY - b.minY)).toBeLessThan((outer.maxX - outer.minX) * (outer.maxY - outer.minY) * 0.6);
  });
  it('the SVG and the PNG cut it to its board as well as to its piece', () => {
    const { d } = kept();
    const images = new Map([['img_test', { url: 'data:image/png;base64,AAAA', w: 100, h: 60 }]]);
    const svg = sheetToSvg(prepareExport(d).sheets[0], { images, marks: false });
    expect(svg).toMatch(/<clipPath id="print-board-0-1"/);
    expect(svg).toMatch(/<g clip-path="url\(#print-clip-0-1\)"><g clip-path="url\(#print-board-0-1\)"><image /);
  });
  it('is not kept once it covers the whole piece, and a plain print has no board clip', () => {
    const { d, id } = kept();
    expect(findPrint(d, id)!.print.only).toBe(true);
    fitPrint(d, id, 'piece');
    expect(findPrint(d, id)!.print.only).toBeUndefined();
    expect(prepareExport(d).sheets[0].prints![0].within).toBeUndefined();
  });
  it("its board's rings are the board's own outline", () => {
    const { d, w } = kept();
    const r = boardRings(d, w)[0];
    const xs = r.map((q) => q.x), ys = r.map((q) => q.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(d.panels[w].w, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(d.panels[w].h, 6);
  });
});

describe('export with prints', () => {
  it('puts each print on its sheet, where its board is, with its piece outline to cut it to', () => {
    const prep = prepareExport(printed());
    const s = prep.sheets[0];
    expect(s.prints).toHaveLength(1);
    const outer = contourBBox(s.contours.find((c) => c.role === 'outer')!.contour);
    const [bl, br, tr, tl] = s.prints![0].corners;
    expect(bl.x).toBeCloseTo(outer.minX, 6);
    expect(bl.y).toBeCloseTo(outer.minY, 6);
    expect(tr.x).toBeCloseTo(outer.maxX, 6);
    expect(tr.y).toBeCloseTo(outer.maxY, 6);
    expect(br.y).toBeCloseTo(bl.y, 6);
    expect(tl.x).toBeCloseTo(bl.x, 6);
    expect(s.prints![0].clip.length).toBeGreaterThan(0);
  });
  it('leaves files without prints as they were', () => {
    const { d } = board();
    const s = prepareExport(d).sheets[0];
    expect(s.prints).toBeUndefined();
    expect(sheetToSvg(s, { images: new Map(), marks: true })).toBe(sheetToSvg(s));
  });
  it('embeds the picture cut to the outline, with black marks, in the SVG', () => {
    const prep = prepareExport(printed());
    const images = new Map([['img_test', { url: 'data:image/png;base64,AAAA', w: 100, h: 60 }]]);
    const svg = sheetToSvg(prep.sheets[0], { images, marks: true });
    expect(svg).toMatch(/<clipPath id="print-clip-0-1"/);
    expect(svg).toMatch(/clip-rule="evenodd"/);
    expect(svg).toMatch(/<g id="PRINT-0"/);
    expect(svg).toMatch(/<image width="100" height="60" preserveAspectRatio="none" transform="matrix\(1 0 0 1 /);
    expect(svg).toMatch(/<g id="PRINT-MARKS-0"/);
    // the pictures lie under the cut lines
    expect(svg.indexOf('<g id="PRINT-0"')).toBeLessThan(svg.indexOf('<g id="CUT"'));
    // several sheets: ids stay apart
    const two = sheetsToSvg([prep.sheets[0], prep.sheets[0]], 20, { images, marks: false });
    expect(new Set(two.match(/id="print-clip-[^"]+"/g)).size).toBe(2);
  });
  it('a picture not in this browser is left out', () => {
    const svg = sheetToSvg(prepareExport(printed()).sheets[0], { images: new Map(), marks: false });
    expect(svg).not.toMatch(/<image/);
  });
  it('stands three marks round the pieces, on the sheet, and puts them on the GUIDE layer of the cut file', () => {
    const s = prepareExport(printed()).sheets[0];
    const ms = registrationMarks(s);
    expect(ms).toHaveLength(3);
    const outer = contourBBox(s.contours.find((c) => c.role === 'outer')!.contour);
    for (const m of ms) {
      expect(m.x).toBeGreaterThan(MARK_ARM - 1e-9);
      expect(m.y).toBeGreaterThan(MARK_ARM - 1e-9);
      expect(m.x).toBeLessThan(s.w - MARK_ARM);
      expect(m.y).toBeLessThan(s.h - MARK_ARM);
      const inside = m.x > outer.minX && m.x < outer.maxX && m.y > outer.minY && m.y < outer.maxY;
      expect(inside).toBe(false);
    }
    // top-left, top-right, bottom-left (none at the bottom-right): the sheet's way round is plain
    const corners = [{ x: 0, y: s.h }, { x: s.w, y: s.h }, { x: 0, y: 0 }, { x: s.w, y: 0 }];
    ms.forEach((m, i) => {
      const dists = corners.map((c) => Math.hypot(m.x - c.x, m.y - c.y));
      expect(dists.indexOf(Math.min(...dists))).toBe(i);
    });
    const marked = withMarks(s);
    expect(marked.contours.length).toBe(s.contours.length + 9);
    const dxf = sheetsToDxf([marked]);
    expect(dxf.match(/CIRCLE\n8\nGUIDE/g)).toHaveLength(3);
    expect(markContours(ms[0]).every((c) => c.op === 'guide')).toBe(true);
    // no prints, no marks
    expect(registrationMarks(prepareExport(board().d).sheets[0])).toEqual([]);
  });
  it('states the PNG resolution so it prints true to size', async () => {
    // a PNG's signature and IHDR (the rest does not matter here)
    const ihdr = new Uint8Array([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ihdr, new Uint8Array([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])]);
    const out = new Uint8Array(await (await withDpi(png, 300)).arrayBuffer());
    const at = 33;
    expect(String.fromCharCode(...out.slice(at + 4, at + 8))).toBe('pHYs');
    const dv = new DataView(out.buffer, at);
    expect(dv.getUint32(8)).toBe(Math.round(300 / 0.0254));
    expect(dv.getUint32(17)).toBe(crc32(out.slice(at + 4, at + 17)));
  });
});
