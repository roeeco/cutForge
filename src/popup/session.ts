import { DEPTH, MAX_LAYERS, STAND_H_MAX, STEP_H_MAX, STEP_H_MIN, STEP_W_MAX, STEP_W_MIN, blank, positionLimits, surfaceMax, surfaceMin, validEngraves, validHoles, validOutline, type Art, type Book, type BookMode, type BookOrientation, type Layer } from './model';
import { VSLOT_ALPHA_MAX, VSLOT_ALPHA_MIN, VSLOT_FOLD_MAX, VSLOT_FOLD_MIN, vslotBetaLimits } from './vslot';

import { fitMechanism, MAX_MECHANISMS, stepRise, type Mechanism } from './mechanisms';
import { DEFAULT_SPREAD, validSpread, type SpreadSize } from './sizes';

const KEY = 'cutforge.popup.book.v1';
const WELCOME = 'cutforge.popup.welcome.v1';
let memory: Book | undefined;
let welcomeSeen = false;

function validArt(art: Art) {
  return art && typeof art.name === 'string' && art.name.length <= 160 && typeof art.id === 'string'
    && /^(img_[0-9a-f_]+|sample:(peaks|cabin|pine|sun))$/.test(art.id)
    && [art.w, art.h].every((n) => Number.isFinite(n) && n > 0);
}

function validLayer(l: Layer, size: SpreadSize) {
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

export function loadBook(title: string): Book {
  try {
    const text = localStorage.getItem(KEY);
    const book = text ? JSON.parse(text) as SavedBook : memory;
    if (book && (book.version === 1 || book.version === 2) && typeof book.title === 'string' && book.title.length <= 80
      && Array.isArray(book.layers) && book.layers.length <= MAX_LAYERS) {
      const size = book.version === 2 && book.size !== undefined ? book.size : DEFAULT_SPREAD;
      if (!validSpread(size) || !book.layers.every((l) => validLayer(l, size))) return blank(title);
      const mechanisms = book.version === 1 ? [] : book.mechanisms;
      const mode: BookMode | undefined = book.version === 2 ? book.mode : undefined;
      const orientation: BookOrientation | undefined = book.version === 2 ? book.orientation : undefined;
      const validMode = mode === undefined || mode === 'parallel' || mode === 'vslot';
      const validOrientation = orientation === undefined || orientation === 'vertical' || orientation === 'horizontal';
      if (validMode && validOrientation && Array.isArray(mechanisms) && mechanisms.length <= MAX_MECHANISMS && mechanisms.every((m) => validMechanism(m, size))) {
        const ids = [...book.layers, ...mechanisms].map((part) => part.id);
        if (new Set(ids).size === ids.length) return { ...book, version: 2, mechanisms, size, mode, orientation };
      }
    }
  } catch {
    if (memory) return memory;
  }
  return blank(title);
}

export function saveBook(book: Book) {
  memory = book;
  try {
    localStorage.setItem(KEY, JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
}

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
