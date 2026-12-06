// PACXIO_PORT_PLAN.md §3.3.4: the roll-end mailer's body (pacxio's `fefco_0427`): side walls folded over at the top,
// their inner layer locked into the base with lugs, the front's and back's ears held between the layers, no glue.
import '../src/templates/registry';
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { earDepth, lugSlot } from '../src/model/cartonRules';
import { allFoldOvers, heldBy } from '../src/model/foldover';
import { hasRollEnds, rollSides, setRollEnds } from '../src/model/rollEnd';
import { findEdge, segInward } from '../src/model/edges';
import { pieceCopies } from '../src/model/pack';
import { annotations } from '../src/export/annotate';
import { buildPieces } from '../src/model/pieces';
import { closureOf, closureStyles, sealOf } from '../src/model/closures';
import { linerRect, pocketOf } from '../src/model/foldover';
import { rollCover } from '../src/model/cartonRules';
import { matDir, toWorld } from '../src/model/frame';
import { v3dot, v3sub } from '../src/geom/v3';
import { segLength } from '../src/model/edges';
import { setClosure } from '../src/model/ops';
import { recognise } from '../src/templates/catalogue';
import { STYLES, styleListed } from '../src/templates/styles';

const [CARD, CORR16] = MATERIALS;
const box = templateById('box')!;

describe("pacxio's roll-end sizes", () => {
  it('ears 0.4 of the inside width, at least 15, at most half of it less 2', () => {
    expect(earDepth(110)).toBeCloseTo(44);
    expect(earDepth(50)).toBeCloseTo(20);
    expect(earDepth(30)).toBeCloseTo(13);
    expect(earDepth(200)).toBeCloseTo(80);
  });
  it('a lug slot max(5, t + 2) across on corrugated (at least 1.75t), max(1, 2t + 0.5) on card', () => {
    expect(lugSlot('corrugated', 1.6)).toBe(5);
    expect(lugSlot('corrugated', 4)).toBeCloseTo(7);
    expect(lugSlot('card', 0.5)).toBeCloseTo(1.5);
  });
});

describe('rolled side walls', () => {
  for (const m of [CORR16, CARD])
    it(`on ${m.id}: ears on the front and back held in the side walls' pockets, lugs through wide slots, clean`, () => {
      const d = generate(box, m, { ...defaults(box), lid: 'hinged', width: 160, depth: 110, height: 45 });
      const tray = Object.keys(d.trays)[0];
      expect(hasRollEnds(d, tray)).toBe(false);
      expect(setRollEnds(d, tray)).toBe(true);
      expect(hasRollEnds(d, tray)).toBe(true);
      const sides = rollSides(d, tray)!;
      const corners = Object.values(d.connections).filter((c) => !c.grown && c.trayId === tray);
      expect(corners.length).toBe(4);
      for (const c of corners) {
        expect(c.kind).toBe('glue');
        // the front or the back carries it, onto a side wall, whose double wall holds it
        expect(sides).toContain(c.b.panelId);
        expect(heldBy(d, c)).toBe(c.b.panelId);
        expect(c.flap).toBeCloseTo(earDepth(d.panels[c.b.panelId].w - 2 * m.thickness), 0);
      }
      // the lock tabs' slots in the base, pacxio's lug slot across
      const base = d.panels[d.trays[tray].baseId];
      for (const fo of allFoldOvers(d)) {
        const pc = Object.values(d.connections).find((c) => c.grown && c.b.panelId === fo.panelId)!;
        const e = findEdge(base, pc.a.edge)!, bi = segInward(e);
        for (const h of fo.g.holes.filter((x) => x.panelId === base.id)) {
          const a = h.poly.map((q) => (q.x - e.a.x) * bi.x + (q.y - e.a.y) * bi.y);
          expect(Math.max(...a) - Math.min(...a)).toBeGreaterThanOrEqual(lugSlot(m.kind, m.thickness) - 1e-6);
        }
      }
      expect(validate(d).map((i) => i.key)).toEqual([]);
      // the word "glue" on the cut plan only on flaps that are glued (on card the back's seam to the base, two pieces): the ears need none
      const glued = Object.values(d.connections).filter((c) => c.kind === 'glue' && !heldBy(d, c)).reduce((n, c) => n + (c.geom?.adds.length ?? 0), 0);
      expect(pieceCopies(d).reduce((n, c) => n + annotations(d, c, (id) => id).filter((a) => a.kind === 'glue').length, 0)).toBe(glued);
      if (m.kind === 'corrugated') expect(glued).toBe(0);
      expect(buildPieces(d).length).toBeGreaterThanOrEqual(1);
    });

  it('a flap is held only by a fold-over locked with tabs, down to the base', () => {
    const d = generate(box, CORR16, { ...defaults(box), lid: 'hinged' });
    const tray = Object.keys(d.trays)[0];
    setRollEnds(d, tray);
    const c = Object.values(d.connections).find((x) => !x.grown && x.trayId === tray)!;
    const S = d.panels[c.b.panelId];
    S.foldOvers![0].lock = 'glue';
    expect(heldBy(d, c)).toBe(null);
  });
});

describe("the roll-end mailer's cover (pacxio's fefco_0427)", () => {
  const mailer = (m: typeof CARD) => {
    const d = generate(box, m, { ...defaults(box), lid: 'hinged', double: 'sides', width: 160, depth: 110, height: 45 });
    const tray = Object.keys(d.trays)[0];
    const lid = Object.keys(d.panels).find((id) => id.endsWith('/top'))!;
    const s = sealOf(d, lid)!;
    return { d, tray, lid, s, c: d.connections[`close:${lid}`] };
  };
  it('offered first, and only, over rolled side walls', () => {
    expect(closureStyles('corrugated', true)[0]).toBe('roll');
    expect(closureStyles('card', true)[0]).toBe('roll');
    expect(closureStyles('corrugated')).not.toContain('roll');
    expect(closureStyles('plywood', true)).toEqual(['rest']);
  });
  for (const m of [CORR16, CARD])
    it(`on ${m.id}: the lid between the rolls, its tuck behind the front with ears in the pockets, its dust flaps inside the rolls`, () => {
      const { d, lid, s, c } = mailer(m);
      const t = m.thickness, clr = m.clearance;
      expect(closureOf(d, lid).style).toBe('roll');
      expect(s.sides.length).toBe(2);
      const L = d.panels[lid], W = d.panels[s.wall], F = d.panels[s.front];
      // narrower than the back wall: between the rolls, a dust flap and the clearance clear of their inner layers
      expect(L.w).toBeLessThan(W.w - 4 * t);
      for (const x of s.sides) {
        const S = d.panels[x.panelId];
        const f = S.foldOvers![0];
        const lr = linerRect(d, S, f)!;
        // the roll's pocket takes the front's (or back's) ear and the tuck's ear
        expect(pocketOf(d, S)).toBeCloseTo(2 * t, 9);
        // the lid's nearer end: the liner's inner face, a dust flap and the clearance in from the wall's outer face
        const ends = [0, L.w].map((x0) => v3dot(v3sub(toWorld(L.frame, x0, 0, 0), S.frame.o), matDir(S.frame)));
        expect(Math.min(...ends.map(Math.abs))).toBeCloseTo(lr.z0 + t + t + clr, 6);
      }
      const g = c.geom!;
      const cover = rollCover(F.h, t, L.h - t, null);
      expect(cover.tuck).toBeCloseTo(F.h - t - 1, 9);
      // the tuck, its two ears and the lid's two dust flaps, all on the lid
      expect(g.adds.filter((a) => a.panelId === lid).length).toBe(5);
      expect(g.adds.every((a) => a.panelId === lid)).toBe(true);
      // the tuck reaches down F.h − t − 1, wider than the lid
      const tuck = g.adds[0].poly;
      expect(Math.max(...tuck.map((q) => q.y)) - L.h).toBeCloseTo(cover.tuck, 6);
      expect(Math.min(...tuck.map((q) => q.x))).toBeLessThan(0);
      expect(Math.max(...tuck.map((q) => q.x))).toBeGreaterThan(L.w);
      // in 3D: each ear in its side wall's pocket, in front of the liner and behind the wall's own ear
      const ears = g.flaps3d.filter((f) => f.planeOf && f.panelId === F.id);
      expect(ears.length).toBe(2);
      for (const e of ears) {
        const S = d.panels[e.planeOf!];
        const lr = linerRect(d, S, S.foldOvers![0])!;
        expect(e.z0).toBeGreaterThanOrEqual(t + t - 1e-6);
        expect(e.z1).toBeLessThanOrEqual(lr.z0 + 1e-6);
        for (const q of e.poly) expect(q.x).toBeGreaterThanOrEqual(-1e-6), expect(q.x).toBeLessThanOrEqual(S.w + 1e-6);
      }
      // each dust flap down inside its roll, between the liner and the lid's end
      const dust = g.flaps3d.filter((f) => f.planeOf && f.panelId !== F.id);
      expect(dust.length).toBe(2);
      for (const f of dust) {
        const S = d.panels[f.planeOf!];
        const lr = linerRect(d, S, S.foldOvers![0])!;
        expect(f.z0).toBeGreaterThanOrEqual(lr.z0 + t - 1e-6);
        expect(f.opensWith).toBe(lid);
        for (const q of f.poly) expect(q.y).toBeGreaterThan(0), expect(q.y).toBeLessThanOrEqual(S.h + 1e-6);
      }
      expect(validate(d).map((i) => i.key)).toEqual([]);
      expect(recognise(d)?.v.id).toBe('rollEnd');
      expect(recognise(d)?.v.style).toBe('rollEndMailer');
    });
  it('the inner layer stops short of the front by the tuck, not of the back', () => {
    const { d, s } = mailer(CORR16);
    const S = d.panels[s.sides[0].panelId];
    const lr = linerRect(d, S, S.foldOvers![0])!;
    const ends = [lr.x0, segLength(lr.e) - lr.x1].sort((a, b) => a - b);
    expect(ends[1] - ends[0]).toBeCloseTo(CORR16.thickness + CORR16.clearance, 6);
  });
  it('another closure on rolled walls: no dust flaps on the rolls, the lip between their inner layers', () => {
    const { d, lid, s } = mailer(CORR16);
    setClosure(d, lid, { style: 'tab' });
    const g = d.connections[`close:${lid}`].geom!;
    expect(g.adds.some((a) => s.sides.some((x) => x.panelId === a.panelId))).toBe(false);
    expect(d.panels[lid].w).toBeCloseTo(d.panels[s.wall].w, 6);
    expect(validate(d).map((i) => i.key)).toEqual([]);
  });
  it('a listed style on card and corrugated, not on plywood', () => {
    const st = STYLES.find((x) => x.id === 'rollEndMailer')!;
    expect(styleListed(st, CARD, defaults(box), templateById)).toBe(true);
    expect(styleListed(st, CORR16, defaults(box), templateById)).toBe(true);
    expect(styleListed(st, MATERIALS.find((x) => x.kind === 'plywood')!, defaults(box), templateById)).toBe(false);
  });
});
