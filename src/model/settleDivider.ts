// A divider made where no tool chose its height (pasted, carried to another packaging style) goes just under the flaps
// that come in as its box closes (PACXIO_PORT_PLAN.md §3 step 4). Apart from foldChecks.ts, which must not load ops.ts.
import type { Design } from './types';
import { dividerHits } from './foldChecks';
import { MIN_PANEL, setPanelSize } from './ops';

/**
 * A divider just made where no tool chose its height (pasted, carried to another packaging style): as much lower as
 * the flaps that come in as the box closes need, where that leaves it standing; else as it is, for the check to name.
 */
export function settleUnderFlaps(d: Design, id: string): void {
  const hits = dividerHits(d, id);
  if (!hits.length || hits.some((x) => x.key !== 'val.flapHitsDivider')) return;
  const by = Math.max(...hits.map((x) => (x.key === 'val.flapHitsDivider' ? x.by : 0)));
  const h = Math.floor((d.panels[id].h - by) * 10) / 10;
  if (h >= MIN_PANEL) setPanelSize(d, id, undefined, h);
}
