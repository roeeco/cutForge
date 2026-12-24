// What a board being moved or resized lands on, and what it is joined to when let go (the owner, 22 December 2026: shown
// before the drop). The joints are not guessed: every step of a drag is settled as an edit is (`settleEdit`), so the
// ones it would make are in the design already.
import type { Connection, Design, V3 } from './types';
import { pairKey } from './ops';
import { moverSet } from './planeSnap';

/** The boards dragged, and the lines they landed on (in space; one of no length is a corner). */
export type Landing = { ids: string[]; segs: [V3, V3][] };

/** The boards that dragging `ids` joins, which were not joined at its start: each other board once, with its joint. */
export function joinsMade(base: Design, d: Design, ids: string[]): { c: Connection; other: string }[] {
  const pair = (c: Connection) => pairKey(c.a.panelId, c.b.panelId);
  const had = new Set(Object.values(base.connections).filter((c) => !c.broken).map(pair));
  const movers = moverSet(base, ids.filter((id) => base.panels[id]));
  const out = new Map<string, { c: Connection; other: string }>();
  for (const c of Object.values(d.connections)) {
    if (c.broken || had.has(pair(c))) continue;
    const [a, b] = [c.a.panelId, c.b.panelId];
    // the board that stayed where it was; between two that moved together, the one not dragged itself
    const other = movers.has(a) !== movers.has(b) ? (movers.has(a) ? b : a) : ids.includes(b) ? a : b;
    if (d.panels[other] && !out.has(other)) out.set(other, { c, other });
  }
  return [...out.values()];
}
