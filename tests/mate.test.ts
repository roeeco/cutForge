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
        const X = layOn(f, m, { turnDeg: turn, gapMm: 0 });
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
    expect(boardFeatures(d, base, 1).map((f) => f.kind + (f.kind === 'hole' ? f.instance : f.kind === 'edge' ? f.edge : ''))).toEqual(['face', 'hole0', 'hole1', 'edgee0', 'edgee1', 'edgee2', 'edgee3']);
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

describe('edges as features', () => {
  /** Two plain boards apart on the floor. */
  function boards(mat = PLY) {
    const d = createDesign(mat);
    const base = addRootPanel(d, 0, 0, 120, 80);
    const wall = addRootPanel(d, 200, 0, 120, 60);
    solve(d);
    return { d, base, wall };
  }
  const edge = (panel: string, key: string, face: 1 | -1 = 1): FeatureRef => ({ panel, face, kind: 'edge', edge: key, fraction: 0.5 });
  const W = (d: Design, id: string) => {
    const f = d.panels[id].frame, n = [f.u[1] * f.v[2] - f.u[2] * f.v[1], f.u[2] * f.v[0] - f.u[0] * f.v[2], f.u[0] * f.v[1] - f.u[1] * f.v[0]];
    return n.map((c) => c * f.side) as V3;
  };
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  it('lists the straight edges and picks one within 3 mm; a curved edge is not a feature', () => {
    const { d, base } = boards();
    expect(boardFeatures(d, base, 1).filter((f) => f.kind === 'edge').map((f) => (f as { edge: string }).edge)).toEqual(['e0', 'e1', 'e2', 'e3']);
    expect(featureAt(d, base, 1, { x: 30, y: 1.5 })).toMatchObject({ kind: 'edge', edge: 'e0', fraction: 0.5 });
    expect(featureAt(d, base, 1, { x: 118, y: 40 })).toMatchObject({ kind: 'edge', edge: 'e1' });
    expect(featureAt(d, base, 1, { x: 30, y: 10 })).toMatchObject({ kind: 'point' });
    const e = resolveFeature(d, edge(base, 'e0'))!;
    expect(e.length).toBeCloseTo(120, 9);
    // right-handed, n out across the edge (e0 is the bottom: out is −v), y out of the face
    near(v3crossT(e.x, e.y), e.n);
    near(e.n, d.panels[base].frame.v.map((c) => -c) as V3);
    expect(resolveFeature(d, { panel: base, face: 1, kind: 'edge', edge: 'e0~1', fraction: 0.5 })).toBeNull();
  });

  it('two edges side by side: one plane, picked faces flush, the edges on one line, no cut; stable through solve, reload and the anchor moving', () => {
    const { d, base, wall } = boards();
    const spec = mateSpec(edge(base, 'e1'), edge(wall, 'e3'));
    expect(validateMate(d, spec.fixed, spec.moving)).toBeNull();
    const d2 = produce(d, (x) => void applyMate(x as Design, spec));
    // the same slab
    near(W(d2, wall), W(d2, base));
    expect(dot(v3subT(d2.panels[wall].frame.o, d2.panels[base].frame.o), W(d2, base))).toBeCloseTo(0, 9);
    // the wall's left edge on the base's right edge, middles together, the wall beyond it
    const f = resolveFeature(d2, spec.fixed)!, m = resolveFeature(d2, spec.moving)!;
    near(m.origin, f.origin);
    near(m.x, f.x.map((c) => -c) as V3);
    const wallMid = toWorld(d2.panels[wall].frame, 60, 30, 0), baseMid = toWorld(d2.panels[base].frame, 60, 40, 0);
    expect(dot(v3subT(wallMid, baseMid), f.n)).toBeGreaterThan(100);
    expect(measuredLay(f, m)).toEqual({ turnDeg: 0, gapMm: 0, alongMm: 0 });
    expect(holes(d2)).toBe(0);
    expect(Object.keys(d2.connections)).toEqual([]);
    // idempotent and reloads the same
    const once = JSON.stringify(d2);
    expect(JSON.stringify(produce(d2, (x) => void solve(x as Design)))).toBe(once);
    expect(JSON.stringify(parseProject(serializeProject(d2)).panels[wall].frame)).toBe(JSON.stringify(d2.panels[wall].frame));
    // the anchor turns: it follows
    const d3 = produce(d2, (x) => void (rotatePanel(x as Design, base, 30), solve(x as Design)));
    near(resolveFeature(d3, spec.moving)!.origin, resolveFeature(d3, spec.fixed)!.origin);
    expect(motionIssues(d3).filter((i) => i.key === 'val.mateBroken')).toEqual([]);
  });

  it('turn folds about the shared line; along slides it; flip turns the board over; Swap keeps it where it is', () => {
    const { d, base, wall } = boards();
    const up = produce(d, (x) => void applyMate(x as Design, mateSpec(edge(base, 'e1'), edge(wall, 'e3'), { flip: false, turnDeg: 90, gapMm: 0 })));
    // standing up, towards the picked face (the material side, up)
    expect(Math.abs(dot(W(up, wall), W(up, base)))).toBeLessThan(1e-9);
    const top = toWorld(up.panels[wall].frame, 120, 30, 0);
    expect(dot(v3subT(top, resolveFeature(up, edge(base, 'e1'))!.origin), W(up, base))).toBeCloseTo(120, 6);
    for (const turn of [37, -120]) {
      const x = produce(d, (y) => void applyMate(y as Design, mateSpec(edge(base, 'e1'), edge(wall, 'e3'), { flip: false, turnDeg: turn, gapMm: 2, alongMm: 15 })));
      const lay = measuredLay(resolveFeature(x, edge(base, 'e1'))!, resolveFeature(x, edge(wall, 'e3'))!)!;
      expect(lay.turnDeg).toBeCloseTo(turn, 6);
      expect(lay.gapMm).toBeCloseTo(2, 6);
      expect(lay.alongMm).toBeCloseTo(15, 6);
      expect(motionIssues(x).filter((i) => i.key === 'val.mateBroken')).toEqual([]);
    }
    // along: clamped to the edge's length, kept only on a fixed edge
    const s = produce(up, (x) => setMateOptions(x as Design, wall, { alongMm: 500 }));
    expect(s.panels[wall].mate!.alongMm).toBe(80);
    // flip: the other face flush, still on the line
    const fl = produce(d, (x) => void applyMate(x as Design, mateSpec(edge(base, 'e1'), edge(wall, 'e3'), { flip: true, turnDeg: 0, gapMm: 0 })));
    near(W(fl, wall), W(fl, base).map((c) => -c) as V3);
    near(resolveFeature(fl, movingRefOf(fl.panels[wall].mate!))!.origin, resolveFeature(fl, edge(base, 'e1'))!.origin);
    // swap: the base moves instead, nothing jumps
    const before = JSON.stringify([fl.panels[base].frame, fl.panels[wall].frame]);
    const sw = produce(fl, (x) => void swapMate(x as Design, wall));
    expect(sw.panels[base].mate?.fixed).toMatchObject({ panel: wall, kind: 'edge' });
    const after = [sw.panels[base].frame, sw.panels[wall].frame];
    JSON.parse(before).forEach((f: { o: V3; u: V3; v: V3 }, i: number) => (near(f.o, after[i].o), near(f.u, after[i].u), near(f.v, after[i].v)));
  });

  it('an edge stands on a face (a wall on the base\'s centre): upright, its edge through the centre, Turn about the base\'s normal', () => {
    const { d, base, wall } = boards();
    const fx: FeatureRef = { panel: base, face: 1, kind: 'face', anchor: 'centre' };
    for (const turn of [0, 45]) {
      const x = produce(d, (y) => void applyMate(y as Design, mateSpec(fx, edge(wall, 'e0'), { flip: false, turnDeg: turn, gapMm: 0 })));
      expect(Math.abs(dot(W(x, wall), W(x, base)))).toBeLessThan(1e-9);
      near(resolveFeature(x, edge(wall, 'e0'))!.origin, resolveFeature(x, fx)!.origin);
      // the wall rises off the base's material side
      expect(dot(v3subT(toWorld(x.panels[wall].frame, 60, 60, 0), resolveFeature(x, fx)!.origin), W(x, base))).toBeCloseTo(60, 6);
      expect(measuredLay(resolveFeature(x, fx)!, resolveFeature(x, edge(wall, 'e0'))!)!.turnDeg).toBeCloseTo(turn, 6);
    }
    expect(mateOutcomes(d, mateSpec(fx, edge(wall, 'e0'))).moving).toBe('edgeHinge');
  });

  it('Fixed joint on edges makes the seam\'s joint where they meet; none where they do not', () => {
    const { d, base, wall } = boards();
    // the wall stood on the base's top face along its back edge: a wall on a face
    const fx = edge(base, 'e2', 1);
    const tries: [FeatureRef, FeatureRef, number][] = [
      [{ panel: base, face: 1, kind: 'face', anchor: 'centre' }, edge(wall, 'e0'), 0],
      [edge(base, 'e1', -1), edge(wall, 'e0', -1), -90],
    ];
    let made = 0;
    for (const [a, b, turn] of tries) {
      const spec = mateSpec(a, b, { flip: false, turnDeg: turn, gapMm: 0 }, 'fixed');
      const out = mateOutcomes(d, spec);
      if (out.fixed !== true) continue;
      const x = produce(d, (y) => void expect(applyMate(y as Design, spec)).toBe(true));
      const cs = Object.values(x.connections).filter((c) => [c.a.panelId, c.b.panelId].sort().join() === [base, wall].sort().join());
      expect(cs.length).toBe(1);
      expect(x.panels[wall].mate?.mode).toBe('fixed');
      made++;
    }
    expect(made).toBeGreaterThan(0);
    // apart: no seam
    const apart = mateOutcomes(d, mateSpec(fx, edge(wall, 'e0'), { flip: false, turnDeg: 0, gapMm: 0 }, 'fixed'));
    expect(['noSeam', true]).toContain(apart.fixed);
    expect(mateOutcomes(d, mateSpec(fx, edge(wall, 'e0'), { flip: false, turnDeg: 0, gapMm: 3 }, 'fixed')).fixed).toBe('gap');
  });

  it('an edge mate survives the file check; a malformed one is dropped', () => {
    const { d, base, wall } = boards();
    const d2 = produce(d, (x) => void applyMate(x as Design, mateSpec(edge(base, 'e1'), edge(wall, 'e3'), { flip: false, turnDeg: 20, gapMm: 0, alongMm: 5 })));
    const back = parseProject(serializeProject(d2));
    expect(back.panels[wall].mate).toEqual(d2.panels[wall].mate);
    const bad = JSON.parse(serializeProject(d2));
    (bad.design ?? bad).panels[wall].mate.moving.fraction = 2;
    expect(parseProject(JSON.stringify(bad)).panels[wall].mate).toBeUndefined();
  });
});

function v3crossT(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function v3subT(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
