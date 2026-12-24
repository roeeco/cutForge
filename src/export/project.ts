import type { Design } from '../model/types';
import { productionBatches, type BatchItem } from './batch';
import type { KerfMode } from './prepare';
import { cutDesign, plainDesign } from '../templates/optimise';

const sheets = (bs: ReturnType<typeof productionBatches>) => bs.reduce((n, b) => n + ('error' in b.result ? 0 : b.result.sheets.length), 0);

/**
 * Several designs on shared sheets, each cut by the dieline chosen for it. What *Stronger* adds never costs the others a
 * sheet: where it would, the same dielines are cut without it (`plain`).
 */
export function sharedBatches(items: BatchItem[], mode: KerfMode = 'nominal') {
  const as = (cut: (d: Design) => Design) => productionBatches(items.map((x) => ({ ...x, design: cut(x.design) })), mode);
  const all = as(cutDesign);
  if (!items.some((x) => x.design.dieline?.use === 'optimised' && x.design.dieline.strong?.length)) return { batches: all, plain: false };
  const less = as((d) => cutDesign(plainDesign(d)));
  return sheets(less) < sheets(all) ? { batches: less, plain: true } : { batches: all, plain: false };
}

export function projectBatches(designs: Design[], kerfMode: KerfMode = 'nominal') {
  const { batches, plain } = sharedBatches(designs.map((d) => ({ design: d, label: d.name || d.id, id: d.id })), kerfMode);
  return batches.map((group) => ({ ...group, plain, designs: group.items.map((item) => item.design) }));
}
