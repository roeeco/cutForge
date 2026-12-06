// A box whose walls were added one by one is made one box once its last wall goes on (the owner, 6 December 2026:
// "make boxes that their walls are joined one by one recognised"): its base's card then has the box's height, joints
// and lid, and a packaging style is offered for it (src/model/adoptBox.ts).
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, autoConnect, createDesign, growPanel, setPanelSize, solve } from '../src/model/ops';
import { adoptBox, newlyWalled, releaseBox, wallRing } from '../src/model/adoptBox';
import { trayWalls } from '../src/model/trays';
import { boxSize } from '../src/model/boxSize';
import { readBox } from '../src/templates/dielines';
import { validate } from '../src/model/validate';
import { checkEdit } from '../src/easy/afterEdit';
import { blocking } from '../src/easy/fix';
import { useStore } from '../src/store/store';
import type { ConnectionKind, Design } from '../src/model/types';

const CARD = MATERIALS.find((m) => m.id === 'card-0.5')!;
const PLY = MATERIALS.find((m) => m.kind === 'plywood')!;
const copy = (d: Design) => JSON.parse(JSON.stringify(d)) as Design;

/** A board 100 × 60 with walls grown on `edges`, `h` high (a list: each its own). */
function walled(m = CARD, edges = [0, 1, 2, 3], h: number | number[] = 40, kind: ConnectionKind = m.kind === 'plywood' ? 'finger' : 'fold') {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, 100, 60);
  const walls = edges.map((e, k) => growPanel(d, base, e, { height: Array.isArray(h) ? h[k] : h, angle: 90, dir: 'up', kind })!.panelId);
  autoConnect(d);
  solve(d);
  return { d, base, walls };
}

describe('walls all around a board, added one by one', () => {
  it('are found as a box’s: one on each edge, all one height', () => {
    const { d, base, walls } = walled();
    const r = wallRing(d, base)!;
    expect(r).not.toBeNull();
    expect(r.walls.sort()).toEqual([...walls].sort());
    expect(r.height).toBeCloseTo(40 + CARD.thickness, 6);
    expect(r.wallKind).toBe('fold');
    expect(r.corners.length).toBe(4);
  });
  it('are not, with an edge left open, or walls of different heights', () => {
    expect(wallRing(walled(CARD, [0, 1, 2]).d, walled(CARD, [0, 1, 2]).base)).toBeNull();
    const t = walled(CARD, [0, 1, 2, 3], [40, 40, 40, 30]);
    expect(wallRing(t.d, t.base)).toBeNull();
  });
  it('made a box: the boards stay, the box has their height, and a packaging style can read it', () => {
    const { d, base, walls } = walled();
    const before = copy(d);
    const id = adoptBox(d, wallRing(d, base)!);
    expect(d.trays[id].baseId).toBe(base);
    expect(trayWalls(d, id).sort()).toEqual([...walls].sort());
    for (const w of walls) expect(d.panels[w].h).toBeCloseTo(before.panels[w].h, 6);
    expect(boxSize(d, id, 'outside')!.h).toBeCloseTo(40 + CARD.thickness, 6);
    expect(readBox(d)?.tray).toBe(id);
    expect(
      validate(d)
        .filter(blocking)
        .map((i) => i.key),
    ).toEqual([]);
  });
  it('plywood with finger joints: the box has their joints', () => {
    const { d, base } = walled(PLY);
    const r = wallRing(d, base)!;
    expect(r.wallKind).toBe('finger');
    expect(r.height).toBeCloseTo(40, 6);
    const id = adoptBox(d, r);
    expect(d.trays[id].wallKind).toBe('finger');
  });
  it('*Keep as boards* takes the box away, the boards as they were', () => {
    const { d, base, walls } = walled();
    const id = adoptBox(d, wallRing(d, base)!);
    releaseBox(d, id);
    expect(d.trays[id]).toBeUndefined();
    expect(Object.values(d.connections).some((c) => c.trayId)).toBe(false);
    for (const w of walls) expect(d.panels[w]).toBeDefined();
  });
});

describe('as an edit is made', () => {
  it('the last wall makes it a box; a box already walled is not made again', () => {
    const three = walled(CARD, [0, 1, 2]);
    const four = copy(three.d);
    growPanel(four, three.base, 3, { height: 40, angle: 90, dir: 'up', kind: 'fold' });
    autoConnect(four);
    solve(four);
    expect(newlyWalled(three.d, four).map((r) => r.baseId)).toEqual([three.base]);
    const c = checkEdit(three.d, four);
    expect(c.boxed.length).toBe(1);
    expect(c.design.trays[c.boxed[0]].baseId).toBe(three.base);
    // an edit after it finds the box there
    const again = copy(c.design);
    again.panels[three.base].name = 'base';
    expect(checkEdit(c.design, again).boxed).toEqual([]);
  });
  it('walls made one height by the edit make it a box', () => {
    const t = walled(CARD, [0, 1, 2, 3], [40, 40, 40, 30]);
    const after = copy(t.d);
    setPanelSize(after, t.walls[3], undefined, 40);
    expect(checkEdit(t.d, after).boxed.length).toBe(1);
  });
  describe('in the store', () => {
    beforeEach(() => useStore.getState().setPrefs({ mode: 'workshop', modeLocked: false }));
    it('the note says so, and *Keep as boards* takes the box away as one undo step', () => {
      const t = walled(CARD, [0, 1, 2]);
      useStore.getState().replaceDesign(t.d);
      useStore.getState().apply((x) => {
        growPanel(x as Design, t.base, 3, { height: 40, angle: 90, dir: 'up', kind: 'fold' });
        autoConnect(x as Design);
      });
      const d = useStore.getState().design;
      const tray = Object.values(d.trays ?? {}).find((x) => x.baseId === t.base)!;
      expect(tray).toBeDefined();
      const note = useStore.getState().editNote!;
      expect(note.kind).toBe('boxed');
      expect(note.trays).toEqual([tray.id]);
      useStore.getState().keepAsBoards();
      expect(useStore.getState().design.trays?.[tray.id]).toBeUndefined();
      expect(useStore.getState().past.length).toBe(2);
      // and is not made a box again by the next edit
      useStore.getState().apply((x) => void ((x as Design).panels[t.base].name = 'base'));
      expect(Object.values(useStore.getState().design.trays ?? {}).some((x) => x.baseId === t.base)).toBe(false);
    });
  });
});
