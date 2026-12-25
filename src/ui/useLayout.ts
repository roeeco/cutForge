// A design's layout on a page (NESTING_PLAN.md N3): the one that will be cut, or, while a worker is still at it, one to
// look at meanwhile. Short ones are worked out at once.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { layJob, layoutNow, layoutOf, lightJob, meanwhile, nestJob, putLayout, shownLayout, type Laid, type NestJob, type Placements } from '../model/layout';
import type { Design } from '../model/types';
import { useStore } from '../store/store';

/** Pieces to lay at once, without a worker: a few milliseconds each on a slow laptop. */
const AT_ONCE = 8;

let version = 0;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const done = (key: string, p: Placements) => {
  putLayout(key, p);
  version++;
  for (const f of [...listeners]) f();
};

let worker: Worker | null = null;
let broken = typeof Worker === 'undefined';
let busy: NestJob | null = null;
const queue = new Map<string, NestJob>();

function next(): void {
  if (busy || !queue.size) return;
  // the newest first: it is the design as it is now
  const j = [...queue.values()].pop()!;
  queue.delete(j.key);
  if (broken) {
    done(j.key, layJob(j));
    return next();
  }
  busy = j;
  try {
    worker ??= start();
    worker.postMessage(lightJob(j));
  } catch {
    fail();
  }
}
function start(): Worker {
  const w = new Worker(new URL('../model/nest.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (ev: MessageEvent<{ key: string; placements: Placements }>) => {
    busy = null;
    done(ev.data.key, ev.data.placements);
    next();
  };
  // a worker that cannot start or run: here instead
  w.onerror = fail;
  return w;
}
function fail() {
  broken = true;
  worker?.terminate();
  worker = null;
  const j = busy;
  busy = null;
  if (j) done(j.key, layJob(j));
  next();
}
function ask(j: NestJob) {
  if (busy?.key === j.key) return;
  queue.delete(j.key);
  queue.set(j.key, j);
  // designs already gone by while the worker was busy
  while (queue.size > 4) queue.delete(queue.keys().next().value!);
  next();
}

/** The design's layout, `ready` once it is the one that will be cut. While something is dragged, long ones wait for the drop. */
export function useLayout(d: Design): Laid {
  const dragging = useStore((s) => !!s.txnBase);
  const v = useSyncExternalStore(subscribe, () => version, () => version);
  const l = useMemo(() => layoutNow(d) ?? (nestJob(d).free <= AT_ONCE ? layoutOf(d) : meanwhile(d)), [d, v]);
  useEffect(() => {
    if (l.ready) shownLayout(d, l);
    else if (!dragging) ask(nestJob(d));
  }, [d, l, dragging]);
  return l;
}
