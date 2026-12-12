// Moving boards, M1 (mech_and_optimise plan): a number wheel on a pin through a base.
import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { addPlacedOutline, addRootPanel, autoConnect, createDesign, deletePanel, rotatePanel, setPanelSize, solve, addDetail, addPolygonShape } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { toLocal, toWorld } from '../src/model/frame';
import { addPivot, detachMotion, hardwareList, movePivot, pivotCandidate, removeMotion, setPinDiameter, type PivotCandidate } from '../src/model/motionOps';
import { motionIssues, sweepPivot } from '../src/model/motionChecks';
import { motionPose, applyM } from '../src/model/motionPose';
import { coaxial, resolveFeature } from '../src/model/featureRefs';
import { reconcileMotions } from '../src/model/motion';
import { prepareExport } from '../src/export/prepare';
import { sheetsToSvg } from '../src/export/svg';
import { parseProject, serializeProject } from '../src/model/serialize';
import { validate } from '../src/model/validate';
import type { Design } from '../src/model/types';
import type { Pivot } from '../src/model/motionTypes';

const CARD = MATERIALS[0];

/** The plan's first test model: a 120 × 80 base, a 48 mm disc flat on it at its centre, a third board under the base. */
function wheel(mat = CARD) {
  const d = createDesign(mat);
  const base = addRootPanel(d, 0, 0, 120, 80);
  const disc = addPlacedOutline(d, base, 1, { kind: 'round', x: 36, y: 16, w: 48, h: 48, round: { shape: 'circle' } })!;
  // an engraved arrow on the wheel
  addPolygonShape(d, disc, [{ x: 22, y: 34 }, { x: 26, y: 34 }, { x: 24, y: 42 }], 'engrave');
  return { d, base, disc };
}
const make = (d: Design, id: string) => {
  const c = pivotCandidate(d, id);
  expect(c.ok, JSON.stringify(c)).toBe(true);
  return addPivot(d, c as PivotCandidate);
};
const circles = (d: Design, id: string) => d.panels[id].details.filter((x) => x.shape === 'circle' && x.op === 'cut');

describe('a pinned wheel', () => {
  it('finds the pair from the wheel or from its base, with the split pin on card and its two bores', () => {
    const { d, base, disc } = wheel();
    for (const id of [disc, base]) {
      const c = pivotCandidate(d, id) as PivotCandidate;
      expect(c.ok).toBe(true);
      expect(c.fixed).toBe(base);
      expect(c.moving).toBe(disc);
      expect(c.movingAt).toEqual({ x: 24, y: 24 });
      expect(c.fixedAt).toEqual({ x: 60, y: 40 });
      expect(c.plan.fastener).toMatchObject({ kind: 'splitPin', diameter: 3.5 });
      expect(c.plan.why).toBe('thin');
    }
    const id = make(d, disc);
    expect(circles(d, base).map((x) => [x.cx, x.cy, x.w])).toEqual([[60, 40, 3.7]]);
    expect(circles(d, disc).map((x) => [x.cx, x.cy, x.w])).toEqual([[24, 24, 4]]);
    // the two bores lie on one line along both boards' normals
    const m = d.motions![id] as Pivot;
    expect(coaxial(resolveFeature(d, m.axis.fixedRef)!, resolveFeature(d, m.axis.movingRef)!)).toBe(true);
    // never through every layer
    expect([...circles(d, base), ...circles(d, disc)].some((x) => x.through)).toBe(false);
    expect(motionIssues(d)).toEqual([]);
    expect(hardwareList(d)).toEqual([{ kind: 'splitPin', diameter: 3.5, length: 12, count: 1 }]);
  });

  it('a third board under the base is not drilled', () => {
    const { d, base, disc } = wheel();
    const under = addPlacedOutline(d, base, -1, { kind: 'rounded', x: 10, y: 10, w: 100, h: 60, r: 2 })!;
    make(d, disc);
    expect(circles(d, under)).toEqual([]);
  });

  it('keeps both points on the axis when the whole assembly turns, and when the wheel is dragged', () => {
    const { d, base, disc } = wheel();
    make(d, disc);
    rotatePanel(d, base, 37);
    solve(d);
    const w = toWorld(d.panels[disc].frame, 24, 24);
    const l = toLocal(d.panels[base].frame, w);
    expect(l.x).toBeCloseTo(60, 6);
    expect(l.y).toBeCloseTo(40, 6);
    // a drag of the wheel is undone: the fixed point is authoritative
    d.panels[disc].place!.x += 15;
    solve(d);
    expect(d.panels[disc].place!.x).toBeCloseTo(36, 6);
  });

  it('Move pin moves both holes once and the wheel with them', () => {
    const { d, base, disc } = wheel();
    const id = make(d, disc);
    expect(movePivot(d, id, { x: 40, y: 40 })).toBe(true);
    expect(circles(d, base).map((x) => [x.cx, x.cy])).toEqual([[40, 40]]);
    expect(circles(d, disc).map((x) => [x.cx, x.cy])).toEqual([[24, 24]]);
    expect(d.panels[disc].place!.x).toBeCloseTo(16, 6);
    // off the base: refused
    expect(movePivot(d, id, { x: 400, y: 40 })).toBe(false);
  });

  it('a pin diameter change resizes both bores; a solve twice changes nothing', () => {
    const { d, base, disc } = wheel();
    const id = make(d, disc);
    setPinDiameter(d, id, 4);
    expect(circles(d, base)[0].w).toBe(4.2);
    expect(circles(d, disc)[0].w).toBe(4.5);
    setPinDiameter(d, id, 9);
    expect((d.motions![id] as Pivot).pin.diameter).toBe(5);
    const once = JSON.stringify(d);
    solve(d);
    reconcileMotions(d);
    expect(JSON.stringify(d)).toBe(once);
  });

  it('removing the motion takes its own bores, keeps the student\'s hole it used, and Detach keeps them as cuts', () => {
    const { d, base, disc } = wheel();
    // the student's own 4 mm hole at the wheel's centre: used as it is
    const own = addDetail(d, disc, 'circle', 'cut', 24, 24, 4, 4)!;
    const id = make(d, disc);
    expect(d.motions![id].bores.find((b) => b.panel === disc)).toMatchObject({ detail: own, ownership: 'reused' });
    expect(circles(d, disc)).toHaveLength(1);
    removeMotion(d, id);
    expect(d.motions).toBeUndefined();
    expect(circles(d, base)).toEqual([]);
    expect(circles(d, disc).map((x) => x.id)).toEqual([own]);
    const id2 = make(d, disc);
    detachMotion(d, id2);
    expect(d.motions).toBeUndefined();
    expect(circles(d, base)).toHaveLength(1);
  });

  it('a hole on the axis too small or too large for the pin is in the way', () => {
    const { d, disc } = wheel();
    addDetail(d, disc, 'circle', 'cut', 24, 24, 2, 2);
    expect(pivotCandidate(d, disc)).toMatchObject({ ok: false, reason: 'holeInWay' });
  });

  it('refuses a glued wheel, a standing board and a board with no room for the bore', () => {
    const { d, base, disc } = wheel();
    // a flat board on its host is not glued automatically
    autoConnect(d);
    expect(Object.values(d.connections).some((c) => [c.a.panelId, c.b.panelId].includes(disc))).toBe(false);
    d.connections.g = { id: 'g', a: { panelId: disc, edge: 'face' }, b: { panelId: base, edge: 'face' } } as never;
    expect(pivotCandidate(d, disc)).toMatchObject({ ok: false, reason: 'joined', other: base });
    delete d.connections.g;
    d.panels[disc].place!.pose = 'standing';
    expect(pivotCandidate(d, disc)).toMatchObject({ ok: false, reason: 'notFlat' });
    // a wheel hanging over the base's corner: the axis is off the base
    const e = wheel();
    e.d.panels[e.disc].place!.x = 100;
    e.d.panels[e.disc].place!.y = 60;
    solve(e.d);
    expect(pivotCandidate(e.d, e.disc)).toMatchObject({ ok: false, reason: 'noRoomFixed' });
  });

  it('a resize that leaves the pin off the base is reported, never moved silently', () => {
    const { d, base, disc } = wheel();
    const id = make(d, disc);
    setPanelSize(d, base, 50, 30);
    solve(d);
    expect((d.motions![id] as Pivot).axis.fixedRef.at).toEqual({ x: 60, y: 40 });
    expect(motionIssues(d).map((i) => i.key)).toContain('val.motionBore');
  });

  it('deleting either board takes the motion and the bores it made on the other', () => {
    for (const which of ['base', 'disc'] as const) {
      const w = wheel();
      make(w.d, w.disc);
      deletePanel(w.d, w[which]);
      expect(w.d.motions).toBeUndefined();
      const other = which === 'base' ? w.disc : w.base;
      expect(circles(w.d, other)).toEqual([]);
    }
  });

  it('one undo (an immer edit) removes a motion made in one edit', () => {
    const { d, disc } = wheel();
    const next = produce(d, (x) => void make(x as Design, disc));
    expect(Object.keys(next.motions!)).toHaveLength(1);
    expect(d.motions).toBeUndefined();
    expect(circles(d, disc)).toEqual([]);
  });

  it('saves and reopens with no duplicate circles, and an old file stays the same', () => {
    const { d, base, disc } = wheel();
    make(d, disc);
    const back = parseProject(serializeProject(parseProject(serializeProject(d))));
    expect(circles(back, base)).toHaveLength(1);
    expect(circles(back, disc)).toHaveLength(1);
    expect(back.motions).toEqual(d.motions);
    // an older file (schema 11, no motions) reads as it was
    const plain = wheel().d;
    const f = JSON.parse(serializeProject(plain));
    f.schemaVersion = 11;
    f.design.schemaVersion = 11;
    const old = parseProject(JSON.stringify(f));
    expect(old.motions).toBeUndefined();
    expect(sheetsToSvg(prepareExport(old).sheets)).toBe(sheetsToSvg(prepareExport(plain).sheets));
  });

  it('a malformed motion record is dropped on reading', () => {
    const { d, disc } = wheel();
    const id = make(d, disc);
    for (const bad of [{ fixed: 'nope' }, { pin: { kind: 'dowel', diameter: 3 } }, { axis: { via: 'features', fixedRef: null, movingRef: null } }]) {
      const f = JSON.parse(serializeProject(d));
      Object.assign(f.design.motions[id], bad);
      expect(parseProject(JSON.stringify(f)).motions).toBeUndefined();
    }
  });

  it('exports both bores as holes of their own pieces', () => {
    const { d, disc } = wheel();
    make(d, disc);
    const ex = prepareExport(d);
    expect(ex.errors).toEqual([]);
    const holes = ex.sheets.flatMap((s) => s.contours).filter((c) => c.role === 'hole' && c.op === 'cut');
    expect(holes.length).toBe(2);
    expect(validate(d).filter((i) => i.key.startsWith('val.motion'))).toEqual([]);
  });
});

describe('motion pose and clearance', () => {
  it('turns the wheel about its centre: the arrow moves, the centre stays', () => {
    const { d, disc } = wheel();
    const id = make(d, disc);
    const m = d.motions![id];
    const c0 = toWorld(d.panels[disc].frame, 24, 24), tip = toWorld(d.panels[disc].frame, 24, 42);
    for (const deg of [0, 90, 180, 360]) {
      const pose = motionPose(d, m, deg)!;
      expect(pose.ids.has(disc)).toBe(true);
      const c = applyM(pose.M, c0);
      c.forEach((v, i) => expect(v).toBeCloseTo(c0[i], 9));
      const t = applyM(pose.M, tip);
      const dist = Math.hypot(t[0] - tip[0], t[1] - tip[1], t[2] - tip[2]);
      expect(dist).toBeCloseTo([0, 18 * Math.SQRT2, 36, 0][[0, 90, 180, 360].indexOf(deg)], 6);
    }
  });

  it('the cut files are the same whatever the trial angle: a pose never changes the design', () => {
    const { d, disc } = wheel();
    const id = make(d, disc);
    const before = sheetsToSvg(prepareExport(d).sheets);
    for (const deg of [0, 90, 180, 360]) motionPose(d, d.motions![id], deg);
    expect(sheetsToSvg(prepareExport(d).sheets)).toBe(before);
  });

  it('a clear wheel sweeps clear within its resolution; a peg in the pointer\'s path blocks it halfway, with both ends clear', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 120, 80);
    // a 24 mm square hub and a pointer reaching 30 mm from its centre
    const disc = addPlacedOutline(d, base, 1, {
      kind: 'poly',
      pts: [
        { x: 48, y: 28 }, { x: 72, y: 28 }, { x: 72, y: 38 }, { x: 90, y: 38 }, { x: 90, y: 42 }, { x: 72, y: 42 }, { x: 72, y: 52 }, { x: 48, y: 52 },
      ],
    })!;
    const c0 = pivotCandidate(d, disc, { x: 12, y: 12 }) as PivotCandidate;
    expect(c0.fixedAt).toEqual({ x: 60, y: 40 });
    const id = addPivot(d, c0);
    expect(sweepPivot(d, d.motions![id])).toMatchObject({ status: 'clear' });
    expect((sweepPivot(d, d.motions![id]) as { resolution: number }).resolution).toBeLessThanOrEqual(0.5);
    // a small peg on the base, on the far side, where the pointer passes at 180° (clear of the disc itself)
    addPlacedOutline(d, base, 1, { kind: 'rounded', x: 30, y: 37.5, w: 5, h: 5, r: 0.5 })!;
    const s = sweepPivot(d, d.motions![id]);
    expect(s.status).toBe('blocked');
    if (s.status === 'blocked') {
      expect(s.from).toBeGreaterThan(150);
      expect(s.to).toBeLessThan(210);
    }
    expect(motionIssues(d).map((i) => i.key)).toContain('val.motionBlocked');
  });

  it('a narrow obstacle between two coarse samples is still found (no fixed eight-step sweep)', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 200, 200);
    const arm = addPlacedOutline(d, base, 1, { kind: 'poly', pts: [{ x: 95, y: 95 }, { x: 160, y: 95 }, { x: 160, y: 105 }, { x: 95, y: 105 }] })!;
    const c = pivotCandidate(d, arm, { x: 5, y: 5 }) as PivotCandidate;
    expect(c.ok).toBe(true);
    const id = addPivot(d, c);
    // a 5 mm post at 22.5° from the arm, 50 mm out: missed by a sweep every 45°
    const a = (22.5 * Math.PI) / 180;
    expect(addPlacedOutline(d, base, 1, { kind: 'rounded', x: 100 + 50 * Math.cos(a) - 2.5, y: 100 + 50 * Math.sin(a) - 2.5, w: 5, h: 5, r: 0.3 })).toBeTruthy();
    const s = sweepPivot(d, d.motions![id]);
    expect(s.status).toBe('blocked');
    if (s.status === 'blocked') expect(s.from).toBeGreaterThan(10), expect(s.from).toBeLessThan(22.5);
    // a coarse 45° budget cannot verify it: never reported clear
    expect(sweepPivot(d, d.motions![id], { budget: 1 }).status).toBe('unverified');
  });
});
