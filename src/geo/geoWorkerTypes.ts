// Request/Response protocol shared by geo.worker.ts and geoWorkerClient.ts (Phase D).
import type { Polyhedron } from '../model/polyhedron';
import type { Design, Sculpt, V3 } from '../model/types';
import type { SculptStats } from '../sculpt/stats';
import type { WaffleModel } from '../waffle/derive';

export type GeoWorkerReq =
  | { seq: number; op: 'stagePoly'; sculpt: Sculpt; facets?: number; byShape?: Record<string, number> }
  | { seq: number; op: 'waffle'; design: Design }
  | { seq: number; op: 'solidBox'; sculpt: Sculpt }
  | { seq: number; op: 'solidStats'; design: Design; selectedIds?: string[] };

export type GeoWorkerResultMap = {
  stagePoly: Polyhedron;
  waffle: WaffleModel;
  solidBox: { min: V3; max: V3 } | null;
  solidStats: SculptStats;
};

export type GeoWorkerRes =
  | { seq: number; ok: true; result: unknown }
  | { seq: number; ok: false; error: string };
