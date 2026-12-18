// Unified Geometry Worker (Phase D): runs heavy manifold-3d booleans, face graphs,
// and waffle slicing off the UI thread.
import { deriveWaffle } from '../waffle/derive';
import { buildSolid } from '../sculpt/build';
import { kernel } from '../sculpt/kernel';
import { shapePolyhedron } from '../sculpt/polyhedron';
import { computeSculptStats } from '../sculpt/stats';
import type { GeoWorkerReq, GeoWorkerRes } from './geoWorkerTypes';

self.onmessage = async (ev: MessageEvent<GeoWorkerReq>) => {
  const req = ev.data;
  try {
    const k = await kernel();
    let result: unknown;
    if (req.op === 'stagePoly') {
      result = shapePolyhedron(k, req.sculpt, req.facets, req.byShape);
    } else if (req.op === 'waffle') {
      result = deriveWaffle(k, req.design);
    } else if (req.op === 'solidStats') {
      result = computeSculptStats(k, req.design, req.selectedIds);
    } else if (req.op === 'solidBox') {
      const m = buildSolid(k, req.sculpt);
      if (m.isEmpty()) result = null;
      else {
        const bb = m.boundingBox();
        result = { min: [...bb.min], max: [...bb.max] };
      }
    }
    const res: GeoWorkerRes = { seq: req.seq, ok: true, result };
    (self as unknown as Worker).postMessage(res);
  } catch (err) {
    const res: GeoWorkerRes = {
      seq: req.seq,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    (self as unknown as Worker).postMessage(res);
  }
};
