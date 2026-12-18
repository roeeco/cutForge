// Client wrapper for the unified Geometry Worker (Phase D) with per-channel
// monotonic sequence-ID cancellation and synchronous in-process fallback when Worker
// is unavailable (Node / Vitest).
import type { Polyhedron } from '../model/polyhedron';
import type { Design, Sculpt, V3 } from '../model/types';
import { deriveWaffle, type WaffleModel } from '../waffle/derive';
import { buildSolid } from '../sculpt/build';
import { kernel } from '../sculpt/kernel';
import { shapePolyhedron } from '../sculpt/polyhedron';
import { computeSculptStats, type SculptStats } from '../sculpt/stats';
import type { GeoWorkerReq, GeoWorkerRes } from './geoWorkerTypes';

export type GeoResult<T> = { cancelled: true } | { cancelled: false; value: T };

type PendingEntry = {
  channel: string;
  resolve: (r: GeoResult<unknown>) => void;
  reject: (err: unknown) => void;
};

/** Execute a geometry request locally (used in Node/Vitest or when Web Workers are disabled). */
export async function runGeoLocal(req: GeoWorkerReq): Promise<unknown> {
  const k = await kernel();
  if (req.op === 'stagePoly') return shapePolyhedron(k, req.sculpt, req.facets, req.byShape);
  if (req.op === 'waffle') return deriveWaffle(k, req.design);
  if (req.op === 'solidStats') return computeSculptStats(k, req.design, req.selectedIds);
  const m = buildSolid(k, req.sculpt);
  if (m.isEmpty()) return null;
  const bb = m.boundingBox();
  return { min: [...bb.min] as V3, max: [...bb.max] as V3 };
}

export class GeoWorkerClient {
  private nextSeq = 0;
  private latestByChannel = new Map<string, number>();
  private pending = new Map<number, PendingEntry>();
  private worker: Worker | null = null;
  private runner?: (req: GeoWorkerReq) => Promise<unknown>;
  private useWorker: boolean;

  constructor(opts?: { runner?: (req: GeoWorkerReq) => Promise<unknown>; useWorker?: boolean }) {
    this.runner = opts?.runner;
    this.useWorker = opts?.useWorker ?? !opts?.runner;
  }

  private ensureWorker(): Worker | null {
    if (!this.useWorker || typeof Worker === 'undefined') return null;
    if (!this.worker) {
      this.worker = new Worker(new URL('./geo.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (ev: MessageEvent<GeoWorkerRes>) => this.onResponse(ev.data);
      this.worker.onerror = (ev) => {
        for (const [seq, entry] of [...this.pending]) {
          this.pending.delete(seq);
          entry.reject(new Error(ev.message || 'Geometry worker failed'));
        }
      };
    }
    return this.worker;
  }

  private onResponse(res: GeoWorkerRes) {
    const entry = this.pending.get(res.seq);
    if (!entry) return;
    this.pending.delete(res.seq);
    if (this.latestByChannel.get(entry.channel) !== res.seq) {
      entry.resolve({ cancelled: true });
      return;
    }
    if (res.ok) entry.resolve({ cancelled: false, value: res.result });
    else entry.reject(new Error(res.error));
  }

  /**
   * Dispatch a geometry request on `channel`. Any older in-flight request on the
   * same channel is immediately superseded and resolves `{ cancelled: true }`.
   */
  request<T>(
    channel: string,
    payload: Omit<Extract<GeoWorkerReq, { op: 'stagePoly' }>, 'seq'>
      | Omit<Extract<GeoWorkerReq, { op: 'waffle' }>, 'seq'>
      | Omit<Extract<GeoWorkerReq, { op: 'solidBox' }>, 'seq'>
      | Omit<Extract<GeoWorkerReq, { op: 'solidStats' }>, 'seq'>,
  ): Promise<GeoResult<T>> {
    const seq = ++this.nextSeq;
    const prevSeq = this.latestByChannel.get(channel);
    this.latestByChannel.set(channel, seq);
    if (prevSeq !== undefined) {
      const stale = this.pending.get(prevSeq);
      if (stale) {
        this.pending.delete(prevSeq);
        stale.resolve({ cancelled: true });
      }
    }

    const req = { ...payload, seq } as GeoWorkerReq;
    return new Promise<GeoResult<T>>((resolve, reject) => {
      this.pending.set(seq, {
        channel,
        resolve: resolve as (r: GeoResult<unknown>) => void,
        reject,
      });

      const w = this.ensureWorker();
      if (w) {
        w.postMessage(req);
        return;
      }

      const fn = this.runner ?? runGeoLocal;
      Promise.resolve()
        .then(() => fn(req))
        .then(
          (result) => this.onResponse({ seq, ok: true, result }),
          (err) => this.onResponse({ seq, ok: false, error: err instanceof Error ? err.message : String(err) }),
        );
    });
  }

  stagePoly(sculpt: Sculpt, opts?: { facets?: number; byShape?: Record<string, number> }): Promise<GeoResult<Polyhedron>> {
    return this.request<Polyhedron>('stagePoly', { op: 'stagePoly', sculpt, ...opts });
  }

  deriveWaffle(design: Design): Promise<GeoResult<WaffleModel>> {
    return this.request<WaffleModel>('waffle', { op: 'waffle', design });
  }

  solidBox(sculpt: Sculpt): Promise<GeoResult<{ min: V3; max: V3 } | null>> {
    return this.request<{ min: V3; max: V3 } | null>('solidBox', { op: 'solidBox', sculpt });
  }

  solidStats(design: Design, selectedIds: string[] = []): Promise<GeoResult<SculptStats>> {
    return this.request<SculptStats>('solidStats', { op: 'solidStats', design, selectedIds });
  }

  dispose() {
    for (const [seq, entry] of [...this.pending]) {
      this.pending.delete(seq);
      entry.resolve({ cancelled: true });
    }
    this.worker?.terminate();
    this.worker = null;
  }
}

export const geoWorker = new GeoWorkerClient();
