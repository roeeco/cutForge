import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

const CACHE_NAME = 'cutforge-models-v1';
const MODEL_SIZE = 320;
const MODEL_URLS = [
  '/models/u2netp.onnx',
  'https://huggingface.co/edgetools/u2netp/resolve/main/u2netp.onnx',
];

let sessionPromise: Promise<ort.InferenceSession> | undefined;

async function fetchModelBytes(): Promise<ArrayBuffer> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME);
      for (const url of MODEL_URLS) {
        const hit = await cache.match(url);
        if (hit) {
          const buf = await hit.arrayBuffer();
          if (buf.byteLength > 100_000) return buf;
        }
      }
    } catch {
      // Cache API unavailable; fall through to network fetch.
    }
  }

  for (const url of MODEL_URLS) {
    try {
      const res = await fetch(url);
      const ct = res.headers.get('content-type') ?? '';
      if (!res.ok || ct.includes('text/html')) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 100_000) continue;
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(url, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } }));
        } catch {
          // Ignore cache write errors (e.g. quota exceeded).
        }
      }
      return buf;
    } catch {
      // Try next URL.
    }
  }
  throw new Error('Could not load u2netp segmentation model.');
}

async function getSession(): Promise<ort.InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href };
      const bytes = await fetchModelBytes();
      return ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    })().catch((err) => {
      sessionPromise = undefined;
      throw err;
    });
  }
  return sessionPromise;
}

function preprocess(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  const plane = MODEL_SIZE * MODEL_SIZE;
  const tensor = new Float32Array(3 * plane);
  for (let y = 0; y < MODEL_SIZE; y++) {
    const sy = Math.min(h - 1, Math.floor((y + 0.5) * h / MODEL_SIZE));
    for (let x = 0; x < MODEL_SIZE; x++) {
      const sx = Math.min(w - 1, Math.floor((x + 0.5) * w / MODEL_SIZE));
      const idx = (sy * w + sx) * 4;
      const alpha = rgba[idx + 3] / 255;
      // Composite onto neutral mid-white before normalizing if semi-transparent
      const r = (rgba[idx] * alpha + 255 * (1 - alpha)) / 255;
      const g = (rgba[idx + 1] * alpha + 255 * (1 - alpha)) / 255;
      const b = (rgba[idx + 2] * alpha + 255 * (1 - alpha)) / 255;
      const dst = y * MODEL_SIZE + x;
      tensor[dst] = (r - mean[0]) / std[0];
      tensor[plane + dst] = (g - mean[1]) / std[1];
      tensor[2 * plane + dst] = (b - mean[2]) / std[2];
    }
  }
  return tensor;
}

type WorkerReq = { id: number; width: number; height: number; data: Uint8ClampedArray };

self.onmessage = async (e: MessageEvent<WorkerReq>) => {
  const { id, width, height, data } = e.data;
  try {
    self.postMessage({ id, type: 'status', status: 'loading-model' });
    const session = await getSession();
    self.postMessage({ id, type: 'status', status: 'segmenting' });
    const input = new ort.Tensor('float32', preprocess(data, width, height), [1, 3, MODEL_SIZE, MODEL_SIZE]);
    const results = await session.run({ [session.inputNames[0]]: input });
    const out = results[session.outputNames[0]].data as Float32Array;
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < out.length; i++) {
      if (out[i] < min) min = out[i];
      if (out[i] > max) max = out[i];
    }
    const span = max - min > 1e-6 ? max - min : 1;
    const mask = new Uint8Array(MODEL_SIZE * MODEL_SIZE);
    for (let i = 0; i < mask.length; i++) {
      mask[i] = Math.max(0, Math.min(255, Math.round((out[i] - min) / span * 255)));
    }
    self.postMessage({ id, type: 'result', width: MODEL_SIZE, height: MODEL_SIZE, data: mask }, { transfer: [mask.buffer] });
  } catch (err) {
    self.postMessage({ id, type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
