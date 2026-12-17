// Starters (SHAPES_STUDIO_PLAN.md S3): ready forms for the empty stage, each a group of ordinary shapes the student
// can take apart (*Ungroup*) or work inside. The S0 run started every form from nothing, with 8 to 32 actions; a
// starter is one. Each is put together here from the shapes the tiles make, sized so it makes as it is: the house
// and the lamp from boards, the rocket, the cup and the tree folded, the dog sliced (tests/shapesS3.test.ts).
import type { Design, V3 } from '../model/types';
import { addShape, groupShapes, primitiveShape, type Primitive } from './ops';
import { freeSpot } from './box';

export type StarterId = 'house' | 'rocket' | 'cup' | 'lamp' | 'dog' | 'tree';
export const STARTERS: StarterId[] = ['house', 'rocket', 'cup', 'lamp', 'dog', 'tree'];
/** The way each starter is meant to be made: the one the S3 test makes it with. */
export const STARTER_MAKES: Record<StarterId, 'fold' | 'boards' | 'waffle'> = { house: 'boards', rocket: 'fold', cup: 'fold', lamp: 'boards', dog: 'waffle', tree: 'fold' };

/** One shape of a starter: a primitive, its size (w, h, d), where its foot's middle stands, and what else it has. */
type Part = { kind: Primitive; size: V3; at: V3; hole?: true; top?: number };

const PARTS: Record<StarterId, Part[]> = {
  // a box with a roof on it, and a door cut into the front
  house: [
    { kind: 'box', size: [120, 80, 100], at: [0, 0, 0] },
    { kind: 'roof', size: [120, 50, 100], at: [0, 80, 0] },
    { kind: 'box', size: [30, 50, 12], at: [0, 0, 46], hole: true },
  ],
  // a body and a nose
  rocket: [
    { kind: 'cylinder', size: [60, 140, 60], at: [0, 0, 0] },
    { kind: 'cone', size: [60, 60, 60], at: [0, 140, 0] },
  ],
  // a cylinder hollowed by a smaller one, leaving a floor
  cup: [
    { kind: 'cylinder', size: [80, 90, 80], at: [0, 0, 0] },
    { kind: 'cylinder', size: [70, 90, 70], at: [0, 6, 0], hole: true },
  ],
  // a foot, a stem and a shade
  lamp: [
    { kind: 'cylinder', size: [120, 15, 120], at: [0, 0, 0] },
    { kind: 'cylinder', size: [20, 150, 20], at: [0, 15, 0] },
    { kind: 'cone', size: [140, 80, 140], at: [0, 165, 0], top: 0.45 },
  ],
  // a body on four legs, and a head
  dog: [
    { kind: 'box', size: [130, 50, 50], at: [0, 40, 0] },
    { kind: 'box', size: [16, 40, 16], at: [-48, 0, -14] },
    { kind: 'box', size: [16, 40, 16], at: [-48, 0, 14] },
    { kind: 'box', size: [16, 40, 16], at: [48, 0, -14] },
    { kind: 'box', size: [16, 40, 16], at: [48, 0, 14] },
    { kind: 'sphere', size: [56, 56, 56], at: [72, 66, 0] },
  ],
  // a trunk and two cones of leaves
  tree: [
    { kind: 'cylinder', size: [24, 40, 24], at: [0, 0, 0] },
    { kind: 'cone', size: [110, 80, 110], at: [0, 40, 0] },
    { kind: 'cone', size: [80, 70, 80], at: [0, 95, 0] },
  ],
};

/** The starter's footprint (w, d), for a free spot. */
function footprint(id: StarterId): [number, number] {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of PARTS[id]) {
    x0 = Math.min(x0, p.at[0] - p.size[0] / 2);
    x1 = Math.max(x1, p.at[0] + p.size[0] / 2);
    z0 = Math.min(z0, p.at[2] - p.size[2] / 2);
    z1 = Math.max(z1, p.at[2] + p.size[2] / 2);
  }
  return [x1 - x0, z1 - z0];
}

/**
 * Put a starter on the stage, at a free spot near `near` (the view's middle): its shapes, grouped and named (`name`,
 * in the student's language). Returns the group's id.
 */
export function addStarter(d: Design, id: StarterId, name: string, near: { x: number; z: number } = { x: 0, z: 0 }): string | null {
  if (!d.sculpt) d.sculpt = { shapes: {}, order: [] };
  const [w, dd] = footprint(id);
  const spot = freeSpot(d.sculpt, w + 20, dd + 20, near);
  const ids = PARTS[id].map((p) => {
    const s = primitiveShape(p.kind, { x: spot.x + p.at[0], z: spot.z + p.at[2], y: p.at[1], w: p.size[0], d: p.size[2] }, p.size[1]);
    // a sphere's height is its own (primitiveShape makes it round on its foot)
    s.size = [...p.size] as V3;
    if (p.top !== undefined) s.top = p.top;
    if (p.hole) s.hole = true;
    return addShape(d, s);
  });
  const g = groupShapes(d, ids);
  if (g) d.sculpt.shapes[g].name = name;
  return g;
}
