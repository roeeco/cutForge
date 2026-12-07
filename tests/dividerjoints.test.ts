// The owner, 5 December 2026:
// - "when I create an open box and make several divisions in it, I'd like all divisions to be attached with a glue
//   flap joint (for example). Currently I need to redefine each division's joint": the dividers' own list, *Dividers*;
// - "when changing joint type in a custom or altered preset some of the joints won't change": a cut joint on a board
//   grown off a grown board (a lid or top grown off a wall, a template's top) was in no list, so neither *Wall to base*
//   nor *Corners* reached it.
import { describe, expect, it } from 'vitest';
import * as ops from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { allowedKinds, dividerKind, groupKinds, groupOf, groupShown, jointsOf, ownerMaterial } from '../src/model/jointDefaults';
import { seamTypeOf } from '../src/model/seams';
import { trayWalls } from '../src/model/trays';
import { wallRecipe } from '../src/easy/recipes';
import { defaults, generate, regenerate, templateById } from '../src/templates/registry';
import { entryChoice, sentenceEntries } from '../src/templates/catalogue';
import type { Connection, Design } from '../src/model/types';
import { settle } from './qa/promises';

const [CARD, , , PLY] = MATERIALS;

/** An open box as *Extrude walls* makes it, with two dividers across it and one front to back (crossing both). */
function openBoxWithDividers(m = CARD) {
  const d = ops.createDesign(m);
  const base = ops.addRootPanel(d, 0, 0, 160, 110);
  ops.addTray(d, base, 50);
  settle(d);
  const divs = [ops.addDivider(d, base, 0, 35, 40), ops.addDivider(d, base, 0, 72, 40), ops.addDivider(d, base, 1, 78, 40)];
  settle(d);
  expect(divs.every(Boolean)).toBe(true);
  return { d, base, divs: divs as string[] };
}
const touchesDivider = (d: Design, c: Connection) => !!(d.panels[c.a.panelId]?.divider || d.panels[c.b.panelId]?.divider);
/** A divider's joints that a list sets: all but the half-laps where two dividers cross. */
const dividerJoints = (d: Design) => Object.values(d.connections).filter((c) => touchesDivider(d, c) && seamTypeOf(c) !== 'cross');
/** Every joint of a list, by the boards it joins, with its kind. */
const listed = (d: Design, g: 'base' | 'corner' | 'divider') =>
  Object.values(d.connections)
    .filter((c) => groupOf(d, c) === g)
    .map((c) => `${c.a.panelId}|${c.b.panelId}:${c.kind}`)
    .sort();

describe('Dividers: every divider of a box in one choice', () => {
  it("an open card box with three dividers: Dividers → Glue glues every divider and leaves the box's walls and corners", () => {
    const { d } = openBoxWithDividers(CARD);
    // card glues its dividers by default (6 December 2026): the student had them on tabs
    expect(dividerJoints(d).every((c) => c.kind === 'glue')).toBe(true);
    ops.setAllJoints(d, 'divider', 'tabslot');
    settle(d);
    const joints = dividerJoints(d);
    expect(joints.length).toBeGreaterThanOrEqual(9);
    // they are the Dividers list's joints, not Wall to base's
    expect(joints.every((c) => groupOf(d, c) === 'divider')).toBe(true);
    expect(groupKinds(d, 'divider')).toContain('glue');
    const walls = listed(d, 'base'), corners = listed(d, 'corner');
    const before = joints.filter((c) => c.kind !== 'glue').length;
    expect(before).toBeGreaterThan(0);
    const r = ops.setAllJoints(d, 'divider', 'glue');
    settle(d);
    expect(dividerJoints(d).map((c) => c.kind)).toEqual(dividerJoints(d).map(() => 'glue'));
    expect(r.changed).toBe(before);
    expect(r.kept + r.held).toBe(0);
    expect(groupShown(d, 'divider')).toBe('glue');
    // the walls keep their folds and the corners their joints
    expect(listed(d, 'base')).toEqual(walls);
    expect(listed(d, 'corner')).toEqual(corners);
    expect(jointsOf(d)?.divider).toBe('glue');
  });

  it('a divider added afterwards takes the choice, and a change of material and back keeps it', () => {
    const { d, base } = openBoxWithDividers(CARD);
    ops.setAllJoints(d, 'divider', 'glue');
    settle(d);
    expect(dividerKind(d)).toBe('glue');
    const more = ops.addDivider(d, base, 1, 40, 40)!;
    settle(d);
    const its = dividerJoints(d).filter((c) => c.a.panelId === more || c.b.panelId === more);
    expect(its.length).toBeGreaterThan(0);
    expect(its.map((c) => c.kind)).toEqual(its.map(() => 'glue'));
    ops.setMaterial(d, PLY);
    settle(d);
    // plywood has no glue flaps: its dividers take plywood's joints, and its walls are not touched by the card choice
    expect(dividerJoints(d).every((c) => c.kind !== 'glue')).toBe(true);
    ops.setMaterial(d, CARD);
    settle(d);
    expect(dividerJoints(d).map((c) => c.kind)).toEqual(dividerJoints(d).map(() => 'glue'));
  });

  it('plywood: Dividers → Slide fit (no joint) changes the dividers only', () => {
    const { d } = openBoxWithDividers(PLY);
    const walls = listed(d, 'base');
    expect(groupKinds(d, 'divider')).toEqual(expect.arrayContaining(['tabslot', 'slide']));
    ops.setAllJoints(d, 'divider', 'slide');
    settle(d);
    expect(dividerJoints(d).map((c) => c.kind)).toEqual(dividerJoints(d).map(() => 'slide'));
    expect(listed(d, 'base')).toEqual(walls);
  });

  it("Wall to base leaves the dividers' joints and says how many it left; the next divider still matches them", () => {
    const { d, base } = openBoxWithDividers(CARD);
    const kinds = dividerJoints(d).map((c) => c.kind);
    const r = ops.setAllJoints(d, 'base', 'glue');
    settle(d);
    expect(dividerJoints(d).map((c) => c.kind)).toEqual(kinds);
    expect(r.dividers).toBe(kinds.filter((k) => k !== 'glue').length);
    // the dividers' one kind is kept as their choice: a new divider is not glued like the walls
    expect(new Set(kinds).size).toBe(1);
    const more = ops.addDivider(d, base, 1, 40, 40)!;
    settle(d);
    const its = dividerJoints(d).filter((c) => c.a.panelId === more || c.b.panelId === more);
    expect(its.map((c) => c.kind)).toEqual(its.map(() => kinds[0]));
    expect(groupShown(d, 'divider')).toBe(kinds[0]);
  });

  it("a template's spaces: Dividers → Glue reaches them, and more spaces keep it", () => {
    const def = templateById('box')!;
    const d0 = generate(def, CARD, { ...defaults(def), spacesBy: 'count', nx: 3, ny: 2 });
    const joints = dividerJoints(d0);
    expect(joints.length).toBeGreaterThan(0);
    const walls = listed(d0, 'base');
    ops.setAllJoints(d0, 'divider', 'glue');
    expect(dividerJoints(d0).map((c) => c.kind)).toEqual(dividerJoints(d0).map(() => 'glue'));
    expect(listed(d0, 'base')).toEqual(walls);
    const d1 = regenerate(d0, { ...d0.template!.params, nx: 4 }).design;
    expect(dividerJoints(d1).length).toBeGreaterThan(joints.length);
    expect(dividerJoints(d1).map((c) => c.kind)).toEqual(dividerJoints(d1).map(() => 'glue'));
  });
});

describe('a board grown off a grown board: its cut joint is in Wall to base', () => {
  /** The wall furthest back (−z) of a box. */
  const backWall = (d: Design, tray: string) => trayWalls(d, tray).filter((id) => d.panels[id]).reduce((a, b) => (d.panels[b].frame.o[2] < d.panels[a].frame.o[2] ? b : a));
  const lidJoint = (d: Design, lid: string) => Object.values(d.connections).find((c) => c.grown && c.b.panelId === lid)!;

  it('plywood: a lid grown off the back wall of a box follows Wall to base', () => {
    const d = ops.createDesign(PLY);
    const base = ops.addRootPanel(d, 0, 0, 160, 110);
    const tr = ops.addTray(d, base, 50)!;
    settle(d);
    const lid = wallRecipe(d, backWall(d, tr), 'e2', 110)!;
    settle(d);
    const c = lidJoint(d, lid);
    expect(c.kind).not.toBe('fold');
    expect(groupOf(d, c)).toBe('base');
    const to = allowedKinds(d, c).find((k) => k !== c.kind && k !== 'fold' && groupKinds(d, 'base').includes(k))!;
    expect(to).toBeTruthy();
    ops.setAllJoints(d, 'base', to);
    settle(d);
    expect(lidJoint(d, lid).kind).toBe(to);
  });

  it("a preset box altered by hand (a lid grown off its back wall) follows Wall to base too", () => {
    const def = templateById('box')!;
    const d = generate(def, PLY, defaults(def));
    const tr = Object.keys(d.trays)[0];
    const lid = wallRecipe(d, backWall(d, tr), 'e2', 110)!;
    settle(d);
    const c = lidJoint(d, lid);
    expect(groupOf(d, c)).toBe('base');
    const to = allowedKinds(d, c).find((k) => k !== c.kind && k !== 'fold' && groupKinds(d, 'base').includes(k))!;
    ops.setAllJoints(d, 'base', to);
    settle(d);
    expect(lidJoint(d, lid).kind).toBe(to);
  });

  it("a carton's tuck top and a hinged lid still keep their folds (they are hinges, not cut joints)", () => {
    const d = ops.createDesign(CARD);
    const base = ops.addRootPanel(d, 0, 0, 80, 60);
    const t = ops.addTray(d, base, 50)!;
    ops.setTrayEnds(d, t, { top: 'tuck' });
    settle(d);
    // the top's folds: on boards grown off the walls (the walls' own folds off the base are Wall to base's)
    const onWall = (c: Connection) => Object.values(d.connections).some((x) => x.grown && x.b.panelId === c.a.panelId);
    const folds = Object.values(d.connections).filter((c) => c.grown && c.kind === 'fold' && onWall(c));
    expect(folds.length).toBeGreaterThan(0);
    expect(folds.every((c) => groupOf(d, c) === null)).toBe(true);
    ops.setAllJoints(d, 'base', 'glue');
    settle(d);
    expect(folds.map((c) => d.connections[c.id]?.kind)).toEqual(folds.map(() => 'fold'));
  });

  // the contract the owner's report broke: a joint cut into the boards is in a list unless it is a half-lap, a laminate,
  // a rounded corner's band, a lid's closure, or a part a box makes for one of its ends (set on the box's card)
  for (const m of [PLY, CARD])
    it(`${m.id}: in every catalogue box, no cut joint is outside every list`, () => {
      const BOX = defaults(templateById('box')!);
      const outside: string[] = [];
      for (const v of sentenceEntries(m, BOX, 'box')) {
        const r = entryChoice(v, m, BOX, 'box');
        if (!r) continue;
        let d: Design;
        try {
          d = generate(templateById(r.id)!, m, r.params);
        } catch {
          continue;
        }
        for (const c of Object.values(d.connections)) {
          if (groupOf(d, c) !== null || c.wing || c.kind === 'closure' || c.kind === 'fold' || c.pref === 'fold') continue;
          const type = c.grown ? null : seamTypeOf(c);
          if (type === 'cross' || type === 'laminate') continue;
          if (Object.keys(d.trays ?? {}).some((t) => c.b.panelId.startsWith(`${t}/`))) continue;
          outside.push(`${r.id} ${c.kind} ${c.a.panelId}→${c.b.panelId} (${ownerMaterial(d, c).kind})`);
        }
      }
      expect(outside).toEqual([]);
    }, 120_000);
});
