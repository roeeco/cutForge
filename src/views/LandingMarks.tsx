// While a board is moved or resized: the edge it landed on, lit, and the boards it will be joined to when it is let go
// (src/model/landing.ts). In the snap marks' blue, apart from the selection's teal.
import { useMemo } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { useStore, useT } from '../store/store';
import type { Connection, Design, Frame, P2, V3 } from '../model/types';
import { joinsMade } from '../model/landing';
import { panelLabel } from '../model/names';
import { toWorld } from '../model/frame';
import { tOf } from '../model/materials';
import { SNAP_BLUE, SnapDot } from '../sculpt/ui/SnapMarks';
import { StageHtml } from './widgets';

/** Say what the dragged boards landed on (nothing: only what they join is shown). Cleared when the drag ends. */
export const showLanding = (ids: string[], segs: [V3, V3][]) => useStore.getState().set({ landing: { ids, segs } });

/** Lines in the plane boards are moved in, in space: on the face of the host `id` stands or lies on, not inside it. */
export function planeSegs(d: Design, id: string, F: Frame, segs: readonly (readonly [P2, P2, ...unknown[]])[]): [V3, V3][] {
  const pl = d.panels[id]?.place;
  const z = pl?.host && pl.face === 1 && d.panels[pl.host] ? tOf(d, pl.host) : 0;
  return segs.map(([a, b]) => [toWorld(F, a.x, a.y, z), toWorld(F, b.x, b.y, z)]);
}

export function LandingMarks({ seamAt }: { seamAt: (c: Connection) => V3 | null }) {
  const t = useT();
  const d = useStore((s) => s.design);
  const base = useStore((s) => s.txnBase);
  const landing = useStore((s) => s.landing);
  const joins = useMemo(() => (landing && base ? joinsMade(base, d, landing.ids) : []), [landing, base, d]);
  if (!landing || !base) return null;
  return (
    <group userData={{ noAO: true }}>
      {landing.segs.map(([a, b], i) =>
        Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < 0.05 ? (
          <SnapDot key={i} at={a} testId="landing-point" />
        ) : (
          <group key={i} userData={{ testId: 'landing-line' }}>
            <Line points={[new THREE.Vector3(...a), new THREE.Vector3(...b)]} color="#ffffff" lineWidth={6} depthTest={false} transparent opacity={0.85} renderOrder={16} raycast={() => null} />
            <Line points={[new THREE.Vector3(...a), new THREE.Vector3(...b)]} color={SNAP_BLUE} lineWidth={3.5} depthTest={false} transparent renderOrder={17} raycast={() => null} />
          </group>
        ),
      )}
      {joins.map(({ c, other }) => {
        const at = seamAt(c);
        return (
          at && (
            <StageHtml key={other} position={at} style={{ pointerEvents: 'none' }}>
              <span className="snap-word" data-testid="will-join" data-panel={other}>
                {t('stage.willJoin', { panel: panelLabel(d, other, t) })}
              </span>
            </StageHtml>
          )
        );
      })}
    </group>
  );
}
