// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { contourBBox } from '../src/geom/vec';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addRoundPanel, createDesign, solve } from '../src/model/ops';
import { addSlideMotion, addSpinMotion, borePlay, runningPlay } from '../src/model/motion';
import { ancestorMotions, motionTransforms } from '../src/model/motionGraph';
import { motionIssues } from '../src/model/motionChecks';
import { rotation, point } from '../src/kinematics/pose';
import { splitPinBores } from '../src/kinematics/fastener';
import { prepareExport } from '../src/export/prepare';
import { bendLimitReading, runningSeries } from '../src/calibration/measure';
import { couponId, fitCoupon, runningFitCoupon } from '../src/calibration/coupons';
import { calibratedBend, initialDraft, libraryJson, measured, parseLibrary, selectedRunningFit, type CalibrationRecord } from '../src/calibration/sessions';
import { placePullTab, pullTabFits, pullTabFromLayer, pullTabGeometry, pullTabsFor, wheelFromLayer, wheelGeometry } from '../src/popup/attachments';
import { cuttingFile, fabricationDesign, loadArtwork, printDocument } from '../src/popup/fabrication';
import { blank, newLayer } from '../src/popup/model';
import { loadBook, saveBook } from '../src/popup/session';
import { classMaterial } from '../worker/classMaterial';
import type { MaterialProfile } from '../src/model/types';

const card = MATERIALS.find((m) => m.id === 'card-0.5')!;
const plywood = MATERIALS.find((m) => m.id === 'ply-3')!;
const setup = { grain: 'x' as const, setup: 'Laser A', stock: 'Batch 1', face: 'Top' };
const art = { id: 'sample:cabin', name: 'Cabin', w: 100, h: 100 };

beforeEach(() => {
  localStorage.clear();
  loadBook('Empty');
});

it('calibrates running fits and bend limits while keeping v1 records backwards-compatible', () => {
  const series = runningSeries(3, 0.2, 0.1)!;
  expect(series).toHaveLength(5);
  expect(series[0]).toEqual({ number: 1, clearance: 0.2, bore: 3.7, slot: 3.4 });
  expect(runningSeries(3, 0.5, 0.6)).toBeUndefined();
  expect(bendLimitReading(6.5, 0.4)).toEqual({ patternR: 6.5, foldAllowance: 0.4 });
  expect(bendLimitReading(0.1)).toBeUndefined();

  const draft = {
    ...initialDraft('proj', plywood),
    ...setup,
    manual: true,
    kerf: '0.15',
    provenance: 'micrometer',
    thickness: ['3', '', ''],
    chosen: 3,
    bendR: '22',
    foldAllowance: '0',
    runningStart: '0.2',
    runningStep: '0.1',
    runningChosen: 3,
  };
  const { m } = measured(draft, plywood);
  draft.tested = fitCoupon(m!, draft, 0, 0.05, 'compensated')!.id;
  const runCoupon = runningFitCoupon(m!, draft, 0.2, 0.1, 'compensated')!;
  draft.runningTested = runCoupon.id;
  expect(runCoupon.entries[2].clearance).toBe(0.4);
  expect(selectedRunningFit(draft, m!)?.clearance).toBe(0.4);
  expect(calibratedBend(draft, plywood)?.bend?.patternR).toBe(22);

  const calProfile: MaterialProfile = {
    ...m!,
    id: 'cal-run-1',
    nameKey: 'Plywood Calibrated',
    clearance: 0.1,
    runningClearance: 0.4,
    bend: calibratedBend(draft, plywood)!.bend,
  };
  const rec: CalibrationRecord = {
    id: 'cal-run-1',
    version: 1,
    revision: 1,
    timestamp: new Date(0).toISOString(),
    source: plywood.id,
    draft,
    profile: calProfile,
  };
  const parsed = parseLibrary(libraryJson([rec]))[0].profile;
  expect(parsed.runningClearance).toBe(0.4);
  expect(parsed.bend?.patternR).toBe(22);

  // Class snapshot validator preserves bounded runningClearance and rejects out-of-range values.
  expect(classMaterial(calProfile)?.runningClearance).toBe(0.4);
  expect(classMaterial({ ...calProfile, runningClearance: 3.1 })).toBeUndefined();
});

it('applies runningClearance to slide tracks, self axles, and split-pin rotor bores', () => {
  const customPly: MaterialProfile = { ...plywood, runningClearance: 0.75 };
  expect(runningPlay(customPly)).toBe(0.75);
  expect(borePlay(customPly)).toBe(0.75);
  expect(splitPinBores(3.5, 0.75)).toEqual({ host: 3.7, rotor: 4.25 });

  const d = createDesign(customPly);
  const base = addRootPanel(d, 0, 0, 140, 100);
  const rotor = addRoundPanel(d, 160, 0, 30, 30, { shape: 'circle' })!;
  const m = addSpinMotion(d, base, rotor, { fastener: 'self', at: { x: 70, y: 50 } })!;
  const bore = d.panels[rotor].details.find((dt) => dt.id === `mot:${m.id}:bore`)!;
  expect(bore.w).toBe(Math.round((3 * Math.SQRT2 + 0.75) * 1000) / 1000);
});

it('evaluates moving hosts through nested transforms and detects moving-host clashes', () => {
  const d = createDesign(plywood);
  const ground = addRootPanel(d, 0, 0, 120, 90);
  const carriage = addRootPanel(d, 140, 0, 36, 36);
  const arm = addRootPanel(d, 200, 0, 50, 16);
  const pillar = addRootPanel(d, 270, 0, 18, 18);

  const slide = addSlideMotion(d, ground, carriage, { origin: { x: 30, y: 45 }, axis: { x: 1, y: 0 }, travel: [0, 30], style: 'rails' })!;
  const spin = addSpinMotion(d, carriage, arm, { at: { x: 18, y: 18 }, moverAt: { x: 10, y: 8 }, limits: [0, 180] })!;
  solve(d);

  expect(ancestorMotions(d, spin.id).map((m) => m.id)).toEqual([slide.id]);

  // Base rigid transform + nested child transforms compose cleanly.
  const baseRot = rotation([0, 0, 0], [0, 1, 0], 45);
  const composed = motionTransforms(d, { [slide.id]: 30, [spin.id]: 90 }, new Map([[ground, baseRot]]));
  expect(point(composed.get(arm)!, [0, 0, 0])).not.toEqual([0, 0, 0]);

  // Place pillar at arm's height, clear of arm's rest sweep (+50 max),
  // but hit when carriage slides +30 mm and arm sweeps!
  const armRest = d.panels[arm].frame;
  d.panels[pillar].frame = { ...armRest, o: [armRest.o[0] + 65, armRest.o[1], armRest.o[2]] };
  solve(d);
  const issues = motionIssues(d);
  expect(issues.some((i) => i.key === 'val.motionClash' && i.pair?.includes(arm) && i.pair?.includes(pillar))).toBe(true);
});

it('builds, validates, fabricates, prints, and persists Pop-up pull-tabs with calibrated card profiles', async () => {
  const orig = blank('Reveal Book');
  const layer = newLayer(art, 'floor', 110, 56, orig.size);
  const book = { ...orig, layers: [layer] };
  const tab = pullTabFromLayer(book, layer);
  expect(pullTabFits(book, tab)).toBe(true);

  const calibratedCard: MaterialProfile = {
    ...card,
    id: 'cal-card-heavy',
    nameKey: 'Card 300gsm',
    thickness: 0.42,
    runningClearance: 0.65,
    foldAllowance: 0.3,
  };
  const updated = placePullTab({ ...book, material: calibratedCard }, tab);
  expect(updated.layers).toEqual([]);
  expect(pullTabsFor(updated)).toHaveLength(1);

  // Pull-tab overlapping spine or an existing wheel is blocked.
  expect(pullTabFits(updated, { ...tab, y: 2 })).toBe(false);
  const wheelCandidate = wheelFromLayer(book, newLayer(art, 'floor', tab.x, tab.y, orig.size));
  expect(pullTabFits({ ...book, attachments: [{ ...wheelCandidate, id: 'w1', centre: { x: tab.x, y: tab.y } }] }, tab)).toBe(false);

  // Fabrication cuts window, slider strip (printed art), and bridge with calibrated play.
  const { design, spread } = fabricationDesign(updated, 'hand');
  expect(design.material.thickness).toBe(0.42);
  expect(design.panels[spread].details.some((dt) => dt.id === `window-${tab.id}` && dt.op === 'cut')).toBe(true);
  const prepared = prepareExport(design);
  expect(prepared.sheets.flatMap((s) => s.prints ?? [])).toHaveLength(1);

  // Wheel rotor bore also uses calibrated book runningClearance.
  const wheelBook = {
    ...orig,
    material: calibratedCard,
    attachments: [{ ...wheelCandidate, id: 'w2', host: { kind: 'page' as const, face: 'back' as const }, centre: { x: 55, y: 45 } }],
  };
  const wg = wheelGeometry(wheelBook.attachments[0], orig.size.depth, calibratedCard.runningClearance);
  expect(wg.bore.rotor).toBe(Math.round((3.5 + 0.65) * 1000) / 1000);
  const wPrep = prepareExport(fabricationDesign(wheelBook, 'hand').design);
  const wHoles = wPrep.sheets.flatMap((s) => s.contours.filter((c) => c.role === 'hole'))
    .map((c) => Math.round((contourBBox(c.contour).maxX - contourBBox(c.contour).minX) * 1000) / 1000).sort();
  expect(wHoles).toEqual([3.7, 4.15]);

  // Artwork loading, print HTML, cutter SVG, and localStorage round-trip.
  const imgs = await loadArtwork(updated);
  expect(imgs.has(art.id)).toBe(true);
  const html = printDocument(updated, imgs, 'hand', {
    title: 'Assembly', print: 'Print', instructions: 'Inst', legend: 'Legend', actual: 'Actual', scale: 'Scale',
    sheet: 'Sheet', name: 'Art', fromLeft: 'Left', floor: 'Floor', back: 'Back', support: 'Support',
    step: 'Step', stepInstructions: 'SI', mountedInstructions: 'MI', artBottom: 'B', artLeft: 'L',
    vfold: 'VF', vfoldInstructions: 'VFI', pulltab: 'Pull-tab reveal', pulltabInstructions: 'Slide & glue tabs.',
    vslot: 'VS', vslotInstructions: 'VSI', vslotAngle: 'A', vslotLean: 'B', vslotMount: 'M', mountSlot: 'Slot', mountTab: 'Tab', unit: 'mm',
  }, false);
  expect(html).toContain('Pull-tab reveal');
  expect(cuttingFile(fabricationDesign(updated, 'cutter').design)).toContain('<svg');

  expect(saveBook(updated)).toBe(true);
  const reloaded = loadBook('Fallback');
  expect(pullTabsFor(reloaded)).toHaveLength(1);
  expect(reloaded.material?.runningClearance).toBe(0.65);

  const g = pullTabGeometry(tab, orig.size.depth, calibratedCard.thickness, calibratedCard.runningClearance);
  expect(g.closureGap).toBe(0.84);
});
