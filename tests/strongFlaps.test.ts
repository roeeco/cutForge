// STRONG_FLAPS.md: glue flaps have square ends where nothing is in the way, and regular ones where a corner would meet something.
import { describe, expect, it } from 'vitest';
import type { Connection, Design } from '../src/model/types';
import { addDetail, setConnection, solve } from '../src/model/ops';
import { foldIssues } from '../src/model/foldChecks';
import { netOverlaps } from '../src/model/pieces';
import { validate } from '../src/model/validate';
import { parseProject, serializeProject } from '../src/model/serialize';
import { defaults, generate, templateById } from '../src/templates/registry';
import { flapRadius } from '../src/model/strongFlaps';
import { gluedArea } from '../src/templates/stronger';
import { CUSTOM_MATERIALS, customPackages } from './customPackages';
import { loadFonts } from './fuzz/gen';

loadFonts();
const [CARD, CORR] = CUSTOM_MATERIALS;
// (made once: a material's packages take a second or two)
const packages = new Map(CUSTOM_MATERIALS.map((m) => [m.id, customPackages(m)]));
const find = (m: typeof CARD, name: string): Design => structuredClone(packages.get(m.id)!.find((p) => p.name.startsWith(name))!.design);
const set = (d: Design, on: boolean | undefined): Design => {
  const x = structuredClone(d);
  if (on === undefined) delete x.strongFlaps;
  else x.strongFlaps = on;
  solve(x);
  return x;
};
const glued = (d: Design): Connection[] => Object.values(d.connections).filter((c) => c.kind === 'glue' && !c.broken && !!c.geom?.flaps3d.length);
const squares = (d: Design) => glued(d).filter((c) => c.geom!.square).length;
const shapes = (d: Design) => JSON.stringify(glued(d).map((c) => [c.id, c.geom!.adds, c.geom!.flaps3d]));

describe('strong glue flaps', () => {
  it('a new box has them at every corner, as deep as before and glued over more', () => {
    for (const m of CUSTOM_MATERIALS) {
      const d = find(m, 'open'), a = set(d, false), b = set(d, true);
      expect(d.strongFlaps).toBe(true);
      expect(squares(b)).toBe(glued(b).length);
      expect(gluedArea(b)).toBeGreaterThan(gluedArea(a) * 1.04);
      const depth = (x: Design) => glued(x).map((c) => { const xs = c.geom!.flaps3d[0].poly; return Math.round(Math.max(Math.max(...xs.map((q) => q.x)) - Math.min(...xs.map((q) => q.x))) * 100); });
      expect(depth(b)).toEqual(depth(a));
    }
  });

  it('a design saved before keeps its flaps, and can be given them', () => {
    const old = set(find(CARD, 'open'), undefined);
    expect(squares(old)).toBe(0);
    const back = parseProject(serializeProject(old));
    solve(back);
    expect(shapes(back)).toBe(shapes(old));
    expect(squares(set(back, true))).toBe(4);
  });

  it('on a hexagon, whose walls lie close on the sheet, only the free end is square', () => {
    for (const m of CUSTOM_MATERIALS) {
      const d = set(find(m, 'hexagon'), true), g = glued(d);
      expect(g.map((c) => c.geom!.square)).toEqual(g.map(() => 'some'));
      expect(gluedArea(d)).toBeGreaterThan(gluedArea(set(d, false)) * 1.02);
    }
  });

  it('the free corners are a little round, as cut and as folded, and the crease stays', () => {
    expect([5, 10, 15, 40].map(flapRadius)).toEqual([1, 2, 3, 3]);
    for (const m of CUSTOM_MATERIALS) {
      const a = set(find(m, 'open'), false), b = set(a, true);
      for (const c of glued(b)) {
        const flat = c.geom!.adds[0].poly, up = c.geom!.flaps3d[0].poly, was = a.connections[c.id].geom!;
        expect(flat.length).toBeGreaterThan(6);
        expect(up.length).toBe(flat.length);
        // no turn sharper than an arc's step, but at the crease
        const turn = (p: { x: number; y: number }[], i: number) => { const n = p.length, [u, v, w] = [p[(i + n - 1) % n], p[i], p[(i + 1) % n]]; const t = Math.atan2(w.y - v.y, w.x - v.x) - Math.atan2(v.y - u.y, v.x - u.x); return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))); };
        for (const p of [flat, up]) for (let i = 1; i < p.length - 1; i++) expect(turn(p, i)).toBeLessThan(0.6);
        expect(was.adds[0].poly.length).toBe(4);
      }
    }
  });

  it('where a lid\'s tuck comes down, on the front corners, only the end under it is cut back', () => {
    const d = set(find(CORR, 'hingedLid'), true), kinds = glued(d).map((c) => c.geom!.square);
    expect(kinds).toContain('some');
    expect(kinds).not.toContain(undefined);
  });

  it('an end whose corner would cover a hole goes back, and no other', () => {
    const d = set(find(CARD, 'open'), true), c = glued(d)[0], f = c.geom!.flaps3d[0], plain = set(d, false).connections[c.id].geom!.flaps3d[0].poly;
    // a hole in the corner the square flap takes and the regular one leaves
    const far = f.poly[1], was = plain[1], cx = far.x, cy = (far.y + was.y) / 2 + (far.y - was.y) * 0.25;
    addDetail(d, f.panelId, 'circle', 'cut', cx, cy, 3, 0);
    solve(d);
    expect(d.connections[c.id].geom!.square).toBe('some');
    expect(glued(d).filter((x) => x.geom!.square === 'all').length).toBe(glued(d).length - 1);
  });

  it('two that only touch what stands beside them stay strong, all alike (a stand\'s supports)', () => {
    for (const m of [CARD, CORR]) {
      const t = templateById('stand')!, d = generate(t, m, defaults(t));
      const ends = glued(d).filter((c) => /support\d.*side/.test(c.id));
      expect(ends.length).toBe(6);
      expect(ends.every((c) => c.geom!.square === 'all'), m.id).toBe(true);
    }
  });

  it('one joint can be kept regular, and given back', () => {
    const d = set(find(CARD, 'open'), true), id = glued(d)[0].id;
    setConnection(d, id, { flapSquare: false });
    solve(d);
    expect(d.connections[id].geom!.square).toBeUndefined();
    expect(squares(d)).toBe(3);
    const back = parseProject(serializeProject(d));
    expect(back.connections[id].flapSquare).toBe(false);
    setConnection(d, id, { flapSquare: undefined });
    solve(d);
    expect(squares(d)).toBe(4);
  });

  for (const m of CUSTOM_MATERIALS)
    it(`bring no new warning and no overlap on the sheet, and settle: ${m.id}`, () => {
      const said = (d: Design) => {
        const n = new Map<string, number>();
        for (const x of [...validate(d), ...foldIssues(d)]) n.set(x.key, (n.get(x.key) ?? 0) + 1);
        return n;
      };
      for (const p of packages.get(m.id)!) {
        const a = set(p.design, false), b = set(p.design, true), was = said(a);
        for (const [k, n] of said(b)) expect(n, `${p.name}: ${k}`).toBeLessThanOrEqual(was.get(k) ?? 0);
        expect(netOverlaps(b, 0.25).length, p.name).toBeLessThanOrEqual(netOverlaps(a, 0.25).length);
        expect(gluedArea(b), p.name).toBeGreaterThan(gluedArea(a) * 0.999); // (round corners)
        const once = shapes(b);
        solve(b);
        expect(shapes(b), p.name).toBe(once);
      }
    }, 60000);
});
