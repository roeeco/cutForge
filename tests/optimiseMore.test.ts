// *Optimise*, steps O2 to O6 (OPTIMISE_PLAN.md): Stronger, a whole project at once, boxes too long for the sheet, a
// better form after an edit, a hinged lid as an edit, and Fit closer in place of Use less board.
import { beforeEach, describe, expect, it } from 'vitest';
import { CUSTOM_MATERIALS, customPackages } from './customPackages';
import { loadFonts } from './fuzz/gen';
import { useStore } from '../src/store/store';
import { boxLid, setBoxLid } from '../src/easy/lid';
import { sheetUse } from '../src/easy/sheet';
import { boxSize, setBoxSize } from '../src/model/boxSize';
import { MATERIALS } from '../src/model/materials';
import { addDividerLine, addRootPanel, addTray, createDesign, setAllJoints, solve } from '../src/model/ops';
import { pack as packed, pieceCopies, sheetCount } from '../src/model/pack';
import { migrateDesign } from '../src/model/serialize';
import { validate } from '../src/model/validate';
import { foldIssues } from '../src/model/foldChecks';
import { prepareExport } from '../src/export/prepare';
import { projectBatches } from '../src/export/project';
import { mainTray } from '../src/templates/structures/box';
import { cutDesign, dielineIn, dielinesFor, optimise, plainDesign } from '../src/templates/optimise';
import { optimiseProject } from '../src/templates/optimiseProject';
import { gluedArea, MORE_BOARD } from '../src/templates/stronger';
import { betterForm } from '../src/ui/Optimise';
import { hingedLid } from '../src/ui/LidOffer';
import { fitCloser } from '../src/ui/SplitUI';
import type { Design, DielineChoice, MaterialProfile } from '../src/model/types';

loadFonts();
const [CARD, CORR16] = MATERIALS;
const S = () => useStore.getState();
const open = (d: Design) => S().replaceDesign(structuredClone(d), false);
const box = (m: MaterialProfile, w: number, d: number, h: number, n = 1): Design => {
  const x = createDesign(m);
  addTray(x, addRootPanel(x, 0, 0, w, d), h);
  solve(x);
  for (const id of x.order) x.pieces[id] = { quantity: n };
  return x;
};
const faults = (d: Design) => {
  const n: Record<string, number> = {};
  for (const x of [...validate(d), ...foldIssues(d)]) n[x.key] = (n[x.key] ?? 0) + 1;
  return n;
};
const built = (d: Design) => JSON.stringify({ ...d, dieline: undefined });

describe('Stronger', () => {
  for (const m of CUSTOM_MATERIALS)
    it(`every package on ${m.id}: more glue, for no flap, part, sheet or warning, and at most 15% more board`, () => {
      const gains: number[] = [];
      for (const p of customPackages(m)) {
        const was = JSON.stringify(p.design), known = faults(p.design);
        for (const form of ['strip', 'net', 'own'] as const) {
          const x = dielineIn(p.design, form, undefined, ['flaps', 'overlap']);
          if (!x.ok) continue;
          const plain = form === 'own' ? null : dielineIn(p.design, form), what = `${p.name}, ${form}`;
          const base = plain?.ok ? plain.next : x.now;
          expect([x.next.glue <= base.glue, x.next.pieces <= base.pieces, x.next.sheets <= base.sheets, x.next.tabs <= base.tabs], what).toEqual([true, true, true, true]);
          expect(x.next.board, what).toBeLessThanOrEqual(base.board * (1 + MORE_BOARD) + 1);
          expect(x.glued.with, what).toBeGreaterThanOrEqual(x.glued.without - 1);
          expect(gluedArea(x.design), what).toBeCloseTo(x.glued.with, 3);
          for (const [k, n] of Object.entries(faults(x.design))) expect(n, `${what}: ${k}`).toBeLessThanOrEqual(known[k] ?? 0);
          expect(prepareExport(x.design, 'compensated').errors, what).toEqual([]);
          if (form === 'own') {
            // the design's own dieline: the same joints, only its flaps longer
            expect(Object.values(x.design.connections).map((c) => c.kind), what).toEqual(Object.values(p.design.connections).map((c) => c.kind));
            gains.push(x.glued.with / x.glued.without);
          }
        }
        expect(JSON.stringify(p.design), p.name).toBe(was);
      }
      expect(gains.length).toBeGreaterThan(10);
      expect(Math.min(...gains)).toBeGreaterThanOrEqual(1.1);
    }, 300_000);

  it('is saved with the choice, and leaves the 3D design as it was', () => {
    open(box(CORR16, 160, 110, 45));
    const was = built(S().design), own: DielineChoice = { form: 'own', strong: ['flaps'], use: 'optimised' };
    S().setDieline(own);
    expect(built(S().design)).toBe(was);
    expect(gluedArea(cutDesign(S().design))).toBeGreaterThan(1.5 * gluedArea(S().design));
    expect(migrateDesign(JSON.parse(JSON.stringify(S().design))).dieline).toEqual(own);
    // what this version does not know is dropped; `own` with nothing added is no dieline of its own
    const as = (dieline: unknown) => migrateDesign({ ...JSON.parse(JSON.stringify(S().design)), dieline }).dieline;
    expect(as({ form: 'strip', strong: ['steel', 'flaps'], over: ['net', 7], use: 'optimised' })).toEqual({ form: 'strip', strong: ['flaps'], over: ['net'], use: 'optimised' });
    expect(as({ form: 'own', strong: ['steel'], use: 'optimised' })).toBeUndefined();
  });

  it('never costs a project a sheet: there the same dielines are cut without it', () => {
    // eight cubes' crosses lie in each other's corners on one sheet, which longer flaps fill (§6)
    const ds = Array.from({ length: 8 }, (_, i): Design => ({ ...box(CORR16, 60, 60, 60), id: `d${i}`, dieline: { form: 'own', strong: ['flaps'], use: 'optimised' } }));
    const sheets = (xs: Design[]) => projectBatches(xs).reduce((n, b) => n + ('error' in b.result ? 99 : b.result.sheets.length), 0);
    expect(sheets(ds)).toBe(sheets(ds.map((d) => ({ ...d, dieline: undefined }))));
    expect(sheets(ds.map((d) => ({ ...cutDesign(d), dieline: undefined })))).toBeGreaterThan(sheets(ds));
    expect(projectBatches(ds).every((b) => b.plain)).toBe(true);
    // alone it has its longer flaps
    expect(projectBatches(ds.slice(0, 1))[0].plain).toBe(false);
    expect(cutDesign(plainDesign(ds[0]))).toEqual({ ...ds[0], dieline: undefined });
  }, 60_000);
});

describe('a whole project', () => {
  const SIZES = [[160, 110, 45], [120, 80, 50], [70, 70, 100], [200, 120, 30], [90, 60, 40], [100, 100, 60], [150, 60, 60], [80, 55, 90], [130, 90, 35], [60, 60, 60], [180, 80, 40], [110, 70, 70]];
  const set = (sizes: number[][], m = CORR16) => sizes.map(([w, d, h], i): Design => ({ ...box(m, w, d, h), id: `d${i}`, name: `Box ${i}` }));
  const using = (ds: Design[], choices: Map<string, DielineChoice | null>) => ds.map((d) => ({ ...d, dieline: choices.get(d.id) ?? undefined }));
  const sheets = (xs: Design[]) => projectBatches(xs).reduce((n, b) => n + ('error' in b.result ? 99 : b.result.sheets.length), 0);

  it('the twelve boxes go from three sheets to two, as the project is really cut', async () => {
    const ds = set(SIZES), was = JSON.stringify(ds), steps: number[] = [];
    const plan = (await optimiseProject(ds, { budget: 60_000, onStep: (s) => steps.push(s) }))!;
    expect(plan.now).toEqual({ sheets: 3, glue: 48, pieces: 12 });
    expect(plan.next).toEqual({ sheets: 2, glue: 12, pieces: 12 });
    expect(sheets(ds)).toBe(3);
    expect(sheets(using(ds, plan.choices))).toBe(2);
    expect(JSON.stringify(ds)).toBe(was);
    expect(steps.at(-1)).toBe(1);
  }, 90_000);

  it('never takes more sheets, parts or flaps than now, and more flaps than a box needs only for a whole sheet', async () => {
    const some = [SIZES.slice(0, 5), Array.from({ length: 9 }, () => [70, 70, 100]), Array.from({ length: 7 }, () => [160, 110, 45]), [[300, 200, 150], [120, 80, 50]]];
    for (const m of [CARD, CORR16])
      for (const sizes of some) {
        const ds = set(sizes, m), p = (await optimiseProject(ds, { budget: 20_000 }))!, what = `${m.id} ${sizes.join(' ')}`;
        for (const k of ['sheets', 'pieces', 'glue'] as const) expect(p.next[k], `${what}: ${k}`).toBeLessThanOrEqual(p.now[k]);
        if (p.next.glue > p.alone.glue) expect(p.next.sheets, what).toBeLessThan(p.alone.sheets);
        expect(sheets(using(ds, p.choices)), what).toBe(p.next.sheets);
      }
  }, 200_000);

  it('can be stopped, and leaves plywood as it is', async () => {
    expect(await optimiseProject(set(SIZES), { stopped: () => true })).toBeNull();
    const ply = box(MATERIALS.find((m) => m.kind === 'plywood')!, 100, 80, 40), p = (await optimiseProject([ply]))!;
    expect(p.choices.get(ply.id)).toBeNull();
    expect(p.next).toEqual(p.now);
  });
});

describe('boxes too long for the sheet', () => {
  it('are two strips of two walls, glued at two corners, with fewer parts and flaps', () => {
    for (const m of CUSTOM_MATERIALS)
      for (const s of [[300, 200, 150], [300, 300, 200], [250, 250, 300]]) {
        const d = box(m, s[0], s[1], s[2]), o = dielinesFor(d)[0], what = `${m.id} ${s}`;
        expect(o, what).toMatchObject({ form: 'strip', next: { glue: 2, pieces: 2 } });
        expect(o.now.glue, what).toBeGreaterThan(2);
        const id = mainTray(d)!, a = boxSize(d, id, 'inside')!, b = boxSize(o.design, id, 'inside')!;
        for (const k of ['w', 'd', 'h'] as const) expect(Math.abs(a[k] - b[k]), what).toBeLessThan(0.1);
        expect(prepareExport(o.design).errors, what).toEqual([]);
        expect(faults(o.design)['val.tooBig'], what).toBeUndefined();
      }
  });

  it('or say that they fit no sheet', () => {
    // one part now, too long for a strip in one: it stays as it is
    expect(dielinesFor(box(CORR16, 250, 200, 100))).toEqual([]);
    expect(optimise(box(CORR16, 250, 200, 100), { form: 'strip' })).toMatchObject({ ok: false, reason: 'opt.why.sheet' });
    expect(dielineIn(box(CORR16, 600, 400, 60), 'strip')).toMatchObject({ ok: false, reason: 'opt.why.sheet' });
  });
});

describe('pieces of an optimised dieline', () => {
  it('are fitted into each other where that saves a sheet', () => {
    const d: Design = { ...box(CORR16, 70, 70, 100, 12), dieline: { form: 'strip', use: 'optimised' } };
    const cut = cutDesign(d), boxes = sheetCount(packed({ ...cut, placements: {} }, pieceCopies(cut)));
    expect(sheetUse(cut).sheets).toBeLessThanOrEqual(boxes);
    expect(pieceCopies(cut)).toHaveLength(12);
  });
});

describe('after an edit', () => {
  beforeEach(() => open(box(CORR16, 250, 200, 100)));
  it('a form that became the better one is offered, unless it was passed over', () => {
    S().setDieline({ form: 'own', strong: ['flaps'], use: 'optimised' });
    expect(betterForm(S().design)).toBeNull();
    S().apply((d) => setBoxSize(d, mainTray(d)!, { w: 160, d: 110 }));
    expect(betterForm(S().design)?.form).toBe('strip');
    S().setDieline({ form: 'own', strong: ['flaps'], over: ['strip'], use: 'optimised' });
    expect(betterForm(S().design)).toBeNull();
    S().setDieline({ form: 'own', strong: ['flaps'], use: 'original' });
    expect(betterForm(S().design)).toBeNull();
  });
});

describe('a hinged lid in place of the loose one', () => {
  it('is offered with what it saves, as an edit that undo takes back', () => {
    const d = box(CORR16, 120, 80, 50);
    setBoxLid(d, mainTray(d)!, 'liftoff');
    solve(d);
    open(d);
    const now = dielinesFor(S().design)[0], was = built(S().design), offer = hingedLid(S().design, now.next)!;
    expect(offer.tray).toBe(mainTray(d));
    expect(pieceCopies(offer.cut).length).toBeLessThan(now.next.pieces);
    expect(built(S().design)).toBe(was);
    S().apply((x) => void setBoxLid(x, offer.tray, 'hinged'));
    expect(boxLid(S().design, offer.tray).kind).toBe('hinged');
    expect(dielinesFor(S().design)[0].next.glue).toBeLessThan(now.next.glue);
    S().undo();
    expect(built(S().design)).toBe(was);
    // nothing to offer: a box with no lid, or a picture on the lid that would be lost
    expect(hingedLid(box(CORR16, 120, 80, 50), { pieces: 9, glue: 9 })).toBeNull();
    const top = structuredClone(d), lid = boxLid(top, mainTray(d)!);
    if (lid.kind === 'liftoff') top.panels[lid.top].lines = [{ id: 'l', type: 'score', pts: [{ x: 5, y: 5 }, { x: 30, y: 5 }] }] as never;
    expect(hingedLid(top, now.next)).toBeNull();
  });
});

describe('Fit closer', () => {
  it('lays the pieces closer without changing them, and offers cut folds only for a whole sheet', () => {
    open(box(CORR16, 70, 70, 100, 12));
    const was = JSON.stringify({ ...S().design, placements: 0 }), r = fitCloser();
    expect(r.now).toBeLessThan(r.was);
    expect(JSON.stringify({ ...S().design, placements: 0 })).toBe(was);
    if (r.plan) expect(r.plan.after.sheets).toBeLessThan(r.now);
    S().undo();
    expect(Object.keys(S().design.placements)).toHaveLength(0);
    // one box on one sheet: nothing to offer
    open(box(CARD, 120, 80, 40));
    expect(fitCloser()).toMatchObject({ was: 1, now: 1, plan: null });
  });

  it('keeps No glue: folds it offers to cut become locks', () => {
    const d = box(CARD, 60, 60, 50, 4);
    setAllJoints(d, 'corner', 'lock');
    solve(d);
    open(d);
    expect(fitCloser().plan?.after.glue ?? 0).toBe(0);
  });
});

describe('what Optimise leaves', () => {
  it('a design the choice of which is not optimised is cut as it unfolds, dividers and all', () => {
    const d = box(CORR16, 160, 110, 60), b = d.trays[mainTray(d)!].baseId;
    addDividerLine(d, b, { x: 80, y: 0 }, { x: 80, y: 110 }, 40);
    solve(d);
    expect(cutDesign({ ...d, dieline: { form: 'strip', use: 'original' } })).toMatchObject({ order: d.order });
    expect(optimise({ ...d, dieline: { form: 'strip', use: 'optimised' } })).toMatchObject({ ok: true, form: 'net', slotted: 1, next: { glue: 6 } });
  });
});
