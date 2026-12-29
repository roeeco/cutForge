// ONE_FRAME_PLAN.md U7: cards that open by depth. One folding section for every card, its open state kept per viewer;
// a board's card with at most four labelled actions; the nothing-selected card's facts first and every section but the
// template's sizes folded; Guided's *More about this box* one level deeper in place; and the shared parts that Guided
// once hid only by not mounting them obey Guided's column.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { useStore } from '../src/store/store';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, setMaterial, solve } from '../src/model/ops';
import { defaults, generate, templateById } from '../src/templates/registry';
import { designFacts } from '../src/ui/DesignFacts';
import { setSectionOpen } from '../src/ui/Section';
import { MAX_ACTIONS } from '../src/ui/PartTools';
import { featureState } from '../src/easy/features';
import { translate } from '../src/i18n';

const s = () => useStore.getState();
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const en = (k: string, v?: Record<string, string | number>) => translate('en', k as never, v);

beforeEach(() => s().setPrefs({ mode: 'quick', modeLocked: false, sections: {} }));

describe('one section for every card', () => {
  it('the hand-made folding headers are gone: each card uses Section', () => {
    for (const f of ['src/ui/EndingsUI.tsx', 'src/ui/DesignSettings.tsx', 'src/ui/Connections.tsx', 'src/ui/Inspector.tsx', 'src/guided/steps/Build.tsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toMatch(/<Section\b/);
      expect(src, f).not.toMatch(/className="collapse-head"/);
    }
  });

  it('its open state is kept per viewer, by id, beside the others', () => {
    setSectionOpen('endings', true);
    setSectionOpen('partMore', false);
    expect(s().viewPrefs.sections).toMatchObject({ endings: true, partMore: false });
    setSectionOpen('endings', false);
    expect(s().viewPrefs.sections).toMatchObject({ endings: false, partMore: false });
  });
});

describe('a board’s card', () => {
  it('at most four actions, each a labelled button, in Quick build and Workshop', () => {
    expect(MAX_ACTIONS).toBe(4);
    expect(featureState('part.actions', 'quick')).toBe('show');
    expect(featureState('part.actions', 'workshop')).toBe('show');
    expect(featureState('part.actions', 'guided')).toBe('hide');
    expect(en('part.cutHole')).toBe('Cut a window');
    expect(translate('he', 'part.cutHole')).not.toBe('Cut a window');
  });
});

describe('nothing selected: the design’s facts first', () => {
  it('none before there is a piece', () => {
    expect(designFacts(en as never, createDesign())).toBeNull();
  });

  it('a board of your own: what it is, its pieces and sheets (no box, no size)', () => {
    const d = createDesign();
    setMaterial(d, PLY);
    addRootPanel(d, 0, 0, 120, 80);
    solve(d);
    expect(designFacts(en as never, d)).toMatchObject({ what: 'Your own design', size: null, pieces: 1, sheets: 1 });
  });

  it('a box from a template: its name and its outside size', () => {
    const tpl = templateById('box')!;
    const d = generate(tpl, PLY, defaults(tpl));
    const f = designFacts(en as never, d)!;
    expect(f.what.toLowerCase()).toBe(en(tpl.name).toLowerCase());
    const b = d.trays[Object.keys(d.trays)[0]];
    expect(f.size).toContain(String(d.template!.params.width ?? d.panels[b.baseId].w));
    expect(f.size).toMatch(/^\d[\d.]* × \d[\d.]* × \d[\d.]* mm$/);
    expect(f.pieces).toBeGreaterThan(4);
    expect(f.sheets).toBeGreaterThanOrEqual(1);
  });

  it('every section but the template’s sizes and the joints starts folded, and the facts come first', () => {
    const src = readFileSync('src/ui/DesignSettings.tsx', 'utf8');
    expect(src).toMatch(/prefs\.sections\?\.\[k\] \?\? \(k === 'template' \|\| k === 'joints'\)/);
    expect(src).not.toMatch(/SHORT_STAGE/);
    expect(src.indexOf('<DesignFacts />')).toBeLessThan(src.indexOf("section('template'"));
  });

  it('the words, in both languages', () => {
    for (const k of ['facts.what', 'facts.size', 'facts.pieces', 'facts.cut', 'facts.own', 'facts.shapes']) {
      const v = { n: 2, s: 1, pct: 30 };
      expect(translate('he', k as never, v)).not.toBe(k);
      expect(translate('he', k as never, v)).not.toBe(en(k, v));
    }
    expect(en('facts.cut', { n: 1, s: 1, pct: 12 })).toBe('1 piece on 1 sheet · 12% used');
  });
});

describe('More… at every level', () => {
  it('Guided’s More about this box opens one level deeper, in place', () => {
    const src = readFileSync('src/guided/steps/Build.tsx', 'utf8');
    expect(src).toMatch(/<ModeOverride\.Provider value="quick">/);
    expect(src).toMatch(/<DesignFacts \/>/);
    expect(readFileSync('src/ui/Inspector.tsx', 'utf8')).toMatch(/<ModeOverride\.Provider value=\{more \? 'workshop' : null\}>/);
  });
});

describe('real gates for the shared parts', () => {
  it('Guided’s column hides them, and each is asked for where it is mounted', () => {
    for (const f of ['gizmo', 'arrays', 'copies', 'foldSlider', 'viewSettings'] as const) expect(featureState(f, 'guided'), f).toBe('hide');
    const stage = readFileSync('src/views/View3D.tsx', 'utf8');
    for (const f of ['gizmo', 'foldSlider', 'viewSettings']) expect(stage, f).toMatch(new RegExp(`useFeature\\('${f}'\\)`));
    const insp = readFileSync('src/ui/Inspector.tsx', 'utf8');
    expect(insp).toMatch(/<Gate f="arrays">\s*<ArraySection/);
    expect(insp).toMatch(/<Gate f="copies">\s*<Stepper/);
    expect(readFileSync('src/ui/StepTabs.tsx', 'utf8')).toMatch(/useFeature\('cutplan'\)/);
  });
});
