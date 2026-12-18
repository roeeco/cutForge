// The add bar (milestone 105; ONE_FRAME_PLAN.md U6 at every level): large buttons, each an icon over a word, bottom
// centre. Guided's steps fill it with their own; Quick build and Workshop with the step's tools (StepAddBar).
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import { computeAddBarLayout } from './dockLayout';

export function AddBar({ children, testId = 'g-addbar', className }: { children?: ReactNode; testId?: string; className?: string }) {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ maxWidth: number; shiftX: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const main = el.closest('.main') as HTMLElement | null;
    if (!main) return;

    const measure = () => {
      const m = main.getBoundingClientRect();
      if (m.width <= 0) return;
      const rtl = getComputedStyle(main).direction === 'rtl' || document.documentElement.dir === 'rtl';
      const corner = main.querySelector('.stage-corner') as HTMLElement | null;
      const dock = main.querySelector('.view-dock') as HTMLElement | null;
      const sidebar = main.querySelector('.shapes-sidebar') as HTMLElement | null;

      let startOcc = 0;
      if (corner && corner.offsetParent !== null) {
        const cr = corner.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          startOcc = rtl ? Math.max(0, m.right - cr.left) : Math.max(0, cr.right - m.left);
        }
      }
      const br = el.getBoundingClientRect();
      if (sidebar && sidebar.offsetParent !== null) {
        const sr = sidebar.getBoundingClientRect();
        if (sr.width > 0 && sr.height > 0 && sr.bottom > m.bottom - (br.height || 64) - 24) {
          const sOcc = rtl ? Math.max(0, m.right - sr.left) : Math.max(0, sr.right - m.left);
          startOcc = Math.max(startOcc, sOcc);
        }
      }
      let endOcc = 0;
      if (dock && dock.offsetParent !== null) {
        const dr = dock.getBoundingClientRect();
        if (dr.width > 0 && dr.height > 0) {
          endOcc = rtl ? Math.max(0, dr.right - m.left) : Math.max(0, m.right - dr.left);
        }
      }

      const layout = computeAddBarLayout({
        stageW: m.width,
        barW: br.width || 300,
        barH: br.height || 64,
        startOcc,
        endOcc,
        rtl,
      });
      main.style.setProperty('--addbar-h', `${Math.ceil(br.height || 64)}px`);
      setBox((prev) =>
        prev && prev.maxWidth === layout.maxWidth && prev.shiftX === layout.shiftX ? prev : { maxWidth: layout.maxWidth, shiftX: layout.shiftX },
      );
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    ro.observe(el);
    const corner = main.querySelector('.stage-corner');
    const dock = main.querySelector('.view-dock');
    if (corner) ro.observe(corner);
    if (dock) ro.observe(dock);
    const mo = new MutationObserver(measure);
    mo.observe(main, { childList: true, subtree: true });
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', measure);
      main.style.removeProperty('--addbar-h');
    };
  }, [lang, children]);

  if (!children) return null;
  const style = box
    ? ({ maxWidth: `${box.maxWidth}px`, '--addbar-shift': `${box.shiftX}px` } as CSSProperties)
    : undefined;

  return (
    <div ref={ref} style={style} className={className ? `g-addbar card ${className}` : 'g-addbar card'} role="toolbar" aria-label={t('g.addbar')} data-testid={testId}>
      {children}
    </div>
  );
}
