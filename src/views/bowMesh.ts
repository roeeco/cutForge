// The pillow pack bowed open in 3D (STANDARD_LIBRARY_PLAN.md L13): its two boards and their lens flaps as one bent
// slab each, posed by `arcFold.ts` (L12). The fold view first folds the back shut onto the front (the first half of
// the fold slider), then bows the pack open (the second half): the slope `a` runs from very large (flat) to 1
// (closed, each flap square to the pack's length). View only: the model is the flat net, folded shut.
import * as THREE from 'three';
import type { Design, Panel } from '../model/types';
import { findEdge, segLength } from '../model/edges';
import { arcDepth, bowPoint, fits, type ArcBoard } from '../model/arcFold';
import { tOf } from '../model/materials';
import { faceZ, frameMatrix } from './three-geom';

/** One board of a pillow: its id, its length between the creases' ends (local x), its width (local y) and the creases' depth. */
export type PillowBoard = { id: string; L: number; W: number; sag: number };
export type Pillow = { boards: [PillowBoard, PillowBoard] };

/** A board of a pillow pack: a lens flap on both its short edges (e1 and e3), the same depth. */
function pillowBoard(p: Panel): PillowBoard | null {
  const lens = (p.edgeFlaps ?? []).filter((f) => f.shape === 'lens');
  if (lens.length !== 2 || !['e1', 'e3'].every((k) => lens.some((f) => findEdge(p, f.edge)?.key === k))) return null;
  const e0 = findEdge(p, 'e0'), e1 = findEdge(p, 'e1');
  if (!e0 || !e1 || (p.edgeFlaps ?? []).some((f) => f.shape !== 'lens' && f.shape !== 'glue' && f.shape !== 'tuck')) return null;
  const sag = lens[0].sag ?? lens[0].len;
  if (Math.abs((lens[1].sag ?? lens[1].len) - sag) > 1e-6) return null;
  return { id: p.id, L: segLength(e0), W: segLength(e1), sag };
}

/** The design's pillow pack: two boards with lens flaps, the one grown off the other folded shut. Null for anything else. */
export function pillowOf(d: Design): Pillow | null {
  const ids = d.order.filter((id) => d.panels[id]);
  if (ids.length !== 2) return null;
  const c = Object.values(d.connections).find((x) => x.grown && x.kind === 'fold' && ids.includes(x.a.panelId) && ids.includes(x.b.panelId));
  if (!c || Math.abs(c.angle) > 1e-6) return null;
  const a = pillowBoard(d.panels[ids[0]]), b = pillowBoard(d.panels[ids[1]]);
  if (!a || !b || Math.abs(a.W - b.W) > 1e-6 || Math.abs(a.L - b.L) > 1e-6) return null;
  return { boards: [a, b] };
}

/** The fold slider shared between folding shut (its first half) and bowing open (its second): each 0..1. */
export const bowSplit = (t: number) => ({ fold: Math.min(1, 2 * t), bow: Math.max(0, Math.min(1, 2 * t - 1)) });

/** The fold the view gives the boards: the slider doubled for a pillow, as it is for anything else. */
export const pillowFoldT = (d: Design, t: number) => (pillowOf(d) ? bowSplit(t).fold : t);

/** The slope `a` at bow `k`: flat (very large) at 0, closed (1) at 1. */
const slopeAt = (k: number) => 1 / Math.max(1e-3, k);

/** A grid's steps: across the board, along each flap, along the board between the creases. */
export type BowSteps = { across: number; flap: number; body: number };
const STEPS: BowSteps = { across: 24, flap: 6, body: 10 };

/** A point of the flat board (its local x along, y across) bowed at `k`, in its frame-matrix coordinates on its mid-surface. */
export function bowMap(b: PillowBoard, k: number, bulge: 1 | -1): (q: { x: number; y: number }) => THREE.Vector3 {
  const board: ArcBoard = { width: b.W, sag: b.sag, y0: 0, y1: b.L };
  const a = fits(b.W, b.sag, slopeAt(k)) ? slopeAt(k) : 1;
  return (q) => {
    const r = bowPoint(board, { x: q.y - b.W / 2, y: q.x }, a);
    return new THREE.Vector3(r.y, b.W / 2 + r.x, bulge * r.z);
  };
}

/**
 * The board and its lens flaps bowed at `k`, as a grid on its mid-surface: rows across (`u` from one side to the
 * other), each running along from the first flap's tip through both creases to the second's, so the creases are grid
 * lines and fold crisply. `along[i]` are the row's local x values, `cell` finds the cell a flat point lies in.
 */
export function bowGrid(b: PillowBoard, k: number, bulge: 1 | -1, steps: BowSteps = STEPS) {
  const map = bowMap(b, k, bulge);
  const us: number[] = [];
  const along: number[][] = [];
  const rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= steps.across; i++) {
    const u = -b.W / 2 + (b.W * i) / steps.across;
    const dep = arcDepth(b.W, b.sag, u);
    const xs: number[] = [];
    for (let j = 0; j <= steps.flap; j++) xs.push(-dep + (2 * dep * j) / steps.flap);
    for (let j = 1; j <= steps.body; j++) xs.push(dep + ((b.L - 2 * dep) * j) / steps.body);
    for (let j = 1; j <= steps.flap; j++) xs.push(b.L - dep + (2 * dep * j) / steps.flap);
    us.push(u);
    along.push(xs);
    rows.push(xs.map((x) => map({ x, y: u + b.W / 2 })));
  }
  const cell = (q: { x: number; y: number }): [number, number] => {
    const i = Math.max(0, Math.min(steps.across - 1, Math.floor(((q.y) / b.W) * steps.across)));
    const xs = along[i];
    let j = 0;
    while (j < xs.length - 2 && q.x > xs[j + 1]) j++;
    return [i, j];
  };
  return { rows, map, cell };
}

/**
 * A board and its lens flaps bowed at `k` (0..1), as a slab in its frame-matrix coordinates (placed by its display
 * pose and `frameMatrix`), bulging towards `bulge` (±1 along the frame's z: away from the other board). Its triangles
 * come in quads (a b c, a c d): the grid's cells on the outer face, the same on the inner, then the border's edges.
 */
export function bowGeometry(d: Design, p: Panel, b: PillowBoard, k: number, bulge: 1 | -1, steps: BowSteps = STEPS): THREE.BufferGeometry {
  const [z0, z1] = faceZ(p, tOf(d, p.id));
  const { rows } = bowGrid(b, k, bulge, steps);
  const pos: number[] = [];
  const off = (v: THREE.Vector3, z: number) => [v.x, v.y, v.z + z];
  const tri = (p1: number[], p2: number[], p3: number[]) => pos.push(...p1, ...p2, ...p3);
  const quad = (A: number[], B: number[], C: number[], D: number[]) => (tri(A, B, C), tri(A, C, D));
  const nI = rows.length, nJ = rows[0].length;
  for (let i = 0; i < nI - 1; i++)
    for (let j = 0; j < nJ - 1; j++) {
      const [A, B, C, D] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]];
      quad(off(A, z1), off(B, z1), off(C, z1), off(D, z1));
      quad(off(D, z0), off(C, z0), off(B, z0), off(A, z0));
    }
  // the slab's edges: round the grid's border
  const ring: THREE.Vector3[] = [...rows[0], ...rows.slice(1).map((r) => r[nJ - 1]), ...[...rows[nI - 1]].reverse().slice(1), ...rows.slice(0, -1).reverse().map((r) => r[0])];
  for (let i = 0; i < ring.length - 1; i++) quad(off(ring[i], z0), off(ring[i + 1], z0), off(ring[i + 1], z1), off(ring[i], z1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The creases bowed at `k`, as line segments in the board's frame-matrix coordinates, on its outer face. */
export function bowCreases(d: Design, p: Panel, b: PillowBoard, k: number, bulge: 1 | -1): THREE.BufferGeometry {
  const [z0, z1] = faceZ(p, tOf(d, p.id));
  const zf = (bulge > 0 ? z1 : z0) + bulge * 0.05;
  const map = bowMap(b, k, bulge);
  const pts: number[] = [];
  const n = STEPS.across;
  for (const end of [0, 1] as const)
    for (let i = 0; i < n; i++)
      for (const s of [i, i + 1]) {
        const y = (b.W * s) / n;
        const dep = arcDepth(b.W, b.sag, y - b.W / 2);
        const q = map({ x: end === 0 ? dep : b.L - dep, y });
        pts.push(q.x, q.y, q.z + zf);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

/**
 * Which way each board bulges along its frame's z: away from the other board, as the boards stand in the display pose
 * `xf` (folded shut, the other board lies on one side of each).
 */
export function bulgeSigns(d: Design, pl: Pillow, xf: Map<string, THREE.Matrix4>): [1 | -1, 1 | -1] {
  const I = new THREE.Matrix4();
  const world = (b: PillowBoard) => (xf.get(b.id) ?? I).clone().multiply(frameMatrix(d.panels[b.id].frame));
  const sign = (me: PillowBoard, other: PillowBoard): 1 | -1 => {
    const c = new THREE.Vector3(other.L / 2, other.W / 2, 0).applyMatrix4(world(other));
    const local = c.applyMatrix4(world(me).invert());
    return local.z > 0 ? -1 : 1;
  };
  return [sign(pl.boards[0], pl.boards[1]), sign(pl.boards[1], pl.boards[0])];
}

/**
 * How far to lift the bowed pack (world y) so it rests where the shut pack lay: the lower board bulges down by its
 * depth, through the floor it lay on.
 */
export function bowLift(d: Design, pl: Pillow, xf: Map<string, THREE.Matrix4>, geoms: THREE.BufferGeometry[]): number {
  const I = new THREE.Matrix4();
  let rest = Infinity, bowed = Infinity;
  pl.boards.forEach((b, i) => {
    const p = d.panels[b.id];
    const m = (xf.get(b.id) ?? I).clone().multiply(frameMatrix(p.frame));
    for (const z of faceZ(p, tOf(d, p.id))) for (const [x, y] of [[0, 0], [b.L, 0], [b.L, b.W], [0, b.W]]) rest = Math.min(rest, new THREE.Vector3(x, y, z).applyMatrix4(m).y);
    const box = geoms[i].boundingBox ?? (geoms[i].computeBoundingBox(), geoms[i].boundingBox!);
    bowed = Math.min(bowed, box.clone().applyMatrix4(m).min.y);
  });
  return Number.isFinite(rest) && Number.isFinite(bowed) ? Math.max(0, rest - bowed) : 0;
}
