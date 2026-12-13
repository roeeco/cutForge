import type { ProbMask, RgbaImage } from './types';

export type AiSegmentStatus = 'loading-model' | 'segmenting';

type WorkerRes =
  | { id: number; type: 'status'; status: AiSegmentStatus }
  | { id: number; type: 'result'; width: number; height: number; data: Uint8Array }
  | { id: number; type: 'error'; message: string };

let worker: Worker | undefined;
let nextId = 1;
const pending = new Map<number, {
  resolve: (mask: ProbMask) => void;
  reject: (err: Error) => void;
  onStatus?: (s: AiSegmentStatus) => void;
}>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerRes>) => {
      const msg = e.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      if (msg.type === 'status') {
        entry.onStatus?.(msg.status);
      } else if (msg.type === 'result') {
        pending.delete(msg.id);
        entry.resolve({ width: msg.width, height: msg.height, data: msg.data });
      } else {
        pending.delete(msg.id);
        entry.reject(new Error(msg.message));
      }
    };
    worker.onerror = (err) => {
      for (const [id, entry] of pending) {
        pending.delete(id);
        entry.reject(new Error(err.message || 'AI worker error'));
      }
      worker = undefined;
    };
  }
  return worker;
}

export function segmentWithU2NetP(img: RgbaImage, onStatus?: (s: AiSegmentStatus) => void): Promise<ProbMask> {
  if (typeof Worker === 'undefined') return Promise.reject(new Error('Web Workers are unavailable'));
  const w = getWorker();
  const id = nextId++;
  const copy = new Uint8ClampedArray(img.data);
  return new Promise<ProbMask>((resolve, reject) => {
    pending.set(id, { resolve, reject, onStatus });
    w.postMessage({ id, width: img.width, height: img.height, data: copy }, [copy.buffer]);
  });
}
