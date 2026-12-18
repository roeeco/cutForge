import type { ReactNode } from 'react';
import type { MsgKey } from '../i18n';
import { Icon } from '../ui/icons';
import { ArtworkImage } from './BookScene';
import { MechanismIcon } from './PopupIcons';
import { fitMechanism, stepRise, type Mechanism, type Step } from './mechanisms';
import { STEP_D_MAX, STEP_D_MIN, STEP_EDGE, STEP_H_MAX, STEP_H_MIN, STEP_W_MAX, STEP_W_MIN } from './model';
import type { SpreadSize } from './sizes';

type ChangeDim = (label: string, value: number, min: number, max: number, next: (value: number) => Mechanism, unitLabel?: string) => ReactNode;

export function PopupMechanismEditor({ selectedMechanism, stockStep, size, missing, importing, blockedMechanisms, overflowingStep, mechanismName, changeDimension, pick, removeMechanism, t }: {
  selectedMechanism: Mechanism;
  stockStep: Step | false | undefined;
  size: SpreadSize;
  missing: boolean;
  importing: boolean;
  blockedMechanisms: { has(id: string): boolean };
  overflowingStep: Step | undefined;
  mechanismName: (m: Mechanism) => string;
  changeDimension: ChangeDim;
  pick: (id?: string) => void;
  removeMechanism: (id: string) => void;
  t: (key: MsgKey, vars?: Record<string, string | number>) => string;
}) {
  const foldArt = selectedMechanism.kind === 'vfold' ? selectedMechanism.art : undefined;
  return (
    <section className="popup-card popup-inspector" key={selectedMechanism.id} data-testid="popup-mechanism-editor">
      <div className="popup-inspector-head">
        <span className="popup-thumb">
          {foldArt ? <ArtworkImage art={foldArt} thumbnail /> : <MechanismIcon kind={selectedMechanism.kind} size={20} />}
        </span>
        <div className="popup-inspector-title">
          <h2>{mechanismName(selectedMechanism)}</h2>
          {foldArt && <small dir="auto">{foldArt.name}</small>}
        </div>
        <button type="button" className="popup-icon" aria-label={t('popup.removeMechanism')} title={t('popup.removeMechanism')} onClick={() => removeMechanism(selectedMechanism.id)}>
          <Icon name="trash" />
        </button>
      </div>
      <p className="popup-inspector-sub">{t(selectedMechanism.kind === 'step' ? 'popup.stepHint' : 'popup.vFoldHint')}</p>
      {missing && <p className="popup-warning" role="status">{t('popup.artMissing')}</p>}
      {blockedMechanisms.has(selectedMechanism.id) && <p className="popup-warning" role="status">{t('popup.mechanismConflict')}</p>}
      {overflowingStep?.id === selectedMechanism.id && <p className="popup-warning" role="status">{t('popup.stepClosingHint')}</p>}
      {changeDimension(t('popup.position'), selectedMechanism.x, STEP_EDGE,
        size.width - STEP_EDGE - (selectedMechanism.kind === 'step' ? selectedMechanism.width : selectedMechanism.size),
        (x) => fitMechanism({ ...selectedMechanism, x }, size))}
      {stockStep && selectedMechanism.kind === 'step' && <>
        {changeDimension(t('popup.stepWidth'), selectedMechanism.width, STEP_W_MIN, STEP_W_MAX,
          (width) => fitMechanism({ ...stockStep, width }, size))}
        {changeDimension(t('popup.stepHeight'), stepRise(selectedMechanism), STEP_H_MIN, STEP_H_MAX,
          (height) => fitMechanism({ ...stockStep, height }, size))}
        {changeDimension(t('popup.stepDepth'), selectedMechanism.depth, STEP_D_MIN, STEP_D_MAX,
          (depth) => fitMechanism({ ...stockStep, depth, height: stepRise(stockStep) }, size))}
      </>}
      {selectedMechanism.kind === 'vfold' && changeDimension(t('popup.foldSize'), selectedMechanism.size, 24, 68,
        (foldSize) => fitMechanism({ ...selectedMechanism, size: foldSize }, size))}
      <div className="popup-inspector-actions">
        <button type="button" className="popup-outline-action" disabled={importing} onClick={() => pick(selectedMechanism.id)}>{t(foldArt ? 'popup.replace' : 'popup.add')}</button>
      </div>
    </section>
  );
}
