// The grow tutorial's practice board, and where it was seen (the owner, 25 December 2026: "for the first time a user
// anters workshop mode a short tutorial shows how to grow a wall … this tutorial runs once on foldable materials and
// once on plywood"). No store here: the store starts and ends the tutorial with these.
import type { Design, MaterialProfile } from '../model/types';
import { addRootPanel, createDesign } from '../model/ops';

/** The two ways boards join, so the two times it runs: folded and glued, or cut to fit. */
export type BoardFamily = 'foldable' | 'plywood';
export const familyOf = (m: Pick<MaterialProfile, 'kind'>): BoardFamily => (m.kind === 'plywood' ? 'plywood' : 'foldable');

/** The families it does not come up for by itself any more, apart by a space. */
export const GROW_TOUR_KEY = 'cutforge.growTour';
// (kept here as well, so a browser that stores nothing is asked once a visit and not again and again)
const here = new Set<BoardFamily>();

export function growTourSeen(f: BoardFamily): boolean {
  try {
    return here.has(f) || (localStorage.getItem(GROW_TOUR_KEY) ?? '').split(' ').includes(f);
  } catch {
    return here.has(f);
  }
}

function setSeen(fs: BoardFamily[]) {
  here.clear();
  for (const f of fs) here.add(f);
  try {
    localStorage.setItem(GROW_TOUR_KEY, fs.join(' '));
  } catch {
    /* storage unavailable */
  }
}
const otherOf = (f: BoardFamily): BoardFamily => (f === 'plywood' ? 'foldable' : 'plywood');

/**
 * It has come up, and does not come up by itself again however it ends: *Not now*, *End tour*, the page reloaded or
 * another design opened in the middle. `again`: it was finished on the other kind of board, so it says what differs;
 * `other`: finished now, it has that kind still to come.
 */
export function growTourStarted(f: BoardFamily): { again: boolean; other: boolean } {
  const seen = growTourSeen(f), other = growTourSeen(otherOf(f));
  setSeen(['foldable', 'plywood']);
  return { again: !seen && other, other: !other };
}

/** Finished: it comes once more, on the other kind of board, unless it has been there. */
export const growTourFinished = (f: BoardFamily, other: boolean) => other && setSeen([f]);

/** For tests: forget what this visit remembers. */
export const forgetGrowTour = () => here.clear();

/** One board on the floor, of the design's own material, to grow walls on. */
export function practiceDesign(m: MaterialProfile, name: string): Design {
  const d = createDesign(m);
  d.name = name;
  addRootPanel(d, -60, 40, 120, 80);
  return d;
}
