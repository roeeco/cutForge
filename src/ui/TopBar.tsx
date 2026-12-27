import { projectDesigns, projectOf, storeDesign } from '../store/persist';
import { profileById } from '../model/boards';
import { openProjectFile } from './openFile';
import { migrateDesign } from '../model/serialize';
import { useEffect, useRef, useState } from 'react';
import { SubmitDialog } from './SubmitDialog';
import { useStore, useT } from '../store/store';
import { duplicateDesign, createDesign } from '../model/ops';
import { serializeProject, serializeProjectGroup } from '../model/serialize';
import { downloadText, safeName } from './download';
import { Icon, Logo } from './icons';
import { ReadyBadge } from '../easy/ReadyBadge';
import { navigateSculptStep } from './steps';
import { isStaleOrUnmade } from '../make/can';
import { EditNote } from './EditNote';
import { useFeature } from '../easy/features';
import { TOUR_OFFERED, startTourConfirmed } from '../tour/TourNudge';
import { isSculpture } from '../sculpt/ops';
import { SketchTopBar } from './SketchTopBar';
import { StepTabs } from './StepTabs';
import { LevelSwitch } from './LevelSwitch';

export function TopBar() {
  const mode = useStore((x) => x.viewPrefs.mode ?? 'workshop');
  const guided = mode === 'guided';
  // the material pill opens the drawer, which Guided keeps closed (its board is chosen with the thing)
  const drawer = useFeature('drawer') !== 'hide';
  const t = useT();
  const s = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // narrow windows (BUGFIX_PLAN U1): the less-used items move into a ⋯ menu
  const [more, setMore] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const [histOpen, setHistOpen] = useState(false);
  const histRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!histOpen) return;
    const close = (e: PointerEvent) => !histRef.current?.contains(e.target as Node) && setHistOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setHistOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', key);
    };
  }, [histOpen]);
  useEffect(() => {
    if (!more) return;
    const close = (e: PointerEvent) => !moreRef.current?.contains(e.target as Node) && setMore(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMore(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', key);
    };
  }, [more]);
  const d = s.design;
  const sketching = s.view === 'sketch' && !!s.sketch;
  const builtIn = profileById(d.material.id);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', key);
    };
  }, [menu]);
  const open = (f: File) => openProjectFile(f, t);
  const item = (fn: () => void) => () => {
    setMenu(false);
    fn();
  };
  const saveIcon = s.saveState === 'failed' || s.saveState === 'paused' ? 'alert' : s.saveState === 'saving' ? 'saving' : 'saved';
  const saveText = s.saveState === 'saving' ? t('top.saving') : s.saveState === 'failed' ? t('top.saveFailed') : s.saveState === 'paused' ? t('top.savePaused') : t('top.saved');
  const undoLabel = s.pastLabels[s.pastLabels.length - 1];
  const redoLabel = s.futureLabels[0];
  const curIdx = s.past.length;
  const totalSteps = curIdx + 1 + s.future.length;
  const hasHistory = totalSteps > 1;
  const allLabels = [...s.pastLabels, ...s.futureLabels];
  const undoTitle = undoLabel ? `${t('top.undo')}: ${undoLabel} (Ctrl+Z)` : 'Ctrl+Z';
  const redoTitle = redoLabel ? `${t('top.redo')}: ${redoLabel} (Ctrl+Shift+Z)` : 'Ctrl+Shift+Z';
  return (
    // one bar at every level (ONE_FRAME_PLAN.md U6): logo, name, material, level, steps, badge, undo and redo, Download
    <header className={guided ? 'topbar g-topbar' : 'topbar'} inert={s.needsMaterial || undefined} data-testid={guided ? 'g-topbar' : 'topbar'}>
      {/* the logo takes you to the welcome screen, as in Guided; the open design stays open and saved */}
      <button className="ghost brand brand-home" onClick={() => useStore.setState({ needsMaterial: true })} title={t('g.home')} aria-label={t('g.home')} data-testid="brand-home">
        <Logo />
        <span className="brand-word">{t('app.name')}</span>
      </button>
      <span className="sep" />
      <div className="proj" ref={menuRef}>
        <input
          className="design-name"
          aria-label={t('top.designName')}
          placeholder={t('top.untitled')}
          value={d.name}
          onChange={(e) => s.preview((dd) => void (dd.name = e.target.value))}
          onBlur={() => s.commit()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            e.stopPropagation();
          }}
          dir="auto"
        />
        <button className="ghost icon-btn" aria-haspopup="menu" aria-expanded={menu} aria-label={t('top.projectMenu')} title={t('top.projectMenu')} onClick={() => setMenu((m) => !m)} data-testid="project-menu">
          <Icon name="chevDown" />
        </button>
        {menu && (
          <div className="menu" role="menu">
            <button
              role="menuitem"
              onClick={item(() => {
                // the open design stays in the library (milestone 86): nothing to confirm
                useStore.getState().replaceDesign(createDesign(d.material), true);
              })}
              data-testid="new-design"
            >
              <Icon name="file" /> {t('top.new')}
            </button>
            {!s.viewPrefs.modeLocked && <button role="menuitem" onClick={item(() => { location.hash = '#/popup'; })} data-testid="menu-popup">
              <Icon name="fold" /> {t('popup.title')}
            </button>}
            {!s.viewPrefs.modeLocked && <button role="menuitem" onClick={item(() => { location.hash = '#/automata'; })} data-testid="menu-automata">
              <Icon name="gear" /> {t('automata.title')}
            </button>}
            <button role="menuitem" onClick={item(() => useStore.setState({ needsMaterial: true, startAtDesigns: true }))} data-testid="menu-designs">
              <Icon name="open" /> {t('lib.menu')}
            </button>
            <button
              role="menuitem"
              onClick={item(async () => {
                const c = duplicateDesign(d, t('lib.copySuffix'));
                await storeDesign(c).catch(() => undefined);
                useStore.getState().replaceDesign(c, false);
              })}
              data-testid="menu-duplicate"
            >
              <Icon name="copy" /> {t('lib.duplicate')}
            </button>
            {/* the first-use tour (milestone 43): the same confirm as New design guards the current work */}
            {TOUR_OFFERED && !(s.viewPrefs.modeLocked && mode === 'quick') && (
              <button role="menuitem" onClick={item(() => startTourConfirmed())} data-testid="menu-tour">
                <Icon name="play" /> {t('top.tour')}
              </button>
            )}
            <button role="menuitem" onClick={item(() => fileRef.current?.click())}>
              <Icon name="open" /> {t('top.openProject')}
            </button>
            <button role="menuitem" onClick={item(() => downloadText(`${safeName(d.name)}.cutforge.json`, serializeProject(d), 'application/json'))} data-testid="save-project">
              <Icon name="save" /> {t('top.saveProject')}
            </button>
            <button
              role="menuitem"
              onClick={item(async () => {
                // the design's whole project in one file (milestone 87); a design in no project is saved alone
                const pj = await projectOf(d.id).catch(() => null);
                if (!pj) return downloadText(`${safeName(d.name)}.cutforge.json`, serializeProject(d), 'application/json');
                const raws = await projectDesigns(pj.id);
                const designs = raws.map((r) => migrateDesign(r)).map((x) => (x.id === d.id ? d : x));
                downloadText(`${safeName(pj.name)}.cutforge.json`, serializeProjectGroup(pj.name, designs), 'application/json');
              })}
              data-testid="save-whole-project"
            >
              <Icon name="save" /> {t('proj.saveWhole')}
            </button>
            <hr />
            <button role="menuitem" className="muted" onClick={item(() => (location.hash = '#/teacher'))} data-testid="open-teacher">
              <Icon name="teacher" /> {t('teach.open')}
            </button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".json,.cutforge.json,application/json"
          hidden
          data-testid="open-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) open(f);
            e.target.value = '';
          }}
        />
      </div>
      {drawer && (
        <button className="mat-pill" onClick={() => s.set({ drawerOpen: true })} aria-label={t('drawer.open')} title={t('drawer.open')} data-testid="material-pill">
          <span className={`swatch ${d.material.kind}`} />
          <span className="mat-name">{builtIn ? t(builtIn.nameKey as 'mat.ply3') : t('mat.customNamed', { mm: d.material.thickness })}</span>
          <Icon name="chevDown" size={16} />
        </button>
      )}
      {/* the level, the same three at every level (milestone 140; U6: as segments where they fit) */}
      <LevelSwitch />
      <div className="spacer" />
      {sketching ? <SketchTopBar /> : <StepTabs />}
      <div className="spacer" />
      <span className="ready-anchor">
        {/* one finish (ONE_FRAME_PLAN.md U10): the same badge at every level, always */}
        <ReadyBadge />
        <EditNote />
      </span>
      {!sketching && (
        <span className="undo-pair" ref={histRef}>
          <button className="ghost icon-btn" onClick={s.undo} disabled={!s.past.length} title={undoTitle} aria-label={t('top.undo')} data-testid="undo">
            <Icon name="undo" />
            {guided && <span className="word">{t('g.undo')}</span>}
          </button>
          <button className="ghost icon-btn" onClick={s.redo} disabled={!s.future.length} title={redoTitle} aria-label={t('top.redo')} data-testid="redo">
            <Icon name="redo" />
            {guided && <span className="word">{t('g.redo')}</span>}
          </button>
          <button
            className={`ghost icon-btn${histOpen ? ' on' : ''}`}
            onClick={() => setHistOpen((v) => !v)}
            disabled={!hasHistory}
            aria-expanded={histOpen}
            aria-label={t('hist.title')}
            title={t('hist.title')}
            data-testid="history-toggle"
          >
            <Icon name="history" />
          </button>
          {histOpen && hasHistory && (
            <div className="menu history-pop" role="dialog" aria-label={t('hist.title')} dir="auto" data-testid="history-popover">
              <div className="history-head">
                <strong>{t('hist.title')}</strong>
                <span className="note">{t('hist.stepOf', { cur: curIdx + 1, total: totalSteps })}</span>
              </div>
              <input
                type="range"
                min={0}
                max={totalSteps - 1}
                value={curIdx}
                onChange={(e) => s.jumpHistory(Number(e.target.value))}
                aria-label={t('hist.scrubber')}
                data-testid="history-scrubber"
              />
              <ol className="history-list">
                {Array.from({ length: totalSteps }, (_, i) => {
                  const active = i === curIdx;
                  const isFuture = i - curIdx >= 1;
                  const label = i === 0 ? t('hist.start') : allLabels[i - 1] || t('hist.edit');
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        className={`${active ? 'on' : ''}${isFuture ? ' future' : ''}`}
                        aria-current={active ? 'step' : undefined}
                        onClick={() => s.jumpHistory(i)}
                        data-testid={`history-step-${i}`}
                      >
                        <span className="hist-idx">{i + 1}</span>
                        <span className="hist-lbl">{label}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </span>
      )}
      <span className={`save-state ${s.saveState}`} role="status" title={saveText} aria-label={saveText} data-testid="save-state">
        {s.saveState !== 'idle' && <Icon name={saveIcon} />}
        <span className="sr-only">{s.saveState !== 'idle' ? saveText : ''}</span>
      </span>
      <button className="primary dl-btn" onClick={() => navigateSculptStep('export')} title={t('top.download')} aria-label={t('top.download')} data-testid="open-export">
        <span className="full">{t('top.download')}</span>
        <span className="short">{t('top.downloadShort')}</span>
      </button>
      {submitOpen && <SubmitDialog onClose={() => setSubmitOpen(false)} />}
      {/* Submit and the language: in ⋯ at every width (the editor review, 20 November) */}
      <div className="more-wrap" ref={moreRef}>
        <button className="ghost icon-btn" aria-haspopup="menu" aria-expanded={more} aria-label={t('top.more')} title={t('top.more')} onClick={() => setMore((m) => !m)} data-testid="top-more">
          <Icon name="more" />
        </button>
        {more && (
          <div className="menu more-menu" role="menu">
            {/* the grow tutorial again (25 December 2026): on a practice board, so nothing of this design to ask about */}
            {mode === 'workshop' && !s.tour && !isSculpture(d) && (
              <button role="menuitem" onClick={() => (setMore(false), s.startGrowTour())} data-testid="menu-grow-tour">
                <Icon name="grow" /> {t('top.growTour')}
              </button>
            )}
            <button role="menuitem" onClick={() => { setMore(false); if (isStaleOrUnmade(s.design)) navigateSculptStep('export'); else setSubmitOpen(true); }} data-testid="open-submit">
              <Icon name="send" /> {t('sub.button')}
            </button>
            <hr />
            <button role="menuitem" onClick={() => (setMore(false), s.setLang(s.lang === 'en' ? 'he' : 'en'))} lang={s.lang === 'en' ? 'he' : 'en'} data-testid="more-lang">
              {t('lang.toggle')}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
