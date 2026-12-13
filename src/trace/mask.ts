import type { MaskSource, ProbMask, RgbaImage } from './types';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function downsampleRgba(img: RgbaImage, maxDim = 320): RgbaImage {
  const longest = Math.max(img.width, img.height);
  if (longest <= maxDim) return img;
  const scale = maxDim / longest;
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8ClampedArray(width * height * 4);
  const rx = img.width / width;
  const ry = img.height / height;
  for (let y = 0; y < height; y++) {
    const sy0 = Math.floor(y * ry);
    const sy1 = Math.min(img.height, Math.max(sy0 + 1, Math.ceil((y + 1) * ry)));
    for (let x = 0; x < width; x++) {
      const sx0 = Math.floor(x * rx);
      const sx1 = Math.min(img.width, Math.max(sx0 + 1, Math.ceil((x + 1) * rx)));
      let r = 0, g = 0, b = 0, a = 0, count = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        const row = sy * img.width;
        for (let sx = sx0; sx < sx1; sx++) {
          const idx = (row + sx) * 4;
          r += img.data[idx];
          g += img.data[idx + 1];
          b += img.data[idx + 2];
          a += img.data[idx + 3];
          count++;
        }
      }
      const dst = (y * width + x) * 4;
      out[dst] = Math.round(r / count);
      out[dst + 1] = Math.round(g / count);
      out[dst + 2] = Math.round(b / count);
      out[dst + 3] = Math.round(a / count);
    }
  }
  return { width, height, data: out };
}

type Lab = [number, number, number];

function toLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function fLab(t: number): number {
  return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
}

export function rgbToLab(r: number, g: number, b: number): Lab {
  const rl = toLinear(r), gl = toLinear(g), bl = toLinear(b);
  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
  const y = 0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl;
  const z = (0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl) / 1.08883;
  const fx = fLab(x), fy = fLab(y), fz = fLab(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const deltaE = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export type ImageAnalysis = {
  hasAlpha: boolean;
  hasCleanBg: boolean;
  borderLab: Lab;
  borderLum: number;
};

export function analyzeImage(img: RgbaImage): ImageAnalysis {
  const { width, height, data } = img;
  const total = width * height;
  let transparent = 0, opaque = 0;
  for (let i = 0; i < total; i++) {
    const a = data[i * 4 + 3];
    if (a < 200) transparent++;
    else opaque++;
  }
  const hasAlpha = total > 0 && transparent / total >= 0.02 && opaque / total >= 0.02;

  const borderLabs: Lab[] = [];
  const borderLums: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x > 1 && x < width - 2 && y > 1 && y < height - 2) continue;
      const idx = (y * width + x) * 4;
      if (data[idx + 3] < 128) continue;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      borderLabs.push(rgbToLab(r, g, b));
      borderLums.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
    }
  }

  if (!borderLabs.length) {
    return { hasAlpha, hasCleanBg: false, borderLab: [100, 0, 0], borderLum: 255 };
  }

  const median = (arr: number[]) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const borderLab: Lab = [
    median(borderLabs.map((l) => l[0])),
    median(borderLabs.map((l) => l[1])),
    median(borderLabs.map((l) => l[2])),
  ];
  const borderLum = median(borderLums);
  const cleanCount = borderLabs.filter((l) => deltaE(l, borderLab) < 18).length;
  const borderUniformity = cleanCount / borderLabs.length;
  const hasCleanBg = !hasAlpha && borderUniformity >= 0.65;

  return { hasAlpha, hasCleanBg, borderLab, borderLum };
}

export function maskFromAlpha(img: RgbaImage, threshold = 0.5): Uint8Array {
  const { width, height, data } = img;
  const out = new Uint8Array(width * height);
  const cutoff = Math.round((1 - clamp(threshold, 0.05, 0.95)) * 240);
  for (let i = 0; i < out.length; i++) {
    out[i] = data[i * 4 + 3] >= cutoff ? 1 : 0;
  }
  return out;
}

export function maskFromBorderFloodFill(img: RgbaImage, borderLab: Lab, threshold = 0.5): Uint8Array {
  const { width, height, data } = img;
  const n = width * height;
  const maxDeltaE = 8 + clamp(threshold, 0, 1) * 56;
  const stepDeltaE = maxDeltaE * 0.75;
  const labs = new Float32Array(n * 3);
  const alphaOk = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const idx = i * 4;
    alphaOk[i] = data[idx + 3] >= 128 ? 1 : 0;
    const lab = rgbToLab(data[idx], data[idx + 1], data[idx + 2]);
    labs[i * 3] = lab[0];
    labs[i * 3 + 1] = lab[1];
    labs[i * 3 + 2] = lab[2];
  }
  const distLab = (i: number, ref: Lab) => Math.hypot(labs[i * 3] - ref[0], labs[i * 3 + 1] - ref[1], labs[i * 3 + 2] - ref[2]);
  const distPair = (i: number, j: number) => Math.hypot(
    labs[i * 3] - labs[j * 3],
    labs[i * 3 + 1] - labs[j * 3 + 1],
    labs[i * 3 + 2] - labs[j * 3 + 2],
  );

  const bg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  const seed = (idx: number) => {
    if (bg[idx]) return;
    if (!alphaOk[idx] || distLab(idx, borderLab) <= maxDeltaE) {
      bg[idx] = 1;
      queue[tail++] = idx;
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % width;
    const y = (cur - x) / width;
    const check = (nb: number) => {
      if (bg[nb]) return;
      if (!alphaOk[nb] || (distLab(nb, borderLab) <= maxDeltaE && (!alphaOk[cur] || distPair(nb, cur) <= stepDeltaE))) {
        bg[nb] = 1;
        queue[tail++] = nb;
      }
    };
    if (x > 0) check(cur - 1);
    if (x + 1 < width) check(cur + 1);
    if (y > 0) check(cur - width);
    if (y + 1 < height) check(cur + width);
  }

  const subject = new Uint8Array(n);
  for (let i = 0; i < n; i++) subject[i] = bg[i] ? 0 : 1;
  return subject;
}

export function maskFromThreshold(img: RgbaImage, borderLum: number, threshold = 0.5): Uint8Array {
  const { width, height, data } = img;
  const n = width * height;
  const lums = new Uint8Array(n);
  const hist = new Int32Array(256);
  let opaqueCount = 0;
  for (let i = 0; i < n; i++) {
    const idx = i * 4;
    if (data[idx + 3] < 64) continue;
    const lum = Math.round(0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2]);
    lums[i] = lum;
    hist[lum]++;
    opaqueCount++;
  }
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, maxVar = -1, sumT = 0, countT = 0;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = opaqueCount - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > maxVar + 1e-6) {
      maxVar = between;
      sumT = t;
      countT = 1;
    } else if (Math.abs(between - maxVar) <= 1e-6) {
      sumT += t;
      countT++;
    }
  }
  const otsuT = countT ? sumT / countT : 128;
  const cutoff = clamp(otsuT + (threshold - 0.5) * 180, 15, 240);
  const darkOnLight = borderLum >= 128;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] < 64) continue;
    out[i] = (darkOnLight ? lums[i] < cutoff : lums[i] > cutoff) ? 1 : 0;
  }
  return out;
}

export function buildLineArtMask(img: RgbaImage, threshold: number, subjectMask: Uint8Array): Uint8Array {
  const { width, height, data } = img;
  const n = width * height;
  const out = new Uint8Array(n);
  let subjectCount = 0;
  let darkCount = 0;
  for (let i = 0; i < n; i++) {
    if (!subjectMask[i] || data[i * 4 + 3] < 128) continue;
    subjectCount++;
    const idx = i * 4;
    const lum = 0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2];
    if (lum < 140) darkCount++;
  }
  if (!subjectCount) return out;
  if (darkCount / subjectCount >= 0.75) {
    out.set(subjectMask);
    return out;
  }
  const cutoff = clamp(128 + (threshold - 0.5) * 140, 25, 220);
  for (let i = 0; i < n; i++) {
    if (!subjectMask[i] || data[i * 4 + 3] < 128) continue;
    const idx = i * 4;
    const lum = 0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2];
    if (lum < cutoff) out[i] = 1;
  }
  return out;
}

function resampleProbMask(prob: ProbMask, width: number, height: number): Uint8Array {
  if (prob.width === width && prob.height === height) return prob.data;
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(prob.height - 1, (y + 0.5) * prob.height / height - 0.5);
    const y0 = Math.max(0, Math.floor(sy)), y1 = Math.min(prob.height - 1, y0 + 1);
    const fy = Math.max(0, sy - y0);
    for (let x = 0; x < width; x++) {
      const sx = Math.min(prob.width - 1, (x + 0.5) * prob.width / width - 0.5);
      const x0 = Math.max(0, Math.floor(sx)), x1 = Math.min(prob.width - 1, x0 + 1);
      const fx = Math.max(0, sx - x0);
      const v00 = prob.data[y0 * prob.width + x0];
      const v10 = prob.data[y0 * prob.width + x1];
      const v01 = prob.data[y1 * prob.width + x0];
      const v11 = prob.data[y1 * prob.width + x1];
      const v = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
      out[y * width + x] = Math.round(v);
    }
  }
  return out;
}

export function buildMask(raw: RgbaImage, source: MaskSource = 'auto', threshold = 0.5, aiProbMask?: ProbMask) {
  const img = downsampleRgba(raw, 320);
  const analysis = analyzeImage(img);
  const hasCleanSubject = analysis.hasAlpha || analysis.hasCleanBg;

  if (source === 'ai' && aiProbMask) {
    const prob = resampleProbMask(aiProbMask, img.width, img.height);
    const cutoff = Math.round((1 - clamp(threshold, 0.05, 0.95)) * 255);
    const mask = new Uint8Array(img.width * img.height);
    for (let i = 0; i < mask.length; i++) mask[i] = prob[i] >= cutoff ? 1 : 0;
    return { width: img.width, height: img.height, img, mask, detectedSource: 'ai' as const, hasCleanSubject };
  }

  const resolved: 'alpha' | 'bg' | 'threshold' = source === 'auto'
    ? (analysis.hasAlpha ? 'alpha' : analysis.hasCleanBg ? 'bg' : 'threshold')
    : source === 'ai'
      ? (analysis.hasAlpha ? 'alpha' : analysis.hasCleanBg ? 'bg' : 'threshold')
      : source;

  const mask = resolved === 'alpha'
    ? maskFromAlpha(img, threshold)
    : resolved === 'bg'
      ? maskFromBorderFloodFill(img, analysis.borderLab, threshold)
      : maskFromThreshold(img, analysis.borderLum, threshold);

  return { width: img.width, height: img.height, img, mask, detectedSource: resolved, hasCleanSubject };
}
