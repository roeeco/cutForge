// PLYWOOD_ENGINE_PLAN.md G2: slotted corners on the box, the walls running past each other and crossing in half-laps.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { mainTray, slotCornerReach } from '../src/templates/structures/box';
import { trayRing } from '../src/model/cartons';
import { pinLids } from '../src/model/pinHinge';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const box = templateById('box')!;
const at = { ...defaults(box), width: 160, depth: 120, height: 60 };
const kinds = (d: ReturnType<typeof generate>) => Object.values(d.connections).map((c) => c.kind);

describe('slotted corners (G2)', () => {
  it('fingers are as today; slotted: four half-laps in place of the corner joints, the walls reaching past, clean', { timeout: 60_000 }, () => {
    const fingers = generate(box, PLY, at);
    expect(fingers.trays[mainTray(fingers)!].slotCorners).toBeUndefined();
    const d = generate(box, PLY, { ...at, wallJoin: 'slotted' });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    expect(kinds(d).filter((k) => k === 'halflap')).toHaveLength(4);
    expect(kinds(d).filter((k) => k === 'finger')).toHaveLength(4);
    const ring = trayRing(d, d.trays[mainTray(d)!]);
    for (const r of ring) expect(d.panels[r.wall].ext).toMatchObject({ s: slotCornerReach(3), e: slotCornerReach(3), slot: true });
    // the front and the back slotted from their tops, the sides from their bottoms
    const fb = ring.filter((r) => r.edge === 'e0' || r.edge === 'e2').map((r) => r.wall);
    for (const c of Object.values(d.connections)) if (c.kind === 'halflap') expect(fb).toContain(c.a.panelId);
  });

  it('keeps a lid on pins, a window and spaces; refuses a cap, stacking tongues and card', { timeout: 120_000 }, () => {
    const d = generate(box, PLY, { ...at, wallJoin: 'slotted', lid: 'pins', window: 'circle', spacesBy: 'count', nx: 2, ny: 1 });
    expect(validate(d).map((i) => i.key)).toEqual([]);
    expect(pinLids(d)).toHaveLength(1);
    const w = box.params.find((x) => x.key === 'wallJoin')!;
    expect(w.allowed!('slotted', at, PLY)).toBe(true);
    expect(w.allowed!('slotted', { ...at, lid: 'liftoff' }, PLY)).toBe(false);
    expect(w.allowed!('slotted', { ...at, stack: 'feet' }, PLY)).toBe(false);
    expect(w.why!('slotted', { ...at, lid: 'liftoff' }, PLY)).toBe('sen.why.slotJoinWith');
    expect(w.when!(at, MATERIALS.find((m) => m.kind === 'card')!)).toBe(false);
  });
});
