// A flat hinged lid on plywood turns on pins unless another hinge is asked for (the owner, 11 December 2026,
// PLYWOOD_PRESETS_PLAN.md §9 question 1): the living hinge where pins cannot be had, and both, with the integrated
// hinge, a switch away.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addTray, autoConnect, createDesign } from '../src/model/ops';
import { boxLid, defaultHinge, hingeStyleOf, hingeStyleWhy, lidWhy, setBoxLid } from '../src/easy/lid';
import { boxSize } from '../src/model/boxSize';
import { generate, templateById } from '../src/templates/registry';
import { recognise, sentenceEntries } from '../src/templates/catalogue';
import { defaults } from '../src/templates/registry';

const PLY = MATERIALS.find((m) => m.kind === 'plywood')!;
const CARD = MATERIALS.find((m) => m.kind === 'card')!;

function box(m: (typeof MATERIALS)[number], w = 120, dp = 80, h = 60) {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, w, dp);
  const tray = addTray(d, base, h)!;
  autoConnect(d);
  return { d, tray };
}

describe('pin hinges are the default for a flat hinged lid on plywood', () => {
  it('the Lid section\'s Hinged puts a plywood lid on pins, its inside kept', () => {
    const { d, tray } = box(PLY);
    const inside = boxSize(d, tray, 'inside');
    expect(defaultHinge(d, tray)).toBe('pins');
    expect(setBoxLid(d, tray, 'hinged').ok).toBe(true);
    const lid = boxLid(d, tray);
    expect(lid).toMatchObject({ kind: 'hinged', pins: true });
    expect(hingeStyleOf(lid)).toBe('pins');
    expect(boxSize(d, tray, 'inside')).toEqual(inside);
    // and Hinged again keeps it
    expect(setBoxLid(d, tray, 'hinged').ok).toBe(true);
    expect(hingeStyleOf(boxLid(d, tray))).toBe('pins');
  });

  it('the other hinges are a switch away, and back', () => {
    const { d, tray } = box(PLY);
    setBoxLid(d, tray, 'hinged');
    expect(hingeStyleWhy(d, tray, 'living')).toBeNull();
    expect(setBoxLid(d, tray, 'hinged', undefined, 'living').ok).toBe(true);
    expect(boxLid(d, tray)).toMatchObject({ kind: 'hinged', living: true });
    expect(setBoxLid(d, tray, 'hinged', undefined, 'chest').ok).toBe(true);
    expect(hingeStyleOf(boxLid(d, tray))).toBe('chest');
    expect(setBoxLid(d, tray, 'hinged', undefined, 'pins').ok).toBe(true);
    expect(hingeStyleOf(boxLid(d, tray))).toBe('pins');
    // none of them leaves a board behind
    expect(setBoxLid(d, tray, 'none').ok).toBe(true);
    const fresh = box(PLY);
    expect(d.order.length).toBe(fresh.d.order.length);
  });

  it('a box too narrow for two pin hinges gets the living hinge', () => {
    const { d, tray } = box(PLY, 40, 60, 60);
    expect(hingeStyleWhy(d, tray, 'pins')).toBe('sen.why.pinRoom');
    expect(defaultHinge(d, tray)).toBe('living');
    expect(lidWhy(d, tray, 'hinged')).toBeNull();
    expect(setBoxLid(d, tray, 'hinged').ok).toBe(true);
    expect(hingeStyleOf(boxLid(d, tray))).toBe('living');
  });

  it('card keeps its folded lid', () => {
    const { d, tray } = box(CARD);
    expect(setBoxLid(d, tray, 'hinged').ok).toBe(true);
    const lid = boxLid(d, tray);
    expect(lid.kind === 'hinged' && !lid.pins && !lid.chest).toBe(true);
  });

  it("the sentence's Box with a hinged lid is the pin-hinge box on plywood, the hinged tray on card", () => {
    const box = templateById('box')!;
    const p = defaults(box);
    const ply = sentenceEntries(PLY, p).map(String);
    expect(ply).toContain('style:pinHinge');
    expect(ply).not.toContain('style:hingedTray');
    const card = sentenceEntries(CARD, p).map(String);
    expect(card).toContain('style:hingedTray');
    expect(card).not.toContain('style:pinHinge');
  }, 180_000);

  it('the word *hinged* still builds a living hinge on plywood (pins are their own word)', () => {
    const box = templateById('box')!;
    const d = generate(box, PLY, { ...defaults(box), lid: 'hinged' });
    expect(recognise(d)?.v.id).toBe('hingedTray');
    const e = generate(box, PLY, { ...defaults(box), lid: 'pins' });
    expect(recognise(e)?.v.id).toBe('pinHinge');
  });
});
