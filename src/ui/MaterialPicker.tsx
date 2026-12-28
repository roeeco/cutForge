// The material as a dropdown of pictures (the welcome screen's hero row, and the phone's start since 28 December 2026):
// at rest only the material chosen, its cut edge close up, its name and the joints it takes; open, every board the same
// way. The phone's material sheet shows the same rows (`MaterialOptions`).
import { useEffect, useRef, useState } from 'react';
import { useT } from '../store/store';
import type { MsgKey } from '../i18n';
import type { MaterialProfile } from '../model/types';
import { Icon } from './icons';

/** A material's picture: its cut edge close up (*mat.corr16* → mat-corr16.jpg). */
export const materialPic = (m: Pick<MaterialProfile, 'nameKey'>) => `${import.meta.env.BASE_URL}welcome/${m.nameKey.replace(/^mat\./, 'mat-')}.jpg`;
const jointsKey = (m: MaterialProfile): MsgKey => (m.kind === 'plywood' ? 'mat.joints.ply' : 'mat.joints.paper');

type Props = {
  materials: readonly MaterialProfile[];
  value: string;
  onPick: (m: MaterialProfile) => void;
  /** Each option's test id is this and the material's id. */
  testId: string;
  /** A line said in place of a material's joints (the class's board). */
  note?: (m: MaterialProfile) => string | null;
};

/** The boards, each with its picture, name and joints. */
export function MaterialOptions(props: Props) {
  const t = useT();
  return (
    <>
      {props.materials.map((m) => {
        const active = m.id === props.value;
        return (
          <button key={m.id} type="button" className={`mat-dd-opt${active ? ' on' : ''}`} role="option" aria-selected={active} onClick={() => props.onPick(m)} data-testid={`${props.testId}${m.id}`}>
            <span className="mat-dd-opt-pic" aria-hidden>
              <img src={materialPic(m)} alt="" />
            </span>
            <span className="mat-dd-opt-cap">
              <strong>{t(m.nameKey as MsgKey)}</strong>
              <small>{props.note?.(m) ?? t(jointsKey(m))}</small>
            </span>
            {active && (
              <span className="mat-dd-check" aria-hidden>
                <Icon name="check" size={15} />
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}

export function MaterialPicker(props: Props & { triggerTestId: string; menuTestId: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const m = props.materials.find((x) => x.id === props.value) ?? props.materials[0];
  useEffect(() => {
    if (!open) return;
    // (on a phone the menu can open past the bottom of the screen)
    menu.current?.scrollIntoView({ block: 'nearest' });
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="mat-dropdown" ref={box}>
      <button
        ref={trigger}
        type="button"
        className={`mat-dd-trigger${open ? ' open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t('start.material')}: ${t(m.nameKey as MsgKey)}`}
        onClick={() => setOpen((v) => !v)}
        data-testid={props.triggerTestId}
      >
        <span className="mat-dd-thumb" aria-hidden>
          <img src={materialPic(m)} alt="" />
        </span>
        <span className="mat-dd-text">
          <span className="mat-dd-kicker">{t('start.material')}</span>
          <strong>{t(m.nameKey as MsgKey)}</strong>
          <small>{props.note?.(m) ?? t(jointsKey(m))}</small>
        </span>
        <span className="mat-dd-chev" aria-hidden>
          <Icon name="chevDown" size={18} />
        </span>
      </button>
      {open && (
        <div ref={menu} className="mat-dd-menu" role="listbox" aria-label={t('start.material')} data-testid={props.menuTestId}>
          <MaterialOptions
            {...props}
            onPick={(x) => {
              props.onPick(x);
              setOpen(false);
              trigger.current?.focus({ preventScroll: true });
            }}
          />
        </div>
      )}
    </div>
  );
}
