// Connect two boards (mech_and_optimise plan A0–A1): pick a feature on each (on the stage or from the lists), see the
// second board moved into place, then *Align only*, *Fixed joint* or *Moving part*. Apply is one edit; Cancel and
// Escape leave the design and the selection as they were. A board already connected shows its connection with Flip,
// Swap fixed part and, in the Workshop, turn, gap and Unlink.
import { useEffect, useMemo } from 'react';
import { useStore, useT } from '../store/store';
import { useMatePick } from '../store/matePick';
import { applyMate, boardFeatures, canSwapMate, edgePair, featureKey, mateOutcomes, mateSpec, secondFace, setMateOptions, swapMate, unlinkMate, validateMate } from '../model/mate';
import { edgeOf, straightEdges } from '../model/featureRefs';
import { segLength } from '../model/edges';
import { boreDiameter, motionsFor } from '../model/motion';
import { constructionSet } from '../model/place';
import { panelLabel } from '../model/names';
import type { Design } from '../model/types';
import type { FeatureRef, MateSpec } from '../model/motionTypes';
import { shown, useFeature } from '../easy/features';
import { NumField, Segmented } from './NumField';
import { Icon } from './icons';
import { fmtNum } from '../i18n';

type T = ReturnType<typeof useT>;

/** A feature's name in a list: the board's centre, a hole by its size, a picked point by where it is. */
export function featureName(d: Design, r: FeatureRef, t: T): string {
  if (r.kind === 'face') return t('mate.f.centre');
  if (r.kind === 'point') return t('mate.f.point', { x: fmtNum(r.at.x), y: fmtNum(r.at.y) });
  if (r.kind === 'edge') {
    const e = edgeOf(d, r.panel, r.edge);
    const n = straightEdges(d, r.panel).findIndex((x) => x.key === r.edge) + 1;
    return t('mate.f.edge', { n, l: fmtNum(e ? Math.round(segLength(e) * 10) / 10 : 0) });
  }
  const dt = d.panels[r.panel]?.details.find((x) => x.id === r.detail);
  const holes = boardFeatures(d, r.panel, 1).filter((f) => f.kind === 'hole');
  const n = holes.findIndex((f) => featureKey(f) === featureKey({ ...r, face: 1 })) + 1;
  return t('mate.f.hole', { n, d: fmtNum(dt?.w ?? 0) });
}

/** The feature a board offers first: its only hole, else its centre. */
export function defaultFeature(d: Design, panelId: string, face: 1 | -1): FeatureRef {
  const holes = boardFeatures(d, panelId, face).filter((f) => f.kind === 'hole');
  return holes.length === 1 ? holes[0] : { panel: panelId, face, kind: 'face', anchor: 'centre' };
}

/** The connect card for one board: its connection, the pick started from it, or *Connect to…*. */
export function MateSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const pick = useMatePick((s) => s.pick);
  const p = d.panels[panelId];
  if (!p || d.sculpt || d.make) return null;
  if (pick && pick.design === d.id) return <MatePickCard />;
  if (p.mate) return <MatedCard d={d} id={panelId} />;
  if (constructionSet(d).has(panelId) || p.divider) return null;
  return (
    <div className="subsection mate" data-testid="mate-section">
      <button onClick={() => useMatePick.getState().start(defaultFeature(d, panelId, 1))} data-testid="mate-start">
        <Icon name="magnet" size={16} /> {t('mate.connect')}
      </button>
    </div>
  );
}

/** Two boards selected: *Connect these*, the first staying where it is. */
export function MateTwo({ ids }: { ids: string[] }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const pick = useMatePick((s) => s.pick);
  if (d.sculpt || d.make || ids.length !== 2 || ids.some((id) => !d.panels[id])) return null;
  if (pick && pick.design === d.id) return <MatePickCard />;
  return (
    <div className="subsection mate" data-testid="mate-section">
      <button onClick={() => useMatePick.getState().start(defaultFeature(d, ids[0], 1), defaultFeature(d, ids[1], -1))} data-testid="mate-start-two">
        <Icon name="magnet" size={16} /> {t('mate.connectThese')}
      </button>
    </div>
  );
}

const OUTCOMES: MateSpec['mode'][] = ['align', 'fixed', 'moving'];

function MatePickCard() {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const pick = useMatePick((s) => s.pick)!;
  const { update, cancel, done } = useMatePick.getState();
  const more = shown(useFeature('assembly.mateMore'));
  const name = (id: string) => panelLabel(d, id, t);
  const { first, second, opts } = pick;
  const why = second ? validateMate(d, first, second) : null;
  const spec = second ? mateSpec(first, second, opts, pick.mode) : null;
  const out = useMemo(() => (spec && !why ? mateOutcomes(d, spec) : null), [d, why, spec && JSON.stringify(spec)]);
  const okFor = (m: MateSpec['mode']) => !!out && (m === 'align' || (m === 'fixed' ? out.fixed === true : typeof out.moving === 'object'));
  // a choice that became impossible (a gap typed, a swap) falls back to Align only
  useEffect(() => {
    if (out && !okFor(pick.mode)) update({ mode: 'align' });
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && cancel();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [cancel]);
  const guides = constructionSet(d);
  const others = d.order.filter((id) => id !== first.panel && d.panels[id] && !guides.has(id));
  const firstList = boardFeatures(d, first.panel, first.face);
  const reason = (m: MateSpec['mode']): string | null => {
    if (!out || okFor(m)) return null;
    const r = m === 'fixed' ? out.fixed : out.moving;
    return t(`mate.why.${typeof r === 'string' ? r : 'notPin'}` as 'mate.why.gap');
  };
  const pin = out && typeof out.moving === 'object' ? out.moving : null;
  return (
    <div className="subsection mate" data-testid="mate-pick" role="group" aria-label={t('mate.connect')}>
      <strong>{t('mate.title')}</strong>
      <label className="mate-field">
        <span>{t('mate.from', { board: name(first.panel) })}</span>
        <select value={featureKey(first)} onChange={(e) => update({ first: firstList.find((f) => featureKey(f) === e.target.value) ?? first })} data-testid="mate-first">
          {first.kind === 'point' && <option value={featureKey(first)}>{featureName(d, first, t)}</option>}
          {firstList.map((f) => (
            <option key={featureKey(f)} value={featureKey(f)}>
              {featureName(d, f, t)}
            </option>
          ))}
        </select>
      </label>
      <label className="mate-field">
        <span>{t('mate.to')}</span>
        <select
          value={second ? featureKey({ ...second, face: 1 }) : ''}
          onChange={(e) => {
            const f = others.flatMap((id) => boardFeatures(d, id, 1)).find((x) => featureKey(x) === e.target.value);
            update({ second: f ? { ...f, face: secondFace(first, f) } : null });
          }}
          data-testid="mate-second"
        >
          <option value="">{t('mate.pickHint')}</option>
          {second?.kind === 'point' && <option value={featureKey({ ...second, face: 1 })}>{`${name(second.panel)} · ${featureName(d, second, t)}`}</option>}
          {others.map((id) => (
            <optgroup key={id} label={name(id)}>
              {boardFeatures(d, id, 1).map((f) => (
                <option key={featureKey(f)} value={featureKey(f)}>
                  {`${name(id)} · ${featureName(d, f, t)}`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {!second && <p className="note">{t('mate.pickNote')}</p>}
      {second && why && (
        <p className="warn-text" role="status" data-testid="mate-refused">
          {t(`mate.no.${why}` as 'mate.no.loop', { a: name(second.panel), b: name(first.panel) })}
        </p>
      )}
      {second && !why && (
        <>
          <p className="note" data-testid="mate-who">
            {t('mate.moves', { moving: name(second.panel), fixed: name(first.panel) })}
          </p>
          <div className="row">
            <button onClick={() => update({ first: { ...second, face: 1 }, second: { ...first, face: secondFace({ ...second, face: 1 }, first) } })} data-testid="mate-swap">
              {t('mate.swap')}
            </button>
            <button onClick={() => update({ opts: { ...opts, flip: !opts.flip } })} aria-pressed={opts.flip} data-testid="mate-flip">
              <Icon name="flip" size={16} /> {t('mate.flip')}
            </button>
          </div>
          {more && (
            <>
              <NumField label={t('mate.turn')} value={opts.turnDeg} unit={t('unit.deg')} min={-180} max={180} decimals={0} onCommit={(v) => update({ opts: { ...opts, turnDeg: v } })} testId="mate-turn" />
              <NumField label={t('mate.gap')} value={opts.gapMm} unit={t('unit.mm')} min={0} max={1000} decimals={1} onCommit={(v) => update({ opts: { ...opts, gapMm: v } })} testId="mate-gap" />
              {first.kind === 'edge' && <NumField label={t('mate.along')} value={opts.alongMm ?? 0} unit={t('unit.mm')} decimals={1} onCommit={(v) => update({ opts: { ...opts, alongMm: v } })} testId="mate-along" />}
            </>
          )}
          <Segmented
            label={t('mate.outcome')}
            value={pick.mode}
            options={OUTCOMES.map((m) => ({ value: m, label: t(`mate.mode.${m}`), testId: `mate-mode-${m}`, disabled: !okFor(m) }))}
            onChange={(v) => update({ mode: v as MateSpec['mode'] })}
          />
          <p className="note" dir="auto" data-testid="mate-outcome-note">
            {pick.mode === 'align'
              ? t('mate.note.align')
              : pick.mode === 'fixed'
                ? t(edgePair({ fixed: first, moving: second }) ? 'mate.note.seam' : 'mate.note.fixed', { a: name(second.panel), b: name(first.panel) })
                : pin && 'kind' in pin
                  ? t(pin.hinge.groups === 1 ? 'mate.note.hinge.one' : 'mate.note.hinge', { n: pin.hinge.groups, d: fmtNum(pin.plan.fastener.diameter), l: fmtNum(pin.plan.fastener.length), fixed: name(first.panel), moving: name(second.panel) })
                  : pin && (pin.reuse.fixed && pin.reuse.moving
                    ? t('mate.note.movingOwn', { d: fmtNum(pin.plan.fastener.diameter) })
                    : t('mate.note.moving', { d: fmtNum(pin.plan.fastener.diameter), a: fmtNum(boreDiameter(pin.plan.fastener, false)), fixed: name(first.panel), b: fmtNum(boreDiameter(pin.plan.fastener, true)), moving: name(second.panel) }))}
          </p>
          {OUTCOMES.filter((m) => m !== 'align' && !okFor(m)).map((m) => (
            <p key={m} className="note" data-testid={`mate-why-${m}`}>
              {t(`mate.mode.${m}`)}: {reason(m)}
            </p>
          ))}
        </>
      )}
      <div className="row">
        <button
          className="primary"
          disabled={!spec || !!why}
          onClick={() => {
            if (!spec) return;
            const id = spec.moving.panel;
            apply((x) => void applyMate(x, spec));
            done();
            useStore.getState().select({ kind: 'panel', id });
          }}
          data-testid="mate-apply"
        >
          {t('motion.apply')}
        </button>
        <button onClick={cancel} data-testid="mate-cancel">
          {t('motion.cancel')}
        </button>
      </div>
    </div>
  );
}

function MatedCard({ d, id }: { d: Design; id: string }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const more = shown(useFeature('assembly.mateMore'));
  const m = d.panels[id].mate!;
  const name = (x: string) => panelLabel(d, x, t);
  const held = motionsFor(d, id).find((x) => x.moving === id);
  return (
    <div className="subsection mate" data-testid="mate-section">
      <strong data-testid="mate-summary">{t(`mate.on.${m.mode}`, { fixed: name(m.fixed.panel) })}</strong>
      <p className="note" dir="auto">
        {featureName(d, m.moving, t)} → {name(m.fixed.panel)} · {featureName(d, m.fixed, t)}
      </p>
      <div className="row">
        <button onClick={() => apply((x) => setMateOptions(x, id, { flip: !m.flip }))} aria-pressed={m.flip} data-testid="mated-flip">
          <Icon name="flip" size={16} /> {t('mate.flip')}
        </button>
        {canSwapMate(d, id) && (
          <button
            onClick={() => {
              apply((x) => void swapMate(x, id));
              useStore.getState().select({ kind: 'panel', id: m.fixed.panel });
            }}
            data-testid="mated-swap"
          >
            {t('mate.swap')}
          </button>
        )}
      </div>
      {more && (
        <>
          <NumField label={t('mate.turn')} value={m.turnDeg} unit={t('unit.deg')} min={-180} max={180} decimals={0} onCommit={(v) => apply((x) => setMateOptions(x, id, { turnDeg: v }))} testId="mated-turn" />
          {m.mode === 'align' && <NumField label={t('mate.gap')} value={m.gapMm} unit={t('unit.mm')} min={0} max={1000} decimals={1} onCommit={(v) => apply((x) => setMateOptions(x, id, { gapMm: v }))} testId="mated-gap" />}
          {m.mode === 'align' && m.fixed.kind === 'edge' && <NumField label={t('mate.along')} value={m.alongMm ?? 0} unit={t('unit.mm')} decimals={1} onCommit={(v) => apply((x) => setMateOptions(x, id, { alongMm: v }))} testId="mated-along" />}
          <button onClick={() => apply((x) => unlinkMate(x, id))} title={t('mate.unlinkNote')} data-testid="mated-unlink">
            {t('mate.unlink')}
          </button>
          {held && <p className="note">{t(held.kind === 'swing' ? 'mate.unlinkHinge' : 'mate.unlinkPin')}</p>}
        </>
      )}
    </div>
  );
}
