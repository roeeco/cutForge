// L2: Compare Ways to Build — structural intent preservation and Pareto filtering tests.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addTray, createDesign, solve } from '../src/model/ops';
import { setBoxSize } from '../src/model/boxSize';
import { setBoxLid } from '../src/easy/lid';
import { candidatesFor, measure, offer, readBox, type Built, type Candidate } from '../src/templates/dielines';
import { intentOf, isStyleAllowedForIntent, paretoFilter } from '../src/templates/layoutRank';
import { styleById } from '../src/templates/styles';
import type { MaterialProfile } from '../src/model/types';

const mat = (id: string) => MATERIALS.find((m) => m.id === id)!;
const CARD = mat('card-0.5');
const CORR = mat('corr-1.6');
const PLY = mat('ply-3');

function handBox(m: MaterialProfile, w: number, dd: number, h: number, lid?: 'hinged' | 'liftoff') {
  const d = createDesign(m);
  const b = addRootPanel(d, 0, 0, w, dd);
  const t = addTray(d, b, h)!;
  setBoxSize(d, t, { w, d: dd, h }, 'inside');
  solve(d);
  if (lid) setBoxLid(d, t, lid);
  solve(d);
  return { d, t };
}

describe('L2: layoutRank and Pareto selection', () => {
  it('corr-1.6 lift-off lid box (120 × 80 × 50) offers hingedTray, rollEndMailer, rolledTwoPiece, and a tuck/lock mailer as valid better alternatives', () => {
    const { d } = handBox(CORR, 120, 80, 50, 'liftoff');
    const cs = candidatesFor(d);
    const ids = cs.map((c) => c.style.id);
    expect(cs.every((c) => c.better)).toBe(true);
    expect(ids).toEqual(expect.arrayContaining(['hingedTray', 'rollEndMailer', 'rolledTwoPiece']));
    expect(ids.some((id) => id === 'tuckMailer' || id === 'lockMailer')).toBe(true);
  }, 60_000);

  it('card-0.5 open tray (120 × 80 × 50) offers lockTray as better', () => {
    const { d } = handBox(CARD, 120, 80, 50);
    const cs = candidatesFor(d);
    expect(cs.some((c) => c.style.id === 'lockTray' && c.better)).toBe(true);
  }, 60_000);

  it('ply-3 open finger-joint tray produces no better offer', () => {
    const { d } = handBox(PLY, 120, 80, 50);
    expect(candidatesFor(d)).toEqual([]);
  }, 60_000);

  it('never promotes unrequested counterDisplay, displayTray, window, hanger, or tearStrip to better', () => {
    const { d } = handBox(CORR, 120, 80, 50);
    const box = readBox(d)!;
    const intent = intentOf(d, box);
    expect(intent.hasHeader).toBe(false);
    expect(intent.openFront).toBe(false);
    expect(intent.hasWindow).toBe(false);
    expect(intent.hasHanger).toBe(false);
    expect(intent.hasTearStrip).toBe(false);

    expect(isStyleAllowedForIntent(styleById('counterDisplay')!, intent)).toBe(false);
    expect(isStyleAllowedForIntent(styleById('displayTray')!, intent)).toBe(false);
    expect(isStyleAllowedForIntent(styleById('windowCarton')!, intent)).toBe(false);
    expect(isStyleAllowedForIntent(styleById('rteHanger')!, intent)).toBe(false);
    expect(isStyleAllowedForIntent(styleById('tearMailer')!, intent)).toBe(false);

    const better = candidatesFor(d);
    const betterIds = better.map((c) => c.style.id);
    expect(betterIds).not.toContain('counterDisplay');
    expect(betterIds).not.toContain('displayTray');
    expect(betterIds).not.toContain('windowCarton');
    expect(betterIds).not.toContain('rteHanger');
    expect(betterIds).not.toContain('tearMailer');

    // Also synthetic check: a style that only offers an unrequested window/hanger trait cannot be promoted to better
    const curMeasure = { pieces: 1, sheets: 1, board: 10000, cut: 500, glue: 0, tabs: 4, traits: [] };
    const fakeBuilt: Built = {
      style: { id: 'fakeExtra', structure: 'box', words: {}, group: 'boxes', uses: ['gift'], status: 'stable' },
      design: { ...d, template: { id: 'box', version: 1, params: {} } },
      measure: { pieces: 1, sheets: 1, board: 10000, cut: 500, glue: 0, tabs: 4, traits: ['window', 'hangs', 'tearStrip'] },
      variant: null,
      record: 'fake',
    };
    const offered = offer(box, curMeasure, null, [fakeBuilt]);
    expect(offered).toEqual([]);
  }, 60_000);

  it('paretoFilter separates strictly dominated candidates from the non-dominated frontier', () => {
    const mk = (id: string, m: Partial<ReturnType<typeof measure>>): Candidate => ({
      style: styleById('lockTray')!,
      params: {},
      variant: id,
      measure: { pieces: 1, sheets: 1, board: 10000, cut: 800, glue: 0, tabs: 4, traits: ['reclosable'], ...m },
      advantages: [],
      drawbacks: [],
      better: true,
      loses: [],
      same: false,
    });
    const a = mk('strictWinner', { board: 9000, cut: 700, glue: 0 });
    const b = mk('dominated', { board: 9800, cut: 780, glue: 0 });
    const c = mk('tradeoffMoreBoardLessCut', { board: 11000, cut: 500, glue: 0 });

    const { nonDominated, dominated } = paretoFilter([a, b, c]);
    expect(nonDominated.map((x) => x.variant)).toEqual(['strictWinner', 'tradeoffMoreBoardLessCut']);
    expect(dominated.map((x) => x.variant)).toEqual(['dominated']);
  });
});
