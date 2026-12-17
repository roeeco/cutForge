import { expect, it } from 'vitest';
import { fullKerf, kerfReadings, slotSeries, thicknessReading } from '../src/calibration/measure';
import { initialDraft, libraryJson, measured, parseLibrary, selectedFit, type CalibrationRecord } from '../src/calibration/sessions';
import { couponId, fitCoupon } from '../src/calibration/coupons';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign } from '../src/model/ops';
import { calibrationPreview } from '../src/calibration/apply';

const plywood = MATERIALS.find((m) => m.id === 'ply-3')!;
const setup = { grain: 'x' as const, setup: 'Laser A', stock: 'September', face: 'A' };

it('takes thickness independently of either axis and rejects reversed kerf readings', () => {
  expect(thicknessReading([3.1, 3, 2.9])).toEqual({ median: 3, spread: 0.2 });
  expect(thicknessReading([3, 2.9])).toBeUndefined();
  expect(thicknessReading([3])).toEqual({ median: 3, spread: 0 });
  expect(fullKerf(20.15, 19.85)).toBe(0.15);
  expect(fullKerf(19.85, 20.15)).toBeUndefined();
  expect(kerfReadings([20.15, 19.85, 20.25, 19.75], 0.01, 0.05)?.review).toBe(true);
  expect(slotSeries(3, -0.01, 0.05)).toBeUndefined();
  expect(slotSeries(3, 0, 0.001)).toBeUndefined();
});

it('rejects a superseded fit and round-trips a bounded named record', () => {
  const draft = { ...initialDraft('project', plywood), ...setup, manual: true, kerf: '0.15',
    provenance: '20 mm plug and opening', thickness: ['3', '', ''], chosen: 3 };
  const { m } = measured(draft, plywood);
  const coupon = fitCoupon(m!, draft, 0, 0.05, 'compensated')!;
  draft.tested = coupon.id;
  expect(selectedFit(draft, m!)?.clearance).toBe(0.1);
  expect(selectedFit({ ...draft, setup: 'another laser' }, m!)).toBeUndefined();
  expect(selectedFit({ ...draft, mode: 'nominal' }, m!)).toBeUndefined();
  expect(selectedFit(draft, { ...m!, thickness: 3.1 })).toBeUndefined();
  const record: CalibrationRecord = { id: 'cal-1', version: 1, revision: 1, source: plywood.id,
    timestamp: new Date(0).toISOString(), draft, profile: { ...m!, id: 'cal-1', clearance: 0.1, nameKey: 'Plywood test' } };
  expect(parseLibrary(libraryJson([record]))[0].profile).toMatchObject(record.profile);
  expect(() => parseLibrary(libraryJson([{ ...record, profile: { ...record.profile, kerf: 30 } }]))).toThrow();
});

it('previews one material without mutating the source or reassigning a second material', () => {
  const d = createDesign(plywood);
  const a = addRootPanel(d, 0, 0, 60, 50);
  const b = addRootPanel(d, 120, 0, 60, 50);
  d.panels[b].material = MATERIALS[0].id;
  const json = JSON.stringify(d);
  const profile = { ...plywood, id: 'cal-1', thickness: 3.1, kerf: 0.15, clearance: 0.1 };
  const result = calibrationPreview(d, plywood.id, profile, 'compensated');
  expect(result.ok).toBe(true);
  if (!('result' in result)) throw new Error(result.reason);
  expect(result.result.material).toEqual(profile);
  expect(result.result.panels[b].material).toBe(MATERIALS[0].id);
  expect(result.result.panels[a].material).toBeUndefined();
  expect(JSON.stringify(d)).toBe(json);
});


it('requires the matching kerf reference before accepting axis readings', () => {
  const draft = { ...initialDraft('project', plywood), ...setup, thickness: ['3', '', ''],
    readings: ['20.15', '19.85', '20.15', '19.85'] };
  const reference = couponId('kerf', { ...plywood, thickness: 3 }, draft);
  expect(measured(draft, plywood).m).toBeUndefined();
  expect(measured({ ...draft, reference }, plywood).m?.kerf).toBe(0.15);
  expect(measured({ ...draft, reference, stock: 'Fresh stock' }, plywood).m).toBeUndefined();
});
