// A divider stands clear of the flaps that come in as its box closes (PACXIO_PORT_PLAN.md §3 step 4): a groove down
// from its top edge for each flap in its way, so it stays as tall as the walls let it be (the owner, 6 December 2026:
// "if a lid flap is in the way of the divider, the engine limits the divider's height, but it just make a groove for
// the flap instead"). Apart from foldChecks.ts, which must not load ops.ts.
import type { Design } from './types';
import { flapGrooves, GROOVE } from './foldChecks';

/**
 * Cut (again) a divider's grooves for the flaps that come in as the box closes: the grooves it had are taken off and
 * those the flaps need now are cut, each a rectangle from the groove's bottom to past the top edge (a cut across the
 * edge is part of the outline). Returns how many it has.
 */
export function grooveUnderFlaps(d: Design, id: string): number {
  const D = d.panels[id];
  if (!D) return 0;
  const had = D.details.filter((x) => x.id.startsWith(GROOVE));
  if (had.length) D.details = D.details.filter((x) => !x.id.startsWith(GROOVE));
  const gs = flapGrooves(d, id);
  const top = D.h + 1;
  gs.forEach((g, k) => {
    D.details.push({ id: `${GROOVE}${id}:${k}`, shape: 'rect', op: 'cut', cx: (g.x0 + g.x1) / 2, cy: (g.y + top) / 2, w: g.x1 - g.x0, h: top - g.y });
  });
  return gs.length;
}

/** A divider just made where no tool chose its height (pasted, carried to another packaging style): grooved for the flaps. */
export function settleUnderFlaps(d: Design, id: string): void {
  grooveUnderFlaps(d, id);
}
