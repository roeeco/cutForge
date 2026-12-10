// Wave 1A: view-only fold pullback & curved fillet geometry tests.
import '../src/templates/registry';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MATERIALS, tOf } from '../src/model/materials';
import { addEdgeFlap, addPolygonPanel, addRootPanel, addTray, autoConnect, createDesign, growPanel, solve } from '../src/model/ops';
import { defaults, generate, templateById } from '../src/templates/registry';
import { setRollEnds } from '../src/model/rollEnd';
import { allFoldOvers, pocketOf } from '../src/model/foldover';
import { endWalls } from '../src/model/fruitTray';
import { mainTray } from '../src/templates/structures/box';
import { STACK_CLEAR, stackTabSpan } from '../src/model/stackTab';
import { addSeamNet } from '../src/model/seamNet';
import { segDir, segInward } from '../src/model/edges';
import { boxSolid, bfsFolds, foldedSolid, lSolid } from './solids';
import { foldDisplay } from '../src/views/foldView';
import { flapOutline, panelShape, shapeKey, slabOutline } from '../src/views/three-geom';
import {
  FILLET_R_FACTOR,
  FILLET_SEGMENTS,
  buildFilletMeshGeometry,
  buildFoldFillets,
  buildFoldOverRimGeometry,
  computeFoldPullbacks,
  flapBaseEdge,
} from '../src/views/foldFillet';
import type { Panel } from '../src/model/types';

const [CARD, CORR16, CORR4, PLY] = MATERIALS;
const box = templateById('box')!;

/** Assert every vertex attribute is finite, normals are unit-length, FrontSide winding is 100% consistent, aCreaseAO is in (0, 1], and groups cover [0, 1]. */
/** A flap's bend hugs its crease: no vertex farther than `reach` from the line through its two farthest points. */
function assertTightBend(g: THREE.BufferGeometry, reach: number) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const pts = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i));
  expect(pts.length).toBeGreaterThan(0);
  const farFrom = (o: THREE.Vector3) => pts.reduce((b, p) => (p.distanceTo(o) > b.distanceTo(o) ? p : b), o);
  const B = farFrom(pts[0]), A = farFrom(B);
  const ax = B.clone().sub(A).normalize();
  for (const p of pts) {
    const v = p.clone().sub(A);
    expect(v.addScaledVector(ax, -v.dot(ax)).length()).toBeLessThan(reach);
  }
}

function assertValidFilletGeom(g: THREE.BufferGeometry, minDot = 0.9) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const norm = g.getAttribute('normal') as THREE.BufferAttribute;
  const ao = g.getAttribute('aCreaseAO') as THREE.BufferAttribute;
  expect(pos).toBeDefined();
  expect(norm).toBeDefined();
  expect(ao).toBeDefined();
  expect(pos.count).toBeGreaterThan(0);
  expect(pos.count % 3).toBe(0);
  expect(norm.count).toBe(pos.count);
  expect(ao.count).toBe(pos.count);

  for (let i = 0; i < pos.count; i++) {
    expect(Number.isFinite(pos.getX(i))).toBe(true);
    expect(Number.isFinite(pos.getY(i))).toBe(true);
    expect(Number.isFinite(pos.getZ(i))).toBe(true);
    const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
    expect(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)).toBe(true);
    expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 4);
    const a = ao.getX(i);
    expect(Number.isFinite(a)).toBe(true);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThanOrEqual(1 + 1e-6);
  }

  // Every triangle's geometric normal must align with all 3 of its vertex normals (> minDot)
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), gn = new THREE.Vector3();
  const vn = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    v0.fromBufferAttribute(pos, i);
    v1.fromBufferAttribute(pos, i + 1);
    v2.fromBufferAttribute(pos, i + 2);
    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    gn.crossVectors(e1, e2);
    expect(gn.length()).toBeGreaterThan(1e-9);
    gn.normalize();
    for (let k = 0; k < 3; k++) {
      vn.fromBufferAttribute(norm, i + k);
      expect(gn.dot(vn)).toBeGreaterThan(minDot);
    }
  }

  // Two material groups: 0 (faces) and 1 (end caps)
  expect(g.groups.length).toBe(2);
  expect(g.groups[0].materialIndex).toBe(0);
  expect(g.groups[1].materialIndex).toBe(1);
  expect(g.groups[0].count).toBeGreaterThan(0);
  expect(g.groups[1].count).toBeGreaterThan(0);
  expect(g.groups[0].count + g.groups[1].count).toBe(pos.count);
}

describe('three-geom backward compatibility & extensions', () => {
  it('panelShape(d, p) default output is 100% unchanged and extraNotches trims only when provided', () => {
    const d = createDesign(CORR16);
    const baseId = addRootPanel(d, 0, 0, 120, 80);
    addTray(d, baseId, 45);
    autoConnect(d);
    const base = d.panels[baseId];

    const plain = panelShape(d, base);
    const xs = plain.rings[0].map((q) => q.x);
    const ys = plain.rings[0].map((q) => q.y);
    expect(Math.min(...xs)).toBeCloseTo(0, 6);
    expect(Math.max(...xs)).toBeCloseTo(120, 6);
    expect(Math.min(...ys)).toBeCloseTo(0, 6);
    expect(Math.max(...ys)).toBeCloseTo(80, 6);

    const pb = computeFoldPullbacks(d);
    const trimmed = panelShape(d, base, { extraNotches: pb.extraNotches.get(baseId) });
    expect(shapeKey(trimmed)).not.toBe(shapeKey(plain));
    const txs = trimmed.rings[0].map((q) => q.x);
    const tys = trimmed.rings[0].map((q) => q.y);
    const expected = (1 + FILLET_R_FACTOR) * CORR16.thickness;
    expect(Math.min(...txs)).toBeCloseTo(expected, 4);
    expect(Math.max(...txs)).toBeCloseTo(120 - expected, 4);
    expect(Math.min(...tys)).toBeCloseTo(expected, 4);
    expect(Math.max(...tys)).toBeCloseTo(80 - expected, 4);

    // Original panelShape remains untouched (computeFoldPullbacks never mutates d)
    expect(shapeKey(panelShape(d, base))).toBe(shapeKey(plain));
  });

  it('slabOutline without skipSegments is unchanged; with skipSegments suppresses fold edges & junction verticals', () => {
    const d = createDesign(CORR16);
    const baseId = addRootPanel(d, 0, 0, 100, 60);
    addTray(d, baseId, 40);
    autoConnect(d);
    const base = d.panels[baseId];
    const pb = computeFoldPullbacks(d);

    const plain = panelShape(d, base);
    const gDefault = slabOutline(plain, 25);
    // 4 edges × 2 faces × 2 verts + 4 corner verticals × 2 verts = 24 verts
    expect(gDefault.getAttribute('position').count).toBe(24);

    // Base has all 4 edges pulled back -> skipping all 4 edges leaves 0 outer outline lines
    const trimmed = panelShape(d, base, { extraNotches: pb.extraNotches.get(baseId) });
    const gSkipped = slabOutline(trimmed, 25, pb.skipSegments.get(baseId));
    expect(gSkipped.getAttribute('position').count).toBe(0);

    // A wall has only its bottom edge (e0) folded -> 3 cut edges × 2 faces (12) + 2 top corner verticals (4) = 16 verts
    const wallId = Object.keys(d.panels).find((id) => id !== baseId)!;
    const wall = d.panels[wallId];
    const wShape = panelShape(d, wall, { extraNotches: pb.extraNotches.get(wallId) });
    const gWallFull = slabOutline(wShape, 25);
    const gWallSkip = slabOutline(wShape, 25, pb.skipSegments.get(wallId));
    expect(gWallSkip.getAttribute('position').count).toBeLessThan(gWallFull.getAttribute('position').count);
    expect(gWallSkip.getAttribute('position').count).toBeGreaterThan(0);

    gDefault.dispose();
    gSkipped.dispose();
    gWallFull.dispose();
    gWallSkip.dispose();
  });

  it('flapOutline draws cut edges and skips hinged base edge for both side = +1 and side = -1', () => {
    const d = createDesign(CARD);
    const id = addRootPanel(d, 0, 0, 80, 50);
    const p = d.panels[id];
    const poly = [
      { x: 0, y: 0 },
      { x: 8, y: 12 },
      { x: 72, y: 12 },
      { x: 80, y: 0 },
    ];
    for (const side of [1, -1] as const) {
      const panel: Panel = { ...p, frame: { ...p.frame, side } };
      const full = flapOutline(poly, panel, 0.5, 1.0);
      const skipped = flapOutline(poly, panel, 0.5, 1.0, [poly[0], poly[3]]);
      // Full: 4 edges × 2 faces × 2 verts + 4 sharp corners × 2 verts = 24
      expect(full.getAttribute('position').count).toBe(24);
      // Skipped: 3 cut edges × 2 faces × 2 verts + 2 far corners × 2 verts = 16
      expect(skipped.getAttribute('position').count).toBe(16);
      const pos = skipped.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i);
        if (side === 1) expect(z === 0.5 || z === 1.0).toBe(true);
        else expect(z === -1.0 || z === -0.5).toBe(true);
      }
      full.dispose();
      skipped.dispose();
    }
  });
});

describe('computeFoldPullbacks across design families', () => {
  it('handles corrugated box (grown 90° folds)', () => {
    const d = generate(box, CORR16, { ...defaults(box), lid: 'none', width: 140, depth: 100, height: 50 });
    const pb = computeFoldPullbacks(d);
    const baseId = d.trays[mainTray(d)!].baseId;
    const baseNotches = pb.extraNotches.get(baseId);
    expect(baseNotches).toBeDefined();
    expect(Object.keys(baseNotches!).sort()).toEqual(['e0', 'e1', 'e2', 'e3']);
    const t = CORR16.thickness;
    for (const e of ['e0', 'e1', 'e2', 'e3']) {
      expect(baseNotches![e][0].depth).toBeCloseTo((1 + FILLET_R_FACTOR) * t, 4);
    }
    // Every wall pulls back its bottom e0 by 0.35 * t
    for (const id of d.order) {
      if (id === baseId) continue;
      const wn = pb.extraNotches.get(id);
      expect(wn?.e0?.[0].depth).toBeCloseTo(FILLET_R_FACTOR * t, 4);
    }
  });

  it('handles card tuck-snap carton (lid + walls)', () => {
    const d = generate(box, CARD, { ...defaults(box), lid: 'hinged', width: 100, depth: 70, height: 45 });
    const pb = computeFoldPullbacks(d);
    expect(pb.extraNotches.size).toBeGreaterThanOrEqual(5);
    expect(pb.skipSegments.size).toBeGreaterThanOrEqual(5);
  });

  it('handles rolled-end fold-over tray (depth = t on rim edges)', () => {
    const d = generate(box, CORR16, { ...defaults(box), lid: 'hinged', width: 160, depth: 110, height: 45 });
    expect(setRollEnds(d, mainTray(d)!)).toBe(true);
    const fos = allFoldOvers(d);
    expect(fos.length).toBe(2);
    const pb = computeFoldPullbacks(d);
    for (const { panelId, g } of fos) {
      const n = pb.extraNotches.get(panelId)?.[g.liner.e.key];
      expect(n?.length).toBeGreaterThan(0);
      expect(n![0].depth).toBeCloseTo(CORR16.thickness, 4);
    }
  });

  it('handles hinged tray corner (!grown && kind === fold && hingeOf)', () => {
    // L-shaped tray of height 20 mm automatically hinges the closing wall on its neighbour corner
    const d = createDesign(CARD);
    const base = addPolygonPanel(d, 0, 0, [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 100 },
      { x: 0, y: 100 },
    ])!;
    addTray(d, base, 20);
    autoConnect(d);
    const hinged = Object.values(d.connections).find((c) => !c.grown && c.kind === 'fold' && c.hingeOf);
    expect(hinged).toBeDefined();

    const pb = computeFoldPullbacks(d);
    const nA = pb.extraNotches.get(hinged!.a.panelId)?.[hinged!.a.edge];
    const nB = pb.extraNotches.get(hinged!.b.panelId)?.[hinged!.b.edge];
    expect(nA?.length).toBeGreaterThan(0);
    expect(nB?.length).toBeGreaterThan(0);
    expect(nA![0].depth).toBeCloseTo((1 + FILLET_R_FACTOR) * CARD.thickness, 4);
    expect(nB![0].depth).toBeCloseTo((1 + FILLET_R_FACTOR) * CARD.thickness, 4);
  });

  it('handles polyhedron c.seam convex (90°) and reflex (270°) folds on L-prism', () => {
    const P = lSolid();
    const reflexEdge = Object.values(P.edges).find((e) => Math.abs(e.dihedral - 270) < 1e-3)!;
    expect(reflexEdge).toBeDefined();
    // Build a spanning tree seeded with the 270° reflex edge so it becomes a seam fold
    const seen = new Set<string>([reflexEdge.a, reflexEdge.b]);
    const folds = new Set<string>([reflexEdge.key]);
    const queue = [reflexEdge.a, reflexEdge.b];
    const allEdges = Object.values(P.edges);
    while (queue.length) {
      const f = queue.shift()!;
      for (const e of allEdges) {
        if (e.a !== f && e.b !== f) continue;
        const o = e.a === f ? e.b : e.a;
        if (seen.has(o)) continue;
        seen.add(o);
        folds.add(e.key);
        queue.push(o);
      }
    }
    const d = createDesign(CARD);
    addSeamNet(d, P, { folds });
    solve(d);

    const seamFolds = Object.values(d.connections).filter((c) => !c.grown && c.kind === 'fold' && c.seam && c.hingeOf);
    const reflexFold = seamFolds.find((c) => c.angle > 185);
    const convexFold = seamFolds.find((c) => c.angle < 175);
    expect(reflexFold).toBeDefined();
    expect(convexFold).toBeDefined();

    const pb = computeFoldPullbacks(d);
    // Reflex 270°: Lt = r / tan(45°) = 0.35 * t
    const rn = pb.extraNotches.get(reflexFold!.a.panelId)?.[reflexFold!.a.edge];
    expect(rn?.length).toBeGreaterThan(0);
    expect(rn![0].depth).toBeCloseTo(FILLET_R_FACTOR * CARD.thickness, 4);
    // Convex 90°: Lt = (r + t) / tan(45°) = 1.35 * t
    const cn = pb.extraNotches.get(convexFold!.a.panelId)?.[convexFold!.a.edge];
    expect(cn?.length).toBeGreaterThan(0);
    expect(cn![0].depth).toBeCloseTo((1 + FILLET_R_FACTOR) * CARD.thickness, 4);
  });

  it('excludes plywood living-hinge bands (bandOf !== null)', () => {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 120, 80);
    growPanel(d, base, 'e0', { height: 50, angle: 90, dir: 'up', kind: 'fold' });
    solve(d);
    const pb = computeFoldPullbacks(d);
    expect(pb.extraNotches.size).toBe(0);
    expect(pb.skipSegments.size).toBe(0);
  });

  it('splits fold-over pullback around fruit tray stackTab (FEFCO 0435)', () => {
    const d = generate(box, CORR16, { ...defaults(box), lid: 'none', double: 'sides', stackTab: 'center', width: 160, depth: 110, height: 45 });
    const tId = mainTray(d)!;
    const ends = endWalls(d, tId);
    expect(ends.length).toBe(2);
    const pb = computeFoldPullbacks(d);
    for (const id of ends) {
      const p = d.panels[id];
      const tab = stackTabSpan(p, 'e2')!;
      expect(tab).not.toBeNull();
      const notches = pb.extraNotches.get(id)?.e2 ?? [];
      // Must be split into 2 segments: left of tab - STACK_CLEAR and right of tab + STACK_CLEAR
      expect(notches.length).toBe(2);
      expect(notches[0].s1).toBeCloseTo(tab[0] - STACK_CLEAR, 4);
      expect(notches[1].s0).toBeCloseTo(tab[1] + STACK_CLEAR, 4);
      // Verify panelShape keeps the stacking tab intact above p.h
      const shape = panelShape(d, p, { extraNotches: pb.extraNotches.get(id) });
      const maxY = Math.max(...shape.rings.flat().map((q) => q.y));
      expect(maxY).toBeCloseTo(p.h + p.stackTab!.h, 4);
    }
  });
});

describe('buildFilletMeshGeometry', () => {
  it('builds exact G1 smooth 90° bend with FrontSide winding, unit normals, aCreaseAO, and 2 groups for both side = +1 and side = -1', () => {
    const t = 1.6;
    const r = FILLET_R_FACTOR * t;
    const Ro = r + t;

    for (const side of [1, -1] as const) {
      // Panel A lies in XZ plane at y = 0 (outer) to y = side*t (inner), pulled back to x = Ro
      // Panel B lies in YZ plane at x = 0 (outer) to x = side*t (inner), pulled back to y = side*Ro
      const s = side;
      const A0_out = new THREE.Vector3(Ro, 0, 0);
      const A1_out = new THREE.Vector3(Ro, 0, 50);
      const A0_in = new THREE.Vector3(Ro, s * t, 0);
      const A1_in = new THREE.Vector3(Ro, s * t, 50);
      const TA = new THREE.Vector3(-1, 0, 0);

      const B0_out = new THREE.Vector3(0, s * Ro, 0);
      const B1_out = new THREE.Vector3(0, s * Ro, 50);
      const B0_in = new THREE.Vector3(t, s * Ro, 0);
      const B1_in = new THREE.Vector3(t, s * Ro, 50);
      const TB = new THREE.Vector3(0, s, 0);

      const colA = new THREE.Color('#d8e8cc');
      const colB = new THREE.Color('#f6f2ea');
      const { geom, apexLine } = buildFilletMeshGeometry({
        A0_out,
        A1_out,
        A0_in,
        A1_in,
        TA,
        B0_out,
        B1_out,
        B0_in,
        B1_in,
        TB,
        steps: FILLET_SEGMENTS,
        concavity: 1,
        colorA: colA,
        colorB: colB,
      });

      assertValidFilletGeom(geom, 0.9);
      expect(geom.getAttribute('color')).toBeDefined();

      // Verify exact G1 boundary matching at u = 0 (panel A) and u = 1 (panel B)
      const pos = geom.getAttribute('position') as THREE.BufferAttribute;
      const norm = geom.getAttribute('normal') as THREE.BufferAttribute;
      const ao = geom.getAttribute('aCreaseAO') as THREE.BufferAttribute;
      const faceCount = geom.groups[0].count;

      const expectedNA_out = new THREE.Vector3(0, -s, 0);
      const expectedNB_out = new THREE.Vector3(-1, 0, 0);
      let matchedA = 0, matchedB = 0;
      let minAO = Infinity, maxAO = -Infinity;
      const pt = new THREE.Vector3(), nm = new THREE.Vector3();
      for (let i = 0; i < faceCount; i++) {
        pt.fromBufferAttribute(pos, i);
        nm.fromBufferAttribute(norm, i);
        const a = ao.getX(i);
        minAO = Math.min(minAO, a);
        maxAO = Math.max(maxAO, a);
        if (pt.distanceTo(A0_out) < 1e-4) {
          expect(nm.dot(expectedNA_out)).toBeCloseTo(1, 5);
          expect(a).toBeCloseTo(1, 5);
          matchedA++;
        }
        if (pt.distanceTo(B0_out) < 1e-4) {
          expect(nm.dot(expectedNB_out)).toBeCloseTo(1, 5);
          expect(a).toBeCloseTo(1, 5);
          matchedB++;
        }
      }
      expect(matchedA).toBeGreaterThan(0);
      expect(matchedB).toBeGreaterThan(0);
      // Inner concave valley darkens down near 0.78 while outer face stays 1.0
      expect(maxAO).toBeCloseTo(1.0, 4);
      expect(minAO).toBeLessThan(0.84);
      expect(minAO).toBeGreaterThan(0.75);

      // Apex line spans z = 0..50 at the outer bend crest
      expect(apexLine[0].distanceTo(apexLine[1])).toBeCloseTo(50, 3);
      geom.dispose();
    }
  });
});

describe('buildFoldFillets across fold states & flap filtering', () => {
  it('builds valid fillets with zero NaNs at foldT = 0, 0.5, 1 for corrugated box, L-prism, and shaped flaps', () => {
    const boxD = generate(box, CORR16, { ...defaults(box), lid: 'hinged', width: 120, depth: 90, height: 45 });
    const lD = foldedSolid(lSolid(), CARD);
    // Design with a shaped edge flap (tuck at 90°)
    const flapD = createDesign(CARD);
    const rootId = addRootPanel(flapD, 0, 0, 80, 50);
    addEdgeFlap(flapD, rootId, 'e2', { shape: 'tuck', len: 18 });
    solve(flapD);

    for (const d of [boxD, lD, flapD]) {
      const pb = computeFoldPullbacks(d);
      for (const foldT of [0, 0.5, 1]) {
        const { xf } = foldDisplay(d, foldT);
        const items = buildFoldFillets(d, xf, foldT, undefined, pb);
        if (d !== flapD) expect(items.length).toBeGreaterThan(0);
        // a lone tuck flap: nothing while flat, its bend (the board rolled over its edge) once turned
        else if (foldT === 0) expect(items.length).toBe(0);
        for (const it of items) {
          if (it.key.startsWith('flap:')) assertTightBend(it.geom, 2.5 * tOf(d, it.panelA));
          assertValidFilletGeom(it.geom, 0.9);
          expect(Number.isFinite(it.apexLine[0].x)).toBe(true);
          expect(Number.isFinite(it.apexLine[1].z)).toBe(true);
          it.geom.dispose();
        }
      }
    }
  });

  it('skips secondary slit-lock tongues and roll-end side ears; closed flaps get only tight bends', () => {
    // 1. Slit-lock polyhedron: each lock connection has 1 main flap + 1+ secondary tongues in flaps3d
    const dLock = createDesign(CARD);
    const P = boxSolid(60, 60, 60);
    addSeamNet(dLock, P, { folds: bfsFolds(P), seam: () => 'lock' });
    solve(dLock);
    const lockConns = Object.values(dLock.connections).filter((c) => c.kind === 'lock');
    expect(lockConns.length).toBeGreaterThan(0);
    const totalFlaps3d = lockConns.reduce((s, c) => s + (c.geom?.flaps3d.length ?? 0), 0);
    // Lock connections emit > 1 flap3d each (main flap + tongue(s))
    expect(totalFlaps3d).toBeGreaterThan(lockConns.length);

    // flapBaseEdge identifies exactly 1 direct hinged flap per lock connection (secondary tongues skipped)
    const directLockFlaps = lockConns.reduce(
      (s, c) => s + (c.geom?.flaps3d.filter((f) => flapBaseEdge(dLock, f) !== null).length ?? 0),
      0,
    );
    expect(directLockFlaps).toBe(lockConns.length);

    const { xf: xfLock } = foldDisplay(dLock, 1);
    const lockFillets = buildFoldFillets(dLock, xfLock, 1);
    // Un-trimmed lock flaps overlap their owner panels at the crease, so zero penetrating flap fillets are emitted
    expect(lockFillets.filter((x) => x.key.startsWith('flap:')).length).toBe(0);
    expect(lockFillets.length).toBeGreaterThan(0);
    for (const x of lockFillets) {
      assertValidFilletGeom(x.geom, 0.9);
      x.geom.dispose();
    }

    // 2. Roll-end mailer: lid closure has tuck lip + 2 dust flaps + 2 secondary roll ears on side walls
    const dRoll = generate(box, CORR16, { ...defaults(box), lid: 'hinged', width: 160, depth: 110, height: 45 });
    expect(setRollEnds(dRoll, mainTray(dRoll)!)).toBe(true);
    const closeConn = Object.values(dRoll.connections).find((c) => c.kind === 'closure')!;
    expect(closeConn.geom!.flaps3d.length).toBeGreaterThanOrEqual(4);
    const directRollFlaps = closeConn.geom!.flaps3d.filter((f) => flapBaseEdge(dRoll, f) !== null).length;
    // Secondary ears (perpendicular / away from lid hinge) are excluded by flapBaseEdge
    expect(directRollFlaps).toBeLessThan(closeConn.geom!.flaps3d.length);
    expect(directRollFlaps).toBeGreaterThanOrEqual(1);

    const { xf: xfRoll } = foldDisplay(dRoll, 1);
    const rollFillets = buildFoldFillets(dRoll, xfRoll, 1);
    // closed, a closure flap's bend is only the board rolled over its lid's edge
    for (const x of rollFillets.filter((x) => x.key.startsWith(`flap:${closeConn.id}:`))) assertTightBend(x.geom, 2.5 * tOf(dRoll, x.panelA));
    expect(rollFillets.length).toBeGreaterThan(0);
    for (const x of rollFillets) {
      assertValidFilletGeom(x.geom, 0.9);
      x.geom.dispose();
    }
  });

  it('4 mm hinged-lid corrugated box at closed pose (foldT = 1) emits only tight flap bends', () => {
    const d4 = generate(box, CORR4, { ...defaults(box), lid: 'hinged', width: 120, depth: 90, height: 45 });
    const pb = computeFoldPullbacks(d4);
    const { xf } = foldDisplay(d4, 1);
    const items = buildFoldFillets(d4, xf, 1, undefined, pb);

    // Panel-to-panel folds (4 base-to-wall + back-wall-to-lid) still get smooth curved fillets
    const panelFillets = items.filter((x) => !x.key.startsWith('flap:'));
    expect(panelFillets.length).toBeGreaterThanOrEqual(5);

    // Every flap on the 4 mm closed-lid box (glue flaps, tuck lip, dust flaps) lies tight at its owner's edge:
    // its bend, where it has one, is only the board rolled over that edge
    for (const x of items.filter((x) => x.key.startsWith('flap:'))) assertTightBend(x.geom, 2.5 * tOf(d4, x.panelA));

    for (const it of items) {
      assertValidFilletGeom(it.geom, 0.9);
      it.geom.dispose();
    }
  });
});

describe('buildFoldOverRimGeometry', () => {
  it('builds smooth valid geometry at foldT = 0, 0.5, 1 for both pocket = 0 and pocket > 0, aligned with swing', () => {
    // Rolled-end mailer has pocket > 0 (corner flaps tucked between wall and liner)
    const dPocket = generate(box, CORR16, { ...defaults(box), lid: 'hinged', width: 160, depth: 110, height: 45 });
    expect(setRollEnds(dPocket, mainTray(dPocket)!)).toBe(true);
    const foPocket = allFoldOvers(dPocket)[0];
    const pPocket = dPocket.panels[foPocket.panelId];
    const tPocket = tOf(dPocket, pPocket.id);
    expect(pocketOf(dPocket, pPocket)).toBeGreaterThan(0);

    // Fruit tray with stackTab has split rim
    const dTab = generate(box, CORR16, { ...defaults(box), lid: 'none', double: 'sides', stackTab: 'center', width: 160, depth: 110, height: 45 });
    const foTab = allFoldOvers(dTab)[0];
    const pTab = dTab.panels[foTab.panelId];
    const tTab = tOf(dTab, pTab.id);

    // Zero-pocket fold-over (open tray with rolled wall, no corner flaps on inner face)
    const dZero = createDesign(CORR16);
    const base = addRootPanel(dZero, 0, 0, 120, 80);
    const wRes = growPanel(dZero, base, 'e0', { height: 45, angle: 90, dir: 'up', kind: 'fold' })!;
    dZero.panels[wRes.panelId].foldOvers = [{ id: 'fo1', edge: 'e2', depth: null, lock: 'glue', locks: null, lockDepth: null }];
    solve(dZero);
    const foZero = allFoldOvers(dZero)[0];
    const pZero = dZero.panels[foZero.panelId];
    const tZero = tOf(dZero, pZero.id);
    expect(pocketOf(dZero, pZero)).toBe(0);

    for (const [label, p, fo, t] of [
      ['pocket > 0', pPocket, foPocket.g, tPocket],
      ['pocket === 0', pZero, foZero.g, tZero],
      ['stackTab split', pTab, foTab.g, tTab],
    ] as const) {
      // At foldT = 0: empty valid geometry (wall & liner touch flush)
      const g0 = buildFoldOverRimGeometry(p, fo, t, 0);
      expect(g0.getAttribute('position').count, `${label} foldT=0`).toBe(0);
      g0.dispose();

      // At foldT = 0.5 and 1: smooth valid geometry with FrontSide winding & 2 groups
      for (const foldT of [0.5, 1]) {
        const g = buildFoldOverRimGeometry(p, fo, t, foldT);
        assertValidFilletGeom(g, 0.9);

        // Verify rim's swung end touches exact swung liner outer corner
        const { e, r0, z0 } = fo.liner;
        const dir = segDir(e), inw = segInward(e);
        const side = p.frame.side;
        const r = (z0 + t) / 2;
        const pivot = new THREE.Vector3(e.a.x + inw.x * t, e.a.y + inw.y * t, side * r);
        const axis = new THREE.Vector3(inw.y * side, -inw.x * side, 0).normalize();
        const th = (1 - foldT) * Math.PI;
        const swing = new THREE.Matrix4()
          .makeTranslation(pivot.x, pivot.y, pivot.z)
          .multiply(new THREE.Matrix4().makeRotationAxis(axis, th))
          .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
        const expectedSwung = new THREE.Vector3(e.a.x + dir.x * r0 + inw.x * t, e.a.y + dir.y * r0 + inw.y * t, side * (z0 + t)).applyMatrix4(swing);

        const pos = g.getAttribute('position') as THREE.BufferAttribute;
        let minDist = Infinity;
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          minDist = Math.min(minDist, v.distanceTo(expectedSwung));
        }
        expect(minDist, `${label} foldT=${foldT}`).toBeLessThan(1e-3);
        g.dispose();
      }
    }
  });
});
