// PACXIO_PORT_PLAN.md §3 step 2: pacxio's glue proportions. A tube's glued side seam (its manufacturer's joint): on
// card 15 wide, a carton's cut back 5 at its ends, a sleeve's set in 2 and bevelled 15°; on corrugated 35 (40 on double
// wall), at most half its wall, set in a board and bevelled 15°. A sealed end: the front's and the back's flaps
// overlapping by 10 and glued there, the sides' half the depth, every flap relieved 1.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseStyle, styleById } from '../src/templates/styles';
import { cartonDesign } from '../src/templates/structures/carton';
import { JOINT, SEAL, sealMajor, sealMinor, tubeJoint } from '../src/model/cartonRules';
import { tubeSeam } from '../src/model/seams';
import { flapWhy, flapWidth } from '../src/model/jointDefaults';
import { backAndFront, endId, trayRing } from '../src/model/cartons';
import { setConnection, solve } from '../src/model/ops';
import { matDir } from '../src/model/frame';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { recognise } from '../src/templates/catalogue';
import type { Connection, Design, MaterialProfile } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5'), C16 = mat('corr-1.6'), C4 = mat('corr-4');
const CARTON = templateById('carton')!;
const clean = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);
const styled = (id: string, m: MaterialProfile) => generate(CARTON, m, chooseStyle(styleById(id)!, m, defaults(CARTON), templateById)!.params);
const seam = (d: Design) => Object.values(d.connections).find((c) => c.kind === 'glue' && !c.grown && d.trays[c.trayId!]?.base === 'open')!;
const flapPoly = (c: Connection) => c.geom!.adds[0].poly;
/** The flap's depth and, along its crease, how far in its base starts and its far edge starts. */
function shape(c: Connection) {
  const q = flapPoly(c);
  // the flap off a vertical edge: x out from the crease, y along it
  const x0 = q[0].x, depth = Math.max(...q.map((p) => Math.abs(p.x - x0)));
  const ys = q.map((p) => p.y);
  const base = q.filter((p) => Math.abs(p.x - x0) < 1e-6).map((p) => p.y), far = q.filter((p) => Math.abs(p.x - x0) > depth - 1e-6).map((p) => p.y);
  // the wall's edge starts at y = 0
  return { depth, lo: Math.min(...ys), inset: Math.min(...base), baseLen: Math.max(...base) - Math.min(...base), farIn: Math.min(...far) - Math.min(...base) };
}
/** A corrugated carton's side seam turned to glue (its default is tabs and slots). */
function glued(m: MaterialProfile) {
  const d = styled('rsc', m);
  // the side seam: glued by default on corrugated board too since 6 December 2026 (it took tabs before)
  const c = Object.values(d.connections).find((x) => !x.grown && (x.kind === 'tabslot' || x.kind === 'glue') && d.trays[x.trayId!]?.base === 'open')!;
  if (c.kind !== 'glue') setConnection(d, c.id, { kind: 'glue' });
  solve(d);
  return d;
}

describe('tubeJoint: a tube’s glued side seam (pacxio’s manufacturer’s joint)', () => {
  const tan15 = Math.tan((15 * Math.PI) / 180);
  it('card: 15, at most the wall less 2; a carton’s cut back 5, a sleeve’s set in 2 and bevelled 15°', () => {
    const carton = tubeJoint('card', 0.5, 56, true), sleeve = tubeJoint('card', 0.5, 56, false);
    expect([carton.depth, carton.inset, carton.taper(15)]).toEqual([15, 0, JOINT.bevel]);
    expect([sleeve.depth, sleeve.inset]).toEqual([15, 2]);
    expect(sleeve.taper(15)).toBeCloseTo(15 * tan15, 9);
    expect(tubeJoint('card', 0.5, 12, true).depth).toBe(10);
    expect(tubeJoint('card', 0.5, 4, true).depth).toBe(JOINT.least);
  });
  it('corrugated: 35 (40 on double wall), at most half the wall, set in a board and bevelled 15°', () => {
    const j = tubeJoint('corrugated', 1.6, 100, true);
    expect([j.depth, j.inset]).toEqual([35, 1.6]);
    expect(j.taper(35)).toBeCloseTo(35 * tan15, 9);
    expect(tubeJoint('corrugated', 1.6, 58, true).depth).toBe(29);
    expect(tubeJoint('corrugated', 7, 200, false).depth).toBe(40);
  });
});

describe('the side seam of a card carton and a card sleeve', () => {
  it('a carton: 15 deep, its ends cut back 5 to the corners; the joint card names the rule', () => {
    for (const d of [styled('rte', CARD), styled('sealed', CARD)]) {
      expect(clean(d)).toEqual([]);
      const c = seam(d), s = shape(c);
      expect(s.depth).toBeCloseTo(15, 6);
      expect(s.inset).toBeCloseTo(0, 6);
      expect(s.farIn).toBeCloseTo(JOINT.bevel, 6);
      expect(flapWidth(d, c)).toBe(15);
      expect(flapWhy(d, c)).toBe('conn.flapWhy.carton');
    }
  });
  it('a sleeve (open at both ends): set in 2 from each end and bevelled 15°', () => {
    const d = styled('openSleeve', CARD);
    expect(clean(d)).toEqual([]);
    const c = seam(d), s = shape(c);
    expect(s.depth).toBeCloseTo(15, 6);
    expect(s.inset).toBeCloseTo(2, 6);
    expect(s.farIn).toBeCloseTo(15 * Math.tan((15 * Math.PI) / 180), 6);
    expect(flapWhy(d, c)).toBe('conn.flapWhy.sleeve');
  });
  it('the drawer box’s sleeve likewise', () => {
    const def = templateById('drawer')!;
    const d = generate(def, CARD, defaults(def));
    const c = seam(d);
    expect(tubeSeam(d, c)?.inset).toBe(2);
    expect(shape(c).depth).toBeCloseTo(15, 6);
  });
  it('a flap width given (on the joint or for the design) wins, its ends still the rule’s; no reason then', () => {
    const d = styled('rte', CARD);
    const c = seam(d);
    setConnection(d, c.id, { flap: 20 });
    solve(d);
    expect(shape(d.connections[c.id]).depth).toBeCloseTo(20, 6);
    expect(shape(d.connections[c.id]).farIn).toBeCloseTo(JOINT.bevel, 6);
    expect(flapWhy(d, d.connections[c.id])).toBeNull();
    const e = styled('rte', CARD);
    e.joints = { ...e.joints, card: { ...e.joints?.card, flap: 12 } };
    solve(e);
    expect(shape(seam(e)).depth).toBeCloseTo(12, 6);
    expect(flapWhy(e, seam(e))).toBeNull();
  });
  it('a glued corner of a tray with a base is no side seam: the material’s flap, tapered 45°', () => {
    const def = templateById('box')!;
    const d = generate(def, CARD, defaults(def));
    const c = Object.values(d.connections).find((x) => x.kind === 'glue' && !x.grown);
    if (!c) return;
    expect(tubeSeam(d, c)).toBeNull();
    expect(flapWhy(d, c)).toBeNull();
  });
});

describe('the corrugated manufacturer’s joint (FEFCO 0201’s), when the side seam is glued', () => {
  for (const m of [C16, C4])
    it(`on ${m.id}: 35 or half the side, set in a board's thickness, bevelled 15°; clean`, () => {
      const d = glued(m);
      expect(clean(d)).toEqual([]);
      const c = seam(d), s = shape(c);
      const R = d.panels[c.b.panelId];
      expect(s.depth).toBeCloseTo(Math.min(JOINT.corr, R.w / 2), 6);
      expect(s.inset).toBeCloseTo(m.thickness, 6);
      expect(flapWhy(d, c)).toBe('conn.flapWhy.corr');
    });
});

describe('the sealed end (after pacxio’s seal_end)', () => {
  for (const m of [CARD, C16])
    it(`on ${m.id}: the front's and back's flaps overlapping by 10, the sides' half the depth, each relieved 1`, () => {
      const d = styled('sealed', m);
      expect(clean(d)).toEqual([]);
      expect(recognise(d)?.v.id).toBe('sealed');
      const t = Object.values(d.trays)[0];
      const { back, front } = backAndFront(d, t);
      const F = d.panels[front!.wall], B = d.panels[back!.wall], tW = m.thickness;
      const n = matDir(F.frame);
      const width = F.w, depth = Math.abs((B.frame.o[0] - F.frame.o[0]) * n[0] + (B.frame.o[1] - F.frame.o[1]) * n[1] + (B.frame.o[2] - F.frame.o[2]) * n[2]) - tW;
      for (const end of ['top', 'bottom'] as const) {
        const g = d.connections[endId(t, end)].geom!;
        // each flap's reach out from its wall's edge (its base drawn 0.01 into the wall)
        const reach = (id: string) => g.adds.filter((a) => a.panelId === id).map((a) => Math.max(...a.poly.map((q) => q.y)) - Math.min(...a.poly.map((q) => q.y)) - 0.01);
        expect(reach(F.id)[0]).toBeCloseTo(sealMajor(depth), 6);
        expect(reach(B.id)[0]).toBeCloseTo(sealMajor(depth), 6);
        expect(2 * sealMajor(depth) - depth).toBeCloseTo(SEAL.overlap, 6);
        for (const r of trayRing(d, t).filter((r) => r.wall !== F.id && r.wall !== B.id)) expect(reach(r.wall)[0]).toBeCloseTo(sealMinor(width - 2 * tW, depth), 6);
        // relieved 1 at each end along its wall
        const fx = g.adds.find((a) => a.panelId === F.id)!.poly.map((q) => q.x);
        expect(Math.min(...fx)).toBeCloseTo(SEAL.relief, 6);
        expect(Math.max(...fx)).toBeCloseTo(F.w - SEAL.relief, 6);
        // the glue band marked on the back's flap
        expect(g.glueAt?.map((x) => x.panelId)).toEqual([B.id]);
      }
    });
  it('the sides’ flaps reach half the inside width less 1 on a narrow box', () => {
    expect(sealMinor(40, 100)).toBe(19);
    expect(sealMinor(100, 40)).toBe(20);
  });
  it('a carton built from words: a sealed end both ways is the named style', () => {
    const d = cartonDesign(CARD, 'seal', 'seal', 80, 55, 100);
    expect(clean(d)).toEqual([]);
    expect(recognise(d)?.v.id).toBe('sealed');
  });
});
