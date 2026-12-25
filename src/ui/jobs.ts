// Move · Turn · Size: which of the three jobs the selection can do, and which one the stage's handles are for.
// The stage used to show every handle of a selection at once: size arrows, move arrows and up to three rings on one
// board. Now one job's handles show at a time, and only jobs that belong to the thing selected: a grown wall has a
// height and an angle, never the arrows that pull its parent (WORKSHOP_CONTROLS_PLAN.md).
import type { Design } from '../model/types';
import { findDetail, parentConnection } from '../model/ops';
import { boxCardOf } from '../model/trays';
import { motionOf, moveKindOf } from '../model/moving';

export type Job = 'move' | 'turn' | 'size';
/** What is selected, as far as its handles go. A shape on a board keeps its own job, apart from a board's. */
export type JobKind = 'board' | 'grown' | 'divider' | 'shape';
export type JobSet = {
  kind: JobKind;
  jobs: Job[];
  /** A grown board is joined where it stands: *Move* moves the board it all stands on, with everything grown on it. */
  root?: string;
  /** What the hints speak of where that is not the kind: a board that turns or slides on another is dragged to try it. */
  hint?: 'spin' | 'slide' | 'box';
};
export type StageJobs = Record<JobKind, Job>;

/** The job each kind starts with: a board drags by its body, so its handles are for its size; a shape is mostly moved. */
export const FIRST_JOBS: StageJobs = { board: 'size', grown: 'size', divider: 'move', shape: 'move' };

/** 1, 2 and 3: the same keys on boards, shapes on boards and 3D shapes. */
export const JOB_KEYS: Record<string, Job> = { '1': 'move', '2': 'turn', '3': 'size' };

type Sel = { kind: string; id?: string; ids?: string[] } | null;

/** The board a grown board stands on in the end: the one that moves. */
function rootOf(d: Design, id: string): string | undefined {
  const seen = new Set<string>();
  let at = id;
  for (;;) {
    if (seen.has(at)) return undefined;
    seen.add(at);
    const c = parentConnection(d, at);
    if (!c) return at === id ? undefined : at;
    at = c.a.panelId;
  }
}

/** Can a shape be resized by its corners on the stage: text has its height on the card, a ready part its own sizes. */
export function sizableShape(d: Design, id: string): boolean {
  const f = findDetail(d, id);
  return !!f && f.detail.shape !== 'text' && !f.detail.part;
}

/** The jobs of a selection on the 3D stage; null where there is nothing to choose (nothing selected, several boards). */
export function jobsOf(d: Design, sel: Sel): JobSet | null {
  if (sel?.kind === 'panel' && sel.id && (sel.ids?.length ?? 0) < 2) {
    const p = d.panels[sel.id];
    if (!p) return null;
    if (parentConnection(d, sel.id)) {
      const root = rootOf(d, sel.id);
      // a carton's open base is not drawn, so it cannot be picked up either
      return root && boxCardOf(d, root) === root ? { kind: 'grown', jobs: ['move', 'turn', 'size'], root } : { kind: 'grown', jobs: ['turn', 'size'] };
    }
    const m = motionOf(d, sel.id), moves = m && moveKindOf(m);
    return { kind: p.divider ? 'divider' : 'board', jobs: ['move', 'turn', 'size'], ...(moves ? { hint: moves } : {}) };
  }
  if (sel?.kind === 'detail' && sel.ids?.length) {
    if (sel.ids.length > 1) return { kind: 'shape', jobs: ['move', 'turn'] };
    const f = findDetail(d, sel.ids[0]);
    if (!f) return null;
    const jobs: Job[] = ['move'];
    // a circle turned looks the same
    if (f.detail.shape !== 'circle' || f.detail.part) jobs.push('turn');
    if (sizableShape(d, f.detail.id)) jobs.push('size');
    return { kind: 'shape', jobs };
  }
  return null;
}

/** The job in effect: the kind's last one, or its first where this selection cannot do that one. */
export function jobNow(set: JobSet, jobs: StageJobs): Job {
  const j = jobs[set.kind];
  // a grown board's *Move* goes to its root at once: it is never the job it is in
  if (set.jobs.includes(j) && !(j === 'move' && set.kind === 'grown')) return j;
  return FIRST_JOBS[set.kind];
}
