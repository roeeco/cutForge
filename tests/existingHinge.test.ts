// A hinge the design already has, as a moving part (mech_and_optimise plan M2, First and Second): a card flap on its
// own crease, a pin-hinged lid on its own pin. Nothing is made; the crease keeps its angle; the range comes from the
// crease or the lid's stop and what is in the way.
import { describe, expect, it } from 'vitest';
import { MATERIALS } from '../src/model/materials';
import { addRootPanel, addTray, autoConnect, createDesign, growPanel, solve } from '../src/model/ops';
import { boxLid, setBoxLid } from '../src/easy/lid';
import { addHinge, hingeAxis, hingeOffer, type HingeOffer } from '../src/model/existingHinge';
import { motionPose, applyM } from '../src/model/motionPose';
import { swingRange } from '../src/model/motionChecks';
import { hardwareList, removeMotion } from '../src/model/motionOps';
import { motionIssues } from '../src/model/motionChecks';
import { checkDesign } from '../src/model/check';
import { toWorld } from '../src/model/frame';
import { knucklesOf } from '../src/model/pinHinge';
import type { Hinge } from '../src/model/motionTypes';

const CARD = MATERIALS.find((m) => m.kind === 'card')!;
const PLY = MATERIALS.find((m) => m.kind === 'plywood')!;

function flap(angle = 90, dir: 'up' | 'down' = 'up') {
  const d = createDesign(CARD);
  const base = addRootPanel(d, 0, 0, 100, 80);
  const g = growPanel(d, base, 'e0', { height: 50, angle, dir, kind: 'fold' })!;
  solve(d);
  return { d, base, flap: g.panelId, conn: g.connectionId };
}

const far = (d: ReturnType<typeof flap>['d'], id: string): [number, number, number] => {
  const p = d.panels[id];
  return toWorld(p.frame, p.w / 2, p.h, 0);
};

describe('a card flap on its own crease', () => {
  it('is offered, made as a record only, and opens about the crease without touching its angle', () => {
    const { d, base, flap: f, conn } = flap();
    const offer = hingeOffer(d, f) as HingeOffer;
    expect(offer).toMatchObject({ ok: true, via: 'crease', fixed: base, moving: f, connection: conn });
    const boards = d.order.length, conns = Object.keys(d.connections).length;
    const id = addHinge(d, offer);
    const m = d.motions![id] as Hinge;
    expect(m).toMatchObject({ kind: 'hinge', axis: { via: 'crease', connection: conn }, bores: [] });
    // one crease stays one crease: no board, no seam, no pin
    expect(d.order.length).toBe(boards);
    expect(Object.keys(d.connections).length).toBe(conns);
    expect(hardwareList(d)).toEqual([]);
    expect(() => checkDesign(JSON.parse(JSON.stringify(d)))).not.toThrow();
    // the range: unfold to lying on the base's underside, fold down onto it, a little short each way
    const r = swingRange(d, m);
    expect(r.fwd).toBeCloseTo(268, 0);
    expect(r.back).toBeCloseTo(88, 0);
    expect(motionIssues(d)).toEqual([]);
    // +90 unfolds the standing flap to lie in the base's plane, beyond its edge; the crease's line stays put
    const pose = motionPose(d, m, 90)!;
    expect(pose.ids.has(f) && !pose.ids.has(base)).toBe(true);
    const top = applyM(pose.M, far(d, f));
    const B = d.panels[base];
    const n = B.frame;
    const bn = [n.u[1] * n.v[2] - n.u[2] * n.v[1], n.u[2] * n.v[0] - n.u[0] * n.v[2], n.u[0] * n.v[1] - n.u[1] * n.v[0]];
    const off = (q: number[]) => (q[0] - n.o[0]) * bn[0] + (q[1] - n.o[1]) * bn[1] + (q[2] - n.o[2]) * bn[2];
    expect(Math.abs(off(top))).toBeLessThan(1.5);
    // a trial never writes the angle
    expect(d.connections[conn].angle).toBe(90);
    // −88: folded down near the base's face (the far edge just above it)
    const down = applyM(motionPose(d, m, -88)!.M, far(d, f));
    expect(Math.abs(off(down))).toBeLessThan(5);
    removeMotion(d, id);
    expect(d.motions).toBeUndefined();
    expect(d.order.length).toBe(boards);
  });

  it('a flap folded the other way (down) opens the right way too', () => {
    const { d, flap: f } = flap(90, 'down');
    const id = addHinge(d, hingeOffer(d, f) as HingeOffer);
    const m = d.motions![id] as Hinge;
    const before = far(d, f);
    const after = applyM(motionPose(d, m, 90)!.M, before);
    // it moves out, away from the base's middle, not into the base
    const B = d.panels[Object.keys(d.panels).find((k) => k !== f)!];
    const mid = toWorld(B.frame, B.w / 2, B.h / 2, 0);
    const dist = (q: number[]) => Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2]);
    expect(dist(after)).toBeGreaterThan(dist(before));
    expect(hingeAxis(d, m)).not.toBeNull();
  });

  it('a board in the way stops it short: the far flap blocks folding down at about 53°', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 100, 40);
    const f = growPanel(d, base, 'e0', { height: 50, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
    const other = growPanel(d, base, 'e2', { height: 50, angle: 90, dir: 'up', kind: 'fold' })!.panelId;
    solve(d);
    const hid = addHinge(d, hingeOffer(d, f) as HingeOffer);
    const m = d.motions![hid] as Hinge;
    const r = swingRange(d, m);
    // 50 sin φ = 40 − t: the flap's tip meets the other flap's inside face
    expect(r.back).toBeGreaterThan(45);
    expect(r.back).toBeLessThan(55);
    expect(r.hit).toEqual({ mover: f, obstacle: other });
    // opening the other way is clear to lying under the base
    expect(r.fwd).toBeCloseTo(268, 0);
  });

  it('a wall glued at its corners is locked, and says to what', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 120, 80);
    addTray(d, base, 50);
    autoConnect(d);
    const wall = d.order.find((id) => id !== base && Object.values(d.connections).some((c) => c.grown && c.b.panelId === id))!;
    const o = hingeOffer(d, wall);
    expect(o).toMatchObject({ ok: false, reason: 'joined' });
    expect((o as { other?: string }).other).toBeTruthy();
  });

  it('a board with no crease and no pin is not offered', () => {
    const { d, base } = flap();
    expect(hingeOffer(d, base)).toBeNull();
  });
});

describe('a pin-hinged lid on its own pin', () => {
  function pinBox() {
    const d = createDesign(PLY);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const tray = addTray(d, base, 60)!;
    autoConnect(d);
    expect(setBoxLid(d, tray, 'hinged').ok).toBe(true);
    const lid = boxLid(d, tray);
    expect(lid).toMatchObject({ kind: 'hinged', pins: true });
    return { d, lid: (lid as { lid: string }).lid };
  }

  it('is offered from the lid or one of its knuckles, adds no pin, and opens to its stop', () => {
    const { d, lid } = pinBox();
    const pins = JSON.stringify(hardwareList(d));
    const k = knucklesOf(d, lid, 'lid')[0];
    const offer = hingeOffer(d, k.id) as HingeOffer;
    expect(offer).toMatchObject({ ok: true, via: 'pinLid', moving: lid });
    const boards = d.order.length, holes = JSON.stringify(Object.values(d.panels).map((p) => p.details.length));
    const id = addHinge(d, offer);
    const m = d.motions![id] as Hinge;
    expect(d.order.length).toBe(boards);
    expect(JSON.stringify(Object.values(d.panels).map((p) => p.details.length))).toBe(holes);
    expect(JSON.stringify(hardwareList(d))).toBe(pins);
    // the lid's knuckles turn with it; the wall's stay
    const pose = motionPose(d, m, 60)!;
    for (const K of knucklesOf(d, lid, 'lid')) expect(pose.ids.has(K.id)).toBe(true);
    for (const K of knucklesOf(d, lid, 'wall')) expect(pose.ids.has(K.id)).toBe(false);
    // opening lifts the front; it cannot go down into the box
    const L = d.panels[lid];
    const front = toWorld(L.frame, L.w / 2, L.h / 2, 0);
    const lifted = applyM(pose.M, front);
    expect(lifted[1]).toBeGreaterThan(front[1] + 5);
    const r = swingRange(d, m);
    expect(r.back).toBe(0);
    expect(r.fwd).toBeGreaterThan(80);
    expect(r.fwd).toBeLessThanOrEqual(L.pinLid!.open);
    expect(motionIssues(d)).toEqual([]);
    expect(() => checkDesign(JSON.parse(JSON.stringify(d)))).not.toThrow();
    expect(hingeOffer(d, lid)).toMatchObject({ ok: false, reason: 'hasMotion' });
  });
});
