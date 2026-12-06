// The empty workbench (ONE_FRAME_PLAN.md U5): one labelled first action on the stage, *Add your first shape*, which
// opens the shape tiles (the Shapes tool and its card), as *Draw your first board* starts an empty board stage. The
// card stands in the middle of the stage's free strip while the Select tool is in use and there is no shape yet.
import { useLayoutEffect, useRef, useState } from 'react';
import { uiDir, useStore, useT } from '../../store/store';
import { Icon } from '../../ui/icons';
import { materialName } from '../../ui/materialName';
import { freeMiddle } from '../../views/FirstBoard';

/** *Add your first shape*: the Shapes tool, its tiles on the card. */
export function addFirstShape() {
  const s = useStore.getState();
  if (s.view !== '3d') s.setView('3d');
  s.setTool('shapes');
}

export function FirstShapeCard() {
  const t = useT();
  const material = useStore((s) => s.design.material);
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState<number | null>(null);
  useLayoutEffect(() => {
    const stage = ref.current?.parentElement;
    if (!stage) return;
    const place = () => setX(freeMiddle(stage));
    place();
    const raf = requestAnimationFrame(place);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    ro?.observe(stage);
    const dock = document.querySelector('.card-dock');
    if (dock) ro?.observe(dock);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, []);
  return (
    <div ref={ref} className="first-board first-shape" dir={uiDir()} style={x === null ? undefined : { left: x }} role="group" aria-label={t('first.shape')} data-testid="first-shape">
      <span className="fb-art" aria-hidden>
        <Icon name="shapes" size={30} />
      </span>
      <button className="primary fb-draw" onClick={addFirstShape} data-testid="first-shape-add">
        {t('first.shape')}
      </button>
      <p className="fb-line">{t('first.shapeLine')}</p>
      <button className="link fb-mat" onClick={() => useStore.getState().set({ drawerOpen: true })} title={t('drawer.open')} data-testid="first-shape-material">
        {t('first.in', { material: materialName(t, material) })}
      </button>
    </div>
  );
}
