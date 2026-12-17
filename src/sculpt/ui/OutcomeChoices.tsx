// What each way would make of the form (ONE_FRAME_PLAN.md U5; *Slice it* too since SHAPES_STUDIO_PLAN.md W0): on the
// workbench's card, with at least one shape, each of *Fold it*, *Build from boards* and *Slice it* shows a small
// picture of this form made that way and one line (*1 piece · card*, *7 boards · plywood*), from a dry run of Make on
// a copy of the design (src/make/preview.ts). They are pictures, not buttons (S1, path D's *one tool, one place*): the
// bar's buttons make the form, and the picture of the one the pointer is on is lit.
import { useEffect, useState } from 'react';
import { useStore, useT } from '../../store/store';
import { onKernel } from '../kernel';
import { hotOutcome, onHotOutcome, onOutcomes, outcomeUi, PLANNED_OUTCOMES, type OutcomeId } from '../outcomes';
import { dryMake, previewKey, type OutcomePreview } from '../../make/preview';
import { HELP, NAME } from '../../ui/MakeButtons';
import type { MsgKey } from '../../i18n';

/** How long the shapes stay as they are before the dry runs start (a drag or typing settles first). */
const SETTLE_MS = 250;

export function OutcomeChoices() {
  const t = useT();
  const d = useStore((s) => s.design);
  const [got, setGot] = useState<Record<string, { key: string; p: OutcomePreview | null }>>({});
  const [kernelTick, bump] = useState(0);
  useEffect(() => onKernel(() => bump((n) => n + 1)), []);
  useEffect(() => onOutcomes(() => bump((n) => n + 1)), []);
  const [hot, setHot] = useState(hotOutcome());
  useEffect(() => onHotOutcome(() => setHot(hotOutcome())), []);
  // an outcome with its own preview (the waffle) says what it depends on; Make's dry run otherwise
  const keyOf = (id: OutcomeId) => {
    const o = outcomeUi(id);
    return o?.preview ? (o.previewKey?.(d) ?? id) : id === 'waffle' ? 'waffle' : previewKey(d, id as 'fold' | 'boards');
  };
  const dry = (id: OutcomeId) => {
    const o = outcomeUi(id);
    if (o?.preview) return o.preview(d);
    return id === 'waffle' ? Promise.resolve(null) : dryMake(d, id as 'fold' | 'boards');
  };
  const keys = Object.fromEntries(PLANNED_OUTCOMES.map((id) => [id, keyOf(id)]));
  const want = PLANNED_OUTCOMES.map((id) => keys[id]).join('#');
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      for (const id of PLANNED_OUTCOMES)
        void dry(id).then((p) => live && setGot((g) => ({ ...g, [id]: { key: keys[id], p } })));
    }, SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // the design's keys, not the design object: a selection or a name change runs nothing again
  }, [want, kernelTick]);
  if (!d.sculpt?.order.length) return null;
  return (
    <div className="subsection make-outcomes" data-testid="make-outcomes" data-hot={hot ?? undefined}>
      <h4>{t('make.outcomes')}</h4>
      <p className="note">{t('make.outcomesHelp')}</p>
      <div className="make-outcome-row">
        {PLANNED_OUTCOMES.map((id: OutcomeId) => {
          const ready = !!outcomeUi(id)?.make;
          const g = got[id];
          const p = g && g.key === keys[id] ? g.p : undefined;
          const line =
            p === undefined
              ? t('make.outcomeWorking')
              : p === null
                ? t('make.outcomeNot')
                : t(id === 'fold' ? 'make.outcomeFold' : id === 'waffle' ? 'make.outcomeWaffle' : 'make.outcomeBoards', { n: p.n, material: t(`make.kind.${p.material.kind}` as MsgKey) });
          return (
            <figure
              key={id}
              className={`make-outcome${hot === id ? ' hot' : ''}${!ready || p === null ? ' off' : ''}`}
              title={t(HELP[id])}
              data-testid={`make-preview-${id}`}
              data-state={p === undefined ? 'working' : p === null ? 'none' : 'ready'}
            >
              <span className="mo-pic" aria-hidden>
                {p?.picture && <img src={p.picture} alt="" draggable={false} />}
              </span>
              <figcaption>
                <strong>{t(NAME[id])}</strong>
                <small dir="auto" data-testid={`make-outcome-line-${id}`}>
                  {line}
                </small>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
