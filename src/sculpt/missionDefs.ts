// Lightweight metadata for Build-from-shapes origami-math missions.
// Kept strictly free of manifold-3d / sculpt/build imports so StartScreen,
// TeacherApp, and the store can reference mission metadata without loading WASM.
import type { Design, MaterialKind, MaterialProfile } from '../model/types';
import type { MsgKey } from '../i18n';
import { CARDSTOCK_MATERIAL } from '../model/materials';
import { createDesign } from '../model/ops';

export type ShapesMissionTheme = 'basics' | 'composites' | 'ruler' | 'optimization';
export type ShapesMissionLevel = 'elementary' | 'juniorHigh' | 'advanced';
export type ShapesMissionTier = 'default' | 'more';
export type MaskedStat = 'volume' | 'surfaceArea' | 'mass';

export type ShapesMissionMeta = {
  id: string;
  version: number;
  theme: ShapesMissionTheme;
  level: ShapesMissionLevel;
  tier: ShapesMissionTier;
  title: MsgKey;
  description: MsgKey;
  foldTest: MsgKey;
  materials: MaterialKind[];
  hints: [MsgKey, MsgKey, MsgKey];
  maskedStats?: MaskedStat[];
  goalLabels: MsgKey[];
};

const ALL_MATS: MaterialKind[] = ['card', 'corrugated', 'plywood'];

export const SHAPES_MISSION_METAS: ShapesMissionMeta[] = [
  // ---- Default: Elementary School (Grades 4–6) ----
  {
    id: 'shapes-rice-cup',
    version: 1,
    theme: 'basics',
    level: 'elementary',
    tier: 'default',
    title: 'sm.riceCup.title',
    description: 'sm.riceCup.desc',
    foldTest: 'sm.riceCup.foldTest',
    materials: ALL_MATS,
    hints: ['sm.riceCup.h1', 'sm.riceCup.h2', 'sm.riceCup.h3'],
    goalLabels: ['sm.riceCup.g1', 'sm.riceCup.g2', 'sm.riceCup.g3', 'sm.riceCup.gm'],
  },
  {
    id: 'shapes-geo-house',
    version: 1,
    theme: 'composites',
    level: 'elementary',
    tier: 'default',
    title: 'sm.geoHouse.title',
    description: 'sm.geoHouse.desc',
    foldTest: 'sm.geoHouse.foldTest',
    materials: ALL_MATS,
    hints: ['sm.geoHouse.h1', 'sm.geoHouse.h2', 'sm.geoHouse.h3'],
    goalLabels: ['sm.geoHouse.g1', 'sm.geoHouse.g2', 'sm.geoHouse.gm'],
  },
  {
    id: 'shapes-mirror-twins',
    version: 1,
    theme: 'composites',
    level: 'elementary',
    tier: 'default',
    title: 'sm.mirrorTwins.title',
    description: 'sm.mirrorTwins.desc',
    foldTest: 'sm.mirrorTwins.foldTest',
    materials: ALL_MATS,
    hints: ['sm.mirrorTwins.h1', 'sm.mirrorTwins.h2', 'sm.mirrorTwins.h3'],
    goalLabels: ['sm.mirrorTwins.g1', 'sm.mirrorTwins.g2', 'sm.mirrorTwins.gm'],
  },
  {
    id: 'shapes-paper-tower',
    version: 1,
    theme: 'optimization',
    level: 'elementary',
    tier: 'default',
    title: 'sm.paperTower.title',
    description: 'sm.paperTower.desc',
    foldTest: 'sm.paperTower.foldTest',
    materials: ALL_MATS,
    hints: ['sm.paperTower.h1', 'sm.paperTower.h2', 'sm.paperTower.h3'],
    goalLabels: ['sm.paperTower.g1', 'sm.paperTower.g2', 'sm.paperTower.g3', 'sm.paperTower.gr', 'sm.paperTower.gm'],
  },

  // ---- Default: Junior High School (Grades 7–9) ----
  {
    id: 'shapes-slanted-roof',
    version: 1,
    theme: 'ruler',
    level: 'juniorHigh',
    tier: 'default',
    title: 'sm.slantedRoof.title',
    description: 'sm.slantedRoof.desc',
    foldTest: 'sm.slantedRoof.foldTest',
    materials: ALL_MATS,
    hints: ['sm.slantedRoof.h1', 'sm.slantedRoof.h2', 'sm.slantedRoof.h3'],
    goalLabels: ['sm.slantedRoof.g1', 'sm.slantedRoof.g2', 'sm.slantedRoof.g3', 'sm.slantedRoof.gm'],
  },
  {
    id: 'shapes-two-wedges',
    version: 1,
    theme: 'composites',
    level: 'juniorHigh',
    tier: 'default',
    title: 'sm.twoWedges.title',
    description: 'sm.twoWedges.desc',
    foldTest: 'sm.twoWedges.foldTest',
    materials: ALL_MATS,
    hints: ['sm.twoWedges.h1', 'sm.twoWedges.h2', 'sm.twoWedges.h3'],
    goalLabels: ['sm.twoWedges.g1', 'sm.twoWedges.g2', 'sm.twoWedges.g3', 'sm.twoWedges.gm'],
  },
  {
    id: 'shapes-packaging-engineer',
    version: 1,
    theme: 'optimization',
    level: 'juniorHigh',
    tier: 'default',
    title: 'sm.packaging.title',
    description: 'sm.packaging.desc',
    foldTest: 'sm.packaging.foldTest',
    materials: ALL_MATS,
    hints: ['sm.packaging.h1', 'sm.packaging.h2', 'sm.packaging.h3'],
    goalLabels: ['sm.packaging.g1', 'sm.packaging.g2', 'sm.packaging.g3', 'sm.packaging.gm'],
  },
  {
    id: 'shapes-ribbon-shortcut',
    version: 1,
    theme: 'ruler',
    level: 'juniorHigh',
    tier: 'default',
    title: 'sm.ribbonShortcut.title',
    description: 'sm.ribbonShortcut.desc',
    foldTest: 'sm.ribbonShortcut.foldTest',
    materials: ALL_MATS,
    hints: ['sm.ribbonShortcut.h1', 'sm.ribbonShortcut.h2', 'sm.ribbonShortcut.h3'],
    goalLabels: ['sm.ribbonShortcut.g1', 'sm.ribbonShortcut.g2', 'sm.ribbonShortcut.g3', 'sm.ribbonShortcut.gm'],
  },

  // ---- More Missions: Advanced STEM ----
  {
    id: 'shapes-half-liter',
    version: 1,
    theme: 'basics',
    level: 'advanced',
    tier: 'more',
    title: 'sm.halfLiter.title',
    description: 'sm.halfLiter.desc',
    foldTest: 'sm.halfLiter.foldTest',
    materials: ALL_MATS,
    hints: ['sm.halfLiter.h1', 'sm.halfLiter.h2', 'sm.halfLiter.h3'],
    goalLabels: ['sm.halfLiter.g1', 'sm.halfLiter.g2', 'sm.halfLiter.g3', 'sm.halfLiter.gm'],
  },
  {
    id: 'shapes-weight-budget',
    version: 1,
    theme: 'basics',
    level: 'advanced',
    tier: 'more',
    title: 'sm.weightBudget.title',
    description: 'sm.weightBudget.desc',
    foldTest: 'sm.weightBudget.foldTest',
    materials: ALL_MATS,
    hints: ['sm.weightBudget.h1', 'sm.weightBudget.h2', 'sm.weightBudget.h3'],
    maskedStats: ['mass'],
    goalLabels: ['sm.weightBudget.g1', 'sm.weightBudget.gm', 'sm.weightBudget.g2', 'sm.weightBudget.g3'],
  },
  {
    id: 'shapes-carve-core',
    version: 1,
    theme: 'composites',
    level: 'advanced',
    tier: 'more',
    title: 'sm.carveCore.title',
    description: 'sm.carveCore.desc',
    foldTest: 'sm.carveCore.foldTest',
    materials: ALL_MATS,
    hints: ['sm.carveCore.h1', 'sm.carveCore.h2', 'sm.carveCore.h3'],
    goalLabels: ['sm.carveCore.g1', 'sm.carveCore.g2', 'sm.carveCore.g3', 'sm.carveCore.gm'],
  },
  {
    id: 'shapes-bridge-tunnel',
    version: 1,
    theme: 'composites',
    level: 'advanced',
    tier: 'more',
    title: 'sm.bridgeTunnel.title',
    description: 'sm.bridgeTunnel.desc',
    foldTest: 'sm.bridgeTunnel.foldTest',
    materials: ALL_MATS,
    hints: ['sm.bridgeTunnel.h1', 'sm.bridgeTunnel.h2', 'sm.bridgeTunnel.h3'],
    goalLabels: ['sm.bridgeTunnel.g1', 'sm.bridgeTunnel.g2', 'sm.bridgeTunnel.g3', 'sm.bridgeTunnel.gm'],
  },
  {
    id: 'shapes-space-diagonal',
    version: 1,
    theme: 'ruler',
    level: 'advanced',
    tier: 'more',
    title: 'sm.spaceDiagonal.title',
    description: 'sm.spaceDiagonal.desc',
    foldTest: 'sm.spaceDiagonal.foldTest',
    materials: ALL_MATS,
    hints: ['sm.spaceDiagonal.h1', 'sm.spaceDiagonal.h2', 'sm.spaceDiagonal.h3'],
    goalLabels: ['sm.spaceDiagonal.g1', 'sm.spaceDiagonal.g2', 'sm.spaceDiagonal.g3', 'sm.spaceDiagonal.gm'],
  },
  {
    id: 'shapes-folded-slant',
    version: 1,
    theme: 'ruler',
    level: 'advanced',
    tier: 'more',
    title: 'sm.foldedSlant.title',
    description: 'sm.foldedSlant.desc',
    foldTest: 'sm.foldedSlant.foldTest',
    materials: ALL_MATS,
    hints: ['sm.foldedSlant.h1', 'sm.foldedSlant.h2', 'sm.foldedSlant.h3'],
    goalLabels: ['sm.foldedSlant.g1', 'sm.foldedSlant.g2', 'sm.foldedSlant.g3', 'sm.foldedSlant.gm'],
  },
  {
    id: 'shapes-one-sheet-showcase',
    version: 1,
    theme: 'optimization',
    level: 'advanced',
    tier: 'more',
    title: 'sm.showcase.title',
    description: 'sm.showcase.desc',
    foldTest: 'sm.showcase.foldTest',
    materials: ALL_MATS,
    hints: ['sm.showcase.h1', 'sm.showcase.h2', 'sm.showcase.h3'],
    goalLabels: ['sm.showcase.g1', 'sm.showcase.g2', 'sm.showcase.g3', 'sm.showcase.gm'],
  },
];

export const DEFAULT_SHAPES_MISSIONS: ShapesMissionMeta[] = SHAPES_MISSION_METAS.filter((m) => m.tier === 'default');
export const MORE_SHAPES_MISSIONS: ShapesMissionMeta[] = SHAPES_MISSION_METAS.filter((m) => m.tier === 'more');

export const SHAPES_MISSION_IDS: ReadonlySet<string> = new Set(SHAPES_MISSION_METAS.map((m) => m.id));

export function isShapesMissionId(id: string | undefined | null): id is string {
  return !!id && SHAPES_MISSION_IDS.has(id);
}

export function shapesMissionMetaById(id: string | undefined | null): ShapesMissionMeta | undefined {
  return id ? SHAPES_MISSION_METAS.find((m) => m.id === id) : undefined;
}

/**
 * Filter shapes missions by a class's assigned `missions` list.
 * Backwards-compatible: if the list is empty/absent or contains no `shapes-*` entries,
 * all shapes missions remain available.
 */
export function filterShapesMissions(offered: string[] | undefined | null, matKind?: MaterialKind): ShapesMissionMeta[] {
  const hasShapesFilter = !!offered?.some((id) => SHAPES_MISSION_IDS.has(id));
  return SHAPES_MISSION_METAS.filter((m) => (!hasShapesFilter || offered!.includes(m.id)) && (!matKind || m.materials.includes(matKind)));
}

/** Start a blank Build-from-shapes design attached to a shapes math mission. */
export function startShapesMission(id: string, mat: MaterialProfile = CARDSTOCK_MATERIAL): Design {
  const meta = shapesMissionMetaById(id) ?? DEFAULT_SHAPES_MISSIONS[0];
  return {
    ...createDesign(mat),
    kind: 'waffle',
    sculpt: { shapes: {}, order: [] },
    mission: { id: meta.id, version: meta.version },
  };
}

/** Live stats currently masked by the active mission's Predict-then-Verify gate. */
export function maskedStatsFor(d: Pick<Design, 'mission'>): ReadonlySet<MaskedStat> {
  const meta = shapesMissionMetaById(d.mission?.id);
  if (!meta?.maskedStats?.length) return EMPTY_MASK;
  if (d.mission?.solved?.includes('math')) return EMPTY_MASK;
  return new Set(meta.maskedStats);
}

const EMPTY_MASK: ReadonlySet<MaskedStat> = new Set();
