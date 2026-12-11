// The size being changed, drawn on the stage (PHONE_SENTENCE_PLAN.md §2.3, milestone PS9): while the size sheet is
// open, or the wizard's *Size & shape* (where it stands in for Guided's drag handles, too busy on a phone), an arrow across the box along that size (width along the front, depth along the side, height up a front
// corner), in the size's colour, with its value. Drawn inside the 3D scene through View3D's `layer` slot.
import { useMemo } from 'react';
import * as THREE from 'three';
import { useStore, useT } from '../store/store';
import type { V3 } from '../model/types';
import { DimLabel } from '../views/widgets';
import { at, basisOf } from '../guided/GuidedLayer';
import { boxTrayOf } from '../guided/box';
import { usePhone } from './state';
import { SIZE_COLOUR } from './sheets/sizes';

const Y = new THREE.Vector3(0, 1, 0);

/** A shaft between two points with a cone at each end. */
function Arrow({ a, b, colour }: { a: V3; b: V3; colour: string }) {
  const g = useMemo(() => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A);
    const len = dir.length();
    dir.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(Y, dir);
    const head = Math.min(9, len / 4);
    return { mid: A.clone().add(B).multiplyScalar(0.5), q, len, head, A, B, back: new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().negate()) };
  }, [a, b]);
  const mat = <meshBasicMaterial color={colour} depthTest={false} transparent opacity={0.95} />;
  return (
    <group renderOrder={10}>
      <mesh position={g.mid} quaternion={g.q} renderOrder={10}>
        <cylinderGeometry args={[0.9, 0.9, Math.max(0, g.len - 2 * g.head), 8]} />
        {mat}
      </mesh>
      <mesh position={g.B.clone().add(new THREE.Vector3(0, -g.head / 2, 0).applyQuaternion(g.q))} quaternion={g.q} renderOrder={10}>
        <coneGeometry args={[3.2, g.head, 12]} />
        {mat}
      </mesh>
      <mesh position={g.A.clone().add(new THREE.Vector3(0, -g.head / 2, 0).applyQuaternion(g.back))} quaternion={g.back} renderOrder={10}>
        <coneGeometry args={[3.2, g.head, 12]} />
        {mat}
      </mesh>
    </group>
  );
}

export function SizeArrow() {
  const t = useT();
  const d = useStore((s) => s.design);
  // the size sheet open, or the wizard's *Size & shape* with its size rows in place (the first row open at first)
  const inStep = usePhone((s) => s.screen === 'wizard' && s.step === 'size' && !s.sheet);
  const open = usePhone((s) => s.sheet?.kind === 'size') || inStep;
  const key = usePhone((s) => s.sizeKey) ?? (inStep ? 'width' : null);
  const tray = boxTrayOf(d);
  const B = useMemo(() => (tray ? basisOf(d, tray) : null), [d, tray]);
  const value = Number(d.template?.params?.[key ?? ''] ?? NaN);
  if (!open || !key || !tray || !B || !Number.isFinite(value)) return null;
  const base = d.panels[d.trays[tray].baseId];
  if (!base) return null;
  const off = 14;
  // the front: the base's side nearer the camera's opening view (+z)
  const frontY = at(B, 0, base.h, 0)[2] > at(B, 0, 0, 0)[2] ? base.h + off : -off;
  const sideX = base.w + off;
  const ends: Record<string, [V3, V3]> = {
    width: [at(B, 0, frontY, 0), at(B, base.w, frontY, 0)],
    depth: [at(B, sideX, 0, 0), at(B, sideX, base.h, 0)],
    height: [at(B, sideX, frontY, 0), at(B, sideX, frontY, B.top)],
  };
  const e = ends[key];
  if (!e) return null;
  const mid: V3 = [(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2, (e[0][2] + e[1][2]) / 2];
  const label = key === 'width' ? t('g.size.wide') : key === 'depth' ? t('g.size.deep') : t('g.size.tall');
  return (
    <group name="phone-size-arrow">
      <Arrow a={e[0]} b={e[1]} colour={SIZE_COLOUR[key]} />
      <DimLabel at={mid} k={label} value={Math.round(value * 10) / 10} unit={t('unit.mm')} testId={`ph-size-arrow-${key}`} />
    </group>
  );
}
