// PLYWOOD_ENGINE_PLAN.md E0: every preset the app offers on a material, at its defaults and at every listed style,
// and its fingerprint. Pairs the app never offers are skipped (`makes`), or they would report false changes.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';
import type { MaterialProfile } from '../../src/model/types';
import { defaults, generate, templateById, TEMPLATES } from '../../src/templates/registry';
import { chooseStyle, STYLES, styleListed } from '../../src/templates/styles';
import { makes } from '../../src/templates/types';
import { fingerprint, type Fingerprint } from './fingerprint';

/** '1': rewrite every fingerprint (an R2 or R3 change). 'add': write the new cases only (a new word or style), and still
 * fail on any case that changed or went. */
export const UPDATE = process.env.UPDATE_FINGERPRINTS === '1';
export const ADD = process.env.UPDATE_FINGERPRINTS === 'add';

export type Case = { name: string; template: string; params: Record<string, unknown> };

export function casesOf(m: MaterialProfile): Case[] {
  const out: Case[] = [];
  for (const t of TEMPLATES) {
    if (!makes(t, m)) continue;
    const base = defaults(t);
    out.push({ name: t.id, template: t.id, params: base });
    // and each word changed alone, where it is shown on this material: what an engine change must also leave as it was
    for (const p of t.params) {
      if (p.type !== 'choice' || (p.only && !p.only.includes(m.kind))) continue;
      if (p.when && !p.when(base, m)) continue;
      for (const o of p.options) if (o.value !== p.default) out.push({ name: `${t.id}/${p.key}=${o.value}`, template: t.id, params: { ...base, [p.key]: o.value } });
    }
  }
  for (const s of STYLES) {
    const t = templateById(s.structure);
    if (!t || !makes(t, m) || !styleListed(s, m, defaults(t), templateById)) continue;
    const r = chooseStyle(s, m, defaults(t), templateById);
    if (r) out.push({ name: `style:${s.id}`, template: r.id, params: r.params });
  }
  return out;
}

type Entry = Fingerprint | { refused: string };

/** A seeded stand-in for Math.random: a design's id is random, and a few builders use it as a seed (which crease of an
 * overlapping strip becomes the glued seam), so each build starts from the same seed. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sweep(m: MaterialProfile): Record<string, Entry> {
  const out: Record<string, Entry> = {};
  const random = Math.random;
  try {
    for (const c of casesOf(m)) {
      Math.random = seeded(1);
      try {
        out[c.name] = fingerprint(generate(templateById(c.template)!, m, c.params as never));
      } catch (e) {
        out[c.name] = { refused: String((e as Error).message ?? e).slice(0, 120) };
      }
    }
  } finally {
    Math.random = random;
  }
  return out;
}

/** The file's text: cases in name order, so a rewrite shows only what changed. */
const sorted = (o: Record<string, Entry>) => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))), null, 1) + '\n';

/** Compare with tests/fingerprints/<material>.json, or write it with UPDATE_FINGERPRINTS=1. */
export function check(m: MaterialProfile) {
  const file = `tests/fingerprints/${m.id}.json`;
  const now = sweep(m);
  if (UPDATE || !existsSync(file)) {
    writeFileSync(file, sorted(now));
    return;
  }
  const was = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Entry>;
  const changed = Object.keys({ ...was, ...now })
    .filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]))
    .map((k) => {
      const a = (was[k] ?? {}) as Record<string, unknown>;
      const b = (now[k] ?? {}) as Record<string, unknown>;
      // only the parts that changed, so a failure reads at a glance
      const keys = Object.keys({ ...a, ...b }).filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]));
      return { name: k, ...(k in was ? {} : { added: true }), ...(k in now ? {} : { gone: true }), was: Object.fromEntries(keys.map((f) => [f, a[f]])), now: Object.fromEntries(keys.map((f) => [f, b[f]])) };
    });
  const old = changed.filter((c) => !c.added);
  if (ADD && !old.length && changed.length) writeFileSync(file, sorted({ ...was, ...now }));
  expect(ADD ? old : changed).toEqual([]);
}
