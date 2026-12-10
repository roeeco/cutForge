// 3D of a fold-over: the liner on the wall's inner face, a rounded rim along
// the folded edge, and the lock tabs through the base (drawn straight). The
// fold slider swings the liner and tabs out about the rim, so at 0 they lie
// flat beyond the edge as in the net.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Design, P2, Panel } from '../model/types';
import { EAR_TAN, type FoldOverGeom } from '../model/foldover';
import { segDir, segInward } from '../model/edges';
import { flapGeometry, frameMatrix } from './three-geom';
import { buildFoldOverRimGeometry } from './foldFillet';
import { stageColors } from './palette';
import { groundShaded } from './stageLook';
import { partRoles } from '../model/names';
import { matOf, tOf } from '../model/materials';

export function FoldOverObject({ d, p, g, m, foldT, index }: { d: Design; p: Panel; g: FoldOverGeom; m: THREE.Matrix4; foldT: number; index: number }) {
  const t = tOf(d, p.id);
  const { e, x0, x1, q0, q1, z0 } = g.liner;
  const dir = segDir(e), inw = segInward(e);
  const at = (s: number, q: number): P2 => ({ x: e.a.x + dir.x * s + inw.x * q, y: e.a.y + dir.y * s + inw.y * q });
  const parts = useMemo(() => {
    // behind the wall (z 0..t) and the pocket where its neighbours' corner flaps are tucked
    const liner = flapGeometry(p, [at(x0, q0), at(x1, q0), at(x1, q1), at(x0, q1)], z0, z0 + t);
    const tabs = g.tabs.map((tb) => flapGeometry(p, [at(tb.x0, q1), at(tb.x1, q1), at(tb.x1 - 0.18 * (tb.x1 - tb.x0), q1 + t + tb.depth), at(tb.x0 + 0.18 * (tb.x1 - tb.x0), q1 + t + tb.depth)], z0, z0 + t));
    // the liner's ears (pacxio's 0425 inner ears): folded, square at its ends into the neighbours' pockets (a board's
    // thickness along the edge, out from the liner's front face as deep as the ear); while it swings, flat beyond its
    // ends, as in the net
    const ears = g.liner.ears.flatMap((ed, k) => {
      if (!(ed > 0)) return [];
      const s0 = k === 0 ? x0 : x1 - t, sx = k === 0 ? x0 : x1, out = k === 0 ? -ed : ed, ch = ed * EAR_TAN;
      return [{
        sx,
        out,
        folded: flapGeometry(p, [at(s0, q0 + t), at(s0 + t, q0 + t), at(s0 + t, q1), at(s0, q1)], z0 + t, z0 + t + ed),
        flat: flapGeometry(p, [at(sx, q0 + t), at(sx + out, q0 + t + ch), at(sx + out, q1 - ch), at(sx, q1)], z0, z0 + t),
      }];
    });
    return { liner, tabs, ears };
  }, [p, g, t]);
  useEffect(() => () => (parts.liner.dispose(), parts.tabs.forEach((x) => x.dispose()), parts.ears.forEach((x) => (x.folded.dispose(), x.flat.dispose()))), [parts]);
  const rimGeom = useMemo(() => buildFoldOverRimGeometry(p, g, t, foldT), [p, g, t, foldT]);
  useEffect(() => () => rimGeom.dispose(), [rimGeom]);
  const role = partRoles(d).get(p.id) ?? 'body';
  const color = useMemo(() => stageColors(d, p.id, index, role, -0.02), [d.material, d.materials, p.material, index, role]);
  const mKind = matOf(d, p.id).kind;
  const edgeKind = mKind === 'corrugated' || mKind === 'plywood' ? mKind : 'plain';
  const rimMats = useMemo(
    () => [
      groundShaded(new THREE.MeshStandardMaterial({ color: color.face, roughness: 0.86, metalness: 0 }), { creaseAO: true }),
      groundShaded(new THREE.MeshStandardMaterial({ color: color.edge, roughness: 0.92, metalness: 0 }), { edgeKind }),
    ],
    [color, edgeKind],
  );
  useEffect(() => () => rimMats.forEach((x) => x.dispose()), [rimMats]);
  const mats = useMemo(
    () => [
      groundShaded(new THREE.MeshStandardMaterial({ color: color.face, roughness: 0.86, metalness: 0 }), { cavity: 0.95 }),
      groundShaded(new THREE.MeshStandardMaterial({ color: color.edge, roughness: 0.92, metalness: 0 }), { edgeKind, cavity: 0.95 }),
    ],
    [color, edgeKind],
  );
  useEffect(() => () => mats.forEach((x) => x.dispose()), [mats]);
  // frame-matrix coordinates: z along the plane normal, the material at side·z
  const side = p.frame.side;
  const base = useMemo(() => m.clone().multiply(frameMatrix(p.frame)), [m, p.frame]);
  // the rim's middle, through the wall, the pocket and the liner: the swing's pivot
  const r = (z0 + t) / 2;
  // swing about the rim: from the inner face (folded) to flat beyond the edge (foldT = 0)
  const swing = useMemo(() => {
    const pivot = new THREE.Vector3(e.a.x + inw.x * t, e.a.y + inw.y * t, side * r);
    const axis = new THREE.Vector3(inw.y * side, -inw.x * side, 0).normalize();
    const th = (1 - foldT) * Math.PI;
    return new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, th)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  }, [e, inw.x, inw.y, side, t, r, foldT]);
  const linerMatrix = useMemo(() => base.clone().multiply(swing), [base, swing]);
  // an ear swings square about its crease (at sx along the edge, across the liner) as the liner folds, towards the
  // wall's inside (deeper than the liner), the way it goes into the neighbour's pocket
  const earSwing = (sx: number, out: number) => {
    const pivot = new THREE.Vector3(e.a.x + dir.x * sx, e.a.y + dir.y * sx, side * (z0 + t));
    const axis = new THREE.Vector3(inw.x, inw.y, 0).normalize();
    const turn = (th: number) => new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, th)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    // the way that takes its free end deeper
    const tip = new THREE.Vector3(pivot.x + dir.x * out, pivot.y + dir.y * out, pivot.z).applyMatrix4(turn(Math.PI / 2));
    const sign = side * (tip.z - pivot.z) > 0 ? 1 : -1;
    return turn((sign * foldT * Math.PI) / 2);
  };
  return (
    <>
      <group matrixAutoUpdate={false} matrix={base}>
        <mesh geometry={rimGeom} material={rimMats} castShadow receiveShadow raycast={() => null} />
      </group>
      <group matrixAutoUpdate={false} matrix={linerMatrix} data-testid="fold-liner">
        <mesh geometry={parts.liner} material={mats} castShadow receiveShadow raycast={() => null} userData={{ foldLiner: p.id }} />
        {parts.tabs.map((tg, i) => (
          <mesh key={i} geometry={tg} material={mats} castShadow receiveShadow raycast={() => null} />
        ))}
        {parts.ears.map((eg, i) =>
          foldT > 0.98 ? (
            <mesh key={`ear${i}`} geometry={eg.folded} material={mats} castShadow receiveShadow raycast={() => null} />
          ) : (
            <group key={`ear${i}`} matrixAutoUpdate={false} matrix={earSwing(eg.sx, eg.out)}>
              <mesh geometry={eg.flat} material={mats} castShadow receiveShadow raycast={() => null} />
            </group>
          ),
        )}
      </group>
    </>
  );
}
