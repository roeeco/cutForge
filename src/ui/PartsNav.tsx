// The parts list (Workshop M4, the owner's brief, 6 December 2026): every board of the design by name, in a card at
// the stage's bottom corner that folds to its header. A board is picked here as on the stage (Shift or Ctrl adds to
// the pick), and the pick is the same one in 3D, on the nets and on the sheets. Focus frames the picked boards where
// the student is; *Show only these* leaves the others out of the 3D view, with *Show all parts* to bring them back;
// *Show in 3D* and *Show on sheet* go to the other view and frame them there. All of it is view only: nothing here is
// an edit or an undo step. On the sheets a board is told apart from its copies: the picked board lists each copy it is
// cut as, and the sheet it lies on.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isolationHides, selectedPanelIds, useStore, useT } from '../store/store';
import { panelLabel, partRoles } from '../model/names';
import { boxBaseOf } from '../model/trays';
import { pieceKeyOf } from '../model/pieces';
import { quantityOf } from '../model/pack';
import { copiesOf } from '../model/layout';
import { useLayout } from './useLayout';
import { stageColors } from '../views/palette';
import { shown, useFeature } from '../easy/features';
import type { Design } from '../model/types';
import { openBases } from '../model/place';
import { Icon } from './icons';
import { StdCode } from './StdCode';
import { settledDesign } from '../easy/ready';
import { PartIcon } from './PartIcon';
import type { PieceCopy } from '../model/pack';

type Row = { id: string; name: string; color: string; q: number; root: string; mates: number; group: string | null };
type Where = '3d' | 'sheets' | 'nets';

/** The box a board belongs to, by its base (a box's lid with its box), or null for a board of no box. */
function groupOf(d: Design, id: string): string | null {
  const trays = Object.values(d.trays ?? {});
  let base = trays.some((x) => x.baseId === id) ? id : boxBaseOf(d, id);
  // a lid made as a box of its own goes with the box it closes
  const lid = trays.find((x) => x.baseId === base && x.lidOf);
  if (lid?.lidOf && d.trays[lid.lidOf]) base = d.trays[lid.lidOf].baseId;
  const ownLid = base ? d.panels[base]?.lidOf : undefined;
  if (ownLid && d.trays[ownLid.tray]) base = d.trays[ownLid.tray].baseId;
  return base && d.panels[base] ? base : null;
}

export function PartsNav() {
  const t = useT();
  // the design as it was when a drag began, so the list and its pictures stay still while a board is dragged
  const d = useStore(settledDesign);
  const view = useStore((s) => s.view);
  const netsShown = shown(useFeature('plan.nets'));
  const nets = useStore((s) => s.viewPrefs.planMode === 'nets') && netsShown;
  const open = useStore((s) => !!s.viewPrefs.partsOpen);
  const selection = useStore((s) => s.selection);
  const iso = useStore((s) => s.isolated);
  const hiddenKey = useStore((s) => isolationHides(s).join(','));
  const sheetCopy = useStore((s) => s.sheetCopy);
  const where: Where = view === '2d' ? (nets ? 'nets' : 'sheets') : '3d';
  const picked = selectedPanelIds(selection).filter((id) => d.panels[id]);
  const hidden = useMemo(() => new Set(hiddenKey ? hiddenKey.split(',') : []), [hiddenKey]);

  const rows = useMemo((): Row[] => {
    const roles = partRoles(d);
    // a carton's open base is no part (it only places the walls; its card opens from a wall's "Box settings")
    const guides = openBases(d);
    const keys = new Map(d.order.filter((id) => d.panels[id] && !guides.has(id)).map((id) => [id, pieceKeyOf(d, id)]));
    const mates = new Map<string, number>();
    for (const k of keys.values()) mates.set(k, (mates.get(k) ?? 0) + 1);
    return [...keys].map(([id, root], index) => ({
      id,
      name: panelLabel(d, id, t),
      color: `#${stageColors(d, id, index, roles.get(id) ?? 'body').face.getHexString()}`,
      q: quantityOf(d, root),
      root,
      mates: mates.get(root) ?? 1,
      group: groupOf(d, id),
    }));
  }, [d, t]);
  // where each board's copies lie on the sheets (the cut plan's own layout)
  const laid = useLayout(d);
  const copies = useMemo(() => {
    if (where !== 'sheets' || !open) return new Map<string, { key: string; copy: number; sheet: number }[]>();
    const { copies: all, placements } = laid;
    const m = new Map<string, { key: string; copy: number; sheet: number }[]>();
    for (const c of all) {
      const pl = placements[c.key];
      if (!pl) continue;
      for (const n of c.panels) m.set(n.panelId, [...(m.get(n.panelId) ?? []), { key: c.key, copy: c.copy, sheet: pl.sheet }]);
    }
    return m;
  }, [laid, where, open]);
  // each board's first cut copy, for its picture in the list (the cut plan's packing, cached for the design)
  const pieces = useMemo(() => {
    const m = new Map<string, PieceCopy>();
    if (!open) return m;
    try {
      for (const c of copiesOf(d)) if (c.copy === 0 && !m.has(c.pieceKey)) m.set(c.pieceKey, c);
    } catch {
      /* a design that cannot be laid out yet: the colours alone */
    }
    return m;
  }, [d, open]);
  const label = (id: string) => rows.find((r) => r.id === id)?.name ?? '?';
  const manySheets = [...copies.values()].some((cs) => cs.some((c) => c.sheet > 0));

  // the list stays below the rail, however tall the rail is in this view
  const ref = useRef<HTMLElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const main = ref.current?.closest('.main')?.getBoundingClientRect();
      const rail = document.querySelector('.rail')?.getBoundingClientRect();
      if (main) setRoom(Math.max(160, main.bottom - 16 - ((rail?.height ? rail.bottom : main.top) + 12)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, view, where]);
  // a board picked on the stage is brought into the list's view
  const first = picked[0];
  useEffect(() => {
    if (open && first) ref.current?.querySelector(`[data-part="${CSS.escape(first)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, first]);

  if (!rows.length) return null;
  const st = () => useStore.getState();
  const toggle = () => st().setPrefs({ partsOpen: open ? undefined : true });
  const pick = (id: string, additive: boolean) => st().clickPanel(id, additive);
  const focusOne = (id: string) => {
    if (!picked.includes(id)) st().select({ kind: 'panel', id });
    st().showParts([id], 'here');
  };
  const isoBar = iso && (
    <div className="parts-isolated" role="status" data-testid="parts-isolated">
      <span>{t('parts.isolated', { n: iso.ids.filter((id) => d.panels[id]).length, total: rows.length })}</span>
      <button className="link" onClick={() => st().isolate(null)} data-testid="parts-show-all">
        {t('parts.showAll')}
      </button>
    </div>
  );

  const groups = [...new Set(rows.map((r) => r.group))];
  const grouped = groups.length > 1;
  const meta = (r: Row): string => {
    if (where === 'nets')
      return r.root !== r.id && r.mates > 1 ? t('parts.inNet', { name: label(r.root) }) : r.mates > 1 ? t('parts.netOf', { n: r.mates }) : '';
    if (where !== 'sheets') return '';
    const with_ = r.root !== r.id && r.mates > 1 ? t('parts.cutWith', { name: label(r.root) }) : '';
    // which sheet, once there is more than one
    const sheets = [...new Set((copies.get(r.id) ?? []).map((c) => c.sheet + 1))].sort((a, b) => a - b);
    const on = !manySheets
      ? ''
      : sheets.length === 1
        ? t('parts.onSheet', { s: sheets[0] })
        : sheets.length
          ? t('parts.onSheets', { s: sheets.join(', ') })
          : '';
    return [with_, on].filter(Boolean).join(' · ');
  };
  const one = picked.length === 1 ? rows.find((r) => r.id === picked[0]) : undefined;

  return (
    <aside
      ref={ref}
      className={`card parts-nav${open ? ' open' : ''}`}
      aria-label={t('parts.title')}
      data-testid="parts-nav"
      data-where={where}
      style={room ? ({ '--parts-room': `${room}px` } as React.CSSProperties) : undefined}
    >
      <button className="parts-head" aria-expanded={open} onClick={toggle} data-testid="parts-toggle">
        <Icon name="parts" />
        <span className="parts-title">{t('parts.title')}</span>
        <span className="parts-count">{rows.length}</span>
        <span className={`parts-chev${open ? ' up' : ''}`}>
          <Icon name="chevDown" />
        </span>
      </button>
      {open && <StdCode className="parts-std" />}
      {isoBar}
      {open && (
        <div className="parts-body">
          <p className="parts-why" data-testid="parts-why">
            {t(`parts.why.${where}`)}
          </p>
          <ul className="parts-list" data-testid="parts-list">
            {groups.map((g) => (
              <li key={g ?? '-'} className="parts-group">
                {grouped && <div className="parts-group-head">{g ? t('parts.boxOf', { name: label(g) }) : t('parts.other')}</div>}
                <ul>
                  {rows
                    .filter((r) => r.group === g)
                    .map((r) => {
                      const on = picked.includes(r.id);
                      const off = hidden.has(r.id);
                      const m = meta(r);
                      return (
                        <li key={r.id} className={`part-row${on ? ' on' : ''}${off ? ' off' : ''}`} data-part={r.id}>
                          <button
                            className="part-pick"
                            aria-pressed={on}
                            onClick={(e) => pick(r.id, e.shiftKey || e.ctrlKey || e.metaKey)}
                            onPointerEnter={() => st().set({ hoverPart: r.id })}
                            onPointerLeave={() => st().hoverPart === r.id && st().set({ hoverPart: null })}
                            data-testid={`part-row-${r.id}`}
                          >
                            <PartIcon d={d} id={r.id} copy={pieces.get(r.root)} color={r.color} />
                            <span className="part-name" dir="auto">
                              {r.name}
                            </span>
                            {r.q > 1 && (
                              <span className="part-q" title={t('parts.times', { q: r.q })}>
                                ×{r.q}
                              </span>
                            )}
                            {m && <span className="part-meta">{m}</span>}
                            {off && (
                              <span className="part-off" title={t('parts.hidden')} aria-label={t('parts.hidden')}>
                                <Icon name="eyeOff" />
                              </span>
                            )}
                          </button>
                          <button
                            className="ghost icon-btn part-focus"
                            title={t('parts.focus')}
                            aria-label={`${t('parts.focus')}: ${r.name}`}
                            onClick={() => focusOne(r.id)}
                            data-testid={`part-focus-${r.id}`}
                          >
                            <Icon name="focus" />
                          </button>
                          {on && one?.id === r.id && where === 'sheets' && (copies.get(r.id)?.length ?? 0) > 0 && (
                            // one board in the design, cut as many copies as it has: each is a piece on a sheet
                            <div className="part-copies" data-testid="part-copies">
                              <span>{t('parts.cutTimes', { q: copies.get(r.id)!.length })}</span>
                              {copies.get(r.id)!.map((c) => (
                                <button
                                  key={c.key}
                                  className={sheetCopy === c.key ? 'on' : ''}
                                  aria-pressed={sheetCopy === c.key}
                                  onClick={() => st().showParts([r.id], 'here', c.key)}
                                  data-testid={`part-copy-${c.copy}`}
                                >
                                  {manySheets ? t('parts.copyOn', { i: c.copy + 1, s: c.sheet + 1 }) : t('parts.copy', { i: c.copy + 1 })}
                                </button>
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </li>
            ))}
          </ul>
          {picked.length > 0 ? (
            <div className="parts-actions" data-testid="parts-actions">
              <span className="parts-picked">{t('parts.picked', { n: picked.length })}</span>
              <button onClick={() => st().showParts(picked, 'here')} data-testid="parts-focus">
                <Icon name="focus" /> {t('parts.focus')}
              </button>
              {where === '3d' && (
                <button onClick={() => st().isolate(picked)} data-testid="parts-isolate">
                  <Icon name="eye" /> {t('parts.isolate', { n: picked.length })}
                </button>
              )}
              {where !== '3d' && (
                <button onClick={() => st().showParts(picked, '3d')} data-testid="parts-show-3d">
                  {t('parts.show3d')}
                </button>
              )}
              {where !== 'sheets' && (
                <button onClick={() => st().showParts(picked, 'sheet')} data-testid="parts-show-sheet">
                  {t('parts.showSheet')}
                </button>
              )}
            </div>
          ) : (
            <p className="parts-tip">{t('parts.multi')}</p>
          )}
        </div>
      )}
    </aside>
  );
}
