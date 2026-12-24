// The nester off the main thread (NESTING_PLAN.md N3): a job in, its placements out.
import { layJob, type NestJob } from './layout';

self.onmessage = (ev: MessageEvent<NestJob>) => {
  (self as unknown as Worker).postMessage({ key: ev.data.key, placements: layJob(ev.data) });
};
