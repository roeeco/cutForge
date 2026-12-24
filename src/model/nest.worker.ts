// The nester off the main thread (NESTING_PLAN.md N3): a job in, its placements out; or *Fill the sheet*'s search (N4).
import { planFill, type FillJob } from './fill';
import { layJob, type NestJob } from './layout';

self.onmessage = (ev: MessageEvent<NestJob | { fill: FillJob }>) => {
  const j = ev.data;
  (self as unknown as Worker).postMessage('fill' in j ? { plan: planFill(j.fill) } : { key: j.key, placements: layJob(j) });
};
