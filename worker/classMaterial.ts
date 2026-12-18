import type { MaterialProfile } from '../src/model/types';

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const number = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const pair = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every((n) => number(n, 0.001, 5000));

/** Snapshot accepted by the classroom API. History stays in the teacher's local library. */
export function classMaterial(value: unknown): MaterialProfile | undefined {
  if (!object(value) || new TextEncoder().encode(JSON.stringify(value)).length > 5000) return undefined;
  const { id, nameKey, kind, thickness, kerf, clearance, runningClearance, foldAllowance, sheetW, sheetH, grain, setup, bend, lines, density } = value;
  if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || typeof nameKey !== 'string' || !nameKey.trim() || nameKey.length > 80
    || (kind !== 'card' && kind !== 'corrugated' && kind !== 'plywood') || (grain !== 'x' && grain !== 'y' && grain !== 'none')
    || !number(thickness, 0.1, 20) || !number(kerf, 0, 2) || !number(clearance, 0, 2) || !number(foldAllowance, 0, 20)
    || (runningClearance !== undefined && !number(runningClearance, 0, 2.5)) || (density !== undefined && !number(density, 0.01, 25))
    || !number(sheetW, 50, 3000) || !number(sheetH, 50, 3000) || (setup !== undefined && (typeof setup !== 'string' || setup.length > 80))) return undefined;
  const snapshot: MaterialProfile = { id, nameKey, kind, thickness, kerf, clearance, foldAllowance, sheetW, sheetH, grain };
  if (runningClearance !== undefined) snapshot.runningClearance = runningClearance;
  if (setup !== undefined) snapshot.setup = setup;
  if (density !== undefined) snapshot.density = density;
  if (bend !== undefined) {
    if (!object(bend)) return undefined;
    const { smoothR, patternR, pitch, k, strain } = bend;
    if (!number(smoothR, 0.001, 5000) || !number(patternR, 0.001, 5000) || !number(pitch, 0.001, 5000)
      || !number(k, 0, 1) || (strain !== undefined && !number(strain, 0, 1))) return undefined;
    snapshot.bend = { smoothR, patternR, pitch, k, strain };
  }
  if (lines !== undefined) {
    if (!object(lines) || !pair(lines.perf) || !pair(lines.crease)) return undefined;
    snapshot.lines = { perf: lines.perf, crease: lines.crease };
  }
  return snapshot;
}
