// The leftovers kept in this browser (NESTING_PLAN.md N6): what earlier sheets left, by board, to cut from again. The
// download adds what it leaves and marks what it cuts from; the app cannot know what was really cut, so each can be
// corrected, removed or put back.
import { useSyncExternalStore } from 'react';
import type { MaterialProfile, SheetLeftover } from '../model/types';
import type { PreparedSheet } from '../export/prepare';
import { leftoverSize } from '../export/leftovers';
import { boardOf } from '../model/sheets';
import { newId } from '../model/ops';

const KEY = 'cutforge.leftovers.v1';
/** How many are kept (the oldest used ones go first). */
const MOST = 200;

/** What a file was made of: the design (or batch) by id, and its name to show. */
export type Job = { id: string; name: string };
export type KeptLeftover = SheetLeftover & { /** The job that left it, and the size it had then. */ from?: Job & { w: number; h: number }; /** The job it was cut up for. */ used?: Job };

const isJob = (x: any): x is Job => !!x && typeof x.id === 'string' && typeof x.name === 'string';
/** The list as it was saved; what is damaged is left out. */
export function readKept(raw: string | null): KeptLeftover[] {
  try {
    const list = JSON.parse(raw ?? '[]');
    if (!Array.isArray(list)) return [];
    return list
      .filter((l) => l && typeof l.id === 'string' && typeof l.board === 'string' && [l.w, l.h].every((v) => Number.isFinite(v) && v >= 20 && v <= 3000))
      .map((l) => ({
        id: l.id, board: l.board, w: l.w, h: l.h,
        ...(isJob(l.from) && Number.isFinite((l.from as any).w) && Number.isFinite((l.from as any).h) ? { from: l.from as KeptLeftover['from'] } : {}),
        ...(isJob(l.used) ? { used: l.used } : {}),
      }));
  } catch {
    return [];
  }
}

/**
 * The list after a file is downloaded: `from` are the leftovers it is cut from, `left` what it leaves. Downloading a job
 * again takes the place of its last download, so nothing is counted twice; a size corrected by hand stays. A job cut
 * from its own leftover is another cut: what the first one left is still there.
 */
export function afterCut(list: KeptLeftover[], job: Job, from: string[], left: Omit<SheetLeftover, 'id'>[]): KeptLeftover[] {
  const want = left.map((l) => ({ ...l, taken: false }));
  const out: KeptLeftover[] = [];
  const another = list.some((l) => l.from?.id === job.id && from.includes(l.id));
  for (const l of list) {
    if (l.from?.id === job.id && !another) {
      const same = want.find((x) => !x.taken && x.board === l.board && x.w === l.from!.w && x.h === l.from!.h);
      if (same) same.taken = true;
      // left by the last download and not by this one: never cut, unless another job has used it since
      else if (!l.used || l.used.id === job.id) continue;
    }
    const { used, ...rest } = l;
    out.push(from.includes(l.id) ? { ...rest, used: job } : used && used.id !== job.id ? l : rest);
  }
  for (const { taken, ...l } of want) if (!taken) out.push({ id: newId('left'), ...l, from: { ...job, w: l.w, h: l.h } });
  while (out.length > MOST) out.splice(Math.max(0, out.findIndex((l) => l.used)), 1);
  return out;
}

/** What a file's sheets are cut from and what they leave. */
export function cutOf(groups: { profile: MaterialProfile; sheets: PreparedSheet[] }[]) {
  return {
    from: groups.flatMap((g) => g.sheets.flatMap((s) => (s.leftover ? [s.leftover] : []))),
    left: groups.flatMap((g) => g.sheets.flatMap((s) => (s.left ?? []).map((r) => ({ board: boardOf(g.profile), ...leftoverSize(r) })))),
  };
}

// ---------------------------------------------------------------- the browser's list

let cache: { raw: string | null; list: KeptLeftover[] } = { raw: null, list: [] };
const read = (): KeptLeftover[] => {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cache.list;
  }
  if (raw !== cache.raw) cache = { raw, list: readKept(raw) };
  return cache.list;
};
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  window.addEventListener('storage', f);
  return () => {
    listeners.delete(f);
    window.removeEventListener('storage', f);
  };
};

export const keptLeftovers = read;
export function setKept(fn: (list: KeptLeftover[]) => KeptLeftover[]) {
  const list = fn(read()), raw = JSON.stringify(list);
  cache = { raw, list };
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // storage unavailable or full: kept until the page closes
  }
  tell();
}
export const useKept = (): KeptLeftover[] => useSyncExternalStore(subscribe, read, read);

/** Note a downloaded file: what it is cut from is used, what it leaves is kept. */
export function noteCut(job: Job, groups: { profile: MaterialProfile; sheets: PreparedSheet[] }[]) {
  const { from, left } = cutOf(groups);
  // (a job that never had to do with leftovers changes nothing)
  if (!from.length && !left.length && !read().some((l) => l.from?.id === job.id || l.used?.id === job.id)) return;
  setKept((list) => afterCut(list, job, from, left));
}
