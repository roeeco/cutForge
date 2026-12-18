// Face-based parametric operations (Phase C): converting a Polyhedron face
// into a parametric extrude on that face's frame (Push/Pull Out or In) and
// building a locked construction guide graph for Sketch on Face.
import type { PFace } from '../model/polyhedron';
import type { Design, P2, SketchGraph, V3 } from '../model/types';
import { addPt, addSeg } from '../sketch/model';
import { stretchOf } from './build';
import { addShape, groupShapes, parentOf } from './ops';
import { sketchShape } from './sketch';

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** Build a SketchGraph from face rings (outer + optional holes). */
export function faceSketchGraph(
  outer: P2[],
  holes: P2[][] = [],
  opts?: { cons?: boolean; lock?: boolean },
): SketchGraph {
  const sk: SketchGraph = { pts: {}, segs: {}, order: [] };
  const addRing = (pts: P2[]) => {
    if (pts.length < 3) return;
    const ids = pts.map((p) =>
      addPt(sk, {
        x: round6(p.x),
        y: round6(p.y),
        ...(opts?.lock ? { lock: true as const } : {}),
      }),
    );
    for (let i = 0; i < ids.length; i++) {
      addSeg(sk, {
        a: ids[i],
        b: ids[(i + 1) % ids.length],
        k: 'line',
        ...(opts?.cons ? { cons: true as const } : {}),
      });
    }
  };
  addRing(outer);
  for (const h of holes) addRing(h);
  return sk;
}

/**
 * Push or Pull a picked face parametrically (`out` = new extruded solid joined
 * with host; `in` = extruded hole cut into host). Returns the resulting shape
 * or group ID, or null if refused.
 */
export function pushPullFace(
  d: Design,
  hostId: string,
  face: PFace,
  depth: number,
  mode: 'out' | 'in',
): string | null {
  const sc = d.sculpt;
  const host = sc?.shapes[hostId];
  if (!sc || !host || host.locked || host.hole) return null;
  if (!(depth > 0.05) || face.outer.length < 3) return null;

  const sk = faceSketchGraph(face.outer, mode === 'out' ? face.holes : []);
  const eps = mode === 'in' ? 0.05 : 0;
  const o: V3 = [
    face.frame.o[0] + face.n[0] * eps,
    face.frame.o[1] + face.n[1] * eps,
    face.frame.o[2] + face.n[2] * eps,
  ];
  const h = mode === 'in' ? -(depth + eps) : depth;
  const shapeData = sketchShape(
    { kind: 'face', o, u: [...face.frame.u], v: [...face.frame.v], n: [...face.n], hostId },
    sk,
    'extrude',
    h,
  );
  const patch = {
    ...shapeData,
    ...(mode === 'in' ? { hole: true as const } : {}),
    ...(host.color ? { color: host.color } : {}),
  };

  // Add inside an existing plain union/subtract group directly; otherwise group host + new extrude.
  if (host.kind === 'group' && !host.hull && !host.intersect && !stretchOf(host)) {
    addShape(d, patch, hostId);
    return hostId;
  }
  const parent = parentOf(sc, hostId);
  const nid = addShape(d, patch, parent);
  return groupShapes(d, [hostId, nid]);
}
