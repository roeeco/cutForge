// The empty workbench (ONE_FRAME_PLAN.md U5): one labelled first action on the stage, *Add your first shape*, which
// opens the shape tiles (the Shapes tool and its card), as *Draw your first board* starts an empty board stage. The
// card stands in the middle of the stage's free strip while the Select tool is in use and there is no shape yet.
// Under it, the starters (SHAPES_STUDIO_PLAN.md S3): ready forms, each a group of ordinary shapes to change or take apart.
import { useLayoutEffect, useRef, useState } from 'react';
import { shapeSel, uiDir, useStore, useT } from '../../store/store';
import { Icon } from '../../ui/icons';
import { materialName } from '../../ui/materialName';
import { freeMiddle } from '../../views/FirstBoard';
import type { Design } from '../../model/types';
import type { MsgKey } from '../../i18n';
import { addStarter, STARTERS, type StarterId } from '../starters';
import { isShapesMissionId } from '../missionDefs';
import { ShapesMissionPicker, switchToShapesMission } from './ShapesMissionCard';

/** A starter pressed: its group on the stage, selected and in view. */
export function placeStarter(id: StarterId, name: string) {
  const s = useStore.getState();
  let g: string | null = null;
  s.apply((d) => void (g = addStarter(d as Design, id, name)));
  if (s.view !== '3d') s.setView('3d');
  s.setTool('select');
  if (g) s.select(shapeSel([g]));
  s.frameAll();
}

/** Each starter's small line drawing (24 × 24). */
const ART: Record<StarterId, string> = {
  house: 'M5 11 12 5l7 6M6.5 10v9h11v-9M10.5 19v-5h3v5',
  rocket: 'M12 3c2.5 2 3.5 5 3.5 8v7h-7v-7c0-3 1-6 3.5-8ZM8.5 15 6 18v2h2.5M15.5 15l2.5 3v2h-2.5',
  cup: 'M6 6h12l-1.5 13h-9ZM6.4 9.5h11.2',
  lamp: 'M8 4h8l3 7H5ZM12 11v8M8 20h8',
  dog: 'M4 10h11v5H4ZM5 15v4M13 15v4M15 11a3 3 0 1 0 0-.1',
  tree: 'M12 3 7 10h3l-4 6h12l-4-6h3ZM12 16v4',
};
function StarterArt({ id }: { id: StarterId }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d={ART[id]} />
    </svg>
  );
}

/** *Add your first shape*: the Shapes tool, its tiles on the card. */
export function addFirstShape() {
  const s = useStore.getState();
  if (s.view !== '3d') s.setView('3d');
  s.setTool('shapes');
}

export function FirstShapeCard() {
  const t = useT();
  const material = useStore((s) => s.design.material);
  const inMission = useStore((s) => isShapesMissionId(s.design.mission?.id));
  const [missionsOpen, setMissionsOpen] = useState(false);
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
    const observeFlanks = () => {
      const dock = document.querySelector('.card-dock');
      const sidebar = document.querySelector('.shapes-sidebar');
      if (dock) ro?.observe(dock);
      if (sidebar) ro?.observe(sidebar);
    };
    observeFlanks();
    const main = stage.closest('.main');
    const mo = typeof MutationObserver === 'undefined' || !main ? null : new MutationObserver(() => {
      observeFlanks();
      place();
    });
    if (main && mo) mo.observe(main, { childList: true });
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', place);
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
      {!inMission && (
        <>
          <div className="fb-or">{t('starter.or')}</div>
          <div className="starters" data-testid="starters">
            {STARTERS.map((id) => (
              <button key={id} className="starter" title={t('starter.help')} onClick={() => placeStarter(id, t(`starter.${id}` as MsgKey))} data-testid={`starter-${id}`}>
                <StarterArt id={id} />
                <span>{t(`starter.${id}` as MsgKey)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {!inMission && (
        <div className="fb-missions">
          <button
            type="button"
            className="link"
            onClick={() => setMissionsOpen((v) => !v)}
            aria-expanded={missionsOpen}
            data-testid="open-shapes-mission-switcher"
          >
            <Icon name="ruler" size={14} /> {t('sm.tryMission')}
          </button>
          {missionsOpen && (
            <ShapesMissionPicker
              compact
              onPick={(id) => {
                setMissionsOpen(false);
                void switchToShapesMission(id);
              }}
            />
          )}
        </div>
      )}
      <button className="link fb-mat" onClick={() => useStore.getState().set({ drawerOpen: true })} title={t('drawer.open')} data-testid="first-shape-material">
        {t('first.in', { material: materialName(t, material) })}
      </button>
    </div>
  );
}
