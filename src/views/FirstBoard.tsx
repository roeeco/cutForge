// The empty Workshop stage (the Workshop brief, 5 December 2026: "a student starting with an empty grid should be
// able to draw a board … without a tour or a shortcut"). While the Select tool is in use, a card on the stage offers
// *Draw your first board* (the Board tool, drawing a flat rectangle) with its one instruction, and *Enter exact size*
// (Width and Depth, a preview on the grid, *Add board*). While the Board tool draws the first board, the instruction
// stays at the bottom of the stage with the typed size beside it. Both make the board as the Board tool does: one undo
// step, selected, the Select tool back.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Design } from '../model/types';
import type { Mode } from '../easy/features';
import { isSculpture } from '../sculpt/ops';
import { uiDir, useStore, useT } from '../store/store';
import { NumField } from '../ui/NumField';
import { Icon } from '../ui/icons';
import { materialName } from '../ui/materialName';
import { confirmPanelGhost } from './panelTool';

export type FirstBoardStage = 'idle' | 'drawing' | 'typing';

/** The size *Enter exact size* first offers (mm); after that, the last one typed. */
export const FIRST_BOARD: { w: number; h: number } = { w: 150, h: 100 };
let lastTyped: { w: number; h: number } = FIRST_BOARD;
// the typed size closed without a board (*Cancel*, Esc, the Select tool): the card's *Enter exact size* takes the
// focus back
let refocusExact = false;

/**
 * What the empty Workshop stage shows of its own: its card while the Select tool is in use, the Board tool's one
 * instruction while it draws a flat board, the typed size while that is open; null otherwise (the tool's hint, as
 * before). Not in Quick build or Guided, not on a sculpture (its shapes come before any board), not in the tour.
 */
export function firstBoardStage(s: { design: Pick<Design, 'order' | 'kind'>; mode: Mode; tool: string; pose: 'flat' | 'standing'; exact: boolean; tour: boolean }): FirstBoardStage | null {
  // Quick build too, since every way in shows one first action (ONE_FRAME_PLAN.md U11); Guided builds its own
  if (s.mode === 'guided' || s.design.order.length > 0 || isSculpture(s.design) || s.tour) return null;
  if (s.exact) return 'typing';
  if (s.tool === 'select') return 'idle';
  if (s.tool === 'panel' && s.pose === 'flat') return 'drawing';
  return null;
}

export function useFirstBoardStage(): FirstBoardStage | null {
  return useStore((s) => firstBoardStage({ design: s.design, mode: s.viewPrefs.mode ?? 'workshop', tool: s.tool, pose: s.panelPose, exact: !!s.exactBoard, tour: !!s.tour }));
}

/** *Enter exact size*: the typed size's form, with the last size typed (its ghost on the grid's origin). */
export function openExactBoard() {
  useStore.getState().setExactBoard(lastTyped);
}

/** *Add board*: the typed size's ghost made as the Board tool makes a drawn one. */
export function addExactBoard(): string | null {
  const st = useStore.getState();
  if (!st.exactBoard) return null;
  lastTyped = st.exactBoard;
  return confirmPanelGhost();
}

/**
 * The middle of the stage's free strip across (px from the stage's left), between the tool rail and the card on
 * either side (Hebrew puts them the other way round); null before the stage is laid out.
 */
export function freeMiddle(stage: HTMLElement): number | null {
  const c = stage.getBoundingClientRect();
  if (!c.width) return null;
  let left = 0, right = c.width;
  for (const el of document.querySelectorAll('.rail, .rail-fly, .card-dock .card, .stage-corner')) {
    const b = el.getBoundingClientRect();
    if (!b.width || b.bottom < c.top || b.top > c.bottom) continue;
    if ((b.left + b.right) / 2 - c.left < c.width / 2) left = Math.max(left, b.right - c.left);
    else right = Math.min(right, b.left - c.left);
  }
  return right - left > 240 ? (left + right) / 2 : c.width / 2;
}

/** The card on the empty stage (the Select tool): *Draw your first board*, its instruction, *Enter exact size*. */
export function FirstBoardCard() {
  const t = useT();
  const material = useStore((s) => s.design.material);
  const ref = useRef<HTMLDivElement>(null);
  const exact = useRef<HTMLButtonElement>(null);
  const [x, setX] = useState<number | null>(null);
  useLayoutEffect(() => {
    const stage = ref.current?.parentElement;
    if (!stage) return;
    const place = () => setX(freeMiddle(stage));
    place();
    // the card at the side settles after the welcome screen: place it again once things have their size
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
  useEffect(() => {
    if (refocusExact) exact.current?.focus();
    refocusExact = false;
  }, []);
  return (
    <div ref={ref} className="first-board" dir={uiDir()} style={x === null ? undefined : { left: x }} role="group" aria-label={t('first.draw')} data-testid="first-board">
      <span className="fb-art" aria-hidden>
        <Icon name="panel" size={30} />
      </span>
      <button className="primary fb-draw" onClick={() => useStore.getState().drawFirstBoard()} data-testid="first-board-draw">
        {t('first.draw')}
      </button>
      <p className="fb-line">{t('first.drag')}</p>
      <span className="fb-or" aria-hidden>
        {t('first.or')}
      </span>
      <button ref={exact} className="fb-exact" onClick={openExactBoard} data-testid="first-board-exact">
        <Icon name="ruler" size={16} /> {t('first.exact')}
      </button>
      <button className="link fb-mat" onClick={() => useStore.getState().set({ drawerOpen: true })} title={t('drawer.open')} data-testid="first-board-material">
        {t('first.in', { material: materialName(t, material) })}
      </button>
    </div>
  );
}

/**
 * The bottom of the empty stage while the Board tool draws the first board: its one instruction and *Enter exact
 * size*; or, while that is open, Width and Depth with *Add board* and *Cancel* (Enter outside a field adds it, Esc
 * cancels; Enter in Depth adds it too).
 */
export function FirstBoardBar({ stage }: { stage: 'drawing' | 'typing' }) {
  const t = useT();
  const size = useStore((s) => s.exactBoard);
  const mm = t('unit.mm');
  useEffect(() => {
    if (stage !== 'typing') return;
    (document.querySelector('[data-testid="first-w"]') as HTMLInputElement | null)?.focus();
    const key = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        addExactBoard();
      }
      // Esc: the app's keys go back to the Select tool, which closes it
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      const s = useStore.getState();
      if (s.tool === 'select' && s.view === '3d' && !s.design.order.length) refocusExact = true;
    };
  }, [stage]);
  if (stage === 'drawing' || !size)
    return (
      <div className="first-bar" dir={uiDir()} data-testid="first-board-bar" data-stage="drawing">
        <span className="fb-line">{t('first.drag')}</span>
        <button className="fb-exact" onClick={openExactBoard} data-testid="first-board-exact">
          <Icon name="ruler" size={16} /> {t('first.exact')}
        </button>
      </div>
    );
  const change = (k: 'w' | 'h') => (v: number) => {
    const cur = useStore.getState().exactBoard;
    if (cur) useStore.getState().setExactBoard({ ...cur, [k]: v });
  };
  const cancel = () => useStore.getState().setTool('select');
  return (
    <div className="first-bar typing" dir={uiDir()} role="group" aria-label={t('first.sizeTitle')} data-testid="first-board-bar" data-stage="typing">
      <strong className="fb-title">{t('first.sizeTitle')}</strong>
      <div className="fb-fields">
        <NumField
          label={t('insp.width')}
          value={size.w}
          unit={mm}
          min={5}
          onCommit={change('w')}
          onEnter={() => (document.querySelector('[data-testid="first-h"]') as HTMLInputElement | null)?.focus()}
          testId="first-w"
        />
        <NumField label={t('insp.depth')} value={size.h} unit={mm} min={5} onCommit={change('h')} onEnter={() => void addExactBoard()} testId="first-h" />
      </div>
      <p className="fb-note">{t('first.sizeLine')}</p>
      <div className="fb-actions">
        <button className="primary" onClick={() => void addExactBoard()} data-testid="first-board-add">
          <Icon name="check" size={16} /> {t('first.add')}
        </button>
        <button onClick={cancel} data-testid="first-board-cancel">
          {t('first.cancel')}
        </button>
      </div>
    </div>
  );
}
