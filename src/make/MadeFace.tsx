// A made board's own section (milestone 130): leave its face open. On card the edges round
// an open face are cut and get no flap; on boards its corners go. Shown on the board's card
// in stage 2, under the Workshop's own sections. Since ONE_FRAME_PLAN.md U2 it writes the
// design's `faces`, as opening a side on the shape does; a hole's wall cannot be left open.
import { useStore, useT } from '../store/store';
import { makeNow } from './run';
import { isHoleRef, refsOf } from './faces';

export function MadeFaceSection({ panelId }: { panelId: string }) {
  const t = useT();
  const face = useStore((s) => s.design.panels[panelId]?.src?.face);
  const spec = useStore((s) => s.design.make);
  if (!face || !spec) return null;
  const hole = refsOf(face).every(isHoleRef);
  return (
    <div className="subsection" data-testid="made-face-section">
      <button disabled={hole} onClick={() => void makeNow(spec.as, { open: [...(spec.open ?? []), face] }, { play: false })} data-testid="made-leave-open">
        {t('make.leaveOpen')}
      </button>
      {hole && <p className="note">{t('face.hole')}</p>}
    </div>
  );
}
