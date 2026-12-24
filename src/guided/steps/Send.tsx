// Send (milestone 109, GUIDED_MODE.md §3.5): the sheet as the laser will cut it (a picture), the check in plain
// words with *Fix*, *Use less board*, the mission's goals, *Watch it go together*, and one button: *Send to my
// teacher* with a class, else *Download the file*. The button waits until the check is clear.
import { cutDesign } from '../../templates/optimise';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { useStore, useT } from '../../store/store';
import type { Design } from '../../model/types';
import type { MsgKey } from '../../i18n';
import { validate, type Issue } from '../../model/validate';
import { issueVars } from '../../model/names';
import { blocking, canFix, fixIssue } from '../../easy/fix';
import { missionState } from '../../easy/missions';
import { sheetUse } from '../../easy/sheet';
import { playAssembly } from '../../easy/assemble';
import { workshopOnly, setMode } from '../../easy/mode';
import { lessBoard } from '../../ui/SplitUI';
import { printPlan } from '../../ui/printPlan';
import { downloadCutSvg, shareCutSvg } from '../../export/files';
import { NAME_KEY, CODE_KEY, errKeyOf, lookupClass, profileMismatch, remember, submitDesign, switchToClassMaterial } from '../../net/submit';
import type { ClassInfo } from '../../net/api';
import { MATERIALS } from '../../model/materials';
import { Icon } from '../../ui/icons';
import { Disclosure } from '../../ui/Section';
import { SideSheet } from '../SideSheet';
import { AddBar } from '../../ui/AddBar';
import { Bare, BareBar } from './Decorate';
import { guidedApply } from '../apply';
import { shown, useFeature } from '../../easy/features';
import { liveReadyOf, readyOf, type Ready } from '../../easy/ready';
import { isStaleOrUnmade } from '../../make/can';
import { navigateSculptStep } from '../../ui/steps';

/** The blocking problems now. */
export const blockers = (d: Design) => validate(cutDesign(d)).filter(blocking);

function CheckList({ d, readyState }: { d: Design; readyState: Ready }) {
  const t = useT();
  const locked = useStore((s) => !!s.viewPrefs.modeLocked);
  const list = useMemo(() => blockers(d), [d]);
  const staleOrUnmade = isStaleOrUnmade(d);
  if (!list.length && !staleOrUnmade && !readyState.kerfErrors.length)
    return (
      <p className="g-ready ok-text" data-testid="g-ready" data-ok="true">
        {t('g.send.ready')}
      </p>
    );
  const words = (i: Issue) => {
    const v = issueVars(d, i, t);
    return canFix(i) ? t(`g.${i.key}` as MsgKey, { ...v, part: v.panel ?? '' }) : t('g.send.askTeacher');
  };
  return (
    <ul className="g-check" data-testid="g-ready" data-ok="false">
      {staleOrUnmade && (
        <li data-testid="g-issue-stale">
          <span dir="auto">{t(readyState.output === 'empty-shapes' ? 'g.send.emptyShapes' : 'g.send.stale')}</span>
        </li>
      )}
      {readyState.kerfErrors.map((e, k) => (
        <li key={`kerf-${k}`} data-testid="g-issue-kerf">
          <span dir="auto">{t('g.send.fitError', { part: d.panels[e.panelId ?? e.pieceKey]?.name ?? e.pieceKey })}</span>
        </li>
      ))}
      {list.map((i, k) => (
        <li key={k} data-testid={`g-issue-${i.key}`}>
          <span dir="auto">{words(i)}</span>
          {canFix(i) ? (
            <button className="primary" onClick={() => guidedApply((x) => void fixIssue(x as Design, i))} data-testid={`g-fix-${i.key}`}>
              {t('g.send.fix')}
            </button>
          ) : (
            !locked && (
              <button onClick={() => setMode(d.order.some((id) => workshopOnly(d, id)) ? 'workshop' : 'quick')} data-testid="g-open-more">
                {t('g.send.openMore')}
              </button>
            )
          )}
        </li>
      ))}
    </ul>
  );
}

function Mission({ d }: { d: Design }) {
  const t = useT();
  const st = useMemo(() => missionState(d), [d]);
  if (!st) return null;
  return (
    <div className="subsection g-goals" data-testid="g-goals" data-stars={st.stars}>
      <h4>
        {t('g.send.mission')} <span className="stars">{'★'.repeat(st.stars) + '☆'.repeat(3 - st.stars)}</span>
      </h4>
      <ul>
        {st.goals.map((g) => (
          <li key={g.goal.id} className={g.ok ? 'ok' : ''}>
            <span className="mark">{g.ok ? '✓' : ''}</span> {t(g.goal.label, g.goal.vars)}
          </li>
        ))}
      </ul>
    </div>
  );
}

type Sending = { kind: 'idle' } | { kind: 'name' } | { kind: 'sending' } | { kind: 'switch'; cls: ClassInfo } | { kind: 'sent' } | { kind: 'downloaded' } | { kind: 'error'; key: MsgKey };

/**
 * *Send to my teacher*: the class's own submission (`submitDesign`), so a send goes only where a class code lets it
 * (the owner, 11 December 2026: *"lay on the send to class implementation - this way sends are walled by provided class
 * code"*). Pressed, it opens into who made it, what it is and the class code; the teacher downloads it as
 * *name-project*. With no code yet, *Download* first and *Send to my class* beside it.
 */
function SendButton({ ready, share = false }: { ready: boolean; share?: boolean }) {
  const t = useT();
  const [code, setCode] = useState(() => remember(CODE_KEY));
  const [name, setName] = useState(() => remember(NAME_KEY));
  // the project's name: the design's until typed over
  const [title, setTitle] = useState<string | null>(null);
  const dName = useStore((s) => s.design.name ?? '');
  // a class link brings the code: the fields show at once while a name is missing, and stay while it is typed
  const [open, setOpen] = useState(() => !!code && !name);
  const [state, setState] = useState<Sending>({ kind: 'idle' });
  const first = useRef<HTMLInputElement>(null);
  const kiss = { kissUp: t('export.kissUp'), kissUpShort: t('export.kissUpShort') };
  const form = open;
  const send = async (design: Design) => {
    setState({ kind: 'sending' });
    const r = await submitDesign({ code, name, title: (title ?? design.name ?? '').trim(), design });
    setState(r.ok ? { kind: 'sent' } : { kind: 'error', key: errKeyOf(r.error) });
  };
  const expand = () => {
    setOpen(true);
    setState({ kind: 'idle' });
    requestAnimationFrame(() => first.current?.focus());
  };
  const go = async () => {
    if (!form) return expand();
    if (!name.trim()) return setState({ kind: 'name' });
    if (!code.trim() || !(title ?? useStore.getState().design.name ?? '').trim()) return;
    remember(NAME_KEY, name.trim());
    remember(CODE_KEY, code.trim().toUpperCase());
    setState({ kind: 'sending' });
    const c = await lookupClass(code.trim().toUpperCase());
    if (!c.ok) return setState({ kind: 'error', key: errKeyOf(c.error) });
    const d = useStore.getState().design;
    if (isStaleOrUnmade(d)) return;
    if (profileMismatch(c.cls, d)) return setState({ kind: 'switch', cls: c.cls });
    await send(d);
  };
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Enter') void go();
  };
  const matName = (m: ClassInfo['material']) => (m ? (MATERIALS.some((b) => b.nameKey === m.nameKey) ? t(m.nameKey as 'mat.ply3') : t('mat.customNamed', { mm: m.thickness })) : '');
  const download = (
    <button
      className={`g-big${code || form ? '' : ' primary'}`}
      disabled={!ready}
      onClick={async () => {
        const live = liveReadyOf();
        if (!live.ok || live.empty) return;
        // on a phone the share sheet, where it is offered (to save the file or send it on), else a download
        const how = share ? await shareCutSvg(live.d, kiss) : (downloadCutSvg(live.d, kiss) ? 'downloaded' : 'cancelled');
        if (how !== 'cancelled') setState({ kind: 'downloaded' });
      }}
      data-testid="g-download"
    >
      <Icon name={share ? 'send' : 'download'} /> {t(share ? 'g.send.share' : 'g.send.download')}
    </button>
  );
  const teacher = (
    <button className="primary g-big" disabled={!ready || state.kind === 'sending' || (form && (!code.trim() || !name.trim() || !(title ?? dName).trim()))} onClick={() => void go()} data-testid="g-send-teacher">
      <Icon name="send" /> {state.kind === 'sending' ? t('g.send.sending') : t('g.send.toTeacher')}
    </button>
  );
  return (
    <div className="g-send" data-testid="g-send">
      {!code && !form && download}
      {form && (
        <form
          className="g-send-form"
          data-testid="g-send-form"
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          <h4>
            <Icon name="send" /> {t('g.send.toTeacher')}
          </h4>
          <label className="field">
            <span>{t('g.send.askName')}</span>
            <input ref={first} value={name} dir="auto" maxLength={40} autoComplete="name" aria-invalid={state.kind === 'name' || undefined} onChange={(e) => setName(e.target.value)} onKeyDown={keys} data-testid="g-send-name" />
          </label>
          <label className="field">
            <span>{t('g.send.project')}</span>
            <input value={title ?? dName} dir="auto" maxLength={80} onChange={(e) => setTitle(e.target.value)} onKeyDown={keys} data-testid="g-send-project" />
          </label>
          <label className="field">
            <span>{t('g.send.code')}</span>
            <input value={code} dir="ltr" maxLength={10} autoComplete="off" autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={keys} data-testid="g-send-code" />
          </label>
        </form>
      )}
      {state.kind === 'switch' && (
        <div className="warn" data-testid="g-send-switch">
          <p>{t('g.send.switchMaterial', { material: matName(state.cls.material) })}</p>
          <div className="g-row">
            <button
              className="primary"
              onClick={() => {
                const st = useStore.getState();
                const next = switchToClassMaterial(st.design, state.cls.material!);
                st.apply((x) => void Object.assign(x, JSON.parse(JSON.stringify(next))));
                // the check runs again on the switched design; sending waits for it
                if (blockers(useStore.getState().design).length) return setState({ kind: 'idle' });
                void send(useStore.getState().design);
              }}
              data-testid="g-send-switch-yes"
            >
              {t('g.send.switch')}
            </button>
            <button onClick={() => void send(useStore.getState().design)} data-testid="g-send-switch-no">
              {t('g.send.keep')}
            </button>
          </div>
        </div>
      )}
      {state.kind === 'sent' && (
        <p className="ok-text" role="status" data-testid="g-sent">
          {t('g.send.sent')}
        </p>
      )}
      {state.kind === 'downloaded' && <p className="ok-text">{t('g.send.downloaded')}</p>}
      {state.kind === 'name' && (
        <p className="warn-text" role="alert">
          {t('g.send.askName')}
        </p>
      )}
      {state.kind === 'error' && (
        <p className="warn-text" role="alert" data-testid="g-send-error">
          {t(state.key)}
        </p>
      )}
      {!ready && <p className="note">{t('g.send.waits')}</p>}
      {code || form ? (
        teacher
      ) : (
        <button className="g-big" disabled={!ready} onClick={expand} data-testid="g-have-code">
          <Icon name="send" /> {t('g.send.toClass')}
        </button>
      )}
      <div className="g-row g-send-more">
        {open && !remember(CODE_KEY) && (
          <button className="link" onClick={() => setOpen(false)} data-testid="g-send-cancel">
            {t('g.send.cancel')}
          </button>
        )}
        <button className="link" onClick={() => navigateSculptStep('export')} data-testid="g-more-download">
          {t('g.send.moreOptions')}
        </button>
      </div>
    </div>
  );
}

/** `bare` (the phone's wizard): without Guided's side sheet, its add bar as a row above; *Download* shares. */
/** `sheetView`: offer *Show the sheet* (the cut plan on the stage); the phone draws the sheet itself instead. */
export function Send({ bare = false, sheetView = true }: { bare?: boolean; sheetView?: boolean } = {}) {
  const t = useT();
  const live = useStore((s) => s.design);
  const d = useDeferredValue(live);
  const view = useStore((s) => s.view);
  const lang = useStore((s) => s.lang);
  const foldT = useStore((s) => s.foldT);
  const flat = view === '3d' && foldT < 0.5;
  const readyState = useMemo(() => ({ d, ...readyOf(d) }), [d]);
  const ready = readyState.ok && !readyState.empty;
  const use = useMemo(() => sheetUse(cutDesign(d)), [d]);
  const [less, setLess] = useState<number | null>(null);
  const printable = shown(useFeature('export.spec'));
  const Wrap = bare ? Bare : SideSheet;
  return (
    <>
      {bare && <BareBar>{addButtons()}</BareBar>}
      <Wrap>
        <div className="subsection" data-testid="g-check">
          <h4>{t('g.send.title')}</h4>
          <CheckList d={d} readyState={readyState} />
          <p className="note" data-testid="g-sheets">
            {use.sheets === 1 ? t('g.send.sheet1') : t('g.send.sheets', { n: use.sheets })}
          </p>
          {use.sheets > 1 && cutDesign(d) === d && (
            <button onClick={() => setLess(lessBoard().now)} data-testid="g-less-board">
              {t('g.send.lessBoard')}
            </button>
          )}
          {less !== null && <p className="note">{t('g.send.lessDone', { n: less })}</p>}
        </div>
        <div className="subsection" data-testid="g-send-section">
          <SendButton ready={ready} share={bare} />
          {printable && (
            <Disclosure icon="spec" title={t('g.send.morePrint')} testId="g-print-disclosure">
              <button className="link g-print" onClick={() => printPlan(useStore.getState().design, 'A4', t, lang)} data-testid="g-print">
                {t('g.send.print')}
              </button>
            </Disclosure>
          )}
        </div>
        <Mission d={d} />
      </Wrap>
      {!bare && <AddBar>{addButtons()}</AddBar>}
    </>
  );

  function addButtons() {
    return (
      <>
        {view !== '2d' && sheetView ? (
          <button
            onClick={() => {
              useStore.getState().set({ foldT: 1 });
              useStore.getState().setView('2d');
            }}
            data-testid="g-show-sheet"
          >
            <Icon name="repack" />
            <span>{t('g.send.showSheet')}</span>
          </button>
        ) : null}
        <button
          onClick={() => {
            useStore.getState().set({ foldT: 1 });
            useStore.getState().setView('3d');
            requestAnimationFrame(() => playAssembly());
          }}
          data-testid="g-watch"
        >
          <Icon name="play" />
          <span>{t('g.send.watch')}</span>
        </button>
        {d.material.kind !== 'plywood' && (
          // a toggle: flat, and back to folded (the owner: *"there no way to toggle it off and get back to folded model"*)
          <button
            className={flat ? 'on' : ''}
            aria-pressed={flat}
            onClick={() => {
              useStore.getState().setView('3d');
              useStore.getState().set({ foldT: flat ? 1 : 0 });
            }}
            data-testid="g-flat"
          >
            <Icon name="fold" />
            <span>{t(flat ? 'g.send.folded' : 'g.send.flat')}</span>
          </button>
        )}
      </>
    );
  }
}
