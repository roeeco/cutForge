import type { Mode } from './features';

/**
 * The levels offered on the desktop. Guided and Quick build are hidden for now (the owner, 21 December 2026: the work
 * goes into Workshop, presets, pop-up and Build from shapes), so Workshop is the only one and the switches hide. Their
 * code stays: the phone still works at Guided's level, and adding a level back here brings back the switches, the
 * class setting, the saved choice and the level's browser tests (`needsLevel`, tests/e2e/util.ts).
 */
export const OFFERED_LEVELS: readonly Mode[] = ['workshop'];
