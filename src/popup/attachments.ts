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

export const MAX_WHEELS = 8;
export const MIN_WHEEL_RADIUS = 9;
export const MAX_WHEEL_RADIUS = 38;
const EDGE_WEB = 3;
const PIN_HEAD_HEIGHT = 1.5;
const PIN_REAR_HEIGHT = 1;
const PIN_REAR_SPAN = 11;

export const wheelsFor = (book: Book): readonly Wheel[] => book.attachments ?? [];

export function wheelGeometry(wheel: Wheel, pageDepth: number) {
  const { centre, radius, host } = wheel;
  return {
    centre, radius, diameter: 2 * radius, rotorCentre: { x: radius, y: radius },
    flatCentre: { x: centre.x, y: pageDepth + (host.face === 'floor' ? -centre.y : centre.y) },
    bore: splitPinBores(wheel.fastener.shaft),
    closureGap: PIN_HEAD_HEIGHT + PIN_REAR_HEIGHT,
    radiusWithHardware: Math.max(radius, PIN_REAR_SPAN),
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
  const existing = wheelsFor(book);
  if (!existing.some((w) => w.id === wheel.id)) {
    if (existing.length >= MAX_WHEELS || !book.layers.some((l) => l.id === wheel.id)) return book;
    return { ...book, version: 3, layers: book.layers.filter((l) => l.id !== wheel.id), attachments: [...existing, wheel] };
  }
  return { ...book, attachments: existing.map((w) => w.id === wheel.id ? wheel : w) };
}
