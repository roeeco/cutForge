// The flat pieces beside the model (ONE_FRAME_PLAN.md U9): a small read-only drawing of every piece, flat, in the 3D
// stage's corner at every level. It is the reverse of the Net view's folded preview. It shares the store's selection:
// the selected board's piece is lit, and a piece pressed in the tile selects its board and frames it on the stage.
// *Expand* goes to the Cut step. Under 1200 px wide it is a button that swaps it with the model. A view setting turns
// it off (`viewPrefs.netTile`). It is an SVG drawn again only when the design or the selection changes, never per frame.
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { pieceCopies, type PieceCopy } from '../model/pack';
import { pieceRoot } from '../model/pieces';
import { contourPathD } from '../export/svg';
import { applyX, invertPoint } from '../geom/vec';
import type { Design } from '../model/types';
import type { Vec2 } from '../geom/types';
import { boardSel, boxSelected, selectedPanelIds, uiDir, useStore, useT } from '../store/store';
import { boxBoards } from '../easy/wholeBox';
import { shown, useFeature } from '../easy/features';
import { goStep } from '../ui/steps';
import { boardTintCss } from './palette';
import { useWide } from './useWide';
import { Icon } from '../ui/icons';

/** Gap between pieces in the tile (mm). */
const GAP = 8;

export type TilePiece = { copy: PieceCopy; ox: number; oy: number };
export type TileLayout = { pieces: TilePiece[]; W: number; H: number };

/** The pieces in rows no wider than `rowW` (a shelf, tallest first). */
function shelf(copies: PieceCopy[], rowW: number): TileLayout {
  const order = [...copies].sort((a, b) => b.h - a.h);
  const pieces: TilePiece[] = [];
  let x = 0, y = 0, rowH = 0, W = 0;
  for (const c of order) {
    if (x > 0 && x + c.w > rowW) {
      y += rowH + GAP;
      x = 0;
      rowH = 0;
    }
    pieces.push({ copy: c, ox: x, oy: y });
    x += c.w + GAP;
    rowH = Math.max(rowH, c.h);
    W = Math.max(W, x - GAP);
  }
  return { pieces, W, H: y + rowH };
}

/**
 * Every piece once, flat, in rows: the row width that lets the pieces be drawn largest in a tile of this shape
 * (`aspect`: its width over its height), so a box of five boards is neither one long strip nor one tall column.
 * Copies of a piece are drawn once.
 */
export function tileLayout(d: Design, aspect = 1.7): TileLayout | null {
  const copies = pieceCopies(d).filter((c) => c.copy === 0);
  if (!copies.length) return null;
  const widths = copies.map((c) => c.w).sort((a, b) => b - a);
  // the candidate row widths: the widest piece, and every run of the widest ones side by side
  const tries = new Set<number>();
  let run = -GAP;
  for (const w of widths) tries.add(Math.max(widths[0], (run += w + GAP)));
  let best: TileLayout | null = null, bestK = 0;
  for (const rowW of tries) {
    const l = shelf(copies, rowW + 0.01);
    const k = Math.min(aspect / l.W, 1 / l.H);
    if (k > bestK) (best = l), (bestK = k);
  }
  return best;
}

/** The board of a piece under a point of the tile (in the tile's mm); the piece's own key when none is. */
export function boardAt(d: Design, p: TilePiece, at: Vec2): string {
  const c = p.copy;
  const q = { x: at.x - p.ox + c.origin.x, y: c.h - (at.y - p.oy) + c.origin.y };
  for (const n of c.panels) {
    const l = invertPoint(n.xf, q);
    const pp = d.panels[n.panelId];
    if (pp && l.x >= -0.5 && l.y >= -0.5 && l.x <= pp.w + 0.5 && l.y <= pp.h + 0.5) return n.panelId;
  }
  return pieceRoot(c.pieceKey);
}

/** A board's own rectangle in a net of several boards, in the tile's mm (an SVG points list). */
function boardQuad(d: Design, p: TilePiece, panelId: string): string | null {
  const n = p.copy.panels.find((x) => x.panelId === panelId);
  const pp = d.panels[panelId];
  if (!n || !pp) return null;
  const c = p.copy;
  return [
    { x: 0, y: 0 },
    { x: pp.w, y: 0 },
    { x: pp.w, y: pp.h },
    { x: 0, y: pp.h },
  ]
    .map((v) => applyX(n.xf, v))
    .map((v) => `${(p.ox + v.x - c.origin.x).toFixed(2)},${(p.oy + c.h - (v.y - c.origin.y)).toFixed(2)}`)
    .join(' ');
}

/** Whether the stage shows the tile now: the feature, the view setting, a design with pieces, not in the tour. */
export function useNetTile(): boolean {
  const f = shown(useFeature('net.tile'));
  const on = useStore((s) => s.viewPrefs.netTile !== false);
  const tour = useStore((s) => !!s.tour);
  const any = useStore((s) => s.design.order.length > 0);
  // Workshop's parts list shares the corner: the tile steps aside while the list is open
  const parts = shown(useFeature('parts.nav'));
  const partsOpen = useStore((s) => !!s.viewPrefs.partsOpen);
  return f && on && !tour && any && !(parts && partsOpen);
}

export function NetTile() {
  const t = useT();
  const d = useDeferredValue(useStore((s) => s.design));
  const sel = useStore((s) => s.selection);
  const wide = useWide(1200);
  // above Workshop's *Parts* button, which has the corner's foot
  const parts = shown(useFeature('parts.nav'));
  const [swap, setSwap] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const layout = useMemo(() => tileLayout(d, swap ? 2 : 1.7), [d, swap]);
  // the whole box selected: all its pieces
  const whole = useStore(boxSelected);
  const selIds = useMemo(() => (whole ? boxBoards(d, whole) : selectedPanelIds(sel)), [sel, whole, d]);
  if (!layout) return null;
  const side = uiDir() === 'rtl' ? 'right' : 'left';
  // narrow: a button that swaps the tile and the model
  if (!wide && !swap)
    return (
      <button className={`net-tile-swap ${side} ${parts ? 'above-parts' : ''}`} onClick={() => setSwap(true)} data-testid="net-tile-show">
        <Icon name="parts" size={16} /> {t('tile.show')}
      </button>
    );
  const m = Math.max(layout.W, layout.H) * 0.04 + 2;
  const vb = `${-m} ${-m} ${layout.W + 2 * m} ${layout.H + 2 * m}`;
  const point = (ev: React.PointerEvent): Vec2 | null => {
    const el = svg.current;
    const ctm = el?.getScreenCTM();
    if (!el || !ctm) return null;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };
  const press = (p: TilePiece) => (ev: React.PointerEvent) => {
    const at = point(ev);
    if (!at) return;
    const id = boardAt(d, p, at);
    const st = useStore.getState();
    if (!st.design.panels[id]) return;
    st.select(boardSel(id));
    // the model turns to it (a view change: no undo step)
    st.showParts([id], '3d');
    if (swap) setSwap(false);
  };
  return (
    <div className={`net-tile ${side} ${swap ? 'swapped' : ''} ${parts ? 'above-parts' : ''}`} dir={uiDir()} role="group" aria-label={t('tile.title')} data-testid="net-tile" data-pieces={layout.pieces.length}>
      <div className="net-tile-head">
        <span className="net-tile-title">{t('tile.title')}</span>
        {swap && (
          <button className="link" onClick={() => setSwap(false)} data-testid="net-tile-back">
            {t('tile.back')}
          </button>
        )}
        <button className="ghost icon-btn" title={t('tile.expand')} aria-label={t('tile.expand')} onClick={() => goStep('cut')} data-testid="net-tile-expand">
          <Icon name="fit" size={14} />
        </button>
      </div>
      <svg ref={svg} viewBox={vb} preserveAspectRatio="xMidYMid meet" data-testid="net-tile-svg">
        {layout.pieces.map((p) => {
          const c = p.copy;
          const lit = c.panels.some((n) => selIds.includes(n.panelId));
          const root = pieceRoot(c.pieceKey);
          const tint = boardTintCss(d, root, Math.max(0, d.order.indexOf(root)));
          return (
            <g key={c.key} className={lit ? 'tile-piece sel' : 'tile-piece'} data-piece={c.pieceKey} data-sel={lit} onPointerDown={press(p)}>
              {c.contours.map((k, i) =>
                k.role === 'outer' ? (
                  <path key={i} d={contourPathD(k.contour, c.h, p.ox, p.oy)} fill={tint} fillRule="evenodd" vectorEffect="non-scaling-stroke" />
                ) : k.role === 'hole' ? (
                  <path key={i} d={contourPathD(k.contour, c.h, p.ox, p.oy)} className="tile-hole" vectorEffect="non-scaling-stroke" />
                ) : k.op === 'score' ? (
                  <path key={i} d={contourPathD(k.contour, c.h, p.ox, p.oy)} className="tile-score" vectorEffect="non-scaling-stroke" />
                ) : null,
              )}
              {/* in a net of several boards, the selected board's own part of it */}
              {lit &&
                c.panels.length > 1 &&
                selIds.map((id) => {
                  const q = boardQuad(d, p, id);
                  return q ? <polygon key={id} points={q} className="tile-board" vectorEffect="non-scaling-stroke" /> : null;
                })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
