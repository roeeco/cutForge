// The parts list (Workshop M4, src/ui/PartsNav.tsx): *Show only these* leaves the other boards out of the 3D view, but
// never a selected board nor one added since; Focus, *Show in 3D* and *Show on sheet* go to their view and ask it to frame
// the boards. None of it is an edit: the history is as it was, and a new design shows every board again.
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { defaults, generate, templateById } from '../src/templates/registry';
import { addRootPanel, solve } from '../src/model/ops';
import { isolationHides, useStore } from '../src/store/store';
import { shownBox } from '../src/views/pose';
import { layoutOf } from '../src/model/layout';
import type { Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const organiser = () => {
  const def = templateById('organiser')!;
  return generate(def, PLY, defaults(def));
};
const st = () => useStore.getState();

describe('the parts list: view only', () => {
  beforeEach(() => {
    st().setPrefs({ mode: 'workshop', modeLocked: false });
    st().replaceDesign(organiser());
    st().setView('3d');
  });

  it('Show only these: the other boards are left out of 3D, framed, and no undo step is made', () => {
    const d = st().design;
    const past = st().past.length;
    const keep = d.order.filter((id) => d.panels[id].divider || /div/.test(id)).slice(0, 2);
    expect(keep.length).toBe(2);
    st().isolate(keep);
    expect(st().isolated?.ids).toEqual(keep);
    expect(isolationHides(st()).sort()).toEqual(d.order.filter((id) => !keep.includes(id)).sort());
    expect(st().frameReq?.ids).toEqual(keep);
    expect(st().past.length).toBe(past);
    expect(st().design).toBe(d);
    // Show all parts
    st().isolate(null);
    expect(st().isolated).toBeNull();
    expect(isolationHides(st())).toEqual([]);
  });

  it('a selected board, or one added since, is never left out', () => {
    const d = st().design;
    const [a, b] = d.order;
    st().isolate([a]);
    expect(isolationHides(st())).toContain(b);
    st().select({ kind: 'panel', id: b });
    expect(isolationHides(st())).not.toContain(b);
    st().select(null);
    let added = '';
    st().apply((x) => void (added = addRootPanel(x as Design, 400, 0, 60, 40)));
    expect(added).not.toBe('');
    expect(isolationHides(st())).not.toContain(added);
  });

  it('a new design shows every board again', () => {
    st().isolate([st().design.order[0]]);
    st().replaceDesign(organiser());
    expect(st().isolated).toBeNull();
    expect(st().frameReq).toBeNull();
  });

  it('Show on sheet goes to the sheets (not the nets) and asks for the boards framed; Show in 3D comes back and frames them there', () => {
    const id = st().design.order[1];
    st().setPrefs({ planMode: 'nets' });
    st().showParts([id], 'sheet');
    expect(st().view).toBe('2d');
    expect(st().viewPrefs.planMode).toBeUndefined();
    expect(st().planFocus?.ids).toEqual([id]);
    st().showParts([id], '3d');
    expect(st().view).toBe('3d');
    expect(st().frameReq?.ids).toEqual([id]);
  });

  it('Show in 3D of a board left out: it joins those shown', () => {
    const [a, b] = st().design.order;
    st().isolate([a]);
    st().showParts([b], '3d');
    expect(st().isolated?.ids).toEqual([a, b]);
  });

  it('one copy of a piece on the sheets: it is the copy the cut plan acts on', () => {
    const d = JSON.parse(JSON.stringify(st().design)) as Design;
    const id = d.order.find((x) => /divX1/.test(x))!;
    d.pieces[id] = { ...(d.pieces[id] ?? {}), quantity: 2 };
    st().replaceDesign(d);
    const { copies, placements } = layoutOf(st().design);
    const mine = copies.filter((c) => c.panels.some((n) => n.panelId === id));
    expect(mine.length).toBe(2);
    expect(mine.every((c) => placements[c.key])).toBe(true);
    st().showParts([id], 'here', mine[1].key);
    expect(st().sheetCopy).toBe(mine[1].key);
    expect(st().planFocus?.copy).toBe(mine[1].key);
  });
});

describe('framing some boards', () => {
  it('the box of a few boards and their flaps is inside the box of the whole design', () => {
    const def = templateById('carton')!;
    const d = generate(def, CARD, defaults(def));
    solve(d);
    const all = shownBox(d);
    const one = shownBox(d, {}, [d.order[0]]);
    expect(one.isEmpty()).toBe(false);
    expect(all.containsBox(one)).toBe(true);
    expect(one.getSize(new (all.min.constructor as any)()).length()).toBeLessThan(all.getSize(new (all.min.constructor as any)()).length());
  });
});
