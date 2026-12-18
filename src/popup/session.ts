import { DEPTH, MAX_LAYERS, STAND_H_MAX, STEP_H_MAX, STEP_H_MIN, STEP_W_MAX, STEP_W_MIN, blank, positionLimits, surfaceMax, surfaceMin, validEngraves, validHoles, validOutline, type Art, type Book, type BookMode, type BookOrientation, type Layer } from './model';
import { VSLOT_ALPHA_MAX, VSLOT_ALPHA_MIN, VSLOT_FOLD_MAX, VSLOT_FOLD_MIN, vslotBetaLimits } from './vslot';

import { fitMechanism, MAX_MECHANISMS, stepRise, type Mechanism } from './mechanisms';
import { MAX_ATTACHMENTS, pullTabInBounds, wheelInBounds, type BookAttachment, type PullTab, type Wheel } from './attachments';
import type { MaterialProfile } from '../model/types';
import { DEFAULT_SPREAD, validSpread, type SpreadSize } from './sizes';

const KEY = 'cutforge.popup.book.v1';
const WELCOME = 'cutforge.popup.welcome.v1';
const BACKUP = 'cutforge.popup.book.backup';
let protectedText: string | null = null;
let lastRead: string | null | undefined;
let memory: Book | undefined;
let welcomeSeen = false;

function validArt(art: Art) {
  return art && typeof art.name === 'string' && art.name.length <= 160 && typeof art.id === 'string'
    && /^(img_[0-9a-f_]+|sample:(peaks|cabin|pine|sun))$/.test(art.id)
    && [art.w, art.h].every((n) => Number.isFinite(n) && n > 0);
}

function validLayer(l: Layer, size: SpreadSize) {
  if (!l) return false;
  const betaLimits = l.alpha !== undefined ? vslotBetaLimits(l.alpha) : { min: 55, max: 125 };
  return l && typeof l.id === 'string' && l.id.length <= 80 && validArt(l.art)
    && [l.x, l.depth, l.lift, l.w, l.h].every(Number.isFinite) && l.w >= 14 && l.w <= size.width && l.h >= 8 && l.h <= Math.max(DEPTH, size.depth)
    && (l.stepWidth === undefined || (l.surface === 'stand' && l.lift === 0 && Number.isFinite(l.stepWidth) && l.stepWidth >= STEP_W_MIN && l.stepWidth <= STEP_W_MAX))
    && (l.horizontal === undefined || ['left', 'center', 'right'].includes(l.horizontal))
    && (l.vertical === undefined || ['bottom', 'middle', 'top'].includes(l.vertical))
    && (l.stepHeight === undefined || (l.stepWidth !== undefined && Number.isFinite(l.stepHeight) && l.stepHeight >= STEP_H_MIN && l.stepHeight <= STEP_H_MAX))
    && (l.riserHeight === undefined || (Number.isFinite(l.riserHeight) && l.riserHeight >= 7 && l.riserHeight <= STAND_H_MAX))
    && (l.alpha === undefined || (Number.isFinite(l.alpha) && l.alpha >= VSLOT_ALPHA_MIN && l.alpha <= VSLOT_ALPHA_MAX))
    && (l.beta === undefined || (Number.isFinite(l.beta) && l.beta >= betaLimits.min && l.beta <= betaLimits.max))
    && (l.dir === undefined || l.dir === 1 || l.dir === -1)
    && (l.mount === undefined || l.mount === 'slot' || l.mount === 'tab')
    && (l.fold === undefined || (Number.isFinite(l.fold) && l.fold >= VSLOT_FOLD_MIN && l.fold <= VSLOT_FOLD_MAX))
    && l.x >= positionLimits(l, size).min - 0.051 && l.x <= positionLimits(l, size).max + 0.051 && l.lift >= 0 && l.lift <= 42
    && ['stand', 'back', 'floor', 'vslot'].includes(l.surface) && l.depth >= surfaceMin(l) - 0.001 && l.depth <= surfaceMax(l, size) + 0.001
    && (l.surface !== 'vslot' || (l.depth === 0 && l.lift === 0))
    && (l.supportHeight === undefined || (Number.isFinite(l.supportHeight) && l.supportHeight >= 7 && l.supportHeight <= Math.max(DEPTH, size.depth)))
    && (l.outline === undefined || (Array.isArray(l.outline) && validOutline(l.outline)))
    && (l.holes === undefined || (Array.isArray(l.holes) && validHoles(l.holes)))
    && (l.engraves === undefined || (Array.isArray(l.engraves) && validEngraves(l.engraves)));
}

function validMechanism(m: Mechanism, size: SpreadSize) {
  if (!m || typeof m.id !== 'string' || m.id.length > 80 || !Number.isFinite(m.x)) return false;
  if (m.kind === 'step') {
    const fit = fitMechanism(m, size);
    return fit.kind === 'step' && fit.x === m.x && fit.width === m.width && fit.depth === m.depth && fit.height === stepRise(m);
  }
  if (m.kind !== 'vfold') return false;
  const fit = fitMechanism(m, size);
  return fit.kind === 'vfold' && fit.x === m.x && fit.size === m.size && (!m.art || validArt(m.art));
}

type SavedBook = (Omit<Book, 'size'> & { size?: SpreadSize }) | { version: 1; title: string; layers: Layer[] };

function validBookMaterial(m: MaterialProfile) {
  return !!m && typeof m === 'object' && typeof m.id === 'string' && /^[\w-]{1,80}$/.test(m.id)
    && typeof m.nameKey === 'string' && m.nameKey.trim().length > 0 && m.nameKey.length <= 80
    && m.kind === 'card' && ['x', 'y', 'none'].includes(m.grain)
    && [m.thickness, m.kerf, m.clearance, m.foldAllowance, m.sheetW, m.sheetH].every(Number.isFinite)
    && m.thickness >= 0.1 && m.thickness <= 2 && m.kerf >= 0 && m.kerf <= 2 && m.clearance >= 0 && m.clearance <= 2
    && m.foldAllowance >= 0 && m.foldAllowance <= 20 && m.sheetW >= 50 && m.sheetW <= 3000 && m.sheetH >= 50 && m.sheetH <= 3000
    && (m.setup === undefined || (typeof m.setup === 'string' && m.setup.length <= 80))
    && (m.runningClearance === undefined || (Number.isFinite(m.runningClearance) && m.runningClearance >= 0 && m.runningClearance <= 2.5));
}

function decodeBook(text: string): Book | undefined {
  const book = JSON.parse(text) as SavedBook;
  if (!book || ![1, 2, 3].includes(book.version) || typeof book.title !== 'string' || book.title.length > 80
    || !Array.isArray(book.layers) || book.layers.length > MAX_LAYERS) return undefined;
  const modern = book.version !== 1 ? book : undefined;
  const size = modern?.size ?? DEFAULT_SPREAD;
  const mechanisms = modern ? modern.mechanisms : [];
  const mode = modern?.mode, orientation = modern?.orientation;
  const material = book.version === 3 ? book.material : undefined;
  const attachments = book.version === 3 ? book.attachments ?? [] : [];
  if (!validSpread(size) || !book.layers.every((l) => validLayer(l, size)) ||
    (mode !== undefined && mode !== 'parallel' && mode !== 'vslot') ||
    (orientation !== undefined && orientation !== 'vertical' && orientation !== 'horizontal') ||
    (material !== undefined && !validBookMaterial(material)) ||
    !Array.isArray(mechanisms) || mechanisms.length > MAX_MECHANISMS || !mechanisms.every((m) => validMechanism(m, size)) ||
    !Array.isArray(attachments) || attachments.length > MAX_ATTACHMENTS) return undefined;
  const next: Book = { ...book, version: 3, mechanisms, size, mode, orientation, attachments, ...(material ? { material } : {}) };
  const validWheel = (w: Wheel) => w && w.kind === 'wheel' && typeof w.id === 'string' && w.id.length > 0 && w.id.length <= 80
    && validArt(w.art) && w.host?.kind === 'page' && ['back', 'floor'].includes(w.host.face) && w.centre
    && Number.isFinite(w.radius) && w.fastener?.kind === 'splitPin' && Number.isFinite(w.fastener.shaft)
    && w.fastener.shaft >= 2 && w.fastener.shaft <= 5 && wheelInBounds(next, w);
  const validPullTab = (p: PullTab) => p && p.kind === 'pulltab' && typeof p.id === 'string' && p.id.length > 0 && p.id.length <= 80
    && validArt(p.art) && p.host?.kind === 'page' && ['back', 'floor'].includes(p.host.face)
    && (p.direction === 'left' || p.direction === 'right') && pullTabInBounds(next, p);
  const validAttachment = (a: BookAttachment) => a && (a.kind === 'wheel' ? validWheel(a) : a.kind === 'pulltab' ? validPullTab(a) : false);
  if (!attachments.every(validAttachment)) return undefined;
  const ids = [...book.layers, ...mechanisms, ...attachments].map((part) => part.id);
  return new Set(ids).size === ids.length ? next : undefined;
}

export function loadBook(title: string): Book {
  protectedText = null;
  try {
    const text = localStorage.getItem(KEY);
    lastRead = text;
    if (!text) return memory ?? blank(title);
    try {
      const result = decodeBook(text);
      if (result) { memory = result; return result; }
    } catch { /* Preserve the original bytes for recovery. */ }
    protectedText = text;
    const backup = localStorage.getItem(BACKUP);
    return (backup && decodeBook(backup)) || blank(title);
  } catch {
    return memory ?? blank(title);
  }
}

export function saveBook(book: Book) {
  memory = book;
  try {
    const old = localStorage.getItem(KEY);
    if ((old && old === protectedText) || (lastRead !== undefined && old !== lastRead)) return false;
    const text = JSON.stringify({ ...book, version: 3 });
    if (!decodeBook(text)) return false;
    if (old && old !== text) {
      if (!decodeBook(old)) return false;
      const previous = JSON.parse(old);
      if (previous?.version === 1 || previous?.version === 2) localStorage.setItem(BACKUP, old);
    }
    localStorage.setItem(KEY, text);
    lastRead = text;
    return true;
  } catch {
    return false;
  }
}

export const recoveryBook = () => protectedText;

export function sawWelcome() {
  try {
    return welcomeSeen || localStorage.getItem(WELCOME) === '1';
  } catch {
    return welcomeSeen;
  }
}

export function finishWelcome() {
  welcomeSeen = true;
  try {
    localStorage.setItem(WELCOME, '1');
  } catch {
    // The session still remembers the choice.
  }
}
