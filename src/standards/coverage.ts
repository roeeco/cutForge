// How much of pacxio's catalogue the library lists (STANDARD_LIBRARY_PLAN.md L1, L2): pacxio's 455 codes (325 FEFCO,
// 130 ECMA) from its own tables, read once as text by tools/pacxio-index.py into pacxioIndex.json (CutForge's own
// file, kept in the repo; the owner's answer to question 7). For the owner and the dev page; never shown to students.
import index from './pacxioIndex.json';
import { bareCode, STD_ENTRIES } from './entries';

export type PacxioRow = { code: string; catalogue: 'FEFCO' | 'ECMA'; series: string; table: string; built: 'tube' | 'tray' | 'set' | 'strip' | 'polygon'; desc: string; recipe?: { literal?: unknown; source?: string } };
export const PACXIO = index as unknown as { source: string; license: string; commit: string; series: Record<string, string>; common: string[]; codes: PacxioRow[] };
export const PACXIO_CODES: ReadonlySet<string> = new Set(PACXIO.codes.map((r) => r.code));

/** The codes the library lists (bare: *0427*, *A20.20.03.01*). */
export const listedCodes = (): Set<string> => new Set(STD_ENTRIES.map(bareCode).filter((c): c is string => !!c));

export type Coverage = { total: number; listed: number; ecma: { total: number; listed: number }; fefco: { total: number; listed: number }; bySeries: Record<string, { total: number; listed: number }>; notListed: string[] };

export function coverage(): Coverage {
  const on = listedCodes();
  const out: Coverage = { total: 0, listed: 0, ecma: { total: 0, listed: 0 }, fefco: { total: 0, listed: 0 }, bySeries: {}, notListed: [] };
  for (const r of PACXIO.codes) {
    const hit = on.has(r.code);
    const c = r.catalogue === 'ECMA' ? out.ecma : out.fefco;
    const s = (out.bySeries[r.series] ??= { total: 0, listed: 0 });
    for (const x of [out, c, s]) {
      x.total++;
      if (hit) x.listed++;
    }
    if (!hit) out.notListed.push(r.code);
  }
  return out;
}

