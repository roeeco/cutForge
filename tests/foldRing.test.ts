// A card sieve stack's walls are folded one off the next all round (every corner a fold): the fold view cuts the ring
// at the first wall it reaches, which stands on its base, and turns the rest off it in turn (it used to go round the
// ring for ever).
import '../src/templates/registry';
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { foldDisplay } from '../src/views/foldView';
import { toWorld } from '../src/model/frame';

it('walls hinged one off the next all round fold without going round for ever, and stand where they are at 1', () => {
  const t = templateById('sieveStack')!;
  const d = generate(t, MATERIALS.find((m) => m.id === 'card-0.5')!, defaults(t));
  const ring = Object.values(d.connections).filter((c) => !c.grown && c.kind === 'fold' && c.hingeOf);
  expect(ring.length).toBeGreaterThanOrEqual(4);
  for (const fT of [0, 0.4, 1]) {
    const { xf } = foldDisplay(d, fT);
    for (const id of Object.keys(d.panels)) {
      const m = xf.get(id) ?? new THREE.Matrix4();
      expect(m.elements.every(Number.isFinite)).toBe(true);
      if (fT === 1) {
        const p = d.panels[id];
        const at = new THREE.Vector3(...toWorld(p.frame, p.w, p.h, 0));
        expect(at.clone().applyMatrix4(m).distanceTo(at)).toBeLessThan(1e-6);
      }
    }
  }
});
