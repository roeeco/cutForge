import { describe, expect, it } from 'vitest';
import { validHoles, validOutline } from '../src/popup/model';
import { traceRgba, type RgbaImage } from '../src/trace';

function makeImage(width: number, height: number, fill: [number, number, number, number] = [255, 255, 255, 255]): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = fill[3];
  }
  return { width, height, data };
}

function fillRect(img: RgbaImage, x0: number, y0: number, x1: number, y1: number, rgba: [number, number, number, number]) {
  for (let y = Math.max(0, y0); y < Math.min(img.height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x++) {
      const idx = (y * img.width + x) * 4;
      img.data[idx] = rgba[0];
      img.data[idx + 1] = rgba[1];
      img.data[idx + 2] = rgba[2];
      img.data[idx + 3] = rgba[3];
    }
  }
}

function fillCircle(img: RgbaImage, cx: number, cy: number, r: number, rgba: [number, number, number, number]) {
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(img.height - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(img.width - 1, Math.ceil(cx + r)); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) {
        const idx = (y * img.width + x) * 4;
        img.data[idx] = rgba[0];
        img.data[idx + 1] = rgba[1];
        img.data[idx + 2] = rgba[2];
        img.data[idx + 3] = rgba[3];
      }
    }
  }
}

describe('laser-optimized image tracer', () => {
  it('auto-detects transparent alpha shapes and yields a valid simple outline', () => {
    const img = makeImage(120, 120, [0, 0, 0, 0]);
    fillCircle(img, 60, 60, 32, [40, 110, 95, 255]);
    const res = traceRgba(img, { source: 'auto', offsetMm: 1, smoothness: 0.35, physicalW: 60, physicalH: 60 });
    expect(res.detectedSource).toBe('alpha');
    expect(res.hasCleanSubject).toBe(true);
    expect(validOutline(res.outline)).toBe(true);
    expect(res.outline.length).toBeGreaterThanOrEqual(8);
    const xs = res.outline.map((p) => p.x), ys = res.outline.map((p) => p.y);
    expect(Math.min(...xs)).toBeGreaterThan(0.15);
    expect(Math.max(...xs)).toBeLessThan(0.85);
    expect(Math.min(...ys)).toBeGreaterThan(0.15);
    expect(Math.max(...ys)).toBeLessThan(0.85);
  });

  it('uses perceptual flood-fill on clean backgrounds without leaking into enclosed white windows', () => {
    const img = makeImage(120, 120, [252, 252, 250, 255]);
    fillRect(img, 24, 24, 96, 96, [170, 80, 56, 255]);
    fillRect(img, 46, 46, 74, 74, [252, 252, 250, 255]); // enclosed white window
    const res = traceRgba(img, { source: 'auto', offsetMm: 0, smoothness: 0.25, keepHoles: true, physicalW: 60, physicalH: 60 });
    expect(res.detectedSource).toBe('bg');
    expect(res.hasCleanSubject).toBe(true);
    expect(validOutline(res.outline)).toBe(true);
    // Flood-fill preserves the enclosed window inside the subject!
    expect(res.holes).toHaveLength(0);
    // Whereas threshold mode detects the bright interior window as a hole!
    const thresh = traceRgba(img, { source: 'threshold', offsetMm: 0, smoothness: 0.25, keepHoles: true, physicalW: 60, physicalH: 60 });
    expect(thresh.holes.length).toBeGreaterThanOrEqual(1);
    expect(validHoles(thresh.holes)).toBe(true);
  });

  it('uses EDT offset to bridge nearby disconnected fragments into one solid cut piece', () => {
    const img = makeImage(120, 120, [0, 0, 0, 0]);
    fillRect(img, 24, 42, 57, 78, [30, 60, 55, 255]);
    fillRect(img, 61, 42, 94, 78, [30, 60, 55, 255]); // 4px gap bridged by 2mm (~4px) offset
    const res = traceRgba(img, { source: 'alpha', offsetMm: 2.5, smoothness: 0.3, physicalW: 60, physicalH: 60 });
    expect(validOutline(res.outline)).toBe(true);
    expect(Math.min(...res.outline.map((p) => p.x))).toBeLessThan(0.22);
    expect(Math.max(...res.outline.map((p) => p.x))).toBeGreaterThan(0.78);
  });

  it('filters tiny speckles while preserving real inner holes when keepHoles is enabled', () => {
    const img = makeImage(120, 120, [0, 0, 0, 0]);
    fillCircle(img, 60, 60, 40, [40, 80, 70, 255]);
    fillCircle(img, 60, 60, 16, [0, 0, 0, 0]); // large hole
    fillRect(img, 36, 59, 38, 61, [0, 0, 0, 0]); // tiny 2x2 dust pinhole
    const withHoles = traceRgba(img, { source: 'alpha', offsetMm: 0, keepHoles: true, minHoleAreaMm2: 4, physicalW: 60, physicalH: 60 });
    expect(withHoles.holes).toHaveLength(1);
    expect(validHoles(withHoles.holes)).toBe(true);
    const noHoles = traceRgba(img, { source: 'alpha', offsetMm: 0, keepHoles: false, physicalW: 60, physicalH: 60 });
    expect(noHoles.holes).toHaveLength(0);
  });

  it('extracts single-line centerline engrave strokes via Zhang-Suen thinning', () => {
    const img = makeImage(120, 120, [255, 255, 255, 255]);
    fillRect(img, 24, 24, 96, 32, [20, 20, 20, 255]); // 8px thick horizontal bar
    fillRect(img, 24, 24, 32, 96, [20, 20, 20, 255]); // 8px thick vertical bar (L shape)
    const res = traceRgba(img, { source: 'bg', offsetMm: 1, engraveMode: 'centerline', physicalW: 60, physicalH: 60 });
    expect(res.engraves.length).toBeGreaterThanOrEqual(1);
    expect(res.engraves.length).toBeLessThanOrEqual(4);
    for (const stroke of res.engraves) {
      expect(stroke.length).toBeGreaterThanOrEqual(2);
      expect(stroke.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true);
    }
  });

  it('supports AI probability mask tracing and V-slot bottom seating', () => {
    const img = makeImage(100, 100, [140, 120, 100, 255]);
    const prob = new Uint8Array(100 * 100);
    for (let y = 18; y < 94; y++) {
      for (let x = 20; x < 80; x++) {
        if ((x - 50) ** 2 / 900 + (y - 56) ** 2 / 1444 <= 1) prob[y * 100 + x] = 240;
      }
    }
    const res = traceRgba(img, { source: 'ai', offsetMm: 0.5, seatBottom: true, physicalW: 50, physicalH: 50 }, { width: 100, height: 100, data: prob });
    expect(res.detectedSource).toBe('ai');
    expect(validOutline(res.outline)).toBe(true);
    expect(res.outline.filter((p) => p.y === 0).length).toBeGreaterThanOrEqual(2);
  });
});
