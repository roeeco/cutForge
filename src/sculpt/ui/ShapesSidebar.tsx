// Build-from-shapes left shapes sidebar: compact icon-only primitive tiles in a
// monochrome accent colour (Solid mode) or hole look (Hole mode), with a
// fixed-position hover/focus tooltip showing each shape's name and placement colour.
import { useEffect, useState } from 'react';
import { selectedShapeIds, useStore, useT } from '../../store/store';
import { Icon } from '../../ui/icons';
import { onKernel } from '../kernel';
import { PRIMITIVES, freeSpot, parentOf, standTop, type Primitive } from '../ops';
import { shapeColor } from './colors';
import { placePrimitive } from './SculptView3D';
import { stageCamera } from './SketchCard';
import { shapeTile } from './tiles';

/** Single accent colour shared by all primitive tiles while placing solids (matches --accent). */
export const SOLID_TILE_COLOR = '#15706b';
/** Neutral grey base used for primitive tiles while placing holes. */
export const HOLE_TILE_COLOR = '#9aa3ad';

/** Tile thumbnail colour in the sidebar: monochrome accent for solid mode, hole grey for hole mode. */
export const sidebarTileColor = (nextHole: boolean): string =>
  nextHole ? HOLE_TILE_COLOR : SOLID_TILE_COLOR;

/** Hover tooltip preview/swatch colour: each shape's placement palette colour for solid mode, hole grey for hole mode. */
export const hoverPreviewColor = (index: number, nextHole: boolean): string =>
  nextHole ? HOLE_TILE_COLOR : shapeColor(index);

const st = () => useStore.getState();

/**
 * A tile clicked: its shape is placed near the middle of the view, on a free spot; or, while one shape is selected that
 * another can stand on, in the middle of its top, standing on it (ONE_FRAME_PLAN.md U5).
 */
function clickTile(k: Primitive) {
  const s = st();
  s.setSculpt({ next: k });
  const sc = s.design.sculpt ?? { shapes: {}, order: [] };
  const sel = selectedShapeIds(s.selection);
  const under = sel.length === 1 && !s.sculpt.focus && !s.sculpt.work && parentOf(sc, sel[0]) === null ? sc.shapes[sel[0]] : undefined;
  const top = under ? standTop(under) : null;
  if (top) return placePrimitive(k, top, sel[0]);
  const [tx, , tz] = stageCamera.target;
  const spot = freeSpot(sc, 40, 40, { x: tx, z: tz }, s.viewPrefs.gridStep > 0 ? s.viewPrefs.gridStep : 1);
  placePrimitive(k, [spot.x, 0, spot.z]);
}

/** Pointer down on a tile: up within 4 px is a click; further is a drag onto the stage. */
function tileDown(e: React.PointerEvent, k: Primitive) {
  if (e.button !== 0) return;
  e.preventDefault();
  const x0 = e.clientX, y0 = e.clientY;
  st().setSculpt({ next: k });
  const done = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
  };
  const move = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - x0, ev.clientY - y0) <= 4) return;
    done();
    st().setSculpt({ dragKind: k });
  };
  const up = () => {
    done();
    clickTile(k);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

type HoverState = { kind: Primitive; idx: number; top: number; left?: number; right?: number };

export function ShapesSidebar() {
  const t = useT();
  const stage = useStore((s) => s.sculpt.stage);
  const view = useStore((s) => s.view);
  const tool = useStore((s) => s.tool);
  const next = useStore((s) => s.sculpt.next);
  const nextHole = useStore((s) => s.sculpt.nextHole);
  const dragKind = useStore((s) => s.sculpt.dragKind);
  const [, bump] = useState(0);
  const [hover, setHover] = useState<HoverState | null>(null);

  useEffect(() => onKernel(() => bump((n) => n + 1)), []);
  useEffect(() => {
    if (dragKind) setHover(null);
  }, [dragKind]);
  useEffect(() => {
    if (stage !== 'shape' || view !== '3d') setHover(null);
  }, [stage, view]);

  if (stage !== 'shape' || view !== '3d') return null;

  const openHover = (kind: Primitive, idx: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const rtl = document.documentElement.dir === 'rtl';
    const top = Math.min(Math.max(12, r.top + r.height / 2), window.innerHeight - 44);
    if (rtl) {
      setHover({ kind, idx, top, right: window.innerWidth - r.left + 10 });
    } else {
      setHover({ kind, idx, top, left: r.right + 10 });
    }
  };

  const tileColor = sidebarTileColor(nextHole);
  const tipColor = hover ? hoverPreviewColor(hover.idx, nextHole) : null;
  const tipSrc = hover && tipColor ? shapeTile(hover.kind, tipColor) : null;

  return (
    <>
      <aside
        className={`card shapes-sidebar${nextHole ? ' hole-mode' : ''}${tool === 'shapes' ? ' active' : ''}`}
        aria-label={t('sculpt.shapesCard')}
        data-testid="shapes-card"
        data-hole={nextHole ? 'true' : 'false'}
        onScroll={() => setHover(null)}
      >
        <div className="shapes-mode-switch" role="group" aria-label={t('sculpt.tool.hole')}>
          <button
            type="button"
            className={!nextHole ? 'on' : ''}
            aria-pressed={!nextHole}
            aria-label={t('sculpt.solid')}
            title={t('sculpt.solidHelp')}
            onClick={() => st().setSculpt({ nextHole: false })}
            data-testid="next-solid"
          >
            <span className="sh-swatch mini solid-accent" aria-hidden />
          </button>
          <button
            type="button"
            className={nextHole ? 'on' : ''}
            aria-pressed={nextHole}
            aria-label={t('sculpt.hole')}
            title={t('sculpt.holeHelp')}
            onClick={() => st().setSculpt({ nextHole: true })}
            data-testid="next-hole"
          >
            <span className="sh-swatch mini hole" aria-hidden />
          </button>
        </div>

        <div className="shapes-sidebar-grid" role="group" aria-label={t('sculpt.shapesCard')}>
          {PRIMITIVES.map((k, i) => {
            const src = shapeTile(k, tileColor);
            const active = next === k && tool === 'shapes';
            return (
              <button
                key={k}
                type="button"
                aria-pressed={active}
                aria-label={t(`sculpt.kind.${k}`)}
                className={`shape-tile${active ? ' on' : ''}${nextHole ? ' hole' : ''}`}
                onPointerDown={(e) => {
                  setHover(null);
                  tileDown(e, k);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    clickTile(k);
                  }
                }}
                onPointerEnter={(e) => openHover(k, i, e.currentTarget)}
                onPointerLeave={() => setHover(null)}
                onFocus={(e) => openHover(k, i, e.currentTarget)}
                onBlur={() => setHover(null)}
                data-testid={`shape-tile-${k}`}
              >
                {src ? <img src={src} alt="" draggable={false} /> : <Icon name="box" />}
              </button>
            );
          })}
        </div>
      </aside>

      {hover && tipColor && (
        <div
          className="shape-sidebar-tip card"
          role="tooltip"
          data-testid="shape-tile-tooltip"
          style={{
            top: hover.top,
            ...(hover.left !== undefined ? { left: hover.left } : { right: hover.right }),
          }}
        >
          {tipSrc && <img className="tip-thumb" src={tipSrc} alt="" />}
          <div className="tip-meta">
            <div className="tip-head">
              <span
                className={nextHole ? 'sh-swatch small hole' : 'sh-swatch small'}
                style={nextHole ? undefined : { background: tipColor }}
                data-testid="shape-tip-swatch"
                aria-hidden
              />
              <strong data-testid="shape-tip-name">{t(`sculpt.kind.${hover.kind}`)}</strong>
            </div>
            <span className="tip-mode">{t(nextHole ? 'sculpt.hole' : 'sculpt.solid')}</span>
          </div>
        </div>
      )}
    </>
  );
}
