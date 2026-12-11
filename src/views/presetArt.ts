import { useEffect, useState } from 'react';
import { PRESET_ASSETS } from './presetManifest';

export type CutPlanData = {
  vb: string;
  f: string;
  co: string;
  ci: string;
  s: string;
  e: string;
};

type PlanMap = Record<string, CutPlanData>;

const planCache = new Map<string, PlanMap>();
const inflight = new Map<string, Promise<PlanMap>>();

/** Returns the static WebP/SVG URL for a preset key in a material, or null if not yet swapped. */
export function presetAssetUrl(matId: string, key: string): string | null {
  const rel = PRESET_ASSETS[`${matId}:${key}`];
  return rel ? `${import.meta.env.BASE_URL}${rel}` : null;
}

function loadCutPlans(matId: string): Promise<PlanMap> {
  if (planCache.has(matId)) return Promise.resolve(planCache.get(matId)!);
  if (inflight.has(matId)) return inflight.get(matId)!;
  const p = fetch(`${import.meta.env.BASE_URL}presets/cutplans-${matId}.json`)
    .then((r) => (r.ok ? (r.json() as Promise<PlanMap>) : {}))
    .catch(() => ({}))
    .then((data) => {
      planCache.set(matId, data);
      inflight.delete(matId);
      return data;
    });
  inflight.set(matId, p);
  return p;
}

const canHover = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover)').matches;

/** Lazily loads the pre-baked all-green cut plan for hover-capable viewports. */
export function useCutPlan(matId: string | undefined, key: string | null | undefined): CutPlanData | null {
  const [plan, setPlan] = useState<CutPlanData | null>(() => (matId && key ? planCache.get(matId)?.[key] ?? null : null));
  useEffect(() => {
    if (!matId || !key || !canHover()) {
      setPlan(null);
      return;
    }
    const cached = planCache.get(matId);
    if (cached) {
      setPlan(cached[key] ?? null);
      return;
    }
    let live = true;
    void loadCutPlans(matId).then((m) => {
      if (live) setPlan(m[key] ?? null);
    });
    return () => {
      live = false;
    };
  }, [matId, key]);
  return plan;
}
