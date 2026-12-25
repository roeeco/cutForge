// The owner, 18 December 2026: "the prints are still too loose". The download takes the kerf off in the file, and
// the kerf is the material's default or a custom stop on a slider of ten, 0.05 to 0.50 mm.
import { describe, expect, it } from 'vitest';
import { ALL_PROFILES, defaultKerf, KERF_STOPS, profileById } from '../src/model/boards';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { prepareExport } from '../src/export/prepare';
import { cutSvgs } from '../src/export/files';
import { flattenContour } from '../src/geom/vec';
import type { Contour } from '../src/geom/types';

const PLY = MATERIALS[3];
const kiss = { kissUp: 'UP', kissUpShort: 'UP' };

/** A closed contour's narrowest axis-aligned size: a slot's width. */
const narrow = (c: Contour) => {
  const p = flattenContour(c);
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
};

describe('the kerf slider', () => {
  it('has ten stops, 0.05 to 0.50 mm', () => {
    expect(KERF_STOPS).toEqual([0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5]);
  });

  it("a material's default is its built-in's or grade's, kept when other numbers are edited", () => {
    for (const m of MATERIALS) expect(defaultKerf(m)).toBe(m.kerf);
    expect(defaultKerf({ ...PLY, id: 'ply-3-custom', kerf: 0.3 })).toBe(0.25);
    const g = profileById('ply-6')!;
    expect(defaultKerf({ ...g, kerf: 0.05 })).toBe(g.kerf);
    // plywood: 0.25 at every thickness (owner, 25 December 2026)
    for (const m of ALL_PROFILES) if (m.kind === 'plywood') expect(m.kerf, m.id).toBe(0.25);
    expect(defaultKerf({ ...PLY, id: 'mine', thickness: 12, kerf: 0.4 })).toBe(0.25);
    expect(defaultKerf({ ...PLY, id: 'ply-3-custom', thickness: 12, kerf: 0.4 })).toBe(0.25);
    // another board of no known grade: scaled from the nearest built-in of its kind, to a stop of 0.05
    expect(defaultKerf({ ...MATERIALS[0], id: 'mine', thickness: 2, kerf: 0.4 })).toBeCloseTo(0.2, 9);
  });
});

describe('the kerf tightens the cut', () => {
  it("a plywood preset's slots come out narrower by the kerf, and its outlines larger, when compensated", () => {
    for (const kerf of [0.1, 0.25]) {
      // the shelf: tabs through slots
      const t = templateById('shelf')!;
      const d = generate(t, { ...PLY, kerf }, defaults(t));
      const nom = prepareExport(d, 'nominal'), comp = prepareExport(d, 'compensated');
      expect(comp.errors).toEqual([]);
      const holes = (p: typeof nom) => p.sheets.flatMap((s) => s.contours.filter((c) => c.role === 'hole').map((c) => narrow(c.contour)));
      const outers = (p: typeof nom) => p.sheets.flatMap((s) => s.contours.filter((c) => c.role === 'outer').map((c) => narrow(c.contour)));
      const h0 = holes(nom), h1 = holes(comp);
      expect(h0.length).toBeGreaterThan(0);
      expect(h0.length).toBe(h1.length);
      h0.forEach((w, i) => expect(h1[i]).toBeCloseTo(w - kerf, 6));
      outers(nom).forEach((w, i) => expect(outers(comp)[i]).toBeCloseTo(w + kerf, 6));
    }
  });

  it("Guided's download is compensated, named so", () => {
    const t = templateById('box')!;
    const d = generate(t, { ...PLY, kerf: 0.2 }, defaults(t));
    const [f] = cutSvgs(d, kiss);
    expect(f.name).toMatch(/-compensated-kerf0\.2mm\.svg$/);
  });
});
