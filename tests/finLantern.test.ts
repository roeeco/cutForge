// PLYWOOD_ENGINE_PLAN.md 7c: the fin lantern, fins crossing two rings in slots at their own angle (7a, crossAny).
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { plyCardOf, recognise } from '../src/templates/catalogue';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const kinds = (d: ReturnType<typeof generate>) => Object.values(d.connections).map((c) => c.kind);

describe('the fin lantern (7c)', () => {
  for (const twist of [0, 15, 30]) {
    it(`twist ${twist}: two rings and eight fins, each fin slotted into both rings, built clean`, { timeout: 60_000 }, () => {
      const t = templateById('finLantern')!;
      const d = generate(t, PLY, { ...defaults(t), twist });
      expect(d.order).toHaveLength(10);
      expect(kinds(d).filter((k) => k === 'halflap')).toHaveLength(16);
      expect(validate(d).map((i) => i.key)).toEqual([]);
      expect(recognise(d)?.v.id).toBe('finLantern');
    });
  }

  it('is a desk card on plywood only, and refuses fins that would not fit round the hole', () => {
    const t = templateById('finLantern')!;
    expect(plyCardOf('finLantern')?.group).toBe('desk');
    expect(t.canMake!(MATERIALS.find((m) => m.kind === 'card')!)).toBeFalsy();
    expect(t.accepts!(PLY, { ...defaults(t), diameter: 90, twist: 30 })).toBe('sen.why.lanternFins');
    expect(t.accepts!(PLY, defaults(t))).toBeNull();
  });
});
