// PLYWOOD_ENGINE_PLAN.md 6c: padlock hasps through an integrated-hinge lid's top.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { validate } from '../src/model/validate';
import { chestFrame, chestHaspPlan } from '../src/model/chestHinge';
import { matDir } from '../src/model/frame';
import { v3add, v3dot, v3mul, v3sub } from '../src/geom/v3';
import { mainTray } from '../src/templates/structures/box';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const box = templateById('box')!;
const word = box.params.find((x) => x.key === 'chestHasp')!;

describe('hasps on a chest (6c)', () => {
  const at = { ...defaults(box), width: 160, depth: 110, height: 80, lid: 'chest' };

  it('none is as today; one or two stand on the base, up through the lid, a hole above it, clean', { timeout: 180_000 }, () => {
    const d0 = generate(box, PLY, at);
    expect(word.default).toBe(0);
    for (const n of [1, 2]) {
      const d = generate(box, PLY, { ...at, chestHasp: n });
      expect(validate(d).map((i) => i.key)).toEqual([]);
      const added = Object.keys(d.panels).filter((id) => !d0.panels[id]);
      expect(added).toHaveLength(n);
      const lid = Object.values(d.trays).find((x) => x.chest)!;
      expect(d.panels[lid.baseId].details.filter((x) => x.op === 'cut' && x.shape === 'rect')).toHaveLength(n);
      const base = Object.values(d.trays).find((x) => !x.lidOf)!.baseId;
      for (const id of added) {
        expect(d.panels[id].details.some((x) => x.op === 'cut')).toBe(true);
        expect(Object.values(d.connections).some((c) => [c.a.panelId, c.b.panelId].includes(id) && [c.a.panelId, c.b.panelId].includes(base))).toBe(true);
      }
      // each board's material behind the front wall, where the plan put it
      const F = chestFrame(d, mainTray(d)!)!, P = chestHaspPlan(generate(box, PLY, at), Object.values(generate(box, PLY, at).trays).find((x) => x.chest)!, n, 8)!;
      for (const id of added) {
        const B = d.panels[id], mid = v3add(B.frame.o, v3mul(matDir(B.frame), F.t / 2));
        expect(v3dot(v3sub(mid, F.o), F.fwd)).toBeCloseTo(P.a0 + F.t / 2, 3);
      }
      expect(word.allowed!(n, at, PLY)).toBe(true);
    }
    expect(word.when!({ ...at, lid: 'pins' }, PLY)).toBe(false);
  });

  it('the lid turning open clears the boards: its slot and its front wall move back less than the gap', { timeout: 120_000 }, () => {
    const d = generate(box, PLY, at);
    const lid = Object.values(d.trays).find((x) => x.chest)!;
    const P = chestHaspPlan(d, lid, 1, 8)!;
    expect(P).toBeTruthy();
    const front = P.a0 + P.F.t, aIn = P.F.band(P.F.box.front, 'fwd')[0];
    const tL = PLY.thickness;
    // points of the lid (a forward, b up from the hinge line): the slot's front edge and the front wall's inside
    const pts = [
      ...[0, 0.5, 1].map((f) => ({ a: P.slot[1], b: P.holeB - 1 - 4 - f * tL })),
      ...[0, 0.5, 1].map((f) => ({ a: aIn, b: f * (P.holeB - 5 - tL) })),
    ];
    for (let k = 0; k <= 900; k++) {
      const th = (k * Math.PI) / 1800;
      for (const q of pts) {
        const a = q.a * Math.cos(th) - q.b * Math.sin(th), b = q.a * Math.sin(th) + q.b * Math.cos(th);
        if (b < P.top) expect(a).toBeGreaterThan(front);
      }
    }
  });

  it('refused where it does not fit: two hasps across a narrow box', { timeout: 120_000 }, () => {
    const narrow = { ...at, width: 60 };
    expect(word.allowed!(2, narrow, PLY)).toBe(false);
  });
});
