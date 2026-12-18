// Stage 1 Shapes Outliner (Phase B): collapsible bottom-left tree reusing `.parts-nav` shell.
// Shows groups/hierarchy, solid/hole swatches, inline rename, Eye / Hide others, and Lock.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Design } from '../../model/types';
import { selectedShapeIds, useStore, useT } from '../../store/store';
import { Icon } from '../../ui/icons';
import { parentOf, setLocked, shapeNumber, updateShape } from '../ops';
import { materialTint, shapeColor } from './colors';

const EMPTY_IDS: string[] = [];

export function ShapesOutliner() {
  const t = useT();
  const d = useStore((s) => s.design);
  const stage = useStore((s) => s.sculpt.stage);
  const open = useStore((s) => !!s.viewPrefs.outlinerOpen);
  const colours = useStore((s) => !!s.viewPrefs.shapeColours);
  const hiddenIds = useStore((s) => s.sculpt.hiddenIds) ?? EMPTY_IDS;
  const selState = useStore((s) => s.selection);
  const sel = selectedShapeIds(selState);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);
  const sc = d.sculpt;

  const ref = useRef<HTMLElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const mainEl = ref.current?.closest('.main');
    const measure = () => {
      const main = mainEl?.getBoundingClientRect();
      if (!main) return;
      const rail = document.querySelector('.rail')?.getBoundingClientRect();
      const sidebar = document.querySelector('.shapes-sidebar')?.getBoundingClientRect();
      const topEnd = Math.max(
        rail?.height ? rail.bottom : main.top,
        sidebar?.height ? sidebar.bottom : main.top,
      );
      setRoom(Math.max(160, main.bottom - 16 - (topEnd + 12)));
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (mainEl) ro?.observe(mainEl);
    const observeSide = () => {
      const sidebar = document.querySelector('.shapes-sidebar');
      const rail = document.querySelector('.rail');
      if (sidebar) ro?.observe(sidebar);
      if (rail) ro?.observe(rail);
    };
    observeSide();
    const mo = typeof MutationObserver === 'undefined' || !mainEl ? null : new MutationObserver(() => {
      observeSide();
      measure();
    });
    if (mainEl && mo) mo.observe(mainEl, { childList: true });
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open, stage]);

  const first = sel[0];
  useEffect(() => {
    if (open && first) ref.current?.querySelector(`[data-outliner-id="${CSS.escape(first)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, first]);

  if (!sc || stage !== 'shape' || !sc.order.length) return null;

  const st = () => useStore.getState();
  const hiddenSet = new Set(hiddenIds);
  const hasHidden = hiddenIds.length > 0;

  const toggleOpen = () => st().setPrefs({ outlinerOpen: open ? undefined : true });
  const toggleHide = (id: string, others: boolean) => {
    if (others) {
      const parent = parentOf(sc, id);
      const siblings = (parent ? sc.shapes[parent]?.children : sc.order) ?? [];
      st().setSculpt({ hiddenIds: siblings.filter((x) => x !== id && sc.shapes[x]) });
      return;
    }
    const next = hiddenSet.has(id) ? hiddenIds.filter((x) => x !== id) : [...hiddenIds, id];
    st().setSculpt({ hiddenIds: next });
  };
  const toggleLock = (id: string) => st().apply((dd) => setLocked(dd as Design, [id]));
  const commitRename = () => {
    if (!renaming) return;
    const { id, text } = renaming;
    setRenaming(null);
    st().apply((dd) => updateShape(dd as Design, id, { name: text.trim() }));
  };

  const labelOf = (id: string) => {
    const s = sc.shapes[id];
    if (!s) return '';
    return s.name || t('sculpt.named', { kind: t(`sculpt.kind.${s.kind}` as 'sculpt.kind.box'), n: shapeNumber(sc, id) });
  };

  const swatchOf = (id: string, idx: number) => {
    const s = sc.shapes[id];
    const own = s?.color ?? shapeColor(idx >= 0 ? idx : 0);
    return colours ? own : materialTint(d.material.kind, own);
  };

  const renderNode = (id: string, depth: number, idx: number): React.ReactNode => {
    const s = sc.shapes[id];
    if (!s) return null;
    const isGroup = s.kind === 'group';
    const kids = isGroup ? (s.children ?? []).filter((c) => sc.shapes[c]) : [];
    const isExp = !!expanded[id];
    const isSel = sel.includes(id);
    const isHidden = hiddenSet.has(id);
    const isLocked = !!s.locked;
    const name = labelOf(id);

    return (
      <div key={id} className="outliner-branch">
        <div
          className={`outliner-row${isSel ? ' on' : ''}${isHidden ? ' hidden-row' : ''}`}
          style={{ paddingInlineStart: `${8 + depth * 14}px` }}
          data-outliner-id={id}
        >
          {isGroup ? (
            <button
              type="button"
              className={`outliner-exp${isExp ? ' open' : ''}`}
              aria-expanded={isExp}
              aria-label={name}
              onClick={() => setExpanded((m) => ({ ...m, [id]: !m[id] }))}
              data-testid={`outliner-exp-${id}`}
            >
              <Icon name="chevRight" size={12} />
            </button>
          ) : (
            <span className="outliner-pad" aria-hidden />
          )}
          {sc.order.length >= 2 ? (
            <button
              type="button"
              className={`outliner-multi-btn${isSel ? ' on' : ''}`}
              aria-pressed={isSel}
              aria-label={t('outliner.toggleMulti')}
              title={t('outliner.toggleMulti')}
              onClick={() => st().clickShape(id, true)}
              data-testid={`outliner-multi-${id}`}
            >
              <span
                className={`sh-swatch small ${s.hole ? 'hole' : ''}`}
                style={s.hole ? undefined : { background: swatchOf(id, idx) }}
                aria-hidden
              />
            </button>
          ) : (
            <span
              className={`sh-swatch small ${s.hole ? 'hole' : ''}`}
              style={s.hole ? undefined : { background: swatchOf(id, idx) }}
              aria-hidden
            />
          )}
          {renaming?.id === id ? (
            <input
              autoFocus
              className="outliner-rename"
              aria-label={t('outliner.rename')}
              dir="auto"
              value={renaming.text}
              onChange={(e) => setRenaming({ id, text: e.target.value })}
              onBlur={commitRename}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') setRenaming(null);
              }}
              data-testid={`outliner-rename-${id}`}
            />
          ) : (
            <button
              type="button"
              className="outliner-pick"
              dir="auto"
              onClick={(e) => st().clickShape(id, e.shiftKey || e.ctrlKey || e.metaKey)}
              onDoubleClick={() => {
                if (isGroup) {
                  st().setSculpt({ focus: id });
                  st().select(null);
                } else {
                  setRenaming({ id, text: s.name || name });
                }
              }}
              data-testid={`outliner-pick-${id}`}
            >
              {name}
            </button>
          )}
          <span className="outliner-actions">
            <button
              type="button"
              className={`ghost icon-btn${isHidden ? ' active' : ''}`}
              aria-pressed={isHidden}
              aria-label={t(isHidden ? 'outliner.show' : 'outliner.hide')}
              title={`${t(isHidden ? 'outliner.show' : 'outliner.hide')} (Alt: ${t('outliner.hideOthers')})`}
              onClick={(e) => toggleHide(id, e.altKey)}
              data-testid={`outliner-hide-${id}`}
            >
              <Icon name={isHidden ? 'eyeOff' : 'eye'} size={13} />
            </button>
            <button
              type="button"
              className={`ghost icon-btn${isLocked ? ' active' : ''}`}
              aria-pressed={isLocked}
              aria-label={t(isLocked ? 'outliner.unlock' : 'outliner.lock')}
              title={t(isLocked ? 'outliner.unlock' : 'outliner.lock')}
              onClick={() => toggleLock(id)}
              data-testid={`outliner-lock-${id}`}
            >
              <Icon name={isLocked ? 'padlock' : 'unlock'} size={13} />
            </button>
          </span>
        </div>
        {isGroup && isExp && kids.map((cid, ci) => renderNode(cid, depth + 1, ci))}
      </div>
    );
  };

  return (
    <aside
      ref={ref}
      className={`card parts-nav shapes-outliner${open ? ' open' : ''}`}
      aria-label={t('outliner.title')}
      data-testid="shapes-outliner"
      style={room ? ({ '--parts-room': `${room}px` } as React.CSSProperties) : undefined}
    >
      <button className="parts-head" aria-expanded={open} onClick={toggleOpen} data-testid="outliner-toggle">
        <Icon name="parts" />
        <span className="parts-title">{t('outliner.title')}</span>
        <span className="parts-count">{sc.order.length}</span>
        <span className={`parts-chev${open ? ' up' : ''}`}>
          <Icon name="chevDown" />
        </span>
      </button>
      {hasHidden && (
        <div className="parts-isolated" role="status" data-testid="outliner-hidden-bar">
          <span>{t('outliner.hiddenCount', { n: hiddenIds.length })}</span>
          <button className="link" onClick={() => st().setSculpt({ hiddenIds: [] })} data-testid="outliner-show-all">
            {t('outliner.showAll')}
          </button>
        </div>
      )}
      {open && (
        <div className="parts-body" data-testid="outliner-list">
          {sc.order.map((id, i) => renderNode(id, 0, i))}
        </div>
      )}
    </aside>
  );
}
