// The stage's job (src/ui/jobs.ts) read from and written to the store: for the strip beside the rail, the 3D view
// and the keys.
import { boxSelected, useStore } from '../store/store';
import { useMatePick } from '../store/matePick';
import { shown, useFeature } from '../easy/features';
import { jobNow, jobsOf, type Job, type JobSet } from './jobs';

type S = ReturnType<typeof useStore.getState>;

/** Are the selection's handles on the stage: the Select tool, nothing folded, no joints or outlines being looked at. */
function handlesShow(s: S): boolean {
  if (s.view !== '3d' || s.tool !== 'select' || s.foldT < 0.999 || s.assemble !== null || s.editOutline) return false;
  return !s.viewPrefs.joints && !s.viewPrefs.outlineMode;
}

/** The jobs to offer beside the rail, and the one in effect; null where the stage shows no handles to choose between. */
export function useStageJobs(): { set: JobSet; job: Job } | null {
  const on = shown(useFeature('stage.jobs'));
  const show = useStore(handlesShow);
  const d = useStore((s) => s.design);
  const sel = useStore((s) => s.selection);
  const jobs = useStore((s) => s.stageJobs);
  const whole = useStore((s) => !!boxSelected(s));
  const picking = useMatePick((s) => !!s.pick && s.pick.design === d.id);
  if (!on || !show || picking) return null;
  const one = jobsOf(d, sel);
  // the whole box: its hints speak of the box
  const set = one && whole && !one.hint ? { ...one, hint: 'box' as const } : one;
  return set && set.jobs.length > 1 ? { set, job: jobNow(set, jobs) } : null;
}

/** Choose a job for what is selected (the strip, or 1, 2 and 3). False: the selection has no such job. */
export function chooseJob(job: Job): boolean {
  const s = useStore.getState();
  // not under a drag: its handle would go from under the pointer
  if (!handlesShow(s) || s.txnBase) return false;
  const set = jobsOf(s.design, s.selection);
  if (!set?.jobs.includes(job)) return false;
  // a joined board moves with the board it stands on
  if (job === 'move' && set.root) {
    s.select({ kind: 'panel', id: set.root });
    const at = jobsOf(s.design, { kind: 'panel', id: set.root });
    s.set({ stageJobs: { ...useStore.getState().stageJobs, [at?.kind ?? 'board']: 'move' } });
    return true;
  }
  s.set({ stageJobs: { ...s.stageJobs, [set.kind]: job } });
  return true;
}
