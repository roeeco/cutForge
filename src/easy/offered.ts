import type { Mode } from './features';

/**
 * The levels offered on the desktop. Guided and Quick build are hidden for now (the owner, 21 December 2026: the work
 * goes into Workshop, presets, pop-up and Build from shapes), so Workshop is the only one and the switches hide. Their
 * code stays: the phone still works at Guided's level, and adding a level back here brings back the switches, the
 * class setting, the saved choice and the level's browser tests (`needsLevel`, tests/e2e/util.ts).
 */
export const OFFERED_LEVELS: readonly Mode[] = ['workshop'];

/**
 * *Follow a mission* is hidden for now (the owner, 26 December 2026: it is to be made again later). While this is false
 * its card on the welcome screen, the goals on the stage, and its names in the teacher's view are not shown; a design
 * started from one opens as any other and keeps its mission in the file. The missions' code and their unit tests stay,
 * and `true` brings all of it back. Build from shapes' maths missions (`sculpt/missionDefs.ts`) are another thing.
 */
export const MISSIONS_OFFERED: boolean = false;
