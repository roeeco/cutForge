// L3: Freehand board box recognition and swap fidelity across Panel.place, 6-board closed,
// rotated 3D orientations, released trays (*Keep as boards*), and non-box rejection (!sculpt && !make).
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { addDetail, addPlacedPanel, addRootPanel, addText, addTray, createDesign, solve } from '../src/model/ops';
import { FONTS } from '../src/text/fonts';
import { registerFont } from '../src/text/registerFont';
import { releaseBox } from '../src/model/adoptBox';
import { boxSize } from '../src/model/boxSize';
import { setBoxLid } from '../src/easy/lid';
import { mainTray } from '../src/templates/structures/box';
import { trayRing } from '../src/model/cartons';
import { recogniseFreehandBox } from '../src/model/freehandBox';
import { previewLayout } from '../src/templates/layoutPreview';
import { candidatesFor, readBox } from '../src/templates/dielines';
import { readFileSync } from 'node:fs';
import { v3norm } from '../src/geom/v3';
import type { Design, MaterialProfile } from '../src/model/types';

const buf = (f: string) => {
  const b = readFileSync(`public/fonts/${f}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
for (const f of FONTS) registerFont(f.id, buf(`${f.file}-hebrew-400-normal.woff`), buf(`${f.file}-latin-400-normal.woff`));

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CORR = mat('corr-1.6');
const PLY = mat('ply-3');

/** Build a 5-board or 6-board freehand box using Panel.place standing walls (no Tray record). */
function placedFreehandBox(m: MaterialProfile, inW: number, inD: number, inH: number, withLid = false) {
  const t = m.thickness;
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, inW + 2 * t, inD + 2 * t);
  // e0 front, e2 back along width; e1 left, e3 right tucked between them along depth
  // For rot=0 standing panel in GROUND_FRAME: n = (+X) × (+Y) = +Z = -H.v, so side=-1 is inward (+H.v) and side=1 is outward (-H.v)
  const e0 = addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: 0, rot: 0, side: -1 }, inW + 2 * t, inH)!;
  const e2 = addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: inD + 2 * t, rot: 0, side: 1 }, inW + 2 * t, inH)!;
  const e1 = addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: 0, y: t, rot: 90, side: 1 }, inD, inH)!;
  const e3 = addPlacedPanel(d, { host: base, face: 1, pose: 'standing', x: inW + 2 * t, y: t, rot: 90, side: -1 }, inD, inH)!;
  let lid: string | undefined;
  if (withLid) {
    // Floating removable lid resting at top of walls on base face offset `inH` (inside `e1`'s top edge)
    const lp = addPlacedPanel(d, { host: e0, face: 1, pose: 'standing', x: 0, y: inH, rot: 0, side: 1 }, inW + 2 * t, inD + 2 * t);
    // Keep as loose horizontal top panel aligned cleanly above base
    if (lp) {
      d.panels[lp].place = undefined;
      d.panels[lp].frame = { o: [0, t + inH, 0], u: [1, 0, 0], v: [0, 0, -1], side: 1 };
      lid = lp;
    }
  }
  solve(d);
  return { d, base, walls: { e0, e1, e2, e3 }, lid };
}

describe('L3: freehandBox recognition', () => {
  it('recognises a 5-board Panel.place standing box with exact inside dimensions', () => {
    const { d, base } = placedFreehandBox(CORR, 120, 80, 50, false);
    expect(mainTray(d)).toBeNull();
    const fb = recogniseFreehandBox(d);
    expect(fb).not.toBeNull();
    expect(fb!.baseId).toBe(base);
    expect(fb!.opening).toBe('open');
    expect(Math.abs(fb!.w - 120)).toBeLessThanOrEqual(0.15);
    expect(Math.abs(fb!.d - 80)).toBeLessThanOrEqual(0.15);
    expect(Math.abs(fb!.h - 50)).toBeLessThanOrEqual(0.15);
    expect(readBox(d)?.freehand?.baseId).toBe(base);
  });

  it('recognises a 6-board closed box as opening=closed and preserves wall cutouts on swap', () => {
    const { d, walls } = placedFreehandBox(CORR, 110, 75, 45, true);
    addDetail(d, walls.e0, 'rect', 'cut', (110 + 2 * CORR.thickness) / 2 + 8, 22, 16, 12);
    solve(d);
    const fb = recogniseFreehandBox(d);
    expect(fb).not.toBeNull();
    expect(fb!.opening).toBe('closed');
    expect(fb!.removableLid).toBe(true);
    const cs = candidatesFor(d);
    expect(cs.length).toBeGreaterThan(0);
    const target = cs.find((c) => c.style.id === 'hingedTray' || c.style.id === 'tuckMailer') ?? cs[0];
    const p = previewLayout(d, 'workshop', target.style.id);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const tr = mainTray(p.result)!;
    const front = trayRing(p.result, p.result.trays[tr]).find((r) => r.edge === 'e0')!.wall;
    expect(p.result.panels[front].details.some((dt) => dt.shape === 'rect' && Math.round(dt.w) === 16)).toBe(true);
  }, 60_000);

  it('recognises and swaps a rotated 3D freehand box preserving 3D orientation and off-center text', () => {
    const { d, base, walls } = placedFreehandBox(CORR, 100, 70, 45, false);
    addText(d, walls.e0, 50, 22, 'שלום', 'engrave', 'rubik', 10);
    // Rotate the entire root base frame around Y by 35 degrees and re-solve child walls
    const ang = (35 * Math.PI) / 180;
    const c = Math.cos(ang), s = Math.sin(ang);
    const u = v3norm([c, 0, -s]);
    const v = v3norm([-s, 0, -c]);
    d.panels[base].frame = { o: [40, 10, 25], u, v, side: 1 };
    solve(d);

    const fb = recogniseFreehandBox(d);
    expect(fb).not.toBeNull();
    expect(Math.abs(fb!.w - 100)).toBeLessThanOrEqual(0.15);
    const p = previewLayout(d, 'workshop', 'rolledTray');
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const ntr = mainTray(p.result)!;
    const nb = p.result.panels[p.result.trays[ntr].baseId];
    // World normal of swapped base stays aligned with rotated source base (matDir)
    expect(Math.abs(nb.frame.u[0] - u[0]) + Math.abs(nb.frame.u[2] - u[2])).toBeLessThan(1e-4);
    const ni = boxSize(p.result, ntr, 'inside')!;
    expect(Math.abs(ni.w - 100)).toBeLessThanOrEqual(0.15);
    expect(Math.abs(ni.d - 70)).toBeLessThanOrEqual(0.15);
    expect(p.result.order.some((id) => p.result.panels[id].details.some((dt) => dt.text?.value === 'שלום'))).toBe(true);
  }, 60_000);

  it('still recognises a box after *Keep as boards* (`releaseBox`) removes the Tray record', () => {
    const d = createDesign(PLY);
    const b = addRootPanel(d, 0, 0, 120, 80);
    const t = addTray(d, b, 50)!;
    setBoxLid(d, t, 'liftoff');
    solve(d);
    releaseBox(d, t);
    expect(mainTray(d)).toBeNull();
    const fb = recogniseFreehandBox(d);
    expect(fb).not.toBeNull();
    expect(fb!.baseId).toBe(b);
    expect(Math.abs(fb!.w - 114)).toBeLessThanOrEqual(0.2);
  });

  it('strictly returns null for sculpt/make designs and loose non-box panels', () => {
    const { d: placed } = placedFreehandBox(CORR, 100, 70, 45);
    const sculptDesign: Design = { ...placed, sculpt: { version: 1, shapes: {}, order: [], joins: {} } as never };
    expect(recogniseFreehandBox(sculptDesign)).toBeNull();

    const makeDesign: Design = { ...placed, make: { from: 'sculpt' } as never };
    expect(recogniseFreehandBox(makeDesign)).toBeNull();

    const loose = createDesign(CORR);
    addRootPanel(loose, 0, 0, 100, 60);
    addRootPanel(loose, 150, 0, 100, 60);
    solve(loose);
    expect(recogniseFreehandBox(loose)).toBeNull();
  });
});
