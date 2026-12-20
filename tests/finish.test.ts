// ONE_FRAME_PLAN.md U10: one finish. Whether a design is ready to cut is worked out once (`readyOf`) for the badge,
// Guided's dot on the Cut tab and the Cut step's card; the badge is in the top bar at every level, and the export
// dialog opens on the problems and Download, its options folded.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, setMaterial, solve } from '../src/model/ops';
import { readyOf } from '../src/easy/ready';
import { useStore } from '../src/store/store';
import { featureState } from '../src/easy/features';
import { translate } from '../src/i18n';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const s = () => useStore.getState();

function tooBig() {
  const d = createDesign();
  setMaterial(d, PLY);
  const id = addRootPanel(d, 0, 0, PLY.sheetW + 50, 100);
  solve(d);
  return { d, id };
}

beforeEach(() => {
  s().setPrefs({ mode: 'quick', modeLocked: false });
});

describe('ready to cut, worked out once', () => {
  it('nothing to cut yet: empty, not ready to cut, and no badge', () => {
    const d = createDesign();
    // EDITOR_CLARITY_PLAN.md P0 output protection: an empty design has no file to send, so it is not ready
    expect(readyOf(d)).toMatchObject({ empty: true, ok: false, blockers: [] });
  });

  it('a board too big for its sheet stops the cut; its fix makes it ready', () => {
    const { d } = tooBig();
    const r = readyOf(d);
    expect(r).toMatchObject({ empty: false, ok: false });
    expect(r.blockers.map((i) => i.key)).toContain('val.tooBig');
    s().replaceDesign(d);
    s().fixAll();
    expect(readyOf(s().design)).toMatchObject({ ok: true, blockers: [] });
  });

  it('a board that fits is ready', () => {
    const d = createDesign();
    setMaterial(d, PLY);
    addRootPanel(d, 0, 0, 100, 80);
    solve(d);
    expect(readyOf(d)).toMatchObject({ empty: false, ok: true });
  });
});

describe('one badge at every level', () => {
  it('the top bar shows the same badge at every level, and Guided’s dot reads the same state', () => {
    const bar = readFileSync('src/ui/TopBar.tsx', 'utf8');
    expect(bar).toMatch(/<ReadyBadge \/>/);
    expect(bar).not.toMatch(/problemsOnly|guided \? null : badge/);
    const tabs = readFileSync('src/ui/StepTabs.tsx', 'utf8');
    expect(tabs).toMatch(/useReady\(\)/);
    expect(tabs).not.toMatch(/validateOrNull/);
  });

  it('the Cut step’s card is Quick build’s and Workshop’s; Guided’s Cut sheet lists its own', () => {
    expect(featureState('cut.card', 'quick')).toBe('show');
    expect(featureState('cut.card', 'workshop')).toBe('show');
    expect(featureState('cut.card', 'guided')).toBe('hide');
  });

  it('the words, in both languages', () => {
    for (const k of ['cut.okLine', 'export.more', 'export.kerfShort', 'export.kerfCompShort'] as const) {
      expect(translate('en', k, { k: '0.1' })).not.toBe(k);
      expect(translate('he', k, { k: '0.1' })).not.toBe(k);
      expect(translate('he', k, { k: '0.1' })).not.toBe(translate('en', k, { k: '0.1' }));
    }
  });
});

describe('the export dialog opens on the problems and Download', () => {
  it('its options are folded under More options, closed until opened, and kept', () => {
    expect(s().viewPrefs.exportMore).toBeFalsy();
    const src = readFileSync('src/ui/ExportDialog.tsx', 'utf8');
    // the problems come before the options, and every option is inside them
    const problems = src.indexOf('data-testid="export-issues"');
    const more = src.indexOf('data-testid="export-more"');
    const options = src.indexOf('data-testid="export-options"');
    expect(problems).toBeGreaterThan(0);
    expect(problems).toBeLessThan(more);
    for (const id of ['fmt-svg', 'kerf-choice', 'export-sizes', 'export-scope', 'export-annotate', 'export-spec', 'kerf-box']) expect(src.indexOf(`data-testid="${id}"`), id).toBeGreaterThan(options);
    s().setPrefs({ exportMore: true });
    expect(s().viewPrefs.exportMore).toBe(true);
    s().setPrefs({ exportMore: false });
  });
});
