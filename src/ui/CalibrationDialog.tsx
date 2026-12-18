import { useEffect, useMemo, useRef, useState } from 'react';
import { calibrationPreview } from '../calibration/apply';
import { bendTestSheet } from '../export/bendTest';
import { fitCoupon, kerfCoupon, runningFitCoupon } from '../calibration/coupons';
import { calibratedBend, initialDraft, libraryJson, loadLibrary, measured, parseLibrary, readDraft, readNumber, saveLibrary, selectedFit, selectedRunningFit, writeDraft, type CalibrationDraft, type CalibrationRecord } from '../calibration/sessions';
import { sheetsToDxf } from '../export/dxf';
import type { KerfMode, Prepared } from '../export/prepare';
import { sheetToSvg, sheetsToSvg } from '../export/svg';
import type { MsgKey } from '../i18n';
import { materialsInUse, profileOf } from '../model/materials';
import type { MaterialProfile } from '../model/types';
import { useStore, useT } from '../store/store';
import { downloadText } from './download';
import { materialName } from './materialName';

export function CalibrationDialog({ close }: { close: () => void }) {
  const t = useT();
  const design = useStore((s) => s.design);
  const locked = useStore((s) => !!s.viewPrefs.classMaterial || s.viewPrefs.mode === 'quick');
  const targets = materialsInUse(design).filter((m) => m.count);
  const [draft, setDraft] = useState(() => readDraft(design.id, targets[0]?.profile ?? design.material));
  const base = targets.find((item) => item.id === draft.target)?.profile;
  const [preview, setPreview] = useState<ReturnType<typeof calibrationPreview>>();
  const [format, setFormat] = useState<'svg' | 'dxf'>('svg');
  const [productionMode, setProductionMode] = useState<KerfMode>('compensated');
  const [message, setMessage] = useState<MsgKey>();
  const [storageOk, setStorageOk] = useState(true);
  const [records, setRecords] = useState<CalibrationRecord[]>([]);
  const [libraryId, setLibraryId] = useState('');
  const [recordId, setRecordId] = useState(() => draft.record ?? `cal-${crypto.randomUUID()}`);
  const [rename, setRename] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    try { setRecords(loadLibrary()); } catch { setMessage('cal.storage'); }
    return () => el?.close();
  }, []);
  useEffect(() => { setStorageOk(writeDraft(draft)); }, [draft]);

  const update = (patch: Partial<CalibrationDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setPreview(undefined);
    setMessage(undefined);
  };
  const target = (id: string) => {
    setDraft(initialDraft(design.id, profileOf(design, id)));
    setRecordId(`cal-${crypto.randomUUID()}`);
    setLibraryId('');
    setPreview(undefined);
    setMessage(undefined);
  };
  const readings = base && measured(draft, base);
  const measuredProfile = readings?.m;
  const coupon = useMemo(() => draft.page === 2 && measuredProfile
    ? fitCoupon(measuredProfile, draft, readNumber(draft.start), readNumber(draft.step), draft.mode) : undefined,
  [draft, measuredProfile?.id, measuredProfile?.thickness, measuredProfile?.kerf, measuredProfile?.sheetW, measuredProfile?.sheetH]);
  const runningStart = draft.runningStart ?? '0.2';
  const runningStep = draft.runningStep ?? '0.1';
  const runningCoupon = useMemo(() => draft.page === 2 && measuredProfile
    ? runningFitCoupon(measuredProfile, draft, readNumber(runningStart), readNumber(runningStep), draft.mode) : undefined,
  [draft, measuredProfile?.id, measuredProfile?.thickness, measuredProfile?.kerf, measuredProfile?.sheetW, measuredProfile?.sheetH, runningStart, runningStep]);
  const fit = measuredProfile && selectedFit(draft, measuredProfile);
  const runningFit = measuredProfile && selectedRunningFit(draft, measuredProfile);
  const bendCal = base && calibratedBend(draft, base);
  const library = records.find((r) => r.id === libraryId);
  const candidate: MaterialProfile | undefined = measuredProfile && fit ? {
    ...measuredProfile, id: recordId, nameKey: draft.name.trim() || t('cal.measuredProfile'),
    clearance: fit.clearance,
    ...(runningFit ? { runningClearance: runningFit.clearance } : {}),
    ...(bendCal?.bend ? { bend: bendCal.bend } : {}),
    ...(bendCal?.foldAllowance !== undefined ? { foldAllowance: bendCal.foldAllowance } : {}),
    ...(draft.setup.trim() ? { setup: draft.setup.trim() } : {}),
  } : undefined;
  const profile = library?.profile ?? candidate;
  const save = () => {
    if (!candidate || !draft.name.trim() || !base) return;
    try {
      const current = loadLibrary();
      const revision = (current.find((r) => r.id === recordId)?.revision ?? 0) + 1;
      const next: CalibrationRecord[] = [...current.filter((r) => r.id !== recordId), {
        id: recordId, version: 1, revision, timestamp: new Date().toISOString(), source: base.id, draft, profile: candidate,
      }];
      saveLibrary(next);
      setRecords(next);
      setDraft((d) => ({ ...d, record: recordId }));
      setMessage('cal.saved');
    } catch { setMessage('cal.storage'); }
  };
  const download = (id: string, mode: string, prepared: Prepared) => {
    const name = `cutforge-${id}-${mode}.${format}`;
    if (format === 'dxf') downloadText(name, sheetsToDxf(prepared.sheets), 'application/dxf');
    else downloadText(name, prepared.sheets.length === 1 ? sheetToSvg(prepared.sheets[0]) : sheetsToSvg(prepared.sheets), 'image/svg+xml');
  };
  const field = (label: MsgKey, value: string, change: (s: string) => void, numeric = false, i?: number) =>
    <label className="field" key={`${label}-${i ?? ''}`}>
      <span>{t(label)}{i === undefined ? '' : ` ${i + 1}`}</span>
      <input value={value} onChange={(e) => change(e.target.value)} dir={numeric ? 'ltr' : 'auto'}
        inputMode={numeric ? 'decimal' : 'text'} maxLength={numeric ? 16 : 80} />
    </label>;
  const formatField = <label className="row"><span>{t('cal.file')}</span><select value={format} onChange={(e) => setFormat(e.target.value as 'svg' | 'dxf')}>{(['svg', 'dxf'] as const).map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select></label>;
  const owner = (mode: KerfMode, change: (v: KerfMode) => void) => <label className="field">
    <span>{t('cal.compensation')}</span>
    <select value={mode} onChange={(e) => change(e.target.value as KerfMode)}>
      <option value="compensated">{t('app.name')}</option><option value="nominal">{t('cal.downstream')}</option>
    </select>
  </label>;
  const previewResult = preview && 'result' in preview ? preview : undefined;
  const apply = () => {
    if (!previewResult || !useStore.getState().commitCalibration(previewResult)) return setMessage('cal.stale');
    close();
  };
  return <dialog ref={dialog} className="modal calibration-dialog" aria-label={t('cal.title')} onCancel={(e) => { e.preventDefault(); close(); }}>
    <div className="card-head"><h2>{t('cal.title')}</h2><button onClick={close}>{t('dlg.cancel')}</button></div>
    <label className="field"><span>{t('top.material')}</span>
      <select value={base?.id ?? ''} onChange={(e) => target(e.target.value)}>
        {!base && <option value="">{t('cal.target')}</option>}
        {targets.map((item) => <option key={item.id} value={item.id}>{materialName(t, item.profile)}</option>)}
      </select>
    </label>
    {draft.page === 0 && <>
      <h3>{t('cal.stockStep')}</h3>
      {field('cal.setup', draft.setup, (setup) => update({ setup, tested: '', chosen: 0, readings: ['', '', '', ''], review: false }))}
      {field('cal.stock', draft.stock, (stock) => update({ stock, tested: '', chosen: 0, readings: ['', '', '', ''], review: false }))}
      {field('cal.face', draft.face, (face) => update({ face, tested: '', chosen: 0, readings: ['', '', '', ''], review: false }))}
      <label className="field"><span>{t('cal.grain')}</span><select value={draft.grain} onChange={(e) => update({ grain: e.target.value as CalibrationDraft['grain'], tested: '', chosen: 0, readings: ['', '', '', ''], review: false })}>
        <option value="none">{t('cal.noGrain')}</option>{(['x', 'y'] as const).map((axis) => <option key={axis} value={axis}>{axis.toUpperCase()}</option>)}
      </select></label>
      <p>{t('cal.measureStock')}</p>
      {draft.thickness.map((x, i) => field('mat.thickness', x, (v) => update({ thickness: draft.thickness.map((s, j) => j === i ? v : s), tested: '', chosen: 0,
        readings: ['', '', '', ''], review: false }), true, i))}
      {readings?.thickness && <p>{t('cal.spread', { t: readings.thickness.median, spread: readings.thickness.spread })}</p>}
    </>}
    {draft.page === 1 && <>
      <h3>{t('cal.kerfStep')}</h3>
      <label className="check"><input type="checkbox" checked={draft.manual} onChange={(e) => update({ manual: e.target.checked, review: false })} />{t('cal.knownKerf')}</label>
      {draft.manual ? <>
        {field('mat.kerf', draft.kerf, (kerf) => update({ kerf }), true)}
        {field('cal.provenance', draft.provenance, (provenance) => update({ provenance }))}
      </> : <>
        <p>{t('cal.rawHelp')}</p>{formatField}
        <button disabled={!base || !readings?.thickness} onClick={() => {
          if (!base || !readings?.thickness) return;
          const raw = kerfCoupon({ ...base, thickness: readings.thickness.median }, draft);
          download(raw.id, 'uncompensated', raw.output);
          if (draft.reference !== raw.id) update({ reference: raw.id, readings: ['', '', '', ''], review: false });
        }}>{t('cal.downloadReference')}</button>
        {readings?.reference && <p className="note">{t('cal.referenceID', { id: readings.reference })}</p>}
        {(['cal.openX', 'cal.plugX', 'cal.openY', 'cal.plugY'] as const).map((label, i) => field(label, draft.readings[i],
          (v) => update({ readings: draft.readings.map((s, j) => j === i ? v : s), review: false }), true))}
        {field('cal.resolution', draft.resolution, (resolution) => update({ resolution, review: false }), true)}
        {readings?.reading && <p>{t('cal.kerfValues', { x: readings.reading.x, y: readings.reading.y, kerf: readings.reading.kerf })}</p>}
        {readings?.reading?.review && <label className="check"><input type="checkbox" checked={draft.review} onChange={(e) => update({ review: e.target.checked })} />{t('cal.reviewAxes')}</label>}
      </>}
    </>}
    {draft.page === 2 && <>
      <h3>{t('cal.fitStep')}</h3>
      {field('cal.firstGap', draft.start, (start) => update({ start }), true)}
      {field('cal.increment', draft.step, (step) => update({ step }), true)}
      {owner(draft.mode, (mode) => update({ mode }))}
      <p>{t(draft.mode === 'compensated' ? 'cal.fitInternal' : 'cal.fitExternal')}</p>
      {formatField}
      <button disabled={!coupon} onClick={() => {
        if (!coupon) return;
        download(coupon.id, coupon.mode === 'compensated' ? 'cutforge-compensated' : 'downstream-compensates', coupon.output);
        update({ tested: coupon.id, chosen: 0 });
      }}>{t('cal.downloadFit')}</button>
      {!coupon && <p role="status">{t('cal.invalidCoupon')}</p>}
      {coupon && <fieldset><legend>{t('cal.slotMap', { id: coupon.id })}</legend>
        {coupon.slots.map((slot) => <label className="check" key={slot.number}>
          <input type="radio" name="cal-slot" disabled={coupon.id !== draft.tested} checked={coupon.id === draft.tested && draft.chosen === slot.number} onChange={() => update({ chosen: slot.number })} />
          {t('cal.slot', { n: slot.number, gap: slot.clearance, nominal: slot.width, path: coupon.pathWidths[slot.number - 1] })}
        </label>)}
        <label className="check"><input type="radio" name="cal-slot" disabled={coupon.id !== draft.tested} checked={coupon.id === draft.tested && draft.chosen === -1} onChange={() => update({ chosen: -1 })} />{t('cal.noneFit')}</label>
        <button disabled={coupon.id !== draft.tested} onClick={() => update({ tested: '', chosen: 0 })}>{t('cal.repeat')}</button>
      </fieldset>}
      {coupon?.id === draft.tested && [-1, 1, 5].includes(draft.chosen) && <p role="status">{t('cal.retryRange')}</p>}
      <details data-testid="cal-optional">
        <summary>{t('cal.optionalFitBend')}</summary>
        <h4>{t('cal.runningFit')}</h4>
        {field('cal.firstGap', runningStart, (v) => update({ runningStart: v }), true)}
        {field('cal.increment', runningStep, (v) => update({ runningStep: v }), true)}
        <button disabled={!runningCoupon} onClick={() => {
          if (!runningCoupon) return;
          download(runningCoupon.id, 'running-fit', runningCoupon.output);
          update({ runningTested: runningCoupon.id, runningChosen: 0, runningStart, runningStep });
        }}>{t('cal.downloadRunning')}</button>
        {runningCoupon && <fieldset><legend>{t('cal.slotMap', { id: runningCoupon.id })}</legend>
          {runningCoupon.entries.map((entry) => <label className="check" key={entry.number}>
            <input type="radio" name="cal-running" disabled={runningCoupon.id !== draft.runningTested}
              checked={runningCoupon.id === draft.runningTested && draft.runningChosen === entry.number}
              onChange={() => update({ runningChosen: entry.number, runningStart, runningStep })} />
            {t('cal.runningSlot', { n: entry.number, gap: entry.clearance, bore: entry.bore, slot: entry.slot })}
          </label>)}
          <label className="check"><input type="radio" name="cal-running" disabled={runningCoupon.id !== draft.runningTested}
            checked={runningCoupon.id === draft.runningTested && draft.runningChosen === -1}
            onChange={() => update({ runningChosen: -1, runningStart, runningStep })} />{t('cal.noneFit')}</label>
        </fieldset>}
        <h4>{t('cal.bendStep')}</h4>
        {measuredProfile && <button type="button" onClick={() => {
          const sheet = bendTestSheet(measuredProfile, (r) => `${r} ${t('unit.mm')}`);
          downloadText(`cutforge-${measuredProfile.id}-bend-test.svg`, sheetToSvg(sheet), 'image/svg+xml');
        }}>{t('mat.bendTest')}</button>}
        {field('cal.bendRadius', draft.bendR ?? '', (bendR) => update({ bendR }), true)}
        {base?.kind !== 'plywood' && field('mat.foldAllowance', draft.foldAllowance ?? '', (foldAllowance) => update({ foldAllowance }), true)}
      </details>
    </>}
    {(draft.page === 3 || library) && <>
      <h3>{t('cal.review')}</h3>
      {draft.page === 3 && !library && <>
        {field('cal.name', draft.name, (name) => update({ name }))}
        <button disabled={!candidate || !draft.name.trim()} onClick={save}>{t('cal.save')}</button>
      </>}
      {profile && <p>{profile.nameKey} · {t('cal.values', { t: profile.thickness, k: profile.kerf, c: profile.clearance })}</p>}
      {profile?.runningClearance !== undefined && <p className="note">{t('cal.runningValue', { r: profile.runningClearance, f: profile.foldAllowance })}</p>}
      {profile?.bend && <p className="note">{t('cal.bendRadius')}: {profile.bend.patternR} {t('unit.mm')}</p>}
      {owner(productionMode, (mode) => { setProductionMode(mode); setPreview(undefined); })}
      <div className="row">
        <button disabled={!profile || !base || locked} onClick={() => {
          if (!profile || !base) return;
          try {
            setPreview(calibrationPreview(design, base.id, profile, productionMode));
            setMessage(undefined);
          } catch { setMessage('cal.geometry'); }
        }}>{t('cal.preview')}</button>
        <button className="primary" onClick={apply} disabled={locked || !preview?.ok || preview.source !== design}>{t('cal.apply')}</button>
      </div>
      {locked && <p>{t('cal.classLock')}</p>}
      {preview && !preview.ok && <p role="alert">{t(`cal.${preview.reason}`)}</p>}
      {previewResult && <>
        <dl>
          <dt>{t('cal.valuesBefore')}</dt><dd>{t('cal.values', { t: previewResult.prior.thickness, k: previewResult.prior.kerf, c: previewResult.prior.clearance })}</dd>
          <dt>{t('cal.pack')}</dt><dd dir="ltr">{previewResult.beforeSheets} → {previewResult.afterSheets}</dd>
          <dt>{t('cal.jointFamilies')}</dt><dd>{previewResult.joints.map((k) => t(`conn.${k}` as MsgKey)).join(', ') || '—'}</dd>
        </dl>
        <p>{t('cal.onlySlots')}</p>
        {previewResult.afterSlots.length > 0 && <table><thead><tr><th>{t('cal.slotReceiver')}</th><th>{t('cal.valuesBefore')}</th><th>{t('cal.valuesAfter')}</th></tr></thead><tbody>
          {previewResult.afterSlots.map((slot, i) => <tr key={i}><td dir="auto">{slot.panel}</td><td dir="ltr">{previewResult.beforeSlots[i]?.width ?? '—'}</td><td dir="ltr">{slot.width}</td></tr>)}
        </tbody></table>}
        {previewResult.motions.filter((m) => m.limits).map((m) => <p key={m.id}><bdi>{m.name}</bdi> <bdi>{m.before?.join(' … ') ?? '—'} → {m.limits?.join(' … ')}</bdi></p>)}
        {previewResult.issues.map((issue, i) => <p className="note" key={i}>{t(issue.key, issue.vars)}</p>)}
      </>}
    </>}
    {(message || !storageOk) && <p role="status">{t(message ?? 'cal.storage')}</p>}
    <div className="row">
      {draft.page > 0 && <button onClick={() => update({ page: draft.page - 1 })}>{t('cal.back')}</button>}
      {draft.page < 3 && !library && <button className="primary"
        disabled={!base || !(draft.page === 0 ? readings?.thickness : draft.page === 1 ? measuredProfile : fit)}
        onClick={() => update({ page: draft.page + 1 })}>{t('cal.next')}</button>}
    </div>
    <details open={library ? true : undefined}>
      <summary>{t('cal.library')}</summary>
      <label className="field"><span>{t('cal.useRecord')}</span><select value={libraryId} onChange={(e) => { setLibraryId(e.target.value); setRename(records.find((r) => r.id === e.target.value)?.profile.nameKey ?? ''); setPreview(undefined); }}>
        <option value="">—</option>
        {records.map((r) => <option key={r.id} value={r.id}>{r.profile.nameKey} · {r.profile.thickness} mm · r{r.revision}</option>)}
      </select></label>
      <button disabled={!records.length} onClick={() => downloadText('cutforge-calibrations.json', libraryJson(records), 'application/json')}>{t('cal.exportLibrary')}</button>
      <label className="field"><span>{t('cal.importLibrary')}</span><input type="file" accept=".json,application/json" onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          if (file.size > 300000) throw new Error('library size');
          const imported = parseLibrary(await file.text()), merged = new Map(loadLibrary().map((r) => [r.id, r]));
          imported.forEach((r) => { if ((merged.get(r.id)?.revision ?? 0) < r.revision) merged.set(r.id, r); });
          const next = [...merged.values()];
          saveLibrary(next);
          setRecords(next);
          setPreview(undefined);
          setMessage('cal.saved');
        } catch { setMessage('cal.invalidLibrary'); }
      }} /></label>
      {library && <>
        {field('cal.name', rename, setRename)}
        <button disabled={!rename.trim() || rename.trim() === library.profile.nameKey} onClick={() => {
          try {
            const current = loadLibrary();
            const next = current.map((r) => r.id === library.id
              ? { ...r, revision: r.revision + 1, profile: { ...r.profile, nameKey: rename.trim() } } : r);
            saveLibrary(next); setRecords(next); setPreview(undefined); setMessage('cal.saved');
          } catch { setMessage('cal.storage'); }
        }}>{t('cal.renameRecord')}</button>
      </>}
      {library && <button onClick={() => {
        try {
          const next = loadLibrary().filter((r) => r.id !== library.id);
          saveLibrary(next); setRecords(next); setLibraryId(''); setPreview(undefined);
        } catch { setMessage('cal.storage'); }
      }}>{t('cal.deleteRecord')}</button>}
    </details>
  </dialog>;
}
