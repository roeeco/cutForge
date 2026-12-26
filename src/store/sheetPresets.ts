// The sheet sizes saved in this browser, beside the built-in ones: a size to cut from again, with a name if it was given one.
import { useSyncExternalStore } from 'react';
import { SHEET_SIDE } from '../model/sheetSize';
import { newId } from '../model/ops';

const KEY = 'cutforge.sheetPresets.v1';
/** How many are kept, and how long a name may be. */
const MOST = 24;
export const NAME_MOST = 40;

export type SheetPreset = { id: string; w: number; h: number; name?: string };

const side = (v: unknown): v is number => typeof v === 'number' && v >= SHEET_SIDE.min && v <= SHEET_SIDE.max;
/** The list as it was saved; what is damaged is left out. */
export function readPresets(raw: string | null): SheetPreset[] {
  try {
    const list = JSON.parse(raw ?? '[]');
    if (!Array.isArray(list)) return [];
    return list
      .filter((x) => x && typeof x.id === 'string' && side(x.w) && side(x.h))
      .slice(0, MOST)
      .map((x) => ({ id: x.id, w: x.w, h: x.h, ...(typeof x.name === 'string' && x.name.trim() ? { name: x.name.trim().slice(0, NAME_MOST) } : {}) }));
  } catch {
    return [];
  }
}

/** The list with one more size; one of the same size gives its place to it. */
export function withPreset(list: SheetPreset[], size: { w: number; h: number }, name = '', id = newId('sheet')): SheetPreset[] {
  const n = name.trim().slice(0, NAME_MOST);
  return [...list.filter((x) => x.w !== size.w || x.h !== size.h), { id, w: size.w, h: size.h, ...(n ? { name: n } : {}) }].slice(-MOST);
}

// ---------------------------------------------------------------- the browser's list

let cache: { raw: string | null; list: SheetPreset[] } = { raw: null, list: [] };
const read = (): SheetPreset[] => {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cache.list;
  }
  if (raw !== cache.raw) cache = { raw, list: readPresets(raw) };
  return cache.list;
};
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  window.addEventListener('storage', f);
  return () => {
    listeners.delete(f);
    window.removeEventListener('storage', f);
  };
};
function write(list: SheetPreset[]) {
  const raw = JSON.stringify(list);
  cache = { raw, list };
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // storage unavailable or full: kept until the page closes
  }
  listeners.forEach((f) => f());
}

export const useSheetPresets = (): SheetPreset[] => useSyncExternalStore(subscribe, read, read);
export const savePreset = (size: { w: number; h: number }, name?: string) => write(withPreset(read(), size, name));
export const removePreset = (id: string) => write(read().filter((x) => x.id !== id));
