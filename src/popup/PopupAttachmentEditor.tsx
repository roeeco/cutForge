import type { MsgKey } from '../i18n';
import { Icon } from '../ui/icons';
import { ArtworkImage } from './BookScene';
import { pullTabFits, wheelFits, type PullTab, type Wheel } from './attachments';
import { clamp, type Book } from './model';

export function PopupAttachmentEditor({ book, selectedWheel, selectedPullTab, missing, importing, wheelAngles, pullAmounts, turnWheel, setPullAmount, setWheelDraft, setPullTabDraft, pick, removeWheel, removePullTab, t }: {
  book: Book;
  selectedWheel?: Wheel;
  selectedPullTab?: PullTab;
  missing: boolean;
  importing: boolean;
  wheelAngles: Record<string, number>;
  pullAmounts: Record<string, number>;
  turnWheel: (id: string, angle: number) => void;
  setPullAmount: (id: string, amount: number) => void;
  setWheelDraft: (wheel: Wheel) => void;
  setPullTabDraft: (tab: PullTab) => void;
  pick: (id?: string) => void;
  removeWheel: (id: string) => void;
  removePullTab: (id: string) => void;
  t: (key: MsgKey, vars?: Record<string, string | number>) => string;
}) {
  if (selectedPullTab) {
    const pct = Math.round(pullAmounts[selectedPullTab.id] ?? 100);
    return (
      <section className="popup-card popup-inspector" key={selectedPullTab.id} data-testid="popup-pulltab-editor">
        <div className="popup-inspector-head">
          <span className="popup-thumb"><ArtworkImage art={selectedPullTab.art} thumbnail /></span>
          <div className="popup-inspector-title">
            <h2 dir="auto">{selectedPullTab.art.name}</h2>
            <small>{t('popup.pullTabTitle')}</small>
          </div>
          <button type="button" className="popup-icon" aria-label={t('popup.removeMechanism')} title={t('popup.removeMechanism')} onClick={() => removePullTab(selectedPullTab.id)}>
            <Icon name="trash" />
          </button>
        </div>
        {missing && <p className="popup-warning" role="status">{t('popup.artMissing')}</p>}
        {!pullTabFits(book, selectedPullTab) && <p className="popup-warning" role="status">{t('popup.pullTabBlocked')}</p>}
        <label className="popup-inline">
          <span>{t('popup.pullTabAmount')}</span>
          <input dir="ltr" type="range" min="0" max="100" value={pct} onChange={(e) => setPullAmount(selectedPullTab.id, Number(e.target.value))} />
          <output dir="ltr">{pct}%</output>
        </label>
        <div className="row">
          <button type="button" onClick={() => setPullTabDraft(selectedPullTab)}>{t('popup.placement')}</button>
          <button type="button" disabled={importing} onClick={() => pick(selectedPullTab.id)}>{t('popup.replace')}</button>
        </div>
      </section>
    );
  }
  if (!selectedWheel) return null;
  const deg = Math.round(wheelAngles[selectedWheel.id] ?? 0);
  return (
    <section className="popup-card popup-inspector" key={selectedWheel.id} data-testid="popup-wheel-editor">
      <div className="popup-inspector-head">
        <span className="popup-thumb"><ArtworkImage art={selectedWheel.art} thumbnail /></span>
        <div className="popup-inspector-title">
          <h2 dir="auto">{selectedWheel.art.name}</h2>
          <small>{t('popup.wheelTitle')}</small>
        </div>
        <button type="button" className="popup-icon" aria-label={t('popup.removeMechanism')} title={t('popup.removeMechanism')} onClick={() => removeWheel(selectedWheel.id)}>
          <Icon name="trash" />
        </button>
      </div>
      {missing && <p className="popup-warning" role="status">{t('popup.artMissing')}</p>}
      {!wheelFits(book, selectedWheel) && <p className="popup-warning" role="status">{t('popup.wheelBlocked')}</p>}
      <label className="popup-inline">
        <span>{t('popup.wheelTurn')}</span>
        <input dir="ltr" type="range" min="0" max="360" value={deg} onChange={(e) => turnWheel(selectedWheel.id, Number(e.target.value))} />
        <input dir="ltr" type="number" min="0" max="360" aria-label={t('popup.wheelAngle')} value={deg} onChange={(e) => turnWheel(selectedWheel.id, clamp(Number(e.target.value), 0, 360))} />
      </label>
      <div className="row">
        <button type="button" onClick={() => setWheelDraft(selectedWheel)}>{t('popup.placement')}</button>
        <button type="button" disabled={importing} onClick={() => pick(selectedWheel.id)}>{t('popup.replace')}</button>
      </div>
    </section>
  );
}
