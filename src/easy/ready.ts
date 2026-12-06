// One finish (ONE_FRAME_PLAN.md U10): whether the design is ready to cut, worked out once for the badge, Guided's dot
// on the Cut tab and the Cut step's card, so they never disagree.
import { useDeferredValue, useMemo } from 'react';
import { useStore } from '../store/store';
import { validateOrNull, type Issue } from '../model/validate';
import type { Design } from '../model/types';
import { blocking } from './fix';

export type Ready = {
  /** The design checked (the live one, deferred while it changes). */
  d: Design;
  /** Its problems and notes; null when it cannot be checked (the editor's recovery card says so, BUGFIX_PLAN B4). */
  issues: Issue[] | null;
  /** What stops the cut. */
  blockers: Issue[];
  ok: boolean;
  /** Nothing to cut yet (no board; a shapes design before Make). */
  empty: boolean;
};

export function readyOf(d: Design): Omit<Ready, 'd'> {
  const empty = !d.order.length;
  const issues = empty ? [] : validateOrNull(d);
  const blockers = (issues ?? []).filter(blocking);
  return { issues, blockers, ok: blockers.length === 0, empty };
}

export function useReady(): Ready {
  const live = useStore((s) => s.design);
  const d = useDeferredValue(live);
  return useMemo(() => ({ d, ...readyOf(d) }), [d]);
}
