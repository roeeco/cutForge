// PLYWOOD_ENGINE_PLAN.md G4: corner feet without tongues, and a window's pattern of small holes.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { frontWall, mainTray } from '../src/templates/structures/box';
import { trayRing } from '../src/model/cartons';
import { stacks, stackPolys } from '../src/model/stack';
import { recordOf } from '../src/templates/records';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const box = templateById('box')!;
const at = { ...defaults(box), width: 160, depth: 120, height: 60 };

describe('corner feet and a pattern window (G4)', () => {
  it('corner feet: two feet under every wall, no tongues, nothing stacks; with a lid on pins, clean', { timeout: 60_000 }, () => {
    const d = generate(box, PLY, { ...at, boxFeet: 'corner', lid: 'pins' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    for (const r of trayRing(d, d.trays[mainTray(d)!])) expect(stackPolys(d.panels[r.wall])).toHaveLength(2);
    expect(stacks(d)).toBe(false);
    expect(recordOf(d).stack).toBeUndefined();
    const f = box.params.find((x) => x.key === 'boxFeet')!;
    expect(f.allowed!('corner', { ...at, stack: 'feet' }, PLY)).toBe(false);
    expect(f.allowed!('corner', at, MATERIALS.find((m) => m.kind === 'card')!)).toBe(false);
  });

  it('a pattern: one array of small holes in the front wall, clean; not on card', { timeout: 60_000 }, () => {
    const d = generate(box, PLY, { ...at, window: 'pattern' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    const fw = d.panels[frontWall(d, mainTray(d)!)!];
    const holes = fw.details.filter((x) => x.op === 'cut');
    expect(holes).toHaveLength(1);
    expect(holes[0].shape).toBe('circle');
    expect(holes[0].array!.nx).toBeGreaterThanOrEqual(2);
    expect(holes[0].array!.ny).toBeGreaterThanOrEqual(2);
    const w = box.params.find((x) => x.key === 'window')!;
    expect(w.allowed!('pattern', at, MATERIALS.find((m) => m.kind === 'card')!)).toBe(false);
  });
});
