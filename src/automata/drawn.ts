// Between the sketcher and the automata engine: a sketch (y up, its axle's hole anywhere) and the drawn part's outline
// (y down, round its axle).
import type { P2, SketchGraph } from '../model/types';
import { axleOf } from '../sketch/axle';
import { scaleSketch } from '../sketch/ops';
import { cloneSketch } from '../sketch/model';
import { sketchRegion } from '../sketch/regions';

export interface Drawn { out: { p: [number, number][]; holes: [number, number][][] }; sk: SketchGraph }

/** What a finished sketch is cut as (one piece: `axleBlock` has said yes). */
export function drawnFrom(sketch: SketchGraph): Drawn {
  const sk = cloneSketch(sketch), a = axleOf(sk);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const ring = (r: P2[]) => r.map((p): [number, number] => [r3(p.x - a.x), r3(a.y - p.y)]);
  const [outer, ...holes] = sketchRegion(sk)[0];
  return { out: { p: ring(outer), holes: holes.map(ring) }, sk };
}

/** The sketch of a part drawn before, at the size it has on the board. */
export function sketchOf(sk: SketchGraph, scale: number): SketchGraph {
  const g = cloneSketch(sk);
  if (scale !== 100) scaleSketch(g, scale / 100, scale / 100);
  return g;
}
