// Divider joints that clash (DIVIDER_JOINTS_PLAN.md): every flap of a box with dividers, folded in 3D, must lie
// clear of every other board and flap, and a half-lap's slot must stay an open slot in the cut piece, on every
// material and layout and every kind the Dividers list offers.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import '../src/templates/registry';
import * as ops from '../src/model/ops';
import { MATERIALS, tOf } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { flapMatrix, foldDisplay } from '../src/views/foldView';
import { frameMatrix, faceZ, panelShape } from '../src/views/three-geom';
import { pointInPolygon } from '../src/geom/vec';
import { buildPieces } from '../src/model/pieces';
import { flapsThroughBoards } from '../src/model/foldChecks';
import { validate } from '../src/model/validate';
import { settle } from './qa/promises';
import type { Connection, Design, Flap3d, P2 } from '../src/model/types';

const M = (id: string) => MATERIALS.find((m) => m.id === id)!;

type Solid = { name: string; owner: string; flap: boolean; inv: THREE.Matrix4; rings: { x: number; y: number }[][]; holes: { x: number; y: number }[][]; z: [number, number]; pts: THREE.Vector3[] };

/** Every board and flap of a design as a slab in 3D (folded), with points sampled inside it. */
function solids(d: Design): Solid[] {
  const r = foldDisplay(d, 1);
  const out: Solid[] = [];
  const sample = (rings: { x: number; y: number }[][], holes: { x: number; y: number }[][], z: [number, number], Mw: THREE.Matrix4) => {
    const pts: THREE.Vector3[] = [];
    const all = rings.flat();
    if (!all.length) return pts;
    const x0 = Math.min(...all.map((q) => q.x)), x1 = Math.max(...all.map((q) => q.x)), y0 = Math.min(...all.map((q) => q.y)), y1 = Math.max(...all.map((q) => q.y));
    const st = Math.max(0.5, Math.min(x1 - x0, y1 - y0) / 12);
    for (let x = x0 + st / 2; x < x1; x += st)
      for (let y = y0 + st / 2; y < y1; y += st) if (rings.some((rg) => pointInPolygon({ x, y }, rg)) && !holes.some((h) => pointInPolygon({ x, y }, h))) pts.push(new THREE.Vector3(x, y, (z[0] + z[1]) / 2).applyMatrix4(Mw));
    return pts;
  };
  for (const id of d.order) {
    const p = d.panels[id];
    if (!p) continue;
    const sh = panelShape(d, p);
    const Mw = (r.xf.get(id) ?? new THREE.Matrix4()).clone().multiply(frameMatrix(p.frame));
    const z = faceZ(p, tOf(d, id));
    out.push({ name: `board ${id}`, owner: id, flap: false, inv: Mw.clone().invert(), rings: sh.rings, holes: sh.holes, z, pts: sample(sh.rings, sh.holes, z, Mw) });
  }
  for (const c of Object.values(d.connections))
    (c.geom?.flaps3d ?? []).forEach((f: Flap3d, i) => {
      const Mw = flapMatrix(d, f, r.xf, 1);
      const fr = f.frame ?? d.panels[f.panelId]?.frame;
      if (!fr) return;
      const z: [number, number] = fr.side === 1 ? [f.z0, f.z1] : [-f.z1, -f.z0];
      out.push({ name: `flap ${c.kind} ${c.id}#${i} (of ${f.owner ?? f.panelId})`, owner: f.owner ?? f.panelId, flap: true, inv: Mw.clone().invert(), rings: [f.poly], holes: [], z, pts: sample([f.poly], [], z, Mw) });
    });
  return out;
}

/** Flaps that pass into another board or flap (a few sampled points inside it), as readable lines. */
export function flapClashes3d(d: Design): string[] {
  const S = solids(d);
  const res: string[] = [];
  const eps = 0.02;
  for (const a of S) {
    if (!a.flap) continue;
    for (const b of S) {
      if (a === b || a.owner === b.owner) continue;
      let n = 0;
      for (const w of a.pts) {
        const l = w.clone().applyMatrix4(b.inv);
        if (l.z <= b.z[0] + eps || l.z >= b.z[1] - eps) continue;
        if (!b.rings.some((rg) => pointInPolygon({ x: l.x, y: l.y }, rg))) continue;
        if (b.holes.some((h) => pointInPolygon({ x: l.x, y: l.y }, h))) continue;
        n++;
      }
      if (n > 0) res.push(`${a.name} × ${b.name}: ${n}/${a.pts.length}`);
    }
  }
  return res;
}

/** Dividers' cut pieces with a closed hole: a half-lap slot a flap closed off (a divider has none of its own). */
function closedSlots(d: Design): string[] {
  const out: string[] = [];
  for (const pc of buildPieces(d)) {
    if (!pc.panels.some((np) => d.panels[np.panelId]?.divider)) continue;
    const holes = pc.contours.filter((c) => c.op === 'cut' && c.role === 'hole');
    if (holes.length) out.push(`${pc.key}: ${holes.length} hole(s)`);
  }
  return out;
}

type Layout = { name: string; make: (d: Design, base: string) => void };
// a divider `at` mm in from a wall's inner face (the base's edge is the wall's outer face)
const lines = (divs: [number, number][]) => (d: Design, base: string) => {
  for (const [e, at] of divs) ops.addDivider(d, base, e, at + tOf(d, base), 40);
};
const LAYOUTS: Layout[] = [
  { name: 'one divider', make: lines([[0, 60]]) },
  { name: 'grid (2 + 1 crossing)', make: lines([[0, 35], [0, 72], [1, 78]]) },
  { name: 'T (one ends on another)', make: lines([[0, 60], [1, 40]]) },
  { name: '5 mm from a wall', make: lines([[0, 5]]) },
  { name: 'two 7 mm apart', make: lines([[0, 60], [0, 67]]) },
  { name: 'crossing 5 mm from a wall', make: lines([[0, 60], [1, 5]]) },
  {
    name: 'angled crossing',
    make: (d, base) => {
      ops.addDivider(d, base, 0, 55, 40);
      ops.addDividerLine(d, base, { x: 30, y: 10 }, { x: 130, y: 100 }, 40);
    },
  },
];

function openBox(m: string, layout: Layout, kind?: string, feet?: 'ends' | 'glue', walls?: string) {
  const d = ops.createDesign(M(m));
  const base = ops.addRootPanel(d, 0, 0, 160, 110);
  ops.addTray(d, base, 50);
  settle(d);
  if (walls) {
    ops.setAllJoints(d, 'base', walls as never);
    settle(d);
  }
  if (feet) ops.setDividerFeet(d, feet);
  layout.make(d, base);
  settle(d);
  if (kind) {
    ops.setAllJoints(d, 'divider', kind as never);
    settle(d);
  }
  return d;
}

const MATS = ['card-0.5', 'corr-1.6', 'corr-4', 'ply-3'];

describe('divider joints do not clash (DIVIDER_JOINTS_PLAN.md)', () => {
  for (const m of MATS)
    for (const layout of LAYOUTS)
      for (const kind of [undefined, 'glue', 'tabslot', 'slide', 'lock'])
        for (const feet of ['ends', 'glue'] as const) {
          if (feet === 'glue' && kind !== undefined && kind !== 'glue' && kind !== 'lock') continue;
          // no slit locks on plywood
          if (kind === 'lock' && m.startsWith('ply')) continue;
          it(`${m}, ${layout.name}, ${kind ?? 'default'}${feet === 'glue' ? ', feet glued too' : ''}`, () => {
            const d = openBox(m, layout, kind, feet);
            expect(flapClashes3d(d)).toEqual([]);
            expect(closedSlots(d)).toEqual([]);
            expect(flapsThroughBoards(d).map((i) => i.key)).toEqual([]);
          });
        }

  // walls cut as their own pieces and glued to the base: their foot flaps lie where the dividers' ends stand
  for (const m of ['card-0.5', 'corr-1.6', 'corr-4'])
    for (const layout of LAYOUTS)
      for (const kind of [undefined, 'tabslot', 'slide', 'lock'])
        it(`${m}, walls glued to the base, ${layout.name}, ${kind ?? 'default'}`, () => {
          const d = openBox(m, layout, kind, 'glue', 'glue');
          expect(Object.values(d.connections).some((c) => c.grown && c.kind === 'glue')).toBe(true);
          // the dividers' (the box's own corners touch where its glued walls meet: not this plan's)
          const divs = d.order.filter((id) => d.panels[id]?.divider);
          expect(flapClashes3d(d).filter((x) => divs.some((id) => x.includes(id)))).toEqual([]);
          expect(closedSlots(d)).toEqual([]);
          expect(flapsThroughBoards(d).map((i) => i.key)).toEqual([]);
        });

  for (const m of MATS)
    for (const feet of ['ends', 'glue'] as const)
      it(`${m}, the box template with 3 × 2 spaces${feet === 'glue' ? ', feet glued too' : ''}`, () => {
        const def = templateById('box')!;
        const d = generate(def, M(m), { ...defaults(def), spacesBy: 'count', nx: 3, ny: 2 });
        if (feet === 'glue') {
          ops.setDividerFeet(d, 'glue');
          settle(d);
        }
        expect(flapClashes3d(d)).toEqual([]);
        expect(closedSlots(d)).toEqual([]);
      });
});

// what the planner promises, beyond not clashing (so the checks above cannot pass by leaving flaps out)
describe('divider joints are planned round what they meet', () => {
  const card = (layout: Layout, feet?: 'ends' | 'glue') => openBox('card-0.5', layout, undefined, feet);
  const dividers = (d: Design) => d.order.filter((id) => d.panels[id]?.divider);
  const foot = (d: Design, id: string) => Object.values(d.connections).find((c) => c.a.panelId === id && c.b.panelId === d.panels[id].place?.host)!;
  const ends = (d: Design, id: string) => Object.values(d.connections).filter((c) => c.a.panelId === id && c.b.panelId !== d.panels[id].place?.host && c.kind !== 'halflap');

  it('one divider: glued at its foot and both ends', () => {
    const d = card(LAYOUTS[0]);
    const [id] = dividers(d);
    expect(foot(d, id).kind).toBe('glue');
    expect(foot(d, id).geom!.flaps3d.length).toBe(1);
    expect(ends(d, id).map((c) => [c.kind, c.geom!.flaps3d.length])).toEqual([
      ['glue', 1],
      ['glue', 1],
    ]);
  });

  it('crossed dividers are glued at their ends only by default, and say so', () => {
    const d = card(LAYOUTS[1]);
    for (const id of dividers(d)) {
      expect(foot(d, id).kind).toBe('glue');
      expect(foot(d, id).geom!.flaps3d).toEqual([]);
      expect(foot(d, id).geom!.dividerNote).toBe('endsOnly');
      for (const c of ends(d, id)) expect(c.geom!.flaps3d.length).toBeGreaterThan(0);
    }
  });

  it('glued feet too: a crossed divider’s foot flap is split at every crossing', () => {
    const d = card(LAYOUTS[1], 'glue');
    const [a, b, cross] = dividers(d);
    expect(foot(d, a).geom!.flaps3d.length).toBe(2);
    expect(foot(d, b).geom!.flaps3d.length).toBe(2);
    // the one crossing both: three stretches
    expect(foot(d, cross).geom!.flaps3d.length).toBe(3);
    for (const id of [a, b, cross]) expect(foot(d, id).geom!.dividerNote).toBeUndefined();
  });

  it('a divider ending on a tray’s corner flaps stands on them', () => {
    const d = card(LAYOUTS[3]);
    const [id] = dividers(d);
    const tW = tOf(d, d.panels[id].place!.host!);
    for (const c of ends(d, id)) {
      const depth = Math.max(...c.geom!.edges.filter((e) => e.panelId === id).flatMap((e) => e.notches.map((n) => n.depth)));
      // cut back through the wall and the corner flap on it
      expect(depth).toBeGreaterThan(tW + tOf(d, id) - 1e-6);
      expect(c.geom!.flaps3d.length).toBe(1);
    }
  });

  it('two dividers 7 mm apart fold their flaps away from each other', () => {
    const d = card(LAYOUTS[4]);
    const [a, b] = dividers(d);
    const side = (c: Connection) => c.geom!.scores[0]?.toward;
    expect(side(foot(d, a))).not.toBe(undefined);
    // standing the same way, they fold opposite ways
    expect(side(foot(d, a))).not.toBe(side(foot(d, b)));
    for (const c of ends(d, a)) for (const e of ends(d, b)) if (c.b.panelId === e.b.panelId) expect(side(c)).not.toBe(side(e));
  });

  it('plywood: two dividers’ slots in the base never meet', () => {
    const def = templateById('box')!;
    const d = generate(def, M('ply-3'), { ...defaults(def), spacesBy: 'count', nx: 3, ny: 2 });
    const slots = Object.values(d.connections).flatMap((c) => (c.geom?.holes ?? []).map((h) => ({ c: c.id, poly: h.poly, on: h.panelId })));
    const meet = (p: P2[], q: P2[]) => {
      // separating axis (both convex)
      for (const poly of [p, q])
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          const n = { x: b.y - a.y, y: a.x - b.x };
          const pr = (r: P2[]) => r.map((v) => v.x * n.x + v.y * n.y);
          const [p0, q0] = [pr(p), pr(q)];
          if (Math.max(...p0) < Math.min(...q0) + 1e-6 || Math.max(...q0) < Math.min(...p0) + 1e-6) return false;
        }
      return true;
    };
    const bad: string[] = [];
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) if (slots[i].on === slots[j].on && slots[i].c !== slots[j].c && meet(slots[i].poly, slots[j].poly)) bad.push(`${slots[i].c} × ${slots[j].c}`);
    expect(bad).toEqual([]);
  });
});

describe('the design check names a flap that still runs into a board (DIVIDER_JOINTS_PLAN.md step 6)', () => {
  it('a divider 1 mm from a 4 mm wall stands in the corner flap there: named, on the divider', () => {
    const d = openBox('corr-4', { name: 'tight', make: (x, base) => void ops.addDivider(x, base, 1, 1 + tOf(x, base), 40) });
    const div = d.order.find((id) => d.panels[id]?.divider)!;
    expect(flapClashes3d(d).length).toBeGreaterThan(0);
    const named = validate(d).filter((i) => i.key === 'val.flapThroughBoard');
    expect(named.length).toBeGreaterThan(0);
    expect(named.every((i) => i.target.id === div)).toBe(true);
  });
});
