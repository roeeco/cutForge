// Live evaluator for all 15 Build-from-shapes origami-math missions.
// Keeps metadata in `missionDefs.ts` so entry screens stay WASM-free.
import type { Design, MaterialProfile, Shape3 } from '../model/types';
import type { MsgKey } from '../i18n';
import { validate } from '../model/validate';
import { blocking } from '../easy/fix';
import { sheetUse } from '../easy/sheet';
import { densityOf } from '../model/materials';
import { longestCutPlanEdgeMm } from '../model/ruler';
import { fmtNum } from '../i18n';
import { shapesChanged } from '../make/can';
import { isOpenKey } from '../make/faces';
import { kernelNow, scope, type Kernel } from './kernel';
import { buildSolid, footprint } from './build';
import { worldBox } from './box';
import { boardsSculpt, autoFacets, DEFAULT_FACETS, shapePolyhedron } from './polyhedron';
import { computeSculptStats, type SculptStats } from './stats';
import { SHAPES_MISSION_METAS, type ShapesMissionMeta } from './missionDefs';
import { registerShapesGoals } from '../net/submit';

export type ShapesGoalCheck = {
  ok: boolean;
  progress?: string;
  vars?: Record<string, string | number>;
};

export type ShapesGoalDef = {
  id: string;
  group: 0 | 1 | 2;
  label: MsgKey;
  how?: MsgKey | ((ctx: EvalCtx) => MsgKey | null);
  check: (ctx: EvalCtx) => ShapesGoalCheck;
};

export type MathChoice = { value: string; label: MsgKey };

export type MathCheckInDef =
  | {
      kind: 'numeric';
      id: 'math';
      prompt: MsgKey;
      unit: MsgKey;
      ready?: (ctx: EvalCtx) => boolean;
      sticky?: boolean;
      expected: (ctx: EvalCtx) => number | null;
      /** Optional list of valid numeric targets (e.g. any of the 3 unfolded face-pair diagonals). */
      expectedAny?: (ctx: EvalCtx) => number[] | null;
      relTol: number;
      absTol: number;
      /** Optional hint when the answer is off by a factor of ~10, 100, or 1000. */
      unitCheck?: boolean;
    }
  | {
      kind: 'choice';
      id: 'math';
      prompt: MsgKey;
      ready?: (ctx: EvalCtx) => boolean;
      sticky?: boolean;
      choices: MathChoice[];
      answer: string;
    };

export type ShapesMissionDef = ShapesMissionMeta & {
  goals: ShapesGoalDef[];
  math: MathCheckInDef;
};

export type EvalCtx = {
  design: Design;
  stats: SculptStats;
  density: number;
  leaves: Shape3[];
  madeReady: boolean;
  makeStale: boolean;
  sheets: number;
  hasBlocking: boolean;
  longestEdge2d: number;
  componentCount: number;
  maxLeafHeight: number;
  openTopFace: boolean;
  hasValidOpenFace: boolean;
  mirrorSymmetric: boolean;
  mathOk: boolean;
};

export function weightBudgetRange(mat: Pick<MaterialProfile, 'kind' | 'thickness'>): { min: number; max: number } {
  if (mat.kind === 'corrugated') {
    return mat.thickness < 2.5 ? { min: 60, max: 90 } : { min: 45, max: 70 };
  }
  return { min: 160, max: 200 };
}

function makeReady(d: Design): { ready: boolean; sheets: number; hasBlocking: boolean; stale: boolean } {
  if (!d.order.length) return { ready: false, sheets: 0, hasBlocking: false, stale: false };
  const stale = shapesChanged(d);
  const hasBlocking = validate(d).some(blocking);
  const sheets = sheetUse(d).sheets;
  return { ready: !stale && sheets === 1 && !hasBlocking, sheets, hasBlocking, stale };
}

function makeGoalCheck(ctx: EvalCtx): ShapesGoalCheck {
  if (ctx.madeReady) return { ok: true };
  if (ctx.makeStale) return { ok: false, progress: '↺' };
  if (ctx.sheets > 1) return { ok: false, progress: `${ctx.sheets} sh` };
  if (ctx.hasBlocking) return { ok: false, progress: '!' };
  return { ok: false };
}

function makeGoalHow(ctx: EvalCtx): MsgKey {
  if (ctx.makeStale) return 'sm.how.makeUpdate';
  if (ctx.hasBlocking) return 'sm.how.makeFix';
  if (ctx.sheets > 1) return 'sm.how.makeShrink';
  return 'sm.how.makeFold';
}

function leafShapes(d: Design): Shape3[] {
  if (!d.sculpt) return [];
  return Object.values(d.sculpt.shapes).filter((s) => s.kind !== 'group');
}

function hasAnyHole(d: Design): boolean {
  if (!d.sculpt) return false;
  return Object.values(d.sculpt.shapes).some((s) => !!s.hole);
}

function mathSolved(d: Design): boolean {
  return !!d.mission?.solved?.includes('math');
}

function hasReadingNear(list: { dist: number }[] | undefined, target: number, tol: number): boolean {
  if (!list?.length || !(target > 0)) return false;
  return list.some((r) => Math.abs(r.dist - target) <= tol);
}

function shapeWorldSize(s: Shape3): [number, number, number] {
  const [w, h, d] = s.size ?? [40, 40, 40];
  const [sx, sy, sz] = s.stretch ?? [1, 1, 1];
  return [w * Math.abs(sx), h * Math.abs(sy), d * Math.abs(sz)];
}

function distinctBoxDims(ctx: EvalCtx): { ok: boolean; w: number; d: number; h: number; diag: number } | null {
  const b = ctx.stats.total?.bbox;
  const boxes = ctx.leaves.filter((s) => s.kind === 'box');
  if (!b || boxes.length === 0 || ctx.leaves.length !== 1) return null;
  const [w, d, h] = [b.w, b.d, b.h];
  const minOk = w >= 40 - 0.1 && d >= 40 - 0.1 && h >= 40 - 0.1;
  const diffOk =
    Math.abs(w - d) >= 10 - 0.1 &&
    Math.abs(w - h) >= 10 - 0.1 &&
    Math.abs(d - h) >= 10 - 0.1;
  return { ok: minOk && diffOk, w, d, h, diag: Math.hypot(w, d, h) };
}

function pyramidCornerSlant(pyr: Shape3): number {
  const [, h] = pyr.size ?? [40, 40, 40];
  const [sx, sy, sz] = pyr.stretch ?? [1, 1, 1];
  const pts = footprint(pyr);
  const maxR = pts.reduce((acc, p) => Math.max(acc, Math.hypot(p.x * Math.abs(sx), p.y * Math.abs(sz))), 0);
  return Math.hypot(maxR, h * Math.abs(sy));
}

function pyramidDims(ctx: EvalCtx): { ok: boolean; w: number; d: number; h: number; slant: number } | null {
  const b = ctx.stats.total?.bbox;
  if (!b || ctx.leaves.length !== 1 || ctx.leaves[0].kind !== 'pyramid') return null;
  const [w, d, h] = [b.w, b.d, b.h];
  const ok = w >= 60 - 0.1 && w <= 120 + 0.1 && d >= 60 - 0.1 && d <= 120 + 0.1 && h >= 50 - 0.1 && h <= 120 + 0.1;
  return { ok, w, d, h, slant: pyramidCornerSlant(ctx.leaves[0]) };
}

/** Exact slant length for a roof (ridge along X over depth D) or pyramid primitive. */
function roofSlantInfo(ctx: EvalCtx): { ok: boolean; slant: number; label: string } | null {
  const roofs = ctx.leaves.filter((s) => s.kind === 'roof');
  if (roofs.length > 0) {
    const [w, h, d] = shapeWorldSize(roofs[0]);
    const ok = w >= 50 - 0.1 && d >= 50 - 0.1 && h >= 30 - 0.1;
    // Per flatCorners in build.ts: ridge runs along X over the middle of depth d
    return { ok, slant: Math.hypot(d * 0.5, h), label: `${fmtNum(w, 0)}×${fmtNum(d, 0)}×${fmtNum(h, 0)}` };
  }
  const pyrs = ctx.leaves.filter((s) => s.kind === 'pyramid');
  if (pyrs.length > 0) {
    const [w, h, d] = shapeWorldSize(pyrs[0]);
    const ok = w >= 50 - 0.1 && d >= 50 - 0.1 && h >= 30 - 0.1;
    return { ok, slant: pyramidCornerSlant(pyrs[0]), label: `${fmtNum(w, 0)}×${fmtNum(d, 0)}×${fmtNum(h, 0)}` };
  }
  return null;
}

function twoWedgesInfo(ctx: EvalCtx): { ok: boolean; diag: number; count: number; v: number } {
  const v = ctx.stats.total?.volumeCm3 ?? 0;
  const wedges = ctx.leaves.filter((s) => s.kind === 'wedge' && !s.hole);
  if (wedges.length < 2) return { ok: false, diag: 0, count: wedges.length, v };
  const sorted = (s: Shape3) => shapeWorldSize(s).sort((a, b) => a - b);
  for (let i = 0; i < wedges.length; i++) {
    const si = sorted(wedges[i]);
    const [, hi, di] = shapeWorldSize(wedges[i]);
    const vi = (0.5 * si[0] * si[1] * si[2]) / 1000;
    for (let j = i + 1; j < wedges.length; j++) {
      const sj = sorted(wedges[j]);
      const match =
        Math.abs(si[0] - sj[0]) <= 1.5 &&
        Math.abs(si[1] - sj[1]) <= 1.5 &&
        Math.abs(si[2] - sj[2]) <= 1.5;
      if (!match) continue;
      const vj = (0.5 * sj[0] * sj[1] * sj[2]) / 1000;
      const sumVol = vi + vj;
      const nonOverlapping = v >= 0.95 * sumVol || (wedges.length === 2 && ctx.componentCount >= 2);
      if (v >= 80 && nonOverlapping) {
        return { ok: true, diag: Math.hypot(di, hi), count: wedges.length, v };
      }
    }
  }
  return { ok: false, diag: 0, count: wedges.length, v };
}

function ribbonBoxInfo(ctx: EvalCtx): { ok: boolean; w: number; d: number; h: number; diags: number[] } | null {
  const b = ctx.stats.total?.bbox;
  if (!b || ctx.leaves.length !== 1 || ctx.leaves[0].kind !== 'box') return null;
  const [w, d, h] = [b.w, b.d, b.h];
  const minOk = w >= 40 - 0.1 && d >= 40 - 0.1 && h >= 40 - 0.1;
  const maxDiff = Math.max(Math.abs(w - d), Math.abs(w - h), Math.abs(d - h));
  const ok = minOk && maxDiff >= 9.9;
  const diags = [Math.hypot(w + d, h), Math.hypot(w + h, d), Math.hypot(d + h, w)];
  return { ok, w, d, h, diags };
}

function geoHousePartsOk(ctx: EvalCtx): boolean {
  const sc = ctx.design.sculpt;
  if (!sc || ctx.componentCount !== 1) return false;
  const boxes = ctx.leaves.filter((s) => s.kind === 'box' && !s.hole);
  const tops = ctx.leaves.filter((s) => (s.kind === 'roof' || s.kind === 'pyramid') && !s.hole);
  if (!boxes.length || !tops.length) return false;
  const stacked = boxes.some((bx) => {
    const bb = worldBox(sc, bx.id);
    if (!bb) return false;
    return tops.some((tp) => {
      const tb = worldBox(sc, tp.id);
      return !!tb && tb.max[1] > bb.max[1] + 5 && tb.min[1] >= bb.min[1] + 10;
    });
  });
  if (!stacked) return false;
  return ctx.leaves.length >= 3 || hasAnyHole(ctx.design) || ctx.hasValidOpenFace;
}

function paperTowerStackOk(ctx: EvalCtx): boolean {
  const h = ctx.stats.total?.bbox.h ?? 0;
  return ctx.leaves.length >= 2 && ctx.componentCount === 1 && h >= 120 - 0.5 && h >= ctx.maxLeafHeight + 25;
}

function paperTowerSaOk(ctx: EvalCtx): boolean {
  const a = ctx.stats.total?.surfaceAreaCm2 ?? 0;
  return a > 0 && a <= 450;
}

function paperTowerRulerOk(ctx: EvalCtx): boolean {
  if (!paperTowerStackOk(ctx)) return false;
  const h = ctx.stats.total?.bbox.h ?? 0;
  if (!(h > 0)) return false;
  const tol = Math.max(2.5, h * 0.03);
  return !!ctx.design.mission?.ruler?.readings3d?.some(
    (x) => Math.abs(x.dist - h) <= tol || Math.abs(Math.abs(x.b[1] - x.a[1]) - h) <= tol,
  );
}

function riceCupVolOk(ctx: EvalCtx): boolean {
  const v = ctx.stats.total?.volumeCm3 ?? 0;
  return v >= 240 && v <= 260 && ctx.componentCount === 1;
}

function mirrorTwinsOk(ctx: EvalCtx): boolean {
  const v = ctx.stats.total?.volumeCm3 ?? 0;
  return ctx.leaves.length >= 4 && v >= 80 && ctx.mirrorSymmetric;
}

function halfLiterVolOk(ctx: EvalCtx): boolean {
  const v = ctx.stats.total?.volumeCm3 ?? 0;
  return v >= 490 && v <= 510 && ctx.componentCount === 1;
}

function halfLiterBoundsOk(ctx: EvalCtx): boolean {
  const b = ctx.stats.total?.bbox;
  if (!b) return false;
  return b.h <= 80 + 0.2 && b.w <= 120 + 0.2 && b.d <= 120 + 0.2;
}

function carveCoreSolidOk(ctx: EvalCtx): boolean {
  return ctx.stats.solidOnlyVolumeCm3 >= 300 && hasAnyHole(ctx.design) && ctx.componentCount === 1;
}

function carveCorePctOk(ctx: EvalCtx): boolean {
  if (!carveCoreSolidOk(ctx)) return false;
  const sv = ctx.stats.solidOnlyVolumeCm3;
  const net = ctx.stats.total?.volumeCm3 ?? 0;
  const pct = sv > 0 ? ((sv - net) / sv) * 100 : 0;
  return pct >= 30 && pct <= 50;
}

function bridgeCompositeOk(ctx: EvalCtx): boolean {
  const sv = ctx.stats.solidOnlyVolumeCm3;
  const net = ctx.stats.total?.volumeCm3 ?? 0;
  return ctx.leaves.length >= 3 && hasAnyHole(ctx.design) && sv - net >= 5 && ctx.componentCount === 1;
}

function bridgeSpanOk(ctx: EvalCtx): boolean {
  const tot = ctx.stats.total;
  const cap = Math.round(600 * ctx.density);
  if (!tot) return false;
  const span = Math.max(tot.bbox.w, tot.bbox.d);
  return span >= 120 - 0.2 && tot.bbox.h >= 50 - 0.2 && tot.bbox.h <= 100 + 0.2 && tot.massG <= cap + 0.5;
}

function showcaseMultiOk(ctx: EvalCtx): boolean {
  const kinds = new Set(ctx.leaves.map((s) => s.kind)).size;
  const v = ctx.stats.total?.volumeCm3 ?? 0;
  const cap = Math.round(650 * ctx.density);
  const m = ctx.stats.total?.massG ?? 0;
  return kinds >= 2 && ctx.componentCount === 1 && v >= 350 && v <= 650 && m <= cap + 0.5;
}

const metaOf = (id: string) => SHAPES_MISSION_METAS.find((m) => m.id === id)!;

export const SHAPES_MISSIONS: ShapesMissionDef[] = [
  // ---- Default: Elementary School (Grades 4–6) ----

  // 1. The Rice Cup
  {
    ...metaOf('shapes-rice-cup'),
    goals: [
      {
        id: 'vol-250',
        group: 0,
        label: 'sm.riceCup.g1',
        how: 'sm.how.riceCupVol',
        check: (ctx) => {
          const v = ctx.stats.total?.volumeCm3 ?? 0;
          return { ok: riceCupVolOk(ctx), progress: `${fmtNum(v, 1)} / 240–260` };
        },
      },
      {
        id: 'open-top',
        group: 1,
        label: 'sm.riceCup.g2',
        how: 'sm.how.openTop',
        check: (ctx) => ({ ok: ctx.openTopFace }),
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.riceCup.g3',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.riceCup.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.riceCup.prompt',
      unit: 'unit.ml',
      ready: (ctx) => riceCupVolOk(ctx) && ctx.openTopFace,
      expected: (ctx) => ctx.stats.total?.volumeCm3 ?? null,
      relTol: 0.02,
      absTol: 1.5,
      unitCheck: true,
    },
  },

  // 2. My Geometric House
  {
    ...metaOf('shapes-geo-house'),
    goals: [
      {
        id: 'house-parts',
        group: 0,
        label: 'sm.geoHouse.g1',
        how: 'sm.how.geoHouse',
        check: (ctx) => ({ ok: geoHousePartsOk(ctx), progress: `${ctx.leaves.length} / ≥3` }),
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.geoHouse.g2',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.geoHouse.gm',
        how: 'sm.how.countFaces',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.geoHouse.prompt',
      unit: 'unit.faces',
      ready: (ctx) => geoHousePartsOk(ctx) && ctx.madeReady,
      expected: (ctx) => (ctx.design.order.length > 0 ? ctx.design.order.length : null),
      relTol: 0,
      absTol: 0.1,
    },
  },

  // 3. Mirror-Twin Sculpture
  {
    ...metaOf('shapes-mirror-twins'),
    goals: [
      {
        id: 'twins',
        group: 0,
        label: 'sm.mirrorTwins.g1',
        how: 'sm.how.mirrorTwins',
        check: (ctx) => {
          const v = ctx.stats.total?.volumeCm3 ?? 0;
          return { ok: mirrorTwinsOk(ctx), progress: `${ctx.leaves.length} · ${fmtNum(v, 0)} cm³` };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.mirrorTwins.g2',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.mirrorTwins.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.mirrorTwins.prompt',
      unit: 'unit.cm3',
      ready: (ctx) => mirrorTwinsOk(ctx),
      expected: (ctx) => {
        const v = ctx.stats.total?.volumeCm3 ?? 0;
        return v > 1 ? v / 2 : null;
      },
      relTol: 0.03,
      absTol: 1,
      unitCheck: true,
    },
  },

  // 4. Paper Budget Tower
  {
    ...metaOf('shapes-paper-tower'),
    goals: [
      {
        id: 'tall-stack',
        group: 0,
        label: 'sm.paperTower.g1',
        how: 'sm.how.paperTower',
        check: (ctx) => {
          const h = ctx.stats.total?.bbox.h ?? 0;
          return { ok: paperTowerStackOk(ctx), progress: `${fmtNum(h, 0)} / ≥120` };
        },
      },
      {
        id: 'sa-budget',
        group: 1,
        label: 'sm.paperTower.g2',
        how: 'sm.how.saBudget',
        check: (ctx) => {
          const a = ctx.stats.total?.surfaceAreaCm2 ?? 0;
          return { ok: paperTowerSaOk(ctx), progress: `${fmtNum(a, 0)} / ≤450` };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.paperTower.g3',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'ruler-height',
        group: 1,
        label: 'sm.paperTower.gr',
        how: 'sm.how.ruler3d',
        check: (ctx) => ({ ok: paperTowerRulerOk(ctx) }),
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.paperTower.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.paperTower.prompt',
      unit: 'unit.mm',
      ready: (ctx) => paperTowerStackOk(ctx) && paperTowerSaOk(ctx) && paperTowerRulerOk(ctx),
      expected: (ctx) => {
        const h = ctx.stats.total?.bbox.h ?? 0;
        return h >= 120 - 0.5 ? h : null;
      },
      relTol: 0.02,
      absTol: 1,
      unitCheck: true,
    },
  },

  // ---- Default: Junior High School (Grades 7–9) ----

  // 5. The Slanted Roof
  {
    ...metaOf('shapes-slanted-roof'),
    goals: [
      {
        id: 'roof-shape',
        group: 0,
        label: 'sm.slantedRoof.g1',
        how: 'sm.how.slantedRoof',
        check: (ctx) => {
          const info = roofSlantInfo(ctx);
          return { ok: !!info?.ok, progress: info?.label };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.slantedRoof.g2',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'ruler-slant',
        group: 1,
        label: 'sm.slantedRoof.g3',
        how: 'sm.how.rulerSlant',
        check: (ctx) => {
          const info = roofSlantInfo(ctx);
          if (!info?.ok) return { ok: false };
          const tol = Math.max(2.5, info.slant * 0.04);
          const r = ctx.design.mission?.ruler;
          return {
            ok: hasReadingNear(r?.readings3d, info.slant, tol) || hasReadingNear(r?.readings2d, info.slant, tol),
          };
        },
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.slantedRoof.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.slantedRoof.prompt',
      unit: 'unit.mm',
      ready: (ctx) => !!roofSlantInfo(ctx)?.ok && ctx.madeReady,
      expected: (ctx) => {
        const info = roofSlantInfo(ctx);
        return info?.ok ? info.slant : null;
      },
      relTol: 0.02,
      absTol: 1,
      unitCheck: true,
    },
  },

  // 6. Two Wedges Make a Box
  {
    ...metaOf('shapes-two-wedges'),
    goals: [
      {
        id: 'wedge-pair',
        group: 0,
        label: 'sm.twoWedges.g1',
        how: 'sm.how.twoWedges',
        check: (ctx) => {
          const info = twoWedgesInfo(ctx);
          return { ok: info.ok, progress: `${info.count} · ${fmtNum(info.v, 0)}` };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.twoWedges.g2',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'ruler-diag',
        group: 1,
        label: 'sm.twoWedges.g3',
        how: 'sm.how.rulerWedge',
        check: (ctx) => {
          const info = twoWedgesInfo(ctx);
          if (!info.ok) return { ok: false };
          const tol = Math.max(2.5, info.diag * 0.04);
          const r = ctx.design.mission?.ruler;
          return {
            ok: hasReadingNear(r?.readings3d, info.diag, tol) || hasReadingNear(r?.readings2d, info.diag, tol),
          };
        },
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.twoWedges.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.twoWedges.prompt',
      unit: 'unit.cm3',
      ready: (ctx) => twoWedgesInfo(ctx).ok,
      expected: (ctx) => {
        const v = ctx.stats.total?.volumeCm3 ?? 0;
        return v > 1 ? v / 2 : null;
      },
      relTol: 0.03,
      absTol: 1,
      unitCheck: true,
    },
  },

  // 7. The Paper-Saver Package (existing id kept for compatibility)
  {
    ...metaOf('shapes-packaging-engineer'),
    goals: [
      {
        id: 'vol-min',
        group: 0,
        label: 'sm.packaging.g1',
        how: 'sm.how.packaging',
        check: (ctx) => {
          const v = ctx.stats.total?.volumeCm3 ?? 0;
          return { ok: v >= 500 && ctx.componentCount === 1, progress: `${fmtNum(v, 1)} / ≥500` };
        },
      },
      {
        id: 'sa-max',
        group: 1,
        label: 'sm.packaging.g2',
        how: 'sm.how.saBudget',
        check: (ctx) => {
          const a = ctx.stats.total?.surfaceAreaCm2 ?? 0;
          return { ok: a > 0 && a <= 400, progress: `${fmtNum(a, 1)} / ≤400` };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.packaging.g3',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.packaging.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'choice',
      id: 'math',
      prompt: 'math.packaging.prompt',
      ready: (ctx) => {
        const v = ctx.stats.total?.volumeCm3 ?? 0;
        const a = ctx.stats.total?.surfaceAreaCm2 ?? 0;
        return v >= 500 && ctx.componentCount === 1 && a > 0 && a <= 400;
      },
      choices: [
        { value: '2x', label: 'math.packaging.c2' },
        { value: '4x', label: 'math.packaging.c4' },
        { value: '6x', label: 'math.packaging.c6' },
        { value: '8x', label: 'math.packaging.c8' },
      ],
      answer: '8x',
    },
  },

  // 8. The Ribbon Shortcut
  {
    ...metaOf('shapes-ribbon-shortcut'),
    goals: [
      {
        id: 'box-form',
        group: 0,
        label: 'sm.ribbonShortcut.g1',
        how: 'sm.how.ribbonBox',
        check: (ctx) => {
          const info = ribbonBoxInfo(ctx);
          return {
            ok: !!info?.ok,
            progress: info ? `${fmtNum(info.w, 0)}×${fmtNum(info.d, 0)}×${fmtNum(info.h, 0)}` : undefined,
          };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.ribbonShortcut.g2',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'ruler-2d',
        group: 1,
        label: 'sm.ribbonShortcut.g3',
        how: 'sm.how.ruler2dCut',
        check: (ctx) => {
          const info = ribbonBoxInfo(ctx);
          if (!info?.ok) return { ok: false };
          const r = ctx.design.mission?.ruler;
          return { ok: info.diags.some((t) => hasReadingNear(r?.readings2d, t, Math.max(3, t * 0.03))) };
        },
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.ribbonShortcut.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.ribbonShortcut.prompt',
      unit: 'unit.mm',
      ready: (ctx) => !!ribbonBoxInfo(ctx)?.ok && ctx.madeReady,
      expected: (ctx) => {
        const info = ribbonBoxInfo(ctx);
        return info?.ok ? Math.min(...info.diags) : null;
      },
      expectedAny: (ctx) => {
        const info = ribbonBoxInfo(ctx);
        return info?.ok ? info.diags : null;
      },
      relTol: 0.025,
      absTol: 1.5,
      unitCheck: true,
    },
  },

  // ---- More Missions: Advanced STEM ----

  // 9. Exact Half-Liter
  {
    ...metaOf('shapes-half-liter'),
    goals: [
      {
        id: 'vol-500',
        group: 0,
        label: 'sm.halfLiter.g1',
        how: 'sm.how.halfLiter',
        check: (ctx) => {
          const v = ctx.stats.total?.volumeCm3 ?? 0;
          return { ok: halfLiterVolOk(ctx), progress: `${fmtNum(v, 1)} / 490–510` };
        },
      },
      {
        id: 'bounds',
        group: 1,
        label: 'sm.halfLiter.g2',
        how: 'sm.how.halfLiter',
        check: (ctx) => {
          const b = ctx.stats.total?.bbox;
          if (!b) return { ok: false };
          return { ok: halfLiterBoundsOk(ctx), progress: `${fmtNum(b.w, 0)}×${fmtNum(b.d, 0)}×${fmtNum(b.h, 0)}` };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.halfLiter.g3',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.halfLiter.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.halfLiter.prompt',
      unit: 'unit.cm2',
      ready: (ctx) => halfLiterVolOk(ctx) && halfLiterBoundsOk(ctx),
      expected: (ctx) => {
        const h = ctx.stats.total?.bbox.h ?? 0;
        return h >= 1 ? 500 / (h / 10) : null;
      },
      relTol: 0.02,
      absTol: 1,
      unitCheck: true,
    },
  },

  // 10. Weight Budget (Predict-then-Verify: Mass masked until answered!)
  {
    ...metaOf('shapes-weight-budget'),
    goals: [
      {
        id: 'vol-range',
        group: 0,
        label: 'sm.weightBudget.g1',
        how: 'sm.how.weightVol',
        check: (ctx) => {
          const v = ctx.stats.total?.volumeCm3 ?? 0;
          return { ok: v >= 200 && v <= 400 && ctx.componentCount === 1, progress: `${fmtNum(v, 1)} / 200–400` };
        },
      },
      {
        id: 'math',
        group: 1,
        label: 'sm.weightBudget.gm',
        how: 'sm.how.weightMath',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
      {
        id: 'mass-target',
        group: 2,
        label: 'sm.weightBudget.g2',
        how: 'sm.how.weightTarget',
        check: (ctx) => {
          const r = weightBudgetRange(ctx.design.material);
          const m = ctx.stats.total?.massG ?? 0;
          return {
            ok: ctx.mathOk && m >= r.min && m <= r.max,
            vars: { min: r.min, max: r.max },
            progress: ctx.mathOk ? `${fmtNum(m, 1)} / ${r.min}–${r.max}` : '?',
          };
        },
      },
      {
        id: 'make-1',
        group: 2,
        label: 'sm.weightBudget.g3',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.weightBudget.prompt',
      unit: 'unit.g',
      sticky: true,
      ready: (ctx) => {
        const v = ctx.stats.total?.volumeCm3 ?? 0;
        return v >= 200 && v <= 400 && ctx.componentCount === 1;
      },
      expected: (ctx) => {
        const m = ctx.stats.total?.massG;
        return m && m > 0 ? m : null;
      },
      relTol: 0.02,
      absTol: 1,
      unitCheck: true,
    },
  },

  // 11. Carve Out the Core
  {
    ...metaOf('shapes-carve-core'),
    goals: [
      {
        id: 'solid-and-hole',
        group: 0,
        label: 'sm.carveCore.g1',
        how: 'sm.how.carveHole',
        check: (ctx) => {
          const sv = ctx.stats.solidOnlyVolumeCm3;
          return { ok: carveCoreSolidOk(ctx), progress: `${fmtNum(sv, 0)} / ≥300` };
        },
      },
      {
        id: 'remove-pct',
        group: 1,
        label: 'sm.carveCore.g2',
        how: 'sm.how.carveHole',
        check: (ctx) => {
          const sv = ctx.stats.solidOnlyVolumeCm3;
          const net = ctx.stats.total?.volumeCm3 ?? 0;
          const pct = sv > 0 ? ((sv - net) / sv) * 100 : 0;
          return { ok: carveCorePctOk(ctx), progress: `${fmtNum(pct, 1)}%` };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.carveCore.g3',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.carveCore.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.carveCore.prompt',
      unit: 'unit.cm3',
      ready: (ctx) => carveCorePctOk(ctx),
      expected: (ctx) => {
        if (!hasAnyHole(ctx.design)) return null;
        const removed = ctx.stats.solidOnlyVolumeCm3 - (ctx.stats.total?.volumeCm3 ?? 0);
        return removed > 0.5 ? removed : null;
      },
      relTol: 0.02,
      absTol: 1,
      unitCheck: true,
    },
  },

  // 12. Bridge & Tunnel
  {
    ...metaOf('shapes-bridge-tunnel'),
    goals: [
      {
        id: 'composite',
        group: 0,
        label: 'sm.bridgeTunnel.g1',
        how: 'sm.how.bridgeHole',
        check: (ctx) => ({ ok: bridgeCompositeOk(ctx), progress: `${ctx.leaves.length} / ≥3` }),
      },
      {
        id: 'span-height-mass',
        group: 1,
        label: 'sm.bridgeTunnel.g2',
        how: 'sm.how.bridgeHole',
        check: (ctx) => {
          const tot = ctx.stats.total;
          const cap = Math.round(600 * ctx.density);
          if (!tot) return { ok: false, vars: { cap } };
          const span = Math.max(tot.bbox.w, tot.bbox.d);
          return {
            ok: bridgeSpanOk(ctx),
            vars: { cap },
            progress: `${fmtNum(span, 0)}×${fmtNum(tot.bbox.h, 0)} · ${fmtNum(tot.massG, 0)}/${cap}`,
          };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.bridgeTunnel.g3',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.bridgeTunnel.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.bridgeTunnel.prompt',
      unit: 'unit.cm2PerCm3',
      ready: (ctx) => bridgeCompositeOk(ctx) && bridgeSpanOk(ctx),
      expected: (ctx) => {
        const tot = ctx.stats.total;
        return tot && tot.volumeCm3 > 1 ? tot.surfaceAreaCm2 / tot.volumeCm3 : null;
      },
      relTol: 0.03,
      absTol: 0.05,
      unitCheck: true,
    },
  },

  // 13. Space Diagonal
  {
    ...metaOf('shapes-space-diagonal'),
    goals: [
      {
        id: 'distinct-box',
        group: 0,
        label: 'sm.spaceDiagonal.g1',
        how: 'sm.how.ribbonBox',
        check: (ctx) => {
          const info = distinctBoxDims(ctx);
          return {
            ok: !!info?.ok,
            progress: info ? `${fmtNum(info.w, 0)}×${fmtNum(info.d, 0)}×${fmtNum(info.h, 0)}` : undefined,
          };
        },
      },
      {
        id: 'ruler-3d',
        group: 1,
        label: 'sm.spaceDiagonal.g2',
        how: 'sm.how.ruler3d',
        check: (ctx) => {
          const info = distinctBoxDims(ctx);
          if (!info?.ok) return { ok: false };
          const tol = Math.max(2, info.diag * 0.02);
          return { ok: hasReadingNear(ctx.design.mission?.ruler?.readings3d, info.diag, tol) };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.spaceDiagonal.g3',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.spaceDiagonal.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.spaceDiagonal.prompt',
      unit: 'unit.mm',
      ready: (ctx) => !!distinctBoxDims(ctx)?.ok,
      expected: (ctx) => {
        const info = distinctBoxDims(ctx);
        return info?.ok ? info.diag : null;
      },
      relTol: 0.02,
      absTol: 1,
      unitCheck: true,
    },
  },

  // 14. Folded Slant
  {
    ...metaOf('shapes-folded-slant'),
    goals: [
      {
        id: 'pyramid',
        group: 0,
        label: 'sm.foldedSlant.g1',
        how: 'sm.how.foldedSlant',
        check: (ctx) => {
          const info = pyramidDims(ctx);
          return {
            ok: !!info?.ok,
            progress: info ? `${fmtNum(info.w, 0)}×${fmtNum(info.d, 0)}×${fmtNum(info.h, 0)}` : undefined,
          };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.foldedSlant.g2',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'ruler-slant',
        group: 1,
        label: 'sm.foldedSlant.g3',
        how: 'sm.how.rulerSlant',
        check: (ctx) => {
          const info = pyramidDims(ctx);
          if (!info?.ok) return { ok: false };
          const tol = Math.max(2, info.slant * 0.03);
          const r = ctx.design.mission?.ruler;
          const ok = hasReadingNear(r?.readings3d, info.slant, tol) || hasReadingNear(r?.readings2d, info.slant, tol);
          return { ok };
        },
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.foldedSlant.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.foldedSlant.prompt',
      unit: 'unit.mm',
      ready: (ctx) => !!pyramidDims(ctx)?.ok && ctx.madeReady,
      expected: (ctx) => {
        const info = pyramidDims(ctx);
        return info?.ok ? info.slant : null;
      },
      relTol: 0.02,
      absTol: 1,
      unitCheck: true,
    },
  },

  // 15. One-Sheet Showcase
  {
    ...metaOf('shapes-one-sheet-showcase'),
    goals: [
      {
        id: 'multi-kind',
        group: 0,
        label: 'sm.showcase.g1',
        how: 'sm.how.showcase',
        check: (ctx) => {
          const kinds = new Set(ctx.leaves.map((s) => s.kind)).size;
          const v = ctx.stats.total?.volumeCm3 ?? 0;
          const cap = Math.round(650 * ctx.density);
          const m = ctx.stats.total?.massG ?? 0;
          return { ok: showcaseMultiOk(ctx), vars: { cap }, progress: `${kinds}/≥2 · ${fmtNum(v, 0)} · ${fmtNum(m, 0)}/${cap}` };
        },
      },
      {
        id: 'make-1',
        group: 1,
        label: 'sm.showcase.g2',
        how: makeGoalHow,
        check: makeGoalCheck,
      },
      {
        id: 'ruler-2d',
        group: 1,
        label: 'sm.showcase.g3',
        how: 'sm.how.ruler2dCut',
        check: (ctx) => {
          if (!(ctx.longestEdge2d > 0)) return { ok: false };
          const tol = Math.max(2.5, ctx.longestEdge2d * 0.03);
          return { ok: hasReadingNear(ctx.design.mission?.ruler?.readings2d, ctx.longestEdge2d, tol) };
        },
      },
      {
        id: 'math',
        group: 2,
        label: 'sm.showcase.gm',
        how: 'sm.how.mathCheck',
        check: (ctx) => ({ ok: ctx.mathOk }),
      },
    ],
    math: {
      kind: 'numeric',
      id: 'math',
      prompt: 'math.showcase.prompt',
      unit: 'unit.mm',
      ready: (ctx) => showcaseMultiOk(ctx) && ctx.madeReady,
      expected: (ctx) => (ctx.longestEdge2d > 0 ? ctx.longestEdge2d : null),
      relTol: 0.02,
      absTol: 1,
      unitCheck: true,
    },
  },
];

export const shapesMissionById = (id: string | undefined | null): ShapesMissionDef | undefined =>
  id ? SHAPES_MISSIONS.find((m) => m.id === id) : undefined;

function computeOpenFaceFlags(k: Kernel, d: Design): { openTopFace: boolean; hasValidOpenFace: boolean } {
  const hasAnyOpen = !!d.faces && Object.values(d.faces).some((v) => v?.state === 'open');
  if (!hasAnyOpen || !d.sculpt?.order.length) return { openTopFace: false, hasValidOpenFace: false };
  try {
    const as = d.make?.as ?? (d.material.kind === 'plywood' ? 'boards' : 'fold');
    const P = scope(() =>
      shapePolyhedron(
        k,
        as === 'boards' ? boardsSculpt(d.sculpt!) : d.sculpt!,
        (s) => autoFacets(s, as, d.material) ?? (as === 'fold' ? DEFAULT_FACETS.card : DEFAULT_FACETS.boards),
      ),
    );
    let openTopFace = false;
    let hasValidOpenFace = false;
    for (const f of Object.values(P.faces)) {
      if (!isOpenKey(d, f.key)) continue;
      hasValidOpenFace = true;
      if (f.n[1] > 0.5) openTopFace = true;
    }
    return { openTopFace, hasValidOpenFace };
  } catch {
    return { openTopFace: false, hasValidOpenFace: false };
  }
}

function computeMirrorSymmetric(k: Kernel, d: Design, leaves: Shape3[]): boolean {
  if (!d.sculpt?.order.length || leaves.length < 4) return false;
  try {
    const sc = d.sculpt;
    const centers = leaves
      .map((s) => worldBox(sc, s.id))
      .filter((b): b is NonNullable<typeof b> => !!b)
      .map((b) => [(b.min[0] + b.max[0]) * 0.5, (b.min[1] + b.max[1]) * 0.5, (b.min[2] + b.max[2]) * 0.5] as const);
    return scope(() => {
      const M = buildSolid(k, sc);
      if (M.isEmpty()) return false;
      const vol = M.volume();
      if (!(vol > 1)) return false;
      const bb = M.boundingBox();
      const checkAxis = (ax: 0 | 2) => {
        const mid = (bb.min[ax] + bb.max[ax]) * 0.5;
        const hasNeg = centers.some((c) => c[ax] < mid - 1);
        const hasPos = centers.some((c) => c[ax] > mid + 1);
        if (!hasNeg || !hasPos) return false;
        const normal: [number, number, number] = ax === 0 ? [1, 0, 0] : [0, 0, 1];
        const shift: [number, number, number] = ax === 0 ? [2 * mid, 0, 0] : [0, 0, 2 * mid];
        const ref = M.mirror(normal).translate(shift);
        const diff = M.subtract(ref).volume() + ref.subtract(M).volume();
        return diff / vol <= 0.03;
      };
      return checkAxis(0) || checkAxis(2);
    });
  } catch {
    return false;
  }
}

export function buildMissionCtx(k: Kernel | null, d: Design, preStats?: SculptStats): EvalCtx {
  const density = densityOf(d.material);
  const stats =
    preStats ??
    (k
      ? computeSculptStats(k, d)
      : { total: null, selection: null, solidOnlyVolumeCm3: 0, density });
  const leaves = leafShapes(d);
  const mr = makeReady(d);
  const id = d.mission?.id;
  const needsLongest = id === 'shapes-one-sheet-showcase' && d.order.length > 0;
  const componentCount =
    k && d.sculpt?.order.length
      ? scope(() => {
          const M = buildSolid(k, d.sculpt!);
          return M.isEmpty() ? 0 : M.decompose().length;
        })
      : 0;
  let maxLeafHeight = 0;
  if (k && d.sculpt && id === 'shapes-paper-tower') {
    for (const s of leaves) {
      const b = worldBox(d.sculpt, s.id);
      if (b) maxLeafHeight = Math.max(maxLeafHeight, b.max[1] - b.min[1]);
    }
  }
  const openFlags =
    k && (id === 'shapes-rice-cup' || id === 'shapes-geo-house')
      ? computeOpenFaceFlags(k, d)
      : { openTopFace: false, hasValidOpenFace: false };
  const mirrorSymmetric =
    k && id === 'shapes-mirror-twins' && leaves.length >= 4 && !!stats.total
      ? computeMirrorSymmetric(k, d, leaves)
      : false;
  return {
    design: d,
    stats,
    density,
    leaves,
    madeReady: mr.ready,
    makeStale: mr.stale,
    sheets: mr.sheets,
    hasBlocking: mr.hasBlocking,
    longestEdge2d: needsLongest ? longestCutPlanEdgeMm(d) : 0,
    componentCount,
    maxLeafHeight,
    openTopFace: openFlags.openTopFace,
    hasValidOpenFace: openFlags.hasValidOpenFace,
    mirrorSymmetric,
    mathOk: false,
  };
}

export type MathEvalResult = { ok: boolean; feedbackKey: MsgKey };

/** Evaluate a student's Math Check-In answer with tolerance and directional feedback. */
export function evaluateMathAnswer(
  def: MathCheckInDef,
  rawInput: string,
  ctx: EvalCtx,
): MathEvalResult {
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: false, feedbackKey: 'math.fb.empty' };

  if (def.ready && !def.ready(ctx)) {
    return { ok: false, feedbackKey: 'math.fb.notReady' };
  }

  if (def.kind === 'choice') {
    if (trimmed === def.answer) return { ok: true, feedbackKey: 'math.fb.correct' };
    return { ok: false, feedbackKey: 'math.fb.wrongChoice' };
  }

  const anyList = def.expectedAny?.(ctx)?.filter((x) => Number.isFinite(x));
  const rawExpected = def.expected(ctx);
  const candidates = anyList?.length ? anyList : rawExpected !== null && Number.isFinite(rawExpected) ? [rawExpected] : null;
  if (!candidates) {
    return { ok: false, feedbackKey: 'math.fb.notReady' };
  }

  const normalized = trimmed.replace(',', '.').replace(/[^0-9eE.+-]/g, '');
  const val = Number(normalized);
  if (!normalized || !Number.isFinite(val)) {
    return { ok: false, feedbackKey: 'math.fb.invalid' };
  }

  let expected = candidates[0];
  let bestDiff = Math.abs(val - expected);
  for (const c of candidates) {
    const tol = Math.max(def.absTol, Math.abs(c) * def.relTol);
    const diff = Math.abs(val - c);
    if (diff <= tol) return { ok: true, feedbackKey: 'math.fb.correct' };
    if (diff < bestDiff) {
      bestDiff = diff;
      expected = c;
    }
  }

  if (def.unitCheck && expected > 0 && val > 0) {
    const ratio = val / expected;
    if (
      (ratio >= 8 && ratio <= 12) ||
      (ratio >= 80 && ratio <= 120) ||
      (ratio >= 800 && ratio <= 1200) ||
      (ratio >= 0.08 && ratio <= 0.12) ||
      (ratio >= 0.008 && ratio <= 0.012) ||
      (ratio >= 0.0008 && ratio <= 0.0012)
    ) {
      return { ok: false, feedbackKey: val > expected ? 'math.fb.tooHighUnits' : 'math.fb.tooLowUnits' };
    }
  }

  return { ok: false, feedbackKey: val > expected ? 'math.fb.tooHigh' : 'math.fb.tooLow' };
}

export type ShapesMissionStatus = {
  mission: ShapesMissionDef;
  ctx: EvalCtx;
  goals: { goal: ShapesGoalDef; ok: boolean; progress?: string; vars?: Record<string, string | number>; howKey?: MsgKey | null }[];
  stars: number;
  done: boolean;
  math: {
    def: MathCheckInDef;
    savedAnswer: string;
    solved: boolean;
    expectedReady: boolean;
  };
};

export function shapesMissionState(
  k: Kernel | null,
  d: Design,
  preStats?: SculptStats,
): ShapesMissionStatus | null {
  const m = shapesMissionById(d.mission?.id);
  if (!m) return null;
  const ctx = buildMissionCtx(k, d, preStats);
  const expectedReady = (!m.math.ready || m.math.ready(ctx)) && (m.math.kind === 'choice' || m.math.expected(ctx) !== null);
  const savedAnswer = d.mission?.answers?.math ?? '';
  const mathOk = m.math.sticky
    ? mathSolved(d)
    : mathSolved(d) && expectedReady && evaluateMathAnswer(m.math, savedAnswer, ctx).ok;
  ctx.mathOk = mathOk;

  const goals = m.goals.map((g) => {
    const r = g.check(ctx);
    const howKey = typeof g.how === 'function' ? g.how(ctx) : g.how ?? null;
    return { goal: g, ok: r.ok, progress: r.progress, vars: r.vars, howKey };
  });
  let stars = 0;
  for (const grp of [0, 1, 2] as const) {
    const list = goals.filter((g) => g.goal.group === grp);
    if (list.length > 0 && list.every((g) => g.ok)) stars++;
  }
  return {
    mission: m,
    ctx,
    goals,
    stars,
    done: goals.every((g) => g.ok),
    math: {
      def: m.math,
      savedAnswer,
      solved: mathOk,
      expectedReady,
    },
  };
}

registerShapesGoals((d) => {
  const s = shapesMissionState(kernelNow(), d);
  return s ? { goalsMet: s.goals.filter((g) => g.ok).length, goalsTotal: s.goals.length } : {};
});
