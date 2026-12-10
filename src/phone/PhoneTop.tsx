// The phone's top bar: back, the screen's title, the language and the menu. In Hebrew it mirrors (back on the right).
import type { ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import { Icon } from '../ui/icons';
import { usePhone } from './state';

/** EN | עב: the language, switched without losing anything. */
export function LangSwitch() {
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  const t = useT();
  return (
    <span className="ph-lang" role="group" aria-label={t('ph.lang')}>
      <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')} lang="en" data-testid="ph-lang-en">
        {t('ph.lang.en')}
      </button>
      <button type="button" aria-pressed={lang === 'he'} onClick={() => setLang('he')} lang="he" data-testid="ph-lang-he">
        {t('ph.lang.he')}
      </button>
    </span>
  );
}

export function PhoneTop(props: { title: ReactNode; back: () => void; backLabel: string; end?: ReactNode }) {
  const t = useT();
  return (
    <div className="ph-top">
      <button type="button" className="ph-icon-btn" aria-label={props.backLabel} onClick={props.back} data-testid="ph-back">
        <span className="ph-flip">
          <Icon name="chevRight" />
        </span>
      </button>
      <span className="ph-top-title" dir="auto">
        {props.title}
      </span>
      <LangSwitch />
      {props.end}
      <button type="button" className="ph-icon-btn" aria-label={t('top.more')} onClick={() => usePhone.getState().set({ sheet: { kind: 'menu' } })} data-testid="ph-menu">
        <Icon name="more" />
      </button>
    </div>
  );
}
