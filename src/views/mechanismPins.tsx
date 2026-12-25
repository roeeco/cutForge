// The pins that hold a moving board, drawn where they go through both: a turning board's one, a slider's two (which go
// along the slot with it), a hinge's barrel. Seen on the stage and in the start screen's and the menu's pictures.
import * as THREE from 'three';
import type { Design, MotionSpec, V3 } from '../model/types';
import { matDir, toWorld } from '../model/frame';
import { tOf } from '../model/materials';
import { findEdge } from '../model/edges';
import { featureFrame } from '../model/mate';
import { motionDetailPrefix, slotFit } from '../model/motion';
import { v3add, v3mul, v3norm } from '../geom/v3';

const UP = new THREE.Vector3(0, 1, 0);
const IDM = new THREE.Matrix4();

type Pin = { at: THREE.Vector3; along: THREE.Vector3; len: number; r: number };

/** The upright pins of a motion, in the stage's space: through the middle of both boards, a little proud of each. */
function pinsOf(d: Design, m: MotionSpec, xf: Map<string, THREE.Matrix4>): Pin[] {
  const A = d.panels[m.anchorId], B = d.panels[m.moverId];
  if (!A || !B) return [];
  const tA = tOf(d, A.id), tB = tOf(d, B.id);
  const n = v3norm(matDir(A.frame));
  const pin = (p: V3, on: string, r: number): Pin => {
    const M = xf.get(on) ?? IDM;
    return { at: new THREE.Vector3(...p).applyMatrix4(M), along: new THREE.Vector3(...n).transformDirection(M).normalize(), len: tA + tB + 4, r };
  };
  if (m.kind === 'spin') return [pin(toWorld(A.frame, m.at.x, m.at.y, (tA + tB) / 2), A.id, Math.max(1.75, (m.shaftD ?? tA * 1.4) / 2))];
  if (m.kind === 'pinSlot' || (m.kind === 'slide' && m.style === 'slot')) {
    // where the moving board has its holes, and going with it (one pin used to stay behind in the slot's middle)
    const r = m.kind === 'slide' ? Math.min(2.6, slotFit(d, m).pinD / 2) : 1.8;
    return B.details
      .filter((dt) => dt.id.startsWith(`${motionDetailPrefix(m.id)}p`))
      .map((dt) => pin(v3add(toWorld(B.frame, dt.cx, dt.cy, tB / 2), v3mul(n, -tA / 2)), B.id, r));
  }
  return [];
}

export function MechanismPins({ d, xf }: { d: Design; xf: Map<string, THREE.Matrix4> }) {
  return (
    <group>
      {Object.values(d.motions ?? {}).map((m) => {
        const skin = <meshStandardMaterial color={m.fastener === 'splitPin' ? '#d4a12a' : '#8b5e34'} roughness={0.45} metalness={m.fastener === 'splitPin' ? 0.5 : 0.05} />;
        if (m.kind === 'swing') return <HingeBarrel key={m.id} d={d} m={m} xf={xf} skin={skin} />;
        return pinsOf(d, m, xf).map((p, i) => (
          <group key={`${m.id}-${i}`} position={p.at} quaternion={new THREE.Quaternion().setFromUnitVectors(UP, p.along)} userData={{ pin: `${m.id}:${i}` }}>
            <mesh raycast={() => null}>
              <cylinderGeometry args={[p.r, p.r, p.len, 16]} />
              {skin}
            </mesh>
            <mesh raycast={() => null} position={[0, p.len / 2 - 0.5, 0]}>
              <cylinderGeometry args={[p.r * 1.55, p.r * 1.55, 1.1, 16]} />
              {skin}
            </mesh>
          </group>
        ));
      })}
    </group>
  );
}

function HingeBarrel({ d, m, xf, skin }: { d: Design; m: MotionSpec & { kind: 'swing' }; xf: Map<string, THREE.Matrix4>; skin: React.ReactNode }) {
  const A = d.panels[m.anchorId];
  if (!A || !m.edgeA || (m.style !== 'knuckle' && m.style !== 'pinLid')) return null;
  const seg = findEdge(A, m.edgeA);
  const fb = featureFrame(d, { kind: 'edge', panelId: A.id, edge: m.edgeA });
  if (!seg || !fb) return null;
  const M = xf.get(A.id) ?? IDM, tA = tOf(d, A.id);
  const mid = new THREE.Vector3(...toWorld(A.frame, (seg.a.x + seg.b.x) / 2, (seg.a.y + seg.b.y) / 2, tA)).applyMatrix4(M);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(...v3norm(fb.u)).transformDirection(M).normalize());
  const edgeLen = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
  const len = Math.max(16, Math.min(edgeLen * 0.78, edgeLen - 4)), r = Math.max(1.5, tA * 0.65);
  return (
    <group position={mid} quaternion={q}>
      <mesh raycast={() => null}>
        <cylinderGeometry args={[r, r, len, 14]} />
        {skin}
      </mesh>
      {[-len * 0.28, 0, len * 0.28].map((off, i) => (
        <mesh key={i} raycast={() => null} position={[0, off, 0]}>
          <cylinderGeometry args={[r * 1.45, r * 1.45, Math.max(4, len * 0.14), 14]} />
          <meshStandardMaterial color="#b4834c" roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}
