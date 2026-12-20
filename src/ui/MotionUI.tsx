// Hardware-free mechanism authoring, 3D connection relocation, Play/Pause scrubber & one-click gear/rack actions.
import { useEffect, useState } from 'react';
import { useStore, useT } from '../store/store';
import { useMatePick } from '../store/matePick';
import { shown, useFeature } from '../easy/features';
import type { P2, Panel } from '../model/types';
import type { FastenerKind, FeatureRef, MotionKind, MotionSpec, SlideMotion, SwingMotion } from '../model/motionTypes';
import {
  addPinSlotMotion,
  addSlideMotion,
  addSpinMotion,
  addSwingMotion,
  defaultFastenerFor,
  oppositeEdgeKey,
  removeMotion,
  snapPointOnPanel,
  type SnapPreset,
  updateMotionPlacement,
} from '../model/motion';
import { addMatchingGear, addMatchingRack } from '../model/gearMesh';
import { matOf } from '../model/materials';
import { netRoot } from '../model/place';
import { panelLabel } from '../model/names';
import { parentConnection, solve } from '../model/ops';
import { NumField } from './NumField';
import { Icon } from './icons';

const EDGE_KEYS = ['e0', 'e1', 'e2', 'e3'] as const;

function PointRelocator({
  label,
  panel,
  point,
  inset = 8,
  testPrefix,
  onChange,
}: {
  label: string;
  panel: Panel | undefined;
  point: P2;
  inset?: number;
  testPrefix: string;
  onChange: (pt: P2) => void;
}) {
  const t = useT();
  if (!panel) return null;
  const snap = (preset: SnapPreset) => onChange(snapPointOnPanel(panel, preset, point, inset));
  return (
    <div className="field-group" data-testid={testPrefix}>
      <label>{label}</label>
      <div className="btn-grid">
        <button type="button" onClick={() => snap('center')} data-testid={`${testPrefix}-center`}>
          {t('motion.snap.center')}
        </button>
        <button type="button" onClick={() => snap('centerX')} data-testid={`${testPrefix}-cx`}>
          {t('motion.snap.centerX')}
        </button>
        <button type="button" onClick={() => snap('centerY')} data-testid={`${testPrefix}-cy`}>
          {t('motion.snap.centerY')}
        </button>
      </div>
      <div className="btn-grid">
        {EDGE_KEYS.map((ek) => (
          <button key={ek} type="button" onClick={() => snap(ek)} data-testid={`${testPrefix}-${ek}`}>
            {t(`mate.feat.${ek}`)}
          </button>
        ))}
      </div>
      <NumField label={t('motion.x')} value={point.x} unit={t('unit.mm')} min={0} max={panel.w} onCommit={(x) => onChange({ x, y: point.y })} testId={`${testPrefix}-x`} />
      <NumField label={t('motion.y')} value={point.y} unit={t('unit.mm')} min={0} max={panel.h} onCommit={(y) => onChange({ x: point.x, y })} testId={`${testPrefix}-y`} />
    </div>
  );
}

function PlayScrubber({ m }: { m: MotionSpec }) {
  const t = useT();
  const trial = useStore((s) => s.motionTrial);
  const setTrial = useStore((s) => s.setMotionTrial);
  const resetTrial = useStore((s) => s.resetMotionTrial);
  const [playing, setPlaying] = useState(false);

  const [minVal, maxVal] = m.kind === 'spin' ? (m.limits ?? [-180, 180]) : m.kind === 'swing' ? (m.limits ?? [-105, 105]) : m.travel;
  const val = trial[m.id] ?? 0;

  useEffect(() => {
    setPlaying(false);
  }, [m.id]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let cur = useStore.getState().motionTrial[m.id] ?? minVal;
    let dir = 1;
    const speed = m.kind === 'slide' || m.kind === 'pinSlot' ? 40 : 90;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      cur += dir * speed * dt;
      if (cur >= maxVal) {
        cur = maxVal;
        dir = -1;
      } else if (cur <= minVal) {
        cur = minVal;
        dir = 1;
      }
      setTrial(m.id, Math.round(cur * 10) / 10);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, m.id, m.kind, minVal, maxVal, setTrial]);

  return (
    <div className="field">
      <label>{t('motion.try')}</label>
      <div className="row">
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          data-testid="motion-play"
          aria-pressed={playing}
        >
          <Icon name={playing ? 'pause' : 'play'} size={15} /> {t(playing ? 'motion.pause' : 'motion.play')}
        </button>
        <input
          type="range"
          min={minVal}
          max={maxVal}
          step={1}
          value={val}
          onChange={(e) => {
            setPlaying(false);
            setTrial(m.id, Number(e.target.value));
          }}
          data-testid="motion-try"
        />
        {Math.abs(val) > 0 && (
          <button
            type="button"
            className="link"
            onClick={() => {
              setPlaying(false);
              resetTrial();
            }}
            data-testid="motion-reset"
          >
            {t('motion.reset')}
          </button>
        )}
      </div>
    </div>
  );
}

function initialRefsForMotion(m: MotionSpec): { first: FeatureRef; second: FeatureRef } {
  if (m.kind === 'swing') {
    const first: FeatureRef = m.edgeA ? { kind: 'edge', panelId: m.anchorId, edge: m.edgeA } : { kind: 'face', panelId: m.anchorId, side: 1 };
    const second: FeatureRef = { kind: 'edge', panelId: m.moverId, edge: m.edgeB ?? 'e0' };
    return { first, second };
  }
  const at = m.kind === 'spin' ? m.at : m.origin;
  const moverAt = m.kind === 'spin' ? m.moverAt : undefined;
  return {
    first: { kind: 'face', panelId: m.anchorId, side: 1, at },
    second: { kind: 'face', panelId: m.moverId, side: 1, ...(moverAt ? { at: moverAt } : {}) },
  };
}

export function MotionSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const pick = useMatePick((s) => s.pick);

  const trialShown = shown(useFeature('motion.trial'));
  const authorShown = shown(useFeature('motion.author'));
  const mode = useStore((s) => s.viewPrefs.mode ?? 'workshop');

  const p = d.panels[panelId];
  const grownParentId = p ? parentConnection(d, panelId)?.a.panelId : undefined;
  const distinctTargets = p
    ? d.order.filter((oid) => oid !== panelId && !d.panels[oid]?.construction && !d.panels[oid]?.mechHelper && netRoot(d, oid) !== netRoot(d, panelId))
    : [];

  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<MotionKind>('spin');
  const [swingStyle, setSwingStyle] = useState<SwingMotion['style']>('knuckle');
  const [slideStyle, setSlideStyle] = useState<SlideMotion['style']>('rails');
  const [edgeA, setEdgeA] = useState<string>('e1');
  const [edgeB, setEdgeB] = useState<string>('e3');
  const [swingRestAngle, setSwingRestAngle] = useState<number>(0);
  const [slideVert, setSlideVert] = useState(false);
  const [anchorId, setAnchorId] = useState<string>('');
  const [fastener, setFastener] = useState<FastenerKind>(() => (p ? defaultFastenerFor(matOf(d, panelId)) : 'self'));
  const [adjustOpen, setAdjustOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setAdding(false);
    setAnchorId('');
    setEdgeA('e1');
    setEdgeB('e3');
    setSwingRestAngle(0);
    setSlideVert(false);
    setAdjustOpen({});
    if (p) setFastener(defaultFastenerFor(matOf(d, panelId)));
  }, [panelId]);

  if (!p || (!trialShown && !authorShown)) return null;

  const activeMotions = Object.values(d.motions ?? {}).filter((m) => m.moverId === panelId || m.anchorId === panelId);
  const otherTargets =
    kind === 'swing' && grownParentId && d.panels[grownParentId] && !distinctTargets.includes(grownParentId)
      ? [grownParentId, ...distinctTargets]
      : distinctTargets;
  const canAuthorAnything = distinctTargets.length > 0 || !!(grownParentId && d.panels[grownParentId]);

  if (!activeMotions.length && (!authorShown || !canAuthorAnything)) return null;

  const pickedAnchor = anchorId && d.panels[anchorId] ? anchorId : (otherTargets[0] ?? grownParentId ?? '');
  const effectiveKind: MotionKind = distinctTargets.length === 0 && grownParentId ? 'swing' : kind;

  return (
    <div className="subsection" data-testid="motion-section">
      <h4>{t('motion.title')}</h4>
      {activeMotions.map((m: MotionSpec) => {
        const anchorPanel = d.panels[m.anchorId];
        const moverPanel = d.panels[m.moverId];
        const rootMate = moverPanel ? d.panels[netRoot(d, moverPanel.id)]?.mate : undefined;
        const sameNetSwing = m.kind === 'swing' && netRoot(d, m.anchorId) === netRoot(d, m.moverId);
        const relocating = pick?.purpose === 'relocate' && pick.motionId === m.id;
        const isAdjusted = !!adjustOpen[m.id];

        return (
          <div className="motion-card" key={m.id} data-testid={`motion-card-${m.id}`}>
            <p className="note">
              {t(`motion.kind.${m.kind}` as 'motion.kind.spin')} · {t('motion.moverBoard')}:{' '}
              <strong>{panelLabel(d, m.moverId, t)}</strong> · {t('motion.anchorBoard')}:{' '}
              <strong>{panelLabel(d, m.anchorId, t)}</strong>
            </p>
            {trialShown && <PlayScrubber m={m} />}

            {authorShown && (
              <div className="row">
                <button
                  type="button"
                  className={relocating ? 'primary' : undefined}
                  onClick={() => {
                    if (relocating) {
                      useMatePick.getState().done();
                    } else {
                      const refs = initialRefsForMotion(m);
                      useMatePick.getState().startRelocate(m.id, 'anchor', refs.first, refs.second);
                    }
                  }}
                  data-testid="motion-relocate"
                >
                  {t(relocating ? 'motion.relocateDone' : 'motion.relocate')}
                </button>
                <button
                  type="button"
                  className="link"
                  aria-expanded={isAdjusted}
                  onClick={() => setAdjustOpen({ ...adjustOpen, [m.id]: !isAdjusted })}
                  data-testid="motion-adjust-toggle"
                >
                  {t('motion.adjust')}
                </button>
              </div>
            )}

            {relocating && <p className="note muted" data-testid="motion-relocate-hint">{t('motion.relocateHint')}</p>}

            {authorShown && isAdjusted && (
              <div className="field-group">
                {m.kind === 'spin' && anchorPanel && moverPanel && (
                  <>
                    <PointRelocator
                      label={t('motion.pointAnchor')}
                      panel={anchorPanel}
                      point={m.at}
                      inset={Math.max(8, matOf(d, anchorPanel.id).thickness * 2.5)}
                      testPrefix={`motion-anchor-pt-${m.id}`}
                      onChange={(at) => apply((x) => void updateMotionPlacement(x, m.id, { at }))}
                    />
                    <PointRelocator
                      label={t('motion.pointMover')}
                      panel={moverPanel}
                      point={m.moverAt ?? { x: moverPanel.w / 2, y: moverPanel.h / 2 }}
                      inset={Math.max(8, matOf(d, moverPanel.id).thickness * 2.5)}
                      testPrefix={`motion-mover-pt-${m.id}`}
                      onChange={(moverAt) => apply((x) => void updateMotionPlacement(x, m.id, { moverAt }))}
                    />
                  </>
                )}

                {m.kind === 'swing' && (
                  <>
                    {!sameNetSwing && (
                      <>
                        <div className="field">
                          <label>{t('motion.edgeA')}</label>
                          <select
                            value={m.edgeA ?? 'face'}
                            onChange={(e) => {
                              const nextA = e.target.value;
                              apply((x) =>
                                void updateMotionPlacement(x, m.id, {
                                  edgeA: nextA,
                                  edgeB: nextA === 'face' ? (m.edgeB ?? 'e0') : oppositeEdgeKey(nextA),
                                  angleDeg: nextA === 'face' ? 90 : 0,
                                }),
                              );
                            }}
                            data-testid="motion-edit-edgeA"
                          >
                            {EDGE_KEYS.map((ek) => (
                              <option key={ek} value={ek}>
                                {t(`mate.feat.${ek}`)}
                              </option>
                            ))}
                            <option value="face">{t('mate.feat.face')}</option>
                          </select>
                        </div>
                        <div className="field">
                          <label>{t('motion.edgeB')}</label>
                          <select
                            value={m.edgeB ?? 'e0'}
                            onChange={(e) => apply((x) => void updateMotionPlacement(x, m.id, { edgeB: e.target.value }))}
                            data-testid="motion-edit-edgeB"
                          >
                            {EDGE_KEYS.map((ek) => (
                              <option key={ek} value={ek}>
                                {t(`mate.feat.${ek}`)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <NumField
                          label={t('motion.restAngle')}
                          value={rootMate?.angleDeg ?? 0}
                          unit={t('unit.deg')}
                          min={-180}
                          max={180}
                          onCommit={(angleDeg) => apply((x) => void updateMotionPlacement(x, m.id, { angleDeg }))}
                          testId="motion-edit-restAngle"
                        />
                      </>
                    )}
                    <NumField
                      label={t('motion.openLimit')}
                      value={m.limits?.[1] ?? 105}
                      unit={t('unit.deg')}
                      min={15}
                      max={180}
                      onCommit={(hi) => apply((x) => void updateMotionPlacement(x, m.id, { limits: [m.limits?.[0] ?? 0, hi] }))}
                      testId="motion-edit-limit"
                    />
                  </>
                )}

                {(m.kind === 'slide' || m.kind === 'pinSlot') && anchorPanel && (
                  <>
                    <div className="field">
                      <label>{t('motion.axis')}</label>
                      <div className="btn-grid">
                        <button
                          type="button"
                          className={Math.abs(m.axis.x) >= Math.abs(m.axis.y) ? 'primary' : undefined}
                          onClick={() => apply((x) => void updateMotionPlacement(x, m.id, { axis: { x: 1, y: 0 } }))}
                          data-testid="motion-edit-horiz"
                        >
                          {t('motion.axis.horiz')}
                        </button>
                        <button
                          type="button"
                          className={Math.abs(m.axis.y) > Math.abs(m.axis.x) ? 'primary' : undefined}
                          onClick={() => apply((x) => void updateMotionPlacement(x, m.id, { axis: { x: 0, y: 1 } }))}
                          data-testid="motion-edit-vert"
                        >
                          {t('motion.axis.vert')}
                        </button>
                      </div>
                    </div>
                    <PointRelocator
                      label={t('motion.trackPoint')}
                      panel={anchorPanel}
                      point={m.origin}
                      inset={12}
                      testPrefix={`motion-track-pt-${m.id}`}
                      onChange={(origin) => apply((x) => void updateMotionPlacement(x, m.id, { origin }))}
                    />
                    <NumField
                      label={t('motion.travelMin')}
                      value={m.travel[0]}
                      unit={t('unit.mm')}
                      min={-500}
                      max={0}
                      onCommit={(lo) => apply((x) => void updateMotionPlacement(x, m.id, { travel: [lo, m.travel[1]] }))}
                      testId="motion-edit-tmin"
                    />
                    <NumField
                      label={t('motion.travelMax')}
                      value={m.travel[1]}
                      unit={t('unit.mm')}
                      min={0}
                      max={500}
                      onCommit={(hi) => apply((x) => void updateMotionPlacement(x, m.id, { travel: [m.travel[0], hi] }))}
                      testId="motion-edit-tmax"
                    />
                  </>
                )}
              </div>
            )}

            {authorShown && mode === 'workshop' && (
              <div className="field">
                <label>{t('motion.fastener')}</label>
                <select
                  value={m.fastener}
                  onChange={(e) =>
                    apply((x) => {
                      const rec = x.motions?.[m.id];
                      if (!rec) return;
                      rec.fastener = e.target.value as FastenerKind;
                      solve(x);
                    })
                  }
                  data-testid="motion-fastener"
                >
                  <option value="self">{t(m.kind === 'swing' ? 'motion.fastener.selfHinge' : 'motion.fastener.self')}</option>
                  <option value="splitPin">{t('motion.fastener.splitPin')}</option>
                </select>
              </div>
            )}
            {authorShown && m.kind === 'spin' && d.panels[m.moverId]?.part?.kind === 'gear' && (
              <div className="row">
                <button
                  type="button"
                  onClick={() =>
                    apply((x) => {
                      const gTeeth = Number(x.panels[m.moverId]?.part?.p.teeth ?? 20);
                      void addMatchingGear(x, m.id, gTeeth);
                    })
                  }
                  data-testid="motion-add-gear"
                >
                  {t('motion.addMatchingGear')}
                </button>
                <button
                  type="button"
                  onClick={() => apply((x) => void addMatchingRack(x, m.id))}
                  data-testid="motion-add-rack"
                >
                  {t('motion.addRack')}
                </button>
              </div>
            )}
            {authorShown && (
              <button type="button" onClick={() => apply((x) => removeMotion(x, m.id))} data-testid="motion-remove">
                <Icon name="trash" size={15} /> {t('motion.remove')}
              </button>
            )}
          </div>
        );
      })}

      {authorShown && !activeMotions.length && canAuthorAnything && (
        adding ? (
          <div className="motion-add-form" data-testid="motion-form">
            <div className="btn-grid">
              {distinctTargets.length > 0 && (
                <button type="button" className={effectiveKind === 'spin' ? 'primary' : ''} onClick={() => setKind('spin')} data-testid="motion-kind-spin">
                  {t('motion.kind.spin')}
                </button>
              )}
              <button
                type="button"
                className={effectiveKind === 'swing' ? 'primary' : ''}
                onClick={() => {
                  setKind('swing');
                  if (p.pinLid) setSwingStyle('pinLid');
                  else if (grownParentId && !distinctTargets.length) setSwingStyle(matOf(d, panelId).thickness < 2 ? 'crease' : 'living');
                  else setSwingStyle('knuckle');
                }}
                data-testid="motion-kind-swing"
              >
                {t('motion.kind.swing')}
              </button>
              {distinctTargets.length > 0 && (
                <>
                  <button type="button" className={effectiveKind === 'slide' ? 'primary' : ''} onClick={() => setKind('slide')} data-testid="motion-kind-slide">
                    {t('motion.kind.slide')}
                  </button>
                  <button type="button" className={effectiveKind === 'pinSlot' ? 'primary' : ''} onClick={() => setKind('pinSlot')} data-testid="motion-kind-pinSlot">
                    {t('motion.kind.pinSlot')}
                  </button>
                </>
              )}
            </div>

            {effectiveKind === 'swing' && (
              <>
                <div className="field">
                  <label>{t('motion.edgeA')}</label>
                  <select
                    value={edgeA}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEdgeA(val);
                      if (val === 'face') setSwingRestAngle(90);
                      else {
                        setEdgeB(oppositeEdgeKey(val));
                        setSwingRestAngle(0);
                      }
                    }}
                    data-testid="motion-add-edgeA"
                  >
                    {EDGE_KEYS.map((ek) => (
                      <option key={ek} value={ek}>
                        {t(`mate.feat.${ek}`)}
                      </option>
                    ))}
                    <option value="face">{t('mate.feat.face')}</option>
                  </select>
                </div>
                <div className="field">
                  <label>{t('motion.edgeB')}</label>
                  <select value={edgeB} onChange={(e) => setEdgeB(e.target.value)} data-testid="motion-add-edgeB">
                    {EDGE_KEYS.map((ek) => (
                      <option key={ek} value={ek}>
                        {t(`mate.feat.${ek}`)}
                      </option>
                    ))}
                  </select>
                </div>
                {mode === 'workshop' && (
                  <>
                    <NumField label={t('motion.restAngle')} value={swingRestAngle} unit={t('unit.deg')} min={-180} max={180} onCommit={setSwingRestAngle} testId="motion-add-restAngle" />
                    <div className="field">
                      <label>{t('motion.swingStyle')}</label>
                      <select value={swingStyle} onChange={(e) => setSwingStyle(e.target.value as SwingMotion['style'])} data-testid="motion-swing-style">
                        {grownParentId && pickedAnchor === grownParentId && <option value="crease">{t('motion.swingStyle.crease')}</option>}
                        <option value="living">{t('motion.swingStyle.living')}</option>
                        {pickedAnchor !== grownParentId && <option value="knuckle">{t('motion.swingStyle.knuckle')}</option>}
                        {p.pinLid && <option value="pinLid">{t('motion.swingStyle.pinLid')}</option>}
                      </select>
                    </div>
                  </>
                )}
              </>
            )}

            {(effectiveKind === 'slide' || effectiveKind === 'pinSlot') && (
              <div className="field">
                <label>{t('motion.axis')}</label>
                <div className="btn-grid">
                  <button type="button" className={!slideVert ? 'primary' : undefined} onClick={() => setSlideVert(false)} data-testid="motion-add-horiz">
                    {t('motion.axis.horiz')}
                  </button>
                  <button type="button" className={slideVert ? 'primary' : undefined} onClick={() => setSlideVert(true)} data-testid="motion-add-vert">
                    {t('motion.axis.vert')}
                  </button>
                </div>
              </div>
            )}

            {effectiveKind === 'slide' && mode === 'workshop' && (
              <div className="field">
                <label>{t('motion.slideStyle')}</label>
                <select value={slideStyle} onChange={(e) => setSlideStyle(e.target.value as SlideMotion['style'])} data-testid="motion-slide-style">
                  <option value="rails">{t('motion.slideStyle.rails')}</option>
                  <option value="tFoot">{t('motion.slideStyle.tFoot')}</option>
                  <option value="slot">{t('motion.slideStyle.slot')}</option>
                </select>
              </div>
            )}

            <div className="field">
              <label>{t('motion.anchorBoard')}</label>
              <select
                value={pickedAnchor}
                onChange={(e) => {
                  const aid = e.target.value;
                  setAnchorId(aid);
                  if (aid === grownParentId) setSwingStyle(matOf(d, panelId).thickness < 2 ? 'crease' : 'living');
                  else if (swingStyle === 'crease') setSwingStyle('knuckle');
                }}
                data-testid="motion-anchor"
              >
                {otherTargets.map((oid) => (
                  <option key={oid} value={oid}>
                    {panelLabel(d, oid, t)}
                  </option>
                ))}
              </select>
            </div>
            {mode === 'workshop' && (
              <div className="field">
                <label>{t('motion.fastener')}</label>
                <select value={fastener} onChange={(e) => setFastener(e.target.value as FastenerKind)} data-testid="motion-fastener-pick">
                  <option value="self">{t(effectiveKind === 'swing' ? 'motion.fastener.selfHinge' : 'motion.fastener.self')}</option>
                  <option value="splitPin">{t('motion.fastener.splitPin')}</option>
                </select>
              </div>
            )}
            <div className="dieline-actions">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  if (!pickedAnchor) return;
                  if (effectiveKind === 'swing') {
                    apply((x) => void addSwingMotion(x, pickedAnchor, panelId, { style: swingStyle, edgeA, edgeB, angleDeg: swingRestAngle, fastener }));
                  } else if (effectiveKind === 'slide') {
                    const axis = slideVert ? { x: 0, y: 1 } : { x: 1, y: 0 };
                    apply((x) => void addSlideMotion(x, pickedAnchor, panelId, { style: slideStyle, axis, fastener }));
                  } else if (effectiveKind === 'pinSlot') {
                    const axis = slideVert ? { x: 0, y: 1 } : { x: 1, y: 0 };
                    apply((x) => void addPinSlotMotion(x, pickedAnchor, panelId, { axis, fastener }));
                  } else {
                    apply((x) => void addSpinMotion(x, pickedAnchor, panelId, { fastener }));
                  }
                  setAdding(false);
                }}
                data-testid="motion-apply"
              >
                {t('motion.apply')}
              </button>
              <button type="button" onClick={() => setAdding(false)}>
                {t('mate.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (distinctTargets.length === 0 && grownParentId) {
                setKind('swing');
                setSwingStyle(matOf(d, panelId).thickness < 2 ? 'crease' : 'living');
              }
              setAdding(true);
            }}
            data-testid="motion-add"
          >
            {t('motion.add')}
          </button>
        )
      )}
    </div>
  );
}
