// Milestone C5 (SENTENCE_STYLES_PLAN.md): flat pieces — two envelopes, a presentation folder, a gift-card holder.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { pieceCopies } from '../src/model/pack';
import { edgeFeatures } from '../src/model/edgeFeatures';
import { STYLES, chooseStyle, styleListed } from '../src/templates/styles';
import { makes } from '../src/templates/types';
import { foldLay } from '../src/model/crease';
import { buildPieces, netOverlaps } from '../src/model/pieces';
import { applyX, flattenContour } from '../src/geom/vec';
import { matDir, toWorld } from '../src/model/frame';
import { findEdge } from '../src/model/edges';
import type { Design, P2 } from '../src/model/types';

const CARD = MATERIALS[0];
const blocking = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);
const make = (id: string, over: Record<string, number | string> = {}) => generate(templateById(id)!, CARD, { ...defaults(templateById(id)!), ...over });

describe('C5: flat pieces', () => {
  it('a diamond envelope: one piece, four pointed flaps folded over the board, nothing blocking', () => {
    const d = make('envelope', { flaps: 'pointed' });
    expect(blocking(d)).toEqual([]);
    expect(pieceCopies(d)).toHaveLength(1);
    const hs = edgeFeatures(d).filter((h) => h.kind === 'flap');
    expect(hs).toHaveLength(4);
    for (const h of hs) {
      expect(h.out.hinged).toHaveLength(1);
      expect(h.out.hinged[0].angle).toBeGreaterThanOrEqual(175);
    }
    // the closing flap folds last (the least turned: it lies on top)
    const top = hs.find((h) => h.edge === 'e2')!.out.hinged[0].angle!;
    expect(Math.min(...hs.map((h) => h.out.hinged[0].angle!))).toBe(top);
  });

  it('a pocket envelope: a long pocket glued at its sides and a closing flap', () => {
    const d = make('envelope', { flaps: 'pocket', width: 100, height: 160 });
    expect(blocking(d)).toEqual([]);
    const base = d.panels['t:base'];
    const pocket = base.edgeFlaps!.find((f) => f.edge === 'e0')!;
    expect(pocket.len).toBeGreaterThan(0.6 * base.h);
  });

  it('a presentation folder: one piece, a pocket on each cover glued at its outer side, slits for a business card', () => {
    const d = make('folder');
    expect(blocking(d)).toEqual([]);
    expect(pieceCopies(d)).toHaveLength(1);
    const pockets = ['t:pocket-left', 't:pocket-right'].map((id) => d.panels[id]);
    // glued on their outer side (the spine side is left short, so the pockets do not meet in the flat)
    for (const p of pockets) expect(p.edgeFlaps).toHaveLength(1);
    expect(pockets[1].lines!.filter((l) => l.type === 'cut')).toHaveLength(2);
  });

  // A grown fold a few degrees short of flat lays its crease where the mid-planes meet, about t / tan(angle) out:
  // at 3° on card the score lay 9.5 mm outside the cover, the pocket 19 mm out and 79.5 mm tall folded, not 70.
  // Folded flat the crease bends round a half circle (DECISIONS.md, "An acute fold bends"): the net takes its length,
  // π·t/2, with the score in its middle.
  it('a presentation folder\'s pockets fold flat: the score on the cover\'s edge, each pocket as tall as asked, the slits where drawn', () => {
    const off = (s: P2[], q: P2) => Math.abs((s[1].x - s[0].x) * (q.y - s[0].y) - (s[1].y - s[0].y) * (q.x - s[0].x)) / Math.hypot(s[1].x - s[0].x, s[1].y - s[0].y);
    for (const pocket of [40, 70, 110]) {
      const d = make('folder', { pocket });
      expect(blocking(d), `${pocket}`).toEqual([]);
      expect(netOverlaps(d), `${pocket}`).toEqual([]);
      for (const pk of ['t:pocket-left', 't:pocket-right']) {
        const c = Object.values(d.connections).find((x) => x.grown && x.b.panelId === pk)!;
        const C = d.panels[c.a.panelId], P = d.panels[pk];
        const lay = foldLay(d, C, c.a.edge, P, c.b.edge);
        const bend = (Math.PI / 2) * d.material.thickness;
        expect(lay.a).toBeCloseTo(bend, 9);
        expect(lay.score).toBeCloseTo(-bend / 2, 9);
        // in the laid net (one piece, or two when it does not fit the sheet in one): the crease in the bend's middle,
        // just past the cover's edge (a score, or a perforation where the piece lies face down), the pocket beyond the
        // bend and its top edge `pocket` further
        const net = buildPieces(d).find((p) => p.panels.some((q) => q.panelId === pk))!;
        const at = (id: string, q: P2) => applyX(net.panels.find((x) => x.panelId === id)!.xf, q);
        const ce = findEdge(C, c.a.edge)!;
        const edge = [at(C.id, ce.a), at(C.id, ce.b)];
        const crease = net.contours.filter((x) => x.ref?.foldId === c.id).flatMap((x) => flattenContour(x.contour));
        expect(crease.length, `${pocket} ${pk}`).toBeGreaterThan(1);
        for (const q of crease) expect(off(edge, q), `${pocket} ${pk}`).toBeCloseTo(bend / 2, 6);
        for (const q of [{ x: 0, y: 0 }, { x: P.w, y: 0 }]) expect(off(edge, at(pk, q)), `${pocket} ${pk}`).toBeCloseTo(bend, 6);
        for (const q of [{ x: 0, y: P.h }, { x: P.w, y: P.h }]) expect(off(edge, at(pk, q)), `${pocket} ${pk}`).toBeCloseTo(bend + pocket, 6);
        // the slits for a business card (90 × 50, centred 0.55 up the pocket): their lowest point 0.55 · pocket − 25 above the bend
        const slits = net.contours.filter((x) => x.op === 'cut' && x.ref?.panelId === pk && x.ref.detailId).flatMap((x) => flattenContour(x.contour));
        if (pk === 't:pocket-right' && pocket > 45) expect(Math.min(...slits.map((q) => off(edge, q))), `${pocket}`).toBeCloseTo(bend + 0.55 * pocket - 25, 6);
        else expect(slits).toEqual([]);
      }
    }
  });

  it('a presentation folder\'s glue flaps turn under the pockets and stay inside the cover, in a thin card too', () => {
    for (const m of [CARD, { ...CARD, id: 'card-0.3', thickness: 0.3 }]) {
      const d = generate(templateById('folder')!, m, defaults(templateById('folder')!));
      const t = m.thickness;
      for (const [cover, pk] of [['t:cover-left', 't:pocket-left'], ['t:cover-right', 't:pocket-right']]) {
        // heights above the cover's top face: the pocket lies on it, its flap's slab between the cover's back and the pocket's top
        const C = d.panels[cover], n = matDir(C.frame), o = toWorld(C.frame, 0, 0, t);
        const up = (w: number[]) => (w[0] - o[0]) * n[0] + (w[1] - o[1]) * n[1] + (w[2] - o[2]) * n[2];
        const P = d.panels[pk];
        const pocket = [0, P.w].flatMap((x) => [0, P.h].flatMap((y) => [0, t].map((z) => up(toWorld(P.frame, x, y, z)))));
        expect(Math.min(...pocket)).toBeCloseTo(0, 9);
        expect(Math.max(...pocket)).toBeCloseTo(t, 9);
        const flaps = edgeFeatures(d).filter((h) => h.kind === 'flap' && h.panelId === pk).flatMap((h) => h.out.hinged);
        expect(flaps).toHaveLength(1);
        const [f] = flaps;
        expect(f.frame).toBeDefined();
        const hs = f.poly.flatMap((q) => [f.z0, f.z1].map((z) => up(toWorld(f.frame!, q.x, q.y, z))));
        expect(Math.min(...hs), `${m.id} ${pk}`).toBeGreaterThan(-t);
        expect(Math.max(...hs), `${m.id} ${pk}`).toBeLessThanOrEqual(t + 1e-9);
      }
    }
  });

  it('a gift-card holder: one piece folded open, four corner slits for the card', () => {
    const d = make('cardHolder');
    expect(blocking(d)).toEqual([]);
    expect(pieceCopies(d)).toHaveLength(1);
    expect(d.panels['t:face-right'].lines!.filter((l) => l.type === 'cut')).toHaveLength(4);
  });

  it('card only: the four styles are listed on card, and no flat piece is made in corrugated or plywood', () => {
    const p0 = defaults(templateById('box')!);
    for (const id of ['diamondEnvelope', 'pocketEnvelope', 'presFolder', 'giftCardHolder']) {
      const s = STYLES.find((x) => x.id === id)!;
      expect(styleListed(s, CARD, p0, templateById), id).toBe(true);
      const r = chooseStyle(s, CARD, p0, templateById)!;
      expect(blocking(generate(templateById(r.id)!, CARD, r.params)), id).toEqual([]);
      for (const m of MATERIALS.filter((x) => x.kind !== 'card')) expect(makes(templateById(s.structure)!, m)).toBe(false);
    }
  });
});
