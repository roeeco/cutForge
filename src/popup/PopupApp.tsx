import { useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent, type DragEvent } from 'react';
import { isImageFile, putImage } from '../io/images';
import { translate } from '../i18n';
import { useStore, useT } from '../store/store';
import { Icon, Logo } from '../ui/icons';
import type { P2 } from '../model/types';
import { BookScene, SideView } from './BookScene';
import { DEFAULT_CAMERA, pointerIn, projection, turnCamera, vslotWingFrame, type Camera } from './camera';
import { chooseStepSupport, closedReach, fitMechanism, mechanismConflicts, MAX_MECHANISMS, newStep, resizeSpread, stepRise, type Mechanism, type Step } from './mechanisms';
import { MakeDialog, ModeDialog, OutlineDialog, PullTabDialog, SizeDialog, TextDialog, WheelDialog } from './PopupDialogs';
import { PopupArtworkEditor } from './PopupArtworkEditor';
import { PopupAttachmentEditor } from './PopupAttachmentEditor';
import { PopupClosingPanel } from './PopupClosingPanel';
import { BookIcon, MechanismIcon, useArtworkMissing } from './PopupIcons';
import { PopupLayersDrawer } from './PopupLayersDrawer';
import { PopupMechanismEditor } from './PopupMechanismEditor';
import {
  CLEARANCE, MAX_LAYERS, STEP_D_MIN,
  artPositionLimits, artworkSizeLimits, attachStep, bookMode, bookOrientation, changeSurface, clamp,
  convertBookMode, fitDepth, hasStep, maxOpenAngle, moveLayer, newLayer, remaining, resizeFromCorner,
  supportLayout, surfaceMax, surfaceMin, validOutline, type Art, type ArtCorner, type Book, type BookMode, type Layer, type Surface,
} from './model';
import { traceImage } from '../trace';
import { DimensionSlider } from './DimensionSlider';
import { advanceLesson, isLessonReady, rewindLesson, startLesson, updateLessonFrame, type Lesson } from './lesson';
import { sample, sampleVSlot } from './sample';
import { finishWelcome, loadBook, recoveryBook, saveBook, sawWelcome } from './session';
import { vslotFitX, vslotFold, vslotLayout } from './vslot';
import {
  MAX_WHEELS, placePullTab, placeWheel, pullTabFits, pullTabInBounds, pullTabsFor,
  wheelFits, wheelInBounds, wheelsFor, type PullTab, type Wheel,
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

type PageDrop = { x: number; y: number; surface: 'stand' | 'back' | 'vslot' };

type ArtworkDrop = PageDrop | { mechanismId: string; kind: Mechanism['kind'] };

type Drag =
  | { kind: 'layer'; pointer: number; layer: Layer; start: P2; latest?: Layer }
  | { kind: 'mechanism'; pointer: number; mechanism: Mechanism; start: number; latest?: Mechanism }
  | { kind: 'resize'; pointer: number; layer: Layer; corner: ArtCorner; start: P2; frame: { local: (p: P2) => P2 | null }; latest?: Layer }
  | { kind: 'wheel'; pointer: number; wheel: Wheel; start: number; value: number }
  | { kind: 'pulltab'; pointer: number; tab: PullTab; start: number; value: number }
  | { kind: 'orbit'; pointer: number; camera: Camera; start: P2; moved: boolean; clear: boolean };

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
      if (lesson || dialog || wheelDraft || pullTabDraft || e.target instanceof HTMLElement && (e.target.matches('input, textarea, select') || e.target.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        edit(e.shiftKey || e.key.toLowerCase() === 'y' ? 'redo' : 'undo');
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [lesson, dialog, wheelDraft, pullTabDraft]);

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
          {mode === 'parallel' && <button aria-label={t('popup.addStep')} title={t('popup.addStep')} onClick={addStep}><Icon name="stepPlus" size={23} /><span>{t('popup.stepTool')}</span></button>}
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
          </section>) : closing ? (
            <PopupClosingPanel
              book={book} shown={shown} mode={mode} angle={angle} section={section} selected={selected}
              supports={supports} stepMounts={stepMounts} vslots={vslots} fix={fix} canFix={canFix} nextFit={nextFit}
              conflict={conflict} vslotConflict={vslotConflict} mechanismProblem={mechanismProblem}
              overflowingStep={overflowingStep} stepFix={stepFix} wheels={wheels} pullTabs={pullTabs}
              wheelProblem={wheelProblem} pullTabProblem={pullTabProblem} put={put}
              patchStepDepth={(id, depth) => patchMechanism(id, (m) => ({ ...m, depth }))} t={t} />
          ) : selectedPullTab || selectedWheel ? (
            <PopupAttachmentEditor
              key={selectedPullTab?.id ?? selectedWheel?.id}
              book={book} selectedWheel={selectedWheel} selectedPullTab={selectedPullTab} missing={missing} importing={importing}
              wheelAngles={wheelAngles} pullAmounts={pullAmounts} turnWheel={turnWheel} setPullAmount={setPullAmount}
              setWheelDraft={setWheelDraft} setPullTabDraft={setPullTabDraft} pick={pick}
              removeWheel={(id) => { edit((b) => ({ ...b, attachments: (b.attachments ?? []).filter((w) => w.id !== id) })); select(undefined); }}
              removePullTab={(id) => { edit((b) => ({ ...b, attachments: (b.attachments ?? []).filter((a) => a.id !== id) })); select(undefined); }}
              t={t} />
          ) : selected ? (
            <PopupArtworkEditor
              key={selected.id}
              book={book} size={size} mode={mode} orientation={orientation} selected={selected} lastingLayer={lastingLayer}
              missing={missing} importing={importing} lesson={!!lesson} allowWheels={allowWheels} setAllowWheels={setAllowWheels}
              wheels={wheels} pullTabs={pullTabs} conflicts={conflicts} stepMounts={stepMounts} vslots={vslots}
              blockedMechanisms={blockedMechanisms} depthControl={depthControl} artPosition={artPosition}
              widthLimits={widthLimits} heightLimits={heightLimits}
              changeDimension={(label, value, min, max, next, unitLabel) => changeDimension(label, value, min, max, next, unitLabel)}
              put={put} remove={remove} mountOnStep={mountOnStep} pick={pick} openOutline={() => setDialog('outline')}
              setWheelDraft={setWheelDraft} setPullTabDraft={setPullTabDraft} t={t} />
          ) : selectedMechanism ? (
            <PopupMechanismEditor
              key={selectedMechanism.id}
              selectedMechanism={selectedMechanism} stockStep={stockStep} size={size} missing={missing} importing={importing}
              blockedMechanisms={blockedMechanisms} overflowingStep={overflowingStep} mechanismName={mechanismName}
              changeDimension={(label, value, min, max, next, unitLabel) => changeDimension(label, value, min, max, next, unitLabel)}
              pick={pick} removeMechanism={removeMechanism} t={t} />
          ) : empty ? (
            <section className="popup-card popup-side-card popup-blank-side">
              <BookIcon size={27} /><h2>{t('popup.scope')}</h2><p>{t('popup.floorHint')}</p>
              <button className="popup-quiet" onClick={() => setLesson(startLesson(true))}>{t('popup.help')}</button>
            </section>
          ) : (
            <section className="popup-card popup-side-card"><h2>{t('popup.scope')}</h2><p>{t('popup.noSelection')}</p></section>
          )}
          {!lesson && !closing && !empty && (
            <PopupLayersDrawer
              layers={book.layers} wheels={wheels} pullTabs={pullTabs} mechanisms={book.mechanisms}
              selectedId={selectedId} select={select} mechanismName={mechanismName} t={t} />
          )}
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
