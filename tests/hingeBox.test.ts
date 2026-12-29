// The owner, 29 December 2026, after Cuttle's hinge box: a lid turning in ears on the side walls, a finger and tab
// width, and a corner radius, on a plywood box; and slit slots and all three as a custom preset's choices.
import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addTray, autoConnect, createDesign, setTrayHeight, setTrayKinds, setTrayShape, solve } from '../src/model/ops';
import { boxLid, hingeStyleOf, hingeStyleWhy, setBoxLid } from '../src/easy/lid';
import { validate } from '../src/model/validate';
import { NOTE_KEYS } from '../src/easy/notes';
import { panelExtras, panelNotches, panelOutline } from '../src/model/geometry';
import { setBoxSize } from '../src/model/boxSize';
import { cornerRadiusMax } from '../src/model/cornerRadius';
import { trayRing } from '../src/model/cartons';
import { serializeProject, parseProject } from '../src/model/serialize';
import { buildCustom, choicesFor, customOf, nameOf, withSlot, type CustomRecord } from '../src/templates/custom';
import { regenerate, defaults, generate, templateById } from '../src/templates/registry';
import { mainTray } from '../src/templates/structures/box';
import { handEdited } from '../src/templates/detach';
import { setSlotCorners, setSlotReach, slottableCorner } from '../src/model/slotCorners';
import type { ConnectionKind, Design } from '../src/model/types';

const [PLY, CARD] = ['ply-3', 'card-0.5'].map((id) => MATERIALS.find((m) => m.id === id)!);
const PLY6 = { ...PLY, thickness: 6 };
const problems = (d: Design) => validate(d).filter((i) => !NOTE_KEYS.has(i.key)).map((i) => i.key);
function blank(wallKind: ConnectionKind, cornerKind: ConnectionKind, m = PLY, w = 70, h = 70, up = 50) {
  const d = createDesign(m);
  const t = addTray(d, addRootPanel(d, 0, 0, w, h), up, { wallKind })!;
  setTrayKinds(d, t, { cornerKind });
  autoConnect(d);
  return { d, t };
}
const outline = (d: Design, id: string) => panelOutline(d.panels[id], panelNotches(d, d.panels[id]));

describe('a lid turning in ears (29 December 2026)', () => {
  it('goes on a blank box whatever its joints, and leaves no problem', () => {
    for (const m of [PLY, PLY6])
      for (const wk of ['finger', 'tabslot'] as const)
        for (const ck of ['finger', 'tabslot', 'halflap'] as const) {
          const { d, t } = blank(wk, ck, m, 140, 100, 60);
          expect(setBoxLid(d, t, 'hinged', undefined, 'ears').ok, `${m.id} ${wk} ${ck}`).toBe(true);
          expect(hingeStyleOf(boxLid(d, t))).toBe('ears');
          expect(problems(d), `${m.id} ${wk} ${ck}`).toEqual([]);
          // one board and nothing else: no knuckles
          expect(d.order.length).toBe(6);
        }
  });

  it('follows the box as its size changes, is kept in the file, and comes off whole', () => {
    const { d, t } = blank('finger', 'finger');
    const base = JSON.stringify(outline(d, trayRing(d, d.trays[t]).find((r) => r.edge === 'e2')!.wall));
    setBoxLid(d, t, 'hinged', undefined, 'ears');
    setBoxSize(d, t, { w: 160, d: 90 }, 'outside');
    setTrayHeight(d, t, 80);
    expect(problems(d)).toEqual([]);
    const lid = boxLid(d, t);
    const back = parseProject(serializeProject(d));
    expect(boxLid(back, t)).toEqual(lid);
    if (lid.kind !== 'hinged') throw new Error('no lid');
    // the lid's own pins reach the side walls' outer faces: as wide as the box
    const xs = outline(d, lid.lid).map((q) => q.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(160, 1);
    setBoxSize(d, t, { w: 70, d: 70 }, 'outside');
    setTrayHeight(d, t, 50);
    setBoxLid(d, t, 'none');
    solve(d);
    const wall = trayRing(d, d.trays[t]).find((r) => r.edge === 'e2')!.wall;
    // the back wall is whole again
    expect(JSON.stringify(outline(d, wall)).length).toBe(base.length);
  });

  it('says why where it cannot be made', () => {
    const { d, t } = blank('finger', 'finger', PLY6, 40, 25, 20);
    expect(hingeStyleWhy(d, t, 'ears')).toBeTruthy();
    const c = createDesign(CARD);
    const ct = addTray(c, addRootPanel(c, 0, 0, 100, 100), 50)!;
    expect(hingeStyleWhy(c, ct, 'ears')).toBeTruthy();
  });
});

describe('pin hinges on walls that stand in on tabs', () => {
  it('the knuckles touch the back wall, and the lid is flush with the walls', () => {
    for (const wk of ['finger', 'tabslot'] as const) {
      const { d, t } = blank(wk, 'finger', PLY, 160, 110, 60);
      expect(setBoxLid(d, t, 'hinged', undefined, 'pins').ok).toBe(true);
      expect(problems(d)).toEqual([]);
      const back = d.panels[trayRing(d, d.trays[t]).find((r) => r.edge === 'e2')!.wall];
      const lid = d.order.map((id) => d.panels[id]).find((p) => p.pinLid)!;
      const inset = wk === 'finger' ? 0 : 3;
      expect(lid.w).toBeCloseTo(160 - 2 * inset, 3);
      const onWall = d.order.map((id) => d.panels[id]).filter((p) => p.knuckle?.on === 'wall');
      expect(onWall.length).toBe(4);
      // its leaf starts at the wall's outer face
      for (const k of onWall) expect(k.frame.o[2]).toBeCloseTo(back.frame.o[2], 3);
    }
  });
});

describe('finger and tab width, corner radius', () => {
  it('a width asked for changes how many fingers there are, and the box still closes', () => {
    const { d, t } = blank('finger', 'finger', PLY, 160, 100, 60);
    const wall = trayRing(d, d.trays[t])[0].wall;
    const n = outline(d, wall).length;
    setTrayShape(d, t, { tabWidth: 25 });
    expect(outline(d, wall).length).toBeLessThan(n);
    expect(problems(d)).toEqual([]);
    setTrayShape(d, t, { tabWidth: null });
    expect(outline(d, wall).length).toBe(n);
  });

  it('tabs are as wide as asked', () => {
    const { d, t } = blank('tabslot', 'finger', PLY, 160, 100, 60);
    setTrayShape(d, t, { tabWidth: 16 });
    expect(problems(d)).toEqual([]);
    const low = outline(d, trayRing(d, d.trays[t])[0].wall);
    const y0 = Math.min(...low.map((q) => q.y));
    const tips = low.filter((q) => Math.abs(q.y - y0) < 0.01).map((q) => q.x).sort((a, b) => a - b);
    expect(tips.length).toBeGreaterThan(1);
    expect(tips[1] - tips[0]).toBeGreaterThan(15.5);
    expect(tips[1] - tips[0]).toBeLessThan(16.5);
  });

  it('a radius rounds the corners that stand free, and a box fingered all round has none', () => {
    expect(cornerRadiusMax(blank('finger', 'finger').d, Object.values(blank('finger', 'finger').d.trays)[0])).toBe(0);
    for (const ck of ['finger', 'halflap'] as const) {
      const { d, t } = blank('tabslot', ck, PLY, 160, 100, 60);
      const max = cornerRadiusMax(d, d.trays[t]);
      expect(max).toBeGreaterThan(2);
      for (const r of [3, max]) {
        setTrayShape(d, t, { cornerRadius: r });
        expect(problems(d), `${ck} ${r}`).toEqual([]);
        expect(panelExtras(d, d.panels[d.trays[t].baseId]).cuts.length).toBe(4);
      }
    }
  });
});

describe('the customisable box preset', () => {
  const S = { width: 120, depth: 80, height: 50 };
  const rec: CustomRecord = { body: 'cross', footprint: 'rect', lid: 'none', corner: 'finger', window: 'none' };

  it('offers slit slots for the corners, and the ears for the lid, on plywood alone', () => {
    const corner = choicesFor(PLY, rec, S, 'corner');
    expect(corner.find((c) => c.value === 'halflap')).toMatchObject({ ok: true });
    expect(choicesFor(CARD, { ...rec, corner: 'glue' }, S, 'corner').some((c) => c.value === 'halflap')).toBe(false);
    expect(choicesFor(PLY, withSlot(rec, 'footprint', 'round'), S, 'corner').find((c) => c.value === 'halflap')).toMatchObject({ ok: false });
    const lids = choicesFor(PLY, rec, S, 'lid');
    expect(lids.filter((c) => c.ok).map((c) => c.value)).toEqual(expect.arrayContaining(['pins', 'ears']));
    expect(choicesFor(PLY, rec, S, 'tabWidth').every((c) => c.ok)).toBe(true);
    // every corner of a fingered box is joined: no radius, and it says so
    expect(choicesFor(PLY, rec, S, 'cornerRadius').find((c) => c.value === 6)).toMatchObject({ ok: false, why: 'custom.why.radius' });
  });

  it('a record with all of them builds clean, reads back, and outlives a change of size', () => {
    const full: CustomRecord = { ...rec, corner: 'halflap', lid: 'ears', tabWidth: 16, cornerRadius: 6 };
    const d = buildCustom(PLY, full, S)!;
    expect(problems(d)).toEqual([]);
    expect(customOf(d)).toEqual(full);
    // no preset of the catalogue's: the nearest one is named, and it can be saved
    expect(nameOf(PLY, full, S)).toMatchObject({ same: false, v: { id: 'hingedTray' } });
    expect(nameOf(PLY, { ...rec, tabWidth: 16 }, S)).toMatchObject({ same: false });
    expect(nameOf(PLY, rec, S)).toMatchObject({ same: true });
    const big = regenerate(d, { ...d.template!.params, width: 170 }).design;
    expect(problems(big)).toEqual([]);
    expect(customOf(big)).toEqual(full);
    // and back to fingers, from the corner list
    const e = buildCustom(PLY, withSlot(full, 'corner', 'finger'), S)!;
    expect(customOf(e)?.corner).toBe('finger');
    expect(Object.values(e.connections).some((c) => c.kind === 'halflap')).toBe(false);
  });

  it('a corner changed on the box by hand is kept over the preset’s own word', () => {
    const d = buildCustom(PLY, { ...rec, corner: 'halflap' }, S)!;
    const t = mainTray(d)!;
    expect(Object.values(d.connections).filter((c) => slottableCorner(d, c)).length).toBe(4);
    setTrayKinds(d, t, { cornerKind: 'finger' });
    expect(customOf(d)?.corner).toBe('finger');
  });

  it('its two numbers and its reach are settings, not a change by hand', () => {
    const d = buildCustom(PLY, { ...rec, corner: 'halflap', lid: 'ears' }, S)!;
    const t = mainTray(d)!;
    const after = structuredClone(d);
    after.template = d.template;
    after.material = d.material;
    after.joints = d.joints;
    setTrayShape(after, t, { tabWidth: 16 });
    expect(handEdited(d, after)).toBe(false);
    setTrayShape(after, t, { cornerRadius: 5 });
    expect(handEdited(d, after)).toBe(false);
    setSlotReach(after, t, 20);
    expect(handEdited(d, after)).toBe(false);
    const again = regenerate(after, { ...after.template!.params, width: 150 }).design;
    expect(again.trays[mainTray(again)!]).toMatchObject({ tabWidth: 16, cornerRadius: 5, slotCorners: 20 });
    setSlotCorners(after, t, null, 'finger');
    expect(handEdited(d, after)).toBe(true);
  });

  it('the box sentence has the lid as a word of its own', () => {
    const box = templateById('box')!;
    for (const wallJoin of ['fingers', 'slotted']) {
      const d = generate(box, PLY, { ...defaults(box), ...S, lid: 'ears', wallJoin });
      expect(problems(d)).toEqual([]);
      expect(hingeStyleOf(boxLid(d, mainTray(d)!))).toBe('ears');
    }
  });
});
