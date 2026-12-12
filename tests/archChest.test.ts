// PLYWOOD_ENGINE_PLAN.md 6d: the arched chest, a crown of living hinge over two ends on a pin-hinged lid.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { recordOf } from '../src/templates/records';
import { allBands } from '../src/model/bands';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const chest = templateById('chest')!;

describe('the arched chest (6d)', () => {
  it('the polygon crown is as today; the arch builds clean, tabbed into its ends and the lid', { timeout: 120_000 }, () => {
    const poly = generate(chest, PLY, defaults(chest));
    expect(allBands(poly)).toHaveLength(0);
    expect(recordOf(poly).arch).toBeUndefined();
    const d = generate(chest, PLY, { ...defaults(chest), crown: 'arch' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    expect(allBands(d)).toHaveLength(2);
    for (const id of ['t:end-1', 't:end-2', 't:arch-1', 't:arch-2', 't:arch-3']) expect(d.panels[id]).toBeTruthy();
    const cs = Object.values(d.connections);
    // both legs stand in the lid, every strip board is held by both ends
    for (const leg of ['t:arch-1', 't:arch-3']) expect(cs.some((c) => c.kind === 'tabslot' && [c.a.panelId, c.b.panelId].includes(leg) && [c.a.panelId, c.b.panelId].includes('t:lid'))).toBe(true);
    for (const e of ['t:end-1', 't:end-2']) expect(cs.filter((c) => c.kind === 'tabslot' && (c.a.panelId === e || c.b.panelId === e) && /arch/.test(c.a.panelId + c.b.panelId))).toHaveLength(3);
    expect(recordOf(d)).toMatchObject({ pins: true, crown: true, arch: true });
    expect(chest.params.find((x) => x.key === 'slats')!.when!({ ...defaults(chest), crown: 'arch' }, PLY)).toBe(false);
  });

  it('a lid too shallow for an arch this plywood bends round refuses it', { timeout: 120_000 }, () => {
    // (on 3 mm plywood the arch fits the smallest chest; 6 mm bends only round a larger radius)
    const PLY6 = { ...PLY, thickness: 6 };
    expect(chest.params.find((x) => x.key === 'crown')!.allowed!('arch', { ...defaults(chest), width: 300, depth: 70 }, PLY6)).toBe(false);
  });
});
