// *Optimise* for every design of a project at once (OPTIMISE_PLAN.md §4, §7): the forms are chosen with the shared sheets
// in view. Only which dieline is cut changes; the designs stay as they are, and *Put back* undoes it for all.
import { useEffect, useRef, useState } from 'react';
import type { Design, DielineChoice } from '../model/types';
import { migrateDesign } from '../model/serialize';
import { projectDesigns, projectOf, setDielines } from '../store/persist';
import { optimiseProject, type ProjectPlan, type ProjectTotal } from '../templates/optimiseProject';
import { useStore, useT } from '../store/store';

type Project = { name: string; designs: Design[] };
type T = ReturnType<typeof useT>;
const sum = (t: T, m: ProjectTotal) => t('opt.sum', { glue: t('opt.glue', { n: m.glue }), pieces: t('opt.pieces', { n: m.pieces }), sheets: t('opt.sheets', { n: m.sheets }) });
function fewer(a: ProjectTotal, b: ProjectTotal) {
  return a.sheets < b.sheets || a.pieces < b.pieces || a.glue < b.glue;
}

/** Some take more flaps than they need alone, and that saves a sheet. */
function traded({ next, alone }: ProjectPlan) {
  return next.sheets < alone.sheets && next.glue > alone.glue;
}

/** The open design's project, when others are in it. */
async function load(id: string): Promise<Project | null> {
  const pj = await projectOf(id);
  if (!pj) return null;
  const designs = (await projectDesigns(pj.id)).map((r) => migrateDesign(r));
  return designs.length > 1 ? { name: pj.name, designs } : null;
}

/** `onUsed`: the choices were saved (or put back). */
export function ProjectOptimise({ onUsed }: { onUsed?: () => void }) {
  const t = useT();
  const id = useStore((s) => s.design.id);
  const [project, setProject] = useState<Project | null>(null);
  const [share, setShare] = useState<number | null>(null);
  const [plan, setPlan] = useState<ProjectPlan | null>(null);
  const [had, setHad] = useState<Map<string, DielineChoice | null> | null>(null);
  const [failed, setFailed] = useState(false);
  const stop = useRef(false);
  useEffect(() => {
    let live = true;
    stop.current = false;
    load(id).then((p) => live && setProject(p)).catch(() => undefined);
    return () => void ((live = false), (stop.current = true));
  }, [id]);
  if (!project || !project.designs.some((d) => d.material.kind !== 'plywood')) return null;
  const run = async () => {
    setShare(0);
    setPlan(null);
    setHad(null);
    setFailed(false);
    stop.current = false;
    try {
      const open = useStore.getState().design;
      // as they are now, not as they were when the dialog opened
      const all = ((await load(id)) ?? project).designs.map((d) => (d.id === open.id ? open : d));
      const p = await optimiseProject(all, { onStep: (s) => !stop.current && setShare(s), stopped: () => stop.current });
      if (p) setPlan(p);
    } catch {
      setFailed(true);
    }
    setShare(null);
  };
  /** Save which dieline each design is cut by: the open one through the editor (one undo step), the others in the library. */
  const save = async (choices: Map<string, DielineChoice | null>) => {
    const st = useStore.getState(), open = st.design.id, was = st.design.dieline ?? null;
    try {
      const before = await setDielines(new Map([...choices].filter(([k]) => k !== open)));
      if (choices.has(open)) {
        before.set(open, was);
        st.setDieline(choices.get(open)!);
      }
      onUsed?.();
      return before;
    } catch {
      setFailed(true);
      return null;
    }
  };
  const use = async () => {
    const before = await save(plan!.choices);
    if (before) setHad(before);
  };
  const back = async () => {
    if (await save(had!)) (setHad(null), setPlan(null));
  };
  const gains = !!plan && fewer(plan.next, plan.now);
  const trade = gains && traded(plan);
  return (
    <div className="opt-project" data-testid="project-optimise">
      {share === null && !plan && (
        <button type="button" onClick={() => void run()} title={t('optp.help')} data-testid="project-optimise-go">
          {t('optp.button', { n: project.designs.length, name: project.name })}
        </button>
      )}
      {share !== null && (
        <span className="row">
          <progress value={share} max={1} aria-label={t('optp.running')} />
          <span className="note">{t('optp.running')}</span>
          <button type="button" onClick={() => (stop.current = true)} data-testid="project-optimise-stop">
            {t('optp.stop')}
          </button>
        </span>
      )}
      {failed && <p className="note warn-text" role="status">{t('optp.failed')}</p>}
      {plan && !gains && <p className="note" role="status" data-testid="project-optimise-none">{t('optp.none')}</p>}
      {plan && gains && (
        <div role="status" data-testid="project-optimise-result" data-sheets={plan.next.sheets} data-glue={plan.next.glue}>
          <p>
            {t('optp.now', { sum: sum(t, plan.now) })}
            <br />
            <strong>{t('optp.next', { sum: sum(t, plan.next) })}</strong>
          </p>
          {trade && <p className="note">{t('optp.trade', { glue: t('opt.glue', { n: plan.next.glue - plan.alone.glue }), sheets: t('opt.sheets', { n: plan.alone.sheets - plan.next.sheets }) })}</p>}
          {had ? (
            <span className="row">
              <span className="note" data-testid="project-optimise-done">{t('optp.done')}</span>
              <button type="button" onClick={() => void back()} data-testid="project-optimise-back">
                {t('optp.back')}
              </button>
            </span>
          ) : (
            <button type="button" className="primary" onClick={() => void use()} data-testid="project-optimise-use">
              {t('optp.use')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
