// What the last edit did to the box, said as it is made (src/easy/afterEdit.ts): an edit not made because it would
// break the box (with *Do it anyway*), what was changed with it so the box still goes together (with *Undo*), a *Fix*
// that could not be made, what *Fix all* did, and walls all around a board made one box (with *Keep as separate
// boards*). Beside the ready badge; the passing notes go by themselves.
import { useEffect } from 'react';
import { issueVars, panelLabel } from '../model/names';
import { issueSelection, useStore, useT } from '../store/store';
import type { MsgKey } from '../i18n';
import type { Issue } from '../model/validate';
import { whereWords } from '../make/where';

/** How long a note that needs no answer stays (ms); one that says what the edit made of the boards, longer. */
const PASSING = 7000;
const BOXED = 15000;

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
    const id = setTimeout(() => st().editNote?.at === at && st().dismissEditNote(), note.kind === 'boxed' || note.kind === 'cut' ? BOXED : PASSING);
    return () => clearTimeout(id);
  }, [note, st]);
  if (!note || stale) return null;
  // a refused edit's problem is about the design it would have made (its boards may not be in this one: a refused
  // Make's): named there, and the shapes its boards came from said (S6: *Panels 3 and 19* named nothing the student knew)
  const about = note.kind === 'refused' && note.keep ? note.keep : design;
  const say = (i: Issue, prefix = '') => t(`${prefix}${i.key}` as MsgKey, issueVars(about, i, t));
  const first = note.issues[0];
  const firstWhere = note.kind === 'refused' && first?.pair && about !== design ? whereWords(about, first.pair.filter((id) => about.panels[id]?.src), t) : '';
  const more = note.issues.length - 1;
  const show = (i: Issue) => st().select(issueSelection(i));
  // the box's base: its card has the box's height, joints and lid
  // the folds cut so the net fits its sheet, as they are now
  const cut = (note.cut ?? []).map((id) => design.connections[id]).filter((c) => c && c.split);
  const boxBase = note.kind === 'boxed' ? note.trays?.map((x) => design.trays?.[x]?.baseId).find((x) => x && design.panels[x]) : undefined;
  return (
    <div className={`edit-note card ${note.kind}`} role="status" aria-live="polite" data-testid="edit-note" data-kind={note.kind} data-key={first?.key ?? ''}>
      {note.kind === 'refused' && (
        <>
          <strong>{t('edit.refused')}</strong>
          <button className="link" dir="auto" onClick={() => first && show(first)}>
            {first && say(first)}
          </button>
          {firstWhere && (
            <small className="muted" dir="auto" data-testid="edit-where">
              {firstWhere}
            </small>
          )}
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
      {note.kind === 'boxed' && boxBase && (
        <>
          <strong dir="auto">{t('edit.boxed', { name: panelLabel(design, boxBase, t) })}</strong>
          <span dir="auto">{t('edit.boxedWhy', { name: panelLabel(design, boxBase, t) })}</span>
          {note.issues.map((i, k) => (
            <span key={k} dir="auto">
              {say(i, 'mend.')}
            </span>
          ))}
          <span className="row">
            <button onClick={() => st().select({ kind: 'panel', id: boxBase })} data-testid="edit-show-box">
              {t('edit.showBox')}
            </button>
            <button onClick={() => st().keepAsBoards()} data-testid="edit-unbox">
              {t('edit.unbox')}
            </button>
            <button className="primary" onClick={() => st().dismissEditNote()}>
              {t('edit.ok')}
            </button>
          </span>
        </>
      )}
      {note.kind === 'cut' && cut.length > 0 && (
        <>
          <strong dir="auto">
            {t('edit.cut', {
              n: cut.length,
              names: cut.map((c) => panelLabel(design, c.b.panelId, t)).join(', '),
              joint: t(`conn.${cut[0].kind}` as MsgKey),
            })}
          </strong>
          <span dir="auto">{t('edit.cutWhy')}</span>
          {note.issues.map((i, k) => (
            <span key={k} dir="auto">
              {say(i, 'mend.')}
            </span>
          ))}
          <span className="row">
            <button onClick={() => st().select({ kind: 'edge', panelId: cut[0].b.panelId, edge: cut[0].b.edge })} data-testid="edit-show-cut">
              {t('edit.showCut')}
            </button>
            <button onClick={() => (st().undo(), st().dismissEditNote())} data-testid="edit-undo">
              {t('edit.undo')}
            </button>
            <button className="primary" onClick={() => st().dismissEditNote()}>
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
