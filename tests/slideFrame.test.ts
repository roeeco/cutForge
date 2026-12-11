// PLYWOOD_ENGINE_PLAN.md G6 (Sliding Lid Box): a framed sliding lid, the walls stopping at the lid's groove and a frame
// with a window on them, the lid sliding on the lower strips under it. Off by default: the railed box as before.
import { describe, expect, it } from 'vitest';
import { materialById } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';

const PLY = materialById('ply-3')!;
const slide = templateById('slideBox')!;
const build = (over: Record<string, string | number> = {}) => generate(slide, PLY, { ...defaults(slide), ...over });
const named = (d: ReturnType<typeof build>, n: string) => d.order.filter((id) => id.includes(n));

describe('a framed sliding lid (G6)', () => {
  it('railed by default: four rails, no frame', () => {
    const d = build();
    expect(named(d, 'rail')).toHaveLength(4);
    expect(named(d, 'frame')).toHaveLength(0);
  });

  it('framed: two strips under the lid, a frame with a window over it, lower walls, clean', { timeout: 60_000 }, () => {
    const was = build(), d = build({ slideTop: 'frame' });
    expect(validate(d)).toEqual([]);
    expect(named(d, 'rail')).toHaveLength(2);
    const [frame] = named(d, 'frame');
    expect(d.panels[frame].details.filter((x) => x.op === 'cut')).toHaveLength(1);
    // the walls are lower by the upper rail and its web, the frame on them: the box no taller than before
    const top = (x: ReturnType<typeof build>) => Math.max(...x.order.map((id) => x.panels[id].frame.o[1] + (x.panels[id].sketch.kind === 'wall' ? x.panels[id].h : 0)));
    expect(top(d)).toBeLessThan(top(was) + 0.01);
    expect(Object.values(d.connections).filter((c) => c.a.panelId === frame || c.b.panelId === frame).map((c) => c.kind)).toEqual(['tabslot', 'tabslot', 'tabslot']);
    // the frame's joints to the walls: not glue
    expect(Object.values(d.connections).filter((c) => c.a.panelId === frame || c.b.panelId === frame).every((c) => c.kind !== 'glue')).toBe(true);
  });

  it('with spaces under it', { timeout: 60_000 }, () => {
    expect(validate(build({ slideTop: 'frame', parts: 3 }))).toEqual([]);
  });
});
