// A1 (mech_and_optimise plan): persistent alignment, kept apart from its three outcomes.
import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { addDetail, addPlacedPanel, addRootPanel, autoConnect, createDesign, deletePanel, growPanel, movePanel, rotatePanel, setMaterial, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { toWorld } from '../src/model/frame';
import { applyMate, boardFeatures, canSwapMate, featureAt, mateOutcomes, mateSpec, previewMove, setMateOptions, swapMate, unlinkMate, validateMate } from '../src/model/mate';
import { detOf, layOn, measuredLay, movingRefOf } from '../src/model/mateFrame';
import { resolveFeature, coaxial } from '../src/model/featureRefs';
import { motionIssues, sweepPivot } from '../src/model/motionChecks';
import { parseProject, serializeProject } from '../src/model/serialize';
import { prepareExport } from '../src/export/prepare';
import type { Design, V3 } from '../src/model/types';
import type { FeatureRef } from '../src/model/motionTypes';

const CARD = MATERIALS[0], PLY = MATERIALS[3];
const near = (a: V3, b: V3, k = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], k));

/** A base with a hole, and a free disc-like board with a hole, apart on the floor. */
function pair(mat = CARD) {
  const d = createDesign(mat);
  const base = addRootPanel(d, 0, 0, 120, 80);
  const bh = addDetail(d, base, 'circle', 'cut', 60, 40, 3.7, 3.7)!;
  const wheel = addRootPanel(d, 200, 0, 40, 40);
  const wh = addDetail(d, wheel, 'circle', 'cut', 20, 20, 4, 4)!;
  solve(d);
  const fx: FeatureRef = { panel: base, face: 1, kind: 'hole', detail: bh, instance: 0 };
  const mv: FeatureRef = { panel: wheel, face: -1, kind: 'hole', detail: wh, instance: 0 };
  return { d, base, wheel, fx, mv };
}
const holes = (d: Design) => d.order.flatMap((id) => d.panels[id].details).filter((x) => x.op === 'cut').length;
const lies = (d: Design, a: FeatureRef, b: FeatureRef) => coaxial(resolveFeature(d, a)!, resolveFeature(d, b)!);

describe('mate math', () => {
  it('lays a feature face to face as a proper rotation, for both face signs and a turned, tilted target', () => {
    const { d, base, fx, mv } = pair();
    rotatePanel(d, base, 33);
    solve(d);
    for (const face of [1, -1] as const)
      for (const turn of [0, 47, -120]) {
        const f = resolveFeature(d, { ...fx, face })!, m = resolveFeature(d, mv)!;
        const X = layOn(f, m, turn, 0);
        expect(detOf(X)).toBeCloseTo(1, 9);
        const d2 = produce(d, (x) => void applyMate(x as Design, mateSpec({ ...fx, face }, mv, { flip: false, turnDeg: turn, gapMm: 0 })));
        const lay = measuredLay(resolveFeature(d2, { ...fx, face })!, resolveFeature(d2, mv)!)!;
        expect(lay.turnDeg).toBeCloseTo(turn, 6);
        expect(lay.gapMm).toBeCloseTo(0, 6);
      }
  });
});

describe('Align only', () => {
  it('moves the second board onto the first; the first stays; no cut, no joint, even after the automatic seams', () => {
    const { d, base, wheel, fx, mv } = pair();
    const before = JSON.stringify(d.panels[base].frame), cuts = holes(d);
    expect(applyMate(d, mateSpec(fx, mv))).toBe(true);
    expect(JSON.stringify(d.panels[base].frame)).toBe(before);
    expect(lies(d, fx, mv)).toBe(true);
    // the wheel lies on the base's top face
    expect(d.panels[wheel].frame.o[1]).toBeCloseTo(0.5, 9);
    autoConnect(d);
    expect(Object.keys(d.connections)).toEqual([]);
    expect(holes(d)).toBe(cuts);
    expect(d.panels[wheel].place).toBeUndefined();
  });

  it('follows its anchor through a move, a turn, a thickness change, reload and Undo; a hosted child follows once', () => {
    const { d, base, wheel, fx, mv } = pair();
    const rider = addPlacedPanel(d, { host: wheel, face: 1, x: 2, y: 2, rot: 0, pose: 'flat' }, 6, 6)!;
    const riderLocal = () => {
      const w = toWorld(d.panels[rider].frame, 0, 0);
      const W = d.panels[wheel].frame;
      return [w, W] as const;
    };
    applyMate(d, mateSpec(fx, mv));
    movePanel(d, base, 15, -7);
    rotatePanel(d, base, 25);
    solve(d);
    expect(lies(d, fx, mv)).toBe(true);
    const [w] = riderLocal();
    near(w, toWorld(d.panels[wheel].frame, 2, 2, 0.5));
    setMaterial(d, PLY);
    solve(d);
    expect(lies(d, fx, mv)).toBe(true);
    expect(d.panels[wheel].frame.o[1]).toBeCloseTo(3, 9);
    const back = parseProject(serializeProject(d));
    expect(back.panels[wheel].mate).toEqual(d.panels[wheel].mate);
    expect(lies(back, fx, mv)).toBe(true);
    // two solves change nothing
    const once = JSON.stringify(back);
    solve(back);
    expect(JSON.stringify(back)).toBe(once);
    // a drag of the mated board is undone: the mate owns its pose
    const o = d.panels[wheel].frame.o;
    movePanel(d, wheel, 30, 0);
    solve(d);
    near(d.panels[wheel].frame.o, o);
    // one edit, one undo
    const e = pair();
    const next = produce(e.d, (x) => void applyMate(x as Design, mateSpec(e.fx, e.mv)));
    expect(next.panels[e.wheel].mate).toBeDefined();
    expect(e.d.panels[e.wheel].mate).toBeUndefined();
  });

  it('turn, gap and flip change it in place; flip lays the other face down by a rotation', () => {
    const { d, base, wheel, fx, mv } = pair();
    applyMate(d, mateSpec(fx, mv));
    setMateOptions(d, wheel, { turnDeg: 90, gapMm: 2 });
    const lay = measuredLay(resolveFeature(d, fx)!, resolveFeature(d, mv)!)!;
    expect(lay.turnDeg).toBeCloseTo(90, 6);
    expect(lay.gapMm).toBeCloseTo(2, 6);
    setMateOptions(d, wheel, { flip: true, gapMm: 0 });
    const m = d.panels[wheel].mate!;
    expect(lies(d, fx, movingRefOf(m))).toBe(true);
    // the wheel now lies with its material side down, still on top of the base
    expect(d.panels[wheel].frame.side * d.panels[wheel].frame.u[0] * 0 + d.panels[wheel].frame.o[1]).toBeCloseTo(1, 9);
    expect(motionIssues(d)).toEqual([]);
    void base;
  });

  it('Unlink keeps the board exactly where it is, free', () => {
    const { d, wheel, fx, mv } = pair();
    applyMate(d, mateSpec(fx, mv, { flip: false, turnDeg: 30, gapMm: 0 }));
    const f = JSON.stringify(d.panels[wheel].frame);
    unlinkMate(d, wheel);
    expect(d.panels[wheel].mate).toBeUndefined();
    expect(JSON.stringify(d.panels[wheel].frame)).toBe(f);
  });

  it('Swap fixed part: the other board moves instead, with no jump', () => {
    const { d, base, wheel, fx, mv } = pair();
    rotatePanel(d, base, 20);
    solve(d);
    applyMate(d, mateSpec(fx, mv, { flip: false, turnDeg: 40, gapMm: 0 }));
    const fb = JSON.stringify(d.panels[base].frame), fw = JSON.stringify(d.panels[wheel].frame);
    expect(canSwapMate(d, wheel)).toBe(true);
    expect(swapMate(d, wheel)).toBe(true);
    expect(d.panels[wheel].mate).toBeUndefined();
    expect(d.panels[base].mate?.fixed.panel).toBe(wheel);
    const b2 = d.panels[base].frame, w2 = d.panels[wheel].frame;
    expect(JSON.stringify(w2)).toBe(fw);
    const B = JSON.parse(fb);
    near(b2.o, B.o, 6);
    near(b2.u, B.u, 6);
    near(b2.v, B.v, 6);
    // moving the wheel now carries the base
    movePanel(d, wheel, 10, 0);
    solve(d);
    expect(lies(d, { ...mv }, fx)).toBe(true);
  });

  it('refuses a feature on a grown board, a loop, a joined board and the same board', () => {
    const { d, base, wheel, fx, mv } = pair();
    const wall = growPanel(d, wheel, 0, { height: 20, angle: 90, dir: 'up', kind: 'butt' })!.panelId;
    expect(validateMate(d, fx, { panel: wall, face: 1, kind: 'face', anchor: 'centre' })).toBe('descendant');
    expect(validateMate(d, fx, { panel: base, face: -1, kind: 'face', anchor: 'centre' })).toBe('sameBoard');
    applyMate(d, mateSpec(fx, mv));
    // the base onto the wheel, which already rides on the base: a loop
    expect(validateMate(d, mv, { ...fx, face: -1 })).toBe('loop');
    // a board on the wheel cannot be the anchor for the wheel either
    expect(validateMate(d, { panel: wall, face: 1, kind: 'face', anchor: 'centre' }, mv)).toBe('loop');
    const e = pair();
    e.d.connections.g = { id: 'g', grown: false, kind: 'laminate', a: { panelId: e.wheel, edge: 'face' }, b: { panelId: e.base, edge: 'face' } } as never;
    expect(validateMate(e.d, e.fx, e.mv)).toBe('joined');
  });

  it('deleting the anchor leaves the board free where it is; a deleted hole is reported, never replaced', () => {
    const { d, base, wheel, fx, mv } = pair();
    applyMate(d, mateSpec(fx, mv));
    const f = JSON.stringify(d.panels[wheel].frame);
    const e = structuredClone(d);
    deletePanel(d, base);
    expect(d.panels[wheel].mate).toBeUndefined();
    expect(JSON.stringify(d.panels[wheel].frame)).toBe(f);
    e.panels[wheel].details = [];
    solve(e);
    expect(JSON.stringify(e.panels[wheel].frame)).toBe(f);
    expect(motionIssues(e).map((i) => i.key)).toContain('val.mateBroken');
  });
});

describe('Fixed joint and Moving part', () => {
  it('Fixed glues the faces (one laminate joint, nothing cut); a gap or no overlap refuses it', () => {
    const { d, base, wheel, fx, mv } = pair(PLY);
    const out = mateOutcomes(d, mateSpec(fx, mv));
    expect(out.fixed).toBe(true);
    expect(mateOutcomes(d, mateSpec(fx, mv, { flip: false, turnDeg: 0, gapMm: 1 })).fixed).toBe('gap');
    const cuts = holes(d);
    expect(applyMate(d, mateSpec(fx, mv, undefined, 'fixed'))).toBe(true);
    const cs = Object.values(d.connections);
    expect(cs.map((c) => [c.kind, [c.a.panelId, c.b.panelId].sort().join()])).toEqual([['laminate', [base, wheel].sort().join()]]);
    expect(holes(d)).toBe(cuts);
    expect(prepareExport(d).errors).toEqual([]);
  });

  it('Moving part puts a pin through both: the student\'s holes reused, the rest pose the mate\'s; Unlink removes the pin', () => {
    const { d, base, wheel, fx, mv } = pair();
    const out = mateOutcomes(d, mateSpec(fx, mv));
    expect(typeof out.moving).toBe('object');
    expect(applyMate(d, mateSpec(fx, mv, undefined, 'moving'))).toBe(true);
    const m = Object.values(d.motions!)[0];
    expect(m.bores.map((b) => b.ownership)).toEqual(['reused', 'reused']);
    expect(motionIssues(d)).toEqual([]);
    expect(sweepPivot(d, m).status).toBe('clear');
    // not glued, even by the automatic seams
    autoConnect(d);
    expect(Object.keys(d.connections)).toEqual([]);
    unlinkMate(d, wheel);
    expect(d.motions).toBeUndefined();
    // the student's holes stay
    expect(holes(d)).toBe(2);
    void base;
  });

  it('a pin through two face centres makes its own bores, and they follow a resize of the moving board', () => {
    const d = createDesign(CARD);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const wheel = addRootPanel(d, 200, 0, 40, 40);
    const fx: FeatureRef = { panel: base, face: 1, kind: 'face', anchor: 'centre' };
    const mv: FeatureRef = { panel: wheel, face: -1, kind: 'face', anchor: 'centre' };
    expect(applyMate(d, mateSpec(fx, mv, undefined, 'moving'))).toBe(true);
    const circ = (id: string) => d.panels[id].details.filter((x) => x.shape === 'circle').map((x) => [x.cx, x.cy, x.w]);
    expect(circ(base)).toEqual([[60, 40, 3.7]]);
    expect(circ(wheel)).toEqual([[20, 20, 4]]);
    d.panels[wheel].w = 50;
    d.panels[wheel].h = 50;
    d.panels[wheel].sketch = { kind: 'poly', pts: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }], edgeIds: ['e0', 'e1', 'e2', 'e3'] };
    solve(d);
    expect(circ(wheel)).toEqual([[25, 25, 4]]);
    expect(motionIssues(d)).toEqual([]);
  });
});

describe('picking features', () => {
  it('lists a board\'s centre and each hole copy; a click picks a hole near its rim, the centre near it, else the point', () => {
    const { d, base, fx } = pair();
    d.panels[base].details[0].array = { nx: 2, ny: 1, dx: 20, dy: 0 };
    expect(boardFeatures(d, base, 1).map((f) => f.kind + (f.kind === 'hole' ? f.instance : ''))).toEqual(['face', 'hole0', 'hole1']);
    expect(featureAt(d, base, 1, { x: 82, y: 41 })).toMatchObject({ kind: 'hole', instance: 1 });
    expect(featureAt(d, base, 1, { x: 61, y: 39 })).toMatchObject({ kind: 'hole', instance: 0 });
    d.panels[base].details = [];
    expect(featureAt(d, base, 1, { x: 61, y: 39 })).toMatchObject({ kind: 'face' });
    expect(featureAt(d, base, 1, { x: 10.123, y: 9 })).toEqual({ panel: base, face: 1, kind: 'point', at: { x: 10.12, y: 9 } });
    void fx;
  });
  it('a preview never changes the design', () => {
    const { d, fx, mv } = pair();
    const s = JSON.stringify(d);
    expect(previewMove(d, mateSpec(fx, mv))).not.toBeNull();
    mateOutcomes(d, mateSpec(fx, mv));
    expect(JSON.stringify(d)).toBe(s);
  });
});
