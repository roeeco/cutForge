import { useState, type ReactNode } from 'react';
import type { MsgKey } from '../i18n';
import { Disclosure } from '../ui/Section';
import { Pic } from '../ui/Pictures';
import { Icon } from '../ui/icons';
import { ArtImage } from './BookScene';
import { pullTabFromLayer, wheelFromLayer, MAX_ATTACHMENTS, type PullTab, type Wheel } from './attachments';
import {
  STAND_H_MAX, STEP_EDGE, STEP_H_MAX, STEP_H_MIN, STEP_W_MAX, STEP_W_MIN, TAB,
  alignLayer, alignmentRoom, artLeft, changeSurface, clamp, hasStep, moveArtLeft, moveLayer,
  resizeLayer, resizeStep, round, standHeight, stepHeight, surfaceMax, surfaceMin,
  type Book, type BookMode, type Layer,
} from './model';
import type { SpreadSize } from './sizes';
import {
  VSLOT_ALPHA_MAX, VSLOT_ALPHA_MIN, VSLOT_FOLD_MAX, VSLOT_FOLD_MIN,
  vslotAlpha, vslotBeta, vslotBetaLimits, vslotDir, vslotFold, vslotMount,
} from './vslot';

type Limits = { min: number; max: number } | undefined;
type ChangeDim = (label: string, value: number, min: number, max: number, next: (value: number) => Layer, unitLabel?: string) => ReactNode;

export function PopupArtworkEditor({
  book, size, mode, orientation, selected, lastingLayer, missing, importing, lesson,
  allowWheels, setAllowWheels, wheels, pullTabs, conflicts, stepMounts, vslots, blockedMechanisms,
  depthControl, artPosition, widthLimits, heightLimits, changeDimension,
  put, remove, mountOnStep, pick, openOutline, setWheelDraft, setPullTabDraft, t,
}: {
  book: Book;
  size: SpreadSize;
  mode: BookMode;
  orientation: 'vertical' | 'horizontal';
  selected: Layer;
  lastingLayer: Layer | undefined;
  missing: boolean;
  importing: boolean;
  lesson: boolean;
  allowWheels: boolean;
  setAllowWheels: (v: boolean) => void;
  wheels: readonly Wheel[];
  pullTabs: readonly PullTab[];
  conflicts: { has(id: string): boolean };
  stepMounts: { has(id: string): boolean };
  vslots: { contactConflicts: { has(id: string): boolean }; slotConflicts: { has(id: string): boolean } };
  blockedMechanisms: { has(id: string): boolean };
  depthControl: ReactNode;
  artPosition: Limits;
  widthLimits: Limits;
  heightLimits: Limits;
  changeDimension: ChangeDim;
  put: (layer: Layer) => void;
  remove: (layer: Layer) => void;
  mountOnStep: (layer: Layer) => void;
  pick: (id?: string) => void;
  openOutline: () => void;
  setWheelDraft: (w: Wheel) => void;
  setPullTabDraft: (p: PullTab) => void;
  t: (key: MsgKey, vars?: Record<string, string | number>) => string;
}) {
  const [supportOpen, setSupportOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [movingOpen, setMovingOpen] = useState(false);
  const [fineOpen, setFineOpen] = useState(false);

  const stepMounted = hasStep(selected);
  const unit = t('popup.mm');
  const isStand = selected.surface === 'stand';
  const isVSlot = selected.surface === 'vslot';
  const isRaised = isStand && !stepMounted && Boolean(selected.lift);
  const hasAlignWarn = Boolean(selected.vertical && selected.vertical !== 'bottom' && alignmentRoom(selected) < 0.05);
  const hasOutlineReset = Boolean(selected.outline || selected.holes?.length || selected.engraves?.length);
  const atAttachmentLimit = wheels.length + pullTabs.length >= MAX_ATTACHMENTS;
  const supportSummary = isStand
    ? (stepMounted ? `${stepHeight(selected)} ${unit}` : `${standHeight(selected)} ${unit}`)
    : undefined;
  const betaLimits = vslotBetaLimits(vslotAlpha(selected));
  const vslotSummary = `${vslotAlpha(selected)}° · ${vslotBeta(selected)}°`;
  const hasSupportControls = Boolean(
    lastingLayer && ((isStand && !lesson) || (!isVSlot && artPosition)),
  );
  const showDistancePage = !isStand && !isVSlot && lastingLayer;

  return (
    <section className="popup-card popup-inspector" key={selected.id} data-testid="popup-artwork-editor">
      <div className="popup-inspector-head">
        <span className="popup-thumb"><ArtImage layer={selected} thumbnail /></span>
        <div className="popup-inspector-title">
          <h2 dir="auto">{selected.art.name}</h2>
        </div>
        <button type="button" className="popup-icon" aria-label={t('popup.remove')} title={t('popup.remove')} onClick={() => remove(selected)}>
          <Icon name="trash" />
        </button>
      </div>

      {missing && (
        <div className="popup-warning" role="status">
          {t('popup.artMissing')} <button type="button" onClick={() => pick(selected.id)}>{t('popup.replace')}</button>
        </div>
      )}

      <div className="popup-field">
        <span>{t('popup.placement')}</span>
        {mode === 'vslot' ? (
          <div className="popup-placement-grid is-three" role="group" aria-label={t('popup.placement')}>
            <button type="button" className="popup-place-btn" aria-pressed={isVSlot}
              onClick={() => put(changeSurface(selected, 'vslot', size))}>
              <Pic name="popVFold" />
              <span>{t('popup.vslotDestFold')}</span>
            </button>
            <button type="button" className="popup-place-btn" aria-pressed={selected.surface === 'back'}
              onClick={() => put(changeSurface(selected, 'back', size))}>
              <Pic name="popVFirst" />
              <span>{t(orientation === 'vertical' ? 'popup.leftPage' : 'popup.topPage')}</span>
            </button>
            <button type="button" className="popup-place-btn" aria-pressed={selected.surface === 'floor'}
              onClick={() => put(changeSurface(selected, 'floor', size))}>
              <Pic name="popVSecond" />
              <span>{t(orientation === 'vertical' ? 'popup.rightPage' : 'popup.bottomPage')}</span>
            </button>
          </div>
        ) : (
          <div className="popup-placement-grid" role="group" aria-label={t('popup.placement')}>
            <button type="button" className="popup-place-btn is-top" aria-pressed={isStand && !stepMounted && !selected.lift}
              onClick={() => put({ ...changeSurface(selected, 'stand', size), stepWidth: undefined, stepHeight: undefined, lift: 0 })}>
              <Pic name="popStand" />
              <span>{t('popup.stand')}</span>
            </button>
            <button type="button" className="popup-place-btn is-top" aria-pressed={isRaised}
              onClick={() => {
                put({ ...changeSurface(selected, 'stand', size), stepWidth: undefined, stepHeight: undefined, lift: selected.lift || 15 });
                setSupportOpen(true);
              }}>
              <Pic name="popRaised" />
              <span>{t('popup.raise')}</span>
            </button>
            <button type="button" className="popup-place-btn is-top" aria-pressed={stepMounted}
              onClick={() => { mountOnStep(selected); setSupportOpen(true); }}>
              <Pic name="popStep" />
              <span>{t('popup.stepTool')}</span>
            </button>
            <button type="button" className="popup-place-btn is-bottom" aria-pressed={selected.surface === 'back'}
              onClick={() => put(changeSurface({ ...selected, stepWidth: undefined, stepHeight: undefined }, 'back', size))}>
              <Pic name="popBackdrop" />
              <span>{t('popup.back')}</span>
            </button>
            <button type="button" className="popup-place-btn is-bottom" aria-pressed={selected.surface === 'floor'}
              onClick={() => put(changeSurface({ ...selected, stepWidth: undefined, stepHeight: undefined }, 'floor', size))}>
              <Pic name="popFloor" />
              <span>{t('popup.floor')}</span>
            </button>
          </div>
        )}
      </div>

      {isVSlot && lastingLayer ? (
        <>
          {changeDimension(t('popup.spinePosition'), selected.x, STEP_EDGE, size.width - STEP_EDGE,
            (n) => moveLayer(lastingLayer, n, 0, size))}
          {widthLimits && changeDimension(t('popup.width'), selected.w, widthLimits.min, widthLimits.max,
            (n) => resizeLayer(lastingLayer, n, 'w', size))}
          {heightLimits && changeDimension(t('popup.height'), selected.h, heightLimits.min, heightLimits.max,
            (n) => resizeLayer(lastingLayer, n, 'h', size))}
          <Disclosure
            icon="sliders"
            title={t('popup.mounting')}
            summary={`${t(vslotMount(selected) === 'slot' ? 'popup.mountSlot' : 'popup.mountTab')} · ${Math.round(vslotFold(selected) * 100)}%`}
            testId="popup-mounting-section"
          >
            <div className="popup-vslot-mount">
              <div className="popup-field">
                <span>{t('popup.vslotMount')}</span>
                <div className="popup-segments is-two" role="group" aria-label={t('popup.vslotMount')}>
                  <button type="button" aria-pressed={vslotMount(selected) === 'slot'} onClick={() => put({ ...lastingLayer, mount: 'slot' })}>{t('popup.mountSlot')}</button>
                  <button type="button" aria-pressed={vslotMount(selected) === 'tab'} onClick={() => put({ ...lastingLayer, mount: 'tab' })}>{t('popup.mountTab')}</button>
                </div>
              </div>
              <div className="popup-field">
                <span>{t('popup.vslotFacing')}</span>
                <div className="popup-segments is-two" role="group" aria-label={t('popup.vslotFacing')}>
                  <button type="button" aria-pressed={vslotDir(selected) === 1} onClick={() => put({ ...lastingLayer, dir: 1 })}>{t('popup.facingForward')}</button>
                  <button type="button" aria-pressed={vslotDir(selected) === -1} onClick={() => put({ ...lastingLayer, dir: -1 })}>{t('popup.facingReverse')}</button>
                </div>
              </div>
              {changeDimension(t('popup.vslotFold'), Math.round(vslotFold(selected) * 100), Math.round(VSLOT_FOLD_MIN * 100), Math.round(VSLOT_FOLD_MAX * 100),
                (n) => ({ ...lastingLayer, fold: Math.round(clamp(n, VSLOT_FOLD_MIN * 100, VSLOT_FOLD_MAX * 100)) / 100 }), '%')}
            </div>
          </Disclosure>
        </>
      ) : (
        <>
          {depthControl}
          {showDistancePage && changeDimension(
            mode === 'vslot' ? t('popup.distance') : t(selected.surface === 'back' ? 'popup.elevation' : 'popup.distance'),
            selected.depth, surfaceMin(selected), surfaceMax(selected, size), (n) => moveLayer(lastingLayer, lastingLayer.x, n, size))}
          {lastingLayer && widthLimits && changeDimension(t('popup.width'), selected.w, widthLimits.min, widthLimits.max,
            (n) => resizeLayer(lastingLayer, n, 'w', size))}
          {lastingLayer && heightLimits && changeDimension(t('popup.height'), selected.h, heightLimits.min, heightLimits.max,
            (n) => resizeLayer(lastingLayer, n, 'h', size))}
        </>
      )}

      {isStand && conflicts.has(selected.id) && (
        <p className="popup-warning" role="status">{t(stepMounted && !stepMounts.has(selected.id) ? 'popup.stepContact' : 'popup.conflict', { name: selected.art.name })}</p>
      )}
      {isVSlot && vslots.contactConflicts.has(selected.id) && (
        <p className="popup-warning" role="status">{t('popup.vslotContact', { name: selected.art.name })}</p>
      )}
      {isVSlot && vslots.slotConflicts.has(selected.id) && (
        <p className="popup-warning" role="status">{t('popup.vslotConflict', { name: selected.art.name })}</p>
      )}
      {stepMounted && blockedMechanisms.has(selected.id) && (
        <p className="popup-warning" role="status">{t('popup.mechanismConflict')}</p>
      )}

      <div className="popup-disclosures">
        {isVSlot && lastingLayer && (
          <Disclosure icon="sliders" title={t('popup.fineAdjustment')} summary={vslotSummary}
            open={fineOpen} onToggle={() => setFineOpen((o) => !o)} testId="popup-fine-section">
            {changeDimension(t('popup.vslotAngle'), vslotAlpha(selected), VSLOT_ALPHA_MIN, VSLOT_ALPHA_MAX,
              (n) => {
                const alpha = round(clamp(n, VSLOT_ALPHA_MIN, VSLOT_ALPHA_MAX));
                const limits = vslotBetaLimits(alpha);
                const beta = round(clamp(vslotBeta(lastingLayer), limits.min, limits.max));
                return { ...lastingLayer, alpha, beta };
              }, t('popup.deg'))}
            {changeDimension(t('popup.vslotLean'), vslotBeta(selected), betaLimits.min, betaLimits.max,
              (n) => ({ ...lastingLayer, beta: round(clamp(n, betaLimits.min, betaLimits.max)) }), t('popup.deg'))}
          </Disclosure>
        )}

        {hasSupportControls && lastingLayer && (
          <Disclosure icon="sliders" title={t('popup.supportAndPosition')} summary={supportSummary}
            open={supportOpen} onToggle={() => setSupportOpen((o) => !o)} testId="popup-support-section">
            {stepMounted && changeDimension(t('popup.stepWidth'), selected.stepWidth!, STEP_W_MIN, STEP_W_MAX,
              (n) => resizeStep(lastingLayer, n, size))}
            {stepMounted && changeDimension(t('popup.stepHeight'), stepHeight(selected), STEP_H_MIN, STEP_H_MAX,
              (n) => ({ ...lastingLayer, stepHeight: round(clamp(n, STEP_H_MIN, STEP_H_MAX)) }))}
            {!stepMounted && isStand && changeDimension(t('popup.standHeight'), standHeight(selected), TAB, STAND_H_MAX,
              (n) => ({ ...lastingLayer, riserHeight: round(clamp(n, TAB, STAND_H_MAX)) }))}
            {(isRaised || Boolean(lastingLayer.lift)) && changeDimension(t('popup.lift'), selected.lift, 0, 42,
              (n) => ({ ...lastingLayer, lift: round(clamp(n, 0, 42)) }))}
            {artPosition && changeDimension(t('popup.position'), round(artLeft(selected)), artPosition.min, artPosition.max,
              (n) => moveArtLeft(lastingLayer, n, size))}
            {isStand && (
              <div className="popup-alignment-group">
                <div className="popup-field">
                  <span>{t('popup.horizontalAlignment')}</span>
                  <div className="popup-segments" role="group" aria-label={t('popup.horizontalAlignment')} dir="ltr">
                    {(['left', 'center', 'right'] as const).map((horizontal) => (
                      <button type="button" key={horizontal} aria-pressed={(selected.horizontal ?? 'center') === horizontal}
                        onClick={() => put(alignLayer(selected, { horizontal }, size))}>{t(`popup.align.${horizontal}` as MsgKey)}</button>
                    ))}
                  </div>
                </div>
                <div className="popup-field">
                  <span>{t('popup.verticalAlignment')}</span>
                  <div className="popup-segments" role="group" aria-label={t('popup.verticalAlignment')}>
                    {(['bottom', 'middle', 'top'] as const).map((vertical) => (
                      <button type="button" key={vertical} aria-pressed={(selected.vertical ?? 'bottom') === vertical}
                        onClick={() => put(alignLayer(selected, { vertical }, size))}>{t(`popup.align.${vertical}` as MsgKey)}</button>
                    ))}
                  </div>
                </div>
                {hasAlignWarn && <p className="popup-align-note">{t('popup.alignNeedsRoom')}</p>}
              </div>
            )}
          </Disclosure>
        )}

        <Disclosure icon="surface" title={t('popup.artworkAndOutline')}
          open={outlineOpen} onToggle={() => setOutlineOpen((o) => !o)} testId="popup-outline-section">
          <div className="popup-inspector-actions">
            {(isStand || isVSlot) && (
              <button type="button" className="popup-outline-action" onClick={openOutline}>{t('popup.outline')}</button>
            )}
            {(isStand || isVSlot) && hasOutlineReset && (
              <button type="button" className="popup-quiet" onClick={() => put({ ...selected, outline: undefined, holes: undefined, engraves: undefined })}>{t('popup.resetShort')}</button>
            )}
            <button type="button" disabled={importing} onClick={() => pick(selected.id)}>{t('popup.replace')}</button>
          </div>
        </Disclosure>

        {mode === 'parallel' && !lesson && (
          <Disclosure icon="turn" title={t('popup.movingParts')}
            open={movingOpen} onToggle={() => setMovingOpen((o) => !o)} testId="popup-moving-section">
            <label className="check popup-experiments">
              <input type="checkbox" checked={allowWheels} onChange={(e) => setAllowWheels(e.target.checked)} />
              <span>{t('popup.wheelExperiment')}</span>
            </label>
            {allowWheels && (
              <div className="row">
                <button type="button" disabled={atAttachmentLimit}
                  onClick={() => setWheelDraft(wheelFromLayer(book, selected))}>{t('popup.makeTurn')}</button>
                <button type="button" data-testid="popup-make-pulltab" disabled={atAttachmentLimit}
                  onClick={() => setPullTabDraft(pullTabFromLayer(book, selected))}>{t('popup.makePullTab')}</button>
              </div>
            )}
          </Disclosure>
        )}
      </div>
    </section>
  );
}
