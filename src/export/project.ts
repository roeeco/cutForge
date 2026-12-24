import type { Design } from '../model/types';
import { productionBatches } from './batch';
import type { KerfMode } from './prepare';
import { cutDesign } from '../templates/optimise';

export function projectBatches(designs: Design[], kerfMode: KerfMode = 'nominal') {
  return productionBatches(designs.map((d) => ({ design: cutDesign(d), label: d.name || d.id, id: d.id })), kerfMode)
    .map((group) => ({ ...group, designs: group.items.map((item) => item.design) }));
}
