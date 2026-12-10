// The lid that fits a box best (the owner, 5 December 2026: "create the most ideal lid for the current state … non
// rectangular, non symmetrical and curved openings"; chosen: pick and adapt). It picks among the lids the app makes,
// adapted where the box needs it, and says why:
// - a carton closes with its tuck top;
// - walls whose tops are not level get a lid that follows them (src/model/followLid.ts), hinged on the highest wall
//   whose top is level, locked as well as the box has room for;
// - plywood with level walls all round: a Flat lid (one board, held by the walls' tabs) where the walls are straight,
//   else a plug lid (a top with a plug under it, which follows a round or curved outline);
// - card and corrugated: a lid folded off the back wall where one closes the box, else a cap, which fits over any outline.
import type { Design, FollowLock } from '../model/types';
import type { MsgKey } from '../i18n';
import { addFollowLid, followLocks, followNeeded, followPlan } from '../model/followLid';
import { checkEdit } from './afterEdit';
import { parentConnection } from '../model/ops';
import { matOf } from '../model/materials';
import { trayRing } from '../model/cartons';
import { keepingStatedSizes } from '../model/boxSize';
import { boxLid, lidStyleWhy, lidWhy, setBoxLid, type LidStyle } from './lid';

export type BestLid = {
  make: 'hinged' | 'liftoff' | 'follow';
  style?: LidStyle;
  /** A lid that follows the walls: the wall it is hinged on, and how it locks. */
  follow?: { wall: string; lock: FollowLock };
  /** Why this one, and what it is called. */
  why: MsgKey;
  what: MsgKey;
};

const cache = new WeakMap<Design, Map<string, BestLid | null>>();

/** The lid that fits this box best, and why; null when the box can have none. */
export function bestLid(d: Design, trayId: string): BestLid | null {
  let m = cache.get(d);
  if (!m) cache.set(d, (m = new Map()));
  if (!m.has(trayId)) m.set(trayId, pick(d, trayId));
  return m.get(trayId)!;
}

function pick(d: Design, trayId: string): BestLid | null {
  const t = d.trays?.[trayId];
  if (!t || t.lidOf) return null;
  if (t.base === 'open') return lidWhy(d, trayId, 'hinged') ? null : { make: 'hinged', why: 'lid.best.why.carton', what: 'lid.best.what.carton' };
  // a lid that follows the walls already: kept while the tops are still not level
  const cur = boxLid(d, trayId);
  if (cur.kind === 'follow') {
    const hinge = parentConnection(d, cur.lid)?.a.panelId;
    if (hinge && followNeeded(d, hinge, 'e2')) return { make: 'follow', follow: { wall: hinge, lock: cur.lock }, why: 'lid.best.why.follow', what: 'lid.best.what.follow' };
  }
  const follow = followBest(d, trayId);
  if (follow) return { make: 'follow', follow, why: 'lid.best.why.follow', what: 'lid.best.what.follow' };
  if (matOf(d, t.baseId).kind === 'plywood') {
    if (!lidStyleWhy(d, trayId, 'flat')) return { make: 'liftoff', style: 'flat', why: 'lid.best.why.plyFlat', what: 'lid.best.what.flat' };
    if (!lidStyleWhy(d, trayId, 'plug')) return { make: 'liftoff', style: 'plug', why: 'lid.best.why.plyPlug', what: 'lid.best.what.plug' };
  } else if (!lidWhy(d, trayId, 'hinged')) return { make: 'hinged', why: 'lid.best.why.hinged', what: 'lid.best.what.hinged' };
  return { make: 'liftoff', style: 'cap', why: 'lid.best.why.cap', what: 'lid.best.what.cap' };
}

/**
 * Where walls' tops are not level: the wall a lid that follows them is hinged on (the highest whose own top is level,
 * the back wall first among equals, then the longest) and the best lock this box has room for (a tab, then a tuck
 * flap, on card; a lip on plywood); null when the tops are level or no wall can carry one.
 */
function followBest(d: Design, trayId: string): { wall: string; lock: FollowLock } | null {
  const t = d.trays[trayId];
  const cands = trayRing(d, t)
    .map((r) => ({ r, plan: followPlan(d, r.wall, 'e2') }))
    .filter((x) => x.plan && !x.plan.level)
    .sort((a, b) => b.plan!.setup.hingeY - a.plan!.setup.hingeY || Number(b.r.edge === 'e2') - Number(a.r.edge === 'e2') || d.panels[b.r.wall].w - d.panels[a.r.wall].w);
  const kind = matOf(d, t.baseId).kind;
  const order: FollowLock[] = kind === 'plywood' ? ['lip', 'rest'] : ['tab', 'tuck', 'rest'];
  // each tried on a copy just as ✓ makes it (the box's old lid gone first), so ✓ makes what was offered; one the
  // edit's check would refuse (it breaks the box: a board through another) is not offered
  for (const c of cands)
    for (const lock of order.filter((l) => followLocks(kind).includes(l))) {
      const x: Design = JSON.parse(JSON.stringify(d));
      if (makeFollow(x, trayId, c.r.wall, lock) && !checkEdit(d, x).broke.length) return { wall: c.r.wall, lock };
    }
  return null;
}

function makeFollow(d: Design, trayId: string, wall: string, lock: FollowLock): boolean {
  let ok = false;
  keepingStatedSizes(d, () => {
    if (boxLid(d, trayId).kind !== 'none') setBoxLid(d, trayId, 'none');
    ok = !!d.panels[wall] && !!addFollowLid(d, wall, 'e2', lock);
  });
  return ok;
}

/** Does the box have it already? */
export function hasBestLid(d: Design, trayId: string, best: BestLid): boolean {
  const cur = boxLid(d, trayId);
  if (best.make === 'follow') return cur.kind === 'follow';
  if (best.make === 'liftoff') return cur.kind === 'liftoff' && cur.style === best.style;
  return cur.kind === best.make;
}

/**
 * Give the box its best lid (one edit; the caller's `apply` makes it one undo step), its old lid gone. What `bestLid`
 * offers was made on a copy just so, so this makes it.
 */
export function applyBestLid(d: Design, trayId: string, best: BestLid): boolean {
  if (best.make !== 'follow') return setBoxLid(d, trayId, best.make, best.style).ok;
  if (hasBestLid(d, trayId, best)) return true;
  return makeFollow(d, trayId, best.follow!.wall, best.follow!.lock);
}
