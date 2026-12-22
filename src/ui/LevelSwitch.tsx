// The level (ONE_FRAME_PLAN.md U6): three segments in the top bar, *Guided · Quick build · Workshop*, at every level;
// on a window too narrow for them, one button with the three in a menu (the editor review, 20 November). Hidden when a
// class locks the level.
import { useEffect, useRef, useState } from 'react';
import { useStore, useT } from '../store/store';
import { levels, MODE_HELP, MODE_NAME, setMode } from '../easy/mode';
import { Icon } from './icons';

/** Windows at least this wide show the three segments. */
export const LEVEL_SEGMENTS_MIN = 1300;

function useWide(px: number): boolean {
  const q = `(min-width: ${px}px)`;
  const [wide, setWide] = useState(() => typeof matchMedia === 'undefined' || matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return wide;
}

export function LevelSwitch() {
  const t = useT();
  const prefs = useStore((s) => s.viewPrefs);
  const mode = prefs.mode ?? 'workshop';
  const wide = useWide(LEVEL_SEGMENTS_MIN);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  // one level offered (easy/offered.ts OFFERED_LEVELS): nothing to switch
  if (prefs.modeLocked || levels(prefs).length < 2) return null;
  if (wide)
    return (
      <div className="seg mode-seg level-seg" role="radiogroup" aria-label={t('mode.label')} data-testid="mode-toggle" data-kind="segments">
        {levels(prefs).map((m) => (
          <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} title={t(MODE_HELP[m])} onClick={() => mode !== m && setMode(m)} data-testid={`mode-${m}`}>
            {t(MODE_NAME[m])}
          </button>
        ))}
      </div>
    );
  return (
    <div className="level-wrap" ref={ref}>
      <button className="level-btn" aria-haspopup="menu" aria-expanded={open} title={t('mode.label')} onClick={() => setOpen((v) => !v)} data-testid="mode-toggle" data-kind="menu">
        {t(MODE_NAME[mode])}
        <Icon name="chevDown" size={16} />
      </button>
      {/* kept in the page while closed, so the level chosen can be read (aria-checked) */}
      <div className="menu level-menu" role="menu" aria-label={t('mode.label')} hidden={!open}>
        {levels(prefs).map((m) => (
          <button
            key={m}
            role="menuitemradio"
            aria-checked={mode === m}
            onClick={() => {
              setOpen(false);
              setMode(m);
            }}
            data-testid={`mode-${m}`}
          >
            <span className="tick" aria-hidden>
              {mode === m && <Icon name="check" size={16} />}
            </span>
            <span className="cap">
              <strong>{t(MODE_NAME[m])}</strong>
              {/* the help without its level's name before it (*Guided: pick a thing…*) */}
              <small>{t(MODE_HELP[m]).replace(/^[^:]+:\s*/, '')}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
