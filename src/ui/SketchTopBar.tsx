// The top bar while the sketch view is open (SKETCH_OVERHAUL.md §6.3): the
// sketch's own undo and redo. The rest is on the sketch's card (SketchPanel).
import { useStore, useT } from '../store/store';
import { Icon } from './icons';
import { askConfirm } from './AppDialog';
import { panelLabel } from '../model/names';

/** Cancel the sketch, asking once when it was changed. */
export async function cancelSketchAsked(t: ReturnType<typeof useT>) {
  const k = useStore.getState().sketch;
  if (!k) return;
  const dirty = JSON.stringify(k.draft) !== JSON.stringify(k.start);
  if (dirty && !(await askConfirm(t('sketch.discard')))) return;
  useStore.getState().cancelSketch();
}

/** The top bar while sketching: the sketch's own undo and redo. Extrude | Revolve, Cancel and Finish are on the sketch's card. */
export function SketchTopBar() {
  const t = useT();
  const k = useStore((s) => s.sketch);
  // on a board's face the bar names the board (the Workshop brief, milestone 3)
  const board = useStore((s) => (s.sketch?.board && s.design.panels[s.sketch.board.panelId] ? panelLabel(s.design, s.sketch.board.edit?.kind === 'panel' ? s.sketch.board.edit.id : s.sketch.board.panelId, t as never) : ''));
  if (!k) return null;
  const st = useStore.getState;
  return (
    <>
      <span className="sk-top-title" data-testid="sketch-title">
        <Icon name="polygon" size={16} /> {board ? t(k.board?.edit?.kind === 'panel' ? 'sketch.board.titlePanel' : k.board?.edit ? 'sketch.board.titleShape' : 'sketch.board.title', { panel: board }) : t(k.own ? 'sketch.own.title' : k.shapeId ? 'sketch.titleEdit' : 'sketch.titleNew')}
      </span>
      <button className="ghost icon-btn" onClick={() => st().sketchUndo()} disabled={!k.past.length && !k.txn} title="Ctrl+Z" aria-label={t('sketch.undo')} data-testid="sketch-undo">
        <Icon name="undo" />
      </button>
      <button className="ghost icon-btn" onClick={() => st().sketchRedo()} disabled={!k.future.length} title="Ctrl+Shift+Z" aria-label={t('sketch.redo')} data-testid="sketch-redo">
        <Icon name="redo" />
      </button>
    </>
  );
}
