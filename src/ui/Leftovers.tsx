// Leftovers in the interface (NESTING_PLAN.md N6): cutting what is left of the sheets to rectangles, and the list of
// those kept in this browser, to cut from first.
import { useEffect, useRef, useState } from 'react';
import { useStore, useT } from '../store/store';
import { setKept, useKept, type KeptLeftover } from '../store/leftovers';
import { boardOf, chooseLeftovers, KEEP } from '../model/sheets';
import { materialsInUse } from '../model/materials';
import { newId } from '../model/ops';
import type { MaterialProfile, SheetLeftover } from '../model/types';
import { shown, useFeature } from '../easy/features';
import { fmtNum } from '../i18n';
import { materialName } from './materialName';
import { NumField } from './NumField';
import { Icon } from './icons';

/** Is what is left of the sheets cut to rectangles? A habit of this browser, not part of the design. */
export function useCutLeftovers(): boolean {
  const on = useStore((s) => !!s.viewPrefs.cutLeftovers);
  return shown(useFeature('leftovers')) && on;
}

/** The switch, wherever a file is made. */
export function CutLeftoversSwitch({ testId = 'cut-leftovers' }: { testId?: string }) {
  const t = useT();
  const on = useStore((s) => !!s.viewPrefs.cutLeftovers);
  return (
    <label className="check" title={t('left.cutHelp', { w: KEEP.long, h: KEEP.short })}>
      <input type="checkbox" checked={on} onChange={(e) => useStore.getState().setPrefs({ cutLeftovers: e.target.checked })} data-testid={testId} /> {t('left.cut')}
    </label>
  );
}

export const leftoverText = (l: { w: number; h: number }) => `${fmtNum(l.w, 0)} × ${fmtNum(l.h, 0)}`;

/** The kept leftovers of some boards: which ones to cut from, their sizes, and one more added by hand. */
export function LeftoverList({ materials, chosen, choose }: { materials: MaterialProfile[]; chosen: SheetLeftover[]; choose: (list: SheetLeftover[]) => void }) {
  const t = useT();
  const kept = useKept();
  const boards = [...new Map(materials.map((m) => [boardOf(m), m])).entries()];
  const [add, setAdd] = useState<Record<string, { w: number; h: number }>>({});
  const plain = ({ id, board, w, h }: SheetLeftover): SheetLeftover => ({ id, board, w, h });
  const change = (l: KeptLeftover, size: { w?: number; h?: number }) => {
    const next = { ...l, ...size };
    setKept((list) => list.map((x) => (x.id === l.id ? { ...x, ...size } : x)));
    if (chosen.some((c) => c.id === l.id)) choose(chosen.map((c) => (c.id === l.id ? plain(next) : c)));
  };
  const drop = (id: string) => {
    setKept((list) => list.filter((x) => x.id !== id));
    if (chosen.some((c) => c.id === id)) choose(chosen.filter((c) => c.id !== id));
  };
  return (
    <>
      {boards.map(([board, m]) => {
        // (one chosen in another browser, or removed since, can still be unchosen)
        const rows: KeptLeftover[] = [...kept.filter((l) => l.board === board), ...chosen.filter((c) => c.board === board && !kept.some((l) => l.id === c.id))];
        const size = add[board] ?? { w: KEEP.long, h: KEEP.short };
        return (
          <fieldset key={board} className="left-list" data-testid={`left-list-${board}`}>
            <legend>{t('left.kept', { board: materialName(t, m) })}</legend>
            {!rows.length && <p className="note">{t('left.empty')}</p>}
            <ul>
              {rows.map((l) => {
                const on = chosen.some((c) => c.id === l.id);
                return (
                  <li key={l.id} className={l.used ? 'used' : ''} data-testid="left-row" data-size={`${l.w}x${l.h}`}>
                    <label className="check" title={t('left.use')}>
                      <input type="checkbox" checked={on} disabled={!!l.used && !on} aria-label={t('left.useSize', { size: leftoverText(l) })} onChange={() => choose(on ? chosen.filter((c) => c.id !== l.id) : [...chosen, plain(l)])} data-testid="left-use" />
                    </label>
                    <NumField label={t('left.width')} value={l.w} decimals={0} min={20} max={3000} onCommit={(w) => change(l, { w })} />
                    <span aria-hidden="true">×</span>
                    <NumField label={t('left.height')} value={l.h} decimals={0} min={20} max={3000} onCommit={(h) => change(l, { h })} />
                    <span className="left-from" dir="auto">{l.used ? t('left.usedFor', { name: l.used.name || t('top.untitled') }) : l.from ? t('left.from', { name: l.from.name || t('top.untitled') }) : ''}</span>
                    {l.used && (
                      <button className="link" onClick={() => setKept((list) => list.map(({ used, ...x }) => (x.id === l.id ? x : used ? { ...x, used } : x)))} data-testid="left-back">
                        {t('left.putBack')}
                      </button>
                    )}
                    <button className="icon" onClick={() => drop(l.id)} aria-label={t('left.remove', { size: leftoverText(l) })} title={t('left.remove', { size: leftoverText(l) })} data-testid="left-remove">
                      <Icon name="close" size={14} />
                    </button>
                  </li>
                );
              })}
              <li className="left-add">
                <NumField label={t('left.width')} value={size.w} decimals={0} min={20} max={3000} onCommit={(w) => setAdd({ ...add, [board]: { ...size, w } })} testId="left-add-w" />
                <span aria-hidden="true">×</span>
                <NumField label={t('left.height')} value={size.h} decimals={0} min={20} max={3000} onCommit={(h) => setAdd({ ...add, [board]: { ...size, h } })} testId="left-add-h" />
                <button onClick={() => setKept((list) => [...list, { id: newId('left'), board, ...size }])} data-testid="left-add">
                  {t('left.add')}
                </button>
              </li>
            </ul>
            {m.grain !== 'none' && <p className="note">{t(m.kind === 'corrugated' ? 'left.flutes' : 'left.grain')}</p>}
          </fieldset>
        );
      })}
    </>
  );
}

/** The list for the open design: choosing one is an edit of the design. */
export function DesignLeftovers() {
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  return <LeftoverList materials={materialsInUse(d).map((m) => m.profile)} chosen={d.leftovers ?? []} choose={(list) => apply((x) => chooseLeftovers(x, list))} />;
}

/** The cut plan's *Leftovers* button and its panel. */
export function LeftoversButton({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', away);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', away);
    };
  }, [open, setOpen]);
  return (
    <div className="left-wrap" ref={box}>
      <button aria-expanded={open} onClick={() => setOpen(!open)} title={t('left.help')} data-testid="leftovers">
        {t('left.button')}
      </button>
      {open && (
        <div className="save-pop left-pop card" role="dialog" aria-label={t('left.button')} data-testid="left-pop">
          <CutLeftoversSwitch />
          <p className="note">{t('left.cutHelp', { w: KEEP.long, h: KEEP.short })}</p>
          <DesignLeftovers />
        </div>
      )}
    </div>
  );
}
