// Unified 3D-first cross-board assembly (`Mate & Connect` + direct 3D pick & outcome chooser):
// Clicking "Align / Connect to…" (or "Connect these") enters 3D pick mode with live preview on the stage,
// center/edge/hole/centerline snapping, and a single Segmented outcome row (Align · Fixed · Spin · Swing · Slide).
import { useEffect, useState } from 'react';
import { useStore, useT } from '../store/store';
import { inferOutcome, useMatePick, type MateOutcome, type MatePick, type SnapLabel } from '../store/matePick';
import { shown, useFeature } from '../easy/features';
import type { Design, FeatureRef, MateSpec, P2, Panel } from '../model/types';
import type { SlideMotion, SwingMotion } from '../model/motionTypes';
import { canMate, featureFrame, matePanels, unmatePanel } from '../model/mate';
import { addSlideMotion, addSpinMotion, addSwingMotion, oppositeEdgeKey, snapPointOnPanel } from '../model/motion';
import { netRoot } from '../model/place';
import { panelLabel } from '../model/names';
import { NumField, Segmented } from './NumField';
import { Icon } from './icons';

const EDGE_KEYS = ['e0', 'e1', 'e2', 'e3'] as const;

function defaultFeatureForPanel(d: Design, panelId: string): FeatureRef {
  const p = d.panels[panelId];
  if (p?.part?.kind === 'gear' || p?.part?.kind === 'crownGear') return { kind: 'gear', panelId };
  return { kind: 'face', panelId, side: 1 };
}

function encodeFeatureChoice(ref: FeatureRef): string {
  if (ref.kind === 'edge') return `edge:${ref.edge}`;
  if (ref.kind === 'hole' || ref.kind === 'slot') return `${ref.kind}:${ref.detailId}`;
  return 'face';
}

function decodeFeatureChoice(d: Design, panelId: string, code: string): FeatureRef {
  if (code.startsWith('edge:')) return { kind: 'edge', panelId, edge: code.slice(5) };
  if (code.startsWith('hole:')) return { kind: 'hole', panelId, detailId: code.slice(5) };
  if (code.startsWith('slot:')) return { kind: 'slot', panelId, detailId: code.slice(5) };
  return defaultFeatureForPanel(d, panelId);
}

function featureLabel(d: Design, ref: FeatureRef, t: ReturnType<typeof useT>): string {
  if (ref.kind === 'edge') return t(`mate.feat.${ref.edge}` as 'mate.feat.e0');
  if (ref.kind === 'hole' || ref.kind === 'slot') {
    const idx = (d.panels[ref.panelId]?.details ?? []).findIndex((x) => x.id === ref.detailId);
    return t('mate.feat.hole', { n: idx >= 0 ? idx + 1 : 1 });
  }
  return t('mate.feat.face');
}

function FeatureSelect({
  label,
  panel,
  value,
  testId,
  onChange,
}: {
  label: string;
  panel: Panel | undefined;
  value: string;
  testId: string;
  onChange: (code: string) => void;
}) {
  const t = useT();
  if (!panel) return null;
  const cuts = panel.details.filter((dt) => dt.op === 'cut' && (dt.shape === 'circle' || dt.shape === 'rect' || dt.shape === 'roundrect'));
  return (
    <div className="field">
      <label>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}>
        <option value="face">{t('mate.feat.face')}</option>
        {EDGE_KEYS.map((ek) => (
          <option key={ek} value={`edge:${ek}`}>
            {t(`mate.feat.${ek}`)}
          </option>
        ))}
        {cuts.map((dt, i) => (
          <option key={dt.id} value={`hole:${dt.id}`}>
            {t('mate.feat.hole', { n: i + 1 })} ({Math.round(dt.cx)}, {Math.round(dt.cy)})
          </option>
        ))}
      </select>
    </div>
  );
}

function applyPickToDesign(d: Design, pick: MatePick) {
  if (!pick.second) return;
  const aRef = pick.first;
  const mRef = pick.second;
  const aPanel = d.panels[aRef.panelId];
  const mPanel = d.panels[mRef.panelId];
  if (!aPanel || !mPanel) return;

  if (pick.outcome === 'align' || pick.outcome === 'fixed') {
    matePanels(d, aRef, mRef, {
      mode: pick.outcome,
      flip: pick.flip,
      angleDeg: pick.angleDeg,
      gapMm: pick.gapMm,
    });
    return;
  }

  const aPt: P2 =
    aRef.kind === 'face'
      ? (aRef.at ?? { x: aPanel.w / 2, y: aPanel.h / 2 })
      : (featureFrame(d, aRef)?.localCenter ?? { x: aPanel.w / 2, y: aPanel.h / 2 });
  const mPt: P2 =
    mRef.kind === 'face'
      ? (mRef.at ?? { x: mPanel.w / 2, y: mPanel.h / 2 })
      : (featureFrame(d, mRef)?.localCenter ?? { x: mPanel.w / 2, y: mPanel.h / 2 });

  if (pick.outcome === 'spin') {
    addSpinMotion(d, aRef.panelId, mRef.panelId, { at: aPt, moverAt: mPt, fastener: pick.fastener });
  } else if (pick.outcome === 'swing') {
    const eA = aRef.kind === 'edge' ? aRef.edge : 'face';
    const eB = mRef.kind === 'edge' ? mRef.edge : (eA === 'face' ? 'e0' : oppositeEdgeKey(eA));
    addSwingMotion(d, aRef.panelId, mRef.panelId, {
      style: pick.swingStyle,
      edgeA: eA,
      edgeB: eB,
      angleDeg: pick.angleDeg,
      fastener: pick.fastener,
    });
  } else {
    addSlideMotion(d, aRef.panelId, mRef.panelId, {
      style: pick.slideStyle,
      axis: pick.slideVert ? { x: 0, y: 1 } : { x: 1, y: 0 },
      origin: aPt,
      fastener: pick.fastener,
      gapMm: pick.gapMm,
    });
  }
}

/** Unified 3D Pick & Outcome Card rendered whenever 3D pick mode (`purpose === 'connect'`) is active. */
export function MatePickCard({ d }: { d: Design }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const pick = useMatePick((s) => s.pick)!;
  const { update, cancel, done } = useMatePick.getState();
  const motionAuthorShown = shown(useFeature('motion.author'));
  const [showListFallback, setShowListFallback] = useState(false);

  const aPanel = d.panels[pick.first.panelId];
  const mPanel = pick.second ? d.panels[pick.second.panelId] : undefined;
  const targets = d.order.filter(
    (oid) => oid !== pick.first.panelId && !d.panels[oid]?.construction && !d.panels[oid]?.mechHelper && canMate(d, pick.first, defaultFeatureForPanel(d, oid)).ok,
  );
  const check = pick.second ? canMate(d, pick.first, pick.second) : null;

  const snapText = (snap?: SnapLabel) => (snap ? t(`mate.snap.${snap}` as 'mate.snap.center') : '');
  const outcomeOpts: { value: MateOutcome; label: string; testId: string }[] = [
    { value: 'fixed', label: t('mate.mode.fixed'), testId: 'mate-out-fixed' },
    { value: 'align', label: t('mate.mode.align'), testId: 'mate-out-align' },
    ...(motionAuthorShown
      ? [
          { value: 'spin' as const, label: t('motion.kind.spin'), testId: 'mate-out-spin' },
          { value: 'swing' as const, label: t('motion.kind.swing'), testId: 'mate-out-swing' },
          { value: 'slide' as const, label: t('motion.kind.slide'), testId: 'mate-out-slide' },
        ]
      : []),
  ];

  return (
    <div className="subsection mate" data-testid="mate-section">
      <h4>{t('mate.title')}</h4>
      <p className="note" data-testid="mate-pick-prompt">
        {pick.second ? t('mate.pickPrompt') : t('mate.pickSecond')}
      </p>
      <p className="note">
        <strong style={{ color: '#b45309' }}>{t('mate.anchor')}:</strong>{' '}
        {aPanel ? panelLabel(d, aPanel.id, t) : ''} · {featureLabel(d, pick.first, t)}
        {pick.firstSnap && <span className="muted"> ({snapText(pick.firstSnap)})</span>}
      </p>
      {mPanel && pick.second && (
        <p className="note">
          <strong style={{ color: '#0f766e' }}>{t('mate.mover')}:</strong>{' '}
          {panelLabel(d, mPanel.id, t)} · {featureLabel(d, pick.second, t)}
          {pick.secondSnap && <span className="muted"> ({snapText(pick.secondSnap)})</span>}
        </p>
      )}

      {!pick.second && targets.length > 0 && (
        <div className="btn-grid">
          {targets.map((tid) => (
            <button
              key={tid}
              type="button"
              onClick={() => update({ second: defaultFeatureForPanel(d, tid), secondSnap: 'center', outcome: inferOutcome(pick.first, defaultFeatureForPanel(d, tid)) })}
              data-testid={`mate-pick-${tid}`}
            >
              {panelLabel(d, tid, t)}
            </button>
          ))}
        </div>
      )}

      {pick.second && check && !check.ok && (
        <p className="warn-text" data-testid="mate-error">
          {t('mate.sameNet')}
        </p>
      )}

      {pick.second && (!check || check.ok) && (
        <>
          <Segmented
            label={t('mate.outcome')}
            value={pick.outcome}
            options={outcomeOpts}
            onChange={(v) => {
              const out = v as MateOutcome;
              const nextAngle = out === 'swing' && pick.first.kind === 'face' && pick.second?.kind === 'edge' ? 90 : out === 'swing' ? 0 : pick.angleDeg;
              update({ outcome: out, angleDeg: nextAngle });
            }}
            testId="mate-outcome"
          />

          <div className="row">
            <button type="button" onClick={() => update({ flip: !pick.flip })} aria-pressed={pick.flip} data-testid="mate-flip">
              <Icon name="flip" size={16} /> {t('mate.flip')}
            </button>
            <button
              type="button"
              onClick={() => pick.second && update({ first: pick.second, second: pick.first, firstSnap: pick.secondSnap, secondSnap: pick.firstSnap })}
              data-testid="mate-swap"
            >
              {t('mate.swap')}
            </button>
            <button type="button" className="link" aria-expanded={showListFallback} onClick={() => setShowListFallback(!showListFallback)} data-testid="mate-list-toggle">
              {t('motion.adjust')}
            </button>
          </div>

          {showListFallback && (
            <div className="field-group">
              <FeatureSelect
                label={t('mate.anchorPoint')}
                panel={aPanel}
                value={encodeFeatureChoice(pick.first)}
                testId="mate-pick-anchor-feat"
                onChange={(code) => update({ first: decodeFeatureChoice(d, pick.first.panelId, code), firstSnap: code === 'face' ? 'center' : code.startsWith('edge:') ? 'edge' : 'hole' })}
              />
              <FeatureSelect
                label={t('mate.moverPoint')}
                panel={mPanel}
                value={encodeFeatureChoice(pick.second)}
                testId="mate-pick-mover-feat"
                onChange={(code) => {
                  const sec = decodeFeatureChoice(d, pick.second!.panelId, code);
                  update({ second: sec, secondSnap: code === 'face' ? 'center' : code.startsWith('edge:') ? 'edge' : 'hole', outcome: inferOutcome(pick.first, sec) });
                }}
              />
              {pick.outcome === 'swing' && (
                <div className="field">
                  <label>{t('motion.swingStyle')}</label>
                  <select value={pick.swingStyle} onChange={(e) => update({ swingStyle: e.target.value as SwingMotion['style'] })}>
                    <option value="knuckle">{t('motion.swingStyle.knuckle')}</option>
                    <option value="living">{t('motion.swingStyle.living')}</option>
                  </select>
                </div>
              )}
              {pick.outcome === 'slide' && (
                <div className="field">
                  <label>{t('motion.slideStyle')}</label>
                  <select value={pick.slideStyle} onChange={(e) => update({ slideStyle: e.target.value as SlideMotion['style'] })}>
                    <option value="rails">{t('motion.slideStyle.rails')}</option>
                    <option value="tFoot">{t('motion.slideStyle.tFoot')}</option>
                    <option value="slot">{t('motion.slideStyle.slot')}</option>
                  </select>
                </div>
              )}
              <NumField label={t('mate.angle')} value={pick.angleDeg} unit={t('unit.deg')} min={-360} max={360} onCommit={(angleDeg) => update({ angleDeg })} testId="mate-angle" />
              <NumField label={t('mate.gap')} value={pick.gapMm} unit={t('unit.mm')} min={-100} max={100} onCommit={(gapMm) => update({ gapMm })} testId="mate-gap" />
            </div>
          )}
        </>
      )}

      <div className="dieline-actions">
        <button
          type="button"
          className="primary"
          disabled={!pick.second || (!!check && !check.ok)}
          onClick={() => {
            if (!pick.second) return;
            const moveId = pick.second.panelId;
            apply((x) => applyPickToDesign(x, pick));
            done();
            useStore.getState().select({ kind: 'panel', id: moveId });
          }}
          data-testid="mate-apply"
        >
          {t('mate.apply')}
        </button>
        <button type="button" onClick={cancel} data-testid="mate-cancel">
          {t('mate.cancel')}
        </button>
      </div>
    </div>
  );
}

/** Top banner shown whenever 3D relocate mode (`purpose === 'relocate'`) is active so Finish/Cancel is always reachable. */
export function RelocateBanner({ d }: { d: Design }) {
  const t = useT();
  const pick = useMatePick((s) => s.pick);
  if (!pick || pick.purpose !== 'relocate' || pick.design !== d.id) return null;
  const aPanel = d.panels[pick.first.panelId];
  const mPanel = pick.second ? d.panels[pick.second.panelId] : undefined;
  return (
    <div className="subsection mate" data-testid="motion-relocate-banner">
      <h4>{t('motion.relocate')}</h4>
      <p className="note" data-testid="motion-relocate-hint">
        {t('motion.relocateHint')}
      </p>
      {(aPanel || mPanel) && (
        <p className="note">
          {aPanel && (
            <>
              <strong style={{ color: '#b45309' }}>{t('mate.anchor')}:</strong> {panelLabel(d, aPanel.id, t)} · {featureLabel(d, pick.first, t)}
            </>
          )}
          {mPanel && pick.second && (
            <>
              {' · '}
              <strong style={{ color: '#0f766e' }}>{t('mate.mover')}:</strong> {panelLabel(d, mPanel.id, t)} · {featureLabel(d, pick.second, t)}
            </>
          )}
        </p>
      )}
      <div className="dieline-actions">
        <button type="button" className="primary" onClick={() => useMatePick.getState().done()} data-testid="motion-relocate-done">
          {t('motion.relocateDone')}
        </button>
      </div>
    </div>
  );
}

/** Shared mate controls rendered when two distinct boards or features across two boards are selected. */
export function MatePairSection({ anchor, mover }: { anchor: FeatureRef; mover: FeatureRef }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const pick = useMatePick((s) => s.pick);
  const mateShown = shown(useFeature('assembly.mate'));
  const motionAuthorShown = shown(useFeature('motion.author'));
  const [swapped, setSwapped] = useState(false);
  const [flip, setFlip] = useState(false);
  const [angleDeg, setAngleDeg] = useState(0);
  const [gapMm, setGapMm] = useState(0);
  const [mode, setMode] = useState<'fixed' | 'align' | 'motion'>('fixed');

  if (!mateShown) return null;
  if (pick && pick.design === d.id && pick.purpose === 'connect') return <MatePickCard d={d} />;

  const aRef = swapped ? mover : anchor;
  const mRef = swapped ? anchor : mover;
  const check = canMate(d, aRef, mRef);

  return (
    <div className="subsection" data-testid="mate-pair-section">
      <h4>{t('mate.title')}</h4>
      <p className="note">
        {t('mate.anchor')}: <strong>{panelLabel(d, aRef.panelId, t)}</strong> · {t('mate.mover')}:{' '}
        <strong>{panelLabel(d, mRef.panelId, t)}</strong>
      </p>
      {!check.ok ? (
        <p className="warn-text" data-testid="mate-error">
          {t('mate.sameNet')}
        </p>
      ) : (
        <>
          <div className="btn-grid">
            <button type="button" className="primary" onClick={() => useMatePick.getState().startConnect(aRef, mRef)} data-testid="mate-start-two">
              <Icon name="magnet" size={16} /> {t('mate.connectThese')}
            </button>
            <button type="button" onClick={() => setSwapped(!swapped)} data-testid="mate-swap">
              {t('mate.swap')}
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} data-testid="mate-flip" />
            {t('mate.flip')}
          </label>
          <NumField label={t('mate.angle')} value={angleDeg} unit={t('unit.deg')} min={-360} max={360} onCommit={setAngleDeg} testId="mate-angle" />
          <NumField label={t('mate.gap')} value={gapMm} unit={t('unit.mm')} min={-100} max={100} onCommit={setGapMm} testId="mate-gap" />
          {motionAuthorShown && (
            <div className="field">
              <label>{t(`mate.mode.${mode}`)}</label>
              <select value={mode} onChange={(e) => setMode(e.target.value as 'fixed' | 'align' | 'motion')} data-testid="mate-mode">
                <option value="fixed">{t('mate.mode.fixed')}</option>
                <option value="align">{t('mate.mode.align')}</option>
                <option value="motion">{t('mate.mode.motion')}</option>
              </select>
            </div>
          )}
          <button
            className="primary"
            onClick={() => apply((x) => void matePanels(x, aRef, mRef, { mode, flip, angleDeg, gapMm }))}
            data-testid="mate-connect"
          >
            {t('mate.apply')}
          </button>
        </>
      )}
    </div>
  );
}

/** Single-board mate section in Inspector: launches 3D feature pick or manages an active mate. */
export function MateBoardSection({ panelId }: { panelId: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const pick = useMatePick((s) => s.pick);
  const mateShown = shown(useFeature('assembly.mate'));
  const motionAuthorShown = shown(useFeature('motion.author'));
  const [showAdjust, setShowAdjust] = useState(false);

  useEffect(() => {
    if (!pick) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useMatePick.getState().cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [!!pick]);

  useEffect(() => {
    setShowAdjust(false);
  }, [panelId]);

  if (!mateShown) return null;
  const p = d.panels[panelId];
  if (!p) return null;

  if (pick && pick.design === d.id && pick.purpose === 'connect') return <MatePickCard d={d} />;

  const rootId = netRoot(d, panelId);
  const root = d.panels[rootId];
  const mate: MateSpec | undefined = root?.mate;
  const moverFeat = defaultFeatureForPanel(d, panelId);
  const targets = d.order.filter((oid) => oid !== panelId && !d.panels[oid]?.construction && canMate(d, defaultFeatureForPanel(d, oid), moverFeat).ok);

  const anchorPanel = mate ? d.panels[mate.anchor.panelId] : undefined;
  const anchorFaceAt: P2 | null =
    mate && mate.anchor.kind === 'face' && anchorPanel
      ? (mate.anchor.at ?? { x: anchorPanel.w / 2, y: anchorPanel.h / 2 })
      : null;
  const hasMotionOnPanel = Object.values(d.motions ?? {}).some((m) => m.moverId === panelId || m.anchorId === panelId);

  return (
    <div className="subsection" data-testid="mate-section">
      <h4>{t('mate.title')}</h4>
      {mate ? (
        <>
          <p className="note" data-testid="mate-active-label">
            {t('mate.active', { board: panelLabel(d, mate.anchor.panelId, t) })}
          </p>
          <div className="row">
            <button
              type="button"
              onClick={() => apply((x) => void matePanels(x, mate.anchor, mate.mover, { ...mate, flip: !mate.flip }))}
              aria-pressed={!!mate.flip}
              data-testid="mate-flip"
            >
              <Icon name="flip" size={16} /> {t('mate.flip')}
            </button>
            <button type="button" className="link" onClick={() => setShowAdjust(!showAdjust)} data-testid="mate-adjust-toggle">
              {t('motion.adjust')}
            </button>
          </div>
          {showAdjust && (
            <div className="field-group">
              <FeatureSelect
                label={t('mate.anchorPoint')}
                panel={anchorPanel}
                value={encodeFeatureChoice(mate.anchor)}
                testId="mate-edit-anchor-feat"
                onChange={(code) => apply((x) => void matePanels(x, decodeFeatureChoice(x, mate.anchor.panelId, code), mate.mover, mate))}
              />
              <FeatureSelect
                label={t('mate.moverPoint')}
                panel={d.panels[mate.mover.panelId]}
                value={encodeFeatureChoice(mate.mover)}
                testId="mate-edit-mover-feat"
                onChange={(code) => apply((x) => void matePanels(x, mate.anchor, decodeFeatureChoice(x, mate.mover.panelId, code), mate))}
              />
              {anchorFaceAt && anchorPanel && (
                <div className="field-group" data-testid="mate-face-relocate">
                  <div className="btn-grid">
                    <button
                      type="button"
                      onClick={() =>
                        apply((x) =>
                          void matePanels(
                            x,
                            { kind: 'face', panelId: mate.anchor.panelId, side: mate.anchor.kind === 'face' ? mate.anchor.side : 1, at: snapPointOnPanel(anchorPanel, 'center', anchorFaceAt) },
                            mate.mover,
                            mate,
                          ),
                        )
                      }
                      data-testid="mate-snap-center"
                    >
                      {t('motion.snap.center')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        apply((x) =>
                          void matePanels(
                            x,
                            { kind: 'face', panelId: mate.anchor.panelId, side: mate.anchor.kind === 'face' ? mate.anchor.side : 1, at: snapPointOnPanel(anchorPanel, 'centerX', anchorFaceAt) },
                            mate.mover,
                            mate,
                          ),
                        )
                      }
                      data-testid="mate-snap-cx"
                    >
                      {t('motion.snap.centerX')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        apply((x) =>
                          void matePanels(
                            x,
                            { kind: 'face', panelId: mate.anchor.panelId, side: mate.anchor.kind === 'face' ? mate.anchor.side : 1, at: snapPointOnPanel(anchorPanel, 'centerY', anchorFaceAt) },
                            mate.mover,
                            mate,
                          ),
                        )
                      }
                      data-testid="mate-snap-cy"
                    >
                      {t('motion.snap.centerY')}
                    </button>
                  </div>
                  <NumField
                    label={t('motion.x')}
                    value={anchorFaceAt.x}
                    unit={t('unit.mm')}
                    min={0}
                    max={anchorPanel.w}
                    onCommit={(nx) =>
                      apply((x) =>
                        void matePanels(
                          x,
                          { kind: 'face', panelId: mate.anchor.panelId, side: mate.anchor.kind === 'face' ? mate.anchor.side : 1, at: { x: nx, y: anchorFaceAt.y } },
                          mate.mover,
                          mate,
                        ),
                      )
                    }
                    testId="mate-anchor-x"
                  />
                  <NumField
                    label={t('motion.y')}
                    value={anchorFaceAt.y}
                    unit={t('unit.mm')}
                    min={0}
                    max={anchorPanel.h}
                    onCommit={(ny) =>
                      apply((x) =>
                        void matePanels(
                          x,
                          { kind: 'face', panelId: mate.anchor.panelId, side: mate.anchor.kind === 'face' ? mate.anchor.side : 1, at: { x: anchorFaceAt.x, y: ny } },
                          mate.mover,
                          mate,
                        ),
                      )
                    }
                    testId="mate-anchor-y"
                  />
                </div>
              )}
              <NumField
                label={t('mate.angle')}
                value={mate.angleDeg ?? 0}
                unit={t('unit.deg')}
                min={-360}
                max={360}
                onCommit={(v) => apply((x) => void matePanels(x, mate.anchor, mate.mover, { ...mate, angleDeg: v }))}
                testId="mate-angle"
              />
              <NumField
                label={t('mate.gap')}
                value={mate.gapMm ?? 0}
                unit={t('unit.mm')}
                min={-100}
                max={100}
                onCommit={(v) => apply((x) => void matePanels(x, mate.anchor, mate.mover, { ...mate, gapMm: v }))}
                testId="mate-gap"
              />
            </div>
          )}
          {motionAuthorShown && !hasMotionOnPanel && <p className="note muted">{t('mate.motionNote')}</p>}
          <button type="button" onClick={() => apply((x) => unmatePanel(x, panelId))} data-testid="mate-unlink">
            {t('mate.unlink')}
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={targets.length === 0}
          onClick={() => useMatePick.getState().startConnect(moverFeat)}
          data-testid="mate-connect"
        >
          <Icon name="magnet" size={16} /> {t('mate.connectTo')}
        </button>
      )}
    </div>
  );
}
