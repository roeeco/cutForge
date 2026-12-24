// What an edit did to the box, checked as it is made (src/easy/afterEdit.ts; the owner's ask: limit what breaks the
// net or the assembly, fortify the repair). A glue flap set wider than its room, or a divider raised into a flap that
// closes the box, is put right as part of the same edit; an edit that would take the box apart (an outline crossing
// itself, boards running into each other) is not made, unless the student says to make it anyway. *Fix* is tried on a
// copy and made only when its problem is gone and nothing new stops the cut; *Fix all* fixes each in turn.
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { styleById } from '../src/templates/styles';
import { paramsFor } from '../src/templates/dielines';
import { addDetail, addRootPanel, createDesign, setConnection, setPanelSize, solve } from '../src/model/ops';
import { gluedFlaps } from '../src/model/foldChecks';
import { validate } from '../src/model/validate';
import { checkEdit } from '../src/easy/afterEdit';
import { fixAll, fixIssue } from '../src/easy/fix';
import { dividerLine } from '../src/easy/recipes';
import { useStore } from '../src/store/store';
import type { Design } from '../src/model/types';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const C4 = MATERIALS.find((m) => m.id === 'corr-4')!;
const copy = (d: Design) => JSON.parse(JSON.stringify(d)) as Design;
const keys = (d: Design) => validate(d).map((i) => i.key);

describe('an edit that breaks the box is mended as it is made', () => {
  it('glue flaps set wider than the room between the card stand’s supports: narrowed back, in the same edit', () => {
    const def = templateById('stand')!;
    const before = generate(def, CARD, defaults(def));
    const after = copy(before);
    for (const f of gluedFlaps(after)) if (after.connections[f.conn].flap != null) setConnection(after, f.conn, { flap: 10 });
    solve(after);
    expect(keys(after)).toContain('val.flapsCollide');
    const c = checkEdit(before, after);
    expect(c.broke).toEqual([]);
    expect(c.mended.map((i) => i.key)).toContain('val.flapsCollide');
    expect(keys(c.design)).not.toContain('val.flapsCollide');
  });
  it('a divider raised into the dust flaps under a hinged lid: made just lower than them', () => {
    const s = styleById('hingedTray')!;
    const d = generate(templateById(s.structure)!, C4, paramsFor(s, { w: 80, d: 55, h: 100, material: C4 })!);
    const B = d.panels[Object.values(d.trays).find((t) => !t.lidOf)!.baseId];
    const id = dividerLine(d, B.id, { x: 5, y: B.h / 2 }, { x: B.w - 5, y: B.h / 2 })!.id;
    const before = copy(d);
    const was = before.panels[id].h;
    const after = copy(d);
    setPanelSize(after, id, undefined, was + 20);
    expect(keys(after)).toContain('val.flapHitsDivider');
    const c = checkEdit(before, after);
    expect(c.broke).toEqual([]);
    expect(c.mended.map((i) => i.key)).toContain('val.flapHitsDivider');
    expect(c.design.panels[id].h).toBeLessThan(was + 20);
    expect(c.design.panels[id].h).toBeGreaterThan(was - 1);
    expect(keys(c.design)).not.toContain('val.flapHitsDivider');
  });
  it('what the design had before is not the edit’s, and is left alone', () => {
    const def = templateById('stand')!;
    const before = generate(def, CARD, defaults(def));
    for (const f of gluedFlaps(before)) if (before.connections[f.conn].flap != null) setConnection(before, f.conn, { flap: 10 });
    solve(before);
    const after = copy(before);
    after.panels[after.order[0]].name = 'renamed';
    const c = checkEdit(before, after);
    expect(c.mended).toEqual([]);
    expect(c.design).toBe(after);
  });
});

/** A board whose outline is made to cross itself (two corners swapped). */
function crossed(d: Design, id: string) {
  const k = d.panels[id].sketch;
  if (k.kind !== 'poly') throw new Error('not a polygon');
  const [a, b] = [k.pts[1], k.pts[2]];
  k.pts[1] = b;
  k.pts[2] = a;
}

describe('an edit that would take the box apart is not made unasked', () => {
  beforeEach(() => useStore.getState().setPrefs({ mode: 'workshop', modeLocked: false }));
  it('an outline crossing itself: the design stays as it was, and the note says why; *Do it anyway* makes it', () => {
    const d = createDesign(CARD);
    const id = addRootPanel(d, 0, 0, 80, 50);
    solve(d);
    const c = checkEdit(
      d,
      (() => {
        const x = copy(d);
        crossed(x, id);
        return x;
      })(),
    );
    expect(c.broke.map((i) => i.key)).toEqual(['val.selfCross']);
    const st = useStore.getState();
    st.replaceDesign(d);
    const was = useStore.getState().design;
    useStore.getState().apply((x) => crossed(x as Design, id));
    expect(useStore.getState().design).toBe(was);
    expect(useStore.getState().past.length).toBe(0);
    const note = useStore.getState().editNote!;
    expect(note.kind).toBe('refused');
    expect(note.issues.map((i) => i.key)).toEqual(['val.selfCross']);
    useStore.getState().keepEdit();
    expect(keys(useStore.getState().design)).toContain('val.selfCross');
    expect(useStore.getState().past.length).toBe(1);
    expect(useStore.getState().editNote).toBe(null);
    useStore.getState().undo();
    expect(useStore.getState().design).toBe(was);
  });
  it('*Do it anyway* does nothing once the design has moved on', () => {
    const d = createDesign(CARD);
    const id = addRootPanel(d, 0, 0, 80, 50);
    solve(d);
    useStore.getState().replaceDesign(d);
    useStore.getState().apply((x) => crossed(x as Design, id));
    useStore.getState().apply((x) => void ((x as Design).panels[id].name = 'moved on'));
    const now = useStore.getState().design;
    useStore.getState().keepEdit();
    expect(useStore.getState().design).toBe(now);
  });
});

describe('Fix and Fix all', () => {
  /** A board with two holes too near its edges. */
  function holed() {
    const d = createDesign(CARD);
    const id = addRootPanel(d, 0, 0, 120, 80);
    addDetail(d, id, 'circle', 'cut', 6, 40, 10, 10);
    addDetail(d, id, 'circle', 'cut', 114, 40, 10, 10);
    solve(d);
    return d;
  }
  it('a fix is made only when its problem is gone and nothing new stops the cut', () => {
    const d = holed();
    const i = validate(d).find((x) => x.key === 'val.tooThin')!;
    expect(fixIssue(d, i)).toBe(true);
    expect(validate(d).filter((x) => x.key === 'val.tooThin').length).toBe(1);
  });
  it('Fix all fixes each in turn, as one undo step, and says how many', () => {
    useStore.getState().replaceDesign(holed());
    expect(keys(useStore.getState().design).filter((k) => k === 'val.tooThin').length).toBe(2);
    useStore.getState().fixAll();
    expect(keys(useStore.getState().design)).not.toContain('val.tooThin');
    expect(useStore.getState().past.length).toBe(1);
    const note = useStore.getState().editNote!;
    expect(note.kind).toBe('fixed');
    expect(note.issues.length).toBe(2);
    expect(note.left).toBe(0);
  });
  it('fixAll leaves what it cannot fix', () => {
    const d = holed();
    crossed(d, d.order[0]);
    const done = fixAll(d);
    expect(keys(d)).toContain('val.selfCross');
    expect(done.every((i) => i.key !== 'val.selfCross')).toBe(true);
  });
});

describe('an edit that makes the net too big for its sheet says so', () => {
  it('a card box made 200 mm tall: two walls cut off to fit, named in the edit check; back to 40, nothing to say', async () => {
    const { addTray, setTrayHeight } = await import('../src/model/ops');
    // on card's sheet before 24 December 2026 (the 688 × 488 one holds it whole)
    const before = createDesign({ ...CARD, sheetW: 500, sheetH: 300 });
    const b = addRootPanel(before, 0, 0, 120, 85);
    const id = addTray(before, b, 40)!;
    solve(before);
    const after = copy(before);
    setTrayHeight(after, id, 200);
    const c = checkEdit(before, after);
    expect(c.broke).toEqual([]);
    expect(c.cut).toHaveLength(2);
    for (const k of c.cut) expect(c.design.connections[k]).toMatchObject({ split: true, autoCut: true, kind: 'glue' });
    // made taller again, only a fold cut now is news (at 210 a third wall goes); made 40 again the cuts go, and there
    // is nothing to say
    const taller = copy(c.design);
    setTrayHeight(taller, id, 210);
    const more = checkEdit(c.design, taller).cut;
    expect(more).toHaveLength(1);
    expect(c.cut).not.toContain(more[0]);
    const back = copy(c.design);
    setTrayHeight(back, id, 40);
    expect(checkEdit(c.design, back).cut).toEqual([]);
  });
});
