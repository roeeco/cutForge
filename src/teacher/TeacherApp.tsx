// Teacher view (#/teacher): sign in, classes and codes, submissions with
// previews, downloads regenerated from the submitted project files (never a
// submitted SVG), batching onto shared sheets with name labels, mark as cut.
import { cutDesign } from '../templates/optimise';
import { BOARD_GRADES, profileById } from '../model/boards';
import { offered, PLAIN_IDS, PLAIN_THINGS } from '../easy/plainThings';
import type { Mode } from '../easy/features';
import { levels, MODE_NAME } from '../easy/mode';
import { useEffect, useMemo, useState } from 'react';
import { useStore, useT } from '../store/store';
import { cutOf, noteCut } from '../store/leftovers';
import { chooseLeftovers } from '../model/sheets';
import { CutLeftoversSwitch, LeftoverList, leftoverText } from '../ui/Leftovers';
import type { MaterialProfile, SheetLeftover } from '../model/types';
import { api, type ApiError, type Submission, type TeacherClass } from '../net/api';
import { parseProject } from '../model/serialize';
import { prepareExport } from '../export/prepare';
import { sheetToSvg, sheetsToSvg } from '../export/svg';
import { sheetsToDxf } from '../export/dxf';
import { productionDifferences, type BatchItem } from '../export/batch';
import { sharedBatches } from '../export/project';
import { kitSettings } from '../export/kits';
import { BatchSheets, KitChoice, KitSizes } from './Kits';
import { downloadText, safeName } from '../ui/download';
import { MATERIALS } from '../model/materials';
import { MISSIONS, missionById } from '../easy/missions';
import { MISSIONS_OFFERED } from '../easy/offered';
import { SHAPES_MISSION_IDS, SHAPES_MISSION_METAS, shapesMissionMetaById } from '../sculpt/missionDefs';
import { fmtNum, type MsgKey } from '../i18n';
import type { Design } from '../model/types';
import type { PreparedSheet } from '../export/prepare';
import { askConfirm } from '../ui/AppDialog';
import { loadLibrary } from '../calibration/sessions';

export function TeacherApp() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [error, setError] = useState('');
  const [current, setCurrentState] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  // picking a class (again) always reloads its submissions
  const setCurrent = (id: string) => {
    setCurrentState(id);
    setTick((x) => x + 1);
  };

  const load = async () => {
    try {
      setClasses(await api.classes());
      setAuthed(true);
      setError('');
    } catch (e) {
      const er = e as ApiError;
      if (er.status === 401) setAuthed(false);
      else setError(t('teach.offline'));
      if (er.status !== 401 && authed === null) setAuthed(false);
    }
  };
  useEffect(() => void load(), []);

  return (
    <div className="teacher" data-testid="teacher">
      <header className="topbar">
        <strong>
          {t('app.name')} · {t('teach.title')}
        </strong>
        <div className="spacer" />
        <a href="#/" className="btn" data-testid="teacher-back">
          {t('teach.back')}
        </a>
        {authed && (
          <button
            onClick={async () => {
              await api.logout().catch(() => {});
              setAuthed(false);
            }}
          >
            {t('teach.signOut')}
          </button>
        )}
        <button className="lang" onClick={() => useStore.getState().setLang(lang === 'en' ? 'he' : 'en')}>
          {t('lang.toggle')}
        </button>
      </header>
      <main className="teacher-main">
        {error && <p className="warn-text">{error}</p>}
        {authed === false && <Login onDone={load} />}
        {authed && (
          <div className="teacher-cols">
            <Classes classes={classes} current={current} onPick={setCurrent} reload={load} />
            {current && classes.find((c) => c.id === current) && <Submissions cls={classes.find((c) => c.id === current)!} reload={load} tick={tick} />}
          </div>
        )}
      </main>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [key, setKey] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <form
      className="card login"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api.login(key);
          onDone();
        } catch (er) {
          const c = (er as ApiError).code;
          setMsg(c === 'badKey' ? t('teach.badKey') : c === 'rateLimited' ? t('teach.tooMany') : c === 'notConfigured' ? t('teach.notConfigured') : t('teach.offline'));
        }
      }}
    >
      <label htmlFor="tkey">{t('teach.key')}</label>
      <input id="tkey" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" data-testid="teacher-key" />
      <button className="primary" type="submit" data-testid="teacher-login">
        {t('teach.signIn')}
      </button>
      {msg && <p className="warn-text">{msg}</p>}
    </form>
  );
}

function Classes({ classes, current, onPick, reload }: { classes: TeacherClass[]; current: string | null; onPick: (id: string) => void; reload: () => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const calibrated = useMemo(() => {
    try { return loadLibrary(); } catch { return []; }
  }, [classes.length]);
  return (
    <section className="card classes" data-testid="classes">
      <h2>{t('teach.classes')}</h2>
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const c = await api.createClass(name.trim());
          setName('');
          await reload();
          onPick(c.id);
        }}
      >
        <input dir="auto" placeholder={t('teach.newClass')} aria-label={t('teach.newClass')} value={name} onChange={(e) => setName(e.target.value)} data-testid="new-class-name" />
        <button type="submit" data-testid="create-class">
          {t('teach.create')}
        </button>
      </form>
      <ul className="class-list">
        {classes.map((c) => (
          <li key={c.id} className={c.id === current ? 'on' : ''}>
            <button className="link" onClick={() => onPick(c.id)} data-testid={`class-${c.code}`}>
              <strong>{c.name}</strong>
            </button>
            <span className="code" dir="ltr" data-testid="class-code">
              {c.code}
            </span>
            <span className="note">
              {c.open ? t('teach.openState') : t('teach.closedState')} · {c.fresh}/{c.submissions}
            </span>
            <div className="row">
              <button
                onClick={async () => {
                  await api.patchClass(c.id, { open: !c.open });
                  reload();
                }}
                data-testid="toggle-open"
              >
                {c.open ? t('teach.close') : t('teach.reopen')}
              </button>
              <button
                className="danger"
                onClick={async () => {
                  if (!(await askConfirm(t('teach.confirmDelete', { name: c.name })))) return;
                  await api.deleteClass(c.id);
                  reload();
                }}
              >
                {t('teach.delete')}
              </button>
            </div>
            {c.id === current && (
              <div className="field">
                <label htmlFor={`prof-${c.id}`}>{t('teach.profile')}</label>
                <select
                  id={`prof-${c.id}`}
                  value={c.material?.id ?? ''}
                  onChange={async (e) => {
                    const m = profileById(e.target.value)
                      ?? calibrated.find((r) => r.profile.id === e.target.value)?.profile
                      ?? null;
                    await api.patchClass(c.id, { material: m });
                    reload();
                  }}
                  data-testid="class-profile"
                >
                  <option value="">{t('teach.noProfile')}</option>
                  {MATERIALS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {t(m.nameKey as MsgKey)}
                    </option>
                  ))}
                  {/* milestone 116: a class can cut in a board grade */}
                  <optgroup label={t('mat.grades')}>
                    {BOARD_GRADES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {t(m.nameKey as MsgKey)}
                      </option>
                    ))}
                  </optgroup>
                  {calibrated.length > 0 && (
                    <optgroup label={t('cal.library')}>
                      {calibrated.map((r) => (
                        <option key={r.profile.id} value={r.profile.id}>
                          {r.profile.nameKey} · {fmtNum(r.profile.thickness, 2)} {t('unit.mm')} · {fmtNum(r.profile.clearance, 2)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {c.material && !profileById(c.material.id) && !calibrated.some((r) => r.profile.id === c.material?.id) && (
                    <option value={c.material.id}>{c.material.nameKey || c.material.id}</option>
                  )}
                </select>
              </div>
            )}
            {c.id === current && (
              <fieldset className="field class-missions" data-testid="class-missions">
                <legend>{t('class.thingsOffered')}</legend>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!c.missions}
                    onChange={async (e) => {
                      await api.patchClass(c.id, { missions: e.target.checked ? null : [...MISSIONS.map((m) => m.id), ...SHAPES_MISSION_METAS.map((m) => m.id), ...PLAIN_IDS] });
                      reload();
                    }}
                    data-testid="class-missions-all"
                  />
                  {t('class.allMissions')}
                </label>
                {MISSIONS_OFFERED &&
                  c.missions &&
                  MISSIONS.map((m) => (
                    <label key={m.id} className="check">
                      <input
                        type="checkbox"
                        checked={c.missions!.includes(m.id)}
                        onChange={async (e) => {
                          const next = e.target.checked ? [...c.missions!, m.id] : c.missions!.filter((x) => x !== m.id);
                          await api.patchClass(c.id, { missions: next });
                          reload();
                        }}
                        data-testid={`class-mission-${m.id}`}
                      />
                      {t(m.title)}
                    </label>
                  ))}
                {/* Shapes math missions (backwards-compatible: a list naming none offers all) */}
                {c.missions &&
                  SHAPES_MISSION_METAS.map((m) => {
                    const hasShapes = c.missions!.some((k) => SHAPES_MISSION_IDS.has(k));
                    const checked = !hasShapes || c.missions!.includes(m.id);
                    return (
                      <label key={m.id} className="check">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={async (e) => {
                            const others = c.missions!.filter((k) => !SHAPES_MISSION_IDS.has(k));
                            const curShapes = hasShapes ? c.missions!.filter((k) => SHAPES_MISSION_IDS.has(k)) : SHAPES_MISSION_METAS.map((x) => x.id);
                            const nextShapes = e.target.checked ? [...new Set([...curShapes, m.id])] : curShapes.filter((x) => x !== m.id);
                            await api.patchClass(c.id, { missions: [...others, ...nextShapes] });
                            reload();
                          }}
                          data-testid={`class-mission-${m.id}`}
                        />
                        {t(m.title)}{' '}
                        <span className={`sm-level-badge mini lv-${m.level}`}>
                          {t(`sm.level.${m.level}` as 'sm.level.elementary')}
                        </span>
                      </label>
                    );
                  })}
                {/* Guided's plain things (milestone 106); a list from before names none and offers them all */}
                {c.missions &&
                  PLAIN_THINGS.map((x) => (
                    <label key={x.id} className="check">
                      <input
                        type="checkbox"
                        checked={offered(c.missions, x.id)}
                        onChange={async (e) => {
                          const listed = c.missions!.filter((k) => !PLAIN_IDS.includes(k));
                          const plain = PLAIN_IDS.filter((k) => (k === x.id ? e.target.checked : offered(c.missions, k)));
                          await api.patchClass(c.id, { missions: [...listed, ...plain] });
                          reload();
                        }}
                        data-testid={`class-thing-${x.id}`}
                      />
                      {t(x.title)}
                    </label>
                  ))}
              </fieldset>
            )}
            {c.id === current && (
              <div className="field">
                <label htmlFor={`mode-${c.id}`}>{t('class.mode')}</label>
                <select
                  id={`mode-${c.id}`}
                  value={c.mode ?? ''}
                  onChange={async (e) => {
                    const v = e.target.value as Mode | '';
                    await api.patchClass(c.id, { mode: v || null, ...(v ? {} : { modeLocked: false }) });
                    reload();
                  }}
                  data-testid="class-mode"
                >
                  <option value="">{t('class.modeNone')}</option>
                  {/* the levels the desktop offers (Guided and Quick build are hidden for now); a class saved with a
                      hidden one keeps its value here until the teacher picks again, and opens in Workshop */}
                  {(c.mode && !levels().includes(c.mode) ? [...levels(), c.mode] : levels()).map((m) => (
                    <option key={m} value={m}>{t(MODE_NAME[m])}</option>
                  ))}
                </select>
                {c.mode && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!!c.modeLocked}
                      onChange={async (e) => {
                        await api.patchClass(c.id, { modeLocked: e.target.checked });
                        reload();
                      }}
                      data-testid="class-mode-locked"
                    />
                    {t('class.modeLocked')}
                  </label>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="note">{t('teach.retention')}</p>
    </section>
  );
}

const projects = new Map<string, Design>();
async function loadDesign(id: string): Promise<Design> {
  if (!projects.has(id)) {
    const d = parseProject(await api.project(id));
    // the leftovers a student chose are in their own list: the teacher's files start from whole sheets
    if (d.leftovers) chooseLeftovers(d, []);
    projects.set(id, d);
  }
  return projects.get(id)!;
}

/** The mission a submission was started from, when missions of its kind are offered. */
const missionNamed = (id: string) => (MISSIONS_OFFERED ? missionById(id) : undefined) ?? shapesMissionMetaById(id);

function Submissions({ cls, reload, tick }: { cls: TeacherClass; reload: () => void; tick: number }) {
  const t = useT();
  const [subs, setSubs] = useState<Submission[]>([]);
  const [history, setHistory] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [batch, setBatch] = useState<{ groups: { sheets: PreparedSheet[]; kerf: number; number: number; material: MaterialProfile; job: string }[]; from: SheetLeftover[]; again: (from: SheetLeftover[]) => void; pieces: number; kits: number; /** How many sheets loose parts take, and kits, where it was worked out. */ takes: { loose?: number; kits?: number }; split: ReturnType<typeof productionDifferences> } | null>(null);
  const [msg, setMsg] = useState('');
  const refresh = async () => {
    const s = await api.submissions(cls.id, history);
    setSubs(s);
    for (const x of s)
      if (!previews[x.id])
        api
          .preview(x.id)
          .then((svg) => setPreviews((p) => ({ ...p, [x.id]: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) })))
          .catch(() => {});
  };
  useEffect(() => {
    setSel(new Set());
    setBatch(null);
    void refresh();
  }, [cls.id, history, tick]);
  useEffect(() => {
    const iv = setInterval(() => document.visibilityState === 'visible' && void refresh().catch(() => {}), 20_000);
    return () => clearInterval(iv);
  }, [cls.id, history]);

  const download = async (s: Submission, fmt: 'svg' | 'dxf' | 'json') => {
    try {
      const base = `${safeName(s.displayName)}-${safeName(s.title)}`;
      if (fmt === 'json') return downloadText(`${base}.cutforge.json`, await api.project(s.id), 'application/json');
      // the kerf taken off in the file, as the students' own downloads (owner, 18 December 2026)
      const p = prepareExport(cutDesign(await loadDesign(s.id)), 'compensated');
      if (fmt === 'svg') downloadText(`${base}-compensated.svg`, p.sheets.length === 1 ? sheetToSvg(p.sheets[0]) : sheetsToSvg(p.sheets), 'image/svg+xml');
      else downloadText(`${base}-compensated.dxf`, sheetsToDxf(p.sheets), 'application/dxf');
    } catch {
      setMsg(t('teach.loadFailed'));
    }
  };
  const cutLeft = useStore((s) => !!s.viewPrefs.cutLeftovers);
  const kits = useStore((s) => !!s.viewPrefs.kits), kitSizes = useStore((s) => s.viewPrefs.kitSizes);
  const makeBatch = async () => {
    setMsg('');
    setBatch(null);
    const chosen = subs.filter((s) => sel.has(s.id));
    const items: BatchItem[] = [];
    const failed: string[] = [];
    // a submission that cannot be loaded is left out and named (BUGFIX_PLAN B3)
    for (const s of chosen) {
      try {
        items.push({ id: s.id, label: s.displayName, design: await loadDesign(s.id) });
      } catch {
        failed.push(s.id);
      }
    }
    laySheets(items, [], failed, chosen);
  };
  // laid out again when a leftover is chosen, their cutting is turned on or off, or the kits' choice or sizes change
  const laySheets = (items: BatchItem[], from: SheetLeftover[], failed: string[], chosen: Submission[]) => {
    const { viewPrefs } = useStore.getState(), cut = !!viewPrefs.cutLeftovers, asKits = !!viewPrefs.kits;
    const loose = sharedBatches(items, 'compensated', { cut, from }).batches;
    // a student with two designs in it has their names on the frames too
    const twice = (x: BatchItem) => items.some((y) => y !== x && y.label === x.label);
    const batches = asKits ? sharedBatches(items.map((x) => (twice(x) ? { ...x, label: `${x.label} · ${chosen.find((s) => s.id === x.id)?.title ?? ''}` } : x)), 'compensated', { cut, from, kits: { title: cls.name, of: (m) => kitSettings(m, viewPrefs.kitSizes) } }).batches : loose;
    const count = (bs: typeof batches) => bs.reduce((n, b) => n + ('error' in b.result ? 0 : b.result.sheets.length), 0);
    const staleBatch = batches.find((b) => 'error' in b.result && b.result.error === 'stale');
    if (staleBatch && 'error' in staleBatch.result && staleBatch.result.error === 'stale') {
      return setMsg(t('batch.stale', { names: staleBatch.result.stale.map((x) => x.label).join(', ') }));
    }
    if (batches.some(({ result }) => 'error' in result)) return setMsg(t('batch.mixedDesign'));
    const left = new Set(failed);
    const groups = batches.flatMap(({ result, material, number, items: group }) => {
      if ('error' in result) return [];
      result.skipped.forEach((id) => left.add(id));
      return result.sheets.length ? [{ sheets: result.sheets, kerf: material.kerf, number, material, job: `batch:${cls.id}:${group.map((x) => x.id).sort().join(',')}` }] : [];
    });
    const big = new Set(batches.flatMap(({ result }) => ('error' in result ? [] : result.big ?? [])));
    const named = (ids: Set<string>) => chosen.filter((s) => ids.has(s.id)).map((s) => s.displayName).join(', ');
    setMsg([left.size ? t('teach.skipped', { names: named(left) }) : '', big.size ? t('kits.big', { names: named(big) }) : ''].filter(Boolean).join(' '));
    if (groups.length || big.size) setBatch({ groups, from, again: (f) => laySheets(items, f, failed, chosen), takes: { loose: count(loose), ...(asKits ? { kits: count(batches) } : {}) }, kits: groups.reduce((n, g) => n + g.sheets.reduce((k, s) => k + (s.kits?.length ?? 0), 0), 0), split: productionDifferences(batches.flatMap((b) => b.items.map((x) => x.design)), 'compensated'), pieces: chosen.filter((s) => !left.has(s.id) && !big.has(s.id)).reduce((n, s) => n + s.pieceCount, 0) });

  };
  useEffect(() => batch?.again(batch.from), [cutLeft, kits, kitSizes]);
  const mark = async (ids: string[], status: 'new' | 'cut') => {
    await api.setStatus(ids, status);
    await refresh();
    reload();
  };
  const batchLeft = batch ? cutOf(batch.groups.map((g) => ({ profile: g.material, sheets: g.sheets }))).left : [];
  const selected = useMemo(() => subs.filter((s) => sel.has(s.id)), [subs, sel]);
  return (
    <section className="card subs" data-testid="submissions">
      <h2>
        {t('teach.subs')} · {cls.name} <span className="code" dir="ltr">{cls.code}</span>
      </h2>
      <button onClick={() => void refresh()} data-testid="refresh-subs">
        {t('teach.refresh')}
      </button>
      <label className="check">
        <input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} /> {t('teach.history')}
      </label>
      {!subs.length && <p className="note">{t('teach.none')}</p>}
      {subs.length > 0 && (
        <table className="sub-table">
          <thead>
            <tr>
              <th>{t('teach.select')}</th>
              <th />
              <th>{t('teach.student')}</th>
              <th>{t('teach.design')}</th>
              <th>{t('teach.material')}</th>
              <th>{t('teach.pieces')}</th>
              <th>{t('teach.status')}</th>
              <th>{t('teach.when')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {subs.map((s) => {
              const m = MATERIALS.find((x) => x.id === s.materialId.replace(/-custom$/, '')) ?? MATERIALS.find((x) => x.kind === s.materialKind);
              return (
                <tr key={s.id} className={s.superseded ? 'old' : ''} data-testid="submission-row">
                  <td>
                    <input
                      type="checkbox"
                      checked={sel.has(s.id)}
                      aria-label={t('teach.select')}
                      onChange={(e) => setSel((x) => {
                        const n = new Set(x);
                        if (e.target.checked) n.add(s.id);
                        else n.delete(s.id);
                        return n;
                      })}
                      data-testid="sub-select"
                    />
                  </td>
                  <td>{previews[s.id] && <img className="thumb" src={previews[s.id]} alt="" />}</td>
                  <td dir="auto">{s.displayName}</td>
                  <td dir="auto">
                    {s.title}
                    {s.superseded ? ` (${t('teach.replaced')})` : ''}
                    {s.mission && missionNamed(s.mission) && (
                      // the mission it was started from, and its goals met (milestone 40 + Shapes math missions)
                      <small className="sub-mission" data-testid="sub-mission">
                        <br />
                        {t(missionNamed(s.mission)!.title)}
                        {s.goalsTotal ? ` · ${t('teach.goals', { met: s.goalsMet ?? 0, total: s.goalsTotal })}` : ''}
                      </small>
                    )}
                  </td>
                  <td>
                    {m ? t(m.nameKey as MsgKey) : s.materialKind}
                    {!MATERIALS.some((x) => x.kind === s.materialKind && Math.abs(x.thickness * 1000 - s.thickness) < 1) && (
                      <span dir="ltr">
                        {' '}
                        {fmtNum(s.thickness / 1000, 2)} {t('unit.mm')}
                      </span>
                    )}
                  </td>
                  <td>{s.pieceCount}</td>
                  <td data-testid="sub-status">{s.status === 'cut' ? t('teach.cut') : t('teach.new')}</td>
                  <td dir="ltr">{new Date(s.createdAt).toLocaleString(useStore.getState().lang === 'he' ? 'he-IL' : 'en-GB')}</td>
                  <td className="row">
                    <button onClick={() => download(s, 'svg')} data-testid="sub-svg">
                      {t('fmt.svg')}
                    </button>
                    <button onClick={() => download(s, 'dxf')}>{t('fmt.dxf')}</button>
                    <button onClick={() => download(s, 'json')}>{t('fmt.json')}</button>
                    <button onClick={() => mark([s.id], s.status === 'cut' ? 'new' : 'cut')}>{s.status === 'cut' ? t('teach.markNew') : t('teach.markCut')}</button>
                    <button
                      className="danger"
                      onClick={async () => {
                        if (!(await askConfirm(t('teach.confirmDeleteSub')))) return;
                        await api.deleteSubmission(s.id);
                        await refresh();
                        reload();
                      }}
                    >
                      {t('teach.delete')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {selected.length > 0 && (
        <div className="row batch-bar">
          <span>{t('teach.selectedN', { n: selected.length })}</span>
          <button onClick={makeBatch} data-testid="batch">
            {t('teach.batch')}
          </button>
          <button onClick={() => mark(selected.map((s) => s.id), 'cut')} data-testid="batch-mark-cut">
            {t('teach.markCut')}
          </button>
        </div>
      )}
      {msg && (
        <p className="warn-text" role="alert" data-testid="teacher-msg">
          {msg}
        </p>
      )}
      {batch && (
        <div className="kerf-box" data-testid="batch-ready">
          <KitChoice {...batch.takes} />
          {batch.groups.length > 0 && <p data-testid="batch-sum">{t(kits ? 'teach.batchKits' : 'teach.batchReady', { n: batch.groups.reduce((n, group) => n + group.sheets.length, 0), p: batch.pieces, k: batch.kits })}</p>}
          {kits && <KitSizes materials={batch.groups.map((g) => g.material)} />}
          {batch.groups.length > 1 && <p role="status">{t('batch.split')} {batch.split.map((key) => t(`batch.diff.${key}`)).join(' · ')}</p>}
          <CutLeftoversSwitch testId="batch-cut-leftovers" />
          {cutLeft && <p className="note" data-testid="batch-left">{batchLeft.length ? t('export.left', { list: batchLeft.map(leftoverText).join(', ') }) : t('export.leftNone')}</p>}
          <LeftoverList materials={batch.groups.map((g) => g.material)} chosen={batch.from} choose={batch.again} />
          {batch.groups.map((group) => {
            // the class's name, as the students' own names stay out of the list
            const note = () => noteCut({ id: group.job, name: cls.name }, [{ profile: group.material, sheets: group.sheets }]);
            const base = `${kits ? 'kits' : 'batch'}-${safeName(cls.name)}-${group.number}-compensated-kerf${group.kerf}mm`;
            return <section key={group.number}>
              <p className="note" data-testid="batch-kerf">{group.number}. {t('teach.batchKerf', { kerf: group.kerf })}</p>
              <BatchSheets sheets={group.sheets} />
              <div className="row">
                <button className="primary" onClick={() => (downloadText(`${base}.svg`, group.sheets.length === 1 ? sheetToSvg(group.sheets[0]) : sheetsToSvg(group.sheets), 'image/svg+xml'), note())} data-testid="batch-svg">
                  {t('teach.batchSvg')}
                </button>
                <button onClick={() => (downloadText(`${base}.dxf`, sheetsToDxf(group.sheets), 'application/dxf'), note())} data-testid="batch-dxf">
                  {t('teach.batchDxf')}
                </button>
              </div>
            </section>;
          })}
        </div>
      )}
    </section>
  );
}
