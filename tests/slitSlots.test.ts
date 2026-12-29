// Slit slots as a corner choice (the owner, 29 December 2026): in a blank design, box by box and for the whole design.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addTray, autoConnect, createDesign, growPanel, setAllJoints, setConnection, setMaterial, setTrayKinds, solve } from '../src/model/ops';
import { validate } from '../src/model/validate';
import { trayRing } from '../src/model/cartons';
import { groupKinds, groupShown } from '../src/model/jointDefaults';
import { groupKindWhy, jointKindWhy, trayKindWhy } from '../src/easy/jointWhy';
import { checkEdit } from '../src/easy/afterEdit';
import { setSlotReach, slotCornersWhy } from '../src/model/slotCorners';
import type { ConnectionKind, Design } from '../src/model/types';

const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
const CARD = MATERIALS.find((m) => m.kind === 'card')!;
const blank = (wallKind?: ConnectionKind, m = PLY, h = 50) => {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, 100, 80);
  const tray = addTray(d, base, h, wallKind ? { wallKind } : undefined)!;
  return { d, base, tray };
};
const laps = (d: Design) => Object.values(d.connections).filter((c) => c.kind === 'halflap');
const corners = (d: Design) => Object.values(d.connections).filter((c) => !c.grown).map((c) => c.kind);
const clean = (d: Design) => expect(validate(d).map((i) => i.key)).toEqual([]);

describe('slit slots at a box\'s corners', () => {
  for (const wallKind of ['finger', 'tabslot'] as const)
    it(`on and off again on walls with ${wallKind}, from the box's card`, () => {
      const { d, tray } = blank(wallKind);
      const was = corners(d);
      expect(trayKindWhy(d, tray, 'cornerKind', 'halflap')).toBeNull();
      setTrayKinds(d, tray, { cornerKind: 'halflap' });
      autoConnect(d);
      expect(corners(d)).toEqual(['halflap', 'halflap', 'halflap', 'halflap']);
      clean(d);
      // the front and the back are slotted from their tops
      const ring = trayRing(d, d.trays[tray]);
      const fb = ring.filter((r) => r.edge === 'e0' || r.edge === 'e2').map((r) => r.wall);
      for (const c of laps(d)) expect(fb).toContain(c.a.panelId);
      expect(trayKindWhy(d, tray, 'cornerKind', 'finger')).toBeNull();
      setTrayKinds(d, tray, { cornerKind: 'finger' });
      autoConnect(d);
      expect(corners(d)).toEqual(was);
      expect(d.trays[tray].slotCorners).toBeUndefined();
      clean(d);
    });

  it('stand flush with the base on tabs, and run on past it on fingers', () => {
    const { d, tray, base } = blank('tabslot');
    setTrayKinds(d, tray, { cornerKind: 'halflap' });
    const W = d.panels[trayRing(d, d.trays[tray])[0].wall];
    expect(W.w + W.ext!.s + W.ext!.e).toBeCloseTo(d.panels[base].w, 6);
    setTrayKinds(d, tray, { wallKind: 'finger' });
    expect(d.trays[tray].slotCorners).toBe(12);
    clean(d);
    setSlotReach(d, tray, 6);
    clean(d);
    // a reach set by hand stays when the walls' joint changes
    setTrayKinds(d, tray, { wallKind: 'tabslot' });
    expect(d.trays[tray].slotCorners).toBe(6);
    clean(d);
  });

  it('for the whole design, and kept for boxes made next', () => {
    const { d } = blank();
    expect(groupKinds(d, 'corner')).toContain('halflap');
    expect(groupKindWhy(d, 'corner', 'halflap')).toBeNull();
    expect(setAllJoints(d, 'corner', 'halflap')).toMatchObject({ changed: 4, kept: 0, held: 0 });
    expect(groupShown(d, 'corner')).toBe('halflap');
    const second = addRootPanel(d, 300, 0, 90, 90);
    const t2 = addTray(d, second, 40)!;
    expect(d.trays[t2].slotCorners).toBeGreaterThan(0);
    expect(setAllJoints(d, 'corner', 'finger')).toMatchObject({ changed: 8, kept: 0, held: 0 });
    expect(laps(d)).toEqual([]);
    clean(d);
  });

  it('from one corner\'s card, all four change', () => {
    const { d } = blank();
    const c = Object.values(d.connections).find((x) => !x.grown)!;
    expect(jointKindWhy(d, c.id, 'halflap')).toBeNull();
    setConnection(d, c.id, { kind: 'halflap' });
    expect(laps(d)).toHaveLength(4);
    setConnection(d, laps(d)[0].id, { kind: 'tabslot' });
    expect(corners(d)).toEqual(['tabslot', 'tabslot', 'tabslot', 'tabslot']);
  });

  it('a board walled one wall at a time takes them with its last wall', () => {
    let d = createDesign(PLY);
    expect(groupKinds(d, 'corner')).toContain('halflap');
    setAllJoints(d, 'corner', 'halflap');
    const base = addRootPanel(d, 0, 0, 100, 80);
    for (const e of ['e0', 'e1', 'e2', 'e3']) {
      const next = structuredClone(d) as Design;
      growPanel(next, base, e, { height: 50, angle: 90, dir: 'up', kind: 'finger' });
      autoConnect(next);
      d = structuredClone(checkEdit(d, next).design) as Design;
    }
    expect(Object.values(d.trays)).toHaveLength(1);
    expect(laps(d)).toHaveLength(4);
    clean(d);
  });

  it('are not for card, a shaped base or a low box, and go when the board changes', () => {
    const low = blank('finger', PLY, 15);
    expect(slotCornersWhy(low.d, low.tray)).toBe('joints.why.slotLow');
    const card = blank(undefined, CARD);
    expect(slotCornersWhy(card.d, card.tray)).toBe('joints.why.slotPly');
    expect(groupKinds(card.d, 'corner')).not.toContain('halflap');
    const { d, tray } = blank();
    setTrayKinds(d, tray, { cornerKind: 'halflap' });
    setMaterial(d, CARD);
    autoConnect(d);
    expect(d.trays[tray].slotCorners).toBeUndefined();
    expect(laps(d)).toEqual([]);
    expect(corners(d)).toHaveLength(4);
    solve(d);
    clean(d);
  });
});
