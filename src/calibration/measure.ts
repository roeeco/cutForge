import { SPLIT_PIN_SHAFT_D } from '../kinematics/fastener';

export const mm = (n: number) => Math.round(n * 1000) / 1000;

export function thicknessReading(samples: readonly number[]) {
  if (![1, 3].includes(samples.length) || samples.some((n) => !Number.isFinite(n) || n < 0.1 || n > 20)) return undefined;
  const sorted = [...samples].sort((a, b) => a - b);
  return { median: mm(sorted[Math.floor(sorted.length / 2)]), spread: mm(sorted.at(-1)! - sorted[0]) };
}

export function fullKerf(opening: number, plug: number) {
  if (![opening, plug].every((n) => Number.isFinite(n) && n >= 18 && n <= 22) || opening < plug) return undefined;
  return mm((opening - plug) / 2);
}

export function kerfReadings(readings: readonly number[], resolution: number, increment: number) {
  if (readings.length !== 4 || !Number.isFinite(resolution) || resolution < 0.001 || resolution > 1) return undefined;
  const x = fullKerf(readings[0], readings[1]), y = fullKerf(readings[2], readings[3]);
  if (x === undefined || y === undefined) return undefined;
  return { x, y, kerf: mm((x + y) / 2), review: mm(Math.abs(x - y)) >= Math.max(resolution, increment / 2) };
}

export function slotSeries(thickness: number, from: number, increment: number) {
  if (!thicknessReading([thickness]) || !Number.isFinite(from) || from < 0 ||
    !Number.isFinite(increment) || increment < 0.01 || mm(from + 4 * increment) > 2) return undefined;
  return Array.from({ length: 5 }, (_, i) => ({
    number: i + 1, clearance: mm(from + i * increment), width: mm(thickness + from + i * increment),
  }));
}

export function runningSeries(thickness: number, from: number, increment: number) {
  if (!thicknessReading([thickness]) || !Number.isFinite(from) || from < 0 ||
    !Number.isFinite(increment) || increment < 0.01 || mm(from + 4 * increment) > 2.5) return undefined;
  return Array.from({ length: 5 }, (_, i) => {
    const c = mm(from + i * increment);
    return {
      number: i + 1,
      clearance: c,
      bore: mm(SPLIT_PIN_SHAFT_D + c),
      slot: mm(thickness + 2 * c),
    };
  });
}

export function bendLimitReading(patternR: number, foldAllowance?: number) {
  if (!Number.isFinite(patternR) || patternR < 0.5 || patternR > 5000) return undefined;
  if (foldAllowance !== undefined && (!Number.isFinite(foldAllowance) || foldAllowance < 0 || foldAllowance > 20)) return undefined;
  return {
    patternR: mm(patternR),
    ...(foldAllowance !== undefined ? { foldAllowance: mm(foldAllowance) } : {}),
  };
}
