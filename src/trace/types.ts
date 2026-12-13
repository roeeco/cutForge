import type { P2 } from '../model/types';

export type RgbaImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type ProbMask = {
  width: number;
  height: number;
  data: Uint8Array;
};

export type MaskSource = 'auto' | 'alpha' | 'bg' | 'threshold' | 'ai';
export type EngraveMode = 'none' | 'centerline' | 'outline';

export type TraceOptions = {
  source?: MaskSource;
  offsetMm?: number;
  smoothness?: number;
  threshold?: number;
  keepHoles?: boolean;
  minHoleAreaMm2?: number;
  engraveMode?: EngraveMode;
  seatBottom?: boolean;
  maxPoints?: number;
  physicalW?: number;
  physicalH?: number;
};

export type TraceResult = {
  outline: P2[];
  holes: P2[][];
  engraves: P2[][];
  detectedSource: 'alpha' | 'bg' | 'threshold' | 'ai';
  hasCleanSubject: boolean;
  stats: { vertices: number; holes: number; strokes: number };
};
