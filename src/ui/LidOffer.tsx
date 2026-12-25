// A lift-off lid made a hinged one (OPTIMISE_PLAN.md §7): it changes the box, so *Optimise* never does it. It is offered
// as an ordinary edit of the design, with what it would save, and undone like any other.
import { useEffect, useState } from 'react';
import type { Design } from '../model/types';
import { boxLid, lidParts, setBoxLid } from '../easy/lid';
import { autoConnect, solve } from '../model/ops';
import { validate } from '../model/validate';
import { NOTE_KEYS } from '../easy/notes';
import { matOf } from '../model/materials';
import { dielinesFor } from '../templates/optimise';
import { measure, type Measure } from '../templates/dielines';
import { useStore, useT } from '../store/store';
import { dielineSum } from './Optimise';

export type HingedLid = { tray: string; cut: Design };

/** The box whose loose lid could be hinged so that the best dieline takes fewer parts or flaps, with nothing lost. */
export function hingedLid(d: Design, than: Pick<Measure, 'pieces' | 'glue'>): HingedLid | null {
  const issues = (x: Design) => validate(x).filter((i) => !NOTE_KEYS.has(i.key)).length;
  for (const t of Object.values(d.trays)) {
    if (!d.panels[t.baseId] || matOf(d, t.baseId).kind === 'plywood') continue;
    const lid = boxLid(d, t.id);
    if (lid.kind !== 'liftoff') continue;
    // shapes move to the new lid; what else is on the old one would be lost
    if (lidParts(d, lid).some((id) => { const p = d.panels[id]; return p.prints?.length || p.lines?.length || (id !== lid.top && p.details.length); })) continue;
    const x: Design = structuredClone(d);
    delete x.dieline;
    const r = setBoxLid(x, t.id, 'hinged');
    solve(x);
    autoConnect(x);
    if (!r.ok || r.dropped || issues(x) > issues(d)) continue;
    const best = dielinesFor(x)[0], cut = best?.design ?? x, m = best?.next ?? measure(x);
    if (m.pieces <= than.pieces && m.glue <= than.glue && (m.pieces < than.pieces || m.glue < than.glue)) return { tray: t.id, cut };
  }
  return null;
}

/** `than`: what the dieline offered now takes (null: the design's own). */
export function LidOffer({ d, than }: { d: Design; than: Measure | null }) {
  const t = useT();
  const [offer, setOffer] = useState<HingedLid | null>(null);
  useEffect(() => {
    setOffer(null);
    const h = setTimeout(() => setOffer(hingedLid(d, than ?? measure(d))), 80);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, than?.pieces, than?.glue]);
  if (!offer) return null;
  return (
    <div className="opt-offer" data-testid="lid-offer">
      <p>{t('opt.lid', { sum: dielineSum(t, offer.cut) })}</p>
      <button type="button" onClick={() => useStore.getState().apply((x) => void setBoxLid(x, offer.tray, 'hinged'))} data-testid="lid-offer-go">
        {t('opt.lid.go')}
      </button>
    </div>
  );
}
