// Phones are not supported yet (the owner, 6 December 2026): on a phone's browser the app says so, over everything,
// once a visit. *Continue anyway* lets a student look all the same; it is not asked again until the tab is closed.
import { useEffect, useState } from 'react';
import { useT } from '../store/store';

const KEY = 'cutforge.mobileNotice';

/**
 * A phone: a touch screen with no mouse (no hover, a coarse pointer) whose shorter side is under 600 CSS px. A tablet
 * or a laptop with a touch screen is not one.
 */
export function isPhone(w: Pick<Window, 'matchMedia' | 'screen'> | undefined = typeof window === 'undefined' ? undefined : window): boolean {
  if (!w?.matchMedia || !w.screen) return false;
  return w.matchMedia('(hover: none) and (pointer: coarse)').matches && Math.min(w.screen.width, w.screen.height) < 600;
}

function dismissed(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function MobileNotice() {
  const t = useT();
  const [open, setOpen] = useState(() => isPhone() && !dismissed());
  // the app is hidden behind it: laid out for a computer, it is wider than a phone, which would widen the page and
  // push the notice off the screen
  useEffect(() => {
    document.documentElement.classList.toggle('mobile-blocked', open);
    return () => document.documentElement.classList.remove('mobile-blocked');
  }, [open]);
  if (!open) return null;
  return (
    <div className="mobile-notice" role="alertdialog" aria-modal="true" aria-labelledby="mobile-notice-title" data-testid="mobile-notice">
      <div className="mobile-notice-card card" dir="auto">
        <h2 id="mobile-notice-title">{t('mobile.title')}</h2>
        <p>{t('mobile.body', { name: t('app.name') })}</p>
        <button
          onClick={() => {
            try {
              sessionStorage.setItem(KEY, '1');
            } catch {
              /* private mode: asked again next time */
            }
            setOpen(false);
          }}
          data-testid="mobile-notice-continue"
        >
          {t('mobile.continue')}
        </button>
      </div>
    </div>
  );
}
