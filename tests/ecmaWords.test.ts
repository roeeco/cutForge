// STANDARD_LIBRARY_PLAN.md L5: every class A code on the closures the engine has (bottoms 01, 20, 55, 60 under tops
// 01, 20, 21, on either wall) is a carton's words; it builds clean on card at two sizes and says its code back, from
// the built tray and from the words alone. The new words turn the top, the bottom, or leave the bottom open.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { ECMA_LISTED, ecmaCode, ecmaOfWords } from '../src/templates/ecma';
import { ecmaWords } from '../src/standards/ecmaWords';
import { buildsClean } from '../src/standards/build';
import { mainTray } from '../src/templates/structures/box';
import { checkDesign } from '../src/model/check';
import { recordOf } from '../src/templates/records';
import { clausesOf } from '../src/sentence/model';
import { translate } from '../src/i18n';
import { trayRing } from '../src/model/cartons';
import { toWorld } from '../src/model/frame';
import { traitsOf } from '../src/templates/dielines';

const card = MATERIALS.find((m) => m.kind === 'card')!;
const carton = templateById('carton')!;
const grammar = [...ECMA_LISTED].filter((c) => ecmaWords(c)).sort();

describe('ECMA codes as carton words (L5, L6)', () => {
  it('every listed code but the sleeve (A01.01.00.00, its own structure) has words: 129', () => {
    // L5's 29 and L6's 100: four flaps overlapping (10), reduced flaps (11) and the side tuck (40) at either end
    expect(grammar.length).toBe(129);
    expect(ecmaWords('A01.01.00.00')).toBeNull();
    expect(ecmaWords('A10.20.01.01')).toEqual({ top: 'tuck', bottom: 'fullLong', bottomFrom: 'back' });
    expect(ecmaWords('A40.20.01.01')).toEqual({ top: 'tuck', bottom: 'sideTuck', bottomFrom: 'back' });
    expect(ecmaWords('A20.40.01.03')).toEqual({ top: 'sideTuck', topFrom: 'front', bottom: 'tuck', bottomFrom: 'back' });
    expect(ecmaWords('A20.01.01.01')).toBeNull(); // an open top has no wall
  });
  for (const code of grammar)
    it(code, () => {
      const w = ecmaWords(code)!;
      for (const s of [1, 0.8]) {
        const p = { ...defaults(carton), width: 80 * s, depth: 55 * s, height: 100 * s, ...w };
        expect(ecmaOfWords(p)).toBe(code);
        const d = generate(carton, card, p);
        expect(buildsClean(d), `${code} at ${s}`).toBe(true);
        expect(ecmaCode(d.trays[mainTray(d)!], d)?.code).toBe(code);
      }
    });
});

describe('the turned ends', () => {
  it('a top turned front to back folds its lid off the front, and a hang tab stands on the front', () => {
    const p = { ...defaults(carton), top: 'tuck', bottom: 'snap', topFrom: 'front' };
    const d = generate(carton, card, p);
    const t = d.trays[mainTray(d)!];
    expect(t.topWall).toBe('front');
    expect(recordOf(d).turned).toBe(true);
    const h = generate(carton, card, { ...p, hanger: 'euro' });
    expect(ecmaCode(h.trays[mainTray(h)!], h)?.code).toBe('A55.21.03.03');
  });
  it('a saved turned carton, a snap-lock with its tongue on the back, and full or overlapping flaps load back', () => {
    for (const p of <Record<string, string>[]>[
      { top: 'tuck', topFrom: 'front', bottom: 'snap', bottomFrom: 'back' },
      { top: 'full', bottom: 'full' },
      { top: 'overlap', bottom: 'overlap' },
    ]) {
      const d = generate(carton, MATERIALS.find((m) => m.id === 'corr-1.6')!, { ...defaults(carton), ...p });
      const t0 = d.trays[mainTray(d)!];
      const raw = JSON.parse(JSON.stringify(d));
      checkDesign(raw);
      const t1 = raw.trays[t0.id];
      expect([t1.top, t1.bottom, t1.topWall], JSON.stringify(p)).toEqual([t0.top, t0.bottom, t0.topWall]);
    }
  });
  it('the sentence says where a turned end closes, in English and Hebrew', () => {
    const say = (p: Record<string, string>) => clausesOf(carton, card, { ...defaults(carton), ...p }).map((c) => c.text);
    expect(say({ top: 'tuck', topFrom: 'front' })).toContain('sen.add.topFrom');
    expect(say({ top: 'tuck', topFrom: 'front', hanger: 'euro' })).toEqual(expect.arrayContaining(['sen.add.hanger.only', 'sen.add.topFrom.hanger']));
    expect(say({ top: 'tuck', bottom: 'snap', bottomFrom: 'back' })).toContain('sen.add.bottomFrom.snap');
    expect(say({ top: 'seal', bottom: 'tuck', bottomFrom: 'back' })).toContain('sen.add.bottomFrom');
    for (const k of ['sen.add.topFrom', 'sen.add.bottomFrom.snap', 'sen.bottom.open'] as const) expect(translate('he', k)).not.toBe(translate('en', k));
  });
  it('a carton open at both ends is the sleeve, not a carton', () => {
    const b = carton.params.find((x) => x.key === 'bottom')!;
    expect(b.allowed!('open', { ...defaults(carton), top: 'open' }, card)).toBe(false);
  });
});

describe('the overlapping and reduced flaps (L6, pacxio\'s `full_long` and `reduced`)', () => {
  const build = (p: Record<string, string>) => {
    const d = generate(carton, card, { ...defaults(carton), width: 80, depth: 55, height: 100, ...p });
    const t = d.trays[mainTray(d)!];
    return { d, t, end: d.connections[`end:${t.id}:top`] };
  };
  const owners = (g: { flaps3d: { owner?: string; z0: number }[] }) => g.flaps3d.map((f) => [f.owner, f.z0] as const);

  it('10: the long flaps right across over slotted side flaps; the outside one is the wall the code numbers', () => {
    const a = build({ top: 'fullLong', topFrom: 'front', bottom: 'snap' });
    const b = build({ top: 'fullLong', bottom: 'snap' });
    expect([a.t.top, b.t.top]).toEqual(['fullLong', 'fullLongBack']);
    expect(ecmaCode(a.t, a.d)?.code).toBe('A55.10.03.03');
    expect(ecmaCode(b.t, b.d)?.code).toBe('A55.10.03.01');
    // the front's and back's flaps fold in the other order (the last folded lies outside)
    const za = owners(a.end.geom!), zb = owners(b.end.geom!);
    expect(za.slice(-2).map((x) => x[0])).toEqual(zb.slice(-2).map((x) => x[0]).reverse());
    // not glued: a four-flap top is closed by its overlap (pacxio glues only the reduced and sealed ends)
    expect(a.end.geom!.glueAt ?? []).toEqual([]);
  });

  it('11: one flap right across, glued over three reduced ones 0.4 of the depth deep', () => {
    const { d, t, end } = build({ top: 'reduced', bottom: 'snap' });
    expect(t.top).toBe('reducedBack');
    expect(ecmaCode(t, d)?.code).toBe('A55.11.03.01');
    expect(end.geom!.glueAt!.length).toBe(3);
    // the flaps: one the whole depth, the others 0.4 of it (55 inside less the board)
    const deep = end.geom!.adds.map((a) => Math.max(...a.poly.map((q) => q.y)) - Math.min(...a.poly.map((q) => q.y)));
    expect(deep.filter((h) => h > 40).length).toBe(1);
    expect(deep.filter((h) => h < 30).length).toBe(3);
  });

  it('the sentence says which flap is outside, in English and Hebrew; a saved carton loads back', () => {
    const say = (p: Record<string, string>) => clausesOf(carton, card, { ...defaults(carton), ...p }).map((c) => c.text);
    expect(say({ top: 'fullLong', topFrom: 'front' })).toContain('sen.add.topFrom.flaps');
    expect(say({ top: 'tuck', bottom: 'reduced', bottomFrom: 'back' })).toContain('sen.add.bottomFrom.flaps');
    for (const k of ['sen.top.fullLong', 'sen.bottom.reduced', 'sen.add.topFrom.flaps', 'sen.add.bottomFrom.flaps'] as const) expect(translate('he', k)).not.toBe(translate('en', k));
    const { d, t } = build({ top: 'fullLong', bottom: 'reduced', bottomFrom: 'back' });
    const raw = JSON.parse(JSON.stringify(d));
    checkDesign(raw);
    expect([raw.trays[t.id].top, raw.trays[t.id].bottom]).toEqual(['fullLongBack', 'reducedBack']);
  });
});

describe('the side tuck (L6, ECMA 40, pacxio\'s `engine/side_tuck.py`)', () => {
  const build = (p: Record<string, string>) => {
    const d = generate(carton, card, { ...defaults(carton), width: 80, depth: 55, height: 100, ...p });
    const t = d.trays[mainTray(d)!];
    return { d, t, end: d.connections[`end:${t.id}:top`] };
  };

  it('a lid off the back with a wing at each end, over a tapered inner flap off the front; no flaps on the sides', () => {
    const { d, t, end } = build({ top: 'sideTuck', bottom: 'snap' });
    expect(t.top).toBe('sideTuckBack');
    expect(ecmaCode(t, d)?.code).toBe('A55.40.03.01');
    const g = end.geom!;
    // two flaps cut: the lid with its wings (wider than its wall by two wings) and the inner flap (narrower)
    expect(g.adds.length).toBe(2);
    const wide = (poly: { x: number; y: number }[]) => Math.max(...poly.map((q) => q.x)) - Math.min(...poly.map((q) => q.x));
    const lid = g.adds.find((a) => wide(a.poly) > d.panels[a.panelId].w + 10);
    expect(lid, 'the lid reaches past its wall at both ends (its wings)').toBeTruthy();
    expect(wide(g.adds.find((a) => a !== lid)!.poly)).toBeLessThan(d.panels[lid!.panelId].w);
    // its creases: the lid's, the two wings', the inner flap's
    expect(g.scores.length).toBe(4);
    // in 3D the wings stand inside the side walls, at the top, against their inner faces
    const wings = g.flaps3d.filter((f) => f.panelId !== d.trays[t.id].baseId && f.z0 === card.thickness);
    expect(wings.length).toBe(2);
    const walls = trayRing(d, t).map((r) => d.panels[r.wall]);
    const mid = walls.map((P) => toWorld(P.frame, P.w / 2, P.h / 2, 0)).reduce((a, b) => [a[0] + b[0] / 4, a[1] + b[1] / 4, a[2] + b[2] / 4], [0, 0, 0]);
    for (const w of wings) {
      const Q = d.panels[w.panelId];
      const c = w.poly.reduce((a, q) => ({ x: a.x + q.x / w.poly.length, y: a.y + q.y / w.poly.length }), { x: 0, y: 0 });
      const inWall = toWorld(Q.frame, c.x, c.y, 0.5 * card.thickness), inWing = toWorld(Q.frame, c.x, c.y, 1.5 * card.thickness);
      const dist = (p: number[]) => Math.hypot(p[0] - mid[0], p[2] - mid[2]);
      expect(dist(inWing), 'the wing is inside its wall').toBeLessThan(dist(inWall));
      expect(c.y, 'near the top').toBeGreaterThan(Q.h / 2);
    }
  });

  it('the lid turned to the front, and a side-tuck bottom; the sentence says them; it closes again', () => {
    const a = build({ top: 'sideTuck', topFrom: 'front', bottom: 'sideTuck', bottomFrom: 'back' });
    expect([a.t.top, a.t.bottom]).toEqual(['sideTuck', 'sideTuckBack']);
    expect(ecmaCode(a.t, a.d)?.code).toBe('A40.40.01.03');
    expect(traitsOf(a.d)).toContain('reclosable');
    const say = (p: Record<string, string>) => clausesOf(carton, card, { ...defaults(carton), ...p }).map((c) => c.text);
    expect(say({ top: 'sideTuck', topFrom: 'front' })).toContain('sen.add.topFrom');
    expect(say({ top: 'tuck', bottom: 'sideTuck', bottomFrom: 'back' })).toContain('sen.add.bottomFrom.lid');
    for (const k of ['sen.top.sideTuck', 'sen.bottom.sideTuck', 'sen.add.bottomFrom.lid'] as const) expect(translate('he', k)).not.toBe(translate('en', k));
  });
});
