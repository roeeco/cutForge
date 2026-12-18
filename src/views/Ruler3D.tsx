// 3D Snapping Ruler overlay shared by SculptView3D and View3D.
// Keeps OrbitControls dragging intact: pins are placed on clean left-clicks (<= 5 px move).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { useStore, useT } from '../store/store';
import {
  measure3D,
  snap3DTarget,
  type RulerPin3D,
  type RulerSnapKind,
  type SharpFeatures3D,
  type SnapResult3D,
} from '../model/ruler';
import type { V3 } from '../model/types';
import { fmtNum } from '../i18n';
import { StageHtml } from './widgets';
import { Icon } from '../ui/icons';

let pinSeq = 0;

function SnapBadgeSvg({ kind }: { kind: RulerSnapKind }) {
  const color =
    kind === 'vertex'
      ? '#0d9488'
      : kind === 'midpoint'
        ? '#d97706'
        : kind === 'center'
          ? '#7c3aed'
          : kind === 'edge'
            ? '#0284c7'
            : '#475569';
  return (
    <svg width={16} height={16} viewBox="-8 -8 16 16" className="ruler-snap-svg" aria-hidden>
      {kind === 'vertex' && <rect x={-4.5} y={-4.5} width={9} height={9} fill="#fff" stroke={color} strokeWidth={2} />}
      {kind === 'midpoint' && <polygon points="0,-5.5 5.5,4.5 -5.5,4.5" fill="#fff" stroke={color} strokeWidth={2} strokeLinejoin="round" />}
      {kind === 'center' && (
        <>
          <circle r={5} fill="#fff" stroke={color} strokeWidth={2} />
          <circle r={1.6} fill={color} />
        </>
      )}
      {kind === 'edge' && (
        <>
          <line x1={-4.5} y1={-4.5} x2={4.5} y2={4.5} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
          <line x1={4.5} y1={-4.5} x2={-4.5} y2={4.5} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
        </>
      )}
      {kind === 'free' && <circle r={3.2} fill={color} stroke="#fff" strokeWidth={1.5} />}
    </svg>
  );
}

function mid3(a: V3, b: V3): V3 {
  return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
}

export function Ruler3DLayer({ features }: { features: SharpFeatures3D }) {
  const t = useT();
  const { camera, gl, scene, invalidate } = useThree();
  const tool = useStore((s) => s.tool);
  const pins = useStore((s) => s.ruler.pins3d);
  const draft = useStore((s) => s.ruler.draft3d);
  const active = tool === 'ruler';

  const [hover, setHover] = useState<SnapResult3D | null>(null);
  const hoverRef = useRef<SnapResult3D | null>(null);
  hoverRef.current = hover;
  const featRef = useRef(features);
  featRef.current = features;
  const downAt = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!active) {
      setHover(null);
      return;
    }
    const dom = gl.domElement;
    const rc = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const tmp = new THREE.Vector3();

    const computeSnap = (clientX: number, clientY: number): SnapResult3D | null => {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      rc.setFromCamera(ndc, camera);
      const origin: V3 = [rc.ray.origin.x, rc.ray.origin.y, rc.ray.origin.z];
      const dir: V3 = [rc.ray.direction.x, rc.ray.direction.y, rc.ray.direction.z];

      // Intersect visible meshes for free-surface fallback & depth context
      let hitPt: V3 | null = null;
      const hits = rc.intersectObjects(scene.children, true);
      for (const h of hits) {
        const o = h.object as THREE.Mesh;
        if (!o.visible || !o.isMesh || o.userData?.rulerIgnore) continue;
        const mat = o.material as THREE.Material | THREE.Material[] | undefined;
        if (mat && !Array.isArray(mat) && mat.visible === false) continue;
        hitPt = [h.point.x, h.point.y, h.point.z];
        break;
      }
      if (!hitPt && rc.ray.intersectPlane(floorPlane, tmp)) {
        hitPt = [tmp.x, tmp.y, tmp.z];
      }

      const refDist = hitPt
        ? camera.position.distanceTo(tmp.set(hitPt[0], hitPt[1], hitPt[2]))
        : camera.position.length();
      const threshold = Math.max(2, Math.min(25, (camera instanceof THREE.OrthographicCamera ? 240 / Math.max(0.1, camera.zoom) : refDist) * 0.025));

      return snap3DTarget(origin, dir, hitPt, featRef.current, threshold);
    };

    const onMove = (e: PointerEvent) => {
      const s = computeSnap(e.clientX, e.clientY);
      setHover(s);
      invalidate();
    };
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) downAt.current = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0 || !downAt.current) return;
      const moved = Math.hypot(e.clientX - downAt.current.x, e.clientY - downAt.current.y);
      downAt.current = null;
      if (moved > 5) return;
      const snap = computeSnap(e.clientX, e.clientY) ?? hoverRef.current;
      if (!snap) return;

      const st = useStore.getState();
      const curDraft = st.ruler.draft3d;
      if (!curDraft && snap.kind === 'edge' && snap.edge) {
        const m = measure3D(snap.edge.a, snap.edge.b);
        const pin: RulerPin3D = {
          id: `r3-${++pinSeq}-${Date.now()}`,
          a: snap.edge.a,
          b: snap.edge.b,
          ...m,
          kindA: 'vertex',
          kindB: 'vertex',
          edge: true,
        };
        st.addRulerPin3D(pin);
      } else if (!curDraft) {
        st.setRulerDraft3D({ p: snap.point, kind: snap.kind });
      } else {
        const m = measure3D(curDraft.p, snap.point);
        if (m.dist > 0.05) {
          const pin: RulerPin3D = {
            id: `r3-${++pinSeq}-${Date.now()}`,
            a: curDraft.p,
            b: snap.point,
            ...m,
            kindA: curDraft.kind,
            kindB: snap.kind,
          };
          st.addRulerPin3D(pin);
        } else {
          st.setRulerDraft3D(null);
        }
      }
      invalidate();
    };
    const onLeave = () => {
      setHover(null);
      invalidate();
    };

    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('pointerleave', onLeave);
    return () => {
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('pointerleave', onLeave);
    };
  }, [active, camera, gl, scene, invalidate]);

  const previewMeasure = useMemo(
    () => (draft && hover ? measure3D(draft.p, hover.point) : null),
    [draft, hover],
  );

  useEffect(() => {
    invalidate();
  }, [pins, draft, invalidate]);

  if (!active && !pins.length) return null;

  return (
    <group name="ruler-3d-layer">
      {/* Pinned measurements stay visible across tools */}
      {pins.map((pin) => {
        const mid = mid3(pin.a, pin.b);
        return (
          <group key={pin.id}>
            <Line
              points={[pin.a, pin.b]}
              color="#0f766e"
              lineWidth={2.5}
              depthTest={false}
              renderOrder={30}
            />
            <mesh position={pin.a} renderOrder={31} userData={{ rulerIgnore: true }} raycast={() => null}>
              <sphereGeometry args={[1.6, 10, 8]} />
              <meshBasicMaterial color="#0f766e" depthTest={false} />
            </mesh>
            <mesh position={pin.b} renderOrder={31} userData={{ rulerIgnore: true }} raycast={() => null}>
              <sphereGeometry args={[1.6, 10, 8]} />
              <meshBasicMaterial color="#0f766e" depthTest={false} />
            </mesh>
            <StageHtml position={mid} style={{ pointerEvents: 'auto' }}>
              <div className="ruler-pill" dir="ltr" data-testid="ruler-pin-3d">
                <strong className="ruler-dist">
                  {fmtNum(pin.dist, 1)} {t('unit.mm')}
                </strong>
                <span className="ruler-deltas">
                  {t('ruler.dx')} {fmtNum(Math.abs(pin.dx), 1)} · {t('ruler.dy')} {fmtNum(Math.abs(pin.dy), 1)} · {t('ruler.dz')} {fmtNum(Math.abs(pin.dz), 1)}
                </span>
                <button
                  type="button"
                  className="ruler-pin-x"
                  aria-label={t('ruler.remove')}
                  title={t('ruler.remove')}
                  onClick={(e) => {
                    e.stopPropagation();
                    useStore.getState().removeRulerPin('3d', pin.id);
                  }}
                  data-testid="ruler-pin-remove"
                >
                  ×
                </button>
              </div>
            </StageHtml>
          </group>
        );
      })}

      {/* Active hover edge highlight */}
      {active && hover?.kind === 'edge' && hover.edge && (
        <Line
          points={[hover.edge.a, hover.edge.b]}
          color="#0284c7"
          lineWidth={4}
          depthTest={false}
          renderOrder={32}
        />
      )}

      {/* Active draft point & preview line */}
      {active && draft && (
        <mesh position={draft.p} renderOrder={33} userData={{ rulerIgnore: true }} raycast={() => null}>
          <sphereGeometry args={[2, 12, 10]} />
          <meshBasicMaterial color="#ea580c" depthTest={false} />
        </mesh>
      )}
      {active && draft && hover && previewMeasure && previewMeasure.dist > 0.05 && (
        <>
          <Line
            points={[draft.p, hover.point]}
            color="#ea580c"
            lineWidth={2}
            dashed
            dashSize={4}
            gapSize={2.5}
            depthTest={false}
            renderOrder={32}
          />
          <StageHtml position={mid3(draft.p, hover.point)} style={{ pointerEvents: 'none' }}>
            <div className="ruler-pill preview" dir="ltr">
              <strong className="ruler-dist">
                {fmtNum(previewMeasure.dist, 1)} {t('unit.mm')}
              </strong>
              <span className="ruler-deltas">
                {t('ruler.dx')} {fmtNum(Math.abs(previewMeasure.dx), 1)} · {t('ruler.dy')} {fmtNum(Math.abs(previewMeasure.dy), 1)} · {t('ruler.dz')} {fmtNum(Math.abs(previewMeasure.dz), 1)}
              </span>
            </div>
          </StageHtml>
        </>
      )}

      {/* Active snap badge */}
      {active && hover && (
        <StageHtml position={hover.point} style={{ pointerEvents: 'none' }}>
          <div className="ruler-snap-wrap" data-snap={hover.kind}>
            <SnapBadgeSvg kind={hover.kind} />
            {hover.kind !== 'free' && (
              <span className="ruler-snap-lbl">{t(`ruler.snap.${hover.kind}` as 'ruler.snap.vertex')}</span>
            )}
          </div>
        </StageHtml>
      )}
    </group>
  );
}

/** Floating HTML bar for clearing/managing 3D ruler pins. */
export function Ruler3DHud() {
  const t = useT();
  const tool = useStore((s) => s.tool);
  const pins = useStore((s) => s.ruler.pins3d);
  const draft = useStore((s) => s.ruler.draft3d);
  if (tool !== 'ruler' && !pins.length) return null;
  return (
    <div className="ruler-hud" role="status" data-testid="ruler-hud-3d">
      <Icon name="ruler" size={14} />
      <span>
        {tool === 'ruler'
          ? draft
            ? t('ruler.hintNext')
            : t('ruler.hint3d')
          : (pins.length === 1 ? t('ruler.pinsCountOne') : t('ruler.pinsCount', { n: pins.length }))}
      </span>
      {pins.length > 0 && (
        <button
          type="button"
          className="link"
          onClick={() => useStore.getState().clearRulerPins('3d')}
          data-testid="ruler-clear-3d"
        >
          {t('ruler.clearAll')}
        </button>
      )}
      {tool === 'ruler' && (
        <button
          type="button"
          className="ghost icon-btn"
          aria-label={t('ruler.exit')}
          title={t('ruler.exit')}
          onClick={() => useStore.getState().setTool('select')}
          data-testid="ruler-exit-3d"
        >
          <Icon name="close" size={13} />
        </button>
      )}
    </div>
  );
}
