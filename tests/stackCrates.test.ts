// PLYWOOD_ENGINE_PLAN.md G5 (Stackable Boxes): the stacking bin's front (the leaning board as before, a wall with a hand
// slot, scooped down, or slatted) and rounded-step feet on the bin and the sieve stack. Off by default: as before.
import { describe, expect, it } from 'vitest';
import { materialById } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { stackFor, stackMinWidth, stackPitch, stackPolys } from '../src/model/stack';
import { polygonArea as polyArea } from '../src/geom/vec';

const PLY = materialById('ply-3')!;
const bin = templateById('stackBin')!;
const sieve = templateById('sieveStack')!;
const build = (t = bin, over: Record<string, string | number> = {}) => generate(t, PLY, { ...defaults(t), ...over });

describe('rounded steps (G5)', () => {
  it('feet and tongue: counter-clockwise, the tongue clear of the feet of the box above by the play', () => {
    const s = { ...stackFor(PLY), shape: 'steps' as const };
    const W = 120, H = 60;
    const [left, right, tongue] = stackPolys({ w: W, h: H, stack: s });
    for (const q of [left, right, tongue]) expect(polyArea(q)).toBeGreaterThan(0);
    // every tongue point at least `play` from the foot above's quarter round (centre (b, H + h), radius h)
    const b = s.inset + s.w;
    for (const q of tongue) {
      if (q.x > W / 2) continue;
      const d = Math.hypot(q.x - b, q.y - (H + s.h));
      if (q.x > b && q.y > H) expect(d).toBeGreaterThan(s.h + s.play - 1e-6);
    }
    expect(stackMinWidth(s)).toBeGreaterThan(0);
  });

  it('the bin and the sieve stack on rounded steps: clean, stacking at the same pitch', { timeout: 60_000 }, () => {
    for (const t of [bin, sieve]) {
      const was = build(t), d = build(t, { feet: 'steps' });
      expect(validate(d)).toEqual([]);
      expect(stackPitch(d)).toBeCloseTo(stackPitch(was)!, 6);
      expect(Object.values(d.panels).filter((P) => P.stack?.shape === 'steps').length).toBe(t === bin ? 3 : 4);
    }
  });
});

describe('the stacking bin\'s front (G5)', () => {
  it('as before by default: no front wall, a board leaning out', () => {
    const d = build();
    expect(d.order.length).toBe(5);
  });
  for (const how of ['slot', 'scoop', 'slats']) {
    it(`${how}: a front wall instead of the leaning board, clean`, { timeout: 60_000 }, () => {
      const d = build(bin, { binWall: how });
      expect(validate(d)).toEqual([]);
      expect(d.order.length).toBe(5);
      const front = d.order.map((id) => d.panels[id]).find((P) => P.sketch.kind === 'wall' && (P.details.length || (P.sketch.inserts?.length ?? 0)));
      expect(front).toBeTruthy();
      if (how === 'scoop') expect(front!.stack?.tongue).toBe(false);
    });
  }
});
