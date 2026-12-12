// Rustic grain (PLYWOOD_PRESETS_PLAN.md §5, P8): wood grain engraved inside any board, our own lines (no seller's
// artwork, §8). Each board gets one engraved shape of thin wavy bands along its longer side, kept a margin inside its
// edges so joints, slots and fingers stay clear; the bands are drawn from the board's id, so the same board always
// gets the same grain and boards side by side differ. On or off for the whole design at once (`setRustic`); a design
// built again from its template gets its grain again (registry.ts `regenerate`).
import type { Design, Detail, Panel, P2 } from './types';
import { matOf } from './materials';

/** A grain shape's id on its board. */
export const grainId = (panelId: string) => `${panelId}:grain`;
export const isGrain = (x: Pick<Detail, 'id'>) => x.id.endsWith(':grain');

/** The mean gap between grain lines, a band's width, and the margin kept from a board's edges (in thicknesses). */
export const GRAIN = { gap: 6, band: 0.5, edge: 2 } as const;

/** A small repeatable random stream from a string. */
function stream(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** The board's outline bounds in its own coordinates. */
function bounds(P: Panel): { x0: number; y0: number; x1: number; y1: number } {
  const pts = (P.sketch as { pts?: P2[] }).pts;
  if (P.sketch.kind === 'poly' && pts?.length) {
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  return { x0: 0, y0: 0, x1: P.w, y1: P.h };
}

/**
 * A board's grain as polygons in its own coordinates (each a thin band round one wavy line), or none when the board
 * is too small to hold a line inside its margin.
 */
export function grainLines(P: Panel, t: number): P2[][] {
  const b = bounds(P);
  const m = GRAIN.edge * t + 3;
  const W = b.x1 - b.x0 - 2 * m, H = b.y1 - b.y0 - 2 * m;
  if (W < 15 || H < 6) return [];
  // along the longer side; a board standing taller than wide runs its grain up
  const along = W >= H ? 'x' : 'y';
  const L = along === 'x' ? W : H, A = along === 'x' ? H : W;
  const rnd = stream(P.id);
  const n = Math.max(1, Math.floor(A / GRAIN.gap));
  const out: P2[][] = [];
  const half = GRAIN.band / 2;
  for (let i = 0; i < n; i++) {
    const base = ((i + 0.5) / n) * A;
    const amp = Math.min(1.2 + rnd() * 2.2, A / n / 2 - half - 0.2);
    const w1 = (2 * Math.PI) / (40 + rnd() * 80), w2 = (2 * Math.PI) / (12 + rnd() * 20);
    const p1 = rnd() * 2 * Math.PI, p2 = rnd() * 2 * Math.PI;
    // a line runs most of the length, starting and ending a little in from the margin at random
    const s0 = rnd() * L * 0.15, s1 = L - rnd() * L * 0.15;
    const steps = Math.max(6, Math.ceil((s1 - s0) / 3));
    const top: P2[] = [], bot: P2[] = [];
    for (let k = 0; k <= steps; k++) {
      const s = s0 + ((s1 - s0) * k) / steps;
      const off = base + Math.max(0, amp) * (0.75 * Math.sin(w1 * s + p1) + 0.25 * Math.sin(w2 * s + p2));
      const at = (o: number): P2 => (along === 'x' ? { x: b.x0 + m + s, y: b.y0 + m + o } : { x: b.x0 + m + o, y: b.y0 + m + s });
      top.push(at(Math.min(A, off + half)));
      bot.push(at(Math.max(0, off - half)));
    }
    out.push([...bot, ...top.reverse()]);
  }
  return out;
}

/** Give a board its grain (replacing any it had); false when it is too small to hold any. */
export function addGrain(d: Design, panelId: string): boolean {
  const P = d.panels[panelId];
  if (!P) return false;
  P.details = P.details.filter((x) => !isGrain(x));
  const polys = grainLines(P, matOf(d, panelId).thickness);
  if (!polys.length) return false;
  const xs = polys.flat().map((q) => q.x), ys = polys.flat().map((q) => q.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = Math.max(0.5, x1 - x0), h = Math.max(0.5, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  P.details.push({ id: grainId(panelId), shape: 'path', op: 'engrave', cx, cy, w, h, path: { polys: polys.map((poly) => poly.map((q) => ({ x: (q.x - cx) / w, y: (q.y - cy) / h }))) } });
  return true;
}

/** Does the design have rustic grain (any board with it)? */
export const hasRustic = (d: Design) => d.order.some((id) => d.panels[id]?.details.some(isGrain));

/** Can this design have it: plywood boards (grain on card or corrugated board reads as nothing). */
export const rusticFits = (d: Design) => d.order.some((id) => d.panels[id] && matOf(d, id).kind === 'plywood');

/** Rustic grain on every plywood board of the design, or off every board. Returns how many boards have it. */
export function setRustic(d: Design, on: boolean): number {
  let n = 0;
  for (const id of d.order) {
    const P = d.panels[id];
    if (!P) continue;
    P.details = P.details.filter((x) => !isGrain(x));
    if (on && matOf(d, id).kind === 'plywood' && addGrain(d, id)) n++;
  }
  return n;
}
