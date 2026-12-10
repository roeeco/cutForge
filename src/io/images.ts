// Pictures for cut and print, kept in this browser only (a database of their own, beside the design library): a design
// holds only a picture's id (a hash of its bytes, so one file added twice is kept once), its name and pixel size. The
// file is kept as it came, at full resolution, for export; the stage and the cut plan draw a smaller copy.
import { useEffect, useState } from 'react';

const DB = 'cutforge-images', STORE = 'images';
/** The longest side of the copy the editor draws (the 3D textures and the cut plan); exports use the file. */
export const PREVIEW_PX = 2048;
/** Raster pictures a browser draws. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];
export const isImageFile = (f: { type: string; name: string }) => IMAGE_TYPES.includes(f.type) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name);

export type StoredImage = { id: string; blob: Blob; name: string; type: string; w: number; h: number; added: number };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      let v: T | undefined;
      if (r) r.onsuccess = () => (v = r.result);
      t.oncomplete = () => resolve(v);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

async function hashOf(buf: ArrayBuffer): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
    return 'img_' + Array.from(h.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // no subtle crypto (an insecure origin): FNV-1a over the bytes and the length
  const a = new Uint8Array(buf);
  let x = 0x811c9dc5;
  for (let i = 0; i < a.length; i++) x = Math.imul(x ^ a[i], 0x01000193);
  return `img_${(x >>> 0).toString(16)}_${a.length.toString(16)}`;
}

/** A picture's pixel size (refused when the browser cannot draw it). */
async function sizeOf(blob: Blob): Promise<{ w: number; h: number }> {
  if (typeof createImageBitmap === 'function') {
    const b = await createImageBitmap(blob);
    const s = { w: b.width, h: b.height };
    b.close();
    return s;
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImg(url);
    return { w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });

/** Keep a picture file in this browser; its id, name and pixel size. */
export async function putImage(file: File | Blob, name = (file as File).name ?? 'picture'): Promise<{ id: string; name: string; w: number; h: number }> {
  const buf = await file.arrayBuffer();
  const id = await hashOf(buf);
  const have = await getImage(id).catch(() => undefined);
  if (have) return { id, name, w: have.w, h: have.h };
  const blob = file instanceof Blob ? file : new Blob([buf]);
  const { w, h } = await sizeOf(blob);
  if (!w || !h) throw new Error('image');
  const rec: StoredImage = { id, blob, name, type: blob.type || 'image/png', w, h, added: Date.now() };
  await run('readwrite', (s) => void s.put(rec, id));
  return { id, name, w, h };
}

export async function getImage(id: string): Promise<StoredImage | undefined> {
  return run<StoredImage>('readonly', (s) => s.get(id) as IDBRequest<StoredImage>);
}

/** The ids of every picture kept. */
export async function imageIds(): Promise<string[]> {
  return ((await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) ?? []).map(String);
}

export async function deleteImage(id: string): Promise<void> {
  await run('readwrite', (s) => void s.delete(id));
  cache.delete(id);
}

/** The file as a data: URL (for a self-contained SVG). */
export async function imageDataUrl(id: string): Promise<{ url: string; w: number; h: number } | null> {
  const rec = await getImage(id);
  if (!rec) return null;
  const url = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(rec.blob.type ? rec.blob : new Blob([rec.blob], { type: rec.type }));
  });
  return { url, w: rec.w, h: rec.h };
}

/** The file decoded at full resolution (for the PNG export). */
export async function imageBitmap(id: string): Promise<ImageBitmap | HTMLImageElement | null> {
  const rec = await getImage(id);
  if (!rec) return null;
  if (typeof createImageBitmap === 'function') return createImageBitmap(rec.blob);
  return loadImg(URL.createObjectURL(rec.blob));
}

/** What the editor draws of a picture: an object URL of a copy no larger than PREVIEW_PX, or `missing`. */
export type Preview = { url: string; w: number; h: number } | 'missing';
const cache = new Map<string, Promise<Preview>>();
const done = new Map<string, Preview>();
const listeners = new Set<() => void>();

async function makePreview(id: string): Promise<Preview> {
  const rec = await getImage(id).catch(() => undefined);
  if (!rec) return 'missing';
  const k = Math.min(1, PREVIEW_PX / Math.max(rec.w, rec.h));
  if (k >= 1 || typeof document === 'undefined') return { url: URL.createObjectURL(rec.blob), w: rec.w, h: rec.h };
  try {
    const bmp = await createImageBitmap(rec.blob);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(rec.w * k));
    c.height = Math.max(1, Math.round(rec.h * k));
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
    return { url: URL.createObjectURL(blob ?? rec.blob), w: rec.w, h: rec.h };
  } catch {
    return { url: URL.createObjectURL(rec.blob), w: rec.w, h: rec.h };
  }
}

/** Ask for a picture's preview (once); listeners hear when it is ready. */
export function loadPreview(id: string): Preview | undefined {
  if (done.has(id)) return done.get(id);
  if (!cache.has(id)) {
    const p = makePreview(id);
    cache.set(id, p);
    void p.then((v) => {
      done.set(id, v);
      listeners.forEach((f) => f());
    });
  }
  return undefined;
}

/** Forget that a picture was missing (after one is added, it may be the one a design asked for). */
export function retryMissing() {
  for (const [id, v] of done)
    if (v === 'missing') {
      done.delete(id);
      cache.delete(id);
    }
  listeners.forEach((f) => f());
}

/** A picture's preview in a component: undefined while it loads. */
export function usePreview(id: string | undefined): Preview | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return id ? loadPreview(id) : undefined;
}
