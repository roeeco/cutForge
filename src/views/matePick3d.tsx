// The two-feature pick on the stage (mech_and_optimise plan A0): a marker on every board's centre and holes, the picked
// ones coloured; a click on a marker or a board picks there. While both are picked, the moving board is shown in place
// (view only: the design is not changed until Apply).
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Design, Panel, V3 } from '../model/types';
import type { FeatureRef } from '../model/motionTypes';
import { boardFeatures, featureAt, featureKey, mateSpec, previewMove } from '../model/mate';
import { resolveFeature } from '../model/featureRefs';
import { rigidMatrix } from '../model/mateFrame';
import { moverSet } from '../model/planeSnap';
import { constructionSet } from '../model/place';
import { toLocal } from '../model/frame';
import { useMatePick, type MatePick } from '../store/matePick';
import type { Bend } from './foldView';

/** Move the pick's moving group into place on the display (view only). Returns the boards moved. */
export function applyMatePreview(d: Design, r: { xf: Map<string, THREE.Matrix4>; bends: Bend[] }, pick: MatePick | null): Set<string> {
  if (!pick?.second || pick.design !== d.id || !d.panels[pick.second.panel]) return new Set();
  const X = previewMove(d, mateSpec(pick.first, pick.second, pick.opts));
  if (!X) return new Set();
  const M = new THREE.Matrix4().fromArray(rigidMatrix(X));
  const ids = moverSet(d, [pick.second.panel]);
  if (ids.has(pick.first.panel)) return new Set();
  for (const id of ids) r.xf.set(id, M.clone().multiply(r.xf.get(id) ?? new THREE.Matrix4()));
  for (const b of r.bends)
    if (ids.has(b.panelId)) {
      b.pivot.applyMatrix4(M);
      b.axis.transformDirection(M);
      b.crease.transformDirection(M);
    }
  return ids;
}

/** Pick the feature under a click on a board (the display's pose undone first). */
export function pickOnBoard(d: Design, p: Panel, point: THREE.Vector3, xf: THREE.Matrix4 | undefined) {
  const st = useMatePick.getState();
  const pick = st.pick;
  if (!pick) return;
  const w = point.clone().applyMatrix4((xf ?? new THREE.Matrix4()).clone().invert());
  const at = toLocal(p.frame, [w.x, w.y, w.z]);
  if (p.id === pick.first.panel) st.update({ first: featureAt(d, p.id, pick.first.face, at) });
  else st.update({ second: featureAt(d, p.id, -1, at) });
}

/** Markers on every real board's centre and holes (on its material side), coloured when picked. */
export function MatePickMarkers({ d, xf, pick }: { d: Design; xf: Map<string, THREE.Matrix4>; pick: MatePick }) {
  const guides = constructionSet(d);
  const keyA = featureKey(pick.first), keyB = pick.second ? featureKey(pick.second) : '';
  const out: { key: string; at: V3; ref: FeatureRef; panel: string; state: 'first' | 'second' | 'free' }[] = [];
  for (const id of d.order) {
    if (!d.panels[id] || guides.has(id)) continue;
    const feats = boardFeatures(d, id, 1).map((ref) => ({ ref, f: resolveFeature(d, ref) }));
    for (const { ref, f } of feats) {
      if (!f) continue;
      // a hole on the board's centre (a wheel's axle): one marker, the hole's (a click there picks the hole)
      if (ref.kind === 'face' && feats.some((h) => h.ref.kind === 'hole' && h.f && Math.hypot(...([0, 1, 2].map((i) => h.f!.origin[i] - f.origin[i]) as [number, number, number])) <= 4)) continue;
      const k = featureKey(ref);
      out.push({ key: k, at: f.origin, ref, panel: id, state: k === keyA ? 'first' : k === keyB ? 'second' : 'free' });
    }
  }
  const click = (ref: FeatureRef) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const st = useMatePick.getState();
    if (ref.panel === pick.first.panel) st.update({ first: { ...ref, face: pick.first.face } });
    else st.update({ second: { ...ref, face: -1 } });
  };
  return (
    <group>
      {out.map((m) => {
        const p = new THREE.Vector3(...m.at).applyMatrix4(xf.get(m.panel) ?? new THREE.Matrix4());
        const colour = m.state === 'first' ? '#e08a00' : m.state === 'second' ? '#0f8b7d' : '#6b7280';
        return (
          <mesh key={m.key} position={p} onPointerDown={click(m.ref)} renderOrder={10} data-testid={`mate-marker-${m.key}`}>
            <sphereGeometry args={[m.state === 'free' ? 1.6 : 2.4, 16, 12]} />
            <meshBasicMaterial color={colour} depthTest={false} transparent opacity={0.9} />
          </mesh>
        );
      })}
    </group>
  );
}
