import type { Design } from '../model/types';
import { productionBatches } from './batch';
import type { KerfMode } from './prepare';

/** The leftovers a project's designs were to be cut from, each once. */
const chosen = (designs: Design[]) => [...new Map(designs.flatMap((d) => d.leftovers ?? []).map((l) => [l.id, l])).values()];

export function projectBatches(designs: Design[], kerfMode: KerfMode = 'nominal', cut = false) {
  return productionBatches(designs.map((d) => ({ design: d, label: d.name || d.id, id: d.id })), kerfMode, { cut, from: chosen(designs) })
    .map((group) => ({ ...group, designs: group.items.map((item) => item.design) }));
}
