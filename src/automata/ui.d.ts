import type { SketchGraph } from '../model/types';
import type { Drawn } from './drawn';
import type { AutomataDesign, Engine } from './engine';
import type { Tx } from './words';

/** The undo history and the step, kept over a language switch and until the page is closed. */
export interface Kept { hist: string[]; hi: number; page: 'build' | 'cut' }
export function mountAutomata(
  root: HTMLElement,
  engine: Engine,
  opts: {
    tx: Tx;
    kept: Kept | null;
    onLang: () => void;
    /** Open the sketcher on a drawn part (null: a new one); `r`: the axle hole's radius (mm). */
    onDraw: (part: { sk: SketchGraph; scale: number } | null, r: number, done: (d: Drawn) => void) => void;
    download: (name: string, text: string, mime: string) => void;
    /** The designs made in this browser. */
    recent: { list: () => Promise<{ id: string; name: string; picture: string | null; design: AutomataDesign }[]>; put: (d: AutomataDesign, picture: string | null) => Promise<unknown> };
  },
): () => Kept;
