// What the last edit did to the box, said as it is made (src/easy/afterEdit.ts): an edit not made because it would
// break the box (with *Do it anyway*), what was changed with it so the box still goes together (with *Undo*), a *Fix*
// that could not be made, and what *Fix all* did. Beside the ready badge; the passing notes go by themselves.
import { useEffect } from 'react';
import { issueVars } from '../model/names';
import { issueSelection, useStore, useT } from '../store/store';
import type { MsgKey } from '../i18n';
import type { Issue } from '../model/validate';

/** How long a note that needs no answer stays (ms). */
const PASSING = 7000;

export function EditNote() {
  const t = useT();
  const note = useStore((s) => s.editNote);
  const design = useStore((s) => s.design);
  const st = useStore.getState;
  // a refused edit's note goes when the design moves on; the others in a while
  const stale = note?.kind === 'refused' && note.base !== design;
  useEffect(() => {
    if (!note || note.kind === 'refused') return;
    const at = note.at;
    const id = setTimeout(() => st().editNote?.at === at && st().dismissEditNote(), PASSING);
    return () => clearTimeout(id);
  }, [note, st]);
  if (!note || stale) return null;
  const say = (i: Issue, prefix = '') => t(`${prefix}${i.key}` as MsgKey, issueVars(design, i, t));
  const first = note.issues[0];
  const more = note.issues.length - 1;
  const show = (i: Issue) => st().select(issueSelection(i));
  return (
    <div className={`edit-note card ${note.kind}`} role="status" aria-live="polite" data-testid="edit-note" data-kind={note.kind} data-key={first?.key ?? ''}>
      {note.kind === 'refused' && (
        <>
          <strong>{t('edit.refused')}</strong>
          <button className="link" dir="auto" onClick={() => first && show(first)}>
            {first && say(first)}
          </button>
          {more > 0 && <span className="muted">{t('edit.more', { n: more })}</span>}
          <span className="row">
            <button onClick={() => st().keepEdit()} data-testid="edit-keep">
              {t('edit.keep')}
            </button>
            <button className="primary" onClick={() => st().dismissEditNote()} data-testid="edit-ok">
              {t('edit.ok')}
            </button>
          </span>
        </>
      )}
      {note.kind === 'mended' && (
        <>
          <strong>{t('edit.mended')}</strong>
          {note.issues.map((i, k) => (
            <span key={k} dir="auto">
              {say(i, 'mend.')}
            </span>
          ))}
          <span className="row">
            <button onClick={() => (st().undo(), st().dismissEditNote())} data-testid="edit-undo">
              {t('edit.undo')}
            </button>
            <button className="primary" onClick={() => st().dismissEditNote()}>
              {t('edit.ok')}
            </button>
          </span>
        </>
      )}
      {note.kind === 'fixFailed' && (
        <>
          <strong>{t('edit.fixFailed')}</strong>
          <button className="link" dir="auto" onClick={() => first && show(first)}>
            {first && say(first)}
          </button>
        </>
      )}
      {note.kind === 'fixed' && (
        <strong>{note.left ? t('edit.fixedLeft', { n: note.issues.length, m: note.left }) : t('edit.fixed', { n: note.issues.length })}</strong>
      )}
    </div>
  );
}
