// Interactive 3D two-feature picker, live preview & centerline guides (adapted from kind-darwin-blk6h3):
// Renders clickable 3D spheres on board centers & holes, cylindrical bars on edges, and horizontal/vertical
// centerline guides. Snaps board clicks onto holes, center, centerlines, and edges with live preview.
import { useMemo } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Design, Frame, P2, Panel, V3 } from '../model/types';
import type { FeatureRef } from '../model/motionTypes';
import { matDir, toLocal, toWorld } from '../model/frame';
import { tOf } from '../model/materials';
import { constructionSet } from '../model/place';
import { findEdge } from '../model/edges';
import { v3norm } from '../geom/v3';
import {
  boardFeatures,
  featureAt,
  featureFrame,
  featureKey,
  previewMateFrames,
} from '../model/mate';
import { oppositeEdgeKey, updateMotionPlacement } from '../model/motion';
import { useStore } from '../store/store';
import { inferOutcome, useMatePick, type MatePick, type SnapLabel } from '../store/matePick';
import type { Bend } from './foldView';

function frameMatrix4(f: Frame): THREE.Matrix4 {
  const u = v3norm(f.u);
  const v = v3norm(f.v);
  const n = v3norm(matDir(f));
  const m = new THREE.Matrix4();
  m.makeBasis(new THREE.Vector3(...u), new THREE.Vector3(...v), new THREE.Vector3(...n));
  m.setPosition(f.o[0], f.o[1], f.o[2]);
  return m;
}

/** Preview `pick`'s moving net in place on the 3D display transform map without mutating `Design`. */
export function applyMatePreview(
  d: Design,
  r: { xf: Map<string, THREE.Matrix4>; bends: Bend[] },
  pick: MatePick | null,
): Set<string> {
  if (!pick || pick.purpose !== 'connect' || !pick.second || pick.design !== d.id || !d.panels[pick.second.panelId]) {
    return new Set();
  }
  const spec = {
    id: 'preview',
    anchor: pick.first,
    mover: pick.second,
    mode: (pick.outcome === 'align' ? 'align' : pick.outcome === 'fixed' ? 'fixed' : 'motion') as 'align' | 'fixed' | 'motion',
    flip: pick.flip,
    angleDeg: pick.angleDeg,
    gapMm: pick.gapMm,
  };
  const nextFrames = previewMateFrames(d, spec);
  if (!nextFrames) return new Set();

  const moved = new Set<string>();
  for (const [id, nextF] of nextFrames) {
    const p = d.panels[id];
    if (!p || id === pick.first.panelId) continue;
    const oldM = frameMatrix4(p.frame);
    const newM = frameMatrix4(nextF);
    const delta = newM.multiply(oldM.invert());
    r.xf.set(id, delta.clone().multiply(r.xf.get(id) ?? new THREE.Matrix4()));
    for (const b of r.bends) {
      if (b.panelId === id) {
        b.pivot.applyMatrix4(delta);
        b.axis.transformDirection(delta);
        b.crease.transformDirection(delta);
      }
    }
    moved.add(id);
  }
  return moved;
}

function handlePickedFeature(d: Design, ref: FeatureRef, snap: SnapLabel) {
  const st = useMatePick.getState();
  const pick = st.pick;
  if (!pick) return;

  if (pick.purpose === 'relocate' && pick.motionId) {
    const m = d.motions?.[pick.motionId];
    const p = d.panels[ref.panelId];
    if (!m || !p) return;
    const resolvedPt: P2 =
      ref.kind === 'face'
        ? (ref.at ?? { x: p.w / 2, y: p.h / 2 })
        : (featureFrame(d, ref)?.localCenter ?? { x: p.w / 2, y: p.h / 2 });

    if (ref.panelId === m.anchorId) {
      if (m.kind === 'spin') {
        useStore.getState().apply((x) => void updateMotionPlacement(x, m.id, { at: resolvedPt }));
      } else if (m.kind === 'slide' || m.kind === 'pinSlot') {
        useStore.getState().apply((x) => void updateMotionPlacement(x, m.id, { origin: resolvedPt }));
      } else if (m.kind === 'swing') {
        if (ref.kind === 'edge') {
          useStore.getState().apply((x) => void updateMotionPlacement(x, m.id, { edgeA: ref.edge, edgeB: oppositeEdgeKey(ref.edge), angleDeg: 0 }));
        } else {
          useStore.getState().apply((x) => void updateMotionPlacement(x, m.id, { edgeA: 'face', angleDeg: 90 }));
        }
      }
      st.update({ first: ref, firstSnap: snap });
    } else if (ref.panelId === m.moverId) {
      if (m.kind === 'spin') {
        useStore.getState().apply((x) => void updateMotionPlacement(x, m.id, { moverAt: resolvedPt }));
      } else if (m.kind === 'swing' && ref.kind === 'edge') {
        useStore.getState().apply((x) => void updateMotionPlacement(x, m.id, { edgeB: ref.edge }));
      }
      st.update({ second: ref, secondSnap: snap });
    }
    return;
  }

  // purpose === 'connect'
  if (ref.panelId === pick.first.panelId) {
    const nextOutcome = pick.second ? inferOutcome(ref, pick.second) : pick.outcome;
    const angleDeg = nextOutcome === 'swing' ? (ref.kind === 'face' || pick.second?.kind === 'face' ? 90 : 0) : pick.angleDeg;
    st.update({ first: ref, firstSnap: snap, outcome: nextOutcome, angleDeg });
  } else {
    const nextOutcome = inferOutcome(pick.first, ref);
    const angleDeg = nextOutcome === 'swing' ? (pick.first.kind === 'face' || ref.kind === 'face' ? 90 : 0) : 0;
    st.update({ second: ref, secondSnap: snap, outcome: nextOutcome, angleDeg });
  }
}

/** Pick the snapped feature under a 3D click on board `p`. */
export function pickOnBoard(d: Design, p: Panel, point: THREE.Vector3, xf: THREE.Matrix4 | undefined) {
  const st = useMatePick.getState();
  if (!st.pick) return;
  const inv = (xf ?? new THREE.Matrix4()).clone().invert();
  const w = point.clone().applyMatrix4(inv);
  const at = toLocal(p.frame, [w.x, w.y, w.z]);
  const res = featureAt(d, p.id, 1, at);
  handlePickedFeature(d, res.ref, res.snap);
}

/** Pick a hole or slot detail clicked directly on board `panelId` while pick mode is active. */
export function pickHole(d: Design, panelId: string, detailId: string) {
  const p = d.panels[panelId];
  const dt = p?.details.find((x) => x.id === detailId);
  if (!dt) return;
  const kind = dt.shape === 'roundrect' ? 'slot' : 'hole';
  handlePickedFeature(d, { kind, panelId, detailId }, 'hole');
}

/** Pick a straight board edge clicked directly on its Stage EdgeHandle while pick mode is active. */
export function pickEdge(d: Design, panelId: string, edgeKey: string) {
  const base = edgeKey.replace(/#\d+$/, '');
  if (!findEdge(d.panels[panelId], base)) return;
  handlePickedFeature(d, { kind: 'edge', panelId, edge: base }, 'edge');
}

type MarkerItem = {
  key: string;
  at: V3;
  ref: FeatureRef;
  panelId: string;
  state: 'first' | 'second' | 'free';
  dir?: V3;
  len?: number;
};

/** 3D stage overlay rendering clickable centers, holes, straight edge bars & centerline guides. */
export function MatePickMarkers({ d, xf, pick }: { d: Design; xf: Map<string, THREE.Matrix4>; pick: MatePick }) {
  const markers = useMemo(() => {
    const guides = constructionSet(d);
    const keyA = featureKey(pick.first);
    const keyB = pick.second ? featureKey(pick.second) : '';
    const items: MarkerItem[] = [];

    for (const id of d.order) {
      const p = d.panels[id];
      if (!p || guides.has(id) || p.mechHelper) continue;
      if (pick.purpose === 'relocate' && id !== pick.first.panelId && id !== pick.second?.panelId) continue;

      const t = tOf(d, id);
      const feats = boardFeatures(d, id, 1);
      for (const ref of feats) {
        const fb = featureFrame(d, ref);
        if (!fb) continue;
        // Skip face center marker if a cut hole sits right on board center
        if (
          ref.kind === 'face' &&
          feats.some((h) => {
            if (h.kind !== 'hole') return false;
            const hb = featureFrame(d, h);
            return hb && Math.hypot(hb.oTop[0] - fb.oTop[0], hb.oTop[1] - fb.oTop[1], hb.oTop[2] - fb.oTop[2]) <= 4;
          })
        ) {
          continue;
        }
        const k = featureKey(ref);
        const state: MarkerItem['state'] = k === keyA ? 'first' : k === keyB ? 'second' : 'free';
        if (ref.kind === 'edge') {
          const seg = findEdge(p, ref.edge);
          if (!seg) continue;
          const mid: V3 = toWorld(p.frame, (seg.a.x + seg.b.x) / 2, (seg.a.y + seg.b.y) / 2, t);
          const len = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
          items.push({ key: k, at: mid, ref, panelId: id, state, dir: fb.u, len });
        } else {
          items.push({ key: k, at: fb.oTop, ref, panelId: id, state });
        }
      }
    }
    return items;
  }, [d, pick.first, pick.second, pick.purpose]);

  const guidePanels = [pick.first.panelId, pick.second?.panelId].filter((id, idx, arr): id is string => !!id && arr.indexOf(id) === idx && !!d.panels[id]);

  const click = (ref: FeatureRef) => (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    handlePickedFeature(d, ref, ref.kind === 'edge' ? 'edge' : ref.kind === 'face' ? 'center' : 'hole');
  };

  return (
    <group>
      {markers.map((m) => {
        const M = xf.get(m.panelId) ?? new THREE.Matrix4();
        const pos = new THREE.Vector3(...m.at).applyMatrix4(M);
        const colour = m.state === 'first' ? '#e08a00' : m.state === 'second' ? '#0f8b7d' : '#64748b';
        if (m.dir && m.len) {
          const dir = new THREE.Vector3(...m.dir).transformDirection(M).normalize();
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          const r = m.state === 'free' ? 0.6 : 1.3;
          return (
            <mesh
              key={m.key}
              position={pos}
              quaternion={q}
              onPointerDown={click(m.ref)}
              onClick={(e) => e.stopPropagation()}
              renderOrder={10}
              data-testid={`mate-marker-${m.key}`}
            >
              <cylinderGeometry args={[r, r, m.len, 8]} />
              <meshBasicMaterial color={colour} depthTest={false} transparent opacity={m.state === 'free' ? 0.55 : 0.92} />
            </mesh>
          );
        }
        return (
          <mesh
            key={m.key}
            position={pos}
            onPointerDown={click(m.ref)}
            onClick={(e) => e.stopPropagation()}
            renderOrder={10}
            data-testid={`mate-marker-${m.key}`}
          >
            <sphereGeometry args={[m.state === 'free' ? 1.8 : 2.6, 16, 12]} />
            <meshBasicMaterial color={colour} depthTest={false} transparent opacity={0.92} />
          </mesh>
        );
      })}

      {/* Horizontal and vertical centerline guide strips on active picked boards */}
      {guidePanels.map((pid) => {
        const p = d.panels[pid];
        if (!p) return null;
        const M = xf.get(pid) ?? new THREE.Matrix4();
        const t = tOf(d, pid);
        const mid = new THREE.Vector3(...toWorld(p.frame, p.w / 2, p.h / 2, t + 0.15)).applyMatrix4(M);
        const basis = new THREE.Matrix4().makeBasis(
          new THREE.Vector3(...v3norm(p.frame.u)).transformDirection(M),
          new THREE.Vector3(...v3norm(p.frame.v)).transformDirection(M),
          new THREE.Vector3(...v3norm(matDir(p.frame))).transformDirection(M),
        );
        const q = new THREE.Quaternion().setFromRotationMatrix(basis);
        return (
          <group key={`guides-${pid}`} position={mid} quaternion={q}>
            <mesh raycast={() => null} renderOrder={9}>
              <boxGeometry args={[p.w, 0.35, 0.25]} />
              <meshBasicMaterial color="#f59e0b" depthTest={false} transparent opacity={0.45} />
            </mesh>
            <mesh raycast={() => null} renderOrder={9}>
              <boxGeometry args={[0.35, p.h, 0.25]} />
              <meshBasicMaterial color="#f59e0b" depthTest={false} transparent opacity={0.45} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Assembled 3D hardware-free joint pins & knuckle barrels shown in-place at active mechanisms. */
export function MechanismPins({ d, xf }: { d: Design; xf: Map<string, THREE.Matrix4> }) {
  const motions = Object.values(d.motions ?? {});
  if (motions.length === 0) return null;

  return (
    <group>
      {motions.map((m) => {
        const pA = d.panels[m.anchorId];
        const pB = d.panels[m.moverId];
        if (!pA || !pB) return null;
        const MA = xf.get(pA.id) ?? new THREE.Matrix4();
        const tA = tOf(d, pA.id);
        const tB = tOf(d, pB.id);
        const pinColour = m.fastener === 'splitPin' ? '#d4a12a' : '#8b5e34';

        if (m.kind === 'spin') {
          const n = new THREE.Vector3(...v3norm(matDir(pA.frame))).transformDirection(MA).normalize();
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
          const pos = new THREE.Vector3(...toWorld(pA.frame, m.at.x, m.at.y, tA / 2 + tB / 2)).applyMatrix4(MA);
          const len = tA + tB + 4;
          const r = Math.max(1.75, (m.shaftD ?? tA * 1.4) / 2);
          return (
            <group key={`mpin-${m.id}`} position={pos} quaternion={q}>
              <mesh raycast={() => null}>
                <cylinderGeometry args={[r, r, len, 16]} />
                <meshStandardMaterial color={pinColour} roughness={0.45} metalness={m.fastener === 'splitPin' ? 0.5 : 0.05} />
              </mesh>
              <mesh raycast={() => null} position={[0, len / 2 - 0.5, 0]}>
                <cylinderGeometry args={[r * 1.55, r * 1.55, 1.1, 16]} />
                <meshStandardMaterial color={pinColour} roughness={0.45} metalness={m.fastener === 'splitPin' ? 0.5 : 0.05} />
              </mesh>
            </group>
          );
        }

        if (m.kind === 'swing' && (m.style === 'knuckle' || m.style === 'pinLid') && m.edgeA) {
          const seg = findEdge(pA, m.edgeA);
          const fb = featureFrame(d, { kind: 'edge', panelId: pA.id, edge: m.edgeA });
          if (!seg || !fb) return null;
          const mid = new THREE.Vector3(...toWorld(pA.frame, (seg.a.x + seg.b.x) / 2, (seg.a.y + seg.b.y) / 2, tA)).applyMatrix4(MA);
          const axis = new THREE.Vector3(...v3norm(fb.u)).transformDirection(MA).normalize();
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
          const edgeLen = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
          const pinLen = Math.max(16, Math.min(edgeLen * 0.78, edgeLen - 4));
          const r = Math.max(1.5, tA * 0.65);
          return (
            <group key={`mpin-${m.id}`} position={mid} quaternion={q}>
              <mesh raycast={() => null}>
                <cylinderGeometry args={[r, r, pinLen, 14]} />
                <meshStandardMaterial color={pinColour} roughness={0.45} metalness={m.fastener === 'splitPin' ? 0.5 : 0.05} />
              </mesh>
              {[-pinLen * 0.28, 0, pinLen * 0.28].map((off, i) => (
                <mesh key={i} raycast={() => null} position={[0, off, 0]}>
                  <cylinderGeometry args={[r * 1.45, r * 1.45, Math.max(4, pinLen * 0.14), 14]} />
                  <meshStandardMaterial color="#b4834c" roughness={0.6} />
                </mesh>
              ))}
            </group>
          );
        }

        if (m.kind === 'slide' || m.kind === 'pinSlot') {
          const n = new THREE.Vector3(...v3norm(matDir(pA.frame))).transformDirection(MA).normalize();
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
          const pos = new THREE.Vector3(...toWorld(pA.frame, m.origin.x, m.origin.y, tA + tB * 0.5)).applyMatrix4(MA);
          const len = tA + tB + 3;
          return (
            <group key={`mpin-${m.id}`} position={pos} quaternion={q}>
              <mesh raycast={() => null}>
                <cylinderGeometry args={[1.8, 1.8, len, 14]} />
                <meshStandardMaterial color={pinColour} roughness={0.45} metalness={m.fastener === 'splitPin' ? 0.5 : 0.05} />
              </mesh>
              <mesh raycast={() => null} position={[0, len / 2 - 0.5, 0]}>
                <cylinderGeometry args={[2.9, 2.9, 1.0, 14]} />
                <meshStandardMaterial color={pinColour} roughness={0.45} metalness={m.fastener === 'splitPin' ? 0.5 : 0.05} />
              </mesh>
            </group>
          );
        }

        return null;
      })}
    </group>
  );
}
