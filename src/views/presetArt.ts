import { useEffect, useState, type RefObject } from 'react';
import { PRESET_ASSETS } from './presetManifest';
import { CUT_PLAN_FILES } from './cutPlanIndex';
import { plyCardOf, variantOfValue } from '../templates/catalogue';
import type { MaterialProfile } from '../model/types';
import type { Value } from '../sentence/resolve';

export type CutPlanData = {
  vb: string;
  f: string;
  co: string;
  ci: string;
  s: string;
  e: string;
};

/** Returns the static WebP/SVG URL for a preset key in a material, or null if not yet swapped. */
export function presetAssetUrl(matId: string, key: string): string | null {
  const rel = PRESET_ASSETS[`${matId}:${key}`];
  return rel ? `${import.meta.env.BASE_URL}${rel}` : null;
}

/**
 * The key of a first-word entry's picture and cut plan: its catalogue card's, or its own where plywood lists it on
 * another card (the crate, a kind of the open box in the catalogue, was shown with the open box's picture). Null for a
 * value on no card.
 */
export function entryArtKey(m: Pick<MaterialProfile, 'id' | 'kind'>, value: Value): string | null {
  const at = variantOfValue(value);
  if (!at) return null;
  const ply = m.kind === 'plywood' ? plyCardOf(at.v.id) : null;
  const own = `v:${at.v.id}`;
  return ply && ply.card.id !== at.card.id && PRESET_ASSETS[`${m.id}:${own}`] ? own : at.card.id;
}

/** Loaded plans by file (`<mat>/<hash>`); a file shared by a card and its variant is fetched once. */
const planCache = new Map<string, CutPlanData | null>();
const inflight = new Map<string, Promise<CutPlanData | null>>();

/** The plan's file for a preset key in a material, or undefined when it has none. */
function planFile(matId: string, key: string): string | undefined {
  const hash = CUT_PLAN_FILES[`${matId}:${key}`];
  return hash ? `${matId}/${hash}` : undefined;
}

function loadPlan(file: string): Promise<CutPlanData | null> {
  if (planCache.has(file)) return Promise.resolve(planCache.get(file)!);
  let p = inflight.get(file);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}presets/cutplans/${file}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<CutPlanData>) : null))
      .catch(() => null)
      .then((data) => {
        planCache.set(file, data);
        inflight.delete(file);
        return data;
      });
    inflight.set(file, p);
  }
  return p;
}

const canHover = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover)').matches;

/** Does a preset key have a pre-baked cut plan in a material? */
export const hasCutPlan = (matId: string | undefined, key: string | null | undefined): boolean => !!(matId && key && planFile(matId, key));

/**
 * The pre-baked all-green cut plan for hover-capable viewports. Each plan is its own small file, fetched
 * once the element `near` comes within a screen of view, so a long list never loads every plan at once.
 */
export function useCutPlan(matId: string | undefined, key: string | null | undefined, near: RefObject<Element | null>): CutPlanData | null {
  const file = matId && key ? planFile(matId, key) : undefined;
  const [plan, setPlan] = useState<CutPlanData | null>(() => (file ? planCache.get(file) ?? null : null));
  useEffect(() => {
    if (!file || !canHover()) {
      setPlan(null);
      return;
    }
    if (planCache.has(file)) {
      setPlan(planCache.get(file)!);
      return;
    }
    setPlan(null);
    let live = true;
    const load = () => void loadPlan(file).then((d) => live && setPlan(d));
    const el = near.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      load();
      return () => {
        live = false;
      };
    }
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          load();
        }
      },
      { rootMargin: '100% 0px' },
    );
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [file, near]);
  return plan;
}
