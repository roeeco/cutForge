// Stage 1 Contextual Menu (Phase B): opened on short right-click or touch long-press.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Design } from '../../model/types';
import { selectedShapeIds, useStore, useT } from '../../store/store';
import { parentOf, setHole, setLocked } from '../ops';
import {
  canGroup, canUngroup, deleteSelected, duplicateSelected, groupSelected, intersectSelected, lookAtWorkplane,
  selectAllShapes, startPattern, startSplit, toggleAlignFaces, toggleAlignMode, toggleCarry, toggleSculptOrtho, toggleSeeThrough, ungroupSelected,
} from './commands';

export type ContextMenuState = { x: number; y: number } | null;

const EMPTY_IDS: string[] = [];

export function SculptContextMenu({ menu, onClose, onFrame }: {
  menu: ContextMenuState;
  onClose: () => void;
  onFrame: () => void;
}) {
  const t = useT();
  const d = useStore((s) => s.design);
  const sel = useStore((s) => s.selection);
  const stage = useStore((s) => s.sculpt.stage);
  const hiddenIds = useStore((s) => s.sculpt.hiddenIds) ?? EMPTY_IDS;
  const seeThrough = useStore((s) => !!s.viewPrefs.seeThrough);
  const ortho = useStore((s) => !!s.sculpt.ortho);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu) return void setPos(null);
    const el = ref.current;
    const w = el?.offsetWidth ?? 210;
    const h = el?.offsetHeight ?? 260;
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - w - 8));
    const top = Math.max(8, Math.min(menu.y, window.innerHeight - h - 8));
    setPos({ left, top });
  }, [menu?.x, menu?.y]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [menu, onClose]);

  if (!menu || stage !== 'shape' || !d.sculpt) return null;
  const sc = d.sculpt;
  const ids = selectedShapeIds(sel).filter((id) => sc.shapes[id]);
  const st = () => useStore.getState();

  const item = (label: string, action: () => void, opts?: { danger?: boolean; kbd?: string; testId?: string; active?: boolean }) => (
    <button
      key={opts?.testId ?? label}
      type="button"
      role="menuitem"
      className={`ctx-item${opts?.danger ? ' danger' : ''}${opts?.active ? ' on' : ''}`}
      onClick={() => {
        onClose();
        action();
      }}
      data-testid={opts?.testId}
    >
      <span>{label}</span>
      {opts?.kbd && <kbd>{opts.kbd}</kbd>}
    </button>
  );

  const hideSel = (others: boolean) => {
    if (others && ids.length === 1) {
      const parent = parentOf(sc, ids[0]);
      const siblings = (parent ? sc.shapes[parent]?.children : sc.order) ?? [];
      st().setSculpt({ hiddenIds: [...new Set([...hiddenIds, ...siblings.filter((x) => x !== ids[0] && sc.shapes[x])])] });
      return;
    }
    st().setSculpt({ hiddenIds: [...new Set([...hiddenIds, ...ids])] });
    st().select(null);
  };

  const single = ids.length === 1 ? sc.shapes[ids[0]] : undefined;
  const allLocked = ids.length > 0 && ids.every((id) => sc.shapes[id]?.locked);
  const allHoles = ids.length > 0 && ids.every((id) => sc.shapes[id]?.hole);
  const hasShapes = sc.order.length > 0;
  const hasHidden = hiddenIds.length > 0;
  const hasOtherShapes = sc.order.length > 1;

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t('ctx.menu')}
      className="card sculpt-ctx-menu"
      style={{ left: `${pos?.left ?? menu.x}px`, top: `${pos?.top ?? menu.y}px` }}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="sculpt-context-menu"
    >
      {single && (
        <>
          {item(t('sculpt.duplicate'), duplicateSelected, { kbd: 'Ctrl+D', testId: 'ctx-duplicate' })}
          {!single.locked && item(t('sculpt.split'), () => startSplit(single.id), { testId: 'ctx-split' })}
          {item(t('sculpt.pattern'), () => startPattern([single.id]), { testId: 'ctx-pattern' })}
          {item(allHoles ? t('sculpt.solid') : t('sculpt.hole'), () => st().apply((dd) => setHole(dd as Design, ids)), { kbd: 'H', testId: 'ctx-hole' })}
          {item(t('sculpt.carry'), toggleCarry, { kbd: 'C', testId: 'ctx-carry' })}
          {hasOtherShapes && item(t('sculpt.alignFaces'), toggleAlignFaces, { testId: 'ctx-align-faces' })}
          {canUngroup(d, ids) && (
            <>
              <div className="ctx-sep" role="separator" />
              {item(t('sculpt.enterGroup'), () => { st().setSculpt({ focus: single.id }); st().select(null); }, { kbd: 'E', testId: 'ctx-enter-group' })}
              {item(t('sculpt.ungroupBtn'), ungroupSelected, { kbd: 'Ctrl+Shift+G', testId: 'ctx-ungroup' })}
            </>
          )}
          <div className="ctx-sep" role="separator" />
          {item(t('outliner.hide'), () => hideSel(false), { testId: 'ctx-hide' })}
          {hasOtherShapes && item(t('outliner.hideOthers'), () => hideSel(true), { testId: 'ctx-hide-others' })}
          {item(t(allLocked ? 'outliner.unlock' : 'outliner.lock'), () => st().apply((dd) => setLocked(dd as Design, ids)), { testId: 'ctx-lock' })}
          <div className="ctx-sep" role="separator" />
          {item(t('insp.delete'), deleteSelected, { danger: true, kbd: 'Del', testId: 'ctx-delete' })}
        </>
      )}
      {ids.length > 1 && (
        <>
          {canGroup(d, ids) && item(t('sculpt.tool.group'), groupSelected, { kbd: 'Ctrl+G', testId: 'ctx-group' })}
          {canGroup(d, ids) && !allHoles && item(t('sculpt.intersect'), intersectSelected, { testId: 'ctx-intersect' })}
          {item(t('sculpt.pattern'), () => startPattern(ids), { testId: 'ctx-pattern' })}
          {item(t('sculpt.align3d'), toggleAlignMode, { kbd: 'L', testId: 'ctx-align-3d' })}
          {item(t('sculpt.carry'), toggleCarry, { kbd: 'C', testId: 'ctx-carry' })}
          {item(t('sculpt.duplicate'), duplicateSelected, { kbd: 'Ctrl+D', testId: 'ctx-duplicate' })}
          <div className="ctx-sep" role="separator" />
          {item(t('outliner.hide'), () => hideSel(false), { testId: 'ctx-hide' })}
          {item(t(allLocked ? 'outliner.unlock' : 'outliner.lock'), () => st().apply((dd) => setLocked(dd as Design, ids)), { testId: 'ctx-lock' })}
          <div className="ctx-sep" role="separator" />
          {item(t('insp.delete'), deleteSelected, { danger: true, kbd: 'Del', testId: 'ctx-delete' })}
        </>
      )}
      {ids.length === 0 && (
        <>
          {hasHidden && item(t('outliner.showAll'), () => st().setSculpt({ hiddenIds: [] }), { testId: 'ctx-show-all' })}
          {hasShapes && item(t('sculpt.selectAll'), selectAllShapes, { kbd: 'Ctrl+A', testId: 'ctx-select-all' })}
          {item(t('view.frame'), onFrame, { kbd: 'Home', testId: 'ctx-frame' })}
          {item(t('sculpt.lookPlane'), lookAtWorkplane, { kbd: 'Shift+W', testId: 'ctx-look-plane' })}
          {item(t('sculpt.seeThrough'), toggleSeeThrough, { kbd: 'T', active: seeThrough, testId: 'ctx-see-through' })}
          {item(t('view.ortho'), toggleSculptOrtho, { kbd: 'O', active: ortho, testId: 'ctx-ortho' })}
        </>
      )}
    </div>
  );
}
