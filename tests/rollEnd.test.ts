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
import { closureOf, closureStyleOf, closureStyles, lockOf, sealOf, tearOf } from '../src/model/closures';
import { linerRect, pocketOf } from '../src/model/foldover';
import { frontLock, mailerTuck, perfCuts, rollCover, tearSeal } from '../src/model/cartonRules';
import { matDir, toWorld } from '../src/model/frame';
import { v3dot, v3sub } from '../src/geom/v3';
import { segLength } from '../src/model/edges';
import { setClosure } from '../src/model/ops';
import { recognise, siblingsOf } from '../src/templates/catalogue';
import { STYLES, styleListed } from '../src/templates/styles';
import { lidGap, lidOn, rolledCap } from '../src/model/lid';
import { capRimOf } from '../src/easy/lid';
import { boxSize } from '../src/model/boxSize';
import { rollMinWall, trayLidFit, trayLidNotch } from '../src/model/cartonRules';
import { trayRing } from '../src/model/cartons';
import { joints } from '../src/model/split';
import { isOutlineShape } from '../src/model/outline';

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

describe("pacxio's other mailers on the rolled tray (mailer_tuck, mailer_front_lock, mailer_tear_seal)", () => {
  it("their sizes, pacxio's", () => {
    const mt = mailerTuck(45);
    expect(mt.tuck).toBeCloseTo(24.75);
    expect(mt.dust).toBeCloseTo(22.5);
    expect(mt.r).toBe(4);
    const k = frontLock(1.6, 45, 110, 150)!;
    expect(k.apron).toBeCloseTo(14.4);
    expect(k.neck).toBeCloseTo(15);
    expect(k.length).toBe(20);
    expect(k.neckLen).toBeCloseTo(5.5);
    expect(k.hook).toBeCloseTo(2.1);
    expect(k.slotH).toBeCloseTo(2.4);
    expect(k.slotW).toBeCloseTo(18.2);
    expect(k.head).toBeGreaterThanOrEqual(k.slotW + 1 - 1e-9);
    expect(frontLock(1.6, 25, 110, 150)).toBe(null);
    const ts = tearSeal(45, 46.6, 1.6, 150)!;
    expect(ts.header).toBeCloseTo(8.1);
    expect(ts.seal).toBe(12);
    expect(tearSeal(30, 31.6, 1.6, 150)).toBe(null);
    expect(perfCuts(0, 20)).toEqual([[2, 5], [7, 10], [12, 15]]);
  });
  it('offered over rolled side walls only', () => {
    expect(closureStyles('corrugated', true)).toEqual(expect.arrayContaining(['lock', 'tear']));
    expect(closureStyles('card', true)).toEqual(expect.arrayContaining(['lock', 'tear']));
    expect(closureStyles('corrugated')).not.toContain('lock');
    expect(closureStyles('card')).not.toContain('tear');
  });
  const mailer = (m: typeof CARD, close: string, height = 45) => {
    const d = generate(box, m, { ...defaults(box), lid: 'hinged', double: 'sides', close, width: 160, depth: 110, height });
    const lid = Object.keys(d.panels).find((id) => id.endsWith('/top'))!;
    const s = sealOf(d, lid)!;
    return { d, lid, s, g: d.connections[`close:${lid}`].geom!, L: d.panels[lid], F: d.panels[s.front], W: d.panels[s.wall] };
  };
  for (const m of [CORR16, CARD]) {
    const t = m.thickness;
    it(`on ${m.id}: the inner tuck, between the rolls, 2 in from the lid's ends, its dust flaps inside the rolls`, () => {
      const { d, s, g, L, W, F } = mailer(m, 'tuck');
      expect(closureStyleOf(d, s, closureOf(d, L.id))).toBe('tuck');
      expect(L.w).toBeLessThan(W.w - 4 * t);
      expect(L.h).toBeCloseTo(s.yIn, 6);
      expect(F.h).toBeCloseTo(W.h, 6);
      expect(g.adds.length).toBe(3);
      const tuck = g.adds[0].poly;
      expect(Math.min(...tuck.map((q) => q.x))).toBeCloseTo(2, 6);
      expect(Math.max(...tuck.map((q) => q.x))).toBeCloseTo(L.w - 2, 6);
      expect(Math.max(...tuck.map((q) => q.y)) - L.h).toBeCloseTo(mailerTuck(W.h - t).tuck, 6);
      expect(g.flaps3d.filter((f) => f.planeOf).length).toBe(2);
      expect(validate(d).map((i) => i.key)).toEqual([]);
      expect(recognise(d)?.v.style).toBe('tuckMailer');
    });
    it(`on ${m.id}: the front lock, an apron outside the front and two tabs through slots in it`, () => {
      const { d, s, g, L, W, F } = mailer(m, 'lock');
      const k = lockOf(d, s)!;
      expect(closureStyleOf(d, s, closureOf(d, L.id))).toBe('lock');
      // past the front by the apron's board and pacxio's gap; the front a board lower, the lid resting on it
      expect(L.h).toBeCloseTo(s.yOut + t + 0.5, 6);
      expect(F.h).toBeCloseTo(W.h - t, 6);
      // the apron, its two tabs and the two dust flaps
      expect(g.adds.length).toBe(5);
      expect(Math.max(...g.adds[0].poly.map((q) => q.y)) - L.h).toBeCloseTo(k.apron, 6);
      // the slots in the front, rounded, as wide and high as pacxio's, under the front's top by its least web
      const holes = g.holes.filter((h) => h.panelId === F.id);
      expect(holes.length).toBe(2);
      for (const h of holes) {
        const xs = h.poly.map((q) => q.x), ys = h.poly.map((q) => q.y);
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(k.slotW, 3);
        expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(k.slotH, 3);
        expect(F.h - Math.max(...ys)).toBeGreaterThan(1);
      }
      // in 3D the tabs lie level with the lid, a slot's height down the front, through it
      const tabs = g.flaps3d.filter((f) => f.planeOf === L.id);
      expect(tabs.length).toBe(2);
      for (const f of tabs) {
        expect(f.z1).toBeCloseTo(k.apron, 6);
        const ys = f.poly.map((q) => q.y);
        expect(Math.min(...ys)).toBeLessThan(s.yIn);
        expect(Math.max(...ys)).toBeGreaterThan(s.yOut);
      }
      expect(validate(d).map((i) => i.key)).toEqual([]);
      expect(recognise(d)?.v.style).toBe('lockMailer');
    });
    it(`on ${m.id}: the tear-off seal, a flap, a perforated strip and a sticky pad outside the front`, () => {
      const { d, s, g, L, W, F } = mailer(m, 'tear');
      const k = tearOf(d, s)!;
      expect(closureStyleOf(d, s, closureOf(d, L.id))).toBe('tear');
      expect(L.h).toBeCloseTo(s.yOut + t, 6);
      expect(F.h).toBeCloseTo(W.h - t, 6);
      expect(g.adds.length).toBe(3);
      const seal = g.adds[0].poly;
      expect(Math.max(...seal.map((q) => q.y)) - L.h).toBeCloseTo(k.header + k.tear + k.seal, 6);
      // its pull tab past the lid's end
      expect(Math.min(...seal.map((q) => q.x))).toBeCloseTo(-k.pull, 3);
      // two perforations across the lid, pacxio's cuts and bridges; the adhesive strip named on the pad
      expect(g.lines!.length).toBe(2 * perfCuts(0, L.w).length);
      expect(new Set(g.lines!.map((l) => +l.a.y.toFixed(6)))).toEqual(new Set([+(L.h + k.header).toFixed(6), +(L.h + k.header + k.tear).toFixed(6)]));
      expect(g.glueAt!.length).toBe(1);
      // in 3D it hangs outside the front
      const out = g.flaps3d.find((f) => f.panelId === F.id && !f.planeOf)!;
      expect(out.z1).toBeLessThanOrEqual(1e-6);
      expect(validate(d).map((i) => i.key)).toEqual([]);
      expect(recognise(d)?.v.style).toBe('tearMailer');
    });
  }
  it("a box too low for the front lock or the tear-off seal: the word does not offer it, the lid tucks in", () => {
    const { d, s, L, F, W } = mailer(CORR16, 'lock', 25);
    expect(closureStyleOf(d, s, closureOf(d, L.id))).toBe('tuck');
    expect(L.h).toBeCloseTo(s.yIn, 6);
    expect(F.h).toBeCloseTo(W.h, 6);
    expect(validate(d).map((i) => i.key)).toEqual([]);
    const close = box.params.find((p) => p.key === 'close')!;
    const p = { ...defaults(box), lid: 'hinged', double: 'sides', height: 25 };
    expect(close.allowed!('lock', p, CORR16)).toBe(false);
    expect(close.allowed!('tear', p, CORR16)).toBe(false);
    expect(close.allowed!('tuck', p, CORR16)).toBe(true);
    expect(close.allowed!('lock', { ...p, height: 45 }, CORR16)).toBe(true);
  });
  it('the four mailers side by side in the variant row, whichever is picked', () => {
    for (const close of ['roll', 'tuck', 'lock', 'tear']) {
      const d = generate(box, CORR16, { ...defaults(box), lid: 'hinged', double: 'sides', close });
      expect(siblingsOf(d).map((s) => s.v.id)).toEqual(['rollEnd', 'rollTuck', 'rollLock', 'rollTear']);
    }
  });
  it('listed styles on card and corrugated, not on plywood', () => {
    for (const id of ['tuckMailer', 'lockMailer', 'tearMailer']) {
      const st = STYLES.find((x) => x.id === id)!;
      expect(styleListed(st, CARD, defaults(box), templateById)).toBe(true);
      expect(styleListed(st, CORR16, defaults(box), templateById)).toBe(true);
      expect(styleListed(st, MATERIALS.find((x) => x.kind === 'plywood')!, defaults(box), templateById)).toBe(false);
    }
  });
});

// PACXIO_PORT_PLAN.md §3.3.5: pacxio's tray_lid (FEFCO 0330), base and lid both 0422 trays: a cap over rolled side
// walls rolled too, grown for its liners, pacxio's fit, a thumb notch in its single walls when it reaches the table
describe('the rolled two-piece box', () => {
  it("pacxio's sizes: the fit max(1, t) across, the notch min(12, 0.4 of the lid less its board), the least wall", () => {
    expect(trayLidFit(0.5)).toBeCloseTo(0.5);
    expect(trayLidFit(1.6)).toBeCloseTo(0.8);
    expect(trayLidFit(4)).toBeCloseTo(2);
    expect(trayLidNotch(48.2, 1.6, 170)).toBeCloseTo(12);
    expect(trayLidNotch(20, 0.5, 100)).toBeCloseTo(7.8);
    // under 5, or as wide as the wall: none
    expect(trayLidNotch(12.5, 0.5, 100)).toBeNull();
    expect(trayLidNotch(48.2, 1.6, 20)).toBeNull();
    expect(rollMinWall(0.5)).toBeCloseTo(15.02, 2);
  });
  for (const m of [CORR16, CARD])
    it(`on ${m.id}: the cap's side walls rolled, its liners clear the box by pacxio's fit, notched, no glue, named`, () => {
      const d = generate(box, m, { ...defaults(box), lid: 'liftoff', double: 'sides', width: 160, depth: 110, height: 45 });
      expect(validate(d).map((i) => i.key)).toEqual([]);
      const tray = Object.values(d.trays).find((t) => !t.lidOf)!;
      const cap = lidOn(d, tray.id)!;
      expect(hasRollEnds(d, tray.id)).toBe(true);
      expect(hasRollEnds(d, cap.id)).toBe(true);
      const B = d.panels[tray.baseId], C = d.panels[cap.baseId];
      const t = m.thickness, fit = trayLidFit(t);
      const rc = rolledCap(d, C)!;
      // a liner and the pocket its ears lie in
      expect(rc.liner).toBeCloseTo(2 * t);
      expect(rc.fit).toBeCloseTo(fit);
      // the cap's walls stand on its top inside its edge: between its liners (across) and its walls (along), the box's
      // outside and the fit on each side
      expect(C.w - 2 * t - 2 * rc.liner - B.w).toBeCloseTo(2 * fit);
      expect(C.h - 2 * t - B.h).toBeCloseTo(2 * fit);
      // as deep as the box and a board, whatever the lid's depth word says: it reaches the table (pacxio's default)
      expect(cap.height).toBeCloseTo(tray.height + t);
      // every corner of the cap an ear its rolled side walls hold
      const sides = rollSides(d, cap.id)!;
      const corners = Object.values(d.connections).filter((c) => !c.grown && c.trayId === cap.id);
      expect(corners.length).toBe(4);
      for (const c of corners) expect(heldBy(d, c)).toBe(c.b.panelId);
      expect(sides).toEqual(expect.arrayContaining(corners.map((c) => c.b.panelId)));
      // no glue joint anywhere
      expect(joints(d)).toBe(0);
      // a half-round notch at the middle of the front's and the back's free edges
      for (const r of trayRing(d, cap)) {
        const P = d.panels[r.wall];
        const notch = P.details.filter((x) => x.op === 'cut');
        if (r.edge === 'e1' || r.edge === 'e3') {
          expect(notch.length).toBe(0);
          continue;
        }
        expect(notch.length).toBe(1);
        expect(notch[0].cx).toBeCloseTo(P.w / 2);
        expect(notch[0].cy).toBeCloseTo(P.h);
        expect(notch[0].w / 2).toBeCloseTo(trayLidNotch(cap.height, t, P.w)!);
        expect(isOutlineShape(P, notch[0].id)).toBe(true);
      }
      expect(recognise(d)?.v.id).toBe('rolledTwoPiece');
      expect(recognise(d)?.v.style).toBe('rolledTwoPiece');
    });
  it("a box too low for the cap's ears keeps a shallow cap, not rolled: its outline as any cap, a tray with a lid", () => {
    const d = generate(box, CORR16, { ...defaults(box), lid: 'liftoff', double: 'sides', width: 160, depth: 110, height: 15 });
    const tray = Object.values(d.trays).find((t) => !t.lidOf)!;
    const cap = lidOn(d, tray.id)!;
    expect(tray.height).toBeLessThan(rollMinWall(CORR16.thickness));
    expect(hasRollEnds(d, tray.id)).toBe(true);
    expect(hasRollEnds(d, cap.id)).toBe(false);
    expect(capRimOf(d, tray.id)).toBe('shallow');
    const B = d.panels[tray.baseId], C = d.panels[cap.baseId];
    expect(C.w - B.w).toBeCloseTo(2 * lidGap(d, tray));
    for (const r of trayRing(d, cap)) expect(d.panels[r.wall].details.length).toBe(0);
    expect(recognise(d)?.v.id).toBe('trayLid');
  });
  it("the lid's depth word stays plywood's; over rolled side walls it is not in the sentence (the cap is as deep as the box)", () => {
    const rim = box.params.find((p) => p.key === 'rim')!;
    const p = { ...defaults(box), lid: 'liftoff', double: 'sides' };
    const ply = MATERIALS.find((x) => x.kind === 'plywood')!;
    expect(rim.allowed!('full', p, CORR16)).toBe(false);
    expect(rim.allowed!('full', p, ply)).toBe(true);
    expect(rim.when!(p, CORR16)).toBe(false);
    expect(rim.when!(p, CARD)).toBe(false);
    expect(rim.when!({ ...p, double: 'none' }, CORR16)).toBe(true);
    expect(rim.when!(p, ply)).toBe(true);
  });
  it('listed on card and corrugated, not on plywood; offered beside a tray with a lid', () => {
    const st = STYLES.find((x) => x.id === 'rolledTwoPiece')!;
    expect(styleListed(st, CARD, defaults(box), templateById)).toBe(true);
    expect(styleListed(st, CORR16, defaults(box), templateById)).toBe(true);
    expect(styleListed(st, MATERIALS.find((x) => x.kind === 'plywood')!, defaults(box), templateById)).toBe(false);
    const d = generate(box, CORR16, { ...defaults(box), lid: 'liftoff' });
    expect(siblingsOf(d).map((s) => s.v.id)).toContain('rolledTwoPiece');
  });
  it("the roll-end mailer's ears are not counted as glue joints", () => {
    const d = generate(box, CORR16, { ...defaults(box), lid: 'hinged', double: 'sides' });
    expect(joints(d)).toBe(0);
  });
});

// PACXIO_PORT_PLAN.md §3.3.5: pacxio's drawer, its tray a 0422 tray rolled in the direction it pulls, in its sleeve
describe('the rolled drawer', () => {
  const drawer = templateById('drawer')!;
  for (const m of [CARD, CORR16])
    it(`on ${m.id}: the front and the back rolled, the sides' ears held in them, the sleeve as before, named`, () => {
      const plainD = generate(drawer, m, defaults(drawer));
      const d = generate(drawer, m, { ...defaults(drawer), double: 'ends' });
      expect(validate(d).map((i) => i.key)).toEqual([]);
      const tray = Object.values(d.trays).find((t) => t.base !== 'open')!;
      expect(hasRollEnds(d, tray.id, true)).toBe(true);
      expect(hasRollEnds(d, tray.id)).toBe(false);
      const ends = rollSides(d, tray.id, true)!;
      const corners = Object.values(d.connections).filter((c) => !c.grown && c.trayId === tray.id);
      expect(corners.length).toBe(4);
      for (const c of corners) {
        expect(ends).toContain(c.b.panelId);
        expect(heldBy(d, c)).toBe(c.b.panelId);
        expect(c.flap).toBeCloseTo(earDepth(d.panels[c.b.panelId].w - 2 * m.thickness), 0);
      }
      // the rolls are inside, the inside as stated between them (7 December 2026): the drawer's inside the plain drawer's,
      // its outside deeper by the rolls, and its sleeve as much longer
      const plainTray = Object.values(plainD.trays).find((t) => t.base !== 'open')!.id;
      expect(boxSize(d, tray.id, 'inside')).toEqual(boxSize(plainD, plainTray, 'inside'));
      const o = boxSize(d, tray.id, 'outside')!, po = boxSize(plainD, plainTray, 'outside')!;
      expect(o.w).toBeCloseTo(po.w, 6);
      expect(o.d).toBeGreaterThan(po.d);
      const shell = (x: typeof d) => Object.values(x.trays).find((t) => t.base === 'open')!;
      expect(d.panels[shell(d).baseId].w).toBeCloseTo(plainD.panels[shell(plainD).baseId].w, 6);
      expect(d.panels[shell(d).baseId].h).toBeCloseTo(plainD.panels[shell(plainD).baseId].h, 6);
      // (the sleeve runs the drawer's depth: as much longer)
      expect(shell(d).height - shell(plainD).height).toBeCloseTo(o.d - po.d, 6);
      // no glue in the drawer: only the sleeve's
      expect(joints(d)).toBe(Object.values(d.connections).filter((c) => c.kind === 'glue' && c.trayId !== tray.id).length);
      expect(recognise(d)?.v.id).toBe('rolledDrawer');
      expect(siblingsOf(d).map((s) => s.v.id)).toEqual(['drawer', 'rolledDrawer']);
      expect(siblingsOf(plainD).map((s) => s.v.id)).toEqual(['drawer', 'rolledDrawer']);
    });
  it('the word on card and corrugated; not with a finger notch in the front, nor where the flutes would crack', () => {
    const w = drawer.params.find((p) => p.key === 'double')!;
    const p = defaults(drawer);
    const ply = MATERIALS.find((x) => x.kind === 'plywood')!;
    expect(w.when!(p, CARD)).toBe(true);
    expect(w.when!(p, ply)).toBe(false);
    expect(w.allowed!('ends', p, CARD)).toBe(true);
    expect(w.allowed!('ends', { ...p, finger: 'notch' }, CARD)).toBe(false);
    expect(w.why!('ends', { ...p, finger: 'notch' }, CARD)).toBe('sen.why.rolledNotch');
    expect(w.allowed!('ends', p, MATERIALS.find((x) => x.id === 'corr-4')!)).toBe(false);
    const st = STYLES.find((x) => x.id === 'rolledDrawer')!;
    expect(styleListed(st, CARD, defaults(drawer), templateById)).toBe(true);
    expect(styleListed(st, CORR16, defaults(drawer), templateById)).toBe(true);
    expect(styleListed(st, ply, defaults(drawer), templateById)).toBe(false);
  });
});
