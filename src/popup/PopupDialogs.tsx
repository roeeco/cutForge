import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useStore, useT } from '../store/store';
import { downloadText, safeName } from '../ui/download';
import { Icon } from '../ui/icons';
import { clamp, hasStep, round, RECT, validOutline, type Book, type Layer } from './model';
import { PaperArt } from './BookScene';
import { pointerIn } from './camera';
import { cuttingFile, fabricationDesign, loadArtwork, outputPaper, printDocument } from './fabrication';
import type { P2 } from '../model/types';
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

export function OutlineDialog({ layer, close, save }: { layer: Layer; close: () => void; save: (outline: P2[] | undefined) => void }) {
  const t = useT();
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const [outline, setOutline] = useState(layer.outline ?? RECT);
  const [index, setIndex] = useState(0);
  const [invalid, setInvalid] = useState(false);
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
  const pad = Math.max(layer.w, layer.h) * 0.09;
  return (
    <PopupDialog title={t('popup.outline')} close={close}>
      <p>{t('popup.silhouette')}</p>
      <svg ref={svg} className="popup-outline-svg" viewBox={`${-pad} ${-pad} ${layer.w + 2 * pad} ${layer.h + 2 * pad}`} onPointerMove={movePointer} onPointerUp={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}>
        <PaperArt layer={{ ...layer, outline: undefined }} />
        <polygon points={outline.map((p) => `${p.x * layer.w},${(1 - p.y) * layer.h}`).join(' ')} fill="#50b6a126" stroke="#08796b" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {outline.map((p, i) => <circle key={i} role="button" tabIndex={0} aria-label={t('popup.point', { n: i + 1 })} aria-pressed={index === i}
          cx={p.x * layer.w} cy={(1 - p.y) * layer.h} r={pad * 0.19} fill={index === i ? '#08796b' : '#fff'} stroke="#08796b" vectorEffect="non-scaling-stroke"
          onFocus={() => setIndex(i)} onPointerDown={(e) => { e.currentTarget.focus(); drag.current = i; svg.current?.setPointerCapture(e.pointerId); }}
          onKeyDown={(e) => {
            const d = e.shiftKey ? .05 : .01;
            const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0;
            const dy = e.key === 'ArrowDown' ? -d : e.key === 'ArrowUp' ? d : 0;
            if (dx || dy) { e.preventDefault(); move(i, { x: p.x + dx, y: p.y + dy }); }
          }} />)}
      </svg>
      {invalid && <p className="popup-warning" role="status">{t('popup.badOutline')}</p>}
      <div className="popup-dialog-actions">
        <button disabled={outline.length >= 64} onClick={add}>{t('popup.addPoint')}</button>
        <button disabled={outline.length <= 3} onClick={remove}>{t('popup.removePoint')}</button>
        <button onClick={() => { setOutline(RECT); setIndex(0); setInvalid(false); }}>{t('popup.resetOutline')}</button>
        <button className="popup-primary" onClick={() => save(outline === RECT ? undefined : outline)}>{t('popup.done')}</button>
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

export function MakeDialog({ book, blocked, close }: { book: Book; blocked: boolean; close: () => void }) {
  const t = useT();
  const rtl = useStore((s) => s.lang === 'he');
  const [images, setImages] = useState<Awaited<ReturnType<typeof loadArtwork>>>();
  const [error, setError] = useState<'artMissing' | 'outputError'>();
  const count = book.layers.filter((l) => l.surface === 'stand').length;
  const strips = book.layers.filter((l) => l.surface === 'stand' && !hasStep(l)).length;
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
        vfold: t('popup.vFoldTool'), vfoldInstructions: t('popup.outputVFold'), floor: t('popup.outputFloor'), back: t('popup.outputBack'), support: t('popup.outputLength'),
      }, rtl);
      const tab = window.open('', '_blank');
      if (!tab) throw new Error('print tab');
      tab.opener = null;
      tab.document.open();
      tab.document.write(html);
      tab.document.close();
    } catch { setError('outputError'); }
  };
  const cutter = () => {
    try {
      const { design } = fabricationDesign(book, 'cutter');
      downloadText(`${safeName(book.title || t('popup.untitled'))}-cut.svg`, cuttingFile(design), 'image/svg+xml');
    } catch { setError('outputError'); }
  };
  const action = (name: string, hint: string, go: () => void) => <button className="popup-output" onClick={go} disabled={blocked || !images}>
    <span><strong>{name}</strong><small>{hint}</small></span><Icon name="download" />
  </button>;
  return (
    <PopupDialog title={t('popup.make')} close={close}>
      <p>{t('popup.outputCount', { n: 1 + count + strips + book.mechanisms.filter((m) => m.kind === 'vfold').length, s: strips })}</p>
      {(blocked || error) && <p className="popup-warning" role="alert">{t(error ? `popup.${error}` : 'popup.outputBlocked')}</p>}
      {action(t('popup.outputHand'), t('popup.outputHandHint', { paper: handPaper }), () => print('hand'))}
      {action(t('popup.outputCutter'), t('popup.outputCutterHint', { paper: cutterPaper }), cutter)}
      {action(t('popup.outputPrint'), t('popup.outputPrintHint', { paper: cutterPaper }), () => print('cutter'))}
    </PopupDialog>
  );
}
