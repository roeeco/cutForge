// The problems the ready badge and the export check list (Workshop M5): the same rows in both. Each names the boards it
// is about, says what it does to the cut or the box, and has *Show on sheet* or *Show in 3D*; its fix is named by what
// it does, and a fix that changes the design says beforehand what it will change (made on a copy and compared, for the
// first few problems; the others are worked out when there are fewer). What does not stop the cut is listed apart,
// as good to know.
import { useMemo } from 'react';
import { issueVars, panelLabel } from '../model/names';
import { issueSelection, useStore, useT } from '../store/store';
import type { Design } from '../model/types';
import type { Issue } from '../model/validate';
import { blocking, canFix, canKeySplit, issueSig, keySplit } from './fix';
import { describeChanges, fixLabel, issueEffect, issueParts, issueWhere, previewFix, previewFixAll, type FixPreview } from './fixPreview';

/** How many problems have their fix worked out ahead (each is made on a copy of the design). */
const PREVIEWS = 8;

/**
 * `prefix`: the rows' test ids (`ready-…` in the badge, `export-…` in the export check). `onShow`: after *Show …* (the
 * badge's pop-up and the export check close). `fallback`: for a problem with no fix, Quick build's *Fix it in Workshop*.
 */
export function IssueRows({
  d,
  issues,
  prefix,
  onShow,
  fallback,
}: {
  d: Design;
  issues: Issue[];
  prefix: 'ready' | 'export' | 'cut';
  onShow?: () => void;
  fallback?: (i: Issue) => void;
}) {
  const t = useT();
  const blockers = issues.filter(blocking),
    notes = issues.filter((i) => !blocking(i));
  const fixable = blockers.filter(canFix);
  const name = (id: string) => panelLabel(d, id, t);
  const sigs = fixable.map(issueSig).join('\n');
  const previews = useMemo(() => new Map(fixable.slice(0, PREVIEWS).map((i) => [issueSig(i), previewFix(d, i, name)] as const)), [d, sigs, t]);
  const all = useMemo(() => (fixable.length > 1 ? previewFixAll(d, name) : null), [d, sigs, t]);
  return (
    <>
      {all && all.n > 0 && (
        <div className="issue-fix-all">
          <button className="primary" onClick={() => useStore.getState().fixAll()} data-testid={`${prefix}-fix-all`}>
            {t('ready.fixAll', { n: fixable.length })}
          </button>
          {all.changes.length > 0 && (
            <span className="issue-fixes" data-testid="fix-all-preview">
              {describeChanges(t, all.changes)}
            </span>
          )}
        </div>
      )}
      {blockers.length > 0 && (
        <ul className="issue-rows">
          {blockers.map((i, k) => (
            <Row key={k} d={d} i={i} prefix={prefix} name={name} preview={previews.get(issueSig(i)) ?? null} onShow={onShow} fallback={fallback} />
          ))}
        </ul>
      )}
      {notes.length > 0 && (
        <>
          <h4 className="issue-notes-head">{t('ready.notes')}</h4>
          <ul className="notes">
            {notes.map((i, k) => (
              <li key={k} className="note" dir="auto" data-testid={`${prefix}-note`} data-key={i.key}>
                {t(i.key, issueVars(d, i, t))}
                {/* a note with a fix (a lid nothing holds shut: a tuck flap) offers it, as a problem's row does */}
                {canFix(i) && (
                  <>
                    {' '}
                    <button className="link" onClick={() => useStore.getState().fix(i)} data-testid={`${prefix}-note-fix`}>
                      {t(fixLabel(i))}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Row({
  d,
  i,
  prefix,
  name,
  preview,
  onShow,
  fallback,
}: {
  d: Design;
  i: Issue;
  prefix: 'ready' | 'export' | 'cut';
  name: (id: string) => string;
  preview: FixPreview | null;
  onShow?: () => void;
  fallback?: (i: Issue) => void;
}) {
  const t = useT();
  const parts = issueParts(d, i);
  const where = issueWhere(i);
  const effect = issueEffect(i);
  const fixable = canFix(i);
  const split = canKeySplit(d, i);
  const show = () => {
    const st = useStore.getState();
    st.select(issueSelection(i));
    if (parts.length) st.showParts(parts, where);
    // E2: the faces a made model leaves out are lit on the 3D stage
    else if (i.key === 'val.uncovered' || i.key === 'val.uncovered1') st.setView('3d');
    onShow?.();
  };
  return (
    <li className="issue-row" data-testid={`${prefix}-issue`} data-key={i.key}>
      {parts.length > 0 && (
        <span className="issue-parts" data-testid="issue-parts" dir="auto">
          {parts.map(name).join(' · ')}
        </span>
      )}
      <span className="issue-msg" dir="auto">
        {t(i.key, issueVars(d, i, t))}
      </span>
      {effect && (
        <span className="issue-effect" data-testid="issue-effect" dir="auto">
          {t(effect)}
        </span>
      )}
      {fixable && preview?.ok && preview.changes.length > 0 && (
        <span className="issue-fixes" data-testid="fix-preview" dir="auto">
          {describeChanges(t, preview.changes)}
        </span>
      )}
      {fixable && preview && !preview.ok && (
        <span className="issue-fixes none" data-testid="fix-none" dir="auto">
          {t('fixd.none')}
        </span>
      )}
      <span className="row issue-actions">
        <button className="link" onClick={show} data-testid={`${prefix}-show`}>
          {parts.length ? t(where === 'sheet' ? 'parts.showSheet' : 'parts.show3d') : t('ready.show')}
        </button>
        {split && (
          // milestone 184: a plywood board too big for its sheet, cut into pieces joined by puzzle keys
          <button onClick={() => useStore.getState().apply((x) => void keySplit(x, i))} title={t('ready.keySplitHelp')} data-testid={`${prefix}-key-split`}>
            {t('ready.keySplit')}
          </button>
        )}
        {fixable && preview?.ok !== false && (
          <button className="primary" onClick={() => useStore.getState().fix(i)} data-testid={`${prefix}-fix`}>
            {t(fixLabel(i))}
          </button>
        )}
        {!fixable && fallback && (
          <button onClick={() => (show(), fallback(i))} data-testid={`${prefix}-workshop`}>
            {t('ready.noFix')}
          </button>
        )}
      </span>
    </li>
  );
}
