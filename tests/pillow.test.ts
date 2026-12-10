// STANDARD_LIBRARY_PLAN.md L13: the pillow pack. Two boards folded shut, arc creases at both ends of both with lens
// flaps beyond them, closed by a glue strip or a tongue through a slit; card only. Its blank is `blankFor`'s, its
// limits say why, its creases export as arcs, the catalogue names it, and the 3D view bows it open to its thickness.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { buildsClean } from '../src/standards/build';
import { findEdge, segLength } from '../src/model/edges';
import { blankFor, closedSize, sagLimit } from '../src/model/arcFold';
import { pillowParts, thickMax } from '../src/templates/structures/pillow';
import { prepareExport } from '../src/export/prepare';
import { sheetsToDxf } from '../src/export/dxf';
import { recognise } from '../src/templates/catalogue';
import { STD_ENTRIES } from '../src/standards/entries';
import { buildStd } from '../src/standards/build';
import { traitsOf } from '../src/templates/dielines';
import { foldDisplay } from '../src/views/foldView';
import { bowGeometry, bowLift, bowSplit, bulgeSigns, pillowFoldT, pillowOf } from '../src/views/bowMesh';
import { frameMatrix } from '../src/views/three-geom';
import type { Design } from '../src/model/types';

const pillow = templateById('pillow')!;
const card = MATERIALS.find((m) => m.id === 'card-0.5')!;
const cards = MATERIALS.filter((m) => m.kind === 'card' && pillow.canMake!(m));
const make = (p: Record<string, string | number> = {}, m = card) => generate(pillow, m, { ...defaults(pillow), ...p });
const SIZES = [
  { across: 70, length: 150, thick: 24 },
  { across: 40, length: 60, thick: 10 },
  { across: 120, length: 220, thick: 50 },
  { across: 200, length: 300, thick: 90 },
  { across: 50, length: 200, thick: 6 },
];

describe('the pillow pack', () => {
  for (const s of SIZES)
    for (const close of ['glue', 'tongue'])
      for (const thumb of ['none', 'notch'])
        it(`builds clean: ${s.across}×${s.length}×${s.thick}, ${close}, thumb ${thumb}`, () => {
          for (const m of cards) expect(buildsClean(make({ ...s, close, thumb }, m)), m.id).toBe(true);
        });

  it('card only', () => {
    expect(cards.length).toBeGreaterThan(0);
    for (const m of MATERIALS.filter((x) => x.kind !== 'card')) expect(pillow.canMake!(m), m.id).toBe(false);
  });

  it("its blank is blankFor's: the boards as wide, the creases as deep, the closed pack as wide as asked", () => {
    for (const s of SIZES) {
      const d = make(s);
      const b = blankFor(s.across, s.thick)!;
      for (const p of Object.values(d.panels)) {
        expect(segLength(findEdge(p, 'e1')!)).toBeCloseTo(b.width, 6);
        expect(segLength(findEdge(p, 'e0')!)).toBeCloseTo(s.length, 6);
        const lens = p.edgeFlaps!.filter((f) => f.shape === 'lens');
        expect(lens.map((f) => findEdge(p, f.edge)!.key).sort()).toEqual(['e1', 'e3']);
        for (const f of lens) expect(f.sag).toBeCloseTo(s.thick / 2, 9);
      }
      expect(closedSize(b.width, b.sag).across).toBeCloseTo(s.across, 4);
    }
  });

  it('the back carries the thumb notches; the tongue goes through a slit as far in as it is long', () => {
    const d = make({ close: 'tongue', thumb: 'notch' });
    const back = Object.values(d.panels).find((p) => !p.edgeFlaps!.some((f) => f.shape === 'tuck'))!;
    const front = Object.values(d.panels).find((p) => p.id !== back.id)!;
    expect(back.edgeFlaps!.filter((f) => f.shape === 'lens').every((f) => (f.notch ?? 0) > 0)).toBe(true);
    expect(front.edgeFlaps!.filter((f) => f.shape === 'lens').every((f) => !f.notch)).toBe(true);
    const slit = back.lines!.find((l) => l.type === 'cut')!;
    const k = pillowParts({ ...defaults(pillow) })!;
    expect(Math.hypot(slit.pts[1].x - slit.pts[0].x, slit.pts[1].y - slit.pts[0].y)).toBeGreaterThan(k.tongue);
    expect(make({ close: 'glue' }).panels[back.id].lines!.some((l) => l.type === 'cut')).toBe(false);
  });

  it('its thickness is limited by what closes, and says why', () => {
    const p = { ...defaults(pillow), across: 70, length: 300 };
    const lim = pillow.limits!(card, p).thick;
    expect(lim.max).toBeCloseTo(thickMax(70), 0);
    expect(thickMax(70) / 70).toBeCloseTo(0.4889, 3);
    expect(lim.why).toBe('sen.why.pillowThick');
    // a short pack: its creases may be no deeper than a third of its length
    const short = pillow.limits!(card, { ...p, across: 200, length: 60 }).thick;
    expect(short.max).toBeCloseTo(40, 0);
    expect(short.why).toBe('sen.why.pillowLong');
    expect(pillow.accepts!(card, { ...p, thick: 40 })).toBe('sen.why.pillowThick');
    expect(pillow.accepts!(card, { ...p, thick: 30 })).toBeNull();
    // past the limit the creases would be deeper than an arc that still closes
    const b = blankFor(70, 34)!;
    expect(b.sag).toBeLessThanOrEqual(sagLimit(b.width) + 1e-9);
    expect(blankFor(70, 36)).toBeNull();
  });

  it('exports its four creases as arcs', () => {
    const d = make();
    const dxf = sheetsToDxf(prepareExport(d).sheets);
    const b = blankFor(70, 24)!;
    const R = ((b.width / 2) ** 2 + b.sag ** 2) / (2 * b.sag);
    const radii = [...dxf.matchAll(/\n0\nARC\n(?:.*\n)*?40\n([\d.]+)\n/g)].map((x) => Number(x[1]));
    expect(radii.filter((r) => Math.abs(r - R) < 0.01).length).toBe(4);
  });

  it('the catalogue names it', () => {
    expect(recognise(make({ close: 'glue' }))?.v.id).toBe('pillow');
    expect(recognise(make({ close: 'tongue' }))?.v.id).toBe('pillowTongue');
  });

  it('is in the library on card, its traits measured', () => {
    for (const id of ['pillowPack', 'pillowTongue']) {
      const e = STD_ENTRIES.find((x) => x.id === id)!;
      expect(e.kinds).toEqual(['card']);
      const d = buildStd(e, card)!;
      expect(buildsClean(d)).toBe(true);
      expect([...traitsOf(d)].sort()).toEqual([...e.traits.card!].sort());
    }
  });
});

describe('the pillow pack bowed open (3D)', () => {
  const pose = (d: Design, k: number) => {
    const pl = pillowOf(d)!;
    const xf = foldDisplay(d, 1).xf;
    const s = bulgeSigns(d, pl, xf);
    const geoms = pl.boards.map((b, i) => bowGeometry(d, d.panels[b.id], b, k, s[i]));
    const lift = bowLift(d, pl, xf, geoms);
    const box = new THREE.Box3();
    pl.boards.forEach((b, i) => {
      geoms[i].computeBoundingBox();
      box.union(geoms[i].boundingBox!.clone().applyMatrix4((xf.get(b.id) ?? new THREE.Matrix4()).clone().multiply(frameMatrix(d.panels[b.id].frame))));
    });
    return { s, lift, size: box.getSize(new THREE.Vector3()), min: box.min.y + lift };
  };

  it('is found only in a pillow pack', () => {
    expect(pillowOf(make())).not.toBeNull();
    expect(pillowOf(generate(templateById('carton')!, card, defaults(templateById('carton')!)))).toBeNull();
  });

  it('the slider folds it shut, then bows it', () => {
    expect(bowSplit(0)).toEqual({ fold: 0, bow: 0 });
    expect(bowSplit(0.5)).toEqual({ fold: 1, bow: 0 });
    expect(bowSplit(1)).toEqual({ fold: 1, bow: 1 });
    expect(pillowFoldT(make(), 0.25)).toBe(0.5);
    const carton = templateById('carton')!;
    expect(pillowFoldT(generate(carton, card, defaults(carton)), 0.25)).toBe(0.25);
  });

  it('bows the boards away from each other to the pack thickness, resting where it lay', () => {
    for (const s of SIZES.slice(0, 3)) {
      const d = make(s);
      const open = pose(d, 1), flat = pose(d, 0);
      expect(open.s[0]).toBe(-open.s[1] as 1 | -1);
      // two boards each bulging half the thickness, plus the board's own thickness
      expect(open.size.y).toBeCloseTo(s.thick + 2 * card.thickness, 0);
      // across the boards' sides: the closed pack's width; along: its length and the flaps standing square at its ends
      const across = Math.min(open.size.x, open.size.z), along = Math.max(open.size.x, open.size.z);
      expect(across).toBeCloseTo(s.across, 0);
      expect(along).toBeCloseTo(s.length, 0);
      expect(flat.size.y).toBeLessThan(2 * card.thickness + 0.5);
      expect(open.min).toBeGreaterThanOrEqual(flat.min - 1e-6);
    }
  });
});
