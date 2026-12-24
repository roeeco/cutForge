// *Fill the sheet* (NESTING_PLAN.md N4): the most copies, or whole sets, on the sheets a design takes already.
import { describe, expect, it } from 'vitest';
import { CARD_500 as CARD, CORR_600 as CORR, PLY } from './testMaterials';
import { addRootPanel, addTray, createDesign, solve } from '../src/model/ops';
import { settle } from '../src/model/derived';
import { filled, filledPlaces, fillJob, MOST, planFill, setsOf } from '../src/model/fill';
import { layJob, layoutOf, lightJob, nestJob, placeByHand } from '../src/model/layout';
import { marksFit } from '../src/model/marks';
import { nest } from '../src/model/nest';
import { sheetGroups } from '../src/model/pack';
import { addPrint, newPrintAt } from '../src/model/prints';
import { boardOf } from '../src/model/sheets';
import { yieldReport } from '../src/model/split';
import { prepareExport } from '../src/export/prepare';
import { registrationMarks } from '../src/export/prints';
import { flattenContour } from '../src/geom/vec';
import { randomDesign, rng, seedMath } from './fuzz/gen';
import type { Design, MaterialProfile } from '../src/model/types';

const edit = (d: Design, fn: (x: Design) => void) => settle(d, (x) => (fn(x), solve(x)));
function tray(w: number, h: number, wall: number, q = 1, m: MaterialProfile = CARD): Design {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, w, h);
  if (wall) addTray(d, b, wall);
  d.pieces[b] = { quantity: q };
  return settle(d, solve);
}
/** Sheets of each material as cut. */
const sheets = (d: Design) => Object.fromEntries(sheetGroups(d, layoutOf(d).placements).map((g) => [g.mat, g.sheets]));
/** The search as the page asks for it, and the design it makes. */
function fill(d: Design) {
  const plan = planFill(fillJob(d)!);
  const q = setsOf(d, plan.sets);
  const places = filledPlaces(d, plan);
  const next = edit(d, (x) => {
    for (const [id, quantity] of Object.entries(q)) x.pieces[id] = { quantity };
    if (places) x.placements = places;
  });
  // the layout found is the layout cut
  if (!places) expect(nestJob(filled(d, plan.sets)).key).toBe(nestJob(next).key);
  expect(layJob(nestJob(next))).toMatchObject(Object.fromEntries(Object.entries(plan.placements).map(([k, { manual: _, ...p }]) => [k, p])));
  return { plan, next };
}

describe('Fill the sheet', () => {
  it('fills one sheet with a 60 mm card tray; one more needs a second', () => {
    const d = tray(60, 60, 50);
    const { plan, next } = fill(d);
    expect(plan).toMatchObject({ now: 1, sets: 5, pieces: 1 });
    expect(sheets(next)).toEqual({ [CARD.id]: 1 });
    for (const more of [1, 2, 3]) expect(sheets(filled(d, plan.sets + more))).toEqual({ [CARD.id]: 2 });
    expect(yieldReport(next).pct).toBeGreaterThan(yieldReport(d).pct * 4);
    // full: nothing more
    expect(fill(next).plan).toMatchObject({ now: 5, sets: 5 });
  });

  it('never cuts fewer: copies that take two sheets fill both', () => {
    const { plan, next } = fill(tray(60, 60, 50, 6));
    expect(plan.sets).toBeGreaterThanOrEqual(10);
    expect(sheets(next)).toEqual({ [CARD.id]: 2 });
  });

  it('fills by whole sets, each material on its own sheets', () => {
    let d = createDesign(CARD);
    const box = addRootPanel(d, 0, 0, 60, 40), slip = addRootPanel(d, 200, 0, 30, 20);
    addTray(d, box, 20);
    d.pieces[box] = { quantity: 2 };
    d.pieces[slip] = { quantity: 6 };
    d = settle(d, solve);
    const { plan, next } = fill(d);
    expect(plan).toMatchObject({ now: 2, pieces: 4 });
    expect(plan.sets).toBeGreaterThan(6);
    expect(next.pieces[slip].quantity).toBe(3 * next.pieces[box].quantity);
    expect(sheets(next)).toEqual({ [CARD.id]: 1 });

    // a base of plywood in each set: whichever board is full first ends it
    const two = edit(d, (x) => {
      x.materials = { [PLY.id]: structuredClone(PLY) };
      const base = addRootPanel(x, 0, 200, 200, 130);
      x.panels[base].material = PLY.id;
      x.pieces[base] = { quantity: 2 };
    });
    expect(Object.keys(sheets(two))).toHaveLength(2);
    const f = fill(two);
    expect(f.plan.sets).toBe(4);
    expect(sheets(f.next)).toEqual(sheets(two));
  });

  it('leaves a piece placed by hand where it is, and fills the leftovers chosen', () => {
    const d = tray(60, 60, 50, 2);
    const key = layoutOf(d).copies[0].key;
    const moved = edit(d, (x) => placeByHand(x, layoutOf(d), key, { sheet: 0, x: 170, y: 60, rot: 0 }));
    const { plan, next } = fill(moved);
    for (const k of Object.keys(layoutOf(moved).placements)) expect(layoutOf(next).placements[k]).toMatchObject({ x: layoutOf(moved).placements[k].x, y: layoutOf(moved).placements[k].y });
    expect(sheets(next)).toEqual({ [CARD.id]: 1 });
    expect(plan.sets).toBeGreaterThanOrEqual(2);

    const small = edit(tray(60, 40, 15), (x) => void (x.leftovers = [{ id: 'a', board: boardOf(CARD), w: 260, h: 200 }, { id: 'b', board: boardOf(CARD), w: 240, h: 180 }]));
    const f = fill(small);
    expect(yieldReport(f.next)).toMatchObject({ sheets: 0, leftovers: 2 });
    expect(yieldReport(filled(small, f.plan.sets + 1)).sheets).toBe(1);
  });

  it('leaves the registration marks of a printed sheet their places', () => {
    const d = tray(80, 50, 0);
    const plain = fill(d).plan.sets;
    const img = { id: 'abcd'.repeat(8), name: 'dot.png', w: 100, h: 100 };
    const printed = edit(d, (x) => void addPrint(x, x.order[0], newPrintAt(x, x.order[0], img)));
    const { plan, next } = fill(printed);
    expect(plan.marks).toBe(true);
    expect(plan.sets).toBeGreaterThan(plain * 0.8);
    expect(plan.sets).toBeLessThanOrEqual(plain);
    const [s] = prepareExport(next).sheets;
    const outlines = s.contours.filter((c) => c.role === 'outer').map((c) => flattenContour(c.contour, 0.1));
    expect(marksFit(outlines, s.w, s.h)).toBe(true);
    const [a, b, c] = registrationMarks(s);
    expect(b.x - a.x).toBeGreaterThan(s.w / 2);
    expect(a.y - c.y).toBeGreaterThan(s.h / 2);
  });

  it(`stops at ${MOST} copies, the card's own limit, in a second or two`, () => {
    const at = performance.now();
    const { plan } = fill(tray(12, 10, 0, 1, CORR));
    expect(plan.sets).toBe(MOST);
    expect(performance.now() - at).toBeLessThan(20_000);
  });

  it('random designs: never another sheet, whole sets, and no room for one or two more', { timeout: 60_000 }, () => {
    let grew = 0;
    for (let seed = 1; seed <= 25; seed++) {
      seedMath(500 + seed);
      const r = rng(500 + seed);
      const d = randomDesign(r, { maxRoots: 2, materials: r.chance(0.3) }).d;
      for (const k of Object.keys(d.pieces)) d.pieces[k].quantity = r.int(1, 3);
      d.placements = {};
      const job = fillJob(d);
      if (!job) continue;
      // as the worker gets it
      const light = lightJob({ ...nestJob(d), copies: job.set.map((s) => s.c) }).copies;
      const plan = planFill(structuredClone({ ...job, set: job.set.map((s, i) => ({ ...s, c: light[i] })) }));
      const count = (n: number) => {
        const j = nestJob(filled(d, n));
        return Object.fromEntries(sheetGroups(j.d, n === plan.sets ? plan.placements : nest(j.d, j.copies)).map((g) => [g.mat, g.sheets]));
      };
      const was = count(plan.now), more = (n: number) => Object.entries(count(n)).some(([m, k]) => k > was[m]);
      if (plan.sets > plan.now) grew++;
      expect(more(plan.sets), `seed ${seed}`).toBe(false);
      expect(Object.values(setsOf(d, plan.sets)).every(Number.isInteger), `seed ${seed}`).toBe(true);
      if (!plan.marks) for (const k of [1, 2]) expect(more(plan.sets + k), `seed ${seed} +${k}`).toBe(true);
    }
    expect(grew).toBeGreaterThan(5);
  });
});
