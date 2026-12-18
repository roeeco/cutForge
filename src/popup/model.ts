import { polygonArea } from '../geom/vec';
import { safeIntersection } from '../geom/clip';
import { isSimplePolygon, newId } from '../model/ops';
import { fitSize } from '../model/prints';
import type { MaterialProfile, P2 } from '../model/types';
import type { BookAttachment } from './attachments';
import { degrees } from '../kinematics/pose';
import type { Mechanism } from './mechanisms';
import { DEFAULT_SPREAD, type SpreadSize } from './sizes';
import { VSLOT_ALPHA_DEFAULT, VSLOT_BETA_DEFAULT, vslotRemaining, type VMount } from './vslot';

export const WIDTH = DEFAULT_SPREAD.width;
export const DEPTH = DEFAULT_SPREAD.depth;
export const CLEARANCE = 5;
export const TAB = 7;
export const STRIP = 12;
export const MAX_LAYERS = 28;
export const STEP_EDGE = 7;
export const STEP_W_MIN = 18;
export const STEP_W_MAX = 76;
export const STEP_D_MIN = 10;
export const STEP_D_MAX = 48;
export const STEP_H_MIN = 8;
export const STEP_H_MAX = 64;
export const STAND_H_MAX = 120;
export type HorizontalAlign = 'left' | 'center' | 'right';
export type VerticalAlign = 'bottom' | 'middle' | 'top';
export const RECT: P2[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

export type Art = { id: string; name: string; w: number; h: number };
export type BookMode = 'parallel' | 'vslot';
export type BookOrientation = 'vertical' | 'horizontal';
export type Surface = 'stand' | 'back' | 'floor' | 'vslot';
export type Layer = {
  id: string;
  art: Art;
  surface: Surface;
  x: number;
  depth: number;
  lift: number;
  w: number;
  h: number;
  outline?: P2[];
  holes?: P2[][];
  engraves?: P2[][];
  supportHeight?: number;
  stepWidth?: number;
  stepHeight?: number;
  riserHeight?: number;
  horizontal?: HorizontalAlign;
  vertical?: VerticalAlign;
  alpha?: number;
  beta?: number;
  dir?: 1 | -1;
  mount?: VMount;
  fold?: number;
};
export type Book = {
  version: 2 | 3;
  title: string;
  size: SpreadSize;
  layers: Layer[];
  mechanisms: Mechanism[];
  attachments?: BookAttachment[];
  mode?: BookMode;
  orientation?: BookOrientation;
  material?: MaterialProfile;
};
export type Support = { x: number; height: number; length: number; scores: number[] };
export type StepMount = { x: number; width: number; height: number; bottom: number };

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export const round = (n: number) => Math.round(n * 10) / 10;
export const bookMode = (b: Book): BookMode => b.mode ?? 'parallel';
export const bookOrientation = (b: Book): BookOrientation => b.orientation ?? (bookMode(b) === 'vslot' ? 'vertical' : 'horizontal');
export const maxOpenAngle = (b: Book) => bookMode(b) === 'vslot' ? 180 : 90;
export const blank = (title: string, mode: BookMode = 'parallel'): Book => mode === 'vslot'
  ? { version: 3, title, size: DEFAULT_SPREAD, layers: [], mechanisms: [], mode: 'vslot', orientation: 'vertical' }
  : { version: 3, title, size: DEFAULT_SPREAD, layers: [], mechanisms: [] };
export const hasStep = (l: Layer) => l.surface === 'stand' && l.stepWidth !== undefined;
export const stepHeight = (l: Layer) => l.stepHeight ?? l.depth;
export const standHeight = (l: Layer) => l.riserHeight ?? Math.min(l.h - 0.5, l.supportHeight ?? Math.max(TAB, Math.round(l.h * 0.38)));
export const supportHeight = (l: Layer) => hasStep(l) ? stepHeight(l) : l.lift + standHeight(l);
export const surfaceMin = (l: Layer) => l.surface === 'vslot' ? 0 : hasStep(l) ? STEP_D_MIN : l.surface === 'stand' ? TAB : l.surface === 'floor' ? l.h : 0;
export const surfaceMax = (l: Layer, size = DEFAULT_SPREAD) => l.surface === 'vslot' ? 0 : hasStep(l) ? STEP_D_MAX : l.surface === 'back' ? size.depth - l.h : size.depth;
export const points = (l: Layer) => (l.outline ?? RECT).map(({ x, y }) => ({ x: x * l.w, y: y * l.h }));

function verticalBounds(l: Layer) {
  const ys = (l.outline ?? RECT).map((p) => p.y * l.h);
  return { min: Math.min(...ys), max: Math.max(...ys) };
}

export function alignmentRoom(l: Layer) {
  const { min, max } = verticalBounds(l);
  return Math.max(0, supportHeight(l) - l.lift - (max - min));
}

export function artBottom(l: Layer) {
  if (l.surface !== 'stand') return l.lift;
  const align = l.vertical ?? 'bottom';
  const baseline = hasStep(l) || align !== 'bottom' ? l.lift - verticalBounds(l).min : l.lift;
  return baseline + alignmentRoom(l) * (align === 'top' ? 1 : align === 'middle' ? 0.5 : 0);
}

export const artBase = (l: Layer) => artBottom(l) + verticalBounds(l).min;

const horizontalOffset = (l: Layer) => {
  if (l.surface !== 'stand') return 0;
  const width = hasStep(l) ? l.stepWidth! : STRIP + 2;
  const offset = (l.w - width) / 2;
  return l.horizontal === 'left' ? offset : l.horizontal === 'right' ? -offset : 0;
};
export const artLeft = (l: Layer) => l.x + horizontalOffset(l);
const layerInset = (l: Layer) => l.surface !== 'stand' ? 0
  : hasStep(l) ? STEP_EDGE + (l.stepWidth! - l.w) / 2 : (STRIP + 2 - l.w) / 2;

export function positionLimits(l: Layer, size = DEFAULT_SPREAD) {
  if (l.surface === 'vslot') return { min: STEP_EDGE, max: size.width - STEP_EDGE };
  const offset = horizontalOffset(l), inset = layerInset(l);
  return { min: Math.max(inset, -offset), max: Math.min(size.width - l.w - inset, size.width - l.w - offset) };
}

export function artPositionLimits(l: Layer, size = DEFAULT_SPREAD) {
  const limits = positionLimits(l, size);
  const offset = horizontalOffset(l);
  return { min: round(limits.min + offset), max: round(limits.max + offset) };
}

export function moveLayer(l: Layer, x: number, depth: number, size = DEFAULT_SPREAD): Layer {
  const { min, max } = positionLimits(l, size);
  const next = { ...l, x: round(clamp(x, min, max)), depth: round(clamp(depth, surfaceMin(l), surfaceMax(l, size))) };
  if (hasStep(l)) next.stepHeight = stepHeight(l);
  return next;
}

export function moveArtLeft(l: Layer, x: number, size = DEFAULT_SPREAD) {
  return moveLayer(l, x - horizontalOffset(l), l.depth, size);
}

export function artworkSizeLimits(l: Layer, axis: 'w' | 'h', size = DEFAULT_SPREAD) {
  const maxH = l.surface === 'stand' || l.surface === 'vslot' ? Math.max(108, size.depth - 12) : size.depth;
  const maxW = l.surface === 'vslot'
    ? Math.min(size.width, Math.max(140, size.depth * 1.5))
    : l.surface === 'stand'
      ? Math.min(size.width, Math.max(160, size.width - 20))
      : size.width;
  const maxScale = Math.min(maxW / l.w, maxH / l.h);
  const minScale = Math.min(Math.max(14 / l.w, 8 / l.h), maxScale);
  return { min: round(l[axis] * minScale), max: round(l[axis] * maxScale) };
}

export function resizeLayer(l: Layer, value: number, axis: 'w' | 'h', size = DEFAULT_SPREAD): Layer {
  const { min, max } = artworkSizeLimits(l, axis, size);
  const scale = clamp(value, min, max) / l[axis];
  const next = { ...l, w: round(l.w * scale), h: round(l.h * scale) };
  if (l.supportHeight !== undefined) next.supportHeight = clamp(round(l.supportHeight * scale), TAB, Math.max(DEPTH, size.depth));
  return moveLayer(next, l.surface === 'vslot' ? l.x : l.x + (l.w - next.w) / 2, l.depth, size);
}

export function alignLayer(l: Layer, align: { horizontal?: HorizontalAlign; vertical?: VerticalAlign }, size = DEFAULT_SPREAD): Layer {
  const next = { ...l, ...align };
  if (!hasStep(l) && align.vertical && align.vertical !== 'bottom' && l.riserHeight === undefined && alignmentRoom(l) === 0) {
    const { min, max } = verticalBounds(l);
    // Give centre and top alignment room on a strip when the default strip is short.
    // Keep the new strip inside the spread whenever the current picture already fits.
    const room = Math.max(standHeight(l), size.depth - CLEARANCE - l.depth - l.lift);
    next.riserHeight = round(clamp(max - min + 12, TAB, Math.min(STAND_H_MAX, room)));
  }
  return resizeLayer(next, next.w, 'w', size);
}

export type ArtCorner = { right: boolean; bottom: boolean };

/** Keep the opposite side in place when possible and keep standing pictures
 * attached at their current depth. Both axes preserve the picture's aspect. */
export function resizeFromCorner(l: Layer, corner: ArtCorner, scale: number, size = DEFAULT_SPREAD) {
  if (l.surface === 'vslot') return resizeLayer(l, l.w * scale, 'w', size);
  const next = resizeLayer(l, l.w * scale, 'w', size);
  const left = artLeft(l) + (corner.right ? 0 : l.w - next.w);
  const x = left - horizontalOffset(next);
  const depth = l.depth + (l.surface === 'back' && corner.bottom ? l.h - next.h
    : l.surface === 'floor' && corner.bottom ? next.h - l.h : 0);
  return moveLayer(next, x, depth, size);
}

export function newLayer(art: Art, surface: Surface, x = WIDTH / 2, depth = 36, size = DEFAULT_SPREAD): Layer {
  if (surface === 'vslot') {
    const { w, h } = fitSize([art.w, art.h], 0, 76, 62, 'contain');
    const layer: Layer = {
      id: newId('popup'), art, surface, x: 0, depth: 0, lift: 0,
      w: round(Math.max(14, w)), h: round(Math.max(8, h)),
      alpha: VSLOT_ALPHA_DEFAULT, beta: VSLOT_BETA_DEFAULT, dir: 1, mount: 'slot',
    };
    return moveLayer(layer, x, 0, size);
  }
  const { w, h } = fitSize([art.w, art.h], 0, surface === 'stand' ? 68 : 96, surface === 'stand' ? 60 : 68, 'contain');
  const layer: Layer = {
    id: newId('popup'), art, surface, x: 0, depth: 0, lift: 0,
    w: round(Math.max(14, w)), h: round(Math.max(8, h)),
  };
  return moveLayer(layer, x - layer.w / 2, depth, size);
}

export function changeSurface(l: Layer, surface: Surface, size = DEFAULT_SPREAD): Layer {
  if (surface === l.surface) return l;
  if (surface === 'vslot') {
    const center = l.surface === 'vslot' ? l.x : artLeft(l) + l.w / 2;
    const next: Layer = {
      ...l,
      surface: 'vslot',
      x: center,
      depth: 0,
      lift: 0,
      stepWidth: undefined,
      stepHeight: undefined,
      riserHeight: undefined,
      supportHeight: undefined,
      horizontal: undefined,
      vertical: undefined,
      alpha: l.alpha ?? VSLOT_ALPHA_DEFAULT,
      beta: l.beta ?? VSLOT_BETA_DEFAULT,
      dir: l.dir ?? 1,
      mount: l.mount ?? 'slot',
    };
    return resizeLayer(next, next.w, 'w', size);
  }
  const baseX = l.surface === 'vslot' ? l.x - l.w / 2 : l.x;
  const next: Layer = {
    ...l,
    surface,
    x: baseX,
    depth: surface === 'back' ? 24 : 42,
    lift: 0,
    stepWidth: undefined,
    stepHeight: undefined,
    alpha: undefined,
    beta: undefined,
    dir: undefined,
    mount: undefined,
    fold: undefined,
  };
  return resizeLayer(next, next.w, 'w', size);
}

export function convertBookMode(book: Book, nextMode: BookMode, keepArt: boolean): Book {
  if (!keepArt) return { ...blank(book.title, nextMode), size: book.size };
  const layers = book.layers.map((l) => {
    if (nextMode === 'vslot' && l.surface === 'stand') return changeSurface(l, 'vslot', book.size);
    if (nextMode === 'parallel' && l.surface === 'vslot') return changeSurface(l, 'stand', book.size);
    return l;
  });
  return {
    ...book,
    mode: nextMode,
    orientation: nextMode === 'vslot' ? 'vertical' : 'horizontal',
    layers,
    mechanisms: nextMode === 'vslot' ? [] : book.mechanisms,
  };
}

/** A cut-in step carries the art on its front riser, starting at the bottom by default. */
export function attachStep(l: Layer, step?: { x: number; width: number; depth: number; height?: number }, size = DEFAULT_SPREAD): Layer {
  const layer = changeSurface(l, 'stand', size);
  const w = clamp(step?.width ?? layer.w, STEP_W_MIN, STEP_W_MAX);
  const height = step?.height ?? step?.depth ?? 18;
  const x = step ? step.x + (w - layer.w) / 2 : layer.x;
  const next = { ...layer, lift: 0, stepWidth: w, stepHeight: height };
  const depth = step?.depth ?? Math.min(layer.depth, fitDepth(next, size));
  return resizeLayer(moveLayer(next, x, depth, size), next.w, 'w', size);
}

export function resizeStep(l: Layer, width: number, size = DEFAULT_SPREAD): Layer {
  const next = { ...l, stepWidth: round(clamp(width, STEP_W_MIN, STEP_W_MAX)) };
  return resizeLayer(next, next.w, 'w', size);
}

export function reach(l: Layer) {
  const artTop = artBottom(l) + verticalBounds(l).max;
  return l.depth + (l.surface === 'stand' ? Math.max(supportHeight(l), artTop) : artTop);
}
export const remaining = (l: Layer, size = DEFAULT_SPREAD) =>
  l.surface === 'vslot' ? vslotRemaining(l, size).remaining : round(size.depth - reach(l));
export const fitDepth = (l: Layer, size = DEFAULT_SPREAD) => Math.floor((l.depth + size.depth - reach(l) - CLEARANCE + 1e-7) * 10) / 10;

export function validOutline(poly: P2[]): boolean {
  return poly.length >= 3 && poly.length <= 192
    && poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
    && Math.abs(polygonArea(poly)) > 0.002 && isSimplePolygon(poly.map(({ x, y }) => ({ x: x * 100, y: y * 100 })));
}

export function validHoles(holes: P2[][]): boolean {
  return holes.length <= 24 && holes.every(validOutline);
}

export function validEngraves(engraves: P2[][]): boolean {
  return engraves.length <= 120 && engraves.every((stroke) =>
    stroke.length >= 2 && stroke.length <= 160
    && stroke.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1));
}

function section(poly: P2[], y: number): [number, number][] {
  const crossings: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((a.y > y) !== (b.y > y)) crossings.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
  }
  crossings.sort((a, b) => a - b);
  return crossings.flatMap((x, i) => i % 2 === 0 ? [[x, crossings[i + 1]] as [number, number]] : []);
}

export function supportLayout(book: Book) {
  const standing = book.layers.filter((l) => l.surface === 'stand');
  const profiles = standing.map((layer) => ({
    layer,
    poly: points(layer).map((p) => ({ x: artLeft(layer) + p.x, y: artBottom(layer) + p.y })),
  }));
  const supports = new Map<string, Support>();
  const conflicts = new Set<string>();
  const stepMounts = new Map<string, StepMount>();
  for (const { layer, poly } of profiles) {
    if (hasStep(layer)) {
      const bounds = verticalBounds(layer);
      const bottom = Math.max(0.65, artBottom(layer) + bounds.min + 0.25);
      const height = Math.min(TAB, stepHeight(layer) - 0.65 - bottom, artBottom(layer) + bounds.max - 0.25 - bottom);
      if (height < 2) { conflicts.add(layer.id); continue; }
      const width = 8, center = layer.x + layer.w / 2;
      const start = center - layer.stepWidth! / 2 + width / 2 + 1;
      const end = center + layer.stepWidth! / 2 - width / 2 - 1;
      const low = bottom + 0.25, high = bottom + height;
      const heights = [low, high, ...poly.map((p) => p.y).filter((y) => y > low && y < high)];
      const candidates = Array.from({ length: Math.floor(end - start) + 1 }, (_, i) => start + i)
        .sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
      const x = candidates.find((x) => heights.every((y) => [y - 0.001, y + 0.001].every((probe) =>
        section(poly, probe).some(([a, b]) => a <= x - width / 2 && b >= x + width / 2))));
      if (x === undefined) conflicts.add(layer.id);
      else stepMounts.set(layer.id, { x, width, height, bottom });
      continue;
    }
    const height = supportHeight(layer);
    const middle = layer.x + layer.w / 2;
    const candidates = Array.from({ length: Math.floor(book.size.width - STRIP) + 1 }, (_, i) => STRIP / 2 + i)
      .filter((x) => x >= artLeft(layer) + STRIP / 2 && x <= artLeft(layer) + layer.w - STRIP / 2)
      .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
    const { min, max } = verticalBounds(layer);
    const mountedTop = Math.min(height, artBottom(layer) + max - 0.25);
    const mountedBase = artBottom(layer) + min + 0.25;
    const glueTops = Array.from({ length: Math.max(0, Math.floor(mountedTop - mountedBase - 4) + 1) }, (_, i) => mountedTop - i);
    const contact = (x: number) => glueTops.some((high) => {
      const low = high - 4;
      const levels = [low, high, ...poly.map((p) => p.y).filter((y) => y > low && y < high)];
      return levels.every((y) => [y - 0.001, y + 0.001].every((probe) =>
        section(poly, probe).some(([a, b]) => a < x - STRIP / 2 && b > x + STRIP / 2)));
    });
    const clear = (x: number) => profiles.every(({ layer: other, poly: otherPoly }) =>
      other.id === layer.id || other.depth >= layer.depth || ![height - 0.001, height + 0.001].some((y) =>
        section(otherPoly, y).some(([a, b]) => x + STRIP / 2 > a && x - STRIP / 2 < b)));
    const x = candidates.find((x) => contact(x) && clear(x) && [...supports.values()].every((s) => Math.abs(x - s.x) >= STRIP));
    if (x === undefined) conflicts.add(layer.id);
    else supports.set(layer.id, { x, height, length: 2 * TAB + height + layer.depth, scores: [TAB, TAB + height, TAB + height + layer.depth] });
  }
  for (let i = 0; i < profiles.length; i++) {
    const a = profiles[i];
    for (const b of profiles.slice(i + 1)) {
      if (Math.abs(a.layer.depth - b.layer.depth) >= 0.5) continue;
      const ring = (poly: P2[]) => [poly.map(({ x, y }): [number, number] => [x, y])];
      if (safeIntersection([ring(a.poly)], [ring(b.poly)]).length) {
        conflicts.add(a.layer.id);
        conflicts.add(b.layer.id);
      }
    }
  }
  return { supports, conflicts, stepMounts };
}

/** Artwork and supports use the same parallel-fold frame at every opening. */
export function opening(angle: number) {
  const radians = degrees(angle);
  return { cos: Math.cos(radians), sin: Math.sin(radians) };
}

export function posed(x: number, depth: number, height: number, pose: ReturnType<typeof opening>) {
  return { x, y: depth + height * pose.cos, z: height * pose.sin };
}
