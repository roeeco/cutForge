// A flap lying closed off its hinge (a carton's stacked closing flaps, a glue flap pressed on its neighbour) turns
// about its seat: flat, its root lies on its owner's edge in its owner's board; closed, it is where the model has it;
// in between, its bend is that root swept back to the edge and joins the two.
import '../src/templates/registry';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MATERIALS, tOf } from '../src/model/materials';
import { STD_ORDER } from '../src/standards/entries';
import { boardsFor, buildStd } from '../src/standards/build';
import { flapMatrix, flapSeat, foldDisplay } from '../src/views/foldView';
import { buildFoldFillets, flapBaseEdge } from '../src/views/foldFillet';
import { matDir } from '../src/model/frame';
import type { Design, Flap3d } from '../src/model/types';

const std = (code: string): Design => {
  const e = STD_ORDER.find((x) => (x.code ?? x.id) === code)!;
  return buildStd(e, boardsFor(e, MATERIALS)[0])!;
};
const flapsOf = (d: Design) =>
  Object.values(d.connections).flatMap((c) => (c.geom?.flaps3d ?? []).map((f, i) => ({ key: `${c.id}:${i}`, f })));
const at = (d: Design, f: Flap3d, fT: number, q: { x: number; y: number }, z: number) => {
  const zs = (f.frame ?? d.panels[f.panelId].frame).side === 1 ? 1 : -1;
  return new THREE.Vector3(q.x, q.y, zs * z).applyMatrix4(flapMatrix(d, f, new Map(), fT));
};

describe('flap seats', () => {
  for (const code of ['FEFCO 0201', 'FEFCO 0427', 'ECMA A20.20.03.01']) {
    it(`${code}: flat, every flap root lies in its owner's board`, () => {
      const d = std(code);
      let seated = 0;
      for (const { f } of flapsOf(d)) {
        const be = flapBaseEdge(d, f);
        if (!be || !f.owner || !f.hinge || !f.angle) continue;
        if (flapSeat(d, f)) seated++;
        const O = d.panels[f.owner],
          t = tOf(d, O.id);
        const n = new THREE.Vector3(...matDir(O.frame));
        for (const q of be) {
          const zs = [f.z0, f.z1]
            .map((z) =>
              at(d, f, 0, q, z)
                .sub(new THREE.Vector3(...O.frame.o))
                .dot(n),
            )
            .sort((a, b) => a - b);
          expect(zs[0]).toBeCloseTo(0, 3);
          expect(zs[1]).toBeCloseTo(t, 3);
        }
      }
      expect(seated).toBeGreaterThan(0);
    });
  }

  it('closed, a seated flap is where the model has it', () => {
    const d = std('FEFCO 0201');
    for (const { f } of flapsOf(d)) {
      if (!flapSeat(d, f)) continue;
      const base = flapMatrix(d, { ...f, owner: undefined }, new Map(), 1);
      const m = flapMatrix(d, f, new Map(), 1);
      for (let i = 0; i < 16; i++) expect(m.elements[i]).toBeCloseTo(base.elements[i], 6);
    }
  });

  // (a flap whose root has slid into its owner's board, as a carton's closing flaps do over their walls' tops, has
  // nothing open to bridge, and no bend)
  it('part folded, each seated flap bend reaches from its root to its owner edge', () => {
    let checked = 0;
    for (const code of ['FEFCO 0201', 'FEFCO 0427', 'ECMA A20.20.03.01'])
      for (const fT of [0.3, 0.6, 0.9]) {
        const d = std(code);
        const { xf } = foldDisplay(d, fT);
        const items = new Map(buildFoldFillets(d, xf, fT).map((x) => [x.key, x]));
        for (const { key, f } of flapsOf(d)) {
          const be = flapBaseEdge(d, f);
          const item = items.get(`flap:${key}`);
          if (!be || !flapSeat(d, f) || !item) continue;
          const mO = xf.get(f.owner!) ?? new THREE.Matrix4();
          const zs = (f.frame ?? d.panels[f.panelId].frame).side === 1 ? 1 : -1;
          const pos = item.geom.getAttribute('position') as THREE.BufferAttribute;
          const pts = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i));
          const nearest = (p: THREE.Vector3) => Math.min(...pts.map((v) => v.distanceTo(p)));
          for (const q of be)
            for (const z of [f.z0, f.z1]) {
              // its root, as shown, and where the net has it, as its owner is shown
              expect(nearest(new THREE.Vector3(q.x, q.y, zs * z).applyMatrix4(flapMatrix(d, f, xf, fT)))).toBeLessThan(
                1e-3,
              );
              expect(nearest(at(d, f, 0, q, z).applyMatrix4(mO))).toBeLessThan(1e-3);
            }
          checked++;
        }
      }
    expect(checked).toBeGreaterThan(10);
  });
});
