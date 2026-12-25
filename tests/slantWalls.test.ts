// Walls grown in Start blank and turned off square (the owner, 25 December 2026: "currently angled walls are not fully
// implemented - on plywood for example the finger joint breaks although we already have a mechanism that works within
// build from shapes"). A turned plywood wall keeps its fingers from 60° to 120° and takes tabs and slots from 30° to
// 150°, as a corner of that angle does there; the walls beside it are cut to the line where they meet. Checked in 3D on
// the boards as cut: every joint made, no board in another.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import '../src/templates/registry';
import * as ops from '../src/model/ops';
import { MATERIALS, tOf } from '../src/model/materials';
import { foldDisplay } from '../src/views/foldView';
import { faceZ, frameMatrix, panelShape } from '../src/views/three-geom';
import { pointInPolygon } from '../src/geom/vec';
import { validate } from '../src/model/validate';
import { parseProject, serializeProject } from '../src/model/serialize';
import { blocking } from '../src/easy/fix';
import { settle } from './qa/promises';
import type { Connection, ConnectionKind, Design } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;

type Pt = { x: number; y: number };
type Board = { inv: THREE.Matrix4; rings: Pt[][]; holes: Pt[][]; z: [number, number] };

function boards(d: Design): Board[] {
  const r = foldDisplay(d, 1);
  return d.order.map((id) => {
    const p = d.panels[id], sh = panelShape(d, p);
    const M = (r.xf.get(id) ?? new THREE.Matrix4()).clone().multiply(frameMatrix(p.frame));
    return { inv: M.invert(), rings: sh.rings, holes: sh.holes, z: faceZ(p, tOf(d, id)) };
  });
}

function inside(b: Board, w: THREE.Vector3): boolean {
  const l = w.clone().applyMatrix4(b.inv), at = { x: l.x, y: l.y };
  if (l.z <= b.z[0] + 0.05 || l.z >= b.z[1] - 0.05) return false;
  return b.rings.some((r) => pointInPolygon(at, r)) && !b.holes.some((h) => pointInPolygon(at, h));
}

/** The pairs of boards that share material, by their place in the design, on a grid over each board. */
function clashes(d: Design, step = 1.1): string[] {
  const bs = boards(d), out: string[] = [];
  bs.forEach((a, i) => {
    const M = a.inv.clone().invert();
    const xs = a.rings.flat().map((p) => p.x), ys = a.rings.flat().map((p) => p.y);
    for (let j = i + 1; j < bs.length; j++) {
      let n = 0;
      for (let x = Math.min(...xs) + 0.2; x < Math.max(...xs); x += step)
        for (let y = Math.min(...ys) + 0.2; y < Math.max(...ys); y += step)
          for (const k of [0.15, 0.5, 0.85]) {
            const w = new THREE.Vector3(x, y, a.z[0] + (a.z[1] - a.z[0]) * k).applyMatrix4(M);
            if (inside(a, w) && inside(bs[j], w)) n++;
          }
      if (n) out.push(`${i}-${j}: ${n}`);
    }
  });
  return out;
}

const grownOf = (d: Design) => Object.values(d.connections).filter((c) => c.grown);
const cornersOf = (d: Design) => Object.values(d.connections).filter((c) => !c.grown);
const errors = (d: Design) => validate(d).filter(blocking).map((i) => i.key);

/** A 120 × 80 board with four walls 45 high (grown one by one, or a box made in one press), then turned by hand. */
function box(m: string, turn: Record<number, number>, o: { tray?: boolean; kind?: ConnectionKind } = {}): Design {
  const d = ops.createDesign(mat(m));
  const b = ops.addRootPanel(d, 0, 0, 120, 80);
  if (o.tray) ops.addTray(d, b, 45);
  else for (const e of ['e0', 'e1', 'e2', 'e3']) ops.growPanel(d, b, e, { height: 45, angle: 90, dir: 'up', kind: o.kind ?? (m.startsWith('ply') ? 'finger' : 'fold') });
  settle(d);
  for (const [i, angle] of Object.entries(turn)) {
    ops.setConnection(d, grownOf(d)[Number(i)].id, { angle, slant: true });
    settle(d);
  }
  return d;
}
const all = (a: number) => ({ 0: a, 1: a, 2: a, 3: a });

describe('a turned plywood wall is joined at its angle', () => {
  const kindAt = (a: number) => (a >= 60 && a <= 120 ? 'finger' : 'tabslot');
  for (const tray of [false, true])
    for (const a of [45, 60, 75, 105, 120, 135]) {
      it(`${tray ? 'a box made in one press' : 'walls grown one by one'}, one wall at ${a}°`, () => {
        const d = box('ply-3', { 0: a }, { tray });
        const [c] = grownOf(d);
        expect(c).toMatchObject({ kind: kindAt(a), angle: a, broken: false, offset: 0 });
        expect(Object.values(d.connections).filter((x) => x.broken || !x.geom)).toEqual([]);
        // joined to both its neighbours, along their sides
        expect(cornersOf(d).filter((x) => [x.a.panelId, x.b.panelId].includes(c.b.panelId)).map((x) => x.kind)).toEqual(['finger', 'finger']);
        expect(errors(d)).toEqual([]);
        expect(clashes(d)).toEqual([]);
      });
      it(`${tray ? 'a box made in one press' : 'walls grown one by one'}, all four at ${a}°`, () => {
        const d = box('ply-3', all(a), { tray });
        expect(grownOf(d).map((c) => c.kind)).toEqual(Array(4).fill(kindAt(a)));
        expect(cornersOf(d).length).toBe(4);
        expect(Object.values(d.connections).filter((x) => x.broken || !x.geom)).toEqual([]);
        expect(errors(d)).toEqual([]);
        expect(clashes(d)).toEqual([]);
      });
    }

  it('the walls beside it are cut to its slope, and the rest are left alone', () => {
    const d = box('ply-3', { 0: 60 });
    const [turned, next, far, before] = grownOf(d).map((c) => d.panels[c.b.panelId]);
    const slope = 45 / Math.tan(Math.PI / 3);
    expect(turned.mitre).toBeUndefined();
    expect(far.mitre).toBeUndefined();
    expect(next.mitre!.e).toEqual([0, 0]);
    expect(before.mitre!.s).toEqual([0, 0]);
    // (from the foot of the wall to its top)
    expect(next.mitre!.s[1] - next.mitre!.s[0]).toBeCloseTo(-slope, 3);
    expect(before.mitre!.e[1] - before.mitre!.e[0]).toBeCloseTo(-slope, 3);
  });

  it('turned back upright, it is as if it had never been turned', () => {
    const shape = (d: Design) => ({
      walls: d.order.map((id) => ({ ...d.panels[id].frame, w: d.panels[id].w, mitre: d.panels[id].mitre })),
      joints: Object.values(d.connections).map((c) => `${c.kind} ${c.offset}`).sort(),
    });
    for (const kind of ['finger', 'tabslot'] as const) {
      const d = box('ply-3', { 0: 45 }, { kind });
      ops.setConnection(d, grownOf(d)[0].id, { angle: 90, slant: true });
      settle(d);
      expect(shape(d)).toEqual(shape(box('ply-3', {}, { kind })));
    }
  });

  it('past what a laser cuts square, it is glued', () => {
    expect(grownOf(box('ply-3', { 0: 160 }))[0]).toMatchObject({ kind: 'butt', broken: false });
  });

  it('the student may still choose any joint the angle takes', () => {
    const d = box('ply-3', { 0: 75 });
    const id = grownOf(d)[0].id;
    for (const kind of ['tabslot', 'butt', 'finger'] as const) {
      ops.setConnection(d, id, { kind });
      settle(d);
      expect(d.connections[id]).toMatchObject({ kind, broken: false });
      expect(errors(d)).toEqual([]);
      expect(clashes(d)).toEqual([]);
    }
  });

  it('held by its neighbours in slots (lean), they stay whole to hold it', () => {
    const d = box('ply-3', { 0: 60 });
    ops.setConnection(d, grownOf(d)[0].id, { kind: 'lean' });
    settle(d);
    expect(d.order.filter((id) => d.panels[id].mitre)).toEqual([]);
  });

  it('a board that hangs from a wall’s top joins it too, at 270° and off it', () => {
    for (const angle of [45, 60, 90, 120, 135]) {
      const d = ops.createDesign(mat('ply-3'));
      const b = ops.addRootPanel(d, 0, 0, 120, 80);
      const wall = ops.growPanel(d, b, 'e0', { height: 60, angle: 90, dir: 'up', kind: 'finger' })!.panelId;
      const { panelId } = ops.growPanel(d, wall, 'e2', { height: 30, angle, dir: 'down', kind: 'finger', slant: true })!;
      settle(d);
      expect(grownOf(d).find((c) => c.b.panelId === panelId)).toMatchObject({ kind: kindAt(angle), broken: false });
      expect(clashes(d)).toEqual([]);
    }
  });
});

describe('card and corrugated walls beside a turned one', () => {
  for (const m of ['card-0.5', 'corr-4'])
    for (const a of [60, 75, 105]) {
      it(`${m} at ${a}°: folded, and glued to its neighbours along their slanted sides`, () => {
        const d = box(m, all(a));
        expect(grownOf(d).every((c) => c.kind === 'fold' && !c.broken)).toBe(true);
        expect(cornersOf(d).map((c) => c.kind)).toEqual(Array(4).fill('glue'));
        expect(errors(d)).toEqual([]);
        expect(clashes(d)).toEqual([]);
      });
    }
});

describe('designs from before', () => {
  /** As a design made before has it: a leaning wall with no mark that it was turned by hand. */
  const old = () => {
    const d = ops.createDesign(mat('ply-3'));
    const b = ops.addRootPanel(d, 0, 0, 120, 80);
    for (const e of ['e1', 'e3']) ops.growPanel(d, b, e, { height: 45, angle: 90, dir: 'up', kind: 'finger' });
    ops.growPanel(d, b, 'e0', { height: 45, angle: 60, dir: 'up', kind: 'finger' });
    settle(d);
    return d;
  };
  const leaning = (d: Design): Connection => grownOf(d).find((c) => c.angle === 60)!;

  it('a leaning wall stays held as it was, until its angle or its joint is set by hand', () => {
    const d = old();
    expect(leaning(d)).toMatchObject({ kind: 'lean' });
    expect(d.order.some((id) => d.panels[id].mitre)).toBe(false);
    ops.setConnection(d, leaning(d).id, { kind: 'finger' });
    settle(d);
    expect(leaning(d)).toMatchObject({ kind: 'finger', slant: true, broken: false });
    expect(errors(d)).toEqual([]);
  });

  it('the turn is kept in the file', () => {
    const d = box('ply-3', { 0: 60 });
    const back = parseProject(serializeProject(d));
    settle(back);
    expect(grownOf(back)[0]).toMatchObject({ kind: 'finger', slant: true, angle: 60 });
    expect(back.order.map((id) => back.panels[id].mitre)).toEqual(d.order.map((id) => d.panels[id].mitre));
  });
});
