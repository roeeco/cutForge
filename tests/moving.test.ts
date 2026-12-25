// *Make it move*: a board turns on a pin or slides in a slot, starts where it lies, and stays cuttable whatever its
// handles are dragged to. The kinds no longer offered still open and are cut as before.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { findOpenSeams } from '../src/model/seams';
import { connectSeams, addDetail, addPlacedPanel, addRootPanel, createDesign, growPanel, rotatePanel, setPanelSize, solve } from '../src/model/ops';
import { addSlideMotion, addSwingMotion, motionDetailPrefix } from '../src/model/motion';
import { motionIssues } from '../src/model/motionChecks';
import { changeMove, liesOn, motionOf, movableOn, moveKindOf, moveMount, movePin, setSlideAxis, setSlideLength, setSlotEnd, slideRoom, startMove, turnMount, whyNotMovable, MOVE_KINDS } from '../src/model/moving';
import { toWorld } from '../src/model/frame';
import { validate } from '../src/model/validate';
import { moveShot } from '../src/ui/MotionUI';
import type { Design, SlideMotion, SpinMotion } from '../src/model/types';

const BOARDS = MATERIALS.filter((m) => ['card-0.5', 'corr-1.6', 'corr-4', 'ply-3'].includes(m.id));

function two(m = BOARDS[0], w = 60, h = 45): { d: Design; base: string; on: string } {
  const d = createDesign(m);
  const base = addRootPanel(d, 0, 0, 180, 110);
  const on = addRootPanel(d, 300, 0, w, h);
  solve(d);
  return { d, base, on };
}
/** Where a point of a board is, with no regard to its height. */
const flat = (d: Design, id: string, x: number, y: number) => {
  const q = toWorld(d.panels[id].frame, x, y);
  return [Math.round(q[0] * 100) / 100, Math.round(q[2] * 100) / 100];
};
/** The moving board's pin holes are over the slot. */
const pinsInSlot = (d: Design, m: SlideMotion) => {
  const pre = motionDetailPrefix(m.id);
  const slot = d.panels[m.anchorId].details.find((x) => x.id === `${pre}slot`)!;
  const pins = d.panels[m.moverId].details.filter((x) => x.id.startsWith(`${pre}p`));
  expect(pins).toHaveLength(2);
  for (const p of pins) {
    const [px, pz] = flat(d, m.moverId, p.cx, p.cy), [sx, sz] = flat(d, m.anchorId, slot.cx, slot.cy);
    const u = d.panels[m.anchorId].frame.u, v = d.panels[m.anchorId].frame.v;
    const dir = [u[0] * m.axis.x + v[0] * m.axis.y, u[2] * m.axis.x + v[2] * m.axis.y];
    const along = (px - sx) * dir[0] + (pz - sz) * dir[1], off = Math.abs(-(px - sx) * dir[1] + (pz - sz) * dir[0]);
    expect(off).toBeLessThan(0.05);
    expect(Math.abs(along)).toBeLessThan(slot.w / 2);
  }
};

describe('a board that moves', () => {
  it.each(BOARDS)('turns and slides on $id without a warning', (mat) => {
    for (const k of MOVE_KINDS) {
      const { d, base, on } = two(mat);
      expect(movableOn(d, on)).toEqual([base]);
      const m = startMove(d, base, on, k)!;
      expect(moveKindOf(m)).toBe(k);
      expect(motionIssues(d)).toEqual([]);
      expect(validate(d).map((i) => i.key).filter((x) => !/loose|notConnected/i.test(x))).toEqual([]);
      if (k === 'slide') pinsInSlot(d, m as SlideMotion);
      expect(existsSync(`public/${moveShot(mat.kind, k)}`)).toBe(true);
    }
  });

  it('starts where the board lies, turned as it is', () => {
    const { d, base } = two();
    const on = addPlacedPanel(d, { host: base, face: 1, pose: 'flat', x: 20, y: 20, rot: 0 }, 40, 20);
    const id = on!;
    const was = flat(d, id, 5, 5);
    expect(liesOn(d, base, id)?.at).toEqual({ x: 40, y: 30 });
    const m = startMove(d, base, id, 'spin') as SpinMotion;
    expect(m.at).toEqual({ x: 40, y: 30 });
    expect(flat(d, id, 5, 5)).toEqual(was);
    // and a loose board drawn over it, turned
    const { d: e, base: b2, on: o2 } = two();
    rotatePanel(e, o2, 30);
    expect(liesOn(e, b2, o2)).toBeNull();
    startMove(e, b2, o2, 'spin');
    expect(liesOn(e, b2, o2)?.at).toEqual({ x: 90, y: 55 });
  });

  it('the pin goes elsewhere and the boards stay', () => {
    const { d, base, on } = two();
    const m = startMove(d, base, on, 'spin') as SpinMotion;
    turnMount(d, m.id, 30);
    const was = [flat(d, on, 0, 0), flat(d, on, 60, 45)];
    movePin(d, m.id, { x: 100, y: 60 });
    expect(d.motions![m.id]).toMatchObject({ at: { x: 100, y: 60 } });
    expect([flat(d, on, 0, 0), flat(d, on, 60, 45)]).toEqual(was.map((q) => q.map((v) => expect.closeTo(v, 1))));
    // dragged off the board it stays in both
    for (const to of [{ x: -50, y: 60 }, { x: 500, y: 500 }, { x: 0, y: 0 }]) movePin(d, m.id, to);
    expect(motionIssues(d)).toEqual([]);
  });

  it('a slider lies either way, is resized and dragged about, and its pins stay in its slot', () => {
    for (const mat of BOARDS) {
      const { d, base, on } = two(mat, 70, 30);
      rotatePanel(d, on, 90);
      const m = startMove(d, base, on, 'slide') as SlideMotion;
      pinsInSlot(d, m);
      for (const deg of [90, 180, 270, 0]) {
        turnMount(d, m.id, deg);
        pinsInSlot(d, d.motions![m.id] as SlideMotion);
      }
      setPanelSize(d, on, 40, 50);
      solve(d);
      pinsInSlot(d, d.motions![m.id] as SlideMotion);
      setSlideAxis(d, m.id, { x: 0, y: 1 });
      pinsInSlot(d, d.motions![m.id] as SlideMotion);
      for (const to of [{ x: 0, y: 0 }, { x: 999, y: 20 }, { x: 60, y: 90 }]) {
        moveMount(d, m.id, to);
        setSlotEnd(d, m.id, 0, -999);
        setSlotEnd(d, m.id, 1, 999);
        const s = d.motions![m.id] as SlideMotion;
        expect(s.travel).toEqual(slideRoom(d, s).most);
        pinsInSlot(d, s);
        expect(motionIssues(d).filter((i) => i.key === 'val.motionWeb')).toEqual([]);
        const slot = d.panels[base].details.find((x) => x.id === `${motionDetailPrefix(m.id)}slot`)!;
        expect(slot.cy - slot.w / 2).toBeGreaterThan(0.5);
        expect(slot.cy + slot.w / 2).toBeLessThan(109.5);
      }
    }
  });

  it('a slider is turned to any angle with its slot, from either side of the board, and its pins stay in it', () => {
    for (const mat of BOARDS)
      for (const face of [1, -1] as const) {
        const d = createDesign(mat);
        const base = addRootPanel(d, 0, 0, 200, 160);
        solve(d);
        const on = addPlacedPanel(d, { host: base, face, pose: 'flat', x: 80, y: 60, rot: 0 }, 40, 30)!;
        const m = startMove(d, base, on, 'slide') as SlideMotion;
        for (const deg of [30, 45, -110, 17.5]) {
          const c0 = flat(d, on, 0, 0), c1 = flat(d, on, 40, 0), was = Math.atan2(c1[1] - c0[1], c1[0] - c0[0]);
          const s0 = { ...(d.motions![m.id] as SlideMotion).axis };
          turnMount(d, m.id, deg);
          const s = d.motions![m.id] as SlideMotion;
          pinsInSlot(d, s);
          expect(Math.hypot(s.axis.x, s.axis.y)).toBeCloseTo(1, 5);
          // the board and its slot turned by the same angle, the same way round
          const a = flat(d, on, 0, 0), b = flat(d, on, 40, 0);
          const F = d.panels[base].frame;
          const way = (q: { x: number; y: number }) => Math.atan2(F.u[2] * q.x + F.v[2] * q.y, F.u[0] * q.x + F.v[0] * q.y);
          const norm = (r: number) => Math.atan2(Math.sin(r), Math.cos(r));
          const board = norm(Math.atan2(b[1] - a[1], b[0] - a[0]) - was), slot = norm(way(s.axis) - way(s0));
          expect(Math.abs(norm(board - slot))).toBeLessThan(0.01);
          expect(Math.abs(Math.abs(board) - Math.abs(deg * Math.PI) / 180)).toBeLessThan(0.01);
          // dragged to a corner it is still all on the board
          for (const to of [{ x: 0, y: 0 }, { x: 200, y: 160 }, { x: 90, y: 70 }]) {
            moveMount(d, m.id, to);
            pinsInSlot(d, d.motions![m.id] as SlideMotion);
          }
          expect(motionIssues(d)).toEqual([]);
        }
      }
  });

  it('is not joined to what it moves on, nor to a board it passes', () => {
    for (const mat of BOARDS)
      for (const k of MOVE_KINDS) {
        const { d, base, on } = two(mat);
        const wall = growPanel(d, on, 'e0', { height: 20, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
        startMove(d, base, on, k);
        expect(findOpenSeams(d)).toEqual([]);
        connectSeams(d, on);
        connectSeams(d, wall);
        expect(Object.values(d.connections)).toHaveLength(1);
      }
  });

  it('one number says how far a slider goes', () => {
    const { d, base, on } = two();
    const m = startMove(d, base, on, 'slide') as SlideMotion;
    const now = () => (d.motions![m.id] as SlideMotion).travel;
    setSlideLength(d, m.id, 40);
    expect(now()).toEqual([-20, 20]);
    // no room one way: the rest of it goes the other way
    moveMount(d, m.id, { x: 45, y: 55 });
    setSlideLength(d, m.id, 80);
    expect(now()[1] - now()[0]).toBeCloseTo(80, 1);
    expect(now()[0]).toBeGreaterThan(-40);
    setSlideLength(d, m.id, 0);
    setSlideLength(d, m.id, 30);
    expect(now()[1] - now()[0]).toBeCloseTo(30, 1);
    setSlideLength(d, m.id, 9999);
    expect(now()).toEqual(slideRoom(d, d.motions![m.id] as SlideMotion).most);
    pinsInSlot(d, d.motions![m.id] as SlideMotion);
  });

  it('a pin keeps clear of a hole in the board', () => {
    const { d, base, on } = two();
    addDetail(d, on, 'circle', 'cut', 30, 22.5, 14, 14, 'hole');
    const m = startMove(d, base, on, 'spin') as SpinMotion;
    expect(Math.hypot(m.moverAt!.x - 30, m.moverAt!.y - 22.5)).toBeGreaterThan(9);
  });

  it('changes from one to the other in place, keeping what holds it', () => {
    const { d, base, on } = two();
    const m = startMove(d, base, on, 'spin')!;
    moveMount(d, m.id, { x: 70, y: 60 });
    d.motions![m.id].fastener = 'self';
    solve(d);
    const s = changeMove(d, m.id, 'slide') as SlideMotion;
    expect(s).toMatchObject({ kind: 'slide', style: 'slot', origin: { x: 70, y: 60 }, fastener: 'self' });
    expect(Object.keys(d.motions!)).toEqual([s.id]);
    expect(d.order.filter((id) => d.panels[id].mechHelper)).toHaveLength(3);
    pinsInSlot(d, s);
  });

  it('says why a board cannot move, and finds the motion of a box by any of its walls', () => {
    const { d, base, on } = two();
    const lone = createDesign(BOARDS[0]);
    expect(whyNotMovable(lone, addRootPanel(lone, 0, 0, 50, 50))).toBe('noBoard');
    const wall = growPanel(d, on, 'e0', { height: 20, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
    const m = startMove(d, base, on, 'spin')!;
    expect(motionOf(d, wall)?.id).toBe(m.id);
    expect(motionOf(d, base)).toBeUndefined();
    expect(whyNotMovable(d, base)).toBe('carries');
  });

  it('the older kinds stay as they are, and can be changed for one of the two', () => {
    const { d, base, on } = two(BOARDS[3]);
    const rails = addSlideMotion(d, base, on, { style: 'rails' })!;
    expect(moveKindOf(rails)).toBeNull();
    expect(rails.helperIds).toHaveLength(4);
    moveMount(d, rails.id, { x: 20, y: 20 });
    expect(d.motions![rails.id]).toMatchObject({ origin: { x: 90, y: 55 } });
    expect(moveKindOf(changeMove(d, rails.id, 'slide')!)).toBe('slide');
    const { d: e, base: b, on: o } = two(BOARDS[3]);
    expect(moveKindOf(addSwingMotion(e, b, o, { style: 'knuckle', edgeA: 'e1', edgeB: 'e3' })!)).toBeNull();
  });
});
