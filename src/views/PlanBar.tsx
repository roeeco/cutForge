// The 2D views' one bar: what to see first (which view, zoom, what is drawn), then what the sheets take and what can be
// done about it (`YieldBar`). Every control in it is the same height; hairlines part its groups.
import type { ReactNode } from 'react';
import { uiDir, useStore, useT } from '../store/store';
import { hasPrints } from '../model/prints';
import { Icon } from '../ui/icons';
import { SheetButton } from '../ui/SheetSize';

/**
 * `top` stands on a line of its own over the tools, `lead` before them, `more` after them; `foot` is the bar's last line.
 * `zoomMore`: beside the zoom buttons. `dims`: offer the sizes on the pieces; `sheet`: the sheets' size.
 * (The ruler is on the rail.)
 */
export function PlanBar(props: { zoom: (k: number) => void; fit: () => void; dims?: boolean; sheet?: boolean; top?: ReactNode; lead?: ReactNode; zoomMore?: ReactNode; toggles?: ReactNode; more?: ReactNode; foot?: ReactNode }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const dims = useStore((s) => !!s.viewPrefs.planDims);
  const printsOn = useStore((s) => s.viewPrefs.printsPlan !== false);
  const set = useStore.getState().setPrefs;
  return (
    <div className="plan-dock" dir={uiDir()}>
      <div className="plan-bar" role="toolbar" aria-label={t('plan.bar')} data-testid="plan-bar">
        {props.top}
        <div className="bar-row">
          {props.lead && <div className="bar-group">{props.lead}</div>}
          <div className="bar-group">
            <button className="bar-icon" onClick={() => props.zoom(1.25)} aria-label={t('view.zoomOut')} title={t('view.zoomOut')}>
              <Icon name="minus" size={16} />
            </button>
            <button className="bar-icon" onClick={() => props.zoom(0.8)} aria-label={t('view.zoomIn')} title={t('view.zoomIn')}>
              <Icon name="plus" size={16} />
            </button>
            <button className="bar-icon" onClick={props.fit} aria-label={t('view.fit')} title={t('view.fit')} data-testid="fit-view">
              <Icon name="fit" size={16} />
            </button>
            {props.zoomMore}
          </div>
          {(props.dims || props.sheet || props.toggles || hasPrints(d)) && (
            <div className="bar-group">
              {/* milestone 89: blank sizes and glue areas on the pieces */}
              {props.dims && (
                <button className={dims ? 'on' : ''} aria-pressed={dims} onClick={() => set({ planDims: !dims })} data-testid="plan-dims">
                  {t('ann.dims')}
                </button>
              )}
              {props.sheet && <SheetButton />}
              {/* cut and print: the printed pictures, see-through, on or off */}
              {hasPrints(d) && (
                <button className={printsOn ? 'on' : ''} aria-pressed={printsOn} onClick={() => set({ printsPlan: printsOn ? false : undefined })} data-testid="plan-prints-toggle">
                  {t('print.show')}
                </button>
              )}
              {props.toggles}
            </div>
          )}
          {props.more && <div className="bar-group">{props.more}</div>}
        </div>
        {props.foot}
      </div>
    </div>
  );
}
