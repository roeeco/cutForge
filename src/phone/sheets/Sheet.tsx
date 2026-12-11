// The phone's bottom sheet (PHONE_SENTENCE_PLAN.md §2.3, milestone PS1): a handle, a title, a body and *Done*. It
// closes when dragged down, when the dimmed stage above it is tapped, with Esc, and with the phone's Back button:
// opening it adds a history entry, so Back closes the sheet and not the page. Focus stays inside while it is open,
// and goes back to what opened it.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../ui/icons';
import { useT } from '../../store/store';

/** Sheets open now, innermost last (a sheet's Back closes only the top one). */
const open: string[] = [];
/** Back steps the sheets took themselves (closing by Done): the next popstate of each is not the Back button. */
let ownBacks = 0;

export function Sheet(props: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; tall?: boolean; testId: string }) {
  const t = useT();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; at: number } | null>(null);
  const close = useRef(props.onClose);
  close.current = props.onClose;
  // closed by Done, a tap above or a drag: the history entry it added goes too (Back closed it already otherwise)
  const byBack = useRef(false);

  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    open.push(id);
    // (React's development mode mounts twice: one entry, not two)
    if (history.state?.phoneSheet !== id) history.pushState({ ...(history.state ?? {}), phoneSheet: id }, '');
    const onPop = () => {
      if (ownBacks > 0) return;
      if (open[open.length - 1] !== id) return;
      byBack.current = true;
      close.current();
    };
    window.addEventListener('popstate', onPop);
    // focus the sheet itself (not its first button, which a screen reader would read before the title)
    requestAnimationFrame(() => box.current?.focus());
    return () => {
      window.removeEventListener('popstate', onPop);
      const i = open.indexOf(id);
      if (i >= 0) open.splice(i, 1);
      was?.focus?.();
      // after a moment: development mode's second mount keeps the entry
      setTimeout(() => {
        if (byBack.current || open.includes(id) || history.state?.phoneSheet !== id) return;
        ownBacks++;
        const done = () => {
          ownBacks = Math.max(0, ownBacks - 1);
          window.removeEventListener('popstate', done);
        };
        window.addEventListener('popstate', done);
        history.back();
      }, 0);
    };
  }, [id]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      props.onClose();
      return;
    }
    if (e.key !== 'Tab' || !box.current) return;
    // focus kept inside the sheet
    const f = [...box.current.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled'));
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) (e.preventDefault(), last.focus());
    else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
  };

  // dragged down by its handle or title: it follows the finger, and closes past a quarter of its height or on a flick
  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    start.current = { y: e.clientY, at: performance.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    if (!start.current) return;
    setDrag(Math.max(0, e.clientY - start.current.y));
  };
  const up = (e: React.PointerEvent) => {
    if (!start.current) return;
    const dy = e.clientY - start.current.y, dt = performance.now() - start.current.at;
    start.current = null;
    setDrag(null);
    const h = box.current?.offsetHeight ?? 400;
    if (dy > h / 4 || (dy > 40 && dy / dt > 0.6)) props.onClose();
  };

  return (
    <>
      <div className="ph-backdrop" onClick={props.onClose} aria-hidden data-testid={`${props.testId}-backdrop`} />
      <div
        ref={box}
        className={`ph-sheet${props.tall ? ' tall' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        onKeyDown={onKey}
        style={drag !== null ? { transform: `translateY(${drag}px)`, transition: 'none' } : undefined}
        data-testid={props.testId}
      >
        <div className="ph-sheet-grip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className="ph-grab" aria-hidden />
          <header>
            <h4 id={`${id}-title`}>{props.title}</h4>
            <button type="button" className="ph-close" aria-label={t('ph.close')} onClick={props.onClose} data-testid={`${props.testId}-close`}>
              <Icon name="close" />
            </button>
          </header>
        </div>
        <div className="ph-sheet-body">{props.children}</div>
        <footer>
          {props.footer}
          <button type="button" className="ph-btn primary" onClick={props.onClose} data-testid={`${props.testId}-done`}>
            {t('ph.done')}
          </button>
        </footer>
      </div>
    </>
  );
}
