// ONE_FRAME_PLAN.md U8: one question on an edge. Up to four pictures (Wall, Lid, Flap, More…) by level; the app's
// choice marked with a reason; every entry maps to an operation that already exists; endings now say why the app
// chose one; a joined edge's joint kinds have drawings.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { useStore } from '../src/store/store';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, createDesign, setMaterial, solve } from '../src/model/ops';
import { defaults, generate, templateById } from '../src/templates/registry';
import { chooseEdge, chooseFlap, edgeMenu, lidGrow, wallGrow } from '../src/easy/edgeMenu';
import { boardEnding, endingAdvice } from '../src/model/endings';
import { effectiveGrow } from '../src/views/ghost';
import { closeChoices } from '../src/easy/lid';
import { featureState } from '../src/easy/features';
import { translate } from '../src/i18n';
import { jointPic } from '../src/ui/Connections';

const s = () => useStore.getState();
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const box = (m = PLY) => generate(templateById('box')!, m, defaults(templateById('box')!));
const wallOf = (d: ReturnType<typeof box>) => {
  const t = Object.values(d.trays)[0];
  return d.order.find((id) => id !== t.baseId)!;
};

beforeEach(() => s().setPrefs({ mode: 'workshop', modeLocked: false, growMore: undefined }));

describe('the pictures an edge offers', () => {
  it('a box wall’s top: Wall, Lid and More… on plywood, the lid chosen because it closes the box', () => {
    const d = box();
    const m = edgeMenu(d, wallOf(d), 'e2', 'workshop')!;
    expect(m.entries).toEqual(['wall', 'lid', 'more']);
    expect(m).toMatchObject({ chosen: 'lid', why: 'edgeMenu.why.lid', flaps: null });
    // the lid's preview reaches the far wall and closes the box; the wall's stands up and closes nothing
    const lid = effectiveGrow(d, wallOf(d), 'e2', { ...m.lid!, adapt: false, span: null, sketch: null }).plain;
    expect(closeChoices(d, wallOf(d), 'e2', lid)).not.toBeNull();
    const wall = effectiveGrow(d, wallOf(d), 'e2', { ...m.wall!, adapt: false, span: null, sketch: null }).plain;
    expect(closeChoices(d, wallOf(d), 'e2', wall)).toBeNull();
  });

  it('card adds the Flap row, its choice a tuck on a top with its reason', () => {
    const d = box(CARD);
    const m = edgeMenu(d, wallOf(d), 'e2', 'workshop')!;
    expect(m.entries).toEqual(['wall', 'lid', 'flap', 'more']);
    expect(m.flaps).toMatchObject({ first: ['plain', 'tuck', 'glue'], more: ['dust', 'hang', 'foldover'], chosen: 'tuck', reason: 'endings.advice.top', now: 'none' });
  });

  it('a flat board’s free edge: a wall stands up from it, no lid', () => {
    const d = createDesign();
    setMaterial(d, PLY);
    const id = addRootPanel(d, 0, 0, 120, 80);
    solve(d);
    const m = edgeMenu(d, id, 'e0', 'workshop')!;
    expect(m).toMatchObject({ chosen: 'wall', lid: null, why: 'edgeMenu.why.wall' });
    expect(m.wall!.angle).toBe(90);
    expect(lidGrow(d, id, 'e0')).toBeNull();
    expect(wallGrow(d, id, 'e0')).not.toBeNull();
  });

  it('by level: Guided none, Quick build three at most, Workshop four', () => {
    const d = box(CARD);
    expect(edgeMenu(d, wallOf(d), 'e2', 'guided')).toBeNull();
    expect(edgeMenu(d, wallOf(d), 'e2', 'quick')!.entries).toEqual(['wall', 'lid', 'flap']);
    expect(edgeMenu(d, wallOf(d), 'e2', 'workshop')!.entries.length).toBeLessThanOrEqual(4);
    expect(featureState('edge.menu', 'guided')).toBe('hide');
    expect(featureState('edge.menu', 'quick')).toBe('show');
  });

  it('an edge joined to another board offers no pictures (its joint has its own)', () => {
    const d = box(CARD);
    expect(edgeMenu(d, Object.values(d.trays)[0].baseId, 'e0', 'workshop')).toBeNull();
  });
});

describe('every picture is an operation that already exists', () => {
  it('Wall and Lid set the grow preview, with no undo step; More… opens the card’s More', () => {
    const d = box();
    s().replaceDesign(d);
    const w = wallOf(s().design);
    s().select({ kind: 'edge', panelId: w, edge: 'e2' });
    const m = edgeMenu(s().design, w, 'e2', 'workshop')!;
    const past = s().past.length;
    chooseEdge('lid', m);
    expect(s().grow).toMatchObject({ angle: m.lid!.angle, height: m.lid!.height, follow: false });
    chooseEdge('wall', m);
    expect(s().grow).toMatchObject({ angle: m.wall!.angle, height: m.wall!.height });
    chooseEdge('more', m);
    expect(s().viewPrefs.growMore).toBe(true);
    expect(s().past.length).toBe(past);
    const src = readFileSync('src/easy/edgeMenu.ts', 'utf8');
    expect(src).toMatch(/st\.setGrow\(/);
    expect(src).toMatch(/setEnding\(d, panelId, edge, ending\)/);
  });

  it('a flap is one edit: the endings’ operation on a grown board, taken off with No flap', () => {
    const d = box(CARD);
    s().replaceDesign(d);
    const w = wallOf(s().design);
    const past = s().past.length;
    expect(chooseFlap(w, 'e2', 'tuck')).toBe(true);
    expect(s().past.length).toBe(past + 1);
    expect(boardEnding(s().design, w, 'e2')).toMatchObject({ kind: 'free', ending: 'tuck' });
    expect(chooseFlap(w, 'e2', 'none')).toBe(true);
    expect(boardEnding(s().design, w, 'e2')).toMatchObject({ ending: 'none' });
  });
});

describe('endings say why the app chose one', () => {
  it('a top: a tuck; a side: a glue flap; elsewhere a plain flap', () => {
    const d = box(CARD);
    const w = wallOf(d);
    expect(endingAdvice(d, w, 'e2')).toEqual({ ending: 'tuck', why: 'endings.advice.top' });
    const side = endingAdvice(d, w, 'e1');
    expect(['endings.advice.side', 'endings.advice.plain']).toContain(side.why);
    const flat = createDesign();
    setMaterial(flat, CARD);
    const id = addRootPanel(flat, 0, 0, 120, 80);
    solve(flat);
    expect(endingAdvice(flat, id, 'e0')).toEqual({ ending: 'plain', why: 'endings.advice.plain' });
  });
});

describe('a joined edge’s joint kinds, drawn', () => {
  it('finger, tabs and slots, slit lock, glue flap, fold, and a living hinge for a fold in plywood', () => {
    const ply = box();
    const card = box(CARD);
    const c = Object.values(ply.connections)[0];
    const cc = Object.values(card.connections)[0];
    expect(jointPic(ply, c, 'finger')).toBe('jointFinger');
    expect(jointPic(ply, c, 'tabslot')).toBe('jointTabslot');
    expect(jointPic(card, cc, 'lock')).toBe('jointLock');
    expect(jointPic(card, cc, 'glue')).toBe('jointGlue');
    expect(jointPic(card, cc, 'fold')).toBe('jointFold');
    expect(jointPic(ply, c, 'fold')).toBe('jointLiving');
    expect(jointPic(ply, c, 'butt')).toBeNull();
  });
});

describe('the words', () => {
  it('in both languages', () => {
    for (const k of ['edgeMenu.title', 'edgeMenu.wall', 'edgeMenu.lid', 'edgeMenu.flap', 'edgeMenu.more', 'edgeMenu.chosen', 'edgeMenu.why.lid', 'edgeMenu.why.wall', 'edgeMenu.plain', 'edgeMenu.back', 'edgeMenu.noFlap', 'endings.advice.top', 'endings.advice.side', 'endings.advice.plain']) {
      expect(translate('he', k as never)).not.toBe(k);
      expect(translate('he', k as never)).not.toBe(translate('en', k as never));
    }
  });
});
