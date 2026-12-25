// Printed pictures on an optimised dieline: a box shows the same picture on every board however it is cut, on a bottom
// made of flaps too, and the picture never runs over a board that lies elsewhere now.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addTray, createDesign, solve } from '../src/model/ops';
import { frameNormal, toLocal, toWorld } from '../src/model/frame';
import { v3dot, v3sub } from '../src/geom/v3';
import { applyX, invertPoint, pointInPolygon } from '../src/geom/vec';
import { addPrint, findPrint, fitPrint, netPlaces, newPrintAt, outerFace, piecePrints, printFlip, printUV } from '../src/model/prints';
import { cutDesign, dielineIn, optimise } from '../src/templates/optimise';
import { fillJob, filled, planFill } from '../src/model/fill';
import { boardRings } from '../src/model/prints';
import { CUSTOM_MATERIALS, SIZES, customPackages } from './customPackages';
import { prepareExport } from '../src/export/prepare';
import { sheetsToSvg } from '../src/export/svg';
import type { Design, P2, Print } from '../src/model/types';

const img = { id: 'img_t', name: 'photo.png', w: 600, h: 400 };

function box(mat = 'card-0.5', w = 80, h = 60) {
  const d = createDesign(MATERIALS.find((m) => m.id === mat)!);
  const base = addRootPanel(d, 0, 0, w, h)!;
  addTray(d, base, 40);
  solve(d);
  return { d, base, walls: d.order.filter((id) => id !== base) };
}

/** What is printed at a point of a board, on the face of the sheet that looks along `side` (the board's own normal, or against it). */
function seen(d: Design, id: string, q: P2, side: 1 | -1): { image: string; u: number; v: number } | null {
  let top: ReturnType<typeof seen> = null;
  for (const { copy, xf } of netPlaces(d, id).slice(0, 1))
    for (const it of piecePrints(d, copy)) {
      const pr: Print = it.print;
      if (pr.only && it.panelId !== id) continue;
      if ((!!xf.mirror === (pr.face === 'back') ? 1 : -1) !== side) continue;
      if (pr.within && !pr.within.some((r) => pointInPolygon(q, r))) continue;
      const [u, v] = printUV(pr, printFlip(pr, !!it.xf.mirror), invertPoint(it.xf, applyX(xf, q)));
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) top = { image: pr.image, u, v };
    }
  return top;
}

const near = (a: ReturnType<typeof seen>, b: ReturnType<typeof seen>, tol: number, what: string) => {
  expect(!!b, what).toBe(!!a);
  if (a && b) {
    expect(Math.abs(a.u - b.u), what).toBeLessThan(tol);
    expect(Math.abs(a.v - b.v), what).toBeLessThan(tol);
  }
};

describe('the outside of a box', () => {
  it('is the face its walls do not stand on, in one piece or in many; a lone board has none', () => {
    for (const mat of ['card-0.5', 'corr-4', 'ply-3']) {
      const { d, base } = box(mat);
      const B = d.panels[base], c = toWorld(B.frame, B.w / 2, B.h / 2, 0);
      for (const id of d.order) {
        const f = outerFace(d, id)!, P = d.panels[id];
        expect(f).not.toBeNull();
        // the way that face looks: away from the middle of the box
        const up = (f === 'back') === !!netPlaces(d, id)[0].xf.mirror ? 1 : -1;
        expect(up * v3dot(frameNormal(P.frame), v3sub([c[0], c[1] + 20, c[2]], P.frame.o)), `${mat} ${id}`).toBeLessThan(0);
      }
    }
    const lone = createDesign(MATERIALS[0]);
    expect(outerFace(lone, addRootPanel(lone, 0, 0, 50, 50)!)).toBeNull();
  });
});

describe('a picture over a whole dieline', () => {
  it('is upright on the front of a box, from any of its boards', () => {
    for (const mat of ['card-0.5', 'corr-4'])
      for (const k of [0, 1, 2, 3, 4]) {
        const { d } = box(mat);
        const at = d.order[k], pid = addPrint(d, at, newPrintAt(d, at, img, undefined, outerFace(d, at)!))!;
        fitPrint(d, pid, 'piece');
        const front = d.order.find((id) => {
          const f = outerFace(d, id), n = frameNormal(d.panels[id].frame);
          return n[2] * ((f === 'back') === !!netPlaces(d, id)[0].xf.mirror ? 1 : -1) > 0.9;
        })!;
        const P = d.panels[front], side = (outerFace(d, front) === 'back') === !!netPlaces(d, front)[0].xf.mirror ? 1 : -1;
        const low = seen(d, front, { x: P.w / 2, y: 5 }, side)!, high = seen(d, front, { x: P.w / 2, y: P.h - 5 }, side)!;
        expect(high.v, `${mat} from ${at}`).toBeGreaterThan(low.v);
        // and reads the right way round: left to right as it is looked at
        const l = toWorld(P.frame, 5, 5)[0], r = toWorld(P.frame, P.w - 5, 5)[0];
        const a = seen(d, front, { x: 5, y: 5 }, side)!, b = seen(d, front, { x: P.w - 5, y: 5 }, side)!;
        expect((b.u - a.u) * (r - l)).toBeGreaterThan(0);
      }
  });
});

describe('pictures on an optimised dieline', () => {
  for (const mat of ['card-0.5', 'corr-1.6', 'corr-4'])
    for (const face of ['front', 'back'] as const)
      it(`every board of a box shows what it did, as a strip and as a net (${mat}, ${face})`, () => {
        const { d, base, walls } = box(mat);
        const pid = addPrint(d, walls[1], newPrintAt(d, walls[1], img, undefined, face))!;
        fitPrint(d, pid, 'piece');
        const t = d.material.thickness, tol = (2 * t + 0.5) / 60;
        let made = 0;
        for (const form of ['strip', 'net'] as const) {
          const o = dielineIn(d, form);
          if (!o.ok) continue;
          made++;
          const x = o.design;
          for (const id of o.bottoms.size ? walls : [base, ...walls])
            for (const [fx, fy] of [[0.5, 0.5], [0.2, 0.7], [0.9, 0.3]])
              for (const side of [1, -1] as const) {
                const P = d.panels[id], q = { x: P.w * fx, y: P.h * fy };
                const w = toLocal(x.panels[id].frame, toWorld(P.frame, q.x, q.y));
                near(seen(d, id, q, side), seen(x, id, { x: w.x, y: w.y }, side), tol, `${form} ${id} ${fx},${fy} ${side}`);
              }
          // the bottom: on the flap under each wall, what the bottom shows as far in from that wall, on the same side
          for (const [wall, b] of o.bottoms) {
            const W = x.panels[wall], B = d.panels[b];
            const mid = toWorld(B.frame, B.w / 2, B.h / 2);
            for (const side of [1, -1] as const) {
              const inwards = Math.sign(v3dot(frameNormal(W.frame), v3sub(mid, W.frame.o))) || 1;
              const up = Math.sign(v3dot(frameNormal(B.frame), v3sub(toWorld(W.frame, 0, W.h), W.frame.o))) || 1;
              // a point 8 mm in from the wall's foot, a third along it
              const foot = toWorld(W.frame, W.w / 3, 0), c = toLocal(B.frame, foot);
              const to = { x: B.w / 2 - c.x, y: B.h / 2 - c.y };
              const step = Math.abs(v3dot(W.frame.u, B.frame.u)) > 0.5 ? { x: 0, y: Math.sign(to.y) * 8 } : { x: Math.sign(to.x) * 8, y: 0 };
              near(seen(d, b, { x: c.x + step.x, y: c.y + step.y }, (side * up) as 1 | -1), seen(x, wall, { x: W.w / 3, y: -8 }, (side * inwards) as 1 | -1), tol, `${form} bottom under ${wall} ${side}`);
            }
          }
        }
        expect(made).toBeGreaterThan(0);
      });

  it('a box on flaps keeps its picture on the bottom, and the design is left as it was', () => {
    const { d, base } = box();
    addPrint(d, base, newPrintAt(d, base, img));
    const was = JSON.stringify(d);
    const o = dielineIn(d, 'strip');
    expect(o.ok && o.bottoms.size).toBe(4);
    if (!o.ok) return;
    for (const w of o.bottoms.keys()) expect(o.design.panels[w].prints).toHaveLength(1);
    expect(JSON.stringify(d)).toBe(was);
  });

  it('each part is cut to its board and a little over the folds round it, never onto the next board', () => {
    const { d, walls } = box();
    const pid = addPrint(d, walls[0], newPrintAt(d, walls[0], img))!;
    fitPrint(d, pid, 'piece');
    const o = dielineIn(d, 'strip');
    if (!o.ok) throw new Error(o.reason);
    for (const id of walls) {
      const at = netPlaces(o.design, id)[0];
      for (const pr of o.design.panels[id].prints ?? []) {
        expect(pr.of).toBe(pid);
        for (const n of at.copy.panels) {
          if (n.panelId === id) continue;
          const N = o.design.panels[n.panelId];
          const mid = invertPoint(at.xf, applyX(n.xf, { x: N.w / 2, y: N.h / 2 }));
          const edge = invertPoint(at.xf, applyX(n.xf, { x: 0.5, y: N.h / 2 })), other = invertPoint(at.xf, applyX(n.xf, { x: N.w - 0.5, y: N.h / 2 }));
          for (const q of [mid, edge, other]) expect(pr.within!.some((r) => pointInPolygon(q, r))).toBe(false);
        }
      }
    }
  });

  it('a picture kept to its board stays cut to it; one with none is untouched', () => {
    const { d, walls } = box();
    expect(Object.values((dielineIn(d, 'strip') as { design: Design }).design.panels).some((p) => p.prints)).toBe(false);
    addPrint(d, walls[2], { ...newPrintAt(d, walls[2], img), only: true });
    const o = dielineIn(structuredClone(d), 'strip');
    if (!o.ok) throw new Error(o.reason);
    const all = o.design.order.flatMap((id) => (o.design.panels[id].prints ?? []).map((pr) => ({ id, pr })));
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(walls[2]);
    expect(all[0].pr.within).toBeUndefined();
  });

  it('is in the file that is cut, on every copy', () => {
    const { d, walls } = box();
    const pid = addPrint(d, walls[0], newPrintAt(d, walls[0], img))!;
    fitPrint(d, pid, 'piece');
    d.dieline = { use: 'optimised', form: 'strip' };
    for (const id of Object.keys(d.pieces)) d.pieces[id].quantity = 2;
    const o = optimise(d);
    expect(o.ok).toBe(true);
    const p = prepareExport(cutDesign(d));
    const prints = p.sheets.flatMap((s) => s.prints ?? []);
    // four walls and the bottom under each, twice
    expect(prints).toHaveLength(16);
    expect(prints.every((x) => x.image === img.id && x.within!.length > 0)).toBe(true);
    const svg = sheetsToSvg(p.sheets, 20, { images: new Map([[img.id, 'data:image/png;base64,AAAA']]) } as never);
    expect(svg.match(/<image /g)).toHaveLength(16);
    expect(svg).toContain('<clipPath');
    expect(findPrint(d, pid)!.print.of).toBeUndefined();
  });
});

describe('pictures on every kind of package made from blank', () => {
  const m = CUSTOM_MATERIALS[1], size = SIZES[m.id][0].join('×');
  const KEEP = ['hingedLid', 'liftOffLid', 'twoDividers', 'crossedDividers', 'header', 'slopedWalls', 'windowInBottom', 'twoBoxes', 'lShaped'];
  for (const p of customPackages(m).filter((x) => KEEP.includes(x.kind) && x.name.includes(size)))
    it(`${p.kind}: each board shows what it did, stronger or not`, () => {
      const d = structuredClone(p.design), done = new Set<string>();
      for (const id of d.order) {
        const key = netPlaces(d, id)[0]?.copy.key;
        if (!key || done.has(key)) continue;
        done.add(key);
        fitPrint(d, addPrint(d, id, newPrintAt(d, id, img, undefined, outerFace(d, id) ?? 'front'))!, 'piece');
      }
      let made = 0;
      for (const [form, strong] of [['strip', []], ['strip', ['flaps', 'overlap']], ['net', []]] as const) {
        const o = dielineIn(d, form, undefined, [...strong]);
        if (!o.ok) continue;
        made++;
        const under = new Set(o.bottoms.values());
        for (const id of d.order) {
          if (under.has(id)) continue;
          const P = d.panels[id], Q = o.design.panels[id], flip = v3dot(frameNormal(P.frame), frameNormal(Q.frame)) < 0 ? -1 : 1;
          for (const [x, y] of [[0.5, 0.5], [0.15, 0.3], [0.8, 0.7]]) {
            const q = { x: P.w * x, y: P.h * y };
            if (!boardRings(d, id).some((r) => pointInPolygon(q, r))) continue;
            const w = toLocal(Q.frame, toWorld(P.frame, q.x, q.y));
            for (const side of [1, -1] as const) near(seen(d, id, q, side), seen(o.design, id, { x: w.x, y: w.y }, (side * flip) as 1 | -1), (3 * m.thickness + 0.5) / 100, `${form} ${strong} ${id} ${x},${y} ${side}`);
          }
        }
      }
      expect(made).toBeGreaterThan(0);
    });
});

describe('pictures on a filled sheet', () => {
  for (const mat of ['card-0.5', 'ply-3'])
    it(`every copy has its picture (${mat})`, () => {
      const { d, walls } = box(mat);
      const pid = addPrint(d, walls[0], newPrintAt(d, walls[0], img, undefined, 'back'))!;
      fitPrint(d, pid, 'contain');
      if (mat === 'card-0.5') d.dieline = { use: 'optimised', form: 'strip' };
      const one = prepareExport(cutDesign(d)).sheets.flatMap((s) => s.prints ?? []).length;
      const plan = planFill(fillJob(d)!);
      expect(plan.sets).toBeGreaterThan(1);
      const all = prepareExport(cutDesign(filled(d, plan.sets))).sheets.flatMap((s) => s.prints ?? []);
      expect(one).toBeGreaterThan(0);
      expect(all).toHaveLength(one * plan.sets);
    });
});
