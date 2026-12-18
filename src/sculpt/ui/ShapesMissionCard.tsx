// On-stage guided mission card for Build-from-shapes math missions.
// Renders in `.stage-corner` across 3D, Make, and Cut Plan views.
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { produce } from 'immer';
import { useStore, useT } from '../../store/store';
import { translate } from '../../i18n';
import { askConfirm } from '../../ui/AppDialog';
import { Icon } from '../../ui/icons';
import { kernelNow, onKernel } from '../kernel';
import { CARDSTOCK_MATERIAL } from '../../model/materials';
import {
  filterShapesMissions,
  isShapesMissionId,
  startShapesMission,
  type ShapesMissionMeta,
} from '../missionDefs';
import { evaluateMathAnswer, shapesMissionState } from '../missions';
import { MissionArtSvg } from './MissionArtSvg';

/** Reusable compact picker for starting or switching between Shapes math missions. */
export function ShapesMissionPicker({
  currentId,
  onPick,
  onFree,
  compact,
}: {
  currentId?: string | null;
  onPick: (id: string) => void;
  onFree?: () => void;
  compact?: boolean;
}) {
  const t = useT();
  const offered = useStore((s) => s.viewPrefs.missions);
  const matKind = useStore((s) => s.design.material.kind);
  const [showMore, setShowMore] = useState(false);
  const list = useMemo<ShapesMissionMeta[]>(
    () => filterShapesMissions(offered, matKind),
    [offered, matKind],
  );
  const defaultList = list.filter((m) => m.tier === 'default');
  const moreList = list.filter((m) => m.tier === 'more');
  const row = (m: ShapesMissionMeta) => (
    <button
      key={m.id}
      type="button"
      role="menuitem"
      className={m.id === currentId ? 'sm-pick-row on' : 'sm-pick-row'}
      onClick={() => onPick(m.id)}
      data-testid={`sm-pick-${m.id}`}
    >
      <MissionArtSvg id={m.id} className="sm-pick-svg" />
      <span className="sm-pick-title">{t(m.title)}</span>
      <span className={`sm-level-badge mini lv-${m.level}`}>{t(`sm.level.${m.level}` as 'sm.level.elementary')}</span>
    </button>
  );
  return (
    <div className={compact ? 'sm-picker compact' : 'sm-picker'} role="menu" data-testid="shapes-mission-picker">
      {defaultList.map(row)}
      {moreList.length > 0 && (
        <>
          <button
            type="button"
            className="sm-pick-row sm-pick-more"
            aria-expanded={showMore}
            onClick={() => setShowMore((v) => !v)}
            data-testid="sm-picker-more"
          >
            {showMore ? t('sm.lessMissions') : t('sm.moreMissions', { n: moreList.length })}
          </button>
          {showMore && moreList.map(row)}
        </>
      )}
      {onFree && (
        <button type="button" role="menuitem" className="sm-pick-row sm-pick-free" onClick={onFree} data-testid="sm-pick-free">
          {t('sm.exitToFree')}
        </button>
      )}
    </div>
  );
}

/** Switch the active design to a shapes mission (confirming if shapes already exist). */
export async function switchToShapesMission(id: string) {
  const s = useStore.getState();
  const hasWork = (s.design.sculpt?.order.length ?? 0) > 0;
  if (hasWork && !(await askConfirm(translate(s.lang, 'sm.confirmSwitch')))) {
    return;
  }
  const mat = s.design.material.kind === 'card' ? s.design.material : CARDSTOCK_MATERIAL;
  s.replaceDesign(startShapesMission(id, mat), false);
  s.enterBlank();
}

export function ShapesMissionCard() {
  const t = useT();
  const live = useStore((s) => s.design);
  const d = useDeferredValue(live);
  const [ready, setReady] = useState(() => !!kernelNow());
  const [open, setOpen] = useState(true);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2 | 3>(0);
  const [input, setInput] = useState(() => live.mission?.answers?.math ?? '');
  const [feedback, setFeedback] = useState<{ ok: boolean; key: string } | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  const missionId = live.mission?.id;

  useLayoutEffect(() => {
    const el = cardRef.current;
    const mainEl = el?.closest('.main');
    if (!mainEl) return;
    const measure = () => {
      const main = mainEl.getBoundingClientRect();
      const rail = document.querySelector('.rail')?.getBoundingClientRect();
      const sidebar = document.querySelector('.shapes-sidebar')?.getBoundingClientRect();
      const outliner = document.querySelector('.shapes-outliner')?.getBoundingClientRect();
      const topEnd = Math.max(
        rail?.height ? rail.bottom : main.top,
        sidebar?.height ? sidebar.bottom : main.top,
      );
      const outlinerH = outliner?.height ? outliner.height + 8 : 0;
      setRoom(Math.max(150, main.bottom - 16 - outlinerH - (topEnd + 12)));
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(mainEl);
    const observePeers = () => {
      const rail = document.querySelector('.rail');
      const sidebar = document.querySelector('.shapes-sidebar');
      const outliner = document.querySelector('.shapes-outliner');
      if (rail) ro?.observe(rail);
      if (sidebar) ro?.observe(sidebar);
      if (outliner) ro?.observe(outliner);
    };
    observePeers();
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
      observePeers();
      measure();
    });
    mo?.observe(mainEl, { childList: true });
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open, switcherOpen, missionId]);

  useEffect(() => {
    if (ready) return;
    return onKernel(() => setReady(true));
  }, [ready]);

  // Reset local card UI when switching missions
  useEffect(() => {
    setHintLevel(0);
    setFeedback(null);
    setSwitcherOpen(false);
    setInput(useStore.getState().design.mission?.answers?.math ?? '');
  }, [missionId]);

  const st = useMemo(() => {
    if (!isShapesMissionId(d.mission?.id)) return null;
    const k = ready ? kernelNow() : null;
    try {
      return shapesMissionState(k, d);
    } catch {
      return null;
    }
  }, [ready, d]);

  if (!st) return null;

  const { mission, goals, stars, done, math, ctx } = st;
  const activeGoalId = goals.find((g) => !g.ok)?.goal.id;
  const maxHints = mission.hints.length;
  const nextHint = () => setHintLevel((h) => (h >= maxHints ? 0 : ((h + 1) as 0 | 1 | 2 | 3)));

  const submitAnswer = (raw: string) => {
    const res = evaluateMathAnswer(math.def, raw, ctx);
    setFeedback({ ok: res.ok, key: res.feedbackKey });
    // Save answer & solved flag into design.mission without pushing to undo stack
    const cur = useStore.getState().design;
    if (!cur.mission) return;
    const next = produce(cur, (x) => {
      if (!x.mission) return;
      x.mission.answers = { ...(x.mission.answers ?? {}), math: raw };
      if (res.ok) {
        const s = new Set(x.mission.solved ?? []);
        s.add('math');
        x.mission.solved = [...s];
      }
    });
    useStore.setState({ design: next });
  };

  const exitMission = () => {
    const cur = useStore.getState().design;
    if (!cur.mission) return;
    const next = produce(cur, (x) => {
      delete x.mission;
    });
    useStore.setState({ design: next });
    setSwitcherOpen(false);
  };

  const toggleFoldTested = () => {
    const cur = useStore.getState().design;
    if (!cur.mission) return;
    const next = produce(cur, (x) => {
      if (!x.mission) return;
      x.mission.foldTested = !x.mission.foldTested;
    });
    useStore.setState({ design: next });
  };
  const foldTested = !!live.mission?.foldTested;

  const hintBtnLabel =
    hintLevel === 0
      ? t('sm.hint.show1')
      : hintLevel < maxHints
        ? t('sm.hint.showNext', { n: hintLevel + 1 })
        : t('sm.hint.hide');

  return (
    <aside
      ref={cardRef}
      className="card shapes-mission-card"
      style={room ? ({ '--mission-room': `${room}px` } as React.CSSProperties) : undefined}
      aria-label={t('mission.label')}
      data-testid="shapes-mission-card"
      data-mission={mission.id}
      data-stars={stars}
      data-done={done}
    >
      <div className="sm-head">
        <MissionArtSvg id={mission.id} className="sm-card-svg" />
        <div className="sm-head-main">
          <span className={`sm-level-badge mini lv-${mission.level}`}>{t(`sm.level.${mission.level}` as 'sm.level.elementary')}</span>
          <h4 className="sm-title">{t(mission.title)}</h4>
        </div>
        <div className="sm-head-right">
          <span
            className="stars"
            title={t('mission.stars', { n: stars })}
            aria-label={t('mission.stars', { n: stars })}
            data-testid="shapes-mission-stars"
          >
            {'★'.repeat(stars)}
            {'☆'.repeat(3 - stars)}
          </span>
        </div>
      </div>

      <div className="sm-toolbar">
        <button
          type="button"
          className="link"
          onClick={() => setSwitcherOpen((v) => !v)}
          aria-expanded={switcherOpen}
          data-testid="shapes-mission-switch"
        >
          {t('sm.switch')}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => setOpen((v) => !v)}
          data-testid="shapes-mission-toggle"
        >
          {open ? t('mission.hide') : t('mission.show')}
        </button>
      </div>

      {switcherOpen && (
        <ShapesMissionPicker
          currentId={mission.id}
          compact
          onPick={(id) => {
            setSwitcherOpen(false);
            if (id !== mission.id) void switchToShapesMission(id);
          }}
          onFree={exitMission}
        />
      )}

      {open && (
        <div className="sm-body">
          <p className="sm-desc">{t(mission.description)}</p>

          <ul className="sm-goals">
            {goals.map((g) => (
              <li
                key={g.goal.id}
                className={g.ok ? 'ok' : g.goal.id === activeGoalId ? 'active' : ''}
                data-testid={`sm-goal-${g.goal.id}`}
                data-ok={g.ok}
              >
                <span className="mark">{g.ok ? '✓' : ''}</span>
                <span className="sm-goal-text">{t(g.goal.label, g.vars)}</span>
                {g.progress && (
                  <span className="sm-goal-prog" dir="ltr">
                    {g.progress}
                  </span>
                )}
                {!g.ok && g.goal.id === activeGoalId && g.howKey && (
                  <p className="sm-goal-how" data-testid={`sm-how-${g.goal.id}`}>
                    {t(g.howKey)}
                  </p>
                )}
              </li>
            ))}
          </ul>

          {/* Progressive hints */}
          <div className="sm-hints">
            <button
              type="button"
              className="link sm-hint-btn"
              onClick={nextHint}
              data-testid="mission-hint-btn"
            >
              <Icon name="info" size={13} /> {hintBtnLabel}
            </button>
            {hintLevel > 0 && (
              <ol className="sm-hint-list" data-testid="mission-hints">
                {mission.hints.slice(0, hintLevel).map((hk) => (
                  <li key={hk}>{t(hk)}</li>
                ))}
              </ol>
            )}
          </div>

          {/* Interactive Math Check-In */}
          <div className={`sm-math${math.solved ? ' solved' : ''}`} data-testid="math-check-box">
            <div className="sm-math-head">
              <strong>{t('math.title')}</strong>
              {math.solved && (
                <span className="sm-math-ok" data-testid="math-check-solved">
                  ✓ {t('math.solved')}
                </span>
              )}
            </div>
            <p className="sm-math-prompt">{t(math.def.prompt)}</p>
            {!math.expectedReady && !math.solved && (
              <p className="sm-math-lock" data-testid="math-check-lock">
                {t('math.fb.notReady')}
              </p>
            )}

            {math.def.kind === 'numeric' ? (
              <form
                className="sm-math-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitAnswer(input);
                }}
              >
                <input
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t('math.placeholder')}
                  aria-label={t('math.title')}
                  data-testid="math-check-input"
                />
                <span className="sm-math-unit">{t(math.def.unit)}</span>
                <button
                  type="submit"
                  className="primary sm-math-go"
                  data-testid="math-check-submit"
                >
                  {t('math.check')}
                </button>
              </form>
            ) : (
              <div className="sm-math-choices" role="radiogroup" aria-label={t(math.def.prompt)}>
                {math.def.choices.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    role="radio"
                    aria-checked={input === c.value}
                    className={input === c.value ? 'on' : ''}
                    onClick={() => setInput(c.value)}
                    data-testid={`math-choice-${c.value}`}
                  >
                    {t(c.label)}
                  </button>
                ))}
                <button
                  type="button"
                  className="primary sm-math-go"
                  disabled={!input}
                  onClick={() => submitAnswer(input)}
                  data-testid="math-check-submit"
                >
                  {t('math.check')}
                </button>
              </div>
            )}

            {feedback && (
              <p
                className={`sm-math-fb ${feedback.ok ? 'ok' : 'err'}`}
                role="status"
                data-testid="math-check-feedback"
                data-ok={feedback.ok}
              >
                {t(feedback.key as 'math.fb.correct')}
              </p>
            )}
          </div>

          {/* Physical Fold & Test verification step */}
          <div className={`sm-fold-test${foldTested ? ' done' : ''}`} data-testid="sm-fold-test">
            <div className="sm-fold-head">
              <Icon name="fold" size={14} />
              <strong>{t('sm.foldTest.title')}</strong>
            </div>
            <p className="sm-fold-desc">{t(mission.foldTest)}</p>
            <label className="check sm-fold-check">
              <input
                type="checkbox"
                checked={foldTested}
                onChange={toggleFoldTested}
                data-testid="sm-fold-test-check"
              />
              <span>{t(foldTested ? 'sm.foldTest.done' : 'sm.foldTest.mark')}</span>
            </label>
          </div>

          {done && (
            <p className="done sm-done" data-testid="shapes-mission-done">
              {t('mission.done')}
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
