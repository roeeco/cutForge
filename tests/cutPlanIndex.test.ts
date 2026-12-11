import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CUT_PLAN_FILES } from '../src/views/cutPlanIndex';

describe('cut plan files (tools/split-cutplans.mjs)', () => {
  const dir = 'public/presets/cutplans';
  it('every key points at a plan file that exists', () => {
    const missing = Object.entries(CUT_PLAN_FILES).filter(([k, h]) => !existsSync(`${dir}/${k.slice(0, k.indexOf(':'))}/${h}.json`));
    expect(missing).toEqual([]);
  });
  it('every plan file is used, and no combined file is left to load whole', () => {
    const used = new Set(Object.entries(CUT_PLAN_FILES).map(([k, h]) => `${k.slice(0, k.indexOf(':'))}/${h}.json`));
    const files = readdirSync(dir).flatMap((m) => readdirSync(`${dir}/${m}`).map((f) => `${m}/${f}`));
    expect(files.filter((f) => !used.has(f))).toEqual([]);
    expect(readdirSync('public/presets').filter((f) => /^cutplans-.+\.json$/.test(f))).toEqual([]);
  });
});
