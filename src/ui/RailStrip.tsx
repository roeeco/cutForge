// Beside the Workshop rail (WORKSHOP_CONTROLS_PLAN.md): what can be done with the selection opens out of the Select
// tool as a small strip (Move · Turn · Size, and what a selected shape does to its board), and a drawing tool's
// options out of the tool's own button (`.rail-fly` in Toolbar.tsx). The card at the other side keeps the numbers.
import type { ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import type { MsgKey } from '../i18n';
import type { DetailOp } from '../model/types';
import { findDetail, updateDetail } from '../model/ops';
import { Icon } from './icons';
import { JOB_KEYS, type Job, type JobKind } from './jobs';
import { chooseJob, useStageJobs } from './stageJobs';
import { OpChips } from './DrawToolCard';

const JOBS: { id: Job; icon: string; key: MsgKey }[] = [
  { id: 'move', icon: 'move', key: 'xform.move' },
  { id: 'turn', icon: 'turn', key: 'xform.turn' },
  { id: 'size', icon: 'scale', key: 'xform.size' },
];
const keyOf = (j: Job) => Object.keys(JOB_KEYS).find((k) => JOB_KEYS[k] === j)!;

export type Chip = { id: string; icon?: string; swatch?: ReactNode; label: string; tip: string; on: boolean; kbd?: string; tint?: string; onClick: () => void; testId: string };

/** A row of choices, each an icon over its word: one of them is on. */
export function ChipRow({ label, head, chips, testId }: { label: string; head?: string; chips: Chip[]; testId: string }) {
  return (
    <div className="strip-group">
      {head && <p className="strip-head">{head}</p>}
      <div className="chip-row" role="radiogroup" aria-label={label} data-testid={testId}>
        {chips.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={c.on} className={c.on ? 'on' : ''} title={c.kbd ? `${c.tip} (${c.kbd})` : c.tip} onClick={c.onClick} data-testid={c.testId}>
            {c.icon ? <span className={c.tint ? `op-ico ${c.tint}` : 'op-ico'}><Icon name={c.icon} size={18} /></span> : c.swatch}
            <span className="chip-word">{c.label}</span>
            {c.kbd && <kbd aria-hidden>{c.kbd}</kbd>}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Move · Turn · Size as chips: the handles on the stage are the chosen one's. */
type Words = Partial<Record<Job, MsgKey>>;
export function jobChips(t: ReturnType<typeof useT>, jobs: Job[], now: Job, choose: (j: Job) => void, tip: (j: Job) => string, words?: Words): Chip[] {
  return JOBS.filter((j) => jobs.includes(j.id)).map((j) => ({ id: j.id, icon: j.icon, label: t(words?.[j.id] ?? j.key), tip: tip(j.id), on: j.id === now, kbd: keyOf(j.id), onClick: () => choose(j.id), testId: `xform-${j.id}` }));
}

/** A grown board is joined: its turn is the angle of that joint, and it moves with everything it stands on. */
const WORDS: Partial<Record<JobKind, Words>> = { grown: { move: 'job.moveAll', turn: 'job.angle' } };

/** The selection's strip on a board design: its jobs, and a selected shape's operation. */
export function SelectStrip() {
  const t = useT();
  const jobs = useStageJobs();
  const d = useStore((s) => s.design);
  const sel = useStore((s) => s.selection);
  // the cut plan and the face-on view have their own bar where the strip would lie: a narrow column under it
  const flat = useStore((s) => s.view !== '3d');
  const dt = sel?.kind === 'detail' && sel.ids.length === 1 ? findDetail(d, sel.id)?.detail : undefined;
  if (!jobs && !dt) return null;
  const change = (patch: { op?: DetailOp; through?: boolean }) => useStore.getState().apply((x) => updateDetail(x, dt!.id, patch));
  return (
    <div className={flat ? 'rail-strip flat' : 'rail-strip'} data-testid="select-strip">
      {jobs && <ChipRow label={t('xform.label')} chips={jobChips(t, jobs.set.jobs, jobs.job, chooseJob, (j) => t(`job.hint.${jobs.set.kind}.${j}`), WORDS[jobs.set.kind])} testId="xform-mode" />}
      {dt && <OpChips head={t('tool.thisIs')} op={dt.op} through={dt.op === 'cut' ? !!dt.through : undefined} onOp={(op) => change({ op })} onThrough={(through) => change({ through })} testId="detail-op" narrow={flat} />}
    </div>
  );
}
