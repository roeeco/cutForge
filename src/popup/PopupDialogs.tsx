import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { sheetsToDxf } from '../export/dxf';
import { prepareExport } from '../export/prepare';
import { withMarks } from '../export/prints';
import {
  MAX_PULLTAB_H, MAX_PULLTAB_TRAVEL, MAX_PULLTAB_W, MAX_WHEEL_RADIUS, MIN_PULLTAB_H, MIN_PULLTAB_TRAVEL, MIN_PULLTAB_W, MIN_WHEEL_RADIUS,
  pullTabFits, pullTabGeometry, pullTabsFor, wheelFits, wheelsFor, type PullTab, type Wheel,
} from './attachments';
import { loadLibrary } from '../calibration/sessions';
import { getImage } from '../io/images';
import { useStore, useT } from '../store/store';
import { traceImage, traceRgba, type AiSegmentStatus, type EngraveMode, type MaskSource, type ProbMask, type RgbaImage } from '../trace';
import { downloadText, safeName } from '../ui/download';
import { Icon } from '../ui/icons';
import { clamp, hasStep, round, RECT, validOutline, type Book, type BookMode, type Layer } from './model';
import { PaperArt } from './BookScene';
import { pointerIn } from './camera';
import { CUTTER_MARK_INSET, cuttingFile, fabricationDesign, loadArtwork, outputPaper, printDocument } from './fabrication';
import { sampleImage, sampleKind } from './sample';
import { vslotFold } from './vslot';
import type { MaterialProfile, P2 } from '../model/types';
import { DimensionSlider } from './DimensionSlider';
import { MAX_SPREAD, MIN_SPREAD, SPREAD_PRESETS, validSpread, type SpreadSize } from './sizes';

export function PopupDialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className="popup-dialog" aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }}>
      <div className="popup-dialog-head"><h2>{title}</h2><button className="popup-icon" aria-label={t('popup.cancel')} onClick={close}><Icon name="close" /></button></div>
      {children}
    </dialog>
  );
}

export function OutlineDialog({ layer, mode, close, save }: {
  layer: Layer;
  mode: BookMode;
  close: () => void;
  save: (next: { outline?: P2[]; holes?: P2[][]; engraves?: P2[][] }) => void;
}) {
  const t = useT();
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const [outline, setOutline] = useState(layer.outline ?? RECT);
  const [holes, setHoles] = useState<P2[][]>(layer.holes ?? []);
  const [engraves, setEngraves] = useState<P2[][]>(layer.engraves ?? []);
  const [index, setIndex] = useState(0);
  const [invalid, setInvalid] = useState(false);

  const [source, setSource] = useState<MaskSource>('auto');
  const [offsetMm, setOffsetMm] = useState(1);
  const [smoothness, setSmoothness] = useState(0.35);
  const [threshold, setThreshold] = useState(0.5);
  const [keepHoles, setKeepHoles] = useState(!!layer.holes?.length);
  const [engraveMode, setEngraveMode] = useState<EngraveMode>(layer.engraves?.length ? 'centerline' : 'none');
  const [seatBottom, setSeatBottom] = useState(mode === 'vslot');
  const [rgba, setRgba] = useState<RgbaImage>();
  const [aiMask, setAiMask] = useState<ProbMask>();
  const [aiStatus, setAiStatus] = useState<AiSegmentStatus>();
  const [traceError, setTraceError] = useState(false);
  const [hasTraced, setHasTraced] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const kind = sampleKind(layer.art.id);
      const src = kind ? sampleImage(kind).url : (await getImage(layer.art.id))?.blob;
      if (!src || !live) return;
      const { rgba: decoded } = await traceImage(src, { source: 'auto', offsetMm: 1, smoothness: 0.35 });
      if (live) setRgba(decoded);
    })().catch(() => { /* ignore decode failure */ });
    return () => { live = false; };
  }, [layer.art.id]);

  const applyTrace = (next: {
    source?: MaskSource; offsetMm?: number; smoothness?: number; threshold?: number;
    keepHoles?: boolean; engraveMode?: EngraveMode; seatBottom?: boolean;
  }, activeAiMask?: ProbMask) => {
    if (!rgba) return;
    const s = next.source ?? source;
    const res = traceRgba(rgba, {
      source: s,
      offsetMm: next.offsetMm ?? offsetMm,
      smoothness: next.smoothness ?? smoothness,
      threshold: next.threshold ?? threshold,
      keepHoles: next.keepHoles ?? keepHoles,
      engraveMode: next.engraveMode ?? engraveMode,
      seatBottom: next.seatBottom ?? seatBottom,
      physicalW: layer.w,
      physicalH: layer.h,
    }, activeAiMask ?? aiMask);
    setOutline(res.outline);
    setHoles(res.holes);
    setEngraves(res.engraves);
    setIndex(0);
    setInvalid(!validOutline(res.outline));
    setHasTraced(true);
  };

  const runTrace = async (overrideSource?: MaskSource) => {
    const s = overrideSource ?? source;
    if (overrideSource) setSource(overrideSource);
    setTraceError(false);
    if (s === 'ai' && !aiMask) {
      try {
        const kind = sampleKind(layer.art.id);
        const src = kind ? sampleImage(kind).url : (await getImage(layer.art.id))?.blob;
        if (!src) throw new Error('missing');
        const { result, aiMask: mask, rgba: decoded } = await traceImage(src, {
          source: 'ai', offsetMm, smoothness, threshold, keepHoles, engraveMode, seatBottom,
          physicalW: layer.w, physicalH: layer.h,
        }, (st) => setAiStatus(st));
        setAiStatus(undefined);
        if (!rgba) setRgba(decoded);
        if (mask) setAiMask(mask);
        setOutline(result.outline);
        setHoles(result.holes);
        setEngraves(result.engraves);
        setIndex(0);
        setInvalid(!validOutline(result.outline));
        setHasTraced(true);
      } catch {
        setAiStatus(undefined);
        setTraceError(true);
      }
      return;
    }
    applyTrace({ source: s });
  };

  const move = (i: number, to: P2) => {
    const next = outline.map((p, j) => i === j ? { x: clamp(to.x, 0, 1), y: clamp(to.y, 0, 1) } : p);
    const valid = validOutline(next);
    setInvalid(!valid);
    if (valid) setOutline(next);
  };
  const movePointer = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (drag.current === null) return;
    const pos = pointerIn(svg.current, e.clientX, e.clientY);
    if (pos) move(drag.current, { x: pos.x / layer.w, y: 1 - pos.y / layer.h });
  };
  const add = () => {
    const a = outline[index], b = outline[(index + 1) % outline.length];
    setOutline([...outline.slice(0, index + 1), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ...outline.slice(index + 1)]);
    setIndex(index + 1);
    setInvalid(false);
  };
  const remove = () => {
    const next = outline.filter((_, i) => i !== index);
    if (!validOutline(next)) { setInvalid(true); return; }
    setOutline(next);
    setIndex(Math.min(index, next.length - 1));
    setInvalid(false);
  };
  const resetAll = () => {
    setOutline(RECT);
    setHoles([]);
    setEngraves([]);
    setIndex(0);
    setInvalid(false);
    setHasTraced(false);
  };
  const pad = Math.max(layer.w, layer.h) * 0.09;
  const editablePoints = outline.length <= 64;
  const isDefaultRect = outline.length === 4 && RECT.every((p, i) => Math.abs(p.x - outline[i].x) < 1e-4 && Math.abs(p.y - outline[i].y) < 1e-4);

  return (
    <PopupDialog title={t('popup.outline')} close={close}>
      <p>{t('popup.silhouette')}</p>
      <svg ref={svg} className="popup-outline-svg" viewBox={`${-pad} ${-pad} ${layer.w + 2 * pad} ${layer.h + 2 * pad}`} onPointerMove={movePointer} onPointerUp={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
        <PaperArt layer={{ ...layer, outline: undefined, holes: undefined, engraves: undefined }} />
        <polygon points={outline.map((p) => `${p.x * layer.w},${(1 - p.y) * layer.h}`).join(' ')} fill="#50b6a126" stroke="#08796b" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {holes.map((h, hi) => (
          <polygon key={`h-${hi}`} points={h.map((p) => `${p.x * layer.w},${(1 - p.y) * layer.h}`).join(' ')} fill="#d9534f24" stroke="#b95938" strokeWidth="1.5" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
        ))}
        {engraves.map((s, si) => (
          <polyline key={`e-${si}`} points={s.map((p) => `${p.x * layer.w},${(1 - p.y) * layer.h}`).join(' ')} fill="none" stroke="#4a3728" strokeWidth="1.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ))}
        {layer.surface === 'vslot' && (
          <line x1={vslotFold(layer) * layer.w} y1={0} x2={vslotFold(layer) * layer.w} y2={layer.h} stroke="#08796b" strokeWidth="1.2" strokeDasharray="4 3" opacity=".65" pointerEvents="none" vectorEffect="non-scaling-stroke" />
        )}
        {editablePoints && outline.map((p, i) => <circle key={i} role="button" tabIndex={0} aria-label={t('popup.point', { n: i + 1 })} aria-pressed={index === i}
          cx={p.x * layer.w} cy={(1 - p.y) * layer.h} r={pad * 0.19} fill={index === i ? '#08796b' : '#fff'} stroke="#08796b" vectorEffect="non-scaling-stroke"
          onFocus={() => setIndex(i)} onPointerDown={(e) => { e.currentTarget.focus(); drag.current = i; svg.current?.setPointerCapture(e.pointerId); }}
          onKeyDown={(e) => {
            const d = e.shiftKey ? .05 : .01;
            const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0;
            const dy = e.key === 'ArrowDown' ? -d : e.key === 'ArrowUp' ? d : 0;
            if (dx || dy) { e.preventDefault(); move(i, { x: p.x + dx, y: p.y + dy }); }
          }} />)}
      </svg>

      <div className="popup-trace-panel">
        <div className="popup-trace-head">
          <strong>{t('popup.traceTitle')}</strong>
          <small>{t('popup.traceStats', { v: outline.length, h: holes.length, s: engraves.length })}</small>
        </div>
        <div className="popup-segments" role="group" aria-label={t('popup.traceSource')}>
          <button type="button" aria-pressed={source === 'auto'} onClick={() => void runTrace('auto')}>{t('popup.traceAuto')}</button>
          <button type="button" aria-pressed={source === 'ai'} disabled={!!aiStatus} onClick={() => void runTrace('ai')}>{t('popup.traceAi')}</button>
          <button type="button" aria-pressed={source === 'threshold'} onClick={() => void runTrace('threshold')}>{t('popup.traceThreshold')}</button>
        </div>
        <div className="popup-trace-grid">
          <label className="popup-field"><span>{t('popup.traceOffset')} ({offsetMm} {t('popup.mm')})</span>
            <input dir="ltr" type="range" min="0" max="5" step="0.5" value={offsetMm} onChange={(e) => {
              const v = Number(e.target.value);
              setOffsetMm(v);
              if (hasTraced && (source !== 'ai' || aiMask)) applyTrace({ offsetMm: v });
            }} />
          </label>
          <label className="popup-field"><span>{t('popup.traceSmooth')} ({Math.round(smoothness * 100)}%)</span>
            <input dir="ltr" type="range" min="0" max="1" step="0.05" value={smoothness} onChange={(e) => {
              const v = Number(e.target.value);
              setSmoothness(v);
              if (hasTraced && (source !== 'ai' || aiMask)) applyTrace({ smoothness: v });
            }} />
          </label>
          <label className="popup-field"><span>{t('popup.traceSensitivity')} ({Math.round(threshold * 100)}%)</span>
            <input dir="ltr" type="range" min="0.05" max="0.95" step="0.05" value={threshold} onChange={(e) => {
              const v = Number(e.target.value);
              setThreshold(v);
              if (hasTraced && (source !== 'ai' || aiMask)) applyTrace({ threshold: v });
            }} />
          </label>
          <div className="popup-trace-checks">
            <label><input type="checkbox" checked={keepHoles} onChange={(e) => {
              const v = e.target.checked;
              setKeepHoles(v);
              if (hasTraced && (source !== 'ai' || aiMask)) applyTrace({ keepHoles: v });
            }} />{t('popup.traceHoles')}</label>
            {mode === 'vslot' && <label><input type="checkbox" checked={seatBottom} onChange={(e) => {
              const v = e.target.checked;
              setSeatBottom(v);
              if (hasTraced && (source !== 'ai' || aiMask)) applyTrace({ seatBottom: v });
            }} />{t('popup.traceSeatBottom')}</label>}
            <label>{t('popup.traceEngrave')} <select value={engraveMode} onChange={(e) => {
              const v = e.target.value as EngraveMode;
              setEngraveMode(v);
              if (hasTraced && (source !== 'ai' || aiMask)) applyTrace({ engraveMode: v });
            }}>
              <option value="none">{t('popup.traceEngraveNone')}</option>
              <option value="centerline">{t('popup.traceEngraveCenterline')}</option>
              <option value="outline">{t('popup.traceEngraveOutline')}</option>
            </select></label>
          </div>
        </div>
        {aiStatus && <p className="popup-trace-status" role="status">{t(aiStatus === 'loading-model' ? 'popup.traceAiLoading' : 'popup.traceAiRunning')}</p>}
        {traceError && <p className="popup-warning" role="alert">{t('popup.traceAiError')}</p>}
      </div>

      {!editablePoints && <p className="popup-trace-status">{t('popup.traceDenseNote', { v: outline.length })}</p>}
      {invalid && <p className="popup-warning" role="status">{t('popup.badOutline')}</p>}
      <div className="popup-dialog-actions">
        <button type="button" disabled={!rgba || !!aiStatus} onClick={() => void runTrace()}>{t('popup.traceAction')}</button>
        {editablePoints && <>
          <button type="button" disabled={outline.length >= 64} onClick={add}>{t('popup.addPoint')}</button>
          <button type="button" disabled={outline.length <= 3} onClick={remove}>{t('popup.removePoint')}</button>
        </>}
        <button type="button" onClick={resetAll}>{t('popup.resetOutline')}</button>
        <button type="button" className="popup-primary" onClick={() => save({
          outline: isDefaultRect ? undefined : outline,
          holes: holes.length ? holes : undefined,
          engraves: engraves.length ? engraves : undefined,
        })}>{t('popup.done')}</button>
      </div>
    </PopupDialog>
  );
}

export function TextDialog({ close, save }: { close: () => void; save: (text: string) => void }) {
  const t = useT();
  const [text, setText] = useState('');
  return (
    <PopupDialog title={t('popup.addText')} close={close}>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) save(text.trim()); }}>
        <label className="popup-field">{t('popup.textLabel')}<input autoFocus value={text} maxLength={64} onChange={(e) => setText(e.target.value)} dir="auto" /></label>
        <div className="popup-dialog-actions"><button type="submit" className="popup-primary" disabled={!text.trim()}>{t('popup.addText')}</button></div>
      </form>
    </PopupDialog>
  );
}

export function SizeDialog({ size, close, save }: { size: SpreadSize; close: () => void; save: (size: SpreadSize) => void }) {
  const t = useT();
  const [width, setWidth] = useState(String(size.width));
  const [depth, setDepth] = useState(String(size.depth));
  const draft = { width: Number(width), depth: Number(depth) };
  const unit = t('popup.mm');
  const preset = (value: SpreadSize) => {
    setWidth(String(value.width));
    setDepth(String(value.depth));
  };
  return (
    <PopupDialog title={t('popup.pageSize')} close={close}>
      <p>{t('popup.sizePreset')}</p>
      <form onSubmit={(e) => { e.preventDefault(); if (validSpread(draft)) save(draft); }}>
        <div className="popup-size-presets">
          {Object.entries(SPREAD_PRESETS).map(([name, value]) => (
            <button type="button" key={name} aria-label={name.toUpperCase()} aria-pressed={draft.width === value.width && draft.depth === value.depth} onClick={() => preset(value)}>
              <strong><bdi>{name.toUpperCase()}</bdi></strong>
              <small><bdi dir="ltr">{value.width} × {2 * value.depth}</bdi> {t('popup.flatSize', { unit })}</small>
            </button>
          ))}
        </div>
        <div className="popup-size-inputs">
          <DimensionSlider label={t('popup.sizeWidth')} value={draft.width} min={MIN_SPREAD.width} max={MAX_SPREAD.width} unit={unit}
            commit={(n) => setWidth(String(round(clamp(n, MIN_SPREAD.width, MAX_SPREAD.width))))} />
          <DimensionSlider label={t('popup.sizeDepth')} value={draft.depth} min={MIN_SPREAD.depth} max={MAX_SPREAD.depth} unit={unit}
            commit={(n) => setDepth(String(round(clamp(n, MIN_SPREAD.depth, MAX_SPREAD.depth))))} />
        </div>
        <div className="popup-dialog-actions">
          <button type="submit" className="popup-primary" disabled={!validSpread(draft)}>{t('popup.sizeApply')}</button>
        </div>
      </form>
    </PopupDialog>
  );
}

export function ModeDialog({ nextMode, close, apply }: { nextMode: BookMode; close: () => void; apply: (keepArt: boolean) => void }) {
  const t = useT();
  const target = t(nextMode === 'vslot' ? 'popup.modeVSlot' : 'popup.modeParallel');
  return (
    <PopupDialog title={t('popup.modeSwitchTitle', { mode: target })} close={close}>
      <p>{t('popup.modeSwitchCopy', { mode: target })}</p>
      <div className="popup-dialog-actions">
        <button onClick={close}>{t('popup.cancel')}</button>
        <button onClick={() => apply(false)}>{t('popup.modeBlank')}</button>
        <button className="popup-primary" onClick={() => apply(true)}>{t('popup.modeConvert')}</button>
      </div>
    </PopupDialog>
  );
}

export function MakeDialog({ book, blocked, close, onMaterial }: {
  book: Book; blocked: boolean; close: () => void; onMaterial?: (m?: MaterialProfile) => void;
}) {
  const t = useT();
  const rtl = useStore((s) => s.lang === 'he');
  const [images, setImages] = useState<Awaited<ReturnType<typeof loadArtwork>>>();
  const [error, setError] = useState<'artMissing' | 'outputError'>();
  const cardProfiles = (() => {
    try { return loadLibrary().filter((r) => r.profile.kind === 'card').map((r) => r.profile); } catch { return []; }
  })();
  const count = book.layers.filter((l) => l.surface === 'stand' || l.surface === 'vslot').length;
  const strips = book.layers.filter((l) => l.surface === 'stand' && !hasStep(l)).length;
  const pullTabPieces = pullTabsFor(book).length * 2;
  const hasMechanisms = wheelsFor(book).length > 0 || pullTabsFor(book).length > 0;
  const handPaper = outputPaper(book.size, 'hand').name;
  const cutterPaper = outputPaper(book.size, 'cutter').name;
  useEffect(() => {
    if (blocked) return;
    let live = true;
    void loadArtwork(book).then((files) => { if (live) setImages(files); }, () => { if (live) setError('artMissing'); });
    return () => { live = false; };
  }, [book, blocked]);
  const print = (output: 'hand' | 'cutter') => {
    if (!images) return;
    try {
      const html = printDocument(book, images, output, {
        title: t('popup.outputAssembly'), print: t('popup.print'), instructions: t('popup.outputInstructions'), legend: t('popup.outputLegend'),
        actual: t('popup.outputActual'), scale: t('popup.outputScale'), sheet: t('popup.outputSheet'), name: t('popup.artwork'),
        fromLeft: t('popup.outputLeft'), step: t('popup.stepTool'), stepInstructions: t('popup.outputStep'), mountedInstructions: t('popup.outputMounted'), artBottom: t('popup.outputArtBottom'), artLeft: t('popup.position'), unit: t('popup.mm'),
        vfold: t('popup.vFoldTool'), vfoldInstructions: t('popup.outputVFold'),
        vslot: t('popup.vslot'), vslotInstructions: t('popup.outputVSlot'), vslotAngle: t('popup.vslotAngle'), vslotLean: t('popup.vslotLean'), vslotMount: t('popup.vslotMount'), mountSlot: t('popup.mountSlot'), mountTab: t('popup.mountTab'),
        wheel: t('popup.wheelTitle'), wheelInstructions: t('popup.wheelInstructions'),
        pulltab: t('popup.pullTabTitle'), pulltabInstructions: t('popup.pullTabInstructions'),
        floor: t('popup.outputFloor'), back: t('popup.outputBack'), support: t('popup.outputLength'),
      }, rtl);
      const tab = window.open('', '_blank');
      if (!tab) throw new Error('print tab');
      tab.opener = null;
      tab.document.open();
      tab.document.write(html);
      tab.document.close();
    } catch { setError('outputError'); }
  };
  const cutter = (format: 'svg' | 'dxf' = 'svg') => {
    try {
      const { design } = fabricationDesign(book, 'cutter');
      const base = `${safeName(book.title || t('popup.untitled'))}-cut`;
      if (format === 'dxf') {
        const sheets = prepareExport(design).sheets.map((sheet) => withMarks({ ...sheet, registrationInset: CUTTER_MARK_INSET }));
        downloadText(`${base}.dxf`, sheetsToDxf(sheets), 'application/dxf');
      } else downloadText(`${base}.svg`, cuttingFile(design), 'image/svg+xml');
    } catch { setError('outputError'); }
  };
  const action = (name: string, hint: string, go: () => void) => <button className="popup-output" onClick={go} disabled={blocked || !images}>
    <span><strong>{name}</strong><small>{hint}</small></span><Icon name="download" />
  </button>;
  return (
    <PopupDialog title={t('popup.make')} close={close}>
      <p>{t('popup.outputCount', { n: 1 + count + strips + wheelsFor(book).length + pullTabPieces + book.mechanisms.filter((m) => m.kind === 'vfold').length, s: strips })}</p>
      {onMaterial && (
        <label className="row"><span>{t('popup.stockProfile')}</span>
          <select data-testid="popup-material" value={book.material?.id ?? ''} onChange={(e) => {
            const p = cardProfiles.find((x) => x.id === e.target.value);
            onMaterial(p);
          }}>
            <option value="">{t('popup.defaultCard')}</option>
            {cardProfiles.map((p) => <option key={p.id} value={p.id}>{p.nameKey} · {p.thickness} {t('popup.mm')}</option>)}
          </select>
        </label>
      )}
      {(blocked || error) && <p className="popup-warning" role="alert">{t(error ? `popup.${error}` : 'popup.outputBlocked')}</p>}
      {action(t('popup.outputHand'), t('popup.outputHandHint', { paper: handPaper }), () => print('hand'))}
      {action(t('popup.outputCutter'), t('popup.outputCutterHint', { paper: cutterPaper }), () => cutter())}
      {hasMechanisms && action(t('popup.wheelDxf'), t('popup.outputCutterHint', { paper: cutterPaper }), () => cutter('dxf'))}
      {action(t('popup.outputPrint'), t('popup.outputPrintHint', { paper: cutterPaper }), () => print('cutter'))}
    </PopupDialog>
  );
}

export function WheelDialog({ book, initial, close, save }: {
  book: Book; initial: Wheel; close: () => void; save: (wheel: Wheel) => void;
}) {
  const t = useT();
  const [wheel, setWheel] = useState(initial);
  const [x, setX] = useState(String(round(initial.centre.x)));
  const [y, setY] = useState(String(round(initial.centre.y)));
  const page = useRef<SVGSVGElement>(null);
  const candidate = { ...wheel, centre: { x: x.trim() ? Number(x) : NaN, y: y.trim() ? Number(y) : NaN } };
  const fits = wheelFits(book, candidate);
  return <PopupDialog title={t('popup.makeTurn')} close={close}>
    <p>{t('popup.wheelPlace')}</p>
    <label className="row"><span>{t('popup.placement')}</span><select value={wheel.host.face} onChange={(e) => setWheel({
      ...wheel, host: { kind: 'page', face: e.target.value as Wheel['host']['face'] },
    })}>
      <option value="floor">{t('popup.bottomPage')}</option>
      <option value="back">{t('popup.topPage')}</option>
    </select></label>
    <svg ref={page} className="popup-wheel-placement" viewBox={`0 0 ${book.size.width} ${book.size.depth}`}
      aria-hidden="true" onPointerDown={(e) => {
        const p = pointerIn(page.current, e.clientX, e.clientY);
        if (p) { setX(String(round(p.x))); setY(String(round(p.y))); }
      }}>
      <rect width={book.size.width} height={book.size.depth} fill="#efe5cf" />
      <path d={`M0 0H${book.size.width}`} stroke="#9b6e45" strokeWidth="3" />
      {Number.isFinite(candidate.centre.x) && Number.isFinite(candidate.centre.y) &&
        <circle cx={candidate.centre.x} cy={candidate.centre.y} r={wheel.radius}
          fill={fits ? '#5eb6a4' : '#db987f'} stroke={fits ? '#157f75' : '#b95938'} pointerEvents="none" />}
    </svg>
    <div className="row">
      <label>{t('popup.wheelX')} <input dir="ltr" type="number" step=".1" value={x} onChange={(e) => setX(e.target.value)} /></label>
      <label>{t('popup.wheelY')} <input dir="ltr" type="number" step=".1" value={y} onChange={(e) => setY(e.target.value)} /></label>
    </div>
    <DimensionSlider label={t('popup.wheelRadius')} value={wheel.radius} min={MIN_WHEEL_RADIUS} max={MAX_WHEEL_RADIUS} unit={t('popup.mm')}
      preview={(n) => { if (n !== undefined) setWheel((w) => ({ ...w, radius: n })); }}
      commit={(radius) => setWheel((w) => ({ ...w, radius }))} />
    {!fits && <p className="popup-warning" role="status">{t('popup.wheelBlocked')}</p>}
    <p className="note">{t('popup.wheelTrial')}</p>
    <div className="row">
      <button onClick={close}>{t('popup.cancel')}</button>
      <button className="popup-primary" disabled={!fits} onClick={() => save(candidate)}>{t('popup.wheelPlaceAction')}</button>
    </div>
  </PopupDialog>;
}

export function PullTabDialog({ book, initial, close, save }: {
  book: Book; initial: PullTab; close: () => void; save: (tab: PullTab) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState(initial);
  const [x, setX] = useState(String(round(initial.x)));
  const [y, setY] = useState(String(round(initial.y)));
  const page = useRef<SVGSVGElement>(null);
  const candidate: PullTab = { ...tab, x: x.trim() ? Number(x) : NaN, y: y.trim() ? Number(y) : NaN };
  const fits = pullTabFits(book, candidate);
  const { restBox } = pullTabGeometry(candidate, book.size.depth, book.material?.thickness ?? 0.5, book.material?.runningClearance ?? 0.4);
  const hasPos = Number.isFinite(candidate.x) && Number.isFinite(candidate.y);
  return <PopupDialog title={t('popup.makePullTab')} close={close}>
    <p>{t('popup.pullTabPlace')}</p>
    <label className="row"><span>{t('popup.placement')}</span><select value={tab.host.face} onChange={(e) => setTab({
      ...tab, host: { kind: 'page', face: e.target.value as PullTab['host']['face'] },
    })}>
      <option value="floor">{t('popup.bottomPage')}</option>
      <option value="back">{t('popup.topPage')}</option>
    </select></label>
    <svg ref={page} className="popup-wheel-placement" viewBox={`0 0 ${book.size.width} ${book.size.depth}`}
      aria-hidden="true" onPointerDown={(e) => {
        const p = pointerIn(page.current, e.clientX, e.clientY);
        if (p) { setX(String(round(p.x))); setY(String(round(p.y))); }
      }}>
      <rect width={book.size.width} height={book.size.depth} fill="#efe5cf" />
      <path d={`M0 0H${book.size.width}`} stroke="#9b6e45" strokeWidth="3" />
      {hasPos && <>
        <rect x={restBox.left} y={restBox.near} width={Math.max(1, restBox.right - restBox.left)} height={Math.max(1, restBox.far - restBox.near)}
          fill={fits ? '#5eb6a4' : '#db987f'} fillOpacity=".35" stroke={fits ? '#157f75' : '#b95938'} strokeDasharray="3 2" pointerEvents="none" />
        <rect x={candidate.x - candidate.windowW / 2} y={candidate.y - candidate.windowH / 2} width={candidate.windowW} height={candidate.windowH}
          fill={fits ? '#5eb6a4' : '#db987f'} stroke={fits ? '#157f75' : '#b95938'} pointerEvents="none" />
      </>}
    </svg>
    <div className="row">
      <label>{t('popup.wheelX')} <input dir="ltr" type="number" step=".1" value={x} onChange={(e) => setX(e.target.value)} /></label>
      <label>{t('popup.wheelY')} <input dir="ltr" type="number" step=".1" value={y} onChange={(e) => setY(e.target.value)} /></label>
    </div>
    <label className="row"><span>{t('popup.pullTabDir')}</span><select value={tab.direction} onChange={(e) => setTab({ ...tab, direction: e.target.value as 'left' | 'right' })}>
      <option value="right">{t('popup.dirRight')}</option>
      <option value="left">{t('popup.dirLeft')}</option>
    </select></label>
    <DimensionSlider label={t('popup.pullTabWidth')} value={tab.windowW} min={MIN_PULLTAB_W} max={MAX_PULLTAB_W} unit={t('popup.mm')}
      preview={(n) => { if (n !== undefined) setTab((p) => ({ ...p, windowW: n })); }}
      commit={(windowW) => setTab((p) => ({ ...p, windowW }))} />
    <DimensionSlider label={t('popup.pullTabHeight')} value={tab.windowH} min={MIN_PULLTAB_H} max={MAX_PULLTAB_H} unit={t('popup.mm')}
      preview={(n) => { if (n !== undefined) setTab((p) => ({ ...p, windowH: n })); }}
      commit={(windowH) => setTab((p) => ({ ...p, windowH }))} />
    <DimensionSlider label={t('popup.pullTabTravel')} value={tab.travel} min={MIN_PULLTAB_TRAVEL} max={MAX_PULLTAB_TRAVEL} unit={t('popup.mm')}
      preview={(n) => { if (n !== undefined) setTab((p) => ({ ...p, travel: n })); }}
      commit={(travel) => setTab((p) => ({ ...p, travel }))} />
    {!fits && <p className="popup-warning" role="status">{t('popup.pullTabBlocked')}</p>}
    <div className="row">
      <button onClick={close}>{t('popup.cancel')}</button>
      <button className="popup-primary" disabled={!fits} onClick={() => save(candidate)}>{t('popup.makePullTab')}</button>
    </div>
  </PopupDialog>;
}
