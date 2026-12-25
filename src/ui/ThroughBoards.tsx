// The boards a through-cut goes through (the owner, 24 December 2026), each with a box to untick: that board is left
// whole. Listed under *Cut through the whole design* on the shape's card; pointing at a row shows its board on the stage.
import { useEffect } from 'react';
import { panelLabel, type T } from '../model/names';
import { findDetail } from '../model/ops';
import { boardsInPath, spareBoard } from '../model/through';
import { useStore, useT } from '../store/store';

/** How many boards a through-cut cuts, in words. */
export const cutsText = (t: T, n: number) => (n === 1 ? t('through.cuts1') : t('through.cuts', { n }));

export function ThroughBoards({ id }: { id: string }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const dt = findDetail(d, id)?.detail;
  const show = (board: string | null) => useStore.getState().set({ hoverPart: board });
  useEffect(() => () => show(null), [id]);
  if (dt?.op !== 'cut' || !dt.through) return null;
  const boards = boardsInPath(d, id);
  if (!boards.length)
    return (
      <p className="note" data-testid="through-none">
        {t('through.none')}
      </p>
    );
  return (
    <fieldset className="through-boards" data-testid="through-boards">
      <legend>{t('through.boards')}</legend>
      <ul>
        {boards.map((b) => (
          <li key={b} onPointerEnter={() => show(b)} onPointerLeave={() => show(null)}>
            <label className="check">
              <input
                type="checkbox"
                checked={!dt.spare?.includes(b)}
                onChange={(e) => {
                  const cut = e.target.checked;
                  useStore.getState().apply((x) => {
                    const f = findDetail(x, id);
                    if (f) spareBoard(f.detail, b, !cut);
                  });
                }}
                onFocus={(e) => e.target.matches(':focus-visible') && show(b)}
                onBlur={() => show(null)}
                data-testid={`through-board-${b}`}
              />
              <span dir="auto">{panelLabel(d, b, t)}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="note">{t('through.boardsHelp')}</p>
    </fieldset>
  );
}
