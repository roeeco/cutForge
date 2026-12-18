// 3D interactive alignment rails & handle dots (`L`, 2+ selected shapes).
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Design, V3 } from '../../model/types';
import { useStore, useT } from '../../store/store';
import { HTML_Z, StageHtml } from '../../views/widgets';
import { alignShapesExtended, distributeGaps, type AlignAt } from '../arrange';
import { unionBox, worldBox } from './geom';

export function AlignOverlay3D({ d, ids, anchor }: { d: Design; ids: string[]; anchor: string | null }) {
  const t = useT();
  const sc = d.sculpt;
  const box = sc ? unionBox(ids.map((id) => worldBox(sc, id))) : null;

  const railGeo = useMemo(() => {
    if (!box) return null;
    const pad = 10;
    const pts: THREE.Vector3[] = [
      // X rail (along front bottom edge)
      new THREE.Vector3(box.min[0], box.min[1], box.max[2] + pad),
      new THREE.Vector3(box.max[0], box.min[1], box.max[2] + pad),
      // Z rail (along right bottom edge)
      new THREE.Vector3(box.max[0] + pad, box.min[1], box.min[2]),
      new THREE.Vector3(box.max[0] + pad, box.min[1], box.max[2]),
      // Y rail (along front-left vertical edge)
      new THREE.Vector3(box.min[0] - pad, box.min[1], box.max[2] + pad),
      new THREE.Vector3(box.min[0] - pad, box.max[1], box.max[2] + pad),
    ];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [box?.min.join(), box?.max.join()]);

  useEffect(() => () => railGeo?.dispose(), [railGeo]);

  if (!box || ids.length < 2 || !railGeo) return null;
  const pad = 10;
  const midX = (box.min[0] + box.max[0]) / 2;
  const midY = (box.min[1] + box.max[1]) / 2;
  const midZ = (box.min[2] + box.max[2]) / 2;
  const showGaps = ids.length >= 3;

  const rails: { name: 'x' | 'y' | 'z'; ax: 0 | 1 | 2; pts: { at: AlignAt; pos: V3 }[]; gapPos: V3 }[] = [
    {
      name: 'x',
      ax: 0,
      pts: [
        { at: 'min', pos: [box.min[0], box.min[1], box.max[2] + pad] },
        { at: 'mid', pos: [midX, box.min[1], box.max[2] + pad] },
        { at: 'max', pos: [box.max[0], box.min[1], box.max[2] + pad] },
      ],
      gapPos: [midX, box.min[1], box.max[2] + pad + 14],
    },
    {
      name: 'z',
      ax: 2,
      pts: [
        { at: 'min', pos: [box.max[0] + pad, box.min[1], box.min[2]] },
        { at: 'mid', pos: [box.max[0] + pad, box.min[1], midZ] },
        { at: 'max', pos: [box.max[0] + pad, box.min[1], box.max[2]] },
      ],
      gapPos: [box.max[0] + pad + 14, box.min[1], midZ],
    },
    {
      name: 'y',
      ax: 1,
      pts: [
        { at: 'min', pos: [box.min[0] - pad, box.min[1], box.max[2] + pad] },
        { at: 'mid', pos: [box.min[0] - pad, midY, box.max[2] + pad] },
        { at: 'max', pos: [box.min[0] - pad, box.max[1], box.max[2] + pad] },
      ],
      gapPos: [box.min[0] - pad - 14, midY, box.max[2] + pad],
    },
  ];

  const st = useStore.getState;
  const runAlign = (ax: 0 | 1 | 2, at: AlignAt, ev: React.MouseEvent) => {
    ev.stopPropagation();
    st().apply((dd) => alignShapesExtended(dd as Design, ids, anchor, ax, at, {
      matchSize: ev.altKey,
      centerOnEdge: ev.ctrlKey || ev.metaKey,
    }));
  };
  const runGaps = (ax: 0 | 1 | 2, ev: React.MouseEvent) => {
    ev.stopPropagation();
    st().apply((dd) => distributeGaps(dd as Design, ids, ax));
  };

  return (
    <group userData={{ noAO: true }}>
      <lineSegments geometry={railGeo} renderOrder={18} raycast={() => null}>
        <lineBasicMaterial color="#0d625c" transparent opacity={0.75} depthTest={false} />
      </lineSegments>
      {rails.map((rail) => (
        <group key={rail.name}>
          {rail.pts.map(({ at, pos }) => (
            <StageHtml key={`${rail.name}-${at}`} position={pos} zIndexRange={HTML_Z}>
              <button
                type="button"
                className={`align-dot ${at === 'mid' ? 'mid' : ''}`}
                title={`${t('sculpt.align3d')} (${rail.name.toUpperCase()} ${at})`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => runAlign(rail.ax, at, e)}
                data-testid={`align-dot-${rail.name}-${at}`}
              >
                <span className="dot" />
              </button>
            </StageHtml>
          ))}
          {showGaps && (
            <StageHtml position={rail.gapPos} zIndexRange={HTML_Z}>
              <button
                type="button"
                className="align-gap-btn"
                title={t('sculpt.equalGaps')}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => runGaps(rail.ax, e)}
                data-testid={`align-gaps-${rail.name}`}
              >
                ⇄
              </button>
            </StageHtml>
          )}
        </group>
      ))}
      <StageHtml position={[midX, box.min[1], box.max[2] + pad + 26]} zIndexRange={HTML_Z}>
        <div className="align-legend" dir="auto" onPointerDown={(e) => e.stopPropagation()} data-testid="align-legend">
          {t('sculpt.alignLegend')}
        </div>
      </StageHtml>
    </group>
  );
}
