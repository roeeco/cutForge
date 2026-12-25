import { describe, expect, it } from 'vitest';
import '../src/templates/registry';
import * as ops from '../src/model/ops';
import { ownOutline } from '../src/model/outline';
import { MATERIALS } from '../src/model/materials';
import { checkHinge } from '../src/model/hinge';
import { allowedKinds, groupKinds } from '../src/model/jointDefaults';
import { hingedFrame, HINGED_PLAY, PIN_HOLE_PLAY, pinAxis, pinHosts, pinJointSizes } from '../src/model/pinJoint';
import { toWorld } from '../src/model/frame';
import { parseProject, serializeProject } from '../src/model/serialize';
import { validate } from '../src/model/validate';
import type { Design } from '../src/model/types';
import { boxLid, setBoxLid } from '../src/easy/lid';
import { settle } from './qa/promises';

// A pin hinge as a joint between two plywood boards (the owner, 25 December 2026): the hinged board turns on pins of its
// own in the walls beside it, sunk between them (integrated) or over them with ears (exposed).
const PLY = MATERIALS.find((m) => m.id === 'ply-3')!;
function box(o: { t?: number; tray?: boolean; lid?: boolean; kind?: 'finger' | 'tabslot' | 'butt'; W?: number; D?: number; H?: number } = {}) {
  const { t = 3, tray = false, lid = false, kind = 'finger', W = 160, D = 120, H = 70 } = o;
  const d = ops.createDesign(t === 3 ? PLY : { ...PLY, id: `ply-t${t}`, thickness: t });
  const b = ops.addRootPanel(d, 0, 0, W, D);
  if (tray) ops.addTray(d, b, H, kind === 'finger' ? undefined : { wallKind: kind });
  else for (const e of ['e0', 'e1', 'e2', 'e3']) ops.growPanel(d, b, e, { height: H, angle: 90, dir: 'up', kind });
  settle(d);
  const walls = Object.values(d.connections).filter((x) => x.grown);
  let c = walls[0].id;
  if (lid) {
    c = ops.growPanel(d, walls[2].b.panelId, 'e2', { height: D, angle: 90, dir: 'up', kind: 'finger' })!.connectionId;
    settle(d);
  }
  return { d, b, c, board: d.connections[c].b.panelId, walls: walls.map((x) => x.b.panelId) };
}
const hinge = (d: Design, c: string, pinSide: 'in' | 'out' = 'in') => (ops.setConnection(d, c, { kind: 'pins', pinSide }), settle(d));
const turn = (d: Design, c: string, angle: number) => (ops.setConnection(d, c, { angle, slant: true }), settle(d));
const problems = (d: Design) => validate(d).map((i) => i.key);
const joinsOf = (d: Design, id: string) => Object.values(d.connections).filter((c) => c.a.panelId === id || c.b.panelId === id);
const pts = (d: Design, id: string) => ownOutline(d.panels[id]).rings.flat().map((e) => e.a);
const heights = (d: Design, id: string) => pts(d, id).map((q) => toWorld(d.panels[id].frame, q.x, q.y)[1]);

describe('a board hinged on pins', () => {
  for (const t of [3, 6])
    for (const lid of [false, true])
      for (const side of ['in', 'out'] as const)
        for (const tray of [false, true])
          it(`opens from shut to flat with nothing in its way (${t} mm, ${lid ? 'lid' : 'wall'}, ${side}${tray ? ', a box' : ''})`, () => {
            const { d, c } = box({ t, lid, tray });
            hinge(d, c, side);
            const cut = JSON.stringify(d.order.map((id) => ownOutline(d.panels[id])));
            for (const a of [90, 93, 100, 115, 135, 160, 180]) {
              if (a !== 90) turn(d, c, a);
              expect(d.connections[c].kind).toBe('pins');
              expect(d.connections[c].broken, `${a}`).toBeFalsy();
              expect(problems(d), `${a}`).toEqual([]);
              // nothing is cut again as it turns
              expect(JSON.stringify(d.order.map((id) => ownOutline(d.panels[id])))).toBe(cut);
            }
          });

  it('is joined to nothing along its other edges, and needs no part of its own', () => {
    for (const lid of [false, true]) {
      const { d, c, board } = box({ lid });
      const n = d.order.length;
      expect(joinsOf(d, board).length).toBeGreaterThan(1);
      hinge(d, c);
      expect(joinsOf(d, board).map((x) => x.id)).toEqual([c]);
      expect(d.order).toHaveLength(n);
    }
  });

  it('turns snugly: its pins fill their holes, and its foot just misses the wall that holds it', () => {
    for (const t of [3, 4, 6])
      for (const side of ['in', 'out'] as const) {
        const z = pinJointSizes(t, t, side);
        expect(2 * z.r - Math.hypot(t, z.pin)).toBeCloseTo(PIN_HOLE_PLAY, 6);
        expect(z.foot).toBeLessThan(1);
        // the foot's outer corner as the board swings: never at the parent's face
        const far = Math.hypot(t / 2, z.at.y - z.foot);
        expect(z.at.y - far).toBeGreaterThan(0.25);
      }
  });

  it('sunk between its side walls: they keep their whole outline and have a hole each, and the front wall ends under it', () => {
    const { d, c, board, walls } = box({ lid: true });
    hinge(d, c);
    const top = Math.max(...heights(d, walls[1]));
    expect(top).toBeCloseTo(70, 6);
    for (const i of [1, 3]) expect(ownOutline(d.panels[walls[i]]).holes).toHaveLength(1);
    // the board is under the side walls' edges, and the front wall under the board
    const lidYs = [0, 3].map((z) => toWorld(d.panels[board].frame, 50, 50, z)[1]);
    expect(Math.max(...lidYs)).toBeLessThan(top - 3);
    expect(Math.max(...heights(d, walls[0]))).toBeCloseTo(Math.min(...lidYs), 6);
    // it runs to the box's outside, and its body from one side wall to the other
    const own = pts(d, board);
    expect(Math.max(...own.map((q) => q.y))).toBeCloseTo(120, 6);
    const body = own.filter((q) => q.y > 60).map((q) => q.x);
    expect(Math.min(...body)).toBeCloseTo(3 + HINGED_PLAY, 6);
    expect(Math.max(...body)).toBeCloseTo(160 - 3 - HINGED_PLAY, 6);
  });

  it('exposed: it covers all the walls, and the side walls have ears round its pins', () => {
    const { d, c, board, walls } = box({ lid: true });
    hinge(d, c, 'out');
    const own = pts(d, board);
    expect(Math.min(...own.map((q) => q.x))).toBeCloseTo(0, 6);
    expect(Math.max(...own.map((q) => q.x))).toBeCloseTo(160, 6);
    expect(Math.max(...heights(d, walls[0]))).toBeCloseTo(67, 6);
    // the ears stand up past the box's top
    for (const i of [1, 3]) {
      expect(Math.max(...heights(d, walls[i]))).toBeGreaterThan(73);
      expect(ownOutline(d.panels[walls[i]]).holes).toHaveLength(1);
    }
  });

  it('turns about its pins', () => {
    const { d, c, board } = box({ lid: true });
    hinge(d, c);
    const J = d.connections[c], ax = pinAxis(d, J)!, f = hingedFrame(d, J, 90)!, g = hingedFrame(d, J, 180)!;
    const far = (F: typeof f) => { const p = toWorld(F, 0, 80, 1.5); return Math.hypot(p[1] - ax.o[1], p[2] - ax.o[2]); };
    expect(far(f)).toBeCloseTo(far(g), 6);
    // open flat, the lid stands straight up from the back wall
    expect(g.v[1]).toBeCloseTo(1, 6);
    expect(d.panels[board].frame.v[1]).toBeCloseTo(0, 6);
  });

  it('opens outwards only', () => {
    const { d, b, c } = box();
    hinge(d, c);
    const J = d.connections[c], zone = (h: number) => checkHinge(d, b, J.a.edge, h, 70, J);
    expect(zone(90).zone).toBe('ok');
    expect(zone(180).zone).toBe('ok');
    expect(zone(60)).toMatchObject({ zone: 'bad', reason: 'pinEnd', blocking: true });
    expect(zone(200)).toMatchObject({ zone: 'bad', reason: 'pinEnd' });
  });

  it('gives everything back when it is a finger joint again', () => {
    const { d, c } = box({ lid: true });
    const was = JSON.stringify(d.order.map((id) => ownOutline(d.panels[id]).rings));
    const kinds = Object.values(d.connections).map((x) => x.kind).sort();
    for (const side of ['in', 'out'] as const) {
      hinge(d, c, side);
      ops.setConnection(d, c, { kind: 'finger' });
      settle(d);
      expect(JSON.stringify(d.order.map((id) => ownOutline(d.panels[id]).rings))).toBe(was);
      expect(Object.values(d.connections).map((x) => x.kind).sort()).toEqual(kinds);
      expect(problems(d)).toEqual([]);
    }
  });

  it('is saved and opened the same', () => {
    const { d, c } = box();
    hinge(d, c, 'out');
    turn(d, c, 150);
    const r = parseProject(serializeProject(d));
    expect(JSON.stringify(r.panels)).toBe(JSON.stringify(d.panels));
    settle(r);
    expect(r.connections[c]).toMatchObject({ kind: 'pins', pinSide: 'out', angle: 150 });
    expect(JSON.stringify(r.panels)).toBe(JSON.stringify(d.panels));
  });

  it('is offered only for plywood with a wall at each side, and says when one is taken away', () => {
    const { d, c, walls } = box();
    expect(allowedKinds(d, d.connections[c])).toContain('pins');
    hinge(d, c);
    ops.deletePanel(d, walls[1]);
    settle(d);
    expect(pinHosts(d, d.connections[c])).toBeNull();
    expect(d.connections[c].broken).toBe(true);
    ops.setConnection(d, c, { kind: 'finger' });
    settle(d);
    expect(allowedKinds(d, d.connections[c])).not.toContain('pins');
    const card = ops.createDesign(MATERIALS.find((m) => m.id === 'card-0.5')!);
    const b = ops.addRootPanel(card, 0, 0, 120, 80);
    const r = ops.growPanel(card, b, 'e0', { height: 45, angle: 90, dir: 'up', kind: 'fold' })!;
    expect(allowedKinds(card, card.connections[r.connectionId])).not.toContain('pins');
  });

  it('as a box’s lid it is known as one that opens, shut and open, and can be made a closed one', () => {
    const { d, c, board } = box({ lid: true, tray: true });
    const tray = Object.keys(d.trays!)[0];
    expect(boxLid(d, tray)).toMatchObject({ kind: 'fixed', lid: board });
    hinge(d, c);
    expect(boxLid(d, tray)).toEqual({ kind: 'fixed', lid: board, swings: true });
    turn(d, c, 140);
    expect(boxLid(d, tray)).toEqual({ kind: 'fixed', lid: board, swings: true });
    expect(setBoxLid(d, tray, 'fixed').ok).toBe(true);
    settle(d);
    const now = boxLid(d, tray);
    expect(now.kind === 'fixed' && !now.swings).toBe(true);
    expect(problems(d)).toEqual([]);
  });

  for (const kind of ['tabslot', 'butt'] as const)
    for (const lid of [false, true])
      for (const side of ['in', 'out'] as const)
        for (const tray of [false, true])
          it(`and so on a base joined with ${kind} (${lid ? 'lid' : 'wall'}, ${side}${tray ? ', a box' : ''})`, () => {
            const { d, c } = box({ kind, lid, tray });
            const before = problems(d);
            hinge(d, c, side);
            for (const a of [90, 100, 125, 180]) {
              if (a !== 90) turn(d, c, a);
              expect(d.connections[c].broken, `${a}`).toBeFalsy();
              expect(problems(d).filter((k) => !before.includes(k)), `${a}`).toEqual([]);
            }
          });

  it('is one board’s own: not offered for all the walls at once, and left alone when they are changed together', () => {
    const { d, c } = box();
    expect(groupKinds(d, 'base')).not.toContain('pins');
    hinge(d, c);
    expect(groupKinds(d, 'base')).not.toContain('pins');
    ops.setAllJoints(d, 'base', 'tabslot');
    settle(d);
    expect(d.connections[c].kind).toBe('pins');
    expect(Object.values(d.connections).filter((x) => x.grown && x.id !== c).every((x) => x.kind === 'tabslot')).toBe(true);
    expect(problems(d)).toEqual([]);
  });

  it('on card, which cannot take it, it is a fold; back on plywood it is the hinge again', () => {
    const { d, c } = box();
    hinge(d, c);
    ops.setMaterial(d, MATERIALS.find((m) => m.id === 'card-0.5')!);
    settle(d);
    expect(d.connections[c].kind).toBe('fold');
    expect(d.order.some((id) => d.panels[id].hinge)).toBe(false);
    ops.setMaterial(d, PLY);
    settle(d);
    expect(d.connections[c].kind).toBe('pins');
    expect(problems(d)).toEqual([]);
  });
});
