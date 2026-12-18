import { useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent, type DragEvent } from 'react';
import { isImageFile, putImage, usePreview } from '../io/images';
import { translate } from '../i18n';
import { useStore, useT } from '../store/store';
import { Icon, Logo } from '../ui/icons';
import type { P2 } from '../model/types';
import { BookScene, ArtImage, ArtworkImage, ClosedFootprintView, SideView } from './BookScene';
import { DEFAULT_CAMERA, pointerIn, projection, turnCamera, vslotWingFrame, type Camera } from './camera';
import { chooseStepSupport, closedReach, fitMechanism, mechanismConflicts, MAX_MECHANISMS, newStep, resizeSpread, stepRise, type Mechanism, type Step } from './mechanisms';
import { MakeDialog, ModeDialog, OutlineDialog, PullTabDialog, SizeDialog, TextDialog, WheelDialog } from './PopupDialogs';
import {
  CLEARANCE, MAX_LAYERS, STAND_H_MAX, STEP_D_MAX, STEP_D_MIN, STEP_EDGE, STEP_H_MAX, STEP_H_MIN, STEP_W_MAX, STEP_W_MIN, TAB,
  alignLayer, alignmentRoom, artLeft, artPositionLimits, artworkSizeLimits, attachStep, bookMode, bookOrientation, changeSurface, clamp,
  convertBookMode, fitDepth, hasStep, maxOpenAngle, moveArtLeft, moveLayer, newLayer, remaining, resizeFromCorner, resizeLayer, resizeStep, round,
  standHeight, stepHeight, supportLayout, surfaceMax, surfaceMin, validOutline, type Art, type ArtCorner, type Book, type BookMode, type Layer, type Surface,
} from './model';
import { traceImage } from '../trace';
import { DimensionSlider } from './DimensionSlider';
import { advanceLesson, isLessonReady, rewindLesson, startLesson, updateLessonFrame, type Lesson } from './lesson';
import { sample, sampleKind, sampleVSlot } from './sample';
import { finishWelcome, loadBook, recoveryBook, saveBook, sawWelcome } from './session';
import { VSLOT_ALPHA_MAX, VSLOT_ALPHA_MIN, VSLOT_FOLD_MAX, VSLOT_FOLD_MIN, vslotAlpha, vslotBeta, vslotBetaLimits, vslotDir, vslotFitX, vslotFold, vslotLayout, vslotMount } from './vslot';
import {
  MAX_ATTACHMENTS, MAX_WHEELS, placePullTab, placeWheel, pullTabFits, pullTabFromLayer, pullTabGeometry, pullTabInBounds, pullTabsFor,
  wheelFits, wheelFromLayer, wheelGeometry, wheelInBounds, wheelsFor, type PullTab, type Wheel,
} from './attachments';
import { downloadText } from '../ui/download';
import './popup.css';

type History = { past: Book[]; book: Book; future: Book[] };
type Command = 'undo' | 'redo' | ((book: Book) => Book);

function history(state: History, action: Command): History {
  const { past, book, future } = state;
  if (action === 'undo') return past.length ? { past: past.slice(0, -1), book: past[past.length - 1], future: [book, ...future] } : state;
  if (action === 'redo') return future.length ? { past: [...past, book], book: future[0], future: future.slice(1) } : state;
  const next = action(book);
  return next === book ? state : { past: [...past.slice(-49), book], book: next, future: [] };
}

function BookIcon({ size = 22 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 5.5C9 3.2 5.4 3.1 2.5 4.5v14.6c3-1.6 6.3-1.5 9.5.8 3.2-2.3 6.5-2.4 9.5-.8V4.5C18.6 3.1 15 3.2 12 5.5Zm0 0v14.4" />
  </svg>;
}

function MechanismIcon({ kind, size = 23 }: { kind: Mechanism['kind'] | 'orbit'; size?: number }) {
  const paths = {
    step: 'M3 18h6v-5h6V8h6M3 14h4v-4h6V5h8',
    vfold: 'M3 18 12 5l9 13-9-3-9 3Zm9-13v10',
    orbit: 'M20 12c0 3-3.6 5-8 5s-8-2-8-5 3.6-5 8-5 8 2 8 5Zm-3-3 3 3 1-4M10 20c-2.2-1.5-2.4-5.6-1-9.9 1.5-4.3 4.2-7.3 6.4-6.5',
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]} /></svg>;
}

type PageDrop = { x: number; y: number; surface: 'stand' | 'back' | 'vslot' };
type ArtworkDrop = PageDrop | { mechanismId: string; kind: Mechanism['kind'] };

type Drag =
  | { kind: 'layer'; pointer: number; layer: Layer; start: P2; latest?: Layer }
  | { kind: 'mechanism'; pointer: number; mechanism: Mechanism; start: number; latest?: Mechanism }
  | { kind: 'resize'; pointer: number; layer: Layer; corner: ArtCorner; start: P2; frame: { local: (p: P2) => P2 | null }; latest?: Layer }
  | { kind: 'wheel'; pointer: number; wheel: Wheel; start: number; value: number }
  | { kind: 'pulltab'; pointer: number; tab: PullTab; start: number; value: number }
  | { kind: 'orbit'; pointer: number; camera: Camera; start: P2; moved: boolean; clear: boolean };

function useArtworkMissing(art?: Art) {
  return usePreview(art && !sampleKind(art.id) ? art.id : undefined) === 'missing';
}

export function PopupApp() {
  const t = useT();
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  const [state, edit] = useReducer(history, t('popup.untitled'), (title) => ({ past: [], book: loadBook(title), future: [] }));
  const [angle, setAngle] = useState(() => bookMode(state.book) === 'vslot' ? 180 : 90);
  const [camera, setCamera] = useState(DEFAULT_CAMERA);
  const [orbit, setOrbit] = useState(false);
  const [selectedId, select] = useState<string>();
  const [closing, setClosing] = useState(false);
  const [lesson, setLesson] = useState<Lesson | null>(() => recoveryBook() || wheelsFor(state.book).length || sawWelcome() || bookMode(state.book) === 'vslot' || state.book.layers.length || state.book.mechanisms.length ? null : startLesson(false));
  const [wheelDraft, setWheelDraft] = useState<Wheel>();
  const [wheelAngles, setWheelAngles] = useState<Record<string, number>>({});
  const [pullTabDraft, setPullTabDraft] = useState<PullTab>();
  const [pullAmounts, setPullAmounts] = useState<Record<string, number>>({});
  const [allowWheels, setAllowWheels] = useState(true);
  const [dialog, setDialog] = useState<'make' | 'outline' | 'text' | 'size' | 'mode'>();
  const [pendingMode, setPendingMode] = useState<BookMode>();
  const [draft, setDraft] = useState<Layer | Mechanism>();
  const [hint, setHint] = useState<'importError' | 'limit' | 'mechanismLimit' | 'wheelBlocked'>();
  const [storage, setStorage] = useState(true);
  const [importing, setImporting] = useState(false);
  const [drop, setDrop] = useState<ArtworkDrop>();
  const dropLabel = drop && ('mechanismId' in drop ? (drop.kind === 'step' ? 'popup.dropStep' : 'popup.dropFold') : drop.surface === 'vslot' ? 'popup.dropVSlot' : drop.surface === 'back' ? 'popup.dropBack' : 'popup.dropStand');
  const [titleDraft, setTitleDraft] = useState<string>();
  const file = useRef<HTMLInputElement>(null);
  const replacing = useRef<string | undefined>(undefined);
  const svg = useRef<SVGSVGElement>(null);
  const prompt = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const editAngle = useRef(angle);
  const drag = useRef<Drag | undefined>(undefined);

  const book = state.book;
  const size = book.size;
  const recovered = recoveryBook();
  const wheels = wheelsFor(book);
  const pullTabs = pullTabsFor(book);
  const selectedWheel = !lesson ? wheels.find((w) => w.id === selectedId) : undefined;
  const selectedPullTab = !lesson ? pullTabs.find((p) => p.id === selectedId) : undefined;
  const wheelProblem = !lesson && wheels.some((w) => !wheelFits(book, w));
  const pullTabProblem = !lesson && pullTabs.some((p) => !pullTabFits(book, p));
  const displayTitle = (['en', 'he'] as const).some((locale) => book.title === translate(locale, 'popup.untitled'))
    ? t('popup.untitled') : book.title;
  const printBook = useMemo(() => displayTitle === book.title ? book : { ...book, title: displayTitle }, [book, displayTitle]);
  const preview = useMemo(() => {
    if (!draft) return book;
    return 'kind' in draft
      ? { ...book, mechanisms: book.mechanisms.map((m) => m.id === draft.id ? draft : m) }
      : { ...book, layers: book.layers.map((l) => l.id === draft.id ? draft : l) };
  }, [book, draft]);
  const sampleBook = useMemo(() => sample(translate(lang, 'popup.sample'), {
    peaks: translate(lang, 'popup.peaks'), cabin: translate(lang, 'popup.cabin'),
    pine: translate(lang, 'popup.pine'), sun: translate(lang, 'popup.sun'),
  }), [lang]);
  const sampleVSlotBook = useMemo(() => sampleVSlot(translate(lang, 'popup.sample'), {
    peaks: translate(lang, 'popup.peaks'), cabin: translate(lang, 'popup.cabin'),
    pine: translate(lang, 'popup.pine'), sun: translate(lang, 'popup.sun'),
  }), [lang]);
  const lessonBook = useMemo(() => lesson ? { ...sampleBook, layers: sampleBook.layers.map((l) => l.id === 'cabin' ? { ...l, depth: lesson.frame.depth } : l) } : null, [sampleBook, lesson]);
  const shown = lessonBook ?? preview;
  const mode = bookMode(shown);
  const orientation = bookOrientation(shown);
  const maxAngle = maxOpenAngle(shown);
  const currentAngle = lesson?.frame.angle ?? angle;
  const selected = shown.layers.find((l) => l.id === (lesson ? 'cabin' : selectedId));
  const selectedMechanism = shown.mechanisms.find((m) => m.id === selectedId);
  const foldArt = selectedMechanism?.kind === 'vfold' ? selectedMechanism.art : undefined;
  const missing = useArtworkMissing(selected?.art ?? foldArt ?? selectedWheel?.art ?? selectedPullTab?.art);
  const { supports, conflicts, stepMounts } = useMemo(() => supportLayout(shown), [shown]);
  const vslots = useMemo(() => vslotLayout(shown), [shown]);
  const blockedMechanisms = useMemo(() => mechanismConflicts(shown, supports), [shown, supports]);
  const mechanismProblem = blockedMechanisms.size > 0;
  const overflowingStep = shown.mechanisms.find((m): m is Step => m.kind === 'step' && closedReach(m) > shown.size.depth - CLEARANCE);
  const stepFix = overflowingStep ? Math.floor((shown.size.depth - CLEARANCE - stepRise(overflowingStep)) * 10) / 10 : 0;
  const view = projection(currentAngle, lesson ? DEFAULT_CAMERA : camera, shown.size, lesson ? 'horizontal' : orientation);
  const clearance = (layer: Layer) => remaining(layer, shown.size);
  const empty = !book.layers.length && !book.mechanisms.length && !wheels.length && !pullTabs.length;
  const worst = shown.layers.filter((l) => mode === 'vslot' ? l.surface === 'vslot' : l.surface === 'stand').reduce<Layer | undefined>((a, l) => !a || clearance(l) < clearance(a) ? l : a, undefined);
  const invalid = worst && clearance(worst) < CLEARANCE;
  const fix = invalid ? worst : undefined;
  const conflict = shown.layers.find((l) => conflicts.has(l.id));
  const vslotConflict = shown.layers.find((l) => l.surface === 'vslot' && vslots.conflicts.has(l.id));
  const section = lesson ? selected : fix ?? conflict ?? (selected?.surface === 'stand' ? selected : worst);
  const sceneLabel = t('popup.scene', { angle: currentAngle });

  useEffect(() => { setStorage(saveBook(state.book)); }, [state.book]);
  useEffect(() => {
    if (lesson) prompt.current?.focus({ preventScroll: true });
  }, [lesson?.step]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (lesson || dialog || wheelDraft || e.target instanceof HTMLElement && (e.target.matches('input, textarea, select') || e.target.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        edit(e.shiftKey || e.key.toLowerCase() === 'y' ? 'redo' : 'undo');
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [lesson, dialog, wheelDraft]);

  const patch = (id: string, transform: (layer: Layer) => Layer) => {
    edit((b) => {
      const layer = b.layers.find((l) => l.id === id);
      if (!layer) return b;
      const next = transform(layer);
      return JSON.stringify(next) === JSON.stringify(layer) ? b : { ...b, layers: b.layers.map((l) => l.id === id ? next : l) };
    });
  };
  const put = (layer: Layer) => patch(layer.id, () => layer);
  const remove = (layer: Layer) => {
    edit((b) => ({ ...b, layers: b.layers.filter((l) => l.id !== layer.id) }));
    select(undefined);
  };
  const patchMechanism = (id: string, update: (mechanism: Mechanism) => Mechanism) => edit((b) => {
    const m = b.mechanisms.find((part) => part.id === id);
    if (!m) return b;
    const next = fitMechanism(update(m), b.size);
    return JSON.stringify(next) === JSON.stringify(m) ? b : {
      ...b, mechanisms: b.mechanisms.map((part) => part.id === id ? next : part),
    };
  });
  const addStep = () => {
    if (book.mechanisms.length >= MAX_MECHANISMS) { setHint('mechanismLimit'); return; }
    const m = newStep(book, supports);
    edit((b) => ({ ...b, mechanisms: [...b.mechanisms, m] }));
    select(m.id);
    setOrbit(false);
    setClosing(false);
    setAngle(90);
    setHint(undefined);
  };
  const mountOnStep = (layer: Layer) => {
    if (hasStep(layer)) return;
    put(chooseStepSupport(book, layer));
    setOrbit(false);
  };
  const removeMechanism = (id: string) => {
    edit((b) => ({ ...b, mechanisms: b.mechanisms.filter((m) => m.id !== id) }));
    select(undefined);
  };
  const mechanismName = (m: Mechanism) => t(m.kind === 'step' ? 'popup.stepTool' : 'popup.vFoldTool');
  const pick = (id?: string) => {
    replacing.current = id;
    file.current?.click();
  };
  const insert = (arts: Art[], where?: PageDrop, replaceId?: string, outlines?: Map<string, P2[]>) => {
    if (!arts.length) return;
    if (replaceId) {
      if (wheels.some((w) => w.id === replaceId)) {
        edit((b) => ({ ...b, attachments: (b.attachments ?? []).map((a) => a.id === replaceId && a.kind === 'wheel' ? { ...a, art: arts[0] } : a) }));
        select(replaceId);
        return;
      }
      if (pullTabs.some((p) => p.id === replaceId)) {
        edit((b) => ({ ...b, attachments: (b.attachments ?? []).map((a) => a.id === replaceId && a.kind === 'pulltab' ? { ...a, art: arts[0] } : a) }));
        select(replaceId);
        return;
      }
      const outline = outlines?.get(arts[0].id);
      const mechanism = book.mechanisms.find((m) => m.id === replaceId);
      if (mechanism?.kind === 'step') {
        if (book.layers.length >= MAX_LAYERS) { setHint('limit'); return; }
        const layer = { ...newLayer(arts[0], 'stand', mechanism.x + mechanism.width / 2, mechanism.depth, size), id: mechanism.id, outline };
        edit((b) => {
          const step = b.mechanisms.find((m) => m.id === replaceId);
          if (step?.kind !== 'step' || b.layers.length >= MAX_LAYERS) return b;
          return { ...b, mechanisms: b.mechanisms.filter((m) => m.id !== replaceId), layers: [...b.layers, attachStep(layer, step, b.size)] };
        });
        select(layer.id);
        setOrbit(false);
      } else if (mechanism?.kind === 'vfold') {
        patchMechanism(replaceId, (m) => m.kind === 'vfold' ? { ...m, art: arts[0] } : m);
      } else patch(replaceId, (l) => ({ ...l, art: arts[0], outline, holes: undefined, engraves: undefined }));
      return;
    }
    const existing = book.layers.length;
    const defaultSurface: Surface = mode === 'vslot' ? 'vslot' : 'stand';
    const layers = arts.slice(0, MAX_LAYERS - existing).map((art, i) => {
      const offset = existing + i;
      const surface = where?.surface ?? defaultSurface;
      const outline = outlines?.get(art.id);
      if (surface === 'vslot') {
        const layer = newLayer(art, 'vslot', where ? where.x + i * 16 : size.width / 2 + [0, 34, -34][offset % 3], 0, size);
        return outline ? { ...layer, outline } : layer;
      }
      const layer = newLayer(art, surface,
        where ? where.x + i * 12 : size.width / 2 + [0, 40, -40][offset % 3],
        where ? where.y + i * 8 : 30 + (offset % 4) * 8, size);
      return outline && surface === 'stand' ? { ...layer, outline } : layer;
    });
    if (layers.length !== arts.length) setHint('limit');
    if (!layers.length) return;
    edit((b) => ({ ...b, layers: [...b.layers, ...layers].slice(0, MAX_LAYERS) }));
    select(layers[0].id);
    setClosing(false);
    setAngle(mode === 'vslot' ? 180 : 90);
  };
  const autoTraceBlob = async (blob: Blob) => {
    try {
      const { result } = await traceImage(blob, {
        source: 'auto',
        offsetMm: 1,
        smoothness: 0.35,
        seatBottom: mode === 'vslot',
        physicalW: 68,
        physicalH: 60,
      });
      if (result.hasCleanSubject && validOutline(result.outline)) return result.outline;
    } catch {
      // Fallback to default rectangular outline.
    }
    return undefined;
  };
  const importFiles = async (files: File[], where?: PageDrop, replaceId?: string) => {
    if (!files.length || busy.current || lesson) return;
    busy.current = true;
    setImporting(true);
    setHint(undefined);
    const results: Art[] = [];
    const outlines = new Map<string, P2[]>();
    let failed = false;
    const capacity = replaceId ? 1 : MAX_LAYERS - book.layers.length;
    const batch = files.slice(0, capacity);
    try {
      for (const f of batch) {
        if (!isImageFile(f) || f.size > 20 * 1024 * 1024) { failed = true; continue; }
        try {
          const art = await putImage(f, f.name.slice(0, 160));
          results.push(art);
          const outline = await autoTraceBlob(f);
          if (outline) outlines.set(art.id, outline);
        }
        catch { failed = true; }
      }
      insert(results, where, replaceId, outlines);
      if (failed) setHint('importError');
      else if (batch.length < files.length) setHint('limit');
    } finally {
      busy.current = false;
      setImporting(false);
    }
  };
  const addText = async (text: string) => {
    if (busy.current) return;
    setDialog(undefined);
    busy.current = true;
    setImporting(true);
    setHint(undefined);
    try {
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) throw new Error('canvas');
      const font = 'bold 80px system-ui';
      context.font = font;
      canvas.width = Math.ceil(context.measureText(text).width + 48);
      canvas.height = 132;
      context.font = font;
      context.fillStyle = '#254e45';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(text, canvas.width / 2, 68);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error('text'))));
      const art = await putImage(blob, text);
      const outline = await autoTraceBlob(blob);
      const outlines = new Map<string, P2[]>();
      if (outline) outlines.set(art.id, outline);
      insert([art], undefined, undefined, outlines);
    } catch { setHint('importError'); }
    finally {
      busy.current = false;
      setImporting(false);
    }
  };

  const point = (e: { clientX: number; clientY: number }, surface: Surface) => {
    const p = pointerIn(svg.current, e.clientX, e.clientY);
    return p && (surface === 'back' ? view.back(p) : view.floor(p));
  };
  const locateDrop = (e: DragEvent): ArtworkDrop | undefined => {
    const part = e.target instanceof Element ? e.target.closest('[data-mechanism]')?.getAttribute('data-mechanism') : undefined;
    const mechanism = book.mechanisms.find((m) => m.id === part);
    if (mechanism) return { mechanismId: mechanism.id, kind: mechanism.kind };
    if (part && book.layers.some((l) => l.id === part && hasStep(l))) return { mechanismId: part, kind: 'step' };
    const p = pointerIn(svg.current, e.clientX, e.clientY);
    if (!p) return;
    const floor = view.floor(p);
    const inPage = (q: P2 | null): q is P2 => !!q && q.x >= 0 && q.x <= size.width && q.y >= 0 && q.y <= size.depth;
    if (mode === 'vslot') {
      if (inPage(floor)) return { x: floor.x, y: 0, surface: 'vslot' } as const;
      const back = view.back(p);
      if (view.front && inPage(back)) return { x: back.x, y: 0, surface: 'vslot' } as const;
      return;
    }
    if (inPage(floor)) return { x: floor.x, y: floor.y, surface: 'stand' } as const;
    const back = view.back(p);
    if (view.front && inPage(back)) return { x: back.x, y: back.y, surface: 'back' } as const;
  };
  const wantsOrbit = (e: ReactPointerEvent) => orbit || e.shiftKey || e.button === 2 || closing;
  const startCanvasGesture = (e: ReactPointerEvent<HTMLElement>) => {
    if (lesson || drag.current || (e.button !== 0 && e.button !== 2) || !svg.current?.contains(e.target as Node)) return;
    e.preventDefault();
    drag.current = { kind: 'orbit', pointer: e.pointerId, camera, start: { x: e.clientX, y: e.clientY }, moved: false, clear: !wantsOrbit(e) };
    svg.current.setPointerCapture(e.pointerId);
  };
  const startDrag = (e: ReactPointerEvent<SVGGElement>, layer: Layer) => {
    if (lesson || drag.current || e.button !== 0 || wantsOrbit(e)) return;
    e.stopPropagation();
    select(layer.id);
    if (layer.surface === 'vslot') {
      const p = pointerIn(svg.current, e.clientX, e.clientY);
      if (!p || angle < 40) return;
      e.preventDefault();
      drag.current = { kind: 'layer', pointer: e.pointerId, layer, start: { x: view.onSpine(p), y: 0 } };
      svg.current?.setPointerCapture(e.pointerId);
      return;
    }
    const p = point(e, layer.surface);
    if (!p || angle < 40) return;
    e.preventDefault();
    drag.current = { kind: 'layer', pointer: e.pointerId, layer, start: p };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const startMechanismDrag = (e: ReactPointerEvent<SVGGElement>, mechanism: Mechanism) => {
    if (lesson || drag.current || e.button !== 0 || wantsOrbit(e)) return;
    e.stopPropagation();
    select(mechanism.id);
    const p = pointerIn(svg.current, e.clientX, e.clientY);
    if (!p || angle < 40) return;
    e.preventDefault();
    drag.current = { kind: 'mechanism', pointer: e.pointerId, mechanism, start: view.onSpine(p) };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const startResize = (e: ReactPointerEvent<SVGGElement>, layer: Layer, corner: ArtCorner) => {
    if (lesson || drag.current || e.button !== 0 || wantsOrbit(e)) return;
    e.stopPropagation();
    const frame = layer.surface === 'vslot'
      ? vslotWingFrame(layer, currentAngle, corner.right ? 'floor' : 'back', view)
      : view.artFrame(layer);
    const p = pointerIn(svg.current, e.clientX, e.clientY);
    const start = p && frame.local(p);
    if (!start) return;
    e.preventDefault();
    drag.current = { kind: 'resize', pointer: e.pointerId, layer, corner, start, frame };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const wheelPointer = (e: ReactPointerEvent, wheel: Wheel) => {
    const p = point(e, wheel.host.face);
    return p && Math.atan2((p.y - wheel.centre.y) * (wheel.host.face === 'floor' ? -1 : 1), p.x - wheel.centre.x);
  };
  const turnWheel = (id: string, value: number) => setWheelAngles((angles) => ({ ...angles, [id]: value }));
  const startWheel = (e: ReactPointerEvent<SVGGElement>, wheel: Wheel) => {
    if (closing || lesson || wantsOrbit(e)) return;
    e.stopPropagation();
    select(wheel.id);
    const start = wheelPointer(e, wheel);
    if (start === null) return;
    drag.current = { kind: 'wheel', pointer: e.pointerId, wheel, start, value: wheelAngles[wheel.id] ?? 0 };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const setPullAmount = (id: string, value: number) => setPullAmounts((m) => ({ ...m, [id]: clamp(Math.round(value), 0, 100) }));
  const startPullTab = (e: ReactPointerEvent<SVGGElement>, tab: PullTab) => {
    if (closing || lesson || wantsOrbit(e)) return;
    e.stopPropagation();
    select(tab.id);
    const p = point(e, tab.host.face);
    if (!p) return;
    drag.current = { kind: 'pulltab', pointer: e.pointerId, tab, start: p.x, value: pullAmounts[tab.id] ?? 100 };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const dragTo = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    if (d.kind === 'wheel') {
      const current = wheelPointer(e, d.wheel);
      if (current !== null) turnWheel(d.wheel.id, ((d.value + (current - d.start) * 180 / Math.PI) % 360 + 360) % 360);
      return;
    }
    if (d.kind === 'pulltab') {
      const p = point(e, d.tab.host.face);
      if (p) {
        const sign = d.tab.direction === 'right' ? 1 : -1;
        const deltaPct = ((p.x - d.start) * sign / d.tab.travel) * 100;
        setPullAmount(d.tab.id, d.value + deltaPct);
      }
      return;
    }
    if (d.kind === 'orbit') {
      const dx = e.clientX - d.start.x, dy = e.clientY - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      setCamera(turnCamera(d.camera, dx * 0.52, -dy * 0.38));
      return;
    }
    if (d.kind === 'resize') {
      const svgPoint = pointerIn(svg.current, e.clientX, e.clientY);
      const p = svgPoint && d.frame.local(svgPoint);
      if (!p) return;
      const dx = (p.x - d.start.x) * (d.corner.right ? 1 : -1);
      const dy = (p.y - d.start.y) * (d.corner.bottom ? 1 : -1);
      if (d.layer.surface === 'vslot') {
        const fold = vslotFold(d.layer);
        const wingW = d.layer.w * (d.corner.right ? 1 - fold : fold);
        const y = d.corner.bottom ? 0 : d.layer.h;
        if (!d.latest && Math.hypot(dx, y ? dy : 0) < 0.6) return;
        const scale = 1 + (dx * wingW + dy * y) / (wingW ** 2 + y ** 2);
        d.latest = resizeFromCorner(d.layer, d.corner, scale, size);
      } else {
        const y = d.corner.bottom && d.layer.surface === 'stand' ? 0 : d.layer.h;
        if (!d.latest && Math.hypot(dx, y ? dy : 0) < 0.6) return;
        const scale = 1 + (dx * d.layer.w + dy * y) / (d.layer.w ** 2 + y ** 2);
        d.latest = resizeFromCorner(d.layer, d.corner, scale, size);
      }
    } else if (d.kind === 'mechanism') {
      const p = pointerIn(svg.current, e.clientX, e.clientY);
      if (!p) return;
      const dx = view.onSpine(p) - d.start;
      if (!d.latest && Math.abs(dx) < 1) return;
      d.latest = fitMechanism({ ...d.mechanism, x: d.mechanism.x + dx }, size);
    } else if (d.layer.surface === 'vslot') {
      const p = pointerIn(svg.current, e.clientX, e.clientY);
      if (!p) return;
      const dx = view.onSpine(p) - d.start.x;
      if (!d.latest && Math.abs(dx) < 1) return;
      d.latest = moveLayer(d.layer, d.layer.x + dx, 0, size);
    } else {
      const p = point(e, d.layer.surface);
      if (!p) return;
      const dx = p.x - d.start.x, dy = p.y - d.start.y;
      if (!d.latest && Math.hypot(dx, dy) < 1) return;
      d.latest = moveLayer(d.layer, d.layer.x + dx, d.layer.depth + dy, size);
    }
    setDraft(d.latest);
  };
  const finishDrag = (e: ReactPointerEvent<HTMLElement>, commit: boolean) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = undefined;
    if (d.kind === 'wheel') {
      if (!commit) turnWheel(d.wheel.id, d.value);
      return;
    }
    if (d.kind === 'pulltab') {
      if (!commit) setPullAmount(d.tab.id, d.value);
      return;
    }
    if (d.kind === 'orbit') {
      if (!commit && d.moved) setCamera(d.camera);
      if (commit && !d.moved && d.clear) select(undefined);
      return;
    }
    setDraft(undefined);
    if (!commit || !d.latest) return;
    if (d.kind === 'layer' || d.kind === 'resize') put(d.latest);
    else {
      const next = d.latest;
      patchMechanism(next.id, () => next);
    }
  };
  const changeCamera = (yaw: number, tilt: number) => setCamera((c) => turnCamera(c, yaw, tilt));
  const cameraKeys = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const dx = e.key === 'ArrowLeft' ? -15 : e.key === 'ArrowRight' ? 15 : 0;
    const dy = e.key === 'ArrowUp' ? 9 : e.key === 'ArrowDown' ? -9 : 0;
    if (dx || dy || e.key === 'Home') {
      e.preventDefault();
      if (dx || dy) changeCamera(dx, dy);
      else setCamera(DEFAULT_CAMERA);
    }
  };

  const applyMode = (nextMode: BookMode, keepArt: boolean) => {
    if (keepArt && (wheels.length || pullTabs.length) && nextMode !== 'parallel') {
      setHint('wheelBlocked');
      setDialog(undefined);
      return;
    }
    edit((b) => convertBookMode(b, nextMode, keepArt));
    select(undefined);
    setClosing(false);
    setLesson(null);
    setCamera(DEFAULT_CAMERA);
    setAngle(nextMode === 'vslot' ? 180 : 90);
    setDialog(undefined);
    setPendingMode(undefined);
  };
  const requestMode = (nextMode: BookMode) => {
    if (nextMode === mode) return;
    if (empty) applyMode(nextMode, false);
    else {
      setPendingMode(nextMode);
      setDialog('mode');
    }
  };
  const loadSample = () => {
    edit((b) => resizeSpread(mode === 'vslot' ? sampleVSlotBook : sampleBook, b.size));
    select('cabin');
    setClosing(false);
    setAngle(mode === 'vslot' ? 180 : 90);
  };
  const leaveLesson = (how: 'exit' | 'keep' | 'add') => {
    if (!lesson) return;
    finishWelcome();
    if (!lesson.replay && how === 'keep' && lessonBook) {
      edit(() => lessonBook);
      select('cabin');
    }
    setLesson(null);
    if (how === 'add') pick();
  };
  const setFrame = (patch: Partial<Lesson['frame']>) => setLesson((s) => s && updateLessonFrame(s, patch));
  const step = lesson?.step ?? -1;
  const depthStep = step === 1 || step === 3;
  const lessonReady = !!lesson && isLessonReady(lesson, selected ? clearance(selected) : undefined, CLEARANCE);
  const lessonKeys = ['lesson1', 'lesson2', 'lesson3', 'lesson4'] as const;
  const hintKeys = ['lesson1Hint', 'lesson2Hint', 'lesson3Hint', 'lesson4Hint'] as const;
  const nextStep = () => setLesson((s) => s && advanceLesson(s));
  const previousStep = () => setLesson((s) => s && rewindLesson(s));

  const showClosing = () => {
    if (!closing) editAngle.current = angle;
    setClosing(!closing);
    setAngle(closing ? editAngle.current : 0);
  };
  const unit = t('popup.mm');
  const changeDimension = (label: string, value: number, min: number, max: number, next: (value: number) => Layer | Mechanism, unitLabel = unit) => (
    <DimensionSlider label={label} value={value} min={min} max={max} unit={unitLabel}
      preview={(n) => setDraft(n === undefined ? undefined : next(n))}
      commit={(n) => {
        const part = next(n);
        if ('kind' in part) patchMechanism(part.id, () => part);
        else put(part);
      }} />
  );
  const lastingLayer = selected && (book.layers.find((l) => l.id === selected.id) ?? selected);
  const stepMounted = !!selected && hasStep(selected);
  const depthControl = selected?.surface === 'stand' && lastingLayer && changeDimension(
    t(stepMounted ? 'popup.stepDepth' : 'popup.distance'), selected.depth, surfaceMin(selected), surfaceMax(selected, size),
    (n) => moveLayer(lastingLayer, lastingLayer.x, n, size),
  );
  const artPosition = selected && artPositionLimits(selected, size);
  const widthLimits = selected && artworkSizeLimits(selected, 'w', size);
  const heightLimits = selected && artworkSizeLimits(selected, 'h', size);
  const stockStep = selectedMechanism?.kind === 'step' && book.mechanisms.find((m): m is Step => m.id === selectedMechanism.id && m.kind === 'step');
  const vslotFixX = fix?.surface === 'vslot' ? vslotFitX(fix, shown.size) : undefined;
  const nextFit = fix ? (fix.surface === 'vslot' ? (vslotFixX ?? 0) : fitDepth(fix, shown.size)) : 0;
  const canFix = !!fix && (fix.surface === 'vslot' ? vslotFixX !== undefined : nextFit >= surfaceMin(fix));

  if (recovered) return <div className="popup-app" data-testid="popup-recovery">
    <header className="popup-header">
      <a className="popup-brand" href="#" aria-label={t('popup.backToDesigns')}><Logo /><span>{t('app.name')}</span></a>
    </header>
    <section className="popup-card">
      <h2>{t('popup.bookRecovery')}</h2>
      <p>{t('popup.bookRecoveryHelp')}</p>
      <button onClick={() => downloadText('cutforge-book-recovery.json', recovered, 'application/json')}>{t('popup.bookRecovery')}</button>
    </section>
  </div>;

  return (
    <div className="popup-app" data-testid="popup-app" aria-busy={importing}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={(e) => e.preventDefault()}>
      <header className="popup-header">
        <a className="popup-brand" href="#" aria-label={t('popup.backToDesigns')}><Logo /><span>{t('app.name')}</span></a>
        <div className="popup-project">
          <input aria-label={t('popup.name')} title={t('popup.name')} maxLength={80} dir="auto" readOnly={!!lesson}
            value={lesson ? shown.title : titleDraft ?? displayTitle} onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              const title = titleDraft?.trim();
              if (title && title !== displayTitle) edit((b) => ({ ...b, title }));
              setTitleDraft(undefined);
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        </div>
        <h1>{t('popup.title')}</h1>
        <div className="popup-head-actions">
          <button className="popup-quiet popup-lang" lang={lang === 'he' ? 'en' : 'he'} onClick={() => setLang(lang === 'he' ? 'en' : 'he')}>
            {t(lang === 'he' ? 'popup.langEnglish' : 'popup.langHebrew')}
          </button>
          {lesson ? <button className="popup-quiet" onClick={() => leaveLesson('exit')}>{lesson.replay ? t('popup.returnBook') : t('popup.skip')}</button> : <>
            <button className="popup-icon" aria-label={t('top.undo')} title={t('top.undo')} disabled={!state.past.length} onClick={() => edit('undo')}><Icon name="undo" /></button>
            <button className="popup-icon" aria-label={t('top.redo')} title={t('top.redo')} disabled={!state.future.length} onClick={() => edit('redo')}><Icon name="redo" /></button>
            <button className="popup-primary" onClick={() => setDialog('make')}>{t('popup.make')}</button>
          </>}
        </div>
      </header>

      <main className={`popup-workspace${lesson ? ' is-lesson' : ''}${closing ? ' is-closing' : ''}`}>
        {!lesson && <nav className="popup-tools" aria-label={t('popup.title')}>
          <button className={!orbit ? 'is-active' : undefined} aria-pressed={!orbit} onClick={() => setOrbit(false)}><Icon name="select" size={23} /><span>{t('popup.select')}</span></button>
          <button className={orbit ? 'is-active' : undefined} aria-pressed={orbit} onClick={() => setOrbit(!orbit)}><MechanismIcon kind="orbit" /><span>{t('popup.orbit')}</span></button>
          <button disabled={importing} onClick={() => pick()}><Icon name="image" size={23} /><span>{t('popup.artwork')}</span></button>
          <button disabled={importing} onClick={() => setDialog('text')}><Icon name="text" size={23} /><span>{t('popup.text')}</span></button>
          {mode === 'parallel' && <button aria-label={t('popup.addStep')} title={t('popup.addStep')} onClick={() => selected ? mountOnStep(selected) : addStep()}><MechanismIcon kind="step" /><span>{t('popup.stepTool')}</span></button>}
        </nav>}

        <section className={`popup-stage${drop ? ' is-dropping' : ''}${orbit || closing ? ' is-orbiting' : ''}`} aria-label={sceneLabel} tabIndex={lesson ? undefined : 0}
          onKeyDown={lesson ? undefined : cameraKeys} onPointerDown={startCanvasGesture} onPointerMove={dragTo}
          onPointerUp={(e) => finishDrag(e, true)} onPointerCancel={(e) => finishDrag(e, false)} onLostPointerCapture={(e) => finishDrag(e, false)}
          onContextMenu={(e) => { if (!lesson && svg.current?.contains(e.target as Node)) e.preventDefault(); }}
          onDragOver={(e) => {
            if (lesson || closing || !e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            const where = locateDrop(e);
            e.dataTransfer.dropEffect = where ? 'copy' : 'none';
            setDrop(where);
          }}
          onDragLeave={(e) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDrop(undefined); }}
          onDrop={(e) => {
            if (lesson || closing) return;
            e.preventDefault();
            const where = locateDrop(e);
            setDrop(undefined);
            if (where) {
              const files = Array.from(e.dataTransfer.files);
              if ('mechanismId' in where) {
                select(where.mechanismId);
                void importFiles(files, undefined, where.mechanismId);
              } else void importFiles(files, where);
            }
          }}>
          <div className="popup-stage-title">
            {lesson && <h2>{t('popup.lessonTitle')}</h2>}
            {!lesson && closing && <h2>{t('popup.closing')}</h2>}
            {!lesson && !closing && <>
              <div className="popup-mode-switch" role="group" aria-label={t('popup.modeGroup')}>
                <button aria-pressed={mode === 'parallel'} onClick={() => requestMode('parallel')}>{t('popup.modeParallel')}</button>
                <button aria-pressed={mode === 'vslot'} onClick={() => requestMode('vslot')}>{t('popup.modeVSlot')}</button>
              </div>
              <i />
              <button className="popup-size-button" aria-label={t('popup.pageSize')} title={t('popup.pageSize')} onClick={() => setDialog('size')}>
                <span><bdi dir="ltr">{size.width} × {size.depth}</bdi> {t('popup.sizeLabel', { unit })}</span><span aria-hidden="true">⌄</span>
              </button>
              {mode === 'vslot' && <>
                <i />
                <button className="popup-size-button" aria-label={t('popup.orientation')} title={t('popup.orientation')}
                  onClick={() => { edit((b) => ({ ...b, orientation: orientation === 'vertical' ? 'horizontal' : 'vertical' })); setCamera(DEFAULT_CAMERA); }}>
                  <span>{t(orientation === 'vertical' ? 'popup.orientVertical' : 'popup.orientHorizontal')}</span>
                </button>
              </>}
            </>}
          </div>
          <BookScene book={shown} angle={currentAngle} camera={lesson ? DEFAULT_CAMERA : camera} selected={selected} supports={supports}
            activeWheel={selectedWheel?.id} wheelAngles={wheelAngles} onWheel={startWheel}
            activePullTab={selectedPullTab?.id} pullAmounts={pullAmounts} onPullTab={startPullTab}
            vslotGeoms={vslots.geoms} vslotConflicts={vslots.conflicts}
            mechanismId={drop && 'mechanismId' in drop ? drop.mechanismId : selectedMechanism?.id} blockedMechanisms={blockedMechanisms} lesson={!!lesson} closing={closing}
            sceneRef={svg} label={sceneLabel} drop={drop && 'surface' in drop ? drop : undefined} onSelect={startDrag} onMechanism={startMechanismDrag} onResize={startResize}
            resizeLabel={(c) => t(c.bottom ? (c.right ? 'popup.resizeBottomRight' : 'popup.resizeBottomLeft') : (c.right ? 'popup.resizeTopRight' : 'popup.resizeTopLeft'))}
            onResizeKey={(layer, corner, delta) => put(resizeFromCorner(layer, corner, (layer.w + delta) / layer.w, size))}
            outsideLabel={(n) => t('popup.outside', { n })} depthLabel={(n) => `${n} ${t('popup.mm')}`} />
          {!lesson && !closing && empty && !drop && <div className="popup-empty">
            <h2>{t('popup.blankTitle')}</h2><p>{t('popup.blankCopy')}</p>
            <button className="popup-primary" disabled={importing} onClick={() => pick()}><Icon name="plus" size={18} />{t('popup.add')}</button>
            <button className="popup-quiet" onClick={loadSample}>{t(mode === 'vslot' ? 'popup.sampleVSlotAction' : 'popup.sampleAction')}</button>
          </div>}
          {dropLabel && <div className="popup-drop-label" role="status">{t(dropLabel)}</div>}
          {!lesson && !closing && !empty && mode === 'parallel' && <button className="popup-help" onClick={() => setLesson(startLesson(true))}>{t('popup.help')}</button>}
          {!lesson && <div className="popup-camera" role="group" aria-label={t('popup.orbitControls')} dir="ltr">
            <button className="popup-camera-left" aria-label={t('popup.orbitLeft')} title={t('popup.orbitLeft')} onClick={() => changeCamera(-32, 0)}><Icon name="chevRight" size={17} /></button>
            <button aria-label={t('popup.orbitUp')} title={t('popup.orbitUp')} onClick={() => changeCamera(0, 12)}><span aria-hidden="true">↑</span></button>
            <button aria-label={t('popup.orbitReset')} title={t('popup.orbitReset')} onClick={() => setCamera(DEFAULT_CAMERA)}><Icon name="home" size={17} /></button>
            <button aria-label={t('popup.orbitDown')} title={t('popup.orbitDown')} onClick={() => changeCamera(0, -12)}><span aria-hidden="true">↓</span></button>
            <button aria-label={t('popup.orbitRight')} title={t('popup.orbitRight')} onClick={() => changeCamera(32, 0)}><Icon name="chevRight" size={17} /></button>
          </div>}
        </section>

        <aside className="popup-sidebar">
          {lesson ? (section && <section className="popup-card popup-side-card">
            <h2>{t('popup.side')}</h2>
            <SideView angle={currentAngle} layer={section} support={supports.get(section.id)} name={t('popup.sideOf', { name: section.art.name, angle: currentAngle })} paper={t('popup.support')} size={shown.size} />
            {step >= 2 && <span className={clearance(section) < 0 ? 'popup-warning' : 'popup-good'} role="status">
              {t(clearance(section) < 0 ? 'popup.outside' : clearance(section) < CLEARANCE ? 'popup.tight' : 'popup.clear', { n: Math.abs(clearance(section)) })}
            </span>}
          </section>) : closing ? (<section className="popup-card popup-side-card">
            <h2 className={fix || conflict || vslotConflict || mechanismProblem || overflowingStep ? 'popup-warning' : 'popup-good'}>{fix ? t(clearance(fix) < 0 ? 'popup.sticks' : 'popup.tightFit', { name: fix.art.name }) : overflowingStep ? t('popup.stepOutside') : conflict ? t('popup.support') : vslotConflict ? t('popup.vslot') : mechanismProblem ? t('popup.closingMechanism') : t('popup.closeFit')}</h2>
            {fix && <p>{t(canFix ? 'popup.moveCloser' : 'popup.noDepth', { name: fix.art.name })}</p>}
            {mode === 'vslot' && <ClosedFootprintView book={shown} selected={selected} label={t('popup.closedFootprint')} />}
            {mode !== 'vslot' && section && <SideView angle={angle} layer={section} support={supports.get(section.id)} name={t('popup.sideOf', { name: section.art.name, angle })} paper={t('popup.support')} size={shown.size} />}
            {fix && <p className="popup-warning" role="status">{t(clearance(fix) < 0 ? 'popup.outside' : 'popup.tight', { n: Math.abs(clearance(fix)) })}</p>}
            {fix && canFix && <button className="popup-primary popup-full" onClick={() => put(fix.surface === 'vslot' ? moveLayer(fix, nextFit, 0, size) : moveLayer(fix, fix.x, nextFit, size))}>{t('popup.fix', { n: nextFit })}</button>}
            {overflowingStep && !fix && <div className="popup-warning" role="status">
              <p>{t('popup.stepClosingHint')}</p>
              {stepFix >= STEP_D_MIN && <button onClick={() => patchMechanism(overflowingStep.id, (m) => ({ ...m, depth: stepFix }))}>{t('popup.fix', { n: stepFix })}</button>}
            </div>}
            {conflict && <p className="popup-warning">{t(hasStep(conflict) && !stepMounts.has(conflict.id) ? 'popup.stepContact' : 'popup.conflict', { name: conflict.art.name })}</p>}
            {vslotConflict && <p className="popup-warning">{t(vslots.contactConflicts.has(vslotConflict.id) ? 'popup.vslotContact' : 'popup.vslotConflict', { name: vslotConflict.art.name })}</p>}
            {mechanismProblem && <p className="popup-warning">{t('popup.mechanismConflict')}</p>}
            {!fix && !conflict && !vslotConflict && !mechanismProblem && !overflowingStep && <p>{t('popup.checkClear')}</p>}
            {wheels.length > 0 && <p>{t('popup.wheelClosing', { n: Math.max(...wheels.map((w) => wheelGeometry(w, size.depth).closureGap)) })}</p>}
            {wheelProblem && <p className="popup-warning">{t('popup.wheelBlocked')}</p>}
            {pullTabs.length > 0 && <p>{t('popup.pullTabClosing', { n: Math.max(...pullTabs.map((pt) => pullTabGeometry(pt, size.depth, book.material?.thickness ?? 0.5).closureGap)) })}</p>}
            {pullTabProblem && <p className="popup-warning">{t('popup.pullTabBlocked')}</p>}
          </section>) : selectedPullTab ? (<section className="popup-card popup-inspector" key={selectedPullTab.id}>
            <h2 dir="auto">{selectedPullTab.art.name}</h2>
            <p>{t('popup.pullTabTitle')}</p>
            {missing && <p className="popup-warning">{t('popup.artMissing')}</p>}
            <label className="popup-inline"><span>{t('popup.pullTabAmount')}</span>
              <input dir="ltr" type="range" min="0" max="100" value={Math.round(pullAmounts[selectedPullTab.id] ?? 100)}
                onChange={(e) => setPullAmount(selectedPullTab.id, Number(e.target.value))} />
              <output dir="ltr">{Math.round(pullAmounts[selectedPullTab.id] ?? 100)}%</output>
            </label>
            {!pullTabFits(book, selectedPullTab) && <p className="popup-warning" role="status">{t('popup.pullTabBlocked')}</p>}
            <div className="row">
              <button onClick={() => setPullTabDraft(selectedPullTab)}>{t('popup.placement')}</button>
              <button disabled={importing} onClick={() => pick(selectedPullTab.id)}>{t('popup.replace')}</button>
              <button aria-label={t('popup.removeMechanism')} onClick={() => {
                edit((b) => ({ ...b, attachments: (b.attachments ?? []).filter((a) => a.id !== selectedPullTab.id) }));
                select(undefined);
              }}><Icon name="trash" /></button>
            </div>
          </section>) : selectedWheel ? (<section className="popup-card popup-inspector" key={selectedWheel.id}>
            <h2 dir="auto">{selectedWheel.art.name}</h2>
            <p>{t('popup.wheelTitle')}</p>
            {missing && <p className="popup-warning">{t('popup.artMissing')}</p>}
            <label className="popup-inline"><span>{t('popup.wheelTurn')}</span>
              <input dir="ltr" type="range" min="0" max="360" value={Math.round(wheelAngles[selectedWheel.id] ?? 0)}
                onChange={(e) => turnWheel(selectedWheel.id, Number(e.target.value))} />
              <input dir="ltr" type="number" min="0" max="360" aria-label={t('popup.wheelAngle')}
                value={Math.round(wheelAngles[selectedWheel.id] ?? 0)}
                onChange={(e) => turnWheel(selectedWheel.id, clamp(Number(e.target.value), 0, 360))} />
            </label>
            {!wheelFits(book, selectedWheel) && <p className="popup-warning" role="status">{t('popup.wheelBlocked')}</p>}
            <div className="row">
              <button onClick={() => setWheelDraft(selectedWheel)}>{t('popup.placement')}</button>
              <button disabled={importing} onClick={() => pick(selectedWheel.id)}>{t('popup.replace')}</button>
              <button aria-label={t('popup.removeMechanism')} onClick={() => {
                edit((b) => ({ ...b, attachments: (b.attachments ?? []).filter((w) => w.id !== selectedWheel.id) }));
                select(undefined);
              }}><Icon name="trash" /></button>
            </div>
          </section>) : selected ? (<section className="popup-card popup-inspector" key={selected.id}>
            <h2 dir="auto">{selected.art.name}</h2>
            <div className="popup-image-row"><span className="popup-thumb"><ArtImage layer={selected} thumbnail /></span>
              <span><small>{t('popup.artwork')}</small><strong dir="auto">{selected.art.name}</strong></span>
            </div>
            {mode === 'parallel' && allowWheels && !lesson && <div className="row">
              <button type="button" disabled={wheels.length + pullTabs.length >= MAX_ATTACHMENTS}
                onClick={() => setWheelDraft(wheelFromLayer(book, selected))}>{t('popup.makeTurn')}</button>
              <button type="button" data-testid="popup-make-pulltab" disabled={wheels.length + pullTabs.length >= MAX_ATTACHMENTS}
                onClick={() => setPullTabDraft(pullTabFromLayer(book, selected))}>{t('popup.makePullTab')}</button>
            </div>}
            {missing && <div className="popup-warning" role="status">{t('popup.artMissing')} <button onClick={() => pick(selected.id)}>{t('popup.replace')}</button></div>}
            {mode === 'vslot' ? (
              <div className="popup-segments" role="group" aria-label={t('popup.placement')}>
                <button aria-pressed={selected.surface === 'vslot'} onClick={() => put(changeSurface(selected, 'vslot', size))}>{t('popup.mountSlot')}</button>
                <button aria-pressed={selected.surface === 'back'} onClick={() => put(changeSurface(selected, 'back', size))}>{t(orientation === 'vertical' ? 'popup.leftPage' : 'popup.topPage')}</button>
                <button aria-pressed={selected.surface === 'floor'} onClick={() => put(changeSurface(selected, 'floor', size))}>{t(orientation === 'vertical' ? 'popup.rightPage' : 'popup.bottomPage')}</button>
              </div>
            ) : (
              <div className="popup-segments" role="group" aria-label={t('popup.placement')}>
                <button aria-pressed={selected.surface === 'stand' && !stepMounted && !selected.lift} onClick={() => put({ ...changeSurface(selected, 'stand', size), stepWidth: undefined, stepHeight: undefined, lift: 0 })}>{t('popup.stand')}</button>
                <button aria-pressed={selected.surface === 'stand' && !stepMounted && selected.lift > 0} onClick={() => put({ ...changeSurface(selected, 'stand', size), stepWidth: undefined, stepHeight: undefined, lift: selected.lift || 15 })}>{t('popup.raise')}</button>
                <button aria-pressed={stepMounted} onClick={() => mountOnStep(selected)}>{t('popup.stepTool')}</button>
              </div>
            )}
            {selected.surface === 'stand' && <details className="popup-alignment">
              <summary>{t('popup.alignment')}</summary>
              <div className="popup-field">
                <span>{t('popup.horizontalAlignment')}</span>
                <div className="popup-segments" role="group" aria-label={t('popup.horizontalAlignment')} dir="ltr">
                  {(['left', 'center', 'right'] as const).map((horizontal) => <button key={horizontal} aria-pressed={(selected.horizontal ?? 'center') === horizontal}
                    onClick={() => put(alignLayer(selected, { horizontal }, size))}>{t(`popup.align.${horizontal}`)}</button>)}
                </div>
              </div>
              <div className="popup-field">
                <span>{t('popup.verticalAlignment')}</span>
                <div className="popup-segments" role="group" aria-label={t('popup.verticalAlignment')}>
                  {(['bottom', 'middle', 'top'] as const).map((vertical) => <button key={vertical} aria-pressed={(selected.vertical ?? 'bottom') === vertical}
                    onClick={() => put(alignLayer(selected, { vertical }, size))}>{t(`popup.align.${vertical}`)}</button>)}
                </div>
              </div>
              {selected.vertical && selected.vertical !== 'bottom' && alignmentRoom(selected) < 0.05 && <p>{t('popup.alignNeedsRoom')}</p>}
            </details>}
            {stepMounted && lastingLayer && changeDimension(t('popup.stepWidth'), selected.stepWidth!, STEP_W_MIN, STEP_W_MAX,
              (n) => resizeStep(lastingLayer, n, size))}
            {stepMounted && lastingLayer && changeDimension(t('popup.stepHeight'), stepHeight(selected), STEP_H_MIN, STEP_H_MAX,
              (n) => ({ ...lastingLayer, stepHeight: round(clamp(n, STEP_H_MIN, STEP_H_MAX)) }))}
            {depthControl}
            {!stepMounted && selected.surface === 'stand' && lastingLayer && changeDimension(t('popup.standHeight'), standHeight(selected), TAB, STAND_H_MAX,
              (n) => ({ ...lastingLayer, riserHeight: round(clamp(n, TAB, STAND_H_MAX)) }))}
            {selected.surface === 'stand' && selected.lift > 0 && lastingLayer && changeDimension(t('popup.lift'), selected.lift, 0, 42,
              (n) => ({ ...lastingLayer, lift: round(clamp(n, 0, 42)) }))}
            {selected.surface !== 'stand' && selected.surface !== 'vslot' && lastingLayer && changeDimension(
              mode === 'vslot' ? t('popup.distance') : t(selected.surface === 'back' ? 'popup.elevation' : 'popup.distance'),
              selected.depth, surfaceMin(selected), surfaceMax(selected, size), (n) => moveLayer(lastingLayer, lastingLayer.x, n, size))}
            {selected.surface === 'vslot' && lastingLayer && <>
              <div className="popup-field">
                <span>{t('popup.vslotMount')}</span>
                <div className="popup-segments is-two" role="group" aria-label={t('popup.vslotMount')}>
                  <button aria-pressed={vslotMount(selected) === 'slot'} onClick={() => put({ ...lastingLayer, mount: 'slot' })}>{t('popup.mountSlot')}</button>
                  <button aria-pressed={vslotMount(selected) === 'tab'} onClick={() => put({ ...lastingLayer, mount: 'tab' })}>{t('popup.mountTab')}</button>
                </div>
              </div>
              <div className="popup-field">
                <span>{t('popup.vslotFacing')}</span>
                <div className="popup-segments is-two" role="group" aria-label={t('popup.vslotFacing')}>
                  <button aria-pressed={vslotDir(selected) === 1} onClick={() => put({ ...lastingLayer, dir: 1 })}>{t('popup.facingForward')}</button>
                  <button aria-pressed={vslotDir(selected) === -1} onClick={() => put({ ...lastingLayer, dir: -1 })}>{t('popup.facingReverse')}</button>
                </div>
              </div>
              {changeDimension(t('popup.spinePosition'), selected.x, STEP_EDGE, size.width - STEP_EDGE,
                (n) => moveLayer(lastingLayer, n, 0, size))}
              {changeDimension(t('popup.vslotFold'), Math.round(vslotFold(selected) * 100), Math.round(VSLOT_FOLD_MIN * 100), Math.round(VSLOT_FOLD_MAX * 100),
                (n) => ({ ...lastingLayer, fold: Math.round(clamp(n, VSLOT_FOLD_MIN * 100, VSLOT_FOLD_MAX * 100)) / 100 }), '%')}
              {changeDimension(t('popup.vslotAngle'), vslotAlpha(selected), VSLOT_ALPHA_MIN, VSLOT_ALPHA_MAX,
                (n) => {
                  const alpha = round(clamp(n, VSLOT_ALPHA_MIN, VSLOT_ALPHA_MAX));
                  const limits = vslotBetaLimits(alpha);
                  const beta = round(clamp(vslotBeta(lastingLayer), limits.min, limits.max));
                  return { ...lastingLayer, alpha, beta };
                }, t('popup.deg'))}
              {(() => {
                const limits = vslotBetaLimits(vslotAlpha(selected));
                return changeDimension(t('popup.vslotLean'), vslotBeta(selected), limits.min, limits.max,
                  (n) => ({ ...lastingLayer, beta: round(clamp(n, limits.min, limits.max)) }), t('popup.deg'));
              })()}
            </>}
            {selected.surface !== 'vslot' && lastingLayer && artPosition && changeDimension(t('popup.position'), round(artLeft(selected)), artPosition.min, artPosition.max,
              (n) => moveArtLeft(lastingLayer, n, size))}
            {lastingLayer && widthLimits && changeDimension(t('popup.width'), selected.w, widthLimits.min, widthLimits.max,
              (n) => resizeLayer(lastingLayer, n, 'w', size))}
            {lastingLayer && heightLimits && changeDimension(t('popup.height'), selected.h, heightLimits.min, heightLimits.max,
              (n) => resizeLayer(lastingLayer, n, 'h', size))}
            {mode === 'parallel' && <label className="popup-field popup-field-row">{t('popup.placement')}<select value={stepMounted ? 'step' : selected.surface} onChange={(e) => {
              if (e.target.value === 'step') mountOnStep(selected);
              else put(changeSurface({ ...selected, stepWidth: undefined, stepHeight: undefined }, e.target.value as Surface, size));
            }}>
              <option value="stand">{t('popup.stand')}</option><option value="step">{t('popup.stepTool')}</option><option value="back">{t('popup.back')}</option><option value="floor">{t('popup.floor')}</option>
            </select></label>}
            {selected.surface === 'stand' && conflicts.has(selected.id) && <p className="popup-warning" role="status">{t(stepMounted && !stepMounts.has(selected.id) ? 'popup.stepContact' : 'popup.conflict', { name: selected.art.name })}</p>}
            {selected.surface === 'vslot' && vslots.contactConflicts.has(selected.id) && <p className="popup-warning" role="status">{t('popup.vslotContact', { name: selected.art.name })}</p>}
            {selected.surface === 'vslot' && vslots.slotConflicts.has(selected.id) && <p className="popup-warning" role="status">{t('popup.vslotConflict', { name: selected.art.name })}</p>}
            {stepMounted && blockedMechanisms.has(selected.id) && <p className="popup-warning" role="status">{t('popup.mechanismConflict')}</p>}
            <div className="popup-inspector-actions">
              {(selected.surface === 'stand' || selected.surface === 'vslot') && <button className="popup-outline-action" onClick={() => setDialog('outline')}>{t('popup.outline')}</button>}
              {(selected.surface === 'stand' || selected.surface === 'vslot') && (selected.outline || selected.holes?.length || selected.engraves?.length) && (
                <button className="popup-quiet" onClick={() => put({ ...selected, outline: undefined, holes: undefined, engraves: undefined })}>{t('popup.resetShort')}</button>
              )}
              <button className="popup-icon" aria-label={t('popup.remove')} title={t('popup.remove')} onClick={() => remove(selected)}><Icon name="trash" /></button>
            </div>
          </section>) : selectedMechanism ? (<section className="popup-card popup-inspector" key={selectedMechanism.id}>
            <h2>{mechanismName(selectedMechanism)}</h2>
            <p>{t(selectedMechanism.kind === 'step' ? 'popup.stepHint' : 'popup.vFoldHint')}</p>
            {foldArt && <div className="popup-image-row"><span className="popup-thumb"><ArtworkImage art={foldArt} thumbnail /></span><strong dir="auto">{foldArt.name}</strong></div>}
            {changeDimension(t('popup.position'), selectedMechanism.x, STEP_EDGE,
              size.width - STEP_EDGE - (selectedMechanism.kind === 'step' ? selectedMechanism.width : selectedMechanism.size),
              (x) => fitMechanism({ ...selectedMechanism, x }, size))}
            {stockStep && selectedMechanism.kind === 'step' && <>
              {changeDimension(t('popup.stepWidth'), selectedMechanism.width, STEP_W_MIN, STEP_W_MAX,
                (width) => fitMechanism({ ...stockStep, width }, size))}
              {changeDimension(t('popup.stepHeight'), stepRise(selectedMechanism), STEP_H_MIN, STEP_H_MAX,
                (height) => fitMechanism({ ...stockStep, height }, size))}
              {changeDimension(t('popup.stepDepth'), selectedMechanism.depth, STEP_D_MIN, STEP_D_MAX,
                (depth) => fitMechanism({ ...stockStep, depth, height: stepRise(stockStep) }, size))}
              {overflowingStep?.id === selectedMechanism.id && <p className="popup-warning">{t('popup.stepClosingHint')}</p>}
            </>}
            {selectedMechanism.kind === 'vfold' && changeDimension(t('popup.foldSize'), selectedMechanism.size, 24, 68,
              (foldSize) => fitMechanism({ ...selectedMechanism, size: foldSize }, size))}
            {missing && <p className="popup-warning" role="status">{t('popup.artMissing')}</p>}
            {blockedMechanisms.has(selectedMechanism.id) && <p className="popup-warning" role="status">{t('popup.mechanismConflict')}</p>}
            <div className="popup-inspector-actions">
              <button className="popup-outline-action" disabled={importing} onClick={() => pick(selectedMechanism.id)}>{t(foldArt ? 'popup.replace' : 'popup.add')}</button>
              <button className="popup-icon" aria-label={t('popup.removeMechanism')} title={t('popup.removeMechanism')} onClick={() => removeMechanism(selectedMechanism.id)}><Icon name="trash" /></button>
            </div>
          </section>) : empty ? (<section className="popup-card popup-side-card popup-blank-side">
            <BookIcon size={27} /><h2>{t('popup.scope')}</h2><p>{t('popup.floorHint')}</p>
            <button className="popup-quiet" onClick={() => setLesson(startLesson(true))}>{t('popup.help')}</button>
          </section>) : <section className="popup-card popup-side-card"><h2>{t('popup.scope')}</h2><p>{t('popup.noSelection')}</p></section>}
          {!lesson && !closing && !empty && mode === 'parallel' && <label className="check popup-experiments">
            <input type="checkbox" checked={allowWheels} onChange={(e) => setAllowWheels(e.target.checked)} />{t('popup.wheelExperiment')}
          </label>}
          {!lesson && !closing && !empty && <div className="popup-layers" aria-label={t('popup.scope')}>
            {book.layers.map((layer) => <button key={layer.id} aria-pressed={selectedId === layer.id} onClick={() => select(layer.id)} title={layer.art.name}>
              <span className="popup-layer-thumb"><ArtImage layer={layer} thumbnail /></span><span dir="auto">{layer.art.name}</span>
            </button>)}
            {wheels.map((wheel) => <button key={wheel.id} aria-pressed={selectedId === wheel.id} onClick={() => select(wheel.id)}>
              <span className="popup-layer-thumb"><ArtworkImage art={wheel.art} thumbnail /></span><span dir="auto">{wheel.art.name}</span>
            </button>)}
            {pullTabs.map((pt) => <button key={pt.id} aria-pressed={selectedId === pt.id} onClick={() => select(pt.id)}>
              <span className="popup-layer-thumb"><ArtworkImage art={pt.art} thumbnail /></span><span dir="auto">{pt.art.name}</span>
            </button>)}
            {book.mechanisms.map((m) => <button key={m.id} aria-pressed={selectedId === m.id} onClick={() => select(m.id)} title={mechanismName(m)}>
              <span className="popup-layer-thumb"><MechanismIcon kind={m.kind} size={15} /></span><span>{mechanismName(m)}</span>
            </button>)}
          </div>}
        </aside>

        <div className="popup-bottom">
          {(hint || !storage) && !lesson && <div className="popup-status" role="status">{t(hint ? `popup.${hint}` : 'popup.storage', { n: hint === 'mechanismLimit' ? MAX_MECHANISMS : MAX_LAYERS })}</div>}
          {lesson ? <section className="popup-lesson-bar">
            <div className="popup-progress">
              <span>{t('popup.step', { n: Math.min(4, step + 1) })}</span>
              <div aria-hidden="true">{lessonKeys.map((k, i) => <span key={k} className={i < step ? 'done' : i === step ? 'current' : ''}>{i < step && <Icon name="check" size={13} />}</span>)}</div>
            </div>
            <div className="popup-prompt">
              <h2 ref={prompt} tabIndex={-1}>{step < 4 ? t(`popup.${lessonKeys[step]}`) : t('popup.lessonComplete')}</h2>
              {step < 4 && <p>{t(`popup.${hintKeys[step]}`)}</p>}
              {step < 4 && <label className="popup-inline popup-lesson-range">
                <span>{t(depthStep ? 'popup.distance' : 'popup.opening')}</span>
                <input dir="ltr" type="range" aria-label={t(depthStep ? 'popup.distance' : 'popup.opening')} min={depthStep ? 18 : 0} max={90 - (depthStep ? 10 : 0)} step="1"
                  value={depthStep ? lesson.frame.depth : currentAngle} onChange={(e) => setFrame(depthStep ? { depth: Number(e.target.value) } : { angle: Number(e.target.value) })} />
                <output dir="ltr">{depthStep ? `${lesson.frame.depth} ${t('popup.mm')}` : `${currentAngle}°`}</output>
              </label>}
            </div>
            <div className="popup-lesson-actions">
              {step < 4 && <>
                <button className="popup-quiet" onClick={() => setFrame(depthStep ? { depth: step === 1 ? 68 : 53 } : { angle: step === 0 ? 90 : 0 })}>
                  {depthStep ? t('popup.lessonExample', { n: step === 1 ? 68 : 53 }) : step === 0 ? t('popup.openBook') : t('popup.closing')}
                </button>
                {step > 0 && <button className="popup-secondary-dark" onClick={previousStep}>{t('popup.lessonBack')}</button>}
                <button className="popup-next" onClick={nextStep} disabled={!lessonReady}>{t(step === 3 ? 'popup.finish' : 'popup.next')}</button>
              </>}
              {step === 4 && (lesson.replay ? <button className="popup-next" onClick={() => leaveLesson('exit')}>{t('popup.returnBook')}</button> : <>
                <button className="popup-secondary-dark" onClick={() => leaveLesson('keep')}>{t('popup.keepSample')}</button>
                <button className="popup-next" onClick={() => leaveLesson('add')}>{t('popup.addMine')}</button>
              </>)}
            </div>
          </section> : <div className={`popup-opening${closing ? ' popup-opening-closing' : ''}`}>
            <label className="popup-inline"><BookIcon /><span>{t('popup.opening')}</span>
              <input dir="ltr" type="range" min="0" max={maxAngle} step="1" value={angle} onChange={(e) => setAngle(Number(e.target.value))} />
              <output dir="ltr">{angle}°</output>
            </label>
            <button onClick={showClosing}>{t(closing ? 'popup.openBook' : 'popup.closing')}</button>
          </div>}
        </div>
      </main>
      <input ref={file} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" data-testid="popup-import" hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          const replaceId = replacing.current;
          replacing.current = undefined;
          e.target.value = '';
          void importFiles(files, undefined, replaceId);
        }} />
      {wheelDraft && <WheelDialog book={book} initial={wheelDraft} close={() => setWheelDraft(undefined)} save={(wheel) => {
        edit((b) => placeWheel(b, wheel));
        select(wheel.id);
        setWheelDraft(undefined);
      }} />}
      {pullTabDraft && <PullTabDialog book={book} initial={pullTabDraft} close={() => setPullTabDraft(undefined)} save={(tab) => {
        edit((b) => placePullTab(b, tab));
        select(tab.id);
        setPullTabDraft(undefined);
      }} />}
      {dialog === 'size' && <SizeDialog size={size} close={() => setDialog(undefined)} save={(next) => {
        const resized = resizeSpread(book, next);
        if (wheels.some((w) => !wheelInBounds(resized, w)) || pullTabs.some((p) => !pullTabInBounds(resized, p))) setHint('wheelBlocked');
        else { edit(() => resized); setHint(undefined); }
        setDialog(undefined);
      }} />}
      {dialog === 'mode' && pendingMode && <ModeDialog nextMode={pendingMode} close={() => { setDialog(undefined); setPendingMode(undefined); }} apply={(keepArt) => applyMode(pendingMode, keepArt)} />}
      {dialog === 'make' && <MakeDialog book={printBook} blocked={!!invalid || !!conflict || !!vslotConflict || mechanismProblem || wheelProblem || pullTabProblem || !!overflowingStep}
        onMaterial={(m) => edit((b) => ({ ...b, material: m }))} close={() => setDialog(undefined)} />}
      {dialog === 'outline' && selected && <OutlineDialog layer={selected} mode={mode} save={(next) => { put({ ...selected, ...next }); setDialog(undefined); }} close={() => setDialog(undefined)} />}
      {dialog === 'text' && <TextDialog close={() => setDialog(undefined)} save={(text) => void addText(text)} />}
    </div>
  );
}
