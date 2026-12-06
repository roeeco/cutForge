// Milestone C3 (SENTENCE_STYLES_PLAN.md): the crash-lock (auto) bottom.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import polygonClipping from 'polygon-clipping';
import { MATERIALS } from '../src/model/materials';
import { cartonDesign } from '../src/templates/structures/carton';
import { CRASH_LOCK_OFFERED, backAndFront, endId, trayRing } from '../src/model/cartons';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/fix';
import { defaults, templateById } from '../src/templates/registry';
import { listOf, chooseStructure } from '../src/sentence/resolve';
import { pieceCopies } from '../src/model/pack';
import { annotations } from '../src/export/annotate';
import { STYLES, styleListed } from '../src/templates/styles';
import { crashDims } from '../src/model/cartonRules';
import type { Design } from '../src/model/types';

const CARD = MATERIALS[0], CORR = MATERIALS[1], CORR4 = MATERIALS[2];

/** The share of a carton's bottom its folded flaps leave uncovered. */
function uncovered(d: Design): number {
  const t = Object.values(d.trays)[0], end = d.connections[endId(t, 'bottom')], base = d.panels[t.baseId];
  const polys = end.geom!.flaps3d.filter((f) => f.panelId === base.id).map((f) => [f.poly.map((q) => [q.x, q.y] as [number, number])]);
  const u = polygonClipping.union(...(polys as [polygonClipping.Polygon, ...polygonClipping.Polygon[]]));
  // inside the walls (their board stands on the base's edges)
  const k = d.material.thickness + 0.5;
  const inner: polygonClipping.Polygon = [[[k, k], [base.w - k, k], [base.w - k, base.h - k], [k, base.h - k]]];
  const left = polygonClipping.difference(inner, u);
  // what is not covered: at most slivers along the walls
  const area = (mp: polygonClipping.MultiPolygon) => mp.reduce((s, poly) => s + poly.reduce((s2, ring, k) => {
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    return s2 + (k === 0 ? 1 : -1) * Math.abs(a / 2);
  }, 0), 0);
  return area(left) / (base.w * base.h);
}

/** How deep each wall's flap reaches past the bottom crease, by wall. */
function flapDepths(d: Design): Record<string, number> {
  const t = Object.values(d.trays)[0], end = d.connections[endId(t, 'bottom')];
  const out: Record<string, number> = {};
  for (const a of end.geom!.adds) out[a.panelId] = Math.max(out[a.panelId] ?? 0, -Math.min(...a.poly.map((q) => q.y)));
  return out;
}

describe('C3: the crash-lock bottom', () => {
  const d = cartonDesign(CARD, 'tuck', 'crash', 90, 60, 120);
  const t = Object.values(d.trays)[0];
  const end = d.connections[endId(t, 'bottom')];

  it('builds with nothing blocking', () => {
    expect(validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key)).toEqual([]);
  });

  it("each major flap has pacxio's 45° crease from half the side across towards its corner, cut the last 5 mm: a glue web beyond it", () => {
    const { back, front } = backAndFront(d, t);
    for (const w of [back!.wall, front!.wall]) {
      const diag = end.geom!.scores.filter((s) => s.panelId === w && Math.abs(s.a.x - s.b.x) > 1 && Math.abs(s.a.y - s.b.y) > 1);
      expect(diag).toHaveLength(1);
      const dx = Math.abs(diag[0].b.x - diag[0].a.x), dy = Math.abs(diag[0].b.y - diag[0].a.y);
      expect(dx).toBeCloseTo(dy, 6);
      // from half the side (60 / 2) deep to the 5 mm cut by the corner (card)
      expect(dy).toBeCloseTo(30 - 5, 6);
    }
    expect(end.geom!.glueAt).toHaveLength(2);
  });

  it('folded, the flaps cover the whole bottom (no gap over 0.5 mm wide)', () => {
    expect(uncovered(d)).toBeLessThan(0.02);
  });

  it('on card and corrugated, and held back until the patent question is settled: offered (and its styles) only when released', () => {
    const carton = templateById('carton')!;
    const p = chooseStructure(carton, CARD, defaults(carton)).params;
    const pc = chooseStructure(carton, CORR, defaults(carton)).params;
    expect(listOf(carton, CORR, pc, 'bottom').includes('crash')).toBe(CRASH_LOCK_OFFERED);
    expect(listOf(carton, CARD, p, 'bottom').includes('crash')).toBe(CRASH_LOCK_OFFERED);
    const style = STYLES.find((s) => s.id === 'autoBottom')!, rsc = STYLES.find((s) => s.id === 'crashRsc')!;
    expect(styleListed(style, CARD, p, templateById)).toBe(CRASH_LOCK_OFFERED);
    expect(styleListed(rsc, CORR, pc, templateById)).toBe(CRASH_LOCK_OFFERED);
    // slotted flaps are corrugated's
    expect(styleListed(rsc, CARD, p, templateById)).toBe(false);
    expect(rsc.code?.corrugated).toBe('FEFCO 0711');
    // checked against pacxio's FEFCO table (STANDARD_LIBRARY_PLAN.md decision 6)
    expect(rsc.codeChecked).toBe(true);
  });

  it('the glue triangles are named on the cut plan', () => {
    const c = pieceCopies(d)[0];
    expect(annotations(d, c, (id) => id).filter((a) => a.kind === 'glue').length).toBeGreaterThanOrEqual(2);
  });
});

describe("pacxio's crash-lock proportions (PACXIO_PORT_PLAN.md §3.6)", () => {
  it("card: pacxio's autolock (major 0.75 of the depth, step min(4, 0.32·(major − half)), inset 0.2·depth − 2, web 5 and 2 off the corner, sides 1 in 3)", () => {
    const c = crashDims('card', 59.5, 90, 60, 0.5)!;
    expect(c.major).toBeCloseTo(44.625, 6);
    expect(c.half).toBe(30);
    expect(c.step).toBe(4);
    expect(c.inset).toBeCloseTo(9.9, 6);
    expect([c.corner, c.clear, c.relief]).toEqual([5, 2, 0.75]);
    expect(c.taper).toBeCloseTo(1 / 3, 9);
    expect(c.tooth).toBeCloseTo(24.475, 6);
  });

  it("corrugated: pacxio's crashlock_rsc (major 0.8 of the depth, its edge at 5°, web 0.0447·depth + 1.4 and 3 off the corner, sides at 20°)", () => {
    const c = crashDims('corrugated', 108.4, 150, 110, 1.6)!;
    expect(c.major).toBeCloseTo(86.72, 6);
    expect(c.half).toBe(55);
    expect(c.step).toBe(4);
    expect(c.inset).toBeCloseTo(1.3 + 86.72 * Math.tan((5 * Math.PI) / 180), 6);
    expect(c.corner).toBeCloseTo(0.0447 * 108.4 + 1.4, 6);
    expect(c.clear).toBe(3);
    expect(c.taper).toBeCloseTo(Math.tan((20 * Math.PI) / 180), 9);
    // a shallow box keeps the web in one piece: the cut by the corner at least 1 deeper than the web's clearance
    expect(crashDims('corrugated', 34, 50, 36, 1.6)!.corner).toBe(4);
  });

  it("too small for pacxio's (the major past 2·half − clearance − 3), or the majors on the shorter walls: none", () => {
    expect(crashDims('card', 15.5, 25, 16, 0.5)).toBeNull();
    expect(crashDims('corrugated', 148.4, 100, 150, 1.6)).toBeNull();
  });

  for (const [name, m, w, dd] of [['corrugated 1.6', CORR, 150, 110], ['corrugated 4', CORR4, 150, 110]] as const)
    it(`a shipping box with a crash-lock bottom on ${name}: the majors on the front and back, 0.8 of the depth; the sides half deep; clean; the bottom closed`, () => {
      const d = cartonDesign(m, 'rsc', 'crash', w, dd, 90);
      const t = Object.values(d.trays)[0], { back, front } = backAndFront(d, t);
      expect(validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key)).toEqual([]);
      const depth = flapDepths(d), c = crashDims('corrugated', dd - m.thickness, w, dd, m.thickness)!;
      expect(depth[back!.wall]).toBeCloseTo(c.major, 6);
      expect(depth[front!.wall]).toBeCloseTo(c.major, 6);
      for (const r of trayRing(d, t)) if (r.wall !== back!.wall && r.wall !== front!.wall) expect(depth[r.wall]).toBeCloseTo(dd / 2, 6);
      expect(d.connections[endId(t, 'bottom')].geom!.glueAt).toHaveLength(2);
      expect(uncovered(d)).toBeLessThan(0.02);
    });

  it('deeper than wide: the majors move to the longer side walls (pacxio asks L ≥ W), and the bottom still closes', () => {
    const d = cartonDesign(CORR, 'rsc', 'crash', 100, 150, 90);
    const t = Object.values(d.trays)[0], { back, front } = backAndFront(d, t);
    expect(validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key)).toEqual([]);
    const depth = flapDepths(d), c = crashDims('corrugated', 100 - CORR.thickness, 150, 100, CORR.thickness)!;
    expect(depth[back!.wall]).toBeCloseTo(50, 6);
    expect(depth[front!.wall]).toBeCloseTo(50, 6);
    const majors = Object.entries(depth).filter(([k]) => k !== back!.wall && k !== front!.wall);
    expect(majors).toHaveLength(2);
    for (const [, v] of majors) expect(v).toBeCloseTo(c.major, 6);
    expect(uncovered(d)).toBeLessThan(0.02);
  });

  it("a box too small for pacxio's keeps milestone C3's half-depth flaps, clean", () => {
    const d = cartonDesign(CARD, 'tuck', 'crash', 25, 16, 60);
    expect(validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key)).toEqual([]);
    const t = Object.values(d.trays)[0], { back } = backAndFront(d, t);
    expect(flapDepths(d)[back!.wall]).toBeCloseTo(Math.max(8, (16 - CARD.thickness) / 2 - 0.5), 6);
  });
});
