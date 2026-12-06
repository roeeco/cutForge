// The pillow pack bowed open on the 3D stage (L13): each board and its lens flaps one bent slab (`bowMesh.ts`), its
// creases drawn on its outer face, in place of the board and its flaps once the fold slider is past half way.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Design } from '../model/types';
import { bowCreases, bowGeometry, bowLift, bulgeSigns, type Pillow } from './bowMesh';
import { frameMatrix } from './three-geom';
import { stageColors } from './palette';
import { groundShaded } from './stageLook';
import { partRoles } from '../model/names';

export function BowObject({ d, pl, xf, k, onDown }: { d: Design; pl: Pillow; xf: Map<string, THREE.Matrix4>; k: number; onDown?: (id: string) => (e: ThreeEvent<PointerEvent>) => void }) {
  const signs = useMemo(() => bulgeSigns(d, pl, xf), [d, pl, xf]);
  const parts = useMemo(
    () =>
      pl.boards.map((b, i) => {
        const p = d.panels[b.id];
        return { id: b.id, geom: bowGeometry(d, p, b, k, signs[i]), lines: bowCreases(d, p, b, k, signs[i]), m: (xf.get(b.id) ?? new THREE.Matrix4()).clone().multiply(frameMatrix(p.frame)) };
      }),
    [d, pl, xf, k, signs],
  );
  const lift = useMemo(() => new THREE.Matrix4().makeTranslation(0, bowLift(d, pl, xf, parts.map((x) => x.geom)), 0), [d, pl, xf, parts]);
  useEffect(() => () => parts.forEach((x) => (x.geom.dispose(), x.lines.dispose())), [parts]);
  const roles = useMemo(() => partRoles(d), [d]);
  const mats = useMemo(
    () => pl.boards.map((b) => groundShaded(new THREE.MeshStandardMaterial({ color: stageColors(d, b.id, Math.max(0, d.order.indexOf(b.id)), roles.get(b.id) ?? 'body').face, roughness: 0.86 }))),
    [d, pl, roles],
  );
  useEffect(() => () => mats.forEach((x) => x.dispose()), [mats]);
  const lineMat = useMemo(() => new THREE.LineBasicMaterial({ color: 0x2f6fd6 }), []);
  useEffect(() => () => lineMat.dispose(), [lineMat]);
  return (
    <>
      {parts.map((x, i) => (
        <group key={x.id} matrixAutoUpdate={false} matrix={lift.clone().multiply(x.m)}>
          <mesh geometry={x.geom} material={mats[i]} onPointerDown={onDown?.(x.id)} />
          <lineSegments geometry={x.lines} material={lineMat} />
        </group>
      ))}
    </>
  );
}
