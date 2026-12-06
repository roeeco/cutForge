// A lid that follows the walls (the owner, 5 December 2026) as the grow card and the stage see it: offered on a box
// wall's top edge when the walls beside it are not level with it (on by default there), with the ways it can close on
// this material; its preview made on a copy of the design (the stage draws it, the card counts its boards and says
// what it changes), and its ✓.
import type { Design } from '../model/types';
import { addFollowLid, followLocks, followPlan, type FollowLid, type FollowLock } from '../model/followLid';
import { matOf } from '../model/materials';
import { useStore, type GrowOptions } from '../store/store';

export type FollowChoice = {
  /** ✓ makes the following lid (the student's choice, else on where the tops are not level). */
  on: boolean;
  /** How it closes: the student's choice, else the first this box has room for. */
  lock: FollowLock;
  locks: FollowLock[];
  /** The tops beside the hinge are not level with it: an ordinary lid would not lie on them. */
  needed: boolean;
};

/** Whether a following lid is offered on this edge, and what the grow card has chosen for it; null when not offered. */
export function followChoice(d: Design, panelId: string, edge: string, grow: Pick<GrowOptions, 'follow' | 'followLock'>): FollowChoice | null {
  const plan = followPlan(d, panelId, edge);
  if (!plan) return null;
  const needed = !plan.level;
  const on = grow.follow ?? needed;
  // offered where the tops are not level, or where the student turned it on
  if (!needed && !on) return null;
  const locks = followLocks(matOf(d, panelId).kind);
  const lock = grow.followLock && locks.includes(grow.followLock) ? grow.followLock : (locks.find((l) => followPreview(d, panelId, edge, l).made) ?? locks[0]);
  return { on, lock, locks, needed };
}

export type FollowPreview = { design: Design; made: FollowLid | null; raised: number };

const previews = new WeakMap<Design, Map<string, FollowPreview>>();

/** The following lid made on a copy of the design (kept for that design): its boards, and how far the hinge wall goes up. */
export function followPreview(d: Design, panelId: string, edge: string, lock: FollowLock): FollowPreview {
  let m = previews.get(d);
  if (!m) previews.set(d, (m = new Map()));
  const k = `${panelId}|${edge}|${lock}`;
  let r = m.get(k);
  if (!r) {
    const copy: Design = JSON.parse(JSON.stringify(d));
    const made = addFollowLid(copy, panelId, edge, lock);
    const dy = (x: Design) => {
      const s = x.panels[panelId]?.sketch;
      return s?.kind === 'wall' ? (s.corners?.tl?.dy ?? 0) : 0;
    };
    r = { design: copy, made, raised: made ? Math.max(0, dy(copy) - dy(d)) : 0 };
    m.set(k, r);
  }
  return r;
}

/** ✓ on a following lid: made in one undo step, then selected. */
export function followGo(panelId: string, edge: string, lock: FollowLock): string | null {
  const st = useStore.getState();
  if (!followPreview(st.design, panelId, edge, lock).made) return null;
  let made: FollowLid | null = null;
  st.apply((d) => void (made = addFollowLid(d, panelId, edge, lock)));
  const lid = (made as FollowLid | null)?.lid ?? null;
  if (lid) useStore.getState().select({ kind: 'panel', id: lid });
  return lid;
}
