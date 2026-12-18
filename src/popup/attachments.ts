import { SPLIT_PIN_SHAFT_D, splitPinBores } from '../kinematics/fastener';
import { posed, opening, artLeft, type Book, type Art, type Layer, reach, TAB, bookMode } from './model';
import { mechanismsFor, stepRise, vFoldPattern } from './mechanisms';
import type { P2 } from '../model/types';

export type PageFace = 'floor' | 'back';

export type Wheel = {
  id: string;
  kind: 'wheel';
  host: { kind: 'page'; face: PageFace };
  centre: P2;
  radius: number;
  art: Art;
  rest: number;
  fastener: { kind: 'splitPin'; shaft: number };
};

export type PullTab = {
  id: string;
  kind: 'pulltab';
  host: { kind: 'page'; face: PageFace };
  x: number;
  y: number;
  windowW: number;
  windowH: number;
  travel: number;
  direction: 'left' | 'right';
  art: Art;
};

export type BookAttachment = Wheel | PullTab;

export const MAX_WHEELS = 8;
export const MAX_ATTACHMENTS = MAX_WHEELS;
export const MIN_WHEEL_RADIUS = 9;
export const MAX_WHEEL_RADIUS = 38;
export const MIN_PULLTAB_W = 16;
export const MAX_PULLTAB_W = 68;
export const MIN_PULLTAB_H = 14;
export const MAX_PULLTAB_H = 56;
export const MIN_PULLTAB_TRAVEL = 12;
export const MAX_PULLTAB_TRAVEL = 48;
export const PULLTAB_HANDLE_LEN = 14;
export const PULLTAB_GUIDE_MARGIN = 4;
export const PULLTAB_GLUE_TAB = 6;
const EDGE_WEB = 3;
const PIN_HEAD_HEIGHT = 1.5;
const PIN_REAR_HEIGHT = 1;
const PIN_REAR_SPAN = 11;

export const attachmentsFor = (book: Book): readonly BookAttachment[] => book.attachments ?? [];
export const wheelsFor = (book: Book): readonly Wheel[] => attachmentsFor(book).filter((a): a is Wheel => a.kind === 'wheel');
export const pullTabsFor = (book: Book): readonly PullTab[] => attachmentsFor(book).filter((a): a is PullTab => a.kind === 'pulltab');

export function wheelGeometry(wheel: Wheel, pageDepth: number, runningClearance?: number) {
  const { centre, radius, host } = wheel;
  return {
    centre, radius, diameter: 2 * radius, rotorCentre: { x: radius, y: radius },
    flatCentre: { x: centre.x, y: pageDepth + (host.face === 'floor' ? -centre.y : centre.y) },
    bore: splitPinBores(wheel.fastener.shaft, runningClearance),
    closureGap: PIN_HEAD_HEIGHT + PIN_REAR_HEIGHT,
    radiusWithHardware: Math.max(radius, PIN_REAR_SPAN),
  };
}

export function pullTabGeometry(tab: PullTab, pageDepth: number, cardThickness = 0.5, runningPlay = 0.4) {
  const stripW = tab.windowW + tab.travel + PULLTAB_HANDLE_LEN;
  const stripH = tab.windowH + 2 * PULLTAB_GUIDE_MARGIN;
  const bridgeW = Math.max(12, Math.min(20, Math.round(tab.windowW * 0.45)));
  const bridgeH = Math.round((stripH + runningPlay + 2 * PULLTAB_GLUE_TAB) * 100) / 100;
  const left = tab.direction === 'right' ? tab.x - tab.windowW / 2 - tab.travel : tab.x - tab.windowW / 2 - PULLTAB_HANDLE_LEN;
  const right = tab.direction === 'right' ? tab.x + tab.windowW / 2 + PULLTAB_HANDLE_LEN : tab.x + tab.windowW / 2 + tab.travel;
  const halfH = bridgeH / 2;
  return {
    windowFlat: {
      cx: tab.x,
      cy: pageDepth + (tab.host.face === 'floor' ? -tab.y : tab.y),
      w: tab.windowW,
      h: tab.windowH,
    },
    stripW,
    stripH,
    bridgeW,
    bridgeH,
    restBox: { left, right, near: tab.y - halfH, far: tab.y + halfH },
    closureGap: Math.round(cardThickness * 2 * 100) / 100,
  };
}

/** Page-local x goes along the spine and y goes away from it on both pages. */
export function wheelPoint(wheel: Wheel, x: number, y: number, angle: number) {
  const pose = opening(angle);
  return wheel.host.face === 'floor' ? posed(x, y, 0, pose) : posed(x, 0, y, pose);
}

function meetsBox(c: P2, r: number, l: number, right: number, near: number, far: number) {
  return Math.hypot(c.x - Math.max(l, Math.min(c.x, right)), c.y - Math.max(near, Math.min(c.y, far))) < r;
}

function boxesOverlap(a: { left: number; right: number; near: number; far: number }, b: { left: number; right: number; near: number; far: number }) {
  return a.left < b.right && a.right > b.left && a.near < b.far && a.far > b.near;
}

export function wheelInBounds(book: Book, w: Wheel) {
  const { centre: { x, y }, radiusWithHardware } = wheelGeometry(w, book.size.depth);
  const r = radiusWithHardware + EDGE_WEB;
  return bookMode(book) === 'parallel' && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w.rest) && Math.abs(w.rest) <= 360
    && w.radius >= MIN_WHEEL_RADIUS && w.radius <= MAX_WHEEL_RADIUS
    && x >= r && x <= book.size.width - r && y >= r && y <= book.size.depth - r;
}

/** Conservative flat envelopes reserve space for standing art and tabs during closure. */
export function wheelFits(book: Book, w: Wheel) {
  if (!wheelInBounds(book, w)) return false;
  const { radiusWithHardware } = wheelGeometry(w, book.size.depth);
  const r = radiusWithHardware + EDGE_WEB;
  if (wheelsFor(book).some((other) => other.id !== w.id && Math.hypot(other.centre.x - w.centre.x, other.centre.y - w.centre.y)
    < r + wheelGeometry(other, book.size.depth).radiusWithHardware)) return false;
  for (const pt of pullTabsFor(book)) {
    const box = pullTabGeometry(pt, book.size.depth, book.material?.thickness ?? 0.5, book.material?.runningClearance ?? 0.4).restBox;
    if (meetsBox(w.centre, r, box.left, box.right, box.near, box.far)) return false;
  }
  for (const mechanism of mechanismsFor(book)) {
    if (mechanism.kind === 'step') {
      if (meetsBox(w.centre, r, mechanism.x, mechanism.x + mechanism.width, 0, mechanism.depth + stepRise(mechanism))) return false;
    } else {
      const tab = vFoldPattern(mechanism).tab;
      if (meetsBox(w.centre, r, Math.min(...tab.map((p) => p.x)), Math.max(...tab.map((p) => p.x)), 0, mechanism.size + TAB)) return false;
    }
  }
  for (const layer of book.layers) {
    if (layer.id === w.id) continue;
    const left = artLeft(layer), right = left + layer.w;
    if (layer.surface === 'stand' && meetsBox(w.centre, r, left - TAB, right + TAB, 0, reach(layer) + TAB)) return false;
    if (layer.surface === w.host.face) {
      const near = layer.surface === 'floor' ? layer.depth - layer.h : layer.depth;
      if (meetsBox(w.centre, r, left, right, near, near + layer.h)) return false;
    }
  }
  return true;
}

export function wheelFromLayer(book: Book, layer: Layer): Wheel {
  const face = layer.surface === 'back' ? 'back' : 'floor';
  const radius = Math.max(MIN_WHEEL_RADIUS, Math.min(MAX_WHEEL_RADIUS, Math.round(Math.min(layer.w, layer.h) / 2)));
  const result: Wheel = {
    id: layer.id, kind: 'wheel', art: layer.art, host: { kind: 'page', face },
    centre: { x: artLeft(layer) + layer.w / 2, y: face === 'back' ? layer.depth + layer.h / 2 : layer.depth - (layer.surface === 'floor' ? layer.h / 2 : 0) },
    radius, rest: 0, fastener: { kind: 'splitPin', shaft: SPLIT_PIN_SHAFT_D },
  };
  if (wheelFits(book, result)) return result;
  const edge = Math.max(radius, PIN_REAR_SPAN) + EDGE_WEB;
  let score = Infinity, best = result;
  for (let x = edge; x <= book.size.width - edge; x += 4) for (let y = edge; y <= book.size.depth - edge; y += 4) {
    const dist = Math.hypot(x - result.centre.x, y - result.centre.y);
    const candidate = { ...result, centre: { x, y } };
    if (dist < score && wheelFits(book, candidate)) { score = dist; best = candidate; }
  }
  return best;
}

export function placeWheel(book: Book, wheel: Wheel): Book {
  if (!wheelFits(book, wheel)) return book;
  const existing = attachmentsFor(book);
  if (!existing.some((w) => w.id === wheel.id)) {
    if (existing.length >= MAX_ATTACHMENTS || !book.layers.some((l) => l.id === wheel.id)) return book;
    return { ...book, version: 3, layers: book.layers.filter((l) => l.id !== wheel.id), attachments: [...existing, wheel] };
  }
  return { ...book, attachments: existing.map((w) => w.id === wheel.id ? wheel : w) };
}

export function pullTabInBounds(book: Book, tab: PullTab) {
  if (bookMode(book) !== 'parallel') return false;
  if (![tab.x, tab.y, tab.windowW, tab.windowH, tab.travel].every(Number.isFinite)) return false;
  if (tab.windowW < MIN_PULLTAB_W || tab.windowW > MAX_PULLTAB_W) return false;
  if (tab.windowH < MIN_PULLTAB_H || tab.windowH > MAX_PULLTAB_H) return false;
  if (tab.travel < MIN_PULLTAB_TRAVEL || tab.travel > MAX_PULLTAB_TRAVEL) return false;
  const { restBox } = pullTabGeometry(tab, book.size.depth, book.material?.thickness ?? 0.5, book.material?.runningClearance ?? 0.4);
  return restBox.left >= EDGE_WEB && restBox.right <= book.size.width - EDGE_WEB
    && restBox.near >= EDGE_WEB + TAB && restBox.far <= book.size.depth - EDGE_WEB;
}

export function pullTabFits(book: Book, tab: PullTab) {
  if (!pullTabInBounds(book, tab)) return false;
  const t = book.material?.thickness ?? 0.5;
  const play = book.material?.runningClearance ?? 0.4;
  const { restBox } = pullTabGeometry(tab, book.size.depth, t, play);
  const pad = { left: restBox.left - EDGE_WEB, right: restBox.right + EDGE_WEB, near: restBox.near - EDGE_WEB, far: restBox.far + EDGE_WEB };
  if (pullTabsFor(book).some((other) => other.id !== tab.id && boxesOverlap(pad, pullTabGeometry(other, book.size.depth, t, play).restBox))) return false;
  for (const w of wheelsFor(book)) {
    const r = wheelGeometry(w, book.size.depth).radiusWithHardware + EDGE_WEB;
    if (meetsBox(w.centre, r, pad.left, pad.right, pad.near, pad.far)) return false;
  }
  for (const mechanism of mechanismsFor(book)) {
    if (mechanism.kind === 'step') {
      if (boxesOverlap(pad, { left: mechanism.x, right: mechanism.x + mechanism.width, near: 0, far: mechanism.depth + stepRise(mechanism) })) return false;
    } else {
      const ft = vFoldPattern(mechanism).tab;
      if (boxesOverlap(pad, { left: Math.min(...ft.map((p) => p.x)), right: Math.max(...ft.map((p) => p.x)), near: 0, far: mechanism.size + TAB })) return false;
    }
  }
  for (const layer of book.layers) {
    if (layer.id === tab.id) continue;
    const left = artLeft(layer), right = left + layer.w;
    if (layer.surface === 'stand' && boxesOverlap(pad, { left: left - TAB, right: right + TAB, near: 0, far: reach(layer) + TAB })) return false;
    if (layer.surface === tab.host.face) {
      const near = layer.surface === 'floor' ? layer.depth - layer.h : layer.depth;
      if (boxesOverlap(pad, { left, right, near, far: near + layer.h })) return false;
    }
  }
  return true;
}

export function pullTabFromLayer(book: Book, layer: Layer): PullTab {
  const face: PageFace = layer.surface === 'back' ? 'back' : 'floor';
  const windowW = Math.round(Math.max(MIN_PULLTAB_W, Math.min(MAX_PULLTAB_W, layer.w * 0.72)));
  const windowH = Math.round(Math.max(MIN_PULLTAB_H, Math.min(MAX_PULLTAB_H, layer.h * 0.72)));
  const travel = Math.round(Math.max(MIN_PULLTAB_TRAVEL, Math.min(MAX_PULLTAB_TRAVEL, windowW * 0.75)));
  const cx = Math.round(artLeft(layer) + layer.w / 2);
  const cy = Math.round(face === 'back' ? layer.depth + layer.h / 2 : layer.depth - (layer.surface === 'floor' ? layer.h / 2 : 0));
  const direction: 'left' | 'right' = cx >= book.size.width / 2 ? 'right' : 'left';
  const candidate: PullTab = {
    id: layer.id, kind: 'pulltab', art: layer.art, host: { kind: 'page', face },
    x: cx, y: cy, windowW, windowH, travel, direction,
  };
  if (pullTabFits(book, candidate)) return candidate;
  let score = Infinity, best = candidate;
  for (let x = 20; x <= book.size.width - 20; x += 6) for (let y = 18; y <= book.size.depth - 18; y += 6) {
    const next = { ...candidate, x, y, direction: (x >= book.size.width / 2 ? 'right' : 'left') as 'left' | 'right' };
    const dist = Math.hypot(x - cx, y - cy);
    if (dist < score && pullTabFits(book, next)) { score = dist; best = next; }
  }
  return best;
}

export function placePullTab(book: Book, tab: PullTab): Book {
  if (!pullTabFits(book, tab)) return book;
  const existing = attachmentsFor(book);
  if (!existing.some((a) => a.id === tab.id)) {
    if (existing.length >= MAX_ATTACHMENTS || !book.layers.some((l) => l.id === tab.id)) return book;
    return { ...book, version: 3, layers: book.layers.filter((l) => l.id !== tab.id), attachments: [...existing, tab] };
  }
  return { ...book, attachments: existing.map((a) => a.id === tab.id ? tab : a) };
}
