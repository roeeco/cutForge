// M2 (mech_and_optimise plan), the straight-edge hinge: two boards mated edge to edge swing on knuckles and split pins.
import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { addRootPanel, createDesign, deletePanel, solve } from '../src/model/ops';
import { MATERIALS } from '../src/model/materials';
import { toWorld } from '../src/model/frame';
import { applyMate, mateOutcomes, mateSpec, unlinkMate } from '../src/model/mate';
import { hingeFastener, hingePlan, hingeHoleId } from '../src/model/edgeHinge';
import { motionIssues, swingRange } from '../src/model/motionChecks';
import { motionPose, applyM, pivotAxis } from '../src/model/motionPose';
import { hardwareList, removeMotion } from '../src/model/motionOps';
import { parseProject, serializeProject } from '../src/model/serialize';
import { prepareExport } from '../src/export/prepare';
import { validate } from '../src/model/validate';
import { pieceCopies } from '../src/model/pack';
import type { Design, V3 } from '../src/model/types';
import type { FeatureRef, Swing } from '../src/model/motionTypes';

const CARD = MATERIALS[0], PLY = MATERIALS[3];
const edge = (panel: string, key: string, face: 1 | -1 = 1): FeatureRef => ({ panel, face, kind: 'edge', edge: key, fraction: 0.5 });
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(...a);

/** A lid (the moving board) beside a base, hinged along the base's right edge. */
function hinged(mat = CARD, turnDeg = 0, w = 120) {
  const d = createDesign(mat);
  const base = addRootPanel(d, 0, 0, w, 80);
  const lid = addRootPanel(d, 300, 0, w, 60);
  solve(d);
  const spec = mateSpec(edge(base, 'e2'), edge(lid, 'e0'), { flip: false, turnDeg, gapMm: 0 }, 'moving');
  const out = mateOutcomes(d, spec);
  const d2 = produce(d, (x) => void expect(applyMate(x as Design, spec)).toBe(true));
  const m = Object.values(d2.motions ?? {})[0] as Swing;
  return { d: d2, before: d, base, lid, spec, out, m };
}

describe('edge hinge', () => {
  it('is offered for two mated edges with its pin; two hinges of three knuckles, each knuckle a board with its pin hole', () => {
    const { d, out, m, base, lid } = hinged();
    expect(typeof out.moving === 'object' && 'kind' in out.moving && out.moving.kind).toBe('hinge');
    expect(m.kind).toBe('swing');
    expect(m.knuckles).toHaveLength(6);
    expect(m.knuckles.filter((k) => k.on === 'fixed')).toHaveLength(4);
    expect(m.pin.length).toBe(12);
    expect(d.panels[lid].mate?.mode).toBe('moving');
    // every pin hole on the one hinge line, each knuckle square to it
    const ax = pivotAxis(d, m)!;
    for (const k of m.knuckles) {
      const K = d.panels[k.panel];
      const h = K.details.find((x) => x.id === hingeHoleId(K.id))!;
      const c = toWorld(K.frame, h.cx, h.cy, 0);
      expect(len(cross(sub(c, ax.p), ax.n))).toBeLessThan(1e-6);
      const nrm = cross(K.frame.u, K.frame.v);
      expect(Math.abs(dot(nrm, ax.n))).toBeCloseTo(1, 9);
      expect(K.material ?? null).toEqual(d.panels[k.on === 'fixed' ? base : lid].material ?? null);
    }
    // the moving knuckle's hole is the looser one
    const dia = (on: 'fixed' | 'moving') => d.panels[m.knuckles.find((k) => k.on === on)!.panel].details[0].w;
    expect(dia('moving')).toBeGreaterThan(dia('fixed'));
    // each knuckle joined to its own board, never to the other one
    for (const k of m.knuckles) {
      const mine = k.on === 'fixed' ? base : lid, other = k.on === 'fixed' ? lid : base;
      const cs = Object.values(d.connections).filter((c) => [c.a.panelId, c.b.panelId].includes(k.panel));
      expect(cs.some((c) => [c.a.panelId, c.b.panelId].includes(mine))).toBe(true);
      expect(cs.some((c) => [c.a.panelId, c.b.panelId].includes(other))).toBe(false);
    }
    expect(motionIssues(d).map((i) => i.key)).toEqual([]);
    // nothing touches that should not: no unjoined contact, no knuckle running into a board
    for (const x of [d, hinged(PLY).d]) expect(validate(x).map((i) => i.key)).toEqual([]);
  });

  it('opens up until it lies on the base, not down through it; the trial moves the lid and its knuckles only', () => {
    const { d, m, base, lid } = hinged();
    const r = swingRange(d, m);
    expect(r.fwd + r.back).toBeGreaterThan(170);
    expect(Math.min(r.fwd, r.back)).toBeLessThan(5);
    const open = r.fwd > r.back ? 90 : -90;
    const pose = motionPose(d, m, open)!;
    expect(pose.ids.has(lid)).toBe(true);
    expect(pose.ids.has(base)).toBe(false);
    for (const k of m.knuckles) expect(pose.ids.has(k.panel)).toBe(k.on === 'moving');
    // at 90° the lid stands square to the base, off its picked face
    const L = d.panels[lid], B = d.panels[base];
    const far = applyM(pose.M, toWorld(L.frame, 60, 60, 0)), near = applyM(pose.M, toWorld(L.frame, 60, 0, 0));
    const up = cross(B.frame.u, B.frame.v);
    expect(dot(sub(far, near), up)).toBeCloseTo(60, 6);
  });

  it('keeps its knuckles on the line through solve, reload, a resize and undo; stable to a second solve', () => {
    const { d, m, base, before } = hinged();
    const once = JSON.stringify(d);
    expect(JSON.stringify(produce(d, (x) => void solve(x as Design)))).toBe(once);
    const back = parseProject(serializeProject(d));
    expect(back.motions).toEqual(d.motions);
    expect(JSON.stringify(back.panels[m.knuckles[0].panel].frame)).toBe(JSON.stringify(d.panels[m.knuckles[0].panel].frame));
    const wider = produce(d, (x) => {
      (x as Design).panels[base].frame.o[0] += 25;
      solve(x as Design);
    });
    expect(motionIssues(wider).map((i) => i.key)).toEqual([]);
    const ax = pivotAxis(wider, m)!;
    for (const k of m.knuckles) {
      const K = wider.panels[k.panel];
      const h = K.details[0];
      expect(len(cross(sub(toWorld(K.frame, h.cx, h.cy, 0), ax.p), ax.n))).toBeLessThan(1e-6);
    }
    expect(before.motions).toBeUndefined();
  });

  it('Remove takes the knuckles and keeps the lid lined up; Unlink and deleting a knuckle or the base take the hinge too', () => {
    const { d, m, lid, base } = hinged();
    const n0 = d.order.length;
    const r = produce(d, (x) => removeMotion(x as Design, m.id));
    expect(r.motions).toBeUndefined();
    expect(r.order.length).toBe(n0 - 6);
    expect(r.panels[lid].mate?.mode).toBe('align');
    expect(JSON.stringify(r.panels[lid].frame)).toBe(JSON.stringify(d.panels[lid].frame));
    const u = produce(d, (x) => unlinkMate(x as Design, lid));
    expect(u.motions).toBeUndefined();
    expect(u.order.length).toBe(n0 - 6);
    const k = produce(d, (x) => deletePanel(x as Design, m.knuckles[1].panel));
    expect(k.motions).toBeUndefined();
    expect(k.order.length).toBe(n0 - 6);
    const b = produce(d, (x) => deletePanel(x as Design, base));
    expect(b.motions).toBeUndefined();
    expect(b.order).toEqual([lid]);
  });

  it('a short edge takes one hinge; too short, none (said why); thick stock takes a longer pin', () => {
    const one = hinged(CARD, 0, 15);
    expect(one.m.knuckles).toHaveLength(3);
    expect(hardwareList(one.d)).toEqual([{ kind: 'splitPin', diameter: 3.5, length: 12, count: 1 }]);
    const d = createDesign(CARD);
    const a = addRootPanel(d, 0, 0, 8, 80), b = addRootPanel(d, 100, 0, 8, 60);
    solve(d);
    expect(mateOutcomes(d, mateSpec(edge(a, 'e2'), edge(b, 'e0'), undefined, 'moving')).moving).toBe('hinge.room');
    const ply = hinged(PLY);
    expect(hingeFastener(3, 3).fastener.length).toBe(16);
    expect(ply.m.pin.length).toBe(hingeFastener(PLY.thickness, PLY.thickness).fastener.length);
    expect(hardwareList(ply.d)[0].count).toBe(2);
    expect(swingRange(ply.d, ply.m).fwd + swingRange(ply.d, ply.m).back).toBeGreaterThan(170);
  });

  it('folded up into an L, the hinge sits inside the corner and still swings; the knuckles are cut with the rest', () => {
    const { d, m } = hinged(CARD, 90);
    expect(m.knuckles).toHaveLength(6);
    const r = swingRange(d, m);
    expect(r.fwd + r.back).toBeGreaterThan(60);
    expect(motionIssues(d).map((i) => i.key)).toEqual([]);
    const copies = pieceCopies(d).map((c) => c.pieceKey);
    for (const k of m.knuckles) expect(copies.join()).toContain(k.panel);
    const prep = prepareExport(d);
    expect(prep.errors).toEqual([]);
  });

  it('only two edges make a hinge; a gap, none', () => {
    const d = createDesign(CARD);
    const a = addRootPanel(d, 0, 0, 120, 80), b = addRootPanel(d, 300, 0, 120, 60);
    solve(d);
    expect(mateOutcomes(d, mateSpec({ panel: a, face: 1, kind: 'face', anchor: 'centre' }, edge(b, 'e0'), undefined, 'moving')).moving).toBe('edgeHinge');
    expect(mateOutcomes(d, mateSpec(edge(a, 'e2'), edge(b, 'e0'), { flip: false, turnDeg: 0, gapMm: 2 }, 'moving')).moving).toBe('gap');
    expect(hingePlan(d, mateSpec(edge(a, 'e2'), edge(b, 'e0')), hingeFastener(0.5, 0.5).fastener)).not.toBe('notEdges');
  });
});
