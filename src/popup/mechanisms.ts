import { newId } from '../model/ops';
import type { P2 } from '../model/types';
import { STEP_D_MIN, STEP_D_MAX, STEP_H_MIN, STEP_H_MAX, STEP_EDGE, STEP_W_MIN, STEP_W_MAX, STRIP, TAB, artLeft, attachStep, clamp, moveLayer, resizeLayer, supportLayout, hasStep, opening, posed, round, stepHeight, type Art, type Book, type Layer, type Support } from './model';

export type Step = { id: string; kind: 'step'; x: number; width: number; depth: number; height?: number };
export type VFold = { id: string; kind: 'vfold'; x: number; size: number; art?: Art };
export type Mechanism = Step | VFold;
export type Point3 = { x: number; y: number; z: number };

import { DEFAULT_SPREAD, type SpreadSize } from './sizes';

const EDGE = STEP_EDGE;
const WEB = 4;
const V_ANGLE = Math.PI * 40 / 180;
const C = Math.cos(V_ANGLE), S = Math.sin(V_ANGLE);
const V_TAB = 5;
export const MAX_MECHANISMS = 6;

export const stepRise = (m: Step) => m.height ?? m.depth;

export function footprint(m: Mechanism) {
  return m.kind === 'step'
    ? { x0: m.x, x1: m.x + m.width, depth: m.depth, height: stepRise(m) }
    : { x0: m.x, x1: m.x + Math.max(m.size, C * m.size + S * V_TAB), depth: m.size, height: m.size };
}

export const closedReach = (m: Mechanism) => m.kind === 'step' ? m.depth + stepRise(m) : m.size * Math.sin(2 * V_ANGLE);

export function fitMechanism(m: Mechanism, spread = DEFAULT_SPREAD): Mechanism {
  if (m.kind === 'step') {
    const width = round(clamp(m.width, STEP_W_MIN, STEP_W_MAX));
    return { ...m, width, depth: round(clamp(m.depth, STEP_D_MIN, STEP_D_MAX)), height: round(clamp(stepRise(m), STEP_H_MIN, STEP_H_MAX)), x: round(clamp(m.x, EDGE, spread.width - EDGE - width)) };
  }
  const size = round(clamp(m.size, 24, 68));
  return { ...m, size, x: round(clamp(m.x, EDGE, spread.width - EDGE - size)) };
}

export function layerStep(layer: Layer): Step | undefined {
  if (!hasStep(layer)) return;
  const width = layer.stepWidth!;
  return { id: layer.id, kind: 'step', x: layer.x + (layer.w - width) / 2, width, depth: layer.depth, height: stepHeight(layer) };
}

export function mechanismsFor(book: Book): Mechanism[] {
  return [...book.mechanisms, ...book.layers.flatMap((layer) => layerStep(layer) ?? [])];
}

export function mechanismConflicts(book: Book, supports: Map<string, Support>) {
  const problems = new Map<string, string>();
  const overlaps = (a: number, b: number, c: number, d: number, gap = 0) => a < d + gap && b > c - gap;
  const mechanisms = mechanismsFor(book);
  for (const m of mechanisms) {
    const box = footprint(m);
    const other = mechanisms.find((candidate) => {
      if (m.id === candidate.id) return false;
      const next = footprint(candidate);
      return overlaps(box.x0, box.x1, next.x0, next.x1, WEB);
    });
    const layer = book.layers.find((l) => {
      if (l.id === m.id) return false;
      if (l.surface === 'stand') {
        const support = supports.get(l.id);
        if (support && overlaps(box.x0, box.x1, support.x - STRIP / 2, support.x + STRIP / 2, 0.5)) {
          // A picture's bridge starts at the spine. A step can pass below a taller bridge.
          if (m.kind === 'vfold' || support.height - TAB <= box.height || l.depth - TAB <= box.depth) return true;
        }
        return l.depth <= box.depth + 0.5 && overlaps(box.x0, box.x1, artLeft(l), artLeft(l) + l.w, 0.5);
      }
      const near = l.surface === 'floor' ? l.depth - l.h : l.depth;
      return near < (l.surface === 'back' ? box.height : box.depth) && overlaps(box.x0, box.x1, artLeft(l), artLeft(l) + l.w);
    });
    if (other || layer) problems.set(m.id, other?.id ?? layer?.id ?? m.id);
  }
  return problems;
}

export function newStep(book: Book, supports: Map<string, Support>): Step {
  const id = newId('popup');
  const width = 32;
  const mechanism: Step = { id, kind: 'step', x: Math.round((book.size.width - width) / 2), width, depth: 18, height: 18 };
  const positions = Array.from({ length: Math.floor(book.size.width - 2 * EDGE - width) + 1 }, (_, i) => EDGE + i)
    .sort((a, b) => Math.abs(a - mechanism.x) - Math.abs(b - mechanism.x));
  for (const x of positions) {
    const next = { ...mechanism, x };
    if (!mechanismConflicts({ ...book, mechanisms: [...book.mechanisms, next] }, supports).has(id)) return next;
  }
  return mechanism;
}

export function chooseStepSupport(book: Book, layer: Layer): Layer {
  const preferred = attachStep(layer, undefined, book.size);
  for (const depth of [...new Set([preferred.depth, 18, 14, STEP_D_MIN].filter((d) => d <= preferred.depth))]) {
    const next = moveLayer(preferred, preferred.x, depth, book.size);
    const draft = { ...book, layers: book.layers.map((l) => l.id === layer.id ? next : l) };
    const { supports, conflicts } = supportLayout(draft);
    if (!conflicts.has(layer.id) && !mechanismConflicts(draft, supports).has(layer.id)) return next;
  }
  return preferred;
}

export function resizeSpread(book: Book, size: SpreadSize): Book {
  if (book.size.width === size.width && book.size.depth === size.depth) return book;
  return {
    ...book,
    size,
    layers: book.layers.map((l) => resizeLayer(l, l.w, 'w', size)),
    mechanisms: book.mechanisms.map((m) => fitMechanism(m, size)),
  };
}

export function stepPose(step: Step, angle: number) {
  const pose = opening(angle);
  const a = step.x, b = a + step.width, d = step.depth, h = stepRise(step);
  const floor = [posed(a, d, 0, pose), posed(b, d, 0, pose)];
  const ridge = [posed(a, d, h, pose), posed(b, d, h, pose)];
  const back = [posed(a, 0, h, pose), posed(b, 0, h, pose)];
  return { floor, ridge, back };
}

/** The two scored spans must equal the riser's height and the tread's depth.
 * An unequal step puts its reversed crease on one side of the spine. */
export function stepCreases(step: Step, pageDepth: number) {
  const bottom = round(pageDepth - step.depth);
  const top = round(pageDepth + stepRise(step));
  return { bottom, middle: round(bottom + stepRise(step)), top };
}

/** The two identical faces share a rigid ridge in the bisector plane. The
 * non-flat solution of cos(A) cos(B) + sin(A) cos(open/2) sin(B) = cos(A)
 * gives the ridge's angle B from the spine at every opening. */
export function vFoldPose(fold: VFold, angle: number) {
  const pose = opening(angle), half = opening(angle / 2);
  const ridgeAngle = 2 * Math.atan2(S * half.cos, C);
  const ridgeRun = fold.size * Math.sin(ridgeAngle);
  return {
    root: { x: fold.x, y: 0, z: 0 },
    ridge: { x: fold.x + fold.size * Math.cos(ridgeAngle), y: ridgeRun * half.cos, z: ridgeRun * half.sin },
    floor: { x: fold.x + fold.size * C, y: fold.size * S, z: 0 },
    back: posed(fold.x + fold.size * C, 0, fold.size * S, pose),
  };
}

export function vFoldPattern(fold: VFold) {
  const n = fold.size;
  const root = { x: 0, y: 0 }, ridge = { x: 0, y: n }, wing = { x: n * S, y: n * C };
  const start = { x: .28 * wing.x, y: .28 * wing.y }, end = { x: .90 * wing.x, y: .90 * wing.y };
  const outside = (p: P2, offset: number) => ({ x: p.x + V_TAB * C + offset * S, y: p.y - V_TAB * S + offset * C });
  const a = outside(start, 1.6), b = outside(end, -1.6);
  const left = (p: P2) => ({ x: -p.x, y: p.y });
  const edge = [start, a, b, end, wing];
  const outline = [root, ...edge, ridge, ...edge.map(left).reverse()];
  const scores = [[root, ridge], [start, end], [left(start), left(end)]];
  // Fold attachment isometry: the tab crease runs (C,S) on both leaves.
  const toPage = (p: P2) => ({
    x: fold.x + p.y * Math.cos(2 * V_ANGLE) + p.x * Math.sin(2 * V_ANGLE),
    y: p.y * Math.sin(2 * V_ANGLE) - p.x * Math.cos(2 * V_ANGLE),
  });
  const tab = [start, a, b, end, start].map(toPage);
  const art = { x: -.45 * wing.x, y: .42 * n, w: .9 * wing.x, h: .42 * n };
  return { root, ridge, wing, outline, scores, tab, art };
}
