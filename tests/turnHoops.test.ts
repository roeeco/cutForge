// The turn gizmo's hoops (Build from shapes): each goes round the shape as seen along its own axis, their arrows keep
// apart on screen, and a hoop is not grabbed through the shape.
import { describe, expect, it } from 'vitest';
import { behindShape, hoopRadii, spreadArrows, type AxisId } from '../src/sculpt/ui/RotateGizmo3D';

describe('the turn hoops', () => {
  it('go round the shape, each as tight as its own direction allows', () => {
    const reach = { x: 55, y: 13, z: 17 };
    const r = hoopRadii(reach, 0.2);
    expect(r.x).toBeGreaterThan(Math.hypot(13, 17));
    expect(r.y).toBeGreaterThan(Math.hypot(55, 17));
    expect(r.z).toBeGreaterThan(Math.hypot(55, 13));
    // round a long bar the hoop about its length is a small one
    expect(r.x).toBeLessThan(r.y / 2);
    // and round a tiny shape they stay large enough to take hold of
    expect(Math.min(...Object.values(hoopRadii({ x: 1, y: 1, z: 1 }, 0.2)))).toBeGreaterThanOrEqual(34 * 0.2);
  });

  it('keep their arrows apart on screen', () => {
    // seen so that all three come nearest the viewer at one place
    const at = (_: AxisId, a: number) => ({ x: 150 * Math.cos(a), y: 150 * Math.sin(a) });
    const out = spreadArrows({ x: 0, y: 0, z: 0 }, at);
    const p = (['x', 'y', 'z'] as AxisId[]).map((k) => at(k, out[k]));
    for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) expect(Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y)).toBeGreaterThanOrEqual(50);
    // apart already: left where they are
    expect(spreadArrows({ x: 0, y: 2, z: 4 }, at)).toEqual({ x: 0, y: 2, z: 4 });
  });

  it('are taken hold of in front of the shape, not through it', () => {
    const frame = { axX: [1, 0, 0], axY: [0, 1, 0], axZ: [0, 0, 1] } as Parameters<typeof behindShape>[4];
    const reach = { x: 30, y: 30, z: 30 };
    expect(behindShape([0, 0, 200], [0, 0, -1], 155, [0, 0, 0], frame, reach)).toBe(false);
    expect(behindShape([0, 0, 200], [0, 0, -1], 245, [0, 0, 0], frame, reach)).toBe(true);
    expect(behindShape([40, 0, 200], [0, 0, -1], 245, [0, 0, 0], frame, reach)).toBe(false);
  });
});
