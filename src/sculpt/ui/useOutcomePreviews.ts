// Asynchronous dry-run outcome previews for the Make chooser (Fold it, Build from boards, Slice it).
// Keeps settling delay, key-based caching, kernel/outcome listeners, cancellation and stale-result guards.
import { useEffect, useState } from 'react';
import { onKernel } from '../kernel';
import { onOutcomes, outcomeUi, PLANNED_OUTCOMES, type OutcomeId } from '../outcomes';
import { dryMake, previewKey, type OutcomePreview } from '../../make/preview';
import type { Design } from '../../model/types';

const SETTLE_MS = 250;

export type PreviewEntry = {
  ready: boolean;
  /** undefined = still working, null = blocked / none, object = valid preview */
  preview: OutcomePreview | null | undefined;
};

export function useOutcomePreviews(d: Design): Record<OutcomeId, PreviewEntry> {
  const [got, setGot] = useState<Record<string, { key: string; p: OutcomePreview | null }>>({});
  const [kernelTick, bump] = useState(0);

  useEffect(() => onKernel(() => bump((n) => n + 1)), []);
  useEffect(() => onOutcomes(() => bump((n) => n + 1)), []);

  const keyOf = (id: OutcomeId) => {
    const o = outcomeUi(id);
    return o?.preview ? (o.previewKey?.(d) ?? id) : id === 'waffle' ? 'waffle' : previewKey(d, id as 'fold' | 'boards');
  };

  const dry = (id: OutcomeId) => {
    const o = outcomeUi(id);
    if (o?.preview) return o.preview(d);
    return id === 'waffle' ? Promise.resolve(null) : dryMake(d, id as 'fold' | 'boards');
  };

  const keys = Object.fromEntries(PLANNED_OUTCOMES.map((id) => [id, keyOf(id)]));
  const want = PLANNED_OUTCOMES.map((id) => keys[id]).join('#');

  useEffect(() => {
    if (!d.sculpt?.order.length) return;
    let live = true;
    const timer = setTimeout(() => {
      for (const id of PLANNED_OUTCOMES) {
        const k = keys[id];
        void dry(id).then((p) => {
          if (live) setGot((g) => ({ ...g, [id]: { key: k, p } }));
        });
      }
    }, SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // Depend only on serialized keys + kernel/outcome tick so selection or rename never reruns dry runs
  }, [want, kernelTick]);

  const out = {} as Record<OutcomeId, PreviewEntry>;
  for (const id of PLANNED_OUTCOMES) {
    const g = got[id];
    out[id] = {
      ready: !!outcomeUi(id)?.make,
      preview: g && g.key === keys[id] ? g.p : undefined,
    };
  }
  return out;
}
