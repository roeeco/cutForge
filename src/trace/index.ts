import {
  extractLoops,
  offsetAndCloseMask,
  seatBottomEdge,
  simplifyContour,
  traceCenterline,
  traceOutlineEngraves,
} from './geometry';
import { buildLineArtMask, buildMask, downsampleRgba } from './mask';
import { segmentWithU2NetP, type AiSegmentStatus } from './aiSegment';
import type { ProbMask, RgbaImage, TraceOptions, TraceResult } from './types';

export type { AiSegmentStatus } from './aiSegment';
export type { EngraveMode, MaskSource, ProbMask, RgbaImage, TraceOptions, TraceResult } from './types';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function traceRgba(raw: RgbaImage, opts: TraceOptions = {}, aiProbMask?: ProbMask): TraceResult {
  const source = opts.source ?? 'auto';
  const offsetMm = clamp(opts.offsetMm ?? 1, 0, 6);
  const smoothness = clamp(opts.smoothness ?? 0.35, 0, 1);
  const threshold = clamp(opts.threshold ?? 0.5, 0, 1);
  const keepHoles = opts.keepHoles ?? false;
  const minHoleAreaMm2 = opts.minHoleAreaMm2 ?? 4;
  const engraveMode = opts.engraveMode ?? 'none';
  const seatBottom = opts.seatBottom ?? false;
  const maxPoints = clamp(opts.maxPoints ?? 128, 16, 192);
  const physicalW = Math.max(10, opts.physicalW ?? 60);
  const physicalH = Math.max(10, opts.physicalH ?? 60);

  const { width, height, img, mask, detectedSource, hasCleanSubject } = buildMask(raw, source, threshold, aiProbMask);
  const pxPerMm = Math.min(width / physicalW, height / physicalH);
  const offsetPx = offsetMm * pxPerMm;
  const tolPx = 0.5 + smoothness * 3.5;

  const processed = offsetAndCloseMask(mask, width, height, offsetPx);
  const loops = extractLoops(processed.field, processed.width, processed.height, 0.5);

  let outline = loops.outer.length
    ? simplifyContour(loops.outer[0], width, height, processed.pad, tolPx, smoothness, maxPoints)
    : [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

  if (seatBottom && loops.outer.length) {
    outline = seatBottomEdge(outline);
  }

  let holes: TraceResult['holes'] = [];
  if (keepHoles && loops.holes.length) {
    const minHolePx = Math.max(12, minHoleAreaMm2 * pxPerMm * pxPerMm);
    holes = loops.holes
      .filter((h) => {
        let a = 0;
        for (let i = 0; i < h.length; i++) {
          const p = h[i], q = h[(i + 1) % h.length];
          a += p.x * q.y - q.x * p.y;
        }
        return Math.abs(a * 0.5) >= minHolePx;
      })
      .slice(0, 24)
      .map((h) => simplifyContour(h, width, height, processed.pad, tolPx, smoothness, 64));
  }

  let engraves: TraceResult['engraves'] = [];
  if (engraveMode !== 'none') {
    const lineMask = buildLineArtMask(img, threshold, mask);
    if (engraveMode === 'centerline') {
      engraves = traceCenterline(lineMask, width, height, Math.max(3, 1.5 * pxPerMm), Math.max(0.5, tolPx * 0.65));
    } else {
      engraves = traceOutlineEngraves(lineMask, width, height, Math.max(8, 2 * pxPerMm * pxPerMm), Math.max(0.45, tolPx * 0.7));
    }
  }

  return {
    outline,
    holes,
    engraves,
    detectedSource,
    hasCleanSubject,
    stats: { vertices: outline.length, holes: holes.length, strokes: engraves.length },
  };
}

export async function decodeImageToRgba(source: Blob | string, maxDim = 320): Promise<RgbaImage> {
  let width = 0;
  let height = 0;
  let draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

  if (typeof source !== 'string' && typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(source);
    try {
      const s = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      width = Math.max(1, Math.round(bmp.width * s));
      height = Math.max(1, Math.round(bmp.height * s));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.drawImage(bmp, 0, 0, width, height);
      const id = ctx.getImageData(0, 0, width, height);
      return { width, height, data: id.data };
    } finally {
      bmp.close();
    }
  }

  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image'));
      el.src = url;
    });
    const s = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    width = Math.max(1, Math.round((img.naturalWidth || img.width) * s));
    height = Math.max(1, Math.round((img.naturalHeight || img.height) * s));
    draw = (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    draw(ctx, width, height);
    const id = ctx.getImageData(0, 0, width, height);
    return { width, height, data: id.data };
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url);
  }
}

export async function traceImage(
  source: Blob | string,
  opts: TraceOptions = {},
  onStatus?: (s: AiSegmentStatus) => void,
  cachedAiMask?: ProbMask,
): Promise<{ result: TraceResult; aiMask?: ProbMask; rgba: RgbaImage }> {
  const raw = await decodeImageToRgba(source, 320);
  const rgba = downsampleRgba(raw, 320);
  let aiMask = cachedAiMask;
  if (opts.source === 'ai' && !aiMask) {
    aiMask = await segmentWithU2NetP(rgba, onStatus);
  }
  return { result: traceRgba(rgba, opts, aiMask), aiMask, rgba };
}
