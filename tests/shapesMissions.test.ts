import { beforeAll, describe, expect, it } from 'vitest';
import { kernel, kernelNow } from '../src/sculpt/kernel';
import { addShape, duplicateShapes, groupShapes, moveShapes, primitiveShape, setHole } from '../src/sculpt/ops';
import { mirrorShapes } from '../src/sculpt/arrange';
import { solidKey } from '../src/sculpt/build';
import {
  DEFAULT_SHAPES_MISSIONS,
  MORE_SHAPES_MISSIONS,
  maskedStatsFor,
  SHAPES_MISSION_METAS,
  startShapesMission,
} from '../src/sculpt/missionDefs';
import { MISSION_ART_IDS } from '../src/sculpt/ui/MissionArtSvg';
import { evaluateMathAnswer, shapesMissionState, weightBudgetRange } from '../src/sculpt/missions';
import { computeSculptStats } from '../src/sculpt/stats';
import { CARDSTOCK_MATERIAL, MATERIALS } from '../src/model/materials';
import { longestCutPlanEdgeMm } from '../src/model/ruler';
import { parseProject, serializeProject } from '../src/model/serialize';
import { shapePolyhedron, autoFacets, DEFAULT_FACETS } from '../src/sculpt/polyhedron';
import { unfold } from '../src/model/unfold';
import { reassemble, unfoldFlaps, unfoldSpecOf } from '../src/model/reassemble';
import { blocking, fixAll } from '../src/easy/fix';
import { validate } from '../src/model/validate';
import { isOpenKey } from '../src/make/faces';
import type { Design, MakeSpec } from '../src/model/types';

beforeAll(async () => {
  await kernel();
});

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;

function solveMath(d: Design, answer: string) {
  const k = kernelNow()!;
  const st = shapesMissionState(k, d)!;
  const res = evaluateMathAnswer(st.math.def, answer, st.ctx);
  expect(res.ok, `${d.mission?.id} answer=${answer} -> ${res.feedbackKey}`).toBe(true);
  d.mission!.answers = { ...(d.mission!.answers ?? {}), math: answer };
  d.mission!.solved = [...new Set([...(d.mission!.solved ?? []), 'math'])];
}

function makeFolded(d: Design, opts: { applyFixes?: boolean } = {}) {
  const k = kernelNow()!;
  const as = d.material.kind === 'plywood' ? 'boards' : 'fold';
  const P = shapePolyhedron(
    k,
    d.sculpt!,
    (s) => autoFacets(s, as, d.material) ?? (as === 'fold' ? DEFAULT_FACETS.card : DEFAULT_FACETS.boards),
  );
  const open = Object.keys(P.faces).filter((key) => isOpenKey(d, key));
  const spec: MakeSpec = {
    as,
    shapeKey: solidKey(d.sculpt!),
    ...(open.length ? { open } : {}),
  };
  const us = unfoldSpecOf(d, d.material, spec, P);
  const flaps = unfoldFlaps(P, d.material, spec);
  const u = unfold(P, { ...us, flap: (e) => flaps[e.key] ?? 0 });
  reassemble(d, P, spec, u);
  d.outcome = as === 'fold' ? 'fold' : 'boards';
  if (opts.applyFixes !== false) {
    fixAll(d);
  }
  expect(d.order.length).toBeGreaterThan(0);
  const blockers = validate(d).filter(blocking);
  expect(blockers.map((b) => b.key), `${d.mission?.id} blockers in ${d.material.id}`).toEqual([]);
}

function openFaceByNormal(d: Design, pred: (n: [number, number, number]) => boolean) {
  const k = kernelNow()!;
  const P = shapePolyhedron(k, d.sculpt!, (s) => autoFacets(s, 'fold', d.material) ?? DEFAULT_FACETS.card);
  const f = Object.values(P.faces).find((x) => pred(x.n));
  expect(f, 'expected face matching normal').toBeDefined();
  const ref = f!.key.split('|')[0];
  d.faces = { ...(d.faces ?? {}), [ref]: { state: 'open' } };
}

describe('Shapes math missions (8 default Elem/JrHigh + 7 More STEM, all in Cardstock 0.5 mm)', () => {
  it('partitions 8 default missions (4 elem, 4 jrHigh) and 7 more missions, every one with a symbolic SVG', () => {
    expect(SHAPES_MISSION_METAS).toHaveLength(15);
    expect(DEFAULT_SHAPES_MISSIONS).toHaveLength(8);
    expect(DEFAULT_SHAPES_MISSIONS.filter((m) => m.level === 'elementary')).toHaveLength(4);
    expect(DEFAULT_SHAPES_MISSIONS.filter((m) => m.level === 'juniorHigh')).toHaveLength(4);
    expect(MORE_SHAPES_MISSIONS).toHaveLength(7);
    for (const m of SHAPES_MISSION_METAS) {
      expect(MISSION_ART_IDS.has(m.id), `missing SVG for ${m.id}`).toBe(true);
    }
  });

  it('defaults every mission to Cardstock 0.5 mm with a blank canvas and 0 stars', () => {
    const k = kernelNow()!;
    expect(CARDSTOCK_MATERIAL.id).toBe('card-0.5');
    for (const meta of SHAPES_MISSION_METAS) {
      const d = startShapesMission(meta.id);
      expect(d.material.id).toBe('card-0.5');
      expect(d.kind).toBe('waffle');
      expect(d.sculpt!.order).toHaveLength(0);
      const st = shapesMissionState(k, d)!;
      expect(st.stars).toBe(0);
      expect(st.done).toBe(false);
    }
  });

  it('D1. The Rice Cup (Elem): single open-top 250 cm³ cardstock cup + matching mL + foldTested', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-rice-cup');
    // 100 x 50 x 50 mm = 250 cm³
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 100, d: 50 }, 50));
    openFaceByNormal(d, (n) => n[1] > 0.9);
    makeFolded(d);
    solveMath(d, '250');
    d.mission!.foldTested = true;

    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);

    const reloaded = parseProject(serializeProject(d));
    expect(reloaded.mission?.foldTested).toBe(true);
  });

  it('D2. My Geometric House (Elem): stacked box + roof + open bottom + exact panel count', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-geo-house');
    const base = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 80, d: 60 }, 50));
    const top = addShape(d, primitiveShape('roof', { x: 0, z: 0, w: 80, d: 60 }, 30));
    moveShapes(d, [top], [0, 50, 0]);
    groupShapes(d, [base, top]);
    openFaceByNormal(d, (n) => n[1] < -0.9);
    makeFolded(d);

    solveMath(d, String(d.order.length));
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('D3. Mirror-Twin Sculpture (Elem): asymmetric L-half mirrored via mirrorShapes(group)', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-mirror-twins');
    // Half 1: asymmetric L made of 2 touching boxes (total = 60 cm³)
    const a1 = addShape(d, primitiveShape('box', { x: -45, z: 0, w: 30, d: 40 }, 40)); // 48 cm³
    const a2 = addShape(d, primitiveShape('box', { x: -45, z: 0, w: 15, d: 40 }, 20)); // 12 cm³
    moveShapes(d, [a2], [-7.5, 40, 0]);
    const g1 = groupShapes(d, [a1, a2])!;
    // Duplicate half 1, shift beside it, and mirror the GROUP across X!
    const [g2] = duplicateShapes(d, [g1], [90, 0, 0]);
    mirrorShapes(d, [g2], 0);
    makeFolded(d);

    const st0 = shapesMissionState(k, d)!;
    expect(st0.ctx.mirrorSymmetric).toBe(true);
    const halfVol = st0.ctx.stats.total!.volumeCm3 / 2;
    solveMath(d, halfVol.toFixed(1));
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('D4. Paper Budget Tower (Elem): stacked ≥ 120 mm, SA ≤ 450 cm², 3D ruler height + check-in', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-paper-tower');
    const b1 = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 45, d: 45 }, 65));
    const b2 = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 45, d: 45 }, 65));
    moveShapes(d, [b2], [0, 65, 0]);
    groupShapes(d, [b1, b2]);
    makeFolded(d);
    d.mission!.ruler = { max3d: 130, readings3d: [{ dist: 130, a: [0, 0, 0], b: [0, 130, 0] }] };

    solveMath(d, '130');
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('D5. The Slanted Roof (Jr High): resized roof slant via Pythagoras (ridge along X over depth D)', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-slanted-roof');
    // w=80, d=60, h=40 -> half depth = 30 -> slant = sqrt(30^2 + 40^2) = 50 mm
    addShape(d, primitiveShape('roof', { x: 0, z: 0, w: 80, d: 60 }, 40));
    makeFolded(d);
    d.mission!.ruler = { max3d: 50, readings3d: [{ dist: 50, a: [0, 40, 0], b: [0, 0, 30] }] };

    solveMath(d, '50');
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('D6. Two Wedges Make a Box (Jr High): matching wedge pair + sloped edge ruler + half volume', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-two-wedges');
    // 60 x 50 x 40 mm wedge -> vol = 60 cm³ each (120 cm³ total), sloped edge = hypot(50, 40) = 64.03 mm
    const w1 = addShape(d, primitiveShape('wedge', { x: -40, z: 0, w: 60, d: 50 }, 40));
    const w2 = addShape(d, primitiveShape('wedge', { x: 40, z: 0, w: 60, d: 50 }, 40));
    groupShapes(d, [w1, w2]);
    makeFolded(d);
    const diag = Math.hypot(50, 40);
    d.mission!.ruler = { max3d: diag, readings3d: [{ dist: diag, a: [0, 0, 0], b: [0, 40, 50] }] };

    solveMath(d, '60');
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('D7. The Paper-Saver Package (Jr High): volume ≥ 500, SA ≤ 400, Make & 8x choice', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-packaging-engineer');
    // Cube 80x80x80 mm -> V = 512 cm³, SA = 384 cm²
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 80, d: 80 }, 80));
    makeFolded(d);

    const st0 = shapesMissionState(k, d)!;
    expect(evaluateMathAnswer(st0.math.def, '4x', st0.ctx).feedbackKey).toBe('math.fb.wrongChoice');
    solveMath(d, '8x');
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('D8. The Ribbon Shortcut (Jr High): non-cube box + matching 2D unfolded diagonal', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-ribbon-shortcut');
    // 60 x 50 x 40 mm -> unfolded (W+D, H) = sqrt(110^2 + 40^2) = 117.05 mm
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 50 }, 40));
    makeFolded(d);
    const diag = Math.hypot(60 + 50, 40);
    d.mission!.ruler = { max2d: diag, readings2d: [{ dist: diag, a: { x: 0, y: 0 }, b: { x: 110, y: 40 } }] };

    solveMath(d, diag.toFixed(1));
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('M9. Exact Half-Liter: validates volume, bounds, make, base-area check-in & directional feedback', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-half-liter');
    // 100 x 100 x 50 mm = 500 cm³, base area = 100 cm²
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 100, d: 100 }, 50));
    makeFolded(d);

    const st0 = shapesMissionState(k, d)!;
    expect(evaluateMathAnswer(st0.math.def, '1000', st0.ctx).feedbackKey).toBe('math.fb.tooHighUnits');
    expect(evaluateMathAnswer(st0.math.def, '120', st0.ctx).feedbackKey).toBe('math.fb.tooHigh');
    expect(evaluateMathAnswer(st0.math.def, '80', st0.ctx).feedbackKey).toBe('math.fb.tooLow');

    solveMath(d, '100');
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('M10. Weight Budget: masks Mass until Predict-then-Verify check-in is solved (sticky)', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-weight-budget');
    expect(maskedStatsFor(d).has('mass')).toBe(true);

    // Cardstock density 0.7 g/cm³, range 160-200 g -> 250 cm³ = 175 g
    expect(weightBudgetRange(CARD)).toEqual({ min: 160, max: 200 });
    const box = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 100, d: 70 }, 40)); // 280 cm³ -> 196 g
    makeFolded(d);

    const before = shapesMissionState(k, d)!;
    expect(before.stars).toBe(1);
    expect(maskedStatsFor(d).has('mass')).toBe(true);

    solveMath(d, '196');
    expect(maskedStatsFor(d).has('mass')).toBe(false);

    // Sticky: resizing slightly after solving keeps math unlocked & solved
    moveShapes(d, [box], [0, 0, 0]);
    d.sculpt!.shapes[box].size = [90, 40, 70]; // 252 cm³ -> 176.4 g (still in 160-200 g)
    makeFolded(d);
    const after = shapesMissionState(k, d)!;
    expect(after.stars).toBe(3);
    expect(after.done).toBe(true);
  });

  it('M11. Carve Out the Core: verifies hole removal percentage and removed volume math in Cardstock', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-carve-core');
    // Outer 100x100x40 = 400 cm³, hole 60x60x40 (made taller so it punches cleanly) = 144 cm³ (36%)
    const outer = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 100, d: 100 }, 40));
    const hole = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 60, d: 60 }, 60));
    moveShapes(d, [hole], [0, -10, 0]);
    setHole(d, [hole], true);
    groupShapes(d, [outer, hole]);
    makeFolded(d);

    solveMath(d, '144');
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('M12. Bridge & Tunnel: verifies composite shape count, hole, span, mass cap & SA/V in Cardstock', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-bridge-tunnel');
    const pierA = addShape(d, primitiveShape('box', { x: -45, z: 0, w: 40, d: 40 }, 40));
    const pierB = addShape(d, primitiveShape('box', { x: 45, z: 0, w: 40, d: 40 }, 40));
    const deck = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 130, d: 40 }, 30));
    moveShapes(d, [deck], [0, 40, 0]);
    const hole = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 20, d: 60 }, 12));
    moveShapes(d, [hole], [0, 49, 0]);
    setHole(d, [hole], true);
    groupShapes(d, [pierA, pierB, deck, hole]);
    makeFolded(d);

    const stats = computeSculptStats(k, d);
    const ratio = stats.total!.surfaceAreaCm2 / stats.total!.volumeCm3;
    solveMath(d, ratio.toFixed(2));
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('M13. Space Diagonal: requires distinct box, 3D ruler reading, cut plan & √(W²+D²+H²)', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-space-diagonal');
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 50, d: 70 }, 90));
    makeFolded(d);
    const diag = Math.hypot(50, 70, 90);
    d.mission!.ruler = { max3d: diag, readings3d: [{ dist: diag, a: [-25, 0, -35], b: [25, 90, 35] }] };

    solveMath(d, diag.toFixed(1));
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);

    const reloaded = parseProject(serializeProject(d));
    const stReloaded = shapesMissionState(k, reloaded)!;
    expect(stReloaded.stars).toBe(3);
    expect(stReloaded.done).toBe(true);
  });

  it('M14. Folded Slant: verifies single pyramid, Make, ruler slant reading & slant formula', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-folded-slant');
    addShape(d, primitiveShape('pyramid', { x: 0, z: 0, w: 80, d: 80 }, 60));
    makeFolded(d);
    const slant = Math.hypot(40, 40, 60);
    d.mission!.ruler = { max3d: slant, readings3d: [{ dist: slant, a: [0, 60, 0], b: [40, 0, 40] }] };

    solveMath(d, slant.toFixed(1));
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });

  it('M15. One-Sheet Showcase: verifies connected multi-primitive, Make, matching 2D ruler & longest edge', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-one-sheet-showcase');
    const b = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 90, d: 80 }, 50)); // 360 cm³
    const r = addShape(d, primitiveShape('roof', { x: 0, z: 0, w: 90, d: 80 }, 35)); // 126 cm³ -> 486 cm³
    moveShapes(d, [r], [0, 50, 0]);
    groupShapes(d, [b, r]);
    makeFolded(d);

    const longest = longestCutPlanEdgeMm(d);
    expect(longest).toBeGreaterThan(0);
    d.mission!.ruler = { max2d: longest, readings2d: [{ dist: longest, a: { x: 0, y: 0 }, b: { x: longest, y: 0 } }] };

    solveMath(d, longest.toFixed(1));
    const st = shapesMissionState(k, d)!;
    expect(st.stars).toBe(3);
    expect(st.done).toBe(true);
  });
});

describe('Anti-shortcut checks', () => {
  it('blocks empty-canvas math check-ins (Rice Cup & Paper-Saver Package)', () => {
    const k = kernelNow()!;
    const rc = startShapesMission('shapes-rice-cup');
    const stRc = shapesMissionState(k, rc)!;
    expect(evaluateMathAnswer(stRc.math.def, '250', stRc.ctx).feedbackKey).toBe('math.fb.notReady');

    const pkg = startShapesMission('shapes-packaging-engineer');
    const stPkg = shapesMissionState(k, pkg)!;
    expect(evaluateMathAnswer(stPkg.math.def, '8x', stPkg.ctx).feedbackKey).toBe('math.fb.notReady');
  });

  it('rejects stale Make after editing a shape', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-packaging-engineer');
    const b = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 80, d: 80 }, 80));
    makeFolded(d);
    solveMath(d, '8x');
    expect(shapesMissionState(k, d)!.done).toBe(true);

    // Edit shape after making -> Make becomes stale and invalidates done
    d.sculpt!.shapes[b].size = [82, 82, 82];
    const st = shapesMissionState(k, d)!;
    expect(st.ctx.makeStale).toBe(true);
    expect(st.goals.find((g) => g.goal.id === 'make-1')?.ok).toBe(false);
    expect(st.done).toBe(false);
  });

  it('Rice Cup rejects disconnected boxes and bottom-face openings', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-rice-cup');
    addShape(d, primitiveShape('box', { x: -80, z: 0, w: 50, d: 50 }, 50)); // 125 cm³
    addShape(d, primitiveShape('box', { x: 80, z: 0, w: 50, d: 50 }, 50)); // 125 cm³
    openFaceByNormal(d, (n) => n[1] < -0.9); // bottom face!
    const st = shapesMissionState(k, d)!;
    expect(st.goals.find((g) => g.goal.id === 'vol-250')?.ok).toBe(false);
    expect(st.goals.find((g) => g.goal.id === 'open-top')?.ok).toBe(false);
  });

  it('Geo House rejects unstacked or bare 2-shape house', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-geo-house');
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 80, d: 60 }, 50));
    addShape(d, primitiveShape('roof', { x: 100, z: 0, w: 80, d: 60 }, 30)); // beside, not on top
    expect(shapesMissionState(k, d)!.goals.find((g) => g.goal.id === 'house-parts')?.ok).toBe(false);

    const d2 = startShapesMission('shapes-geo-house');
    const b = addShape(d2, primitiveShape('box', { x: 0, z: 0, w: 80, d: 60 }, 50));
    const r = addShape(d2, primitiveShape('roof', { x: 0, z: 0, w: 80, d: 60 }, 30));
    moveShapes(d2, [r], [0, 50, 0]);
    groupShapes(d2, [b, r]);
    // Only 2 shapes, no hole, no open face -> fails creative addition check
    expect(shapesMissionState(k, d2)!.goals.find((g) => g.goal.id === 'house-parts')?.ok).toBe(false);
  });

  it('Mirror-Twin rejects asymmetric 4-shape piles', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-mirror-twins');
    addShape(d, primitiveShape('box', { x: -60, z: 0, w: 30, d: 30 }, 40));
    addShape(d, primitiveShape('box', { x: -20, z: 0, w: 30, d: 30 }, 60));
    addShape(d, primitiveShape('box', { x: 30, z: 0, w: 40, d: 30 }, 25));
    addShape(d, primitiveShape('box', { x: 80, z: 20, w: 30, d: 50 }, 50));
    const st = shapesMissionState(k, d)!;
    expect(st.goals.find((g) => g.goal.id === 'twins')?.ok).toBe(false);
  });

  it('Paper Tower rejects an unstacked tall pillar and requires a matching 3D Ruler reading', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-paper-tower');
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 45, d: 45 }, 130));
    addShape(d, primitiveShape('box', { x: 100, z: 0, w: 20, d: 20 }, 20)); // separate short block
    expect(shapesMissionState(k, d)!.goals.find((g) => g.goal.id === 'tall-stack')?.ok).toBe(false);

    // Stacked properly, missing ruler reading -> ruler-height fails
    const d2 = startShapesMission('shapes-paper-tower');
    const b1 = addShape(d2, primitiveShape('box', { x: 0, z: 0, w: 45, d: 45 }, 65));
    const b2 = addShape(d2, primitiveShape('box', { x: 0, z: 0, w: 45, d: 45 }, 65));
    moveShapes(d2, [b2], [0, 65, 0]);
    groupShapes(d2, [b1, b2]);
    expect(shapesMissionState(k, d2)!.goals.find((g) => g.goal.id === 'tall-stack')?.ok).toBe(true);
    expect(shapesMissionState(k, d2)!.goals.find((g) => g.goal.id === 'ruler-height')?.ok).toBe(false);
  });

  it('Slanted Roof rejects untouched default 40×40×40 roof', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-slanted-roof');
    addShape(d, primitiveShape('roof', { x: 0, z: 0, w: 40, d: 40 }, 40));
    expect(shapesMissionState(k, d)!.goals.find((g) => g.goal.id === 'roof-shape')?.ok).toBe(false);
  });

  it('Two Wedges rejects two boxes and rejects an unrelated ruler reading', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-two-wedges');
    addShape(d, primitiveShape('box', { x: -40, z: 0, w: 60, d: 50 }, 40));
    addShape(d, primitiveShape('box', { x: 40, z: 0, w: 60, d: 50 }, 40));
    expect(shapesMissionState(k, d)!.goals.find((g) => g.goal.id === 'wedge-pair')?.ok).toBe(false);

    const d2 = startShapesMission('shapes-two-wedges');
    addShape(d2, primitiveShape('wedge', { x: -40, z: 0, w: 60, d: 50 }, 40));
    addShape(d2, primitiveShape('wedge', { x: 40, z: 0, w: 60, d: 50 }, 40));
    d2.mission!.ruler = { max3d: 10, readings3d: [{ dist: 10, a: [0, 0, 0], b: [10, 0, 0] }] };
    expect(shapesMissionState(k, d2)!.goals.find((g) => g.goal.id === 'wedge-pair')?.ok).toBe(true);
    expect(shapesMissionState(k, d2)!.goals.find((g) => g.goal.id === 'ruler-diag')?.ok).toBe(false);
  });

  it('Ribbon Shortcut rejects a default cube and rejects a fake 2D ruler reading', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-ribbon-shortcut');
    addShape(d, primitiveShape('box', { x: 0, z: 0, w: 50, d: 50 }, 50));
    expect(shapesMissionState(k, d)!.goals.find((g) => g.goal.id === 'box-form')?.ok).toBe(false);

    const d2 = startShapesMission('shapes-ribbon-shortcut');
    addShape(d2, primitiveShape('box', { x: 0, z: 0, w: 60, d: 50 }, 40));
    makeFolded(d2);
    d2.mission!.ruler = { max2d: 15, readings2d: [{ dist: 15, a: { x: 0, y: 0 }, b: { x: 15, y: 0 } }] };
    expect(shapesMissionState(k, d2)!.goals.find((g) => g.goal.id === 'ruler-2d')?.ok).toBe(false);
  });

  it('Bridge & Tunnel rejects an ungrouped floating hole', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-bridge-tunnel');
    const pierA = addShape(d, primitiveShape('box', { x: -45, z: 0, w: 40, d: 40 }, 40));
    const pierB = addShape(d, primitiveShape('box', { x: 45, z: 0, w: 40, d: 40 }, 40));
    const deck = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 130, d: 40 }, 30));
    moveShapes(d, [deck], [0, 40, 0]);
    groupShapes(d, [pierA, pierB, deck]);
    const hole = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 20, d: 60 }, 12));
    moveShapes(d, [hole], [0, 49, 0]);
    setHole(d, [hole], true); // NOT grouped into the bridge -> cuts nothing!
    expect(shapesMissionState(k, d)!.goals.find((g) => g.goal.id === 'composite')?.ok).toBe(false);
  });

  it('One-Sheet Showcase rejects disconnected shapes and fake 2D ruler readings', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-one-sheet-showcase');
    addShape(d, primitiveShape('box', { x: -80, z: 0, w: 90, d: 80 }, 50));
    addShape(d, primitiveShape('cylinder', { x: 80, z: 0, w: 50, d: 50 }, 30));
    expect(shapesMissionState(k, d)!.goals.find((g) => g.goal.id === 'multi-kind')?.ok).toBe(false);

    const d2 = startShapesMission('shapes-one-sheet-showcase');
    const b = addShape(d2, primitiveShape('box', { x: 0, z: 0, w: 90, d: 80 }, 50));
    const r = addShape(d2, primitiveShape('roof', { x: 0, z: 0, w: 90, d: 80 }, 35));
    moveShapes(d2, [r], [0, 50, 0]);
    groupShapes(d2, [b, r]);
    makeFolded(d2);
    d2.mission!.ruler = { max2d: 12, readings2d: [{ dist: 12, a: { x: 0, y: 0 }, b: { x: 12, y: 0 } }] };
    expect(shapesMissionState(k, d2)!.goals.find((g) => g.goal.id === 'ruler-2d')?.ok).toBe(false);
  });

  it('invalidates non-sticky math check-in when geometry is modified after solving', () => {
    const k = kernelNow()!;
    const d = startShapesMission('shapes-space-diagonal');
    const b = addShape(d, primitiveShape('box', { x: 0, z: 0, w: 50, d: 70 }, 90));
    makeFolded(d);
    const diag = Math.hypot(50, 70, 90);
    d.mission!.ruler = { max3d: diag, readings3d: [{ dist: diag, a: [-25, 0, -35], b: [25, 90, 35] }] };
    solveMath(d, diag.toFixed(1));
    expect(shapesMissionState(k, d)!.math.solved).toBe(true);

    // Resize box -> saved diagonal answer is now stale and invalid
    d.sculpt!.shapes[b].size = [60, 100, 80];
    const st = shapesMissionState(k, d)!;
    expect(st.math.solved).toBe(false);
    expect(st.goals.find((g) => g.goal.id === 'math')?.ok).toBe(false);
  });
});
