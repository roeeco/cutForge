// The face view's onion skin (src/model/onion.ts): where the other boards meet a board, on its face.
import { describe, expect, it } from 'vitest';
import { defaults, generate, templateById } from '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { partRoles } from '../src/model/names';
import { onionSkin } from '../src/model/onion';
import type { Vec2 } from '../src/geom/types';

const M = (id: string) => MATERIALS.find((m) => m.id === id)!;
const box = () => {
  const def = templateById('box')!;
  return generate(def, M('ply-3'), { ...defaults(def), width: 160, depth: 110, height: 45, spacesBy: 'count', nx: 3, ny: 1 });
};
const ext = (pts: Vec2[]) => ({ x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) });

describe('onion skin', () => {
  it('a long wall shows the two dividers that meet it: strips one board thick, across its height', () => {
    const d = box();
    const roles = partRoles(d);
    const dividers = d.order.filter((id) => roles.get(id) === 'divider');
    expect(dividers).toHaveLength(2);
    // the long walls are the ones the dividers meet
    const walls = d.order.filter((id) => roles.get(id) === 'body' && onionSkin(d, id).some((o) => dividers.includes(o.id)));
    expect(walls.length).toBe(2);
    const w = d.panels[walls[0]];
    const strips = onionSkin(d, walls[0]).filter((o) => dividers.includes(o.id)).map((o) => ext(o.pts));
    expect(strips).toHaveLength(2);
    for (const s of strips) {
      const across = Math.min(s.x1 - s.x0, s.y1 - s.y0), along = Math.max(s.x1 - s.x0, s.y1 - s.y0);
      expect(across).toBeGreaterThan(2);
      expect(across).toBeLessThan(5);
      expect(along).toBeGreaterThan(30);
    }
    // inside the wall, apart from each other, roughly a third of the way along
    const mids = strips.map((s) => ((Math.abs(s.x1 - s.x0) < Math.abs(s.y1 - s.y0) ? (s.x0 + s.x1) / 2 / w.w : (s.y0 + s.y1) / 2 / w.h))).sort();
    expect(mids[0]).toBeGreaterThan(0.2);
    expect(mids[0]).toBeLessThan(0.45);
    expect(mids[1]).toBeGreaterThan(0.55);
    expect(mids[1]).toBeLessThan(0.8);
  });

  it('a divider shows the walls its ends go into, never a board only touching its edge or lying flat against it', () => {
    const d = box();
    const roles = partRoles(d);
    const div = d.order.find((id) => roles.get(id) === 'divider')!;
    const met = onionSkin(d, div).map((o) => roles.get(o.id));
    expect(met.filter((r) => r === 'body')).toHaveLength(2);
    // the base meets the divider's bottom edge, not its face
    expect(met).not.toContain('base');
    expect(met).not.toContain('divider');
    for (const o of onionSkin(d, div)) for (const p of o.pts) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(d.panels[div].w);
      expect(p.y).toBeLessThanOrEqual(d.panels[div].h);
    }
  });
});
