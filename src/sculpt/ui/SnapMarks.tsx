// What a move, turn, size handle or dragged shape snapped to (SHAPES_STUDIO_PLAN.md P5–P7): the point it met, a dashed
// line when it only lines up, the face it lies flush or parallel with, and a word for it. In blue, apart from the
// selection's teal and the overlap's amber.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useStore, useT } from '../../store/store';
import type { Sculpt, V3 } from '../../model/types';
import type { MsgKey } from '../../i18n';
import { kernelNow } from '../kernel';
import { parentOf } from '../tree';
import { featuresOf, joinFeatures, type Features, type SnapFace, type SnapMark } from '../snap';
import { ScreenSized, StageHtml } from '../../views/widgets';

export const SNAP_BLUE = '#2563eb';
const onTop = { depthTest: false, depthWrite: false, transparent: true } as const;
const NO_RAYCAST = () => null;

/** The moving shapes' features and their neighbours' (the shapes at the same level, not moving). */
export function snapSets(sc: Sculpt, ids: string[]): { mov: Features; tgts: Features[] } | null {
  const k = kernelNow();
  if (!k || !ids.length) return null;
  const p = parentOf(sc, ids[0]);
  const level = p ? (sc.shapes[p]?.children ?? []) : sc.order;
  return { mov: joinFeatures(ids.map((id) => featuresOf(k, sc, id))), tgts: level.filter((id) => !ids.includes(id)).map((id) => featuresOf(k, sc, id)).filter((f): f is Features => !!f) };
}

/** Show these marks (or none): kept in the store's stage state, drawn by SnapMarks. */
export function showSnap(marks: SnapMark[] | null) {
  const st = useStore.getState();
  if (!marks?.length && !st.sculpt.snap) return;
  st.setSculpt({ snap: marks?.length ? marks : null });
}

function FaceGlow({ f, faint = false }: { f: SnapFace; faint?: boolean }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(f.tri, 3));
    return g;
  }, [f]);
  // its edges, so it reads on a shape of any colour (a blue one too)
  const rim = useMemo(() => new THREE.BufferGeometry().setFromPoints(f.segs.flatMap(([a, b]) => [new THREE.Vector3(...a), new THREE.Vector3(...b)])), [f]);
  useEffect(() => () => (geo.dispose(), rim.dispose()), [geo, rim]);
  return (
    <>
      <mesh geometry={geo} raycast={NO_RAYCAST} renderOrder={15}>
        <meshBasicMaterial color={SNAP_BLUE} opacity={faint ? 0.1 : 0.22} side={THREE.DoubleSide} {...onTop} />
      </mesh>
      <lineSegments geometry={rim} raycast={NO_RAYCAST} renderOrder={16}>
        <lineBasicMaterial color={faint ? '#ffffff' : SNAP_BLUE} opacity={faint ? 0.8 : 1} {...onTop} />
      </lineSegments>
    </>
  );
}

function Dashed({ a, b }: { a: V3; b: V3 }) {
  const geo = useMemo(() => new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), [a.join(','), b.join(',')]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <lineSegments geometry={geo} raycast={NO_RAYCAST} renderOrder={16} onUpdate={(l) => l.computeLineDistances()}>
      <lineDashedMaterial color={SNAP_BLUE} dashSize={3} gapSize={2} {...onTop} />
    </lineSegments>
  );
}

/** A dot, sized on screen: filled where a snap landed, a ring where one is only suggested. */
export function SnapDot({ at, ring = false, testId }: { at: V3; ring?: boolean; testId?: string }) {
  return (
    <ScreenSized position={at}>
      <group userData={{ testId }}>
        <mesh raycast={NO_RAYCAST} renderOrder={17}>
          <sphereGeometry args={[ring ? 3 : 4.5, 16, 12]} />
          <meshBasicMaterial color={ring ? '#ffffff' : SNAP_BLUE} {...onTop} />
        </mesh>
        <mesh raycast={NO_RAYCAST} renderOrder={16}>
          <sphereGeometry args={[ring ? 4.5 : 6, 16, 12]} />
          <meshBasicMaterial color={ring ? SNAP_BLUE : '#ffffff'} opacity={0.95} {...onTop} />
        </mesh>
      </group>
    </ScreenSized>
  );
}

const WORD: Record<SnapMark['kind'], MsgKey> = {
  vertex: 'snap.vertex',
  edge: 'snap.edge',
  mid: 'snap.mid',
  centre: 'snap.centre',
  flush: 'snap.flush',
  parallel: 'snap.parallel',
  align: 'snap.align',
  floor: 'snap.floor',
};

/** The current snap's marks (from the store), and the faint suggestions of a face being dragged over. */
export function SnapMarks() {
  const t = useT();
  const marks = useStore((s) => s.sculpt.snap);
  const hint = useStore((s) => s.sculpt.snapFace);
  if (!marks?.length && !hint) return null;
  const main = marks?.[0];
  return (
    <group>
      {hint && <FaceGlow f={hint} faint />}
      {hint && [hint.c, ...hint.corners, ...hint.segs.map(([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as V3)].map((p, i) => <SnapDot key={`h${i}`} at={p} ring />)}
      {marks?.map((m, i) => (
        <group key={i}>
          {m.face && <FaceGlow f={m.face} />}
          {m.kind === 'align' || m.kind === 'parallel' || m.kind === 'flush' || m.kind === 'floor' ? <Dashed a={m.at} b={m.to} /> : null}
          <SnapDot at={m.to} testId={`snap-${m.kind}`} />
        </group>
      ))}
      {main && (
        <StageHtml position={main.kind === 'parallel' ? main.at : main.to} style={{ pointerEvents: 'none' }}>
          <span className="snap-word" data-testid="snap-word" data-kind={main.kind}>
            {t(WORD[main.kind])}
          </span>
        </StageHtml>
      )}
    </group>
  );
}
