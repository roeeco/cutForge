import { useEffect, useMemo, useState } from 'react';
import { projectDesigns, projectOf } from '../store/persist';
import { migrateDesign } from '../model/serialize';
import { productionDifferences } from '../export/batch';
import { projectBatches } from '../export/project';
import { ProjectOptimise } from './ProjectOptimise';
import { applySize } from '../model/sizes';
import type { Paper } from '../export/spec';
import type { Design } from '../model/types';
import { issueSelection, useStore, useT } from '../store/store';
import { useEscape } from '../store/hooks';
import { useLayout } from './useLayout';
import { prepareExport, type KerfMode } from '../export/prepare';
import { bridgeWidth } from '../export/bridges';
import { sheetToSvg, sheetsToSvg } from '../export/svg';
import { sheetsToDxf } from '../export/dxf';
import { validate } from '../model/validate';
import { pieceCopies } from '../model/pack';
import { issueVars, panelLabel } from '../model/names';
import { annotationContours, annotations, glueAreaPolys } from '../export/annotate';
import { blocking } from '../easy/fix';
import { IssueRows } from '../easy/IssueRows';
import { shown, useFeature } from '../easy/features';
import { useNoFix } from '../easy/ReadyBadge';
import { Icon } from './icons';
import { downloadBlob, downloadText, safeName } from './download';
import { allPrints, hasPrints } from '../model/prints';
import { sheetPng, withMarks, type Drawable, type PrintImage } from '../export/prints';
import { imageBitmap, imageDataUrl } from '../io/images';
import { tellUser } from './AppDialog';
import { fmtNum } from '../i18n';
import type { Prepared } from '../export/prepare';

import { exportFiles } from '../export/files';
import { CutLeftoversSwitch, leftoverText, useCutLeftovers } from './Leftovers';
import { cutOf, noteCut } from '../store/leftovers';
import { printPlan } from './printPlan';
import { cutDesign } from '../templates/optimise';
import { isStaleOrUnmade, outputStatus } from '../make/can';
import { navigateSculptStep } from './steps';
export { exportFiles };

/** The download, once the pieces are laid out (a large set takes a moment; the window says so meanwhile). */
export function ExportDialog() {
  const design = useStore((s) => s.design);
  const laid = useLayout(useMemo(() => cutDesign(design), [design]));
  // once open it stays open: a fix made from its list is laid out in place
  const [open, setOpen] = useState(laid.ready);
  if (!open && laid.ready) setOpen(true);
  return open || laid.ready ? <ExportWindow /> : <ExportWaiting />;
}

function ExportWaiting() {
  const t = useT();
  const close = () => useStore.getState().set({ exportOpen: false });
  useEscape(close);
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={t('export.title')} onClick={(e) => e.stopPropagation()} data-testid="export-waiting">
        <p className="note" role="status">{t('export.laying')}</p>
      </div>
    </div>
  );
}

function ExportWindow() {
  const t = useT();
  // what is downloaded: the dieline that is chosen (*Optimise*), worked out from the design as it is now
  const design = useStore((s) => s.design);
  const d = useMemo(() => cutDesign(design), [design]);
  const liveCut = () => cutDesign(useStore.getState().design);
  const close = () => useStore.getState().set({ exportOpen: false });
  useEscape(close);
  const [format, setFormat] = useState<'svg' | 'dxf'>('svg');
  const [split, setSplit] = useState(false);
  // the kerf is taken off in the file (owner, 18 December 2026): the material's kerf is what tightens a fit, with the laser's offset at 0
  const [mode, setMode] = useState<KerfMode>('compensated');
  // milestone 89: names, blank sizes and glue areas on the GUIDE layer, when asked (off: the file is as before)
  const [annotate, setAnnotate] = useState(false);
  // milestone 131 follow-up: opt-in engraved seam numbers on plywood Make models
  const plyMake = d.material.kind === 'plywood' && !!d.make;
  const [engraveSeams, setEngraveSeams] = useState(false);
  const engraveSeamsOn = engraveSeams && plyMake;
  // E8: holding bridges in plywood outlines, so pieces stay in the sheet until it is all cut
  const plyHere = d.material.kind === 'plywood' && !hasPrints(d);
  const [bridges, setBridges] = useState(false);
  const bridgesOn = bridges && plyHere;
  const optimiseF = useFeature('optimise');
  // what is left of the sheets, cut to rectangles (NESTING_PLAN.md N6)
  const leftF = shown(useFeature('leftovers')), cutLeft = useCutLeftovers();
  const annF = shown(useFeature('export.annotations'));
  const prepared = useMemo(
    () =>
      prepareExport(
        d,
        mode,
        { kissUp: t('export.kissUp'), kissUpShort: t('export.kissUpShort') },
        (annotate && annF) || engraveSeamsOn
          ? (c) => {
              const all = annotations(d, c, (id) => panelLabel(d, id, t), t('unit.mm')).map((a) => (a.kind === 'glue' ? { ...a, text: t('ann.glue') } : a));
              const list = annotate && annF ? all : all.filter((a) => a.kind === 'seam');
              return annotationContours(list, { gluePolys: annotate && annF ? glueAreaPolys(d, c) : undefined, engraveSeams: engraveSeamsOn });
            }
          : undefined,
        { bridges: bridgesOn, leftovers: cutLeft },
      ),
    [d, mode, t, annotate, annF, bridgesOn, engraveSeamsOn, cutLeft],
  );
  const issues = useMemo(() => validate(d), [d]);
  // the problems at every level (U10); Workshop's export check also lists what is only good to know
  const check = shown(useFeature('exportCheck'));
  // (of the optimised dieline only what stops it: its notes are about boards the design does not have)
  const listed = check && d === design ? issues : issues.filter(blocking);
  const noFix = useNoFix();
  const more = useStore((s) => !!s.viewPrefs.exportMore);
  const setMore = (v: boolean) => useStore.getState().setPrefs({ exportMore: v });
  // Workshop chooses Nominal or Compensated; elsewhere the file is compensated, and the choice shows only when a piece
  // is too narrow to compensate (its download is blocked until it is made bigger or cut at nominal size)
  const kerfF = shown(useFeature('export.kerf'));
  // what is cut, counted as the cut plan counts it (it summed every board's copies: a five-board net was "5 pieces")
  const pieces = useMemo(() => pieceCopies(d).length, [d]);
  const blocked = prepared.errors.length > 0;
  const kerfChoice = kerfF || mode === 'nominal' || blocked;
  // one file per material (milestone 36), each with its own kerf; one material keeps the old names
  const files = exportFiles(d.name, prepared, mode);
  // milestone 87: the open design's project, when it has other designs: cut it all, one batch per material
  const [project, setProjectState] = useState<{ id: string; name: string; designs: Design[] } | null>(null);
  const [scope, setScope] = useState<'design' | 'project'>('design');
  // (read again once *Optimise all* has chosen their dielines)
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    projectOf(d.id)
      .then(async (pj) => {
        if (!pj || !live) return;
        const designs = (await projectDesigns(pj.id)).map((r) => migrateDesign(r)).map((x) => (x.id === design.id ? design : x));
        if (live && designs.length > 1) setProjectState({ id: pj.id, name: pj.name, designs });
      })
      .catch(() => undefined);
    return () => void (live = false);
  }, [d.id, round]);
  const batches = useMemo(() => scope === 'project' && project
    ? projectBatches(project.designs.map((part) => part.id === design.id ? design : part), mode, cutLeft) : [], [scope, project, design, mode, cutLeft]);
  const projectBlocked = batches.some(({ result }) => 'error' in result || result.errors.length || result.skipped.length);
  // the rectangles this download leaves, as the list will have them
  const left = cutOf(scope === 'project' ? batches.flatMap((b) => ('error' in b.result ? [] : [{ profile: b.material, sheets: b.result.sheets }])) : prepared.materials).left;
  const output = outputStatus(d);
  const needsRebuild = isStaleOrUnmade(d);
  const goProject = () => {
    if (!project || projectBlocked) return;
    const live = useStore.getState().design;
    const liveBatches = live === design ? batches : projectBatches(project.designs.map((part) => part.id === live.id ? live : part), mode, cutLeft);
    if (liveBatches.some(({ result }) => 'error' in result || result.errors.length || result.skipped.length)) return;
    for (const b of liveBatches) {
      if ('error' in b.result) return;
      const base = `${safeName(project.name)}-${b.number}-${safeName(b.material.id)}-${mode}-kerf${b.material.kerf}mm`;
      const sheets = b.result.sheets;
      if (format === 'dxf') downloadText(`${base}.dxf`, sheetsToDxf(sheets), 'application/dxf');
      else downloadText(`${base}.svg`, sheets.length === 1 ? sheetToSvg(sheets[0]) : sheetsToSvg(sheets), 'image/svg+xml');
    }
    noteCut({ id: `project:${project.id}`, name: project.name }, liveBatches.flatMap((b) => ('error' in b.result ? [] : [{ profile: b.material, sheets: b.result.sheets }])));
    close();
  };
  // milestone 88: the master and each size, as chosen; each size checked and named in its messages
  const sizes = design.sizes ?? [];
  const [sizeOn, setSizeOn] = useState<Record<string, boolean>>({});
  // a size's own file: on whole sheets, as the leftovers chosen are for the design itself
  const sizeDesign = (from: Design, sz: (typeof sizes)[number]) => {
    const x = applySize(from, sz);
    delete x.leftovers;
    return cutDesign(x);
  };
  const sizeIssues = useMemo(
    () =>
      sizes
        .filter((sz) => sizeOn[sz.id])
        .flatMap((sz) => {
          try {
            const x = sizeDesign(design, sz);
            const valIssues = validate(x).map((i) => ({ size: sz.name, text: t(i.key, issueVars(x, i, t)) }));
            const p = mode === 'compensated' ? prepareExport(x, mode) : null;
            const kerfIssues = (p?.errors ?? []).map((e) => ({ size: sz.name, text: t('export.compError', { panel: x.panels[e.panelId ?? e.pieceKey]?.name ?? e.pieceKey }) }));
            return [...valIssues, ...kerfIssues];
          } catch {
            return [{ size: sz.name, text: t('err.damaged') }];
          }
        }),
    [design, sizeOn, mode, t],
  );
  const sizeBlocked = sizes.some((sz) => {
    if (!sizeOn[sz.id]) return false;
    try {
      const x = sizeDesign(design, sz);
      if (isStaleOrUnmade(x)) return true;
      return mode === 'compensated' && prepareExport(x, mode).errors.length > 0;
    } catch {
      return true;
    }
  });
  const goSizes = (made: Prepared['materials']) => {
    const live = useStore.getState().design;
    if (isStaleOrUnmade(live)) return false;
    for (const sz of sizes) {
      if (!sizeOn[sz.id]) continue;
      const x = sizeDesign(live, sz);
      const p = prepareExport(x, mode, { kissUp: t('export.kissUp'), kissUpShort: t('export.kissUpShort') }, undefined, { bridges: bridgesOn });
      if (p.errors.length > 0) return false;
    }
    for (const sz of sizes) {
      if (!sizeOn[sz.id]) continue;
      const x = sizeDesign(live, sz);
      const p = prepareExport(x, mode, { kissUp: t('export.kissUp'), kissUpShort: t('export.kissUpShort') }, undefined, { bridges: bridgesOn, leftovers: cutLeft });
      made.push(...p.materials);
      for (const f of exportFiles(`${live.name || 'cutforge'}-${sz.name}`, p, mode)) {
        if (format === 'dxf') downloadText(`${f.base}.dxf`, sheetsToDxf(f.sheets), 'application/dxf');
        else downloadText(`${f.base}.svg`, f.sheets.length === 1 ? sheetToSvg(f.sheets[0]) : sheetsToSvg(f.sheets), 'image/svg+xml');
      }
    }
    return true;
  };
  const specF = shown(useFeature('export.spec'));
  const [paper, setPaper] = useState<Paper>('A4');
  const lang = useStore((s) => s.lang);
  const printSpec = () => {
    const live = useStore.getState().design;
    if (isStaleOrUnmade(live)) return;
    printPlan(live, paper, t, lang);
  };
  // cut and print: where the printed pictures go, the PNG's resolution, and the registration marks
  const withPrints = hasPrints(d);
  const [printOut, setPrintOut] = useState<'svg' | 'png' | 'both' | 'none'>('svg');
  const [dpi, setDpi] = useState(300);
  const [marks, setMarks] = useState(true);
  const printsTo = !withPrints || printOut === 'none' ? { svg: false, png: false } : { svg: format === 'svg' && (printOut === 'svg' || printOut === 'both'), png: printOut === 'png' || printOut === 'both' || format === 'dxf' };
  const anyPrints = printsTo.svg || printsTo.png;
  const backPrints = withPrints && allPrints(d).some((x) => x.print.face === 'back');
  const go = async () => {
    // Re-check live design right at the final file action so stale or unmade results can never export.
    const live = liveCut();
    if (scope === 'project' && project) return goProject();
    if (isStaleOrUnmade(live)) return;
    if (sizeBlocked) return;
    const livePrepared = prepareExport(
      live,
      mode,
      { kissUp: t('export.kissUp'), kissUpShort: t('export.kissUpShort') },
      (annotate && annF) || engraveSeamsOn
        ? (c) => {
            const all = annotations(live, c, (id) => panelLabel(live, id, t), t('unit.mm')).map((a) => (a.kind === 'glue' ? { ...a, text: t('ann.glue') } : a));
            const list = annotate && annF ? all : all.filter((a) => a.kind === 'seam');
            return annotationContours(list, { gluePolys: annotate && annF ? glueAreaPolys(live, c) : undefined, engraveSeams: engraveSeamsOn });
          }
        : undefined,
      { bridges: bridgesOn, leftovers: cutLeft },
    );
    if (livePrepared.errors.length > 0) return;
    const made: Prepared['materials'] = [];
    const job = { id: live.id, name: live.name };
    if (!goSizes(made)) return;
    if (sizes.length && sizeOn.master === false) return noteCut(job, made), close();
    const liveFiles = exportFiles(live.name, livePrepared, mode);
    // the pictures' files, read once: data: URLs for the SVG, decoded pictures for the PNG
    const ids = [...new Set(livePrepared.sheets.flatMap((s) => (s.prints ?? []).map((p) => p.image)))];
    const svgImages = new Map<string, PrintImage>(), bitmaps = new Map<string, Drawable>();
    const missing = new Set<string>();
    if (anyPrints)
      for (const id of ids) {
        const name = livePrepared.sheets.flatMap((s) => s.prints ?? []).find((p) => p.image === id)?.name ?? id;
        try {
          if (printsTo.svg) {
            const r = await imageDataUrl(id);
            if (r) svgImages.set(id, r);
            else missing.add(name);
          }
          if (printsTo.png) {
            const b = await imageBitmap(id);
            if (b) bitmaps.set(id, b as Drawable);
            else missing.add(name);
          }
        } catch {
          missing.add(name);
        }
      }
    const svgPrints = printsTo.svg ? { images: svgImages, marks } : undefined;
    for (const f of liveFiles) {
      // the cut file carries the marks too (GUIDE layer), at the same places as on the print
      const sheets = anyPrints && marks ? f.sheets.map(withMarks) : f.sheets;
      const base = f.base;
      if (printsTo.png)
        for (const [i, s] of f.sheets.entries())
          for (const face of ['front', 'back'] as const) {
            const png = await sheetPng(s, face, bitmaps, dpi, marks);
            if (png) downloadBlob(`${base}${f.sheets.length > 1 ? `-sheet${i + 1}` : ''}-print${face === 'back' ? '-back' : ''}-${dpi}dpi.png`, png);
          }
      if (format === 'dxf') {
        if (split && sheets.length > 1) sheets.forEach((s, i) => downloadText(`${base}-sheet${i + 1}.dxf`, sheetsToDxf([s]), 'application/dxf'));
        else downloadText(`${base}.dxf`, sheetsToDxf(sheets), 'application/dxf');
      } else if (split && sheets.length > 1) sheets.forEach((s, i) => downloadText(`${base}-sheet${i + 1}.svg`, sheetToSvg(s, svgPrints), 'image/svg+xml'));
      else downloadText(`${base}.svg`, sheets.length === 1 ? sheetToSvg(sheets[0], svgPrints) : sheetsToSvg(sheets, 20, svgPrints), 'image/svg+xml');
    }
    for (const b of bitmaps.values()) if ('close' in b && typeof b.close === 'function') b.close();
    noteCut(job, [...livePrepared.materials, ...made]);
    close();
    if (missing.size) void tellUser(t('export.printsMissing', { list: [...missing].join(', ') }));
  };
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="exp-title" onClick={(e) => e.stopPropagation()} data-testid="export-dialog">
        <h2 id="exp-title">{t('export.title')}</h2>
        {needsRebuild && (
          <div className="issues" role="alert" data-testid="export-stale">
            <p>{t(output === 'empty-shapes' ? 'ready.emptyShapes' : 'ready.stale')}</p>
            <button
              className="primary"
              onClick={() => {
                close();
                navigateSculptStep('export');
              }}
              data-testid="export-update-now"
            >
              {t(output === 'empty-shapes' ? 'add.shape' : 'ready.chooseMethod')}
            </button>
          </div>
        )}
        <p className="note">{t('export.sheets', { n: prepared.sheets.length, p: pieces })}</p>
        {leftF && (
          <div className="export-left" data-testid="export-left">
            <CutLeftoversSwitch testId="export-cut-leftovers" />
            {cutLeft && <p className="note" data-testid="export-left-note">{left.length ? t('export.left', { list: left.map(leftoverText).join(', ') }) : t('export.leftNone')}</p>}
          </div>
        )}
        {files.length > 1 && (
          <p className="note" data-testid="export-per-material">
            {t('export.perMaterial', { list: files.map((f) => `${f.base}.${format}`).join(', ') })}
          </p>
        )}
        {blocked && (
          <div className="issues" data-testid="export-blocked">
            <ul>
              {prepared.errors.map((e, k) => (
                <li key={k}>
                  <button className="link" onClick={() => (useStore.getState().select({ kind: 'panel', id: e.panelId ?? e.pieceKey }), close())}>
                    {t('export.compError', { panel: d.panels[e.panelId ?? e.pieceKey]?.name ?? '?' })}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {listed.length > 0 && (
          // the same rows as the ready badge (Workshop M5): the boards named, what it does, Show on sheet / in 3D, a fix
          // named by what it does and what it will change
          <div className="issues" data-testid="export-issues">
            {issues.some(blocking) && <strong>{t('export.problems')}</strong>}
            <IssueRows d={d} issues={listed} prefix="export" onShow={close} fallback={noFix && ((i) => (noFix(i), close()))} />
          </div>
        )}
        {withPrints && (
          // cut and print: the pictures in the SVG or in a PNG for the printer, and the marks that line the two up
          <fieldset className="export-prints" data-testid="export-prints">
            <legend>{t('export.prints')}</legend>
            {(['svg', 'png', 'both', 'none'] as const)
              .filter((v) => format === 'svg' || v === 'png' || v === 'none')
              .map((v) => (
                <label key={v}>
                  <input type="radio" name="prints" checked={format === 'dxf' && (printOut === 'svg' || printOut === 'both') ? v === 'png' : printOut === v} onChange={() => setPrintOut(v)} data-testid={`export-prints-${v}`} /> {t(v === 'svg' ? 'export.printsSvg' : v === 'png' ? 'export.printsPng' : v === 'both' ? 'export.printsBoth' : 'export.printsNone')}
                </label>
              ))}
            {printsTo.png && (
              <div className="field">
                <span className="label">{t('export.dpi')}</span>
                <span className="seg" role="group" aria-label={t('export.dpi')}>
                  {[150, 300, 600].map((v) => (
                    <button key={v} type="button" className={dpi === v ? 'on' : ''} aria-pressed={dpi === v} onClick={() => setDpi(v)} data-testid={`export-dpi-${v}`}>
                      {v} dpi
                    </button>
                  ))}
                </span>
              </div>
            )}
            {printsTo.png && backPrints && <p className="note">{t('export.printsBack')}</p>}
            {anyPrints && (
              <>
                <label className="check">
                  <input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} data-testid="export-marks" /> {t('export.marks')}
                </label>
                {marks && <p className="note">{t('export.marksNote')}</p>}
              </>
            )}
          </fieldset>
        )}
        {/* U10: format, files, kerf, sizes, names and the printed plan, folded under one line saying what is chosen */}
        <button className="settings-fold export-more" aria-expanded={more} onClick={() => setMore(!more)} data-testid="export-more">
          <span className="settings-title">
            {t('export.more')} <Icon name={more ? 'chevDown' : 'chevRight'} size={16} />
          </span>
          <span className="sub">{format.toUpperCase()} · {mode === 'nominal' ? t('export.kerfShort', { k: fmtNum(d.material.kerf, 2) }) : t('export.kerfCompShort', { k: fmtNum(d.material.kerf, 2) })}</span>
        </button>
        {more && (
          <div className="export-options" data-testid="export-options">
            <fieldset>
              <legend>{t('export.format')}</legend>
              <label>
                <input type="radio" name="fmt" checked={format === 'svg'} onChange={() => setFormat('svg')} data-testid="fmt-svg" /> {t('export.svg')}
              </label>
              <label>
                <input type="radio" name="fmt" checked={format === 'dxf'} onChange={() => setFormat('dxf')} data-testid="fmt-dxf" /> {t('export.dxf')}
              </label>
            </fieldset>
            {prepared.sheets.length > 1 && (
              <fieldset>
                <legend>{t('export.files')}</legend>
                <label>
                  <input type="radio" name="split" checked={!split} onChange={() => setSplit(false)} /> {t('export.oneFile')}
                </label>
                <label>
                  <input type="radio" name="split" checked={split} onChange={() => setSplit(true)} /> {t('export.perSheet')}
                </label>
              </fieldset>
            )}
            {kerfChoice && (
            <fieldset data-testid="kerf-choice">
              <legend>{t('export.kerfMode')}</legend>
              <label>
                <input type="radio" name="kerf" checked={mode === 'nominal'} onChange={() => setMode('nominal')} data-testid="kerf-nominal" /> {t('export.nominal')}
              </label>
              <label>
                <input type="radio" name="kerf" checked={mode === 'compensated'} onChange={() => setMode('compensated')} data-testid="kerf-compensated" /> {t('export.compensated')}
              </label>
            </fieldset>
            )}
            {plyHere && (
              <fieldset data-testid="export-bridges">
                <legend>{t('export.bridges')}</legend>
                <label>
                  <input type="checkbox" checked={bridges} onChange={(e) => setBridges(e.target.checked)} data-testid="export-bridges-on" /> {t('export.bridgesOn', { w: fmtNum(bridgeWidth(d.material.thickness), 1) })}
                </label>
                <p className="note">{t('export.bridgesHelp')}</p>
              </fieldset>
            )}
            {sizes.length > 0 && (
              <fieldset data-testid="export-sizes">
                <legend>{t('sizes.export')}</legend>
                <label>
                  <input type="checkbox" checked={sizeOn.master !== false} onChange={(e) => setSizeOn({ ...sizeOn, master: e.target.checked })} data-testid="export-size-master" /> {t('sizes.master')}
                </label>
                {sizes.map((sz) => (
                  <label key={sz.id}>
                    <input type="checkbox" checked={!!sizeOn[sz.id]} onChange={(e) => setSizeOn({ ...sizeOn, [sz.id]: e.target.checked })} data-testid={`export-size-${sz.name}`} /> {sz.name}
                  </label>
                ))}
                {sizeIssues.map((x, i) => (
                  <p key={i} className="note warn-text" data-testid="export-size-issue">
                    {t('sizes.issue', { size: x.size, msg: x.text })}
                  </p>
                ))}
              </fieldset>
            )}
            {project && (
              <fieldset data-testid="export-scope">
                <legend>{t('proj.scope')}</legend>
                <label>
                  <input type="radio" name="scope" checked={scope === 'design'} onChange={() => setScope('design')} data-testid="export-scope-design" /> {t('proj.thisDesign')}
                </label>
                <label>
                  <input type="radio" name="scope" checked={scope === 'project'} onChange={() => setScope('project')} data-testid="export-scope-project" /> {t('proj.whole', { name: project.name, n: project.designs.length })}
                </label>
                {scope === 'project' && shown(optimiseF) && <ProjectOptimise onUsed={() => setRound((n) => n + 1)} />}
                {scope === 'project' && batches.some((b) => b.plain) && <p className="note" data-testid="project-plain">{t('optp.plain')}</p>}
              </fieldset>
            )}
            {annF && (
              <label className="check" data-testid="export-annotate-row">
                <input type="checkbox" checked={annotate} onChange={(e) => setAnnotate(e.target.checked)} data-testid="export-annotate" /> {t('export.annotate')}
              </label>
            )}
            {plyMake && (
              <label className="check" data-testid="export-engrave-seams-row">
                <input type="checkbox" checked={engraveSeams} onChange={(e) => setEngraveSeams(e.target.checked)} data-testid="export-engrave-seams" /> {t('export.engraveSeams')}
              </label>
            )}
            {specF && (
              // milestone 90: a printed plan of each kind of piece, at a stated scale (Save as PDF from the print view)
              <div className="field spec-row" data-testid="export-spec-row">
                <select value={paper} onChange={(e) => setPaper(e.target.value as Paper)} aria-label={t('spec.paper')} data-testid="export-spec-paper">
                  {(['A4', 'A3'] as const).map((x) => (
                    <option key={x} value={x}>
                      {t(`spec.${x}`)}
                    </option>
                  ))}
                </select>
                <button onClick={printSpec} data-testid="export-spec">
                  {t('spec.print')}
                </button>
          </div>
        )}
        <div className="kerf-box" data-testid="kerf-box">
          <strong>{mode === 'nominal' ? t('export.kerf', { k: fmtNum(d.material.kerf, 2) }) : t('export.kerfComp', { k: fmtNum(d.material.kerf, 2), h: fmtNum(d.material.kerf / 2, 3) })}</strong>
          {mode === 'nominal' && <p className="note">{t('export.kerfNote')}</p>}
          <p className="note">{t('export.layers')}</p>
          <p className="note">{t('export.offline')}</p>
        </div>
          </div>
        )}
        <div className="modal-actions">
          <button onClick={close} data-testid="export-cancel">{t('export.cancel')}</button>
          {scope === 'project' && (projectBlocked || batches.length > 1) && <p role="status">{(() => {
            const staleB = batches.find(({ result }) => 'error' in result && result.error === 'stale');
            if (staleB && 'error' in staleB.result && staleB.result.error === 'stale') return t('batch.stale', { names: staleB.result.stale.map((x) => x.label).join(', ') });
            return t(projectBlocked
              ? (batches.some(({ result }) => 'error' in result && result.error === 'mixedDesign') ? 'batch.mixedDesign' : 'err.damaged')
              : 'batch.split');
          })()} {!projectBlocked && productionDifferences(batches.map((b) => b.designs[0]), mode).map((key) => t(`batch.diff.${key}`)).join(' · ')}</p>}
          <button className="primary" onClick={() => void go()} data-testid="export-go" disabled={scope === 'project' ? projectBlocked : needsRebuild || !pieces || blocked || sizeBlocked}>
            {issues.length && pieces ? t('export.anyway') : t('export.go')}
          </button>
        </div>
      </div>
    </div>
  );
}
