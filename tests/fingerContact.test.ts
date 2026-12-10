// Finger joints in full contact (FINGER_CONTACT_PLAN.md, the owner, 10 December 2026): at a corner that is not square,
// the fingers fill the whole joint between the two boards, their ends standing proud of the corner, and no board runs
// into another. Checked in 3D on boards as cut (their outlines with every joint), on boxes of every corner angle a finger
// joint is laid out for.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import '../src/templates/registry';
import * as ops from '../src/model/ops';
import { TEMPLATES, defaults, generate } from '../src/templates/registry';
import { MATERIALS, tOf } from '../src/model/materials';
import { cornerFit, inwardWorld } from '../src/model/seams';
import { edgeWorld, matDir } from '../src/model/frame';
import { foldDisplay } from '../src/views/foldView';
import { frameMatrix, faceZ, panelShape } from '../src/views/three-geom';
import { pointInPolygon } from '../src/geom/vec';
import { validate } from '../src/model/validate';
import { settle } from './qa/promises';
import type { Connection, Design, MaterialProfile, V3 } from '../src/model/types';

const PLY3 = MATERIALS.find((m) => m.id === 'ply-3')!;
const PLY6: MaterialProfile = { ...PLY3, id: 'ply-6', thickness: 6 };

type Board = { id: string; inv: THREE.Matrix4; rings: { x: number; y: number }[][]; holes: { x: number; y: number }[][]; z: [number, number] };

function boards(d: Design): Map<string, Board> {
  const r = foldDisplay(d, 1);
  const out = new Map<string, Board>();
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    const sh = panelShape(d, p);
    const Mw = (r.xf.get(id) ?? new THREE.Matrix4()).clone().multiply(frameMatrix(p.frame));
    out.set(id, { id, inv: Mw.clone().invert(), rings: sh.rings, holes: sh.holes, z: faceZ(p, tOf(d, id)) });
  }
  return out;
}

/** Is a world point inside a board's material (`eps` in from its faces)? */
function inside(b: Board, w: V3, eps = 0.01): boolean {
  const l = new THREE.Vector3(...w).applyMatrix4(b.inv);
  if (l.z <= b.z[0] + eps || l.z >= b.z[1] - eps) return false;
  if (!b.rings.some((rg) => pointInPolygon({ x: l.x, y: l.y }, rg))) return false;
  return !b.holes.some((h) => pointInPolygon({ x: l.x, y: l.y }, h));
}

const at = (o: V3, ...terms: [V3, number][]): V3 => terms.reduce<V3>((p, [v, k]) => [p[0] + v[0] * k, p[1] + v[1] * k, p[2] + v[2] * k], o);

type Corner = { c: Connection; A: string; B: string; insideCorner: boolean; s: number[]; origin: (s: number) => V3; uA: V3; nA: V3; tA: number; tB: number; sin: number; cos: number };

/** Every finger corner, with a section through it in each finger (the middle of each stretch the joint alternates). */
function fingerCorners(d: Design): Corner[] {
  const out: Corner[] = [];
  for (const c of Object.values(d.connections)) {
    if (c.kind !== 'finger' || c.grown || !c.geom) continue;
    const A = d.panels[c.a.panelId], B = d.panels[c.b.panelId];
    const tA = tOf(d, A.id), tB = tOf(d, B.id);
    const fit = cornerFit(A, c.a.edge, B, c.b.edge, 1, undefined, { tA, tB });
    if (!fit) continue;
    // A's cuts along the joint (B's fingers) and the stretches between (A's)
    const cuts = c.geom.edges
      .filter((e) => e.panelId === A.id && e.edge === c.a.edge)
      .flatMap((e) => e.notches)
      .filter((n) => n.depth > 0.5 * tB)
      .sort((p, q) => p.s0 - q.s0);
    const s: number[] = [];
    let prev = fit.s0;
    for (const n of cuts) {
      if (n.s0 - prev > 1) s.push((prev + n.s0) / 2);
      s.push((n.s0 + n.s1) / 2);
      prev = n.s1;
    }
    if (fit.s1 - prev > 1) s.push((prev + fit.s1) / 2);
    const [a0, a1] = edgeWorld(A, c.a.edge);
    const L = Math.hypot(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]);
    const dir: V3 = [(a1[0] - a0[0]) / L, (a1[1] - a0[1]) / L, (a1[2] - a0[2]) / L];
    // a corner seen from inside (`Tray.insideCorners`) fits on the boards' inner faces
    const insideCorner = !cornerFit(A, c.a.edge, B, c.b.edge, 1);
    out.push({ c, A: A.id, B: B.id, insideCorner, s, origin: (q) => at(a0, [dir, q]), uA: inwardWorld(A, c.a.edge), nA: matDir(A.frame), tA, tB, sin: fit.sin, cos: fit.cos });
  }
  return out;
}

/**
 * Points of the joint not filled by either board: the quadrilateral between the two boards' outer and inner faces
 * (A's outer face y = 0, its inner face y = tA; B's outer face x = y·cot α, its inner face x = (tB + y·cos α) / sin α),
 * sampled in the middle of each finger. Filled by either board, or by a third where it takes the corner's place (the
 * base under two walls, a band at a bend).
 */
function gaps(d: Design, B: Map<string, Board>, k: Corner): number {
  const all = [...B.values()];
  let n = 0;
  for (const s of k.s)
    for (let i = 1; i < 10; i++) {
      const y = (k.tA * i) / 10;
      const xl = (y * k.cos) / k.sin, xr = (k.tB + y * k.cos) / k.sin;
      for (let j = 1; j < 10; j++) {
        const x = xl + ((xr - xl) * j) / 10;
        const w = at(k.origin(s), [k.uA, x], [k.nA, y]);
        if (!all.some((x) => inside(x, w))) n++;
      }
    }
  return n;
}

/** Points in both boards of a corner, on a grid round it every half millimetre along the joint. */
function overlaps(B: Map<string, Board>, k: Corner, L: number): number {
  const a = B.get(k.A)!, b = B.get(k.B)!;
  const t = Math.max(k.tA, k.tB);
  const R = 3 * t + (t * Math.abs(k.cos)) / k.sin;
  let n = 0;
  for (let s = 0.25; s < L; s += 0.5)
    for (let x = -R; x <= R; x += t / 6)
      for (let y = -R; y <= R; y += t / 6) {
        const w = at(k.origin(s), [k.uA, x], [k.nA, y]);
        if (inside(a, w, 0.03) && inside(b, w, 0.03)) n++;
      }
  return n;
}

/** A regular n-sided plywood box, sides about `side` long, walls 40 high. */
function polygonBox(m: MaterialProfile, n: number, side = 70): Design {
  const d = ops.createDesign(m);
  const r = side / (2 * Math.sin(Math.PI / n));
  const base = ops.addPolygonPanel(d, 0, 0, ops.regularPolygon(n, r))!;
  ops.addTray(d, base, 40);
  settle(d);
  return d;
}

describe('finger joints fill the whole corner (FINGER_CONTACT_PLAN.md)', () => {
  for (const m of [PLY3, PLY6])
    for (const n of [3, 4, 5, 6, 8, 12]) {
      const angle = 180 - 360 / n;
      it(`${m.id}, ${n} sides (corners at ${angle.toFixed(0)}°): no gap in any finger, no board in another`, () => {
        const d = polygonBox(m, n);
        const corners = fingerCorners(d);
        expect(corners.length).toBe(n);
        const B = boards(d);
        for (const k of corners) {
          expect({ corner: k.c.id, gaps: gaps(d, B, k) }).toEqual({ corner: k.c.id, gaps: 0 });
          const A = d.panels[k.A];
          const L = Math.hypot(...([0, 1, 2].map((i) => edgeWorld(A, k.c.a.edge)[1][i] - edgeWorld(A, k.c.a.edge)[0][i]) as [number, number, number]));
          expect({ corner: k.c.id, overlaps: overlaps(B, k, L) }).toEqual({ corner: k.c.id, overlaps: 0 });
        }
        expect(validate(d).filter((i) => /collide|overlap/.test(i.key)).map((i) => i.key)).toEqual([]);
      });
    }
});

// every template that builds on plywood: its finger corners, whatever their angle, fill the joint and keep apart
describe('finger joints in the templates fill their corners', () => {
  for (const t of TEMPLATES) {
    if (!t.materials.includes('plywood')) continue;
    for (const m of [PLY3, PLY6])
      it(`${t.id}, ${m.id}`, () => {
        const d = generate(t, m, defaults(t));
        const B = boards(d);
        for (const k of fingerCorners(d)) {
          // the angled corners, which this changes (a square one beside a bend has the band's material in its place, not
          // a board's: the polygon boxes check square corners); a corner seen from inside has its joint on the inner
          // faces: only kept apart here
          if (!k.insideCorner && Math.abs(k.cos) > 1e-6) expect({ corner: k.c.id, gaps: gaps(d, B, k) }).toEqual({ corner: k.c.id, gaps: 0 });
          const A = d.panels[k.A];
          const [a0, a1] = edgeWorld(A, k.c.a.edge);
          expect({ corner: k.c.id, overlaps: overlaps(B, k, Math.hypot(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2])) }).toEqual({ corner: k.c.id, overlaps: 0 });
        }
      });
  }
});
