// *Fill the sheet*'s search on a page (NESTING_PLAN.md N4): in a worker of its own, so the cut plan goes on being laid out
// meanwhile, and stopped when the design changes or the answer is no longer wanted.
import { useCallback, useEffect, useRef, useState } from 'react';
import { filled, fillJob, planFill, type FillJob, type FillPlan } from '../model/fill';
import { lightJob, nestJob, putLayout } from '../model/layout';
import { useStore } from '../store/store';

/** Look, `then` with the answer; returns how to stop. */
function search(job: FillJob, then: (p: FillPlan) => void): () => void {
  let w: Worker | null = null, over = false;
  // no worker here: on the page, once it has said it is looking
  const here = () => {
    w?.terminate();
    w = null;
    setTimeout(() => !over && then(planFill(job)), 30);
  };
  try {
    w = new Worker(new URL('../model/nest.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<{ plan: FillPlan }>) => {
      w?.terminate();
      if (!over) then(ev.data.plan);
    };
    w.onerror = here;
    w.postMessage({ fill: job });
  } catch {
    here();
  }
  return () => {
    over = true;
    w?.terminate();
  };
}

export type Filling = { state: 'none' } | { state: 'looking' } | { state: 'found'; plan: FillPlan };

/** The search for the open design: start it, its answer, and do away with either. */
export function useFill(): { fill: Filling; look: () => void; close: () => void } {
  const live = useStore((s) => s.design);
  const [fill, setFill] = useState<Filling>({ state: 'none' });
  const stop = useRef<() => void>(() => {});
  const close = useCallback(() => {
    stop.current();
    setFill({ state: 'none' });
  }, []);
  // the answer belongs to the design it was asked of
  useEffect(() => close, [live, close]);
  const look = () => {
    const d = useStore.getState().design, job = fillJob(d);
    stop.current();
    if (!job) return;
    // (the worker needs the outlines alone)
    const light = lightJob({ ...nestJob(d), copies: job.set.map((s) => s.c) }).copies;
    setFill({ state: 'looking' });
    stop.current = search({ ...job, set: job.set.map((s, i) => ({ ...s, c: light[i] })) }, (plan) => {
      // the layout found is the one that will be cut: ready when the design has its copies
      if (!plan.marks) putLayout(nestJob(filled(d, plan.sets)).key, plan.placements);
      setFill({ state: 'found', plan });
    });
  };
  return { fill, look, close };
}
