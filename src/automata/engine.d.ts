import type { SketchGraph } from '../model/types';
import type { Drawn } from './drawn';
import type { Tx } from './words';

export interface Issue { lvl: 'err' | 'warn'; msg: string; ids: string[] }
export interface AutomataPart { id: string; name: string; type: string; [field: string]: unknown }
export interface AutomataDesign { v: 1; /** Tells it from the other designs kept in the browser. */ id?: string; name: string; board: Record<string, unknown>; cut: Record<string, unknown>; parts: AutomataPart[] }
export interface CutPart { name: string; qty: number }
export interface Sheet { put: unknown[] }

/** The engine in one language: what the interface and the tests use of it. */
export interface Engine {
  SPEC: Record<string, { label: string }>;
  EXAMPLES: Record<string, [label: string, make: () => AutomataDesign]>;
  BLOCKS: Record<string, unknown[]>;
  normalise(file: unknown): AutomataDesign;
  compile(d: AutomataDesign): { iss: Issue[]; jam: boolean; drive: unknown; cam: Record<string, { c: AutomataPart }>; series: Record<string, number[]> };
  /** A new part, named for this design; it is not in it until put in `parts`. */
  make(d: AutomataDesign, type: string, fields?: Record<string, unknown>): AutomataPart;
  /** Give a drawn part (`own`) its outline and the sketch it came from. */
  drawn<T extends object>(part: T, out: Drawn['out'], sk: SketchGraph | null): T & { r: number; low: number };
  addBlock(d: AutomataDesign, id: string, x: number, y: number): AutomataPart[];
  pieces(d: AutomataDesign, compiled: unknown): { list: CutPart[]; bom: { total: number } };
  nest(d: AutomataDesign, list: CutPart[]): { sheets: Sheet[]; tooBig: string[] };
  sheetSVG(d: AutomataDesign, list: CutPart[], sheet: Sheet, screen?: boolean): string;
  testSVG(d: AutomataDesign): string;
}
export function createEngine(tx: Tx): Engine;
