import type { BendLimits, MaterialProfile } from '../model/types';
import { bendOf } from '../model/materials';
import type { KerfMode } from '../export/prepare';
import { couponId, type CouponSetup } from './coupons';
import { bendLimitReading, kerfReadings, runningSeries, slotSeries, thicknessReading } from './measure';

const DRAFT = 'cutforge.calibration.draft.v1';
const LIBRARY = 'cutforge.calibration.library.v1';
const MAX_RECORDS = 60;

export type CalibrationDraft = {
  project: string; target: string; page: number;
  name: string; setup: string; stock: string; face: string; grain: CouponSetup['grain'];
  thickness: string[]; readings: string[]; manual: boolean; provenance: string;
  kerf: string; resolution: string; start: string; step: string; review: boolean;
  mode: KerfMode; reference?: string; record?: string; tested: string; chosen: number;
  bendR?: string; foldAllowance?: string;
  runningStart?: string; runningStep?: string; runningTested?: string; runningChosen?: number;
};

export type CalibrationRecord = {
  version: 1; id: string; revision: number; timestamp: string; source: string;
  draft: CalibrationDraft; profile: MaterialProfile;
};

const text = (v: unknown, max = 80): v is string => typeof v === 'string' && v.length <= max;
const number = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const values = (v: unknown, len: number) => Array.isArray(v) && v.length === len && v.every((s) => text(s, 16));

function validDraft(d?: CalibrationDraft): d is CalibrationDraft {
  return !!d && [d.project, d.target, d.setup, d.stock, d.face, d.name, d.provenance, d.tested].every((s) => text(s))
    && ['x', 'y', 'none'].includes(d.grain) && number(d.page, 0, 3) && Number.isInteger(d.page)
    && (d.reference === undefined || text(d.reference, 24)) && (d.record === undefined || (text(d.record) && /^cal-[a-z0-9-]+$/.test(d.record)))
    && values(d.thickness, 3) && values(d.readings, 4)
    && [d.kerf, d.resolution, d.start, d.step].every((s) => text(s, 16))
    && typeof d.manual === 'boolean' && typeof d.review === 'boolean'
    && ['nominal', 'compensated'].includes(d.mode) && Number.isInteger(d.chosen) && number(d.chosen, -1, 5)
    && (d.bendR === undefined || text(d.bendR, 16))
    && (d.foldAllowance === undefined || text(d.foldAllowance, 16))
    && (d.runningStart === undefined || text(d.runningStart, 16))
    && (d.runningStep === undefined || text(d.runningStep, 16))
    && (d.runningTested === undefined || text(d.runningTested, 24))
    && (d.runningChosen === undefined || (Number.isInteger(d.runningChosen) && number(d.runningChosen, -1, 5)));
}

export function initialDraft(project: string, m: MaterialProfile): CalibrationDraft {
  return {
    project, target: m.id, page: 0, name: '', setup: '', stock: '', face: '', grain: m.grain,
    thickness: ['', '', ''], readings: ['', '', '', ''], manual: false, provenance: '',
    kerf: String(m.kerf), resolution: '0.01', start: '0', step: '0.05', review: false,
    mode: 'compensated', tested: '', chosen: 0,
  };
}

export function readDraft(project: string, fallback: MaterialProfile) {
  try {
    const data = localStorage.getItem(DRAFT);
    const draft: CalibrationDraft = data && data.length < 4000 ? JSON.parse(data) : undefined;
    if (validDraft(draft) && draft.project === project) return draft;
  } catch { /* A new draft can still be used in memory. */ }
  return initialDraft(project, fallback);
}

export function writeDraft(draft: CalibrationDraft) {
  try {
    localStorage.setItem(DRAFT, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export const readNumber = (x: string) => x.trim() ? Number(x.replace(',', '.')) : NaN;

export function measured(d: CalibrationDraft, base: MaterialProfile) {
  const thickness = thicknessReading(d.thickness.filter((s) => s.trim()).map(readNumber));
  const reference = thickness && couponId('kerf', { ...base, thickness: thickness.median }, d);
  const reading = reference && d.reference === reference
    ? kerfReadings(d.readings.map(readNumber), readNumber(d.resolution), readNumber(d.step)) : undefined;
  const manual = readNumber(d.kerf);
  const kerf = d.manual
    ? (number(manual, 0, 2) && d.provenance.trim() ? manual : undefined)
    : reading?.review && !d.review ? undefined : reading?.kerf;
  const m = thickness && kerf !== undefined ? { ...base, thickness: thickness.median, kerf, grain: d.grain } : undefined;
  return { thickness, reference, reading, m };
}

export function selectedFit(d: CalibrationDraft, material: MaterialProfile) {
  const from = readNumber(d.start), step = readNumber(d.step);
  const expected = couponId('fit', material, d, [material.kerf, from, step, d.mode]);
  return d.tested === expected ? slotSeries(material.thickness, from, step)?.find((s) => s.number === d.chosen) : undefined;
}

export function selectedRunningFit(d: CalibrationDraft, material: MaterialProfile) {
  if (!d.runningTested || !d.runningChosen || d.runningChosen < 1) return undefined;
  const from = readNumber(d.runningStart ?? ''), step = readNumber(d.runningStep ?? '');
  const expected = couponId('running', material, d, [material.kerf, from, step, d.mode]);
  return d.runningTested === expected ? runningSeries(material.thickness, from, step)?.find((s) => s.number === d.runningChosen) : undefined;
}

export function calibratedBend(d: CalibrationDraft, base: MaterialProfile): { bend?: BendLimits; foldAllowance?: number } | undefined {
  const hasBendR = !!(d.bendR && d.bendR.trim());
  const hasFold = !!(d.foldAllowance && d.foldAllowance.trim());
  if (!hasBendR && !hasFold) return {};
  const r = hasBendR ? readNumber(d.bendR!) : bendOf(base).patternR;
  const fold = hasFold ? readNumber(d.foldAllowance!) : undefined;
  const reading = bendLimitReading(r, fold);
  if (!reading) return undefined;
  return {
    ...(hasBendR ? { bend: { ...bendOf(base), patternR: reading.patternR } } : {}),
    ...(reading.foldAllowance !== undefined ? { foldAllowance: reading.foldAllowance } : {}),
  };
}

function validRecord(r?: CalibrationRecord): r is CalibrationRecord {
  if (!r || r.version !== 1 || !text(r.id) || !/^cal-[a-z0-9-]+$/.test(r.id) || !text(r.timestamp) || !Number.isFinite(Date.parse(r.timestamp))
    || !text(r.source) || !number(r.revision, 1, 100000) || !Number.isInteger(r.revision) || !validDraft(r.draft)) return false;
  const m = r.profile;
  if (!m || m.id !== r.id || !text(m.nameKey) || !m.nameKey.trim() || !['card', 'corrugated', 'plywood'].includes(m.kind)
    || !['x', 'y', 'none'].includes(m.grain) || !number(m.thickness, 0.1, 20) || !number(m.clearance, 0, 2)
    || (m.runningClearance !== undefined && !number(m.runningClearance, 0, 2.5))
    || !number(m.kerf, 0, 2) || !number(m.foldAllowance, 0, 20) || !number(m.sheetW, 50, 3000) || !number(m.sheetH, 50, 3000)
    || (m.setup !== undefined && !text(m.setup)) || (m.density !== undefined && !number(m.density, 0.01, 25))) return false;
  if (m.bend && (![m.bend.smoothR, m.bend.patternR, m.bend.pitch].every((x) => number(x, 0.001, 5000))
    || !number(m.bend.k, 0, 1) || (m.bend.strain !== undefined && !number(m.bend.strain, 0, 1)))) return false;
  if (m.lines && ![m.lines.perf, m.lines.crease].every((a) => Array.isArray(a) && a.length === 2 && a.every((v) => number(v, 0.001, 5000)))) return false;
  const original = { ...m, id: r.source };
  const { m: result } = measured(r.draft, original);
  if (!result || result.thickness !== m.thickness || result.kerf !== m.kerf || result.grain !== m.grain
    || selectedFit(r.draft, original)?.clearance !== m.clearance) return false;
  if (m.runningClearance !== undefined && selectedRunningFit(r.draft, original)?.clearance !== m.runningClearance) return false;
  return true;
}

export function parseLibrary(raw: string): CalibrationRecord[] {
  if (raw.length > 300000) throw new Error('library size');
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Array.isArray(data.records) || data.records.length > MAX_RECORDS
    || !data.records.every(validRecord) || new Set(data.records.map((r: CalibrationRecord) => r.id)).size !== data.records.length) throw new Error('invalid library');
  // Only accepted fields travel with a profile when it is copied into a design.
  return data.records.map((r: CalibrationRecord) => {
    const { id, kind, nameKey, thickness, clearance, runningClearance, kerf, grain, sheetW, sheetH, foldAllowance, setup, bend, lines, density } = r.profile;
    return { id: r.id, version: 1 as const, revision: r.revision, timestamp: r.timestamp, source: r.source, draft: r.draft, profile: { id, kind, nameKey, thickness, clearance,
      ...(runningClearance !== undefined ? { runningClearance } : {}),
      kerf, grain, sheetW, sheetH, foldAllowance, setup,
      ...(density !== undefined ? { density } : {}),
      bend: bend && { smoothR: bend.smoothR, patternR: bend.patternR, pitch: bend.pitch, k: bend.k, strain: bend.strain },
      lines: lines && { perf: lines.perf, crease: lines.crease } } };
  });
}

export function libraryJson(records: CalibrationRecord[]) {
  return JSON.stringify({ version: 1, records });
}

export function loadLibrary() {
  const raw = localStorage.getItem(LIBRARY);
  return raw ? parseLibrary(raw) : [];
}

export function saveLibrary(records: CalibrationRecord[]) {
  const raw = libraryJson(records);
  parseLibrary(raw);
  localStorage.setItem(LIBRARY, raw);
}
