// Material & sheet drawer: the material, its calibration values and the sheet
// settings. This is the only place these appear, so the inspector stays about
// the thing that is selected.
import { ALL_PROFILES, BOARD_GRADES, defaultKerf, FAMILIES, PLY_SHEETS } from '../model/boards';
import { KerfField } from './KerfField';
import { useEffect, useState } from 'react';
import { useStore, useT } from '../store/store';
import { NumField, Segmented } from './NumField';
import { Disclosure } from './Section';
import { bendOf, densityOf, MATERIALS, materialsInUse, mixedMaterials } from '../model/materials';
import { materialName } from './materialName';
import { editMaterial, setMaterial, solve } from '../model/ops';
import { changeMaterial } from '../templates/registry';
import type { Design, MaterialProfile, PatternId } from '../model/types';
import { fmtNum, type MsgKey } from '../i18n';
import { Icon } from './icons';
import { MaterialArt } from './MaterialArt';
import { downloadText, safeName } from './download';
import { sheetToSvg } from '../export/svg';
import { bendTestSheet, testPattern } from '../export/bendTest';
import { fitTestSheet } from '../export/fitTest';
import { patternsFor } from '../model/bendPatterns';
import { shown, useFeature } from '../easy/features';
import { CalibrationDialog } from './CalibrationDialog';
import { SplitSetting } from './SplitUI';
import { DesignLeftovers } from './Leftovers';

/** Edit the material's values (thickness, kerf, clearance, …): the drawer and the settings card share it. */
export function useMaterialEdit() {
  const apply = useStore((s) => s.apply);
  return (patch: Partial<MaterialProfile>) =>
    apply((x) => {
      // Edited values make this a custom profile, still based on the same material kind.
      const id = x.material.id.endsWith('-custom') ? x.material.id : `${x.material.id}-custom`;
      const nm = { ...x.material, ...patch, id };
      if (x.template) Object.assign(x, JSON.parse(JSON.stringify(changeMaterial(x as Design, nm).design)));
      else {
        Object.assign(x.material, nm);
        solve(x);
      }
    });
}

export function MaterialDrawer() {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const [calibrating, showCalibration] = useState(false);
  const close = () => useStore.getState().set({ drawerOpen: false });
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !calibrating && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [calibrating]);
  const m = d.material;
  const [testWith, setTestWith] = useState<PatternId | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const leftF = shown(useFeature('leftovers'));
  const gradesOk = shown(useFeature('drawer.grades'));
  const mm = t('unit.mm');
  const calibrated = m.id.startsWith('cal-');
  const base = ALL_PROFILES.find((x) => x.id === m.id || `${x.id}-custom` === m.id);
  const choose = (mat: MaterialProfile) => {
    if (d.template) {
      const r = changeMaterial(d, mat);
      apply((dd) => void Object.assign(dd, JSON.parse(JSON.stringify(r.design))));
    } else apply((dd) => setMaterial(dd, mat));
  };
  const setM0 = useMaterialEdit();
  // Quick build: the material can be changed; its kerf, clearance and sheet are shown, not changed
  const ro = useFeature('drawer') === 'readonly';
  const setM = (patch: Parameters<typeof setM0>[0]) => !ro && setM0(patch);
  return (
    <>
      <div className="drawer-back" onClick={close} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" data-testid="material-drawer">
        <div className="card-head">
          <h2 id="drawer-title">{t('drawer.title')}</h2>
          <button className="ghost icon-btn" onClick={close} aria-label={t('sub.close')} data-testid="drawer-close">
            <Icon name="close" />
          </button>
        </div>
        {mixedMaterials(d) && <p className="note" data-testid="drawer-working-note">{t('drawer.workingNote')}</p>}
        <div className="mats" role="radiogroup" aria-label={t('top.material')}>
          {MATERIALS.map((x) => (
            <button key={x.id} role="radio" aria-checked={base?.id === x.id} className={`mat-mini ${base?.id === x.id ? 'on' : ''}`} onClick={() => base?.id !== x.id && choose(x)} data-testid={`drawer-mat-${x.id}`}>
              <MaterialArt kind={x.kind} thickness={x.thickness} />
              <span>{t(x.nameKey as 'mat.ply3')}</span>
            </button>
          ))}
        </div>
        {/* milestone 116: more boards, by family, behind a disclosure */}
        {gradesOk && (
          <>
            <button className="link" aria-expanded={moreOpen} onClick={() => setMoreOpen((x) => !x)} data-testid="drawer-more">
              {t('mat.more')}
            </button>
            {moreOpen && (
              <div className="subsection drawer-grades" data-testid="drawer-grades">
                {FAMILIES.map((f) => (
                  <div key={f.family} className="grade-family">
                    <h4>{t(`mat.family.${f.family}` as MsgKey)}</h4>
                    <div className="mats">
                      {[...f.builtIns.map((id) => ALL_PROFILES.find((x) => x.id === id)!), ...BOARD_GRADES.filter((g) => g.family === f.family)].map((x) => (
                        <button key={x.id} className={`mat-mini ${base?.id === x.id ? 'on' : ''}`} aria-pressed={base?.id === x.id} onClick={() => base?.id !== x.id && choose(x)} data-testid={`drawer-grade-${x.id}`}>
                          <MaterialArt kind={x.kind} thickness={x.thickness} />
                          <span>{materialName(t, x)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <p className="note">{t('mat.gradeNote')}</p>
              </div>
            )}
          </>
        )}
        <p className="note">{m.kind === 'plywood' ? t('mat.joints.ply') : t('mat.joints.paper')}</p>
        <div className="subsection" data-testid="drawer-calibration">
          <Disclosure icon="sliders" title={t('drawer.calibration')} summary={`${fmtNum(m.thickness, 2)} ${mm} · ${fmtNum(m.kerf, 2)} ${mm}`} headTestId="drawer-calibration-head">
            {calibrated && <p dir="auto"><strong>{materialName(t, m)}</strong> · {fmtNum(m.thickness, 2)} {mm}</p>}
            {calibrated && !ro && <button onClick={() => showCalibration(true)}>{t('cal.edit')}</button>}
            <div hidden={calibrated}>
              <NumField label={t('mat.thickness')} value={m.thickness} decimals={2} unit={mm} min={0.1} max={20} onCommit={(v) => setM({ thickness: v })} testId="mat-thickness" />
              <KerfField value={m.kerf} base={defaultKerf(m)} disabled={ro} onCommit={(v) => setM({ kerf: v })} testId="mat-kerf" />
              <NumField label={t('mat.clearance')} value={m.clearance} decimals={2} unit={mm} min={0} max={2} onCommit={(v) => setM({ clearance: v })} testId="mat-clearance" />
              <NumField label={t('mat.density')} value={densityOf(m)} decimals={2} unit={t('unit.gcm3')} min={0.05} max={20} onCommit={(v) => setM({ density: v })} testId="mat-density" />
              {m.kind !== 'plywood' && <NumField label={t('mat.foldAllowance')} value={m.foldAllowance} decimals={2} unit={mm} min={0} max={20} onCommit={(v) => setM({ foldAllowance: v })} />}
              <p className="note">{t('mat.calibrate')}</p>
              {!calibrated && !ro && <button disabled={!d.order.length} onClick={() => showCalibration(true)}>{t('cal.title')}</button>}
            </div>
            {/* E7: the design's own joints at this clearance and a step either side, to cut before the whole design */}
            <button
              onClick={() => {
                const d = useStore.getState().design;
                const sheet = fitTestSheet({ connections: d.connections, material: m, outcome: d.outcome }, (k, c) => t('export.fitTestC', { joint: t(`conn.short.${k}` as 'conn.short.finger'), c: fmtNum(c, 2) }));
                downloadText(`${safeName(materialName(t, m))}-fit-test.svg`, sheetToSvg(sheet), 'image/svg+xml');
              }}
              data-testid="mat-fit-test"
            >
              {t('mat.fitTest')}
            </button>
            <p className="note">{t('mat.fitTestHelp')}</p>
          </Disclosure>
        </div>
        <div className="subsection" data-testid="drawer-bend">
          <Disclosure title={t('mat.bend')} summary={`${fmtNum(bendOf(m).smoothR, 1)} / ${fmtNum(bendOf(m).patternR, 1)} ${mm}`} headTestId="drawer-bend-head">
          {/* how tightly it bends (milestone 62): starting points, to check with a test strip */}
          <NumField label={t('mat.smoothR')} value={bendOf(m).smoothR} decimals={1} unit={mm} min={0.5} max={5000} onCommit={(v) => setM({ bend: { ...bendOf(m), smoothR: v } })} testId="mat-smoothR" />
          <NumField label={t('mat.patternR')} value={bendOf(m).patternR} decimals={1} unit={mm} min={0.5} max={5000} onCommit={(v) => setM({ bend: { ...bendOf(m), patternR: v } })} testId="mat-patternR" />
          {/* the bend test strip (milestone 63): five zones of its pattern at radii around its limit */}
          {/* which pattern to test (milestone 66): each the material offers */}
          <div className="field">
            <label htmlFor="mat-test-pattern">{t('bend.pattern')}</label>
            <select id="mat-test-pattern" value={testWith && patternsFor(m.kind).includes(testWith) ? testWith : testPattern(m)} onChange={(e) => setTestWith(e.target.value as PatternId)} data-testid="mat-bend-test-pattern">
              {patternsFor(m.kind)
                .filter((p) => p !== 'smooth')
                .map((p) => (
                  <option key={p} value={p}>
                    {t(`bend.p.${p}`)}
                  </option>
                ))}
            </select>
          </div>
          <button onClick={() => downloadText(`${safeName(materialName(t, m))}-bend-test.svg`, sheetToSvg(bendTestSheet(m, (r) => t('export.bendTestR', { r: fmtNum(r, 1) }), testWith && patternsFor(m.kind).includes(testWith) ? testWith : testPattern(m))), 'image/svg+xml')} data-testid="mat-bend-test">
            {t('mat.bendTest')}
          </button>
          <p className="note">{t('mat.bendTestHelp')}</p>
          </Disclosure>
        </div>
        <MaterialsInUse />
        <div className="subsection" data-testid="drawer-sheet">
          <Disclosure title={t('drawer.sheet')} summary={`${fmtNum(m.sheetW, 0)} × ${fmtNum(m.sheetH, 0)} ${mm}`} headTestId="drawer-sheet-head">
          {m.kind === 'plywood' && (
            // milestone 184: the school's two plywood sheets in one click (the fields below take any other)
            <>
              <Segmented
                label={t('drawer.sheetSize')}
                value={PLY_SHEETS.find((x) => x.w === m.sheetW && x.h === m.sheetH) ? `${m.sheetW}x${m.sheetH}` : ''}
                options={PLY_SHEETS.map((x) => ({ value: `${x.w}x${x.h}`, label: `${fmtNum(x.w, 0)} × ${fmtNum(x.h, 0)}`, testId: `sheet-${x.w}x${x.h}`, disabled: ro }))}
                onChange={(v) => {
                  const x = PLY_SHEETS.find((q) => `${q.w}x${q.h}` === v);
                  if (x) setM({ sheetW: x.w, sheetH: x.h });
                }}
                testId="drawer-sheet-size"
              />
              <p className="note">{t('drawer.sheetNote')}</p>
            </>
          )}
          <NumField label={t('mat.sheetW')} value={m.sheetW} decimals={0} unit={mm} min={50} max={3000} onCommit={(v) => setM({ sheetW: v })} />
          <NumField label={t('mat.sheetH')} value={m.sheetH} decimals={0} unit={mm} min={50} max={3000} onCommit={(v) => setM({ sheetH: v })} />
          <NumField label={t('insp.margin')} value={d.sheetMargin} unit={mm} min={0} max={100} onCommit={(v) => apply((x) => void (x.sheetMargin = v))} />
          <NumField label={t('insp.spacing')} value={d.sheetSpacing} unit={mm} min={0} max={50} onCommit={(v) => apply((x) => void (x.sheetSpacing = v))} />
          <label className="check">
            <input type="checkbox" checked={!!d.allowRotate} onChange={(e) => apply((x) => void (x.allowRotate = e.target.checked))} data-testid="allow-rotate" /> {t('pack.allowRotate')}
          </label>
          <SplitSetting />
          {leftF && <DesignLeftovers />}
          <p className="note" dir="auto">
            {t('drawer.summary', { w: fmtNum(m.sheetW, 0), h: fmtNum(m.sheetH, 0), t: fmtNum(m.thickness, 2) })}
          </p>
          </Disclosure>
        </div>
      </aside>
      {calibrating && <CalibrationDialog close={() => showCalibration(false)} />}
    </>
  );
}

/** Every other material the design's boards use, with their board counts; their kerf and clearance can be edited here. */
function MaterialsInUse() {
  const t = useT();
  const d = useStore((s) => s.design);
  const apply = useStore((s) => s.apply);
  const mm = t('unit.mm');
  const others = materialsInUse(d).filter((m) => !m.working);
  if (!others.length) return null;
  const working = materialsInUse(d)[0];
  return (
    <div className="subsection" data-testid="drawer-in-use">
      <h4>{t('drawer.inUse')}</h4>
      <p className="note">{t('drawer.inUseRow', { name: `${materialName(t, d.material)} (${t('drawer.working')})`, n: working.count })}</p>
      {others.map((m) => (
        <div className="mat-row" key={m.id} data-testid={`drawer-mat-row-${m.id}`}>
          <strong>{t('drawer.inUseRow', { name: materialName(t, m.profile), n: m.count })}</strong>
          <KerfField value={m.profile.kerf} base={defaultKerf(m.profile)} onCommit={(v) => apply((x) => editMaterial(x, m.id, { kerf: v }))} testId={`drawer-kerf-${m.id}`} />
          <NumField label={t('mat.clearance')} value={m.profile.clearance} decimals={2} unit={mm} min={0} max={2} onCommit={(v) => apply((x) => editMaterial(x, m.id, { clearance: v }))} testId={`drawer-clearance-${m.id}`} />
        </div>
      ))}
    </div>
  );
}
